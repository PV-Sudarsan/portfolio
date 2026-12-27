'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { site } from '@/content/site';
import { COMMON, NOISE, SUMS } from '@/lib/glsl';
import { layout, letters, type Width } from '@/lib/glyphs';
import { RACK, WALL_Z } from '@/lib/places';
import { clamp01, easeInOut, env, seeded, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';
import { block, DOOR_Y, GATE, HOLE, made, moveGate, part, PIN, put, steel, weld } from './Vaults';

/* ------------------------------------------------------------------ */
/* Measures, in metres. The rack stands on the origin of its own group  */
/* and faces +Z, toward the vault door                                  */
/* ------------------------------------------------------------------ */

const GROUPS = site.toolkit.groups;
const ROWS = GROUPS.length;
const PITCH = 2.27;
const TOP_ROW = 13.32;
const rowY = (i: number) => TOP_ROW - i * PITCH;
/** Front of the rack. */
const FACE = 2.45;
/** How far each blade slides out: a little less every time. */
const reach = (i: number) => 3.6 - i * 0.5;

/** The hall: half its width between the posts, and where it opens toward the harbour. */
const NAVE = 28;
const REAR = -640;
/** The gate at the far end: half the gap it leaves, and how far each leaf slides back when the camera wants to go. */
const GAP = 16;
const PARK = 17;
const FROM = 9.14;
const TO = 10.86;

const S = {
  /** How far each blade is out, in metres. */
  uOut: { value: new Array<number>(ROWS).fill(0) },
  /** Power on each blade, 0..1. */
  uOn: { value: new Array<number>(ROWS).fill(0) },
  /** Height of the light that runs down the rack as it warms up. */
  uWarm: { value: 20 },
  /** Half the gap of the gate, in metres. */
  uGap: { value: GAP },
};

/* ------------------------------------------------------------------ */
/* The eclipse, as the hall sees it                                     */
/* ------------------------------------------------------------------ */

const ECLIPSE = /* glsl */ `
${NOISE}
${COMMON}
const float NAVE = ${NAVE.toFixed(1)};
const float REAR = ${REAR.toFixed(1)};
const vec3 STAND = vec3(${RACK.map((n) => n.toFixed(1)).join(', ')});
uniform float uGap;
/* how much of the eclipse a point in the hall can see through the gate. The source is wide, so edges melt with distance */
float gate(vec3 p){
  float d = max(p.z - REAR, 0.), pen = .4 + .16 * d; vec2 far = p.xy + SUN.xy * d;
  return smoothstep(uGap + pen, uGap - pen, abs(far.x)) * smoothstep(36. + pen, 36. - pen, far.y);
}
/* the ring of light in direction d, softened by `+"`blur`"+` */
vec3 ring(vec3 d, float blur){
  float ahead = dot(d, SUN); if (ahead <= 0.) return vec3(0.);
  float l = length(sunPlane(d)), e = l - uSunR, w = .007 + blur;
  return (PALE * exp(-e * e / (w * w)) * 1.9 * .02 / (.013 + w) + VIOLET * exp(-max(e, 0.) * 11.) * smoothstep(-.05, .02, e) * .55 + VIOLET * .10 * smoothstep(.02, -.06, e)) * uSun;
}
/* the same light on a wall that is seen from direction v: a hard sheen at grazing angles, and a little wash */
vec3 sheen(vec3 n, vec3 v, float gloss){
  float s = max(dot(reflect(v, n), SUN), 0.);
  float edge = .04 + .96 * pw(clamp(1. - abs(dot(n, v)), 0., 1.), 4.);
  vec3 c = VIOLET * max(dot(n, SUN), 0.) * .4;
  return (c + (VIOLET * .7 * pw(s, 9.) + HOT * 1.0 * pw(s, 34.) + PALE * .9 * pw(s, 110.)) * edge * gloss) * uSun;
}
`;

const plainVert = /* glsl */ `
centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  vP = position;
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix;
  #endif
  vN = mat3(m) * normal; vec4 w = m * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/* ------------------------------------------------------------------ */
/* The hall                                                             */
/* ------------------------------------------------------------------ */

const hallFrag = /* glsl */ `
${ECLIPSE}
centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vW;
uniform float uWarm;
void main(){
  vec3 v = normalize(vW - cameraPosition), n = normalize(vN), a = abs(n);
  vec2 p = a.x > .6 ? vW.zy : a.y > .6 ? vW.xz : vW.xy;
  vec2 fw = fwidth(p) + 1e-4;
  vec2 size = vec2(2.8, 3.4), q = (.5 - abs(fract(p / size) - .5)) * size;
  float seam = min(smoothstep(.03, .05 + fw.x, q.x), smoothstep(.03, .05 + fw.y, q.y));
  float tone = (.45 + .85 * fbm(p * vec2(.5, .16) + 3.)) * mix(1., .35 + .65 * seam, smoothstep(.5, .1, fw.x));
  vec3 c = VOID * tone;
  c += sheen(n, v, .9) * tone * (.10 + .90 * gate(vW));
  /* deep in the aisles stand more racks, asleep */
  if (abs(vW.x) > 31.) {
    vec2 g = vec2(vW.z / .62, vW.y / .74), id = floor(g), f = fract(g);
    float lod = smoothstep(.35, 1.1, max(fwidth(g.x), fwidth(g.y))), r = h21(id), unit = h21(vec2(floor(id.x / 9.), id.y));
    float on = step(.80, r) * step(.45, unit) * step(1.2, vW.y) * smoothstep(34., 12., vW.y);
    float led = smoothstep(.34, .20, abs(f.x - .5)) * smoothstep(.22, .12, abs(f.y - .5));
    c += mix(VIOLET, PALE, step(.965, r)) * on * mix(led, .10, lod) * .55 * step(.2, fract(uTime * (.1 + r * .3) + r * 7.));
    c *= .35 + .65 * smoothstep(0., 1.4, abs(fract(vW.z / 5.6) - .5) * 5.6);
  }
  /* what the rack gives back to the room */
  vec3 to = STAND + vec3(0., 8., 3.) - vW; float d2 = dot(to, to);
  c += HOT * max(dot(n, to / sqrt(d2)), 0.) * 9. / d2 * smoothstep(16., 0., uWarm) * tone;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

const floorFrag = /* glsl */ `
${ECLIPSE}
uniform float uOn[${ROWS}]; uniform float uOut[${ROWS}]; uniform float uOpen;
centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  vec3 v = vW - cameraPosition; float dist = length(v); v /= dist;
  vec2 p = vW.xz, fw = fwidth(p) + 1e-4;
  vec2 q = (.5 - abs(fract(p / 5.8) - .5)) * 5.8;
  float seam = min(smoothstep(.02, .04 + fw.x * 1.2, q.x), smoothstep(.02, .04 + fw.y * 1.2, q.y));
  float damp = smoothstep(.30, .62, fbm(p * .13 + 5.));
  vec2 k = vec2(vnoise(p * vec2(1.1, .4)), vnoise(p * vec2(.8, 1.5) + 9.)) - .5 + (vec2(vnoise(p * 5.), vnoise(p * 6. + 3.)) - .5) * .5 * smoothstep(40., 8., dist);
  vec3 r = normalize(vec3(v.x + k.x * .010, max(-v.y, .001) + k.y * .022 * (1.5 - damp), v.z));
  float fres = .05 + .95 * pw(clamp(1. - abs(v.y), 0., 1.), 5.);
  vec3 c = VOID * (.35 + .6 * fbm(p * .5));
  if (r.z < 0.) {
    float far = (REAR - vW.z) / r.z; vec2 g = vW.xy + r.xy * far;
    float way = smoothstep(uGap + .5, uGap - .5, abs(g.x)) * smoothstep(36.5, 35.5, g.y) * step(0., far);
    vec3 seen = ring(r, .012 + .02 * (1. - damp)) * way;
    /* the rack stands in front of it, and shows its own lights */
    float go = (STAND.z + ${FACE.toFixed(2)} - vW.z) / r.z;
    if (go > 0.) {
      vec2 h = vW.xy + r.xy * go;
      float in1 = smoothstep(3.75, 3.5, abs(h.x)) * smoothstep(15.3, 15., h.y);
      float row = (${(TOP_ROW + PITCH / 2).toFixed(3)} - h.y) / ${PITCH.toFixed(2)}, i = clamp(floor(row), 0., ${(ROWS - 1).toFixed(1)}), f = (fract(row) - .5) * ${PITCH.toFixed(2)};
      float on = uOn[int(i)];
      vec3 own = PALE * .10 * smoothstep(.55, .35, abs(f + .2)) * smoothstep(2.7, 2.2, abs(h.x)) + HOT * smoothstep(.16, .04, abs(abs(f) - ${(PITCH / 2).toFixed(3)})) * .8;
      seen = mix(seen, own * on, in1);
    }
    c += seen * fres * mix(.45, 1., damp) * (.35 + .65 * seam);
  }
  /* two lines of light lead from the door to the rack */
  float guide = abs(abs(p.x) - 4.6), on2 = smoothstep(.05 + fw.x, .05, guide) * min(1., .10 / fw.x) * step(STAND.z + 4., p.y);
  float run = .35 + .65 * exp(-fract((p.y - STAND.z) / 38. + uTime * .11) * 5.);
  c += (HOT * .8 + PALE * .3) * on2 * run * 1.1 * uOpen;
  c *= 1. - .85 * smoothstep(5.2, 3.6, abs(p.x)) * smoothstep(5.2, 3.2, abs(p.y - STAND.z));
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

const at = new THREE.Matrix4();

/** Six portals of heavy steel, one behind the other, and a gate at the far end that slides open for the camera. */
function Hall() {
  const kit = useMemo(() => {
    const half: [number, number][] = [
      [NAVE, 0],
      [NAVE, 24.5],
      [19, 34],
      [0, 36],
    ];
    const inner = [...half, ...half.slice(0, 3).reverse().map(([x, y]): [number, number] => [-x, y])];
    const shape = new THREE.Shape([...inner, [-NAVE - 4, 0], [-NAVE - 4, 42], [NAVE + 4, 42], [NAVE + 4, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
    const portal = new THREE.ExtrudeGeometry(shape, { depth: 1.8, bevelEnabled: true, bevelThickness: 0.35, bevelSize: 0.35, bevelOffset: -0.35, bevelSegments: 1 }).translate(0, 0, -0.9);
    const long = WALL_Z - 5 - REAR;
    const mid = (WALL_Z - 5 + REAR) / 2;
    const shell = weld([
      new THREE.PlaneGeometry(long, 42).rotateY(Math.PI / 2).translate(-NAVE - 3.6, 21, mid),
      new THREE.PlaneGeometry(long, 42).rotateY(-Math.PI / 2).translate(NAVE + 3.6, 21, mid),
      new THREE.PlaneGeometry(NAVE * 2 + 8, long).rotateX(Math.PI / 2).translate(0, 41.5, mid),
    ]);
    // one leaf of the gate. Its inner edge is x = 0, and both sides look the same, so it can stand on either side
    const ribs = [1.4, 10, 18.6, 27.2, 35.8].map((y) => put(block(17.2, 1, 2, 0.14), 9, y, 0));
    const studs = [5.6, 10.4, 15.2].map((x) => put(block(0.7, 38, 1.5, 0.12), x, 19, 0));
    const leafs = weld([put(block(17.6, 38, 0.8, 0.1), 8.9, 19, 0), put(block(1.5, 38.4, 2.4, 0.22), 0.75, 19.2, 0), ...ribs, ...studs]);
    const floor = new THREE.PlaneGeometry(NAVE * 2 + 7.2, long).rotateX(-Math.PI / 2).translate(0, 0.03, mid);
    const uniforms = { ...U, ...S, uOpen: { value: 0 } };
    const dark = new THREE.ShaderMaterial({ vertexShader: plainVert, fragmentShader: hallFrag, uniforms });
    const wet = new THREE.ShaderMaterial({ vertexShader: plainVert, fragmentShader: floorFrag, uniforms });
    return { portal, shell, leafs, floor, dark, wet };
  }, []);
  useEffect(() => () => Object.values(kit).forEach((x) => x.dispose()), [kit]);
  const portals = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = new THREE.Matrix4();
    for (let i = 0; i < 6; i++) portals.current?.setMatrixAt(i, m.makeTranslation(0, 0, WALL_Z - 11 - i * 12.2));
    if (portals.current) portals.current.instanceMatrix.needsUpdate = true;
  }, [kit]);
  const gate = useRef<THREE.InstancedMesh>(null);
  useAct(FROM, TO, () => {
    kit.wet.uniforms.uOpen.value = smooth(9.3, 9.6, env.t);
    S.uGap.value = GAP + PARK * easeInOut((env.t - 10.08) / 0.36);
    if (!gate.current) return;
    gate.current.setMatrixAt(0, at.makeTranslation(S.uGap.value, 0, REAR - 1.4));
    gate.current.setMatrixAt(1, at.makeRotationY(Math.PI).setPosition(-S.uGap.value, 0, REAR - 1.4));
    gate.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh ref={portals} args={[kit.portal, kit.dark, 6]} frustumCulled={false} />
      <instancedMesh ref={gate} args={[kit.leafs, kit.dark, 2]} frustumCulled={false} />
      <mesh geometry={kit.shell} material={kit.dark} />
      <mesh geometry={kit.floor} material={kit.wet} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Light in the air: from the far end of the hall, through the open     */
/* door and out over the city                                           */
/* ------------------------------------------------------------------ */

const RAYS = /* glsl */ `
/* rays that fan out from the eclipse */
float rays(vec2 q){
  float a = atan(q.x, q.y);
  return .55 + .9 * smoothstep(.30, .75, fbm(vec2(a * 3.2, uTime * .03 + 4.)) * .6 + fbm(vec2(a * 11. + 3., uTime * .05)) * .4);
}
/* where a ray meets the rack: distance, or 1e4 */
float rackAt(vec3 o, vec3 d){
  vec3 e = d + vec3(1e-5), lo = (STAND + vec3(-3.7, 0., -2.6) - o) / e, hi = (STAND + vec3(3.7, 15.2, 2.6) - o) / e;
  vec3 n = min(lo, hi), f = max(lo, hi); float en = max(max(n.x, n.y), n.z), ex = min(min(f.x, f.y), f.z);
  return en < ex && en > 0. ? en : 1e4;
}
vec2 fromSun(vec3 d){ return sunPlane(d) * max(dot(d, SUN), 1e-4); }
`;

const airFrag = /* glsl */ `
${ECLIPSE}
${RAYS}
uniform float uPush, uSwing, uAir, uGlare;
centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vW;
const float FRONT = ${WALL_Z.toFixed(1)};
const vec3 BACK = vec3(0., .0896, -.99598);
/* the leaf of the door turns around its pin. Four discs make the stepped plug: height over the wall, radius */
const vec2 LEAF[4] = vec2[4](vec2(1.1, 9.1), vec2(-1., 8.9), vec2(-2.4, 8.2), vec2(-4., 7.4));
/* how far a ray goes before it meets disc i, and how far from its middle */
vec2 disc(vec3 o, vec3 d, int i){
  float s = sin(uSwing), k = cos(uSwing); vec2 arm = vec2(${(-PIN.x).toFixed(1)}, LEAF[i].x - ${PIN.z.toFixed(1)});
  vec3 mid = vec3(${PIN.x.toFixed(1)} + arm.x * k - arm.y * s, ${DOOR_Y.toFixed(1)}, FRONT + ${PIN.z.toFixed(1)} + uPush + arm.x * s + arm.y * k), n = vec3(-s, 0., k);
  float down = dot(n, d), go = dot(n, mid - o) / (abs(down) < .01 ? .01 : down);
  return vec2(go, length(o + d * go - mid));
}
float shade(vec3 p){ vec2 h = disc(p, BACK, 1); return h.x > 0. ? smoothstep(9.6, 8.5, h.y) : 0.; }
/* light that reaches a point in front of the wall */
float outside(vec3 p){
  float dz = p.z - FRONT, pen = .5 + .075 * dz;
  float r = length(p.xy - vec2(0., ${DOOR_Y.toFixed(1)} - .09 * dz));
  float beam = smoothstep(${HOLE.toFixed(1)} + pen * 1.4, ${HOLE.toFixed(1)} - pen, r) * (1. - shade(p)) * exp(-dz * .030);
  return beam;
}
/* light that reaches a point in the hall */
float inside(vec3 p){
  float way = gate(p), d = p.z - STAND.z;
  if (d > 0.) { vec2 h = p.xy + SUN.xy * d; float pen = .25 + .16 * d; way *= 1. - smoothstep(3.7 + pen, 3.7 - pen, abs(h.x)) * smoothstep(15. + pen, 15. - pen, h.y); }
  return way;
}
void main(){
  vec3 o = cameraPosition, d = normalize(vW - o);
  if (d.z > -.05) discard;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float hg = max(dot(d, SUN), 0.);
  float toward = .035 + .40 * pw(hg, 10.) + 1.3 * pw(hg, 44.);
  float ground = d.y < 0. ? -o.y / d.y : 1e4;
  float wall = (FRONT - o.z) / d.z, sum = 0., leaf = 1e4;
  for (int i = 0; i < 4; i++) { vec2 h = disc(o, d, i); if (h.x > 0. && h.y < LEAF[i].y) leaf = min(leaf, h.x); }
  vec2 round1 = fromSun(d); float ray = rays(round1);
  if (wall > 0.) {
    /* before the wall */
    float from = max((FRONT + 58. - o.z) / d.z, 0.), to = min(min(wall, ground), leaf), st = (to - from) / float(STEPS);
    if (st > 0.) for (int i = 0; i < STEPS; i++) {
      vec3 p = o + d * (from + (float(i) + grain) * st);
      sum += outside(p) * (.55 + .9 * vnoise(p.xy * .30 + vec2(p.z * .11 + uTime * .20, uTime * .06))) * st;
    }
  }
  vec2 gate1 = o.xy + d.xy * max(wall, 0.), gate2 = o.xy + d.xy * max((FRONT - 5. - o.z) / d.z, 0.);
  bool through = wall <= 0. || (length(gate1 - vec2(0., ${DOOR_Y.toFixed(1)})) < ${(HOLE + 0.6).toFixed(1)} && length(gate2 - vec2(0., ${DOOR_Y.toFixed(1)})) < ${HOLE.toFixed(1)});
  float hall = 0.;
  if (through && leaf > wall) {
    float from = max((FRONT - 5. - o.z) / d.z, 0.), to = min((REAR - o.z) / d.z, ground);
    if (abs(d.x) > 1e-3) to = min(to, (sign(d.x) * NAVE - o.x) / d.x);
    to = min(to, rackAt(o, d));
    float st = (to - from) / float(STEPS);
    if (st > 0.) for (int i = 0; i < STEPS; i++) {
      vec3 p = o + d * (from + (float(i) + grain) * st);
      hall += inside(p) * (.5 + 1. * vnoise(p.xy * .22 + vec2(p.z * .13 + uTime * .12, uTime * .05))) * st;
    }
  }
  /* the dark side of the moon stays dark */
  hall *= mix(.22, 1., smoothstep(.10, .185, length(round1)));
  vec3 c = (VIOLET * .5 + HOT * .35 + PALE * .06) * sum * .008 * (.22 + toward) * (1. + 3.4 * uGlare);
  c += (VIOLET * .8 + HOT * .25) * hall * .0040 * toward * ray;
  /* light that floods out around the leaf: it dazzles, so it lies over everything but the leaf itself */
  float at = (FRONT + 1.3 - o.z) / d.z;
  if (at > 0.) {
    vec2 h = o.xy + d.xy * at - vec2(0., ${DOOR_Y.toFixed(1)}); float r = length(h), turn = atan(h.x, h.y);
    float fan = .30 + 1.2 * smoothstep(.35, .7, fbm(vec2(turn * 5., uTime * .09)) * .6 + vnoise(vec2(turn * 19., uTime * .13)) * .4);
    float wide = smoothstep(.35, 1., uSwing);
    c += (PALE * 1.1 + HOT * .8) * uGlare * smoothstep(.3, 1.8, uPush) * exp(-abs(r - 8.8) * .42) * fan * mix(leaf < at ? .08 : 1., .38, wide);
  }
  gl_FragColor = vec4(c * uAir * uSun, 1.);
}`;

/* the open way itself, seen from the street: blinding at first, with the rack black in front of it */
const glareFrag = /* glsl */ `
${ECLIPSE}
${RAYS}
uniform float uPush, uGlare;
centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  vec3 o = cameraPosition, d = normalize(vW - o);
  vec2 back = o.xy + d.xy * (${(WALL_Z - 5.4).toFixed(1)} - o.z) / d.z - vec2(0., ${DOOR_Y.toFixed(1)});
  float r = length(vP.xy), way = smoothstep(${HOLE.toFixed(1)}, ${(HOLE - 0.15).toFixed(2)}, length(back));
  float core = exp(-length(back + vec2(0., 1.)) * .15) * (.45 + .95 * rays(fromSun(d))) * (rackAt(o, d) < 1e4 ? .10 : 1.);
  float k = mix(.62 * uGlare, core, way) * smoothstep(11., 8.6, r) * smoothstep(.3, 1.8, uPush) * uGlare;
  gl_FragColor = vec4((PALE * 1.3 + HOT * .9) * k * uSun, 1.);
}`;

function Shaft({ full }: { full: boolean }) {
  const kit = useMemo(
    () => ({
      box: new THREE.BoxGeometry(NAVE * 2 + 8, 44, 150).translate(0, 21, -574),
      air: new THREE.ShaderMaterial({
        vertexShader: plainVert,
        fragmentShader: airFrag,
        defines: { STEPS: full ? 16 : 8 },
        uniforms: { ...U, ...S, ...GATE, uAir: { value: 0 } },
        side: THREE.BackSide,
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
      }),
      disc: new THREE.CircleGeometry(11, 48),
      glare: new THREE.ShaderMaterial({ vertexShader: plainVert, fragmentShader: glareFrag, uniforms: { ...U, ...S, ...GATE }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    }),
    [full],
  );
  useEffect(() => () => Object.values(kit).forEach((x) => x.dispose()), [kit]);
  const mesh = useRef<THREE.Mesh>(null);
  const disc = useRef<THREE.Mesh>(null);
  useAct(FROM, TO, () => {
    if (disc.current) disc.current.visible = env.warm || GATE.uGlare.value > 0;
    kit.air.uniforms.uAir.value = smooth(9.17, 9.24, env.t) * (1 - smooth(10.45, 10.8, env.t));
    if (mesh.current) mesh.current.visible = env.warm || kit.air.uniforms.uAir.value > 0;
  });
  return (
    <>
      <mesh ref={disc} geometry={kit.disc} material={kit.glare} position={[0, DOOR_Y, WALL_Z + 1.25]} renderOrder={5} />
      <mesh ref={mesh} geometry={kit.box} material={kit.air} frustumCulled={false} renderOrder={6} />
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The rack                                                             */
/* ------------------------------------------------------------------ */

const BRUSHED = 0;
const PAINTED = 1;
const POLISHED = 2;
const FRAME = 3;

/** Left end of the row of modules under a name: one module for every thing in the group. */
const MODULE = { from: -2.65, step: 0.56, y: -0.68 };

/** The frame: posts, plinth, head, side rails and braces. */
function frameParts() {
  const parts: THREE.BufferGeometry[] = [
    put(block(7.9, 0.7, 6.2, 0.12), 0, 0.35, 0),
    put(block(7.5, 0.75, 5.7, 0.12), 0, 15.02, 0),
    put(block(6.2, 0.3, 4.4, 0.08), 0, 15.5, 0),
  ];
  for (const x of [-3.42, 3.42]) {
    for (const z of [2.2, -2.45]) parts.push(put(block(0.5, 14.2, 0.55, 0.06), x, 7.65, z));
    for (let i = 0; i <= ROWS; i++) parts.push(put(block(0.2, 0.26, 4.4, 0.04), x, rowY(i) + PITCH / 2, -0.1));
    for (const s of [-1, 1]) parts.push(put(new THREE.BoxGeometry(0.14, 8.2, 0.14).rotateX(s * 0.58), x, 7.6, -0.1));
  }
  for (let i = 0; i <= ROWS; i++) parts.push(put(block(6.4, 0.16, 0.3, 0.04), 0, rowY(i) + PITCH / 2, -2.4));
  return weld(parts.map((g) => made(FRAME, g)));
}

/** Six blades in one body. Every part knows its blade, so the shader can slide it. */
function bladeParts(full: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  GROUPS.forEach((group, i) => {
    const y = rowY(i);
    const add = (kind: number, g: THREE.BufferGeometry) => parts.push(part(i, made(kind, g)));
    add(BRUSHED, put(block(6.36, 2.08, 0.3, 0.07), 0, y, FACE + 0.15));
    add(PAINTED, put(block(6.04, 1.94, 4.6, 0.05), 0, y, FACE - 2.3));
    for (const s of [-1, 1]) {
      const x = s * 2.9;
      add(POLISHED, new THREE.CylinderGeometry(0.085, 0.085, 1.62, full ? 12 : 8).translate(x, y, FACE + 0.72));
      for (const k of [-0.62, 0.62]) add(POLISHED, new THREE.CylinderGeometry(0.07, 0.1, 0.44, 8).rotateX(Math.PI / 2).translate(x, y + k, FACE + 0.5));
      for (const k of [-0.88, 0.88]) add(POLISHED, new THREE.CylinderGeometry(0.075, 0.075, 0.07, 6).rotateX(Math.PI / 2).translate(s * 3.03, y + k, FACE + 0.32));
    }
    // one module per item in the group
    group.items.forEach((_, k) => add(PAINTED, put(block(0.48, 0.38, 0.12, 0.03), MODULE.from + MODULE.step * (k + 0.5), y + MODULE.y, FACE + 0.34)));
  });
  return weld(parts);
}

const TRACK = 0.03;

/** Wide, mid or narrow letters: whichever cut fills the blade at a good height. */
function nameParts(full: boolean) {
  const room = 5.3;
  const parts: THREE.BufferGeometry[] = [];
  GROUPS.forEach((g, i) => {
    const cut = (['wide', 'mid', 'tower'] as Width[]).find((w) => room / layout(g.name, w, TRACK).width > 0.62) ?? 'tower';
    const size = Math.min(room / layout(g.name, cut, TRACK).width, 0.92);
    const l = letters(g.name, { width: cut, depth: 0.03, bevel: 0, tracking: TRACK, curves: full ? 5 : 3 });
    l.letters.forEach((c) => parts.push(part(i, c.geometry.scale(size, size, size).translate(-room / 2 + c.x * size, rowY(i) + 0.21 - size / 2, FACE + 0.33))));
  });
  return weld(parts);
}

const SLIDE = {
  own: `attribute float aPart; flat varying float vPart; uniform float uOut[${ROWS}];`,
  move: 'vPart = aPart; transformed.z += uOut[int(aPart + .5)];',
};
const PARTS = `${SUMS}
flat varying float vPart; uniform float uOn[${ROWS}]; uniform float uOut[${ROWS}]; uniform float uWarm; const float COUNT[${ROWS}] = float[${ROWS}](${GROUPS.map((g) => g.items.length.toFixed(1)).join(', ')});`;

/** Light of a lamp on brushed metal: a streak across the brush marks. */
const STREAK = /* glsl */ `
  #if NUM_POINT_LIGHTS > 0
  vec3 acrossB = normalize(cross(normal, brush) + 1e-4), streak = vec3(0.);
  for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
    vec3 l = pointLights[i].position + vViewPosition; float d2 = dot(l, l); l /= sqrt(d2);
    vec3 h = normalize(l + geometryViewDir); float a = dot(brush, h) / .042, b = dot(acrossB, h) / .85, n = max(dot(normal, h), .01);
    streak += pointLights[i].color / d2 * exp(-(a * a + b * b) / (n * n)) * max(dot(normal, l), 0.);
  }
  reflectedLight.directSpecular += streak * diffuseColor.rgb * (3.2 + 2.6 * grain) * plate;
  #endif`;

