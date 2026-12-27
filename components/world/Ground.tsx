'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { AVENUE, CITY, PLAZA_R, WALL_Z } from '@/lib/places';
import { COMMON, NOISE, VERT } from '@/lib/glsl';
import { Q, U } from '@/lib/world';

const frag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uWet;
centroid varying vec3 vW;
const float B = ${CITY.block.toFixed(1)};

/* a stream of lights along a lane: x across, y along */
float stream(float along, float speed, float gap, float seed){
  float k = along / gap - uTime * speed / gap + seed * 31.;
  float id = floor(k), f = fract(k);
  float on = step(.42, h11(id * 1.7 + seed * 91.));
  return on * smoothstep(0., .02, f) * exp(-f * 7.);
}

/* metres to the nearest crack: broken plates, seven metres wide, with crooked edges */
float shatter(vec2 p){
  p += (vec2(vnoise(p * .31), vnoise(p * .31 + 40.)) - .5) * 4.2 + (vec2(vnoise(p * 1.3 + 9.), vnoise(p * 1.3 + 70.)) - .5) * .9;
  vec2 q = p / 7.2, i = floor(q), f = fract(q); float d1 = 8., d2 = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y); float d = length(g + h22(i + g) * .92 - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return (d2 - d1) * 3.6;
}

void main(){
  vec2 p = vW.xz;
  float dist = distance(cameraPosition, vW);
  float px = max(fwidth(p.x), fwidth(p.y));
  bool city = p.y < ${(CITY.zFrom + 12).toFixed(1)} && p.y > ${(WALL_Z + 2).toFixed(1)} && abs(p.x) < ${(CITY.x + 12).toFixed(1)};
  float jitter = vnoise(p * .09);
  Grid g = grid(p, jitter);
  vec3 live = mix(VIOLET, RED, g.red), hot = mix(HOT, RED, g.red);
  float puddle = smoothstep(.42, .60, fbm(p * .16));
  float rough = fbm(p * vec2(1.7, .7));
  vec3 c = VOID * (.45 + rough * .55);

  if (city) {
    float built = smoothstep(0., .12, uBuild - (${CITY.zFrom.toFixed(1)} - p.y) / ${(CITY.zFrom - CITY.zTo).toFixed(1)} * .86 + .24);
    /* street grid between the blocks */
    vec2 r = abs(fract((p - vec2(${(-CITY.x).toFixed(1)}, ${CITY.zFrom.toFixed(1)})) / B) - .5) * B;   /* B/2 on a road centre */
    vec2 road = smoothstep(vec2(B * .5 - .12 - px), vec2(B * .5 - .02), r);
    float av = abs(p.x);
    float off = step(${AVENUE.toFixed(1)} - 1., av);
    float plaza = smoothstep(${PLAZA_R.toFixed(1)}, ${(PLAZA_R + 1.5).toFixed(1)}, distance(p, uHeart));
    float mesh = max(road.x, road.y) * off * plaza;
    c += live * mesh * .34 * built * mix(.3, 1., g.power);

    /* traffic: thin streaks on the side streets, dense lanes down the avenue */
    float lane = floor(p.x / B), row = floor(p.y / B);
    float sx = exp(-sq((B * .5 - r.x) / .16)), sy = exp(-sq((B * .5 - r.y) / .16));
    c += hot * (sx * stream(p.y, 22., 46., h11(lane + 7.)) + sy * stream(p.x, 18., 52., h11(row + 3.))) * off * plaza * 1.5 * g.power * built;
    if (av < 15. && plaza > .5) {
      float L = floor(av / 2.6), dir = p.x < 0. ? 1. : -1.;
      float a = exp(-sq((fract(av / 2.6) - .5) * 2.6 / .13));
      c += mix(live, PALE, .35 * (1. - g.red)) * a * stream(p.y * dir, 34. + L * 6., 38. + L * 9., L * 3.1 + dir) * step(L, 4.) * 1.9 * g.power * built;
    }

    /* the attack breaks the ground open, plate by plate */
    float d = distance(p, uHeart);
    float reach = uBreach - d - jitter * 26.;
    if (uBreach > 0. && reach > -30. && uShield < d + 8.) {
      float tip = smoothstep(26., 0., abs(reach));
      float gap = shatter(p), some = smoothstep(.30, .62, vnoise(p * .055 + 3.));
      float wide = .05 + .13 * some;
      float line = smoothstep(wide + px, wide * .4, gap) * min(1., wide * 2.2 / px);
      /* light travels outward through the cracks */
      float pulse = .55 + .9 * pw(.5 + .5 * sin(d * .16 - uTime * 2.4 + jitter * 5.), 5.);
      vec3 molten = RED * 2.3 + vec3(1., .42, .34) * line * (.35 + 1.1 * tip);
      c += (molten * line * (.25 + .75 * some) + RED * exp(-gap * 1.5) * .20 * (.3 + .7 * some)) * pulse * max(g.red, tip * .9) * (1. - smoothstep(0., 8., uShield - d));
      c += RED * mesh * .5 * g.red;
    }

    /* plaza paving: rings around the middle */
    float rings = (1. - smoothstep(.05, .05 + px * 1.5, abs(fract(d / 6.) - .5) * 6.)) * (1. - plaza);
    c += live * rings * .20 * mix(.15, 1., g.power);
    /* the shield's wave is violet, whatever it runs over */
    c += HOT * g.front * (.8 + 1.2 * vnoise(p * .8));
  }

  /* wet asphalt mirrors the glow at the end of the street */
  vec3 v = normalize(vW - cameraPosition);
  float graze = pw(1. - abs(v.y), 4.);
  vec3 rfl = skyBase(normalize(vec3(v.x, abs(v.y) + .02, v.z)));
  c += rfl * graze * (.35 + .9 * puddle) * .55;
  c = haze(c, vW);
  float a = city ? mix(1., mix(.80, .46, puddle), uWet) : 1.;
  a = mix(a, 1., clamp(1. - exp(-pw(dist * uFog, 1.4)), 0., 1.));
  gl_FragColor = vec4(c, a);
}`;

/** Wet streets: the grid, the traffic, the attack and the shield's shockwave. */
export function Ground({ wet }: { wet: boolean }) {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms: { ...U, uWet: wet ? Q.uWet : { value: 0 } }, transparent: true, depthWrite: true }), [wet]);
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[60, 0, -340]} renderOrder={-1}>
      <planeGeometry args={[1700, 1700]} />
    </mesh>
  );
}
