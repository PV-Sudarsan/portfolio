/**
 * Shader code shared by every custom material. A material that uses COMMON
 * must include the shared uniforms: `uniforms: { ...U, ... }`.
 */

/**
 * Sums that a real graphics card can always answer. A power of a negative number is "not a number" there, although the software
 * renderer of the previews gives one, and the glow spreads a single such pixel over the whole screen. At smoothed edges every
 * value runs a little past its ends, so 1. - uv.y does get negative. Never use pow() directly: tools/broken.mjs looks for it.
 */
export const SUMS = /* glsl */ `
#ifndef SUMS
#define SUMS
/* never quite 0: the newest Apple chips have no answer for a power of that either */
float pw(float x, float k){ return pow(max(x, 1e-6), k); }
float sq(float x){ return x * x; }
/* 0 to most, and 0 if it is no number at all. It looks at the bits: a sum or a comparison may be compiled as if every number were one */
float sane(float x, float most){ return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u ? 0. : clamp(x, 0., most); }
vec3 sane(vec3 c, float most){ return vec3(sane(c.r, most), sane(c.g, most), sane(c.b, most)); }
#endif
`;

export const NOISE = /* glsl */ `
${SUMS}
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }
/* hexagon cells: xy = position inside the cell, zw = cell id */
vec4 hexCell(vec2 p){
  const vec2 s = vec2(1., 1.7320508);
  vec4 c = floor(vec4(p, p - vec2(.5, 1.)) / s.xyxy) + .5;
  vec4 h = vec4(p - c.xy * s, p - (c.zw + .5) * s);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + .5);
}
/* 0 in the middle of a hexagon, .5 on its edge */
float hexEdge(vec2 p){ p = abs(p); return max(dot(p, vec2(.5, .8660254)), p.x); }
`;

export const COMMON = /* glsl */ `
${SUMS}
uniform float uTime, uBuild, uPower, uDark, uBreach, uShield, uSweep, uWake, uFlash, uSun, uSunR, uCorona, uBead, uFog;
uniform vec2 uHeart;
/* direction of the eclipse: low over the far end of the avenue, but every shot may hang it where it wants */
uniform vec3 uSunDir;
#define SUN uSunDir
const vec3 VOID = vec3(.0040, .0023, .0115);
const vec3 DEEP = vec3(.105, .028, .60);
const vec3 VIOLET = vec3(.30, .030, 1.);
const vec3 HOT = vec3(.50, .115, 1.);
const vec3 PALE = vec3(.78, .60, 1.);
const vec3 RED = vec3(1., .014, .045);

/* a direction on the face of the eclipse: 0 in its middle, uSunR long at its rim. Only valid in front of it */
vec2 sunPlane(vec3 d){
  vec3 r = normalize(cross(SUN, vec3(0., 1., 0.)));
  return vec2(dot(d, r), dot(d, cross(r, SUN))) / max(dot(d, SUN), 1e-4);
}
/* its rim as wet floors and steel see it. blur: 0 on still water, .1 on rough steel */
vec3 sunRim(vec3 d, float blur){
  float ahead = dot(d, SUN); if (ahead <= 0.) return vec3(0.);
  float off = abs(length(sunPlane(d)) - uSunR), w = .007 + blur;
  return (PALE * exp(-off / w) * (.012 / w + .18) + VIOLET * exp(-off / (w * 3. + .05)) * .16) * uSun;
}

/* the sky without detail. Distance haze fades into this, so far towers melt into the glow. Away from the eclipse it is nearly black */
vec3 skyBase(vec3 d){
  float s = max(dot(d, SUN), 0.);
  vec3 c = mix(vec3(.0036, .0020, .0165), vec3(.0008, .0005, .0032), smoothstep(-.02, .40, d.y));
  c += (DEEP * pw(s, 5.) * .034 + VIOLET * pw(s, 24.) * .046 + mix(VIOLET, HOT, .5) * pw(s, 130.) * .060) * uSun;
  c += (PALE * .4 + VIOLET * .6) * uFlash * (.02 + .13 * smoothstep(.5, 0., abs(d.y - .1)) + .20 * pw(s, 8.));
  return c;
}

/* how the blackout, the attack, the shield and the last shot change a point on the ground plan */
struct Grid { float power; float red; float front; };
Grid grid(vec2 xz, float jitter){
  float d = distance(xz, uHeart);
  float inside = smoothstep(0., 10., uShield - d);
  Grid g;
  g.front = exp(-abs(uShield - d) * .10) * step(.5, uShield) * step(uShield, 900.) * uSweep;
  g.red = smoothstep(0., 16., uBreach - d - jitter * 26.) * (1. - inside);
  /* the lights go out row by row, coming toward us. A row surges once, just before it dies */
  float row = (floor(d / 14.) + .5) * 14. - uDark;
  float alive = smoothstep(-3., 3., row), surge = alive * smoothstep(30., 4., row) * step(1., uDark);
  g.power = max(uPower * alive * (1. - g.red) * (1. + .8 * surge), inside);
  /* the last shot: falling asleep (-1 to 0), then awake, district by district */
  if (uWake > -1.) {
    float up = max(uWake, 0.) * 640. - d - 30. * jitter;
    g.power *= mix(1., mix(.10, 1.25, smoothstep(0., 60., up)), clamp(uWake + 1., 0., 1.));
    g.front += exp(-abs(up) * .045) * step(.001, uWake) * step(uWake, .999) * .8;
  }
  return g;
}

/* distance haze plus a violet mist that sits on the streets and glows against the eclipse */
vec3 haze(vec3 col, vec3 world){
  vec3 v = world - cameraPosition; float d = length(v); v /= d;
  float f = 1. - exp(-pw(d * uFog, 1.4));
  Grid g = grid(world.xz, 0.);
  float low = exp(-max(world.y, 0.) * .050), s = max(dot(v, SUN), 0.);
  vec3 air = skyBase(v) + (mix(DEEP, VIOLET, s * s) * (.012 + .034 * s * s * s) * g.power + RED * .13 * g.red) * low;
  /* nearly every material ends here: no stray pixel can ever be bright enough to flood the picture */
  return sane(mix(col, air, clamp(f, 0., 1.)), 20.);
}
`;

/**
 * Vertex shader for plain meshes: passes uv, normal and world position. With smoothed edges a pixel can be calculated a little
 * outside its shape, where a fade may grow without limit. `centroid` keeps every value inside: use it for everything that is not flat.
 */
export const VERT = /* glsl */ `
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  vUv = uv; vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