const bladeSteel = () =>
  steel({
    name: 'rack-blade',
    color: '#FFFFFF',
    env: 0.42,
    ...SLIDE,
    head: PARTS,
    uniforms: S,
    surface: /* glsl */ `
      float bezel = step(vKind, .5), body = step(.5, vKind) * step(vKind, 1.5), rod = step(1.5, vKind);
      float row = vPart, on = uOn[int(row + .5)];
      vec2 q = vec2(vP.x, vP.y - (${TOP_ROW.toFixed(2)} - row * ${PITCH.toFixed(2)})), px = fwidth(q) + 1e-4;
      float plate = bezel * step(.9, vPn.z);
      float grain = (vnoise(vec2(q.x * 1.3, q.y * 95. + row * 50.)) - .5) * smoothstep(.7, .2, px.y * 95.) + (vnoise(vec2(q.x * .7 + 9., q.y * 24. + row * 9.)) - .5) * .7 * smoothstep(.7, .2, px.y * 24.);
      float worn = fbm(q * vec2(.8, 1.7) + row * 13.);
      /* vents fill what the modules leave free */
      float free = ${MODULE.from.toFixed(2)} + COUNT[int(row + .5)] * ${MODULE.step.toFixed(3)} + .10;
      vec4 hx = hexCell(q * 8.6);
      float mesh = plate * smoothstep(free, free + px.x, q.x) * step(q.x, 2.65) * smoothstep(.20 + px.y, .20, abs(q.y - ${MODULE.y.toFixed(2)}));
      float lodv = smoothstep(.25, .8, px.x * 8.6);
      float hole = mesh * mix(smoothstep(.40, .34, hexEdge(hx.xy)), .55, lodv);
      diffuseColor.rgb = bezel * vec3(.088, .078, .118) * (.62 + .62 * worn + grain * .5) + body * vec3(.040, .034, .058) * (.7 + .6 * worn) + rod * vec3(.62, .57, .74);
      diffuseColor.rgb *= 1. - .94 * hole;
      metalnessFactor = 1. - body * .3;
      roughnessFactor = clamp(bezel * (.36 + grain * .20 + (worn - .5) * .25) + body * .55 + rod * .16, .12, .9);
      /* the blade above hangs over this one */
      float over = row > .5 ? clamp((uOut[int(row - .5)] - uOut[int(row + .5)]) * 1.3, 0., 1.) : 0.;
      shut = 1. - .55 * over * smoothstep(.35, 1.05, q.y) * step(.5, vPn.z + vPn.y);
      /* chassis: louvres along the sides */
      float louvre = body * step(.6, abs(vPn.x)) * smoothstep(.15, .05, abs(fract(vP.z * 3.2) - .5)) * step(abs(q.y), .62);
      diffuseColor.rgb *= 1. - .8 * louvre;`,
    bend: /* glsl */ `
      vec3 brush = normalize((viewMatrix * vec4(1., 0., 0., 0.)).xyz);
      vec3 upN = normalize(geometryViewDir - brush * dot(geometryViewDir, brush));
      geometryNormal = normalize(mix(normal, upN, .7 * plate));`,
    shade: STREAK,
    glow: /* glsl */ `
      vec3 e = vec3(0.);
      /* a thin line of light along the top of every blade */
      e += (HOT * .7 + PALE * .9) * plate * smoothstep(.022 + px.y, .022, abs(q.y - .90)) * min(1., .05 / px.y) * step(abs(q.x), 2.6) * on * 1.5;
      e += VIOLET * plate * exp(-abs(q.y - .90) * 9.) * step(abs(q.x), 2.75) * on * .16;
      /* two lights on each module */
      float mx = (q.x - (${MODULE.from.toFixed(2)})) / ${MODULE.step.toFixed(3)}, id = floor(mx), r = h21(vec2(id, row + 2.));
      vec2 m = vec2((fract(mx) - .5) * ${MODULE.step.toFixed(3)}, q.y - (${MODULE.y.toFixed(2)}));
      float cap = body * step(.9, vPn.z) * step(${(FACE + 0.3).toFixed(2)}, vP.z);
      float led = smoothstep(.075 + px.x, .075, abs(m.x + .08)) * smoothstep(.022 + px.y, .022, abs(m.y - .09)) + smoothstep(.026 + px.x, .026, abs(m.x - .13)) * smoothstep(.026 + px.y, .026, abs(m.y - .09));
      float busy = mix(.55, 1.2, step(.35, fract(uTime * (.3 + r) + r * 9.)));
      e += mix(HOT * 1.2, PALE * 1.5, step(.6, r)) * cap * led * min(1., .05 / px.y) * busy * on * 1.8;
      e += VIOLET * hole * .28 * on;
      /* the light that runs down the rack */
      float wave = exp(-sq((vP.y - uWarm) * 1.6));
      e += (HOT * .8 + PALE * .3) * wave * (plate * .5 + rod * .4);
      /* sides and undersides catch the light of the bays */
      e += VIOLET * body * (1. - step(.9, vPn.z)) * exp(-abs(vP.z - ${FACE.toFixed(2)} + uOut[int(row + .5)]) * 1.1) * .22 * on;
      totalEmissiveRadiance += e;`,
  });

const frameSteel = () =>
  steel({
    name: 'rack-frame',
    color: '#FFFFFF',
    env: 0.45,
    head: `${SUMS}\nuniform float uWarm;`,
    uniforms: S,
    surface: /* glsl */ `
      float worn = fbm(vP.xy * 1.1 + vP.z);
      diffuseColor.rgb = vec3(.070, .060, .098) * (.6 + .8 * worn);
      roughnessFactor = .38 + (worn - .5) * .3; metalnessFactor = .95;
      /* square holes all the way up the posts */
      vec2 h = vec2(abs(vP.x) - 3.42, (fract(vP.y / .34) - .5) * .34), hp = fwidth(vP.xy) + 1e-4;
      float punched = step(.9, vPn.z) * step(1.2, vP.y) * step(vP.y, 14.3) * smoothstep(.075 + hp.x, .075, abs(h.x)) * smoothstep(.075 + hp.y, .075, abs(h.y)) * min(1., .12 / hp.y);
      diffuseColor.rgb *= 1. - .9 * punched;`,
    glow: /* glsl */ `
      float wave = exp(-sq((vP.y - uWarm) * 1.3));
      totalEmissiveRadiance += (HOT * .7 + PALE * .2) * wave * .5 * (1. - punched) + VIOLET * punched * .25 * smoothstep(1., -1., uWarm - vP.y);`,
  });

const paintSteel = () =>
  steel({
    name: 'rack-name',
    color: '#CDBDEB',
    metal: 0.1,
    rough: 0.6,
    ...SLIDE,
    head: PARTS,
    uniforms: S,
    surface: /* glsl */ `
      float on = uOn[int(vPart + .5)];
      /* paint wears off where hands and dust have been */
      float chip = smoothstep(.64, .72, fbm(vP.xy * vec2(9., 14.) + vPart * 5.));
      diffuseColor.rgb *= 1. - .4 * chip;`,
    glow: /* glsl */ `totalEmissiveRadiance += (PALE * .60 + HOT * .04) * (1. - .22 * chip) * mix(.06, 1., on) * step(.5, vPn.z) + PALE * exp(-sq((vP.y - uWarm) * 1.4)) * .8;`,
  });

/* ------------------------------------------------------------------ */
/* Cables, and the light behind the blades                              */
/* ------------------------------------------------------------------ */

const cableVert = /* glsl */ `
attribute float aSeed;
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW; flat varying float vSeed;
void main(){
  vUv = uv; vSeed = aSeed; vN = mat3(modelMatrix) * normal;
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const cableFrag = /* glsl */ `
${ECLIPSE}
uniform float uWarm;
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW; flat varying float vSeed;
void main(){
  vec3 v = normalize(vW - cameraPosition), n = normalize(vN);
  vec3 c = VOID * .8 + sheen(n, v, .55) * (.10 + .90 * gate(vW));
  float rim = pw(clamp(1. - abs(dot(n, v)), 0., 1.), 3.);
  c += VIOLET * rim * .10;
  float on = smoothstep(2., -4., uWarm - vW.y);
  /* some of them carry light */
  float live = step(.62, vSeed), run = fract(uTime * (.10 + .16 * vSeed) - vUv.x * 1.4 + vSeed * 17.);
  c += (HOT * .8 + PALE * .5 * step(.86, vSeed)) * live * (exp(-run * 9.) * smoothstep(0., .03, run) * 1.9 + .05) * on * (.35 + .65 * abs(dot(n, v)));
  /* and every plug glows */
  c += (HOT + PALE * .4) * exp(-vUv.x * 60.) * on * .9;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

/** Bundles from the back of every blade, down both sides, and away over the floor. */
function cableParts(full: boolean) {
  const rnd = seeded(5150);
  const parts: THREE.BufferGeometry[] = [];
  const add = (pts: [number, number, number][], r: number, n: number) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'centripetal'), full ? n : Math.round(n * 0.6), r, full ? 6 : 5);
    g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(rnd()), 1));
    parts.push(g);
  };
  const per = full ? 6 : 3;
  for (let i = 0; i < ROWS; i++) {
    for (let k = 0; k < per; k++) {
      const s = k % 2 ? 1 : -1;
      const x = s * (0.7 + rnd() * 2);
      const y = rowY(i) + (rnd() - 0.5) * 1.1;
      const lane = s * (3.95 + rnd() * 0.75);
      const z = -2.7 - rnd() * 0.5;
      add([[x, y, -2.1], [x + s * 0.4, y - 0.2, -3.3 - rnd() * 0.5], [lane, y - 1 - rnd() * 0.8, z - 0.3], [lane, Math.max(y - 5, 1.6) * 0.8, z + 0.6], [lane + s * 0.2, 0.75, z + 0.4], [lane + s * (1.2 + rnd()), 0.12, z + rnd() * 1.4]], 0.05 + rnd() * 0.05, 32);
    }
  }
  // down the front posts, where they can be seen from the front
  for (let k = 0; k < (full ? 8 : 4); k++) {
    const s = k % 2 ? 1 : -1;
    const x = s * (3.86 + (k >> 1) * 0.17);
    const w = (rnd() - 0.5) * 0.2;
    add([[s * 3.3, 15.35, 1.2 - k * 0.2], [x, 15.2, 1.9], [x + w, 12.4, 2.1], [x - w, 8, 2.2], [x + w * 1.4, 3.8, 2.1], [x, 1.1, 2.2], [x + s * 0.7, 0.16, 2.9 + rnd()], [x + s * (3 + rnd() * 2), 0.13, 3.4 + rnd() * 2]], 0.07 + rnd() * 0.045, 56);
  }
  // trunks across the floor
  for (let k = 0; k < (full ? 6 : 3); k++) {
    const s = k % 2 ? 1 : -1;
    const z = -1.6 + (k >> 1) * 1.4;
    add([[s * 3.6, 0.5, z], [s * 5.4, 0.2, z + rnd()], [s * 11, 0.18, z + 3 + rnd() * 4], [s * 19, 0.18, z + 1 + rnd() * 6], [s * (NAVE + 3), 0.18, z - 3 + rnd() * 6]], 0.14 + rnd() * 0.07, 48);
  }
  const out = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return out;
}

const bayFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uOn[${ROWS}]; uniform float uWarm;
centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  float row = clamp(floor((${(TOP_ROW + PITCH / 2).toFixed(3)} - vP.y) / ${PITCH.toFixed(2)} + .5), 0., ${(ROWS - 1).toFixed(1)});
  float on = uOn[int(row)];
  float run = .55 + .45 * sin(vP.x * 1.8 - uTime * 1.3 + row * 1.9);
  vec3 c = (HOT * .9 + PALE * .5) * on * run * 1.5 + PALE * exp(-sq((vP.y - uWarm) * 1.6)) * 1.6;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

/* ------------------------------------------------------------------ */

/** A drawer that weighs half a ton: it starts slowly, runs, and lands. */
const slide = (x: number) => {
  const k = clamp01(x);
  return k < 0.9 ? easeInOut(k / 0.9) : 1 - 0.012 * Math.sin(((k - 0.9) / 0.1) * Math.PI);
};

/** Stop 10: behind the wall stands one open rack with everything Sudarsan works with, against the eclipse. */
export function Rack({ full }: { full: boolean }) {
  const kit = useMemo(() => {
    const bays: THREE.BufferGeometry[] = [];
    for (let i = 0; i <= ROWS; i++) bays.push(new THREE.PlaneGeometry(6.1, 0.07).translate(0, rowY(i) + PITCH / 2, FACE - 0.05));
    return {
      frame: frameParts(),
      blades: bladeParts(full),
      names: nameParts(full),
      cables: cableParts(full),
      bays: weld(bays),
      frameMat: frameSteel(),
      bladeMat: bladeSteel(),
      nameMat: paintSteel(),
      cableMat: new THREE.ShaderMaterial({ vertexShader: cableVert, fragmentShader: cableFrag, uniforms: { ...U, ...S } }),
      bayMat: new THREE.ShaderMaterial({ vertexShader: plainVert, fragmentShader: bayFrag, uniforms: { ...U, ...S } }),
    };
  }, [full]);
  useEffect(() => () => Object.values(kit).forEach((x) => x.dispose()), [kit]);

  useAct(FROM, TO, () => {
    const t = env.t;
    moveGate(t);
    const idle = (env.time * 0.16) % 1.6; // now and then the light runs down again
    S.uWarm.value = t < 10.02 ? 17 - 20 * smooth(9.5, 10, t) : 17 - idle * 20;
    for (let i = 0; i < ROWS; i++) {
      S.uOut.value[i] = reach(i) * slide((t - 9.62 - i * 0.052) / 0.2);
      S.uOn.value[i] = smooth(9.56 + i * 0.06, 9.62 + i * 0.06, t);
    }
  });

  return (
    <Act from={FROM} to={TO}>
      <Hall />
      <group position={RACK}>
        <mesh geometry={kit.frame} material={kit.frameMat} />
        <mesh geometry={kit.blades} material={kit.bladeMat} frustumCulled={false} />
        <mesh geometry={kit.names} material={kit.nameMat} frustumCulled={false} />
        <mesh geometry={kit.cables} material={kit.cableMat} frustumCulled={false} />
        <mesh geometry={kit.bays} material={kit.bayMat} />
      </group>
      <Shaft full={full} />
    </Act>
  );
}
