'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { AVENUE, CITY, CLEAR, DECK, PLAZA, ROOF } from '@/lib/places';
import { COMMON, NOISE } from '@/lib/glsl';
import { env, Q, seeded, U } from '@/lib/world';
import { Act, useAct } from './Act';
import { STOP } from '@/lib/stops';

const vert = /* glsl */ `
attribute vec4 aPos;  /* x, z, height, seed */
attribute vec4 aDim;  /* width, depth, when it gets built 0..1, kind */
uniform float uBuild, uMirror;
centroid varying vec3 vW; centroid varying vec2 vF;
/* the same across a whole wall. Without "flat" they differ by a hair from pixel to pixel, which the random functions turn into noise */
flat varying vec2 vS; flat varying vec3 vN; flat varying float vSeed, vRise, vPlan, vKind, vWhen;
void main(){
  float h = aPos.z;
  vec3 w = vec3(aPos.x + position.x * aDim.x, position.y * h, aPos.y + position.z * aDim.y);
  vN = normal;
  if (abs(normal.x) > .5) { vF = vec2((position.z + .5) * aDim.y, position.y * h); vS = vec2(aDim.y, h); }
  else if (abs(normal.z) > .5) { vF = vec2((position.x + .5) * aDim.x, position.y * h); vS = vec2(aDim.x, h); }
  else { vF = (position.xz + .5) * aDim.xy; vS = aDim.xy; }
  vSeed = aPos.w; vKind = aDim.w; vWhen = aDim.z;
  vRise = clamp((uBuild - aDim.z) / .10, 0., 1.);
  vPlan = clamp((uBuild - aDim.z + .34) / .16, 0., 1.) * smoothstep(0., .06, uBuild);
  vW = w; w.y *= uMirror;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;

const frag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uMirror;
centroid varying vec3 vW; centroid varying vec2 vF;
flat varying vec2 vS; flat varying vec3 vN; flat varying float vSeed, vRise, vPlan, vKind, vWhen;
const float RU = 1.18;  /* height of one rack unit */
const float CW = .58;   /* width of one light */
void main(){
  bool roof = vN.y > .5;
  vec2 fw = fwidth(vF) + 1e-4;
  vec2 e = min(vF, vS - vF);
  float line = 1. - smoothstep(.6, 1.9, min(e.x / fw.x, e.y / fw.y));
  Grid g = grid(vW.xz, h11(vSeed * 57.));
  vec3 live = mix(VIOLET, RED, g.red);
  vec3 hot = mix(HOT, RED, g.red);

  /* not built yet: the plan, drawn in light, with a bright edge where it is being poured */
  float level = vRise * vS.y;
  if (roof ? vRise < 1. : vF.y > level) {
    float grid4 = roof ? 0. : (1. - smoothstep(.5, 1.6, abs(fract(vF.y / 8.) - .5) * 8. / fw.y)) * .35;
    float a = max(line, grid4) * vPlan * step(vRise, .999);
    if (a < .22) discard;
    /* the plan runs ahead of the work, brightest just before a tower goes up */
    float soon = smoothstep(.0, 1., vPlan) * smoothstep(-.34, -.02, uBuild - vWhen);
    vec3 c = mix(mix(VIOLET * .26, HOT * .62, soon), PALE * 1.5, smoothstep(6., 0., vF.y - level) * step(.001, vRise)) * a;
    gl_FragColor = vec4(mix(c, skyBase(normalize(vW - cameraPosition)), 1. - exp(-pw(distance(vW, cameraPosition) * uFog * .7, 1.4))), 1.);
    return;
  }

  vec3 c = VOID * (1.1 + .8 * h21(vec2(floor(vF.y / RU), vSeed * 40.)));
  /* fresh out of the mould: the top still glows where the tower is growing */
  if (vRise < 1. && !roof) c += HOT * exp(-(level - vF.y) * .55) * 1.6;

  if (!roof) {
    vec2 cell = vec2(vF.x / CW, vF.y / RU);
    vec2 id = floor(cell), q = fract(cell);
    float unit = h21(vec2(id.y, floor(vSeed * 977.)) + vN.xz * 3.);
    float on = h21(id + vec2(vSeed * 311., unit * 17.));
    float lod = smoothstep(.30, 1.05, max(fw.x / CW, fw.y / RU));

    /* drive lights: small, many, some of them blinking */
    float dens = mix(.20, .66, h11(vSeed * 13.7)) * step(.24, unit) * step(unit, .90);
    float lit = step(1. - dens, on);
    float blink = mix(1., step(.35, fract(uTime * (.25 + on * 1.7) + on * 9.)), step(.72, h11(on * 91.)));
    float led = smoothstep(.36, .26, abs(q.x - .5)) * smoothstep(.20, .12, abs(q.y - .46));
    float small = mix(led * lit * blink, dens * .20, lod);
    vec3 tint = mix(live, mix(PALE, RED, g.red), step(.80, h11(on * 47.)) * .85);
    c += tint * small * (1.1 + 1.6 * h11(on * 23.)) * g.power;

    /* a few units are one long bar of light */
    float bar = step(.90, unit) * smoothstep(.12, .05, abs(q.y - .5)) * smoothstep(0., .5, e.x);
    c += hot * mix(bar, step(.90, unit) * .16, lod) * 1.5 * g.power;

    if (vS.x > 60.) c *= .10 + .75 * smoothstep(20., 0., vS.y - vF.y);
    /* seams between units */
    c *= mix(smoothstep(.02, .09, min(q.y, 1. - q.y)) * .7 + .3, 1., lod);

    /* some towers carry a light down every corner */
    float strip = 1. - smoothstep(.10, .10 + fw.x * 1.4, e.x);
    c += hot * strip * step(.62, vKind) * 1.25 * g.power;

    /* street light washing up the wall, and the attack climbing it */
    c += live * exp(-vF.y * .13) * .20 * g.power;
    float climb = smoothstep(vS.y * .1, 0., vF.y - (uBreach - distance(vW.xz, uHeart) - h11(vSeed * 57.) * 26.) * .75);
    float crack = smoothstep(.055, .0, abs(vnoise(vec2(vF.x * .55, vF.y * .22) + vSeed * 90.) - .5));
    float scan = step(.55, h21(vec2(id.y, floor(uTime * 2.4) + vSeed)));
    c += RED * g.red * climb * (crack * 1.7 + (1. - lod * .5) * scan * step(.55, on) * .55 + .05);
    c += hot * g.front * (line * 1.5 + exp(-vF.y * .13) * 1.6 + small * 2. + .05);
  } else {
    /* roofs: dark plant with a warning light and a rim that catches the sky */
    float rim = 1. - smoothstep(.12, .12 + max(fw.x, fw.y) * 1.5, min(e.x, e.y));
    c += live * rim * (.20 + 1.2 * step(.62, vKind)) * g.power;
    vec2 m = vF - vS * .5;
    c += hot * smoothstep(.55, .25, length(m)) * step(.5, vKind) * (.5 + .5 * sin(uTime * 2.4 + vSeed * 60.)) * 2. * g.power;
  }

  /* the eclipse catches walls that face it, and grazing edges */
  vec3 v = normalize(cameraPosition - vW);
  float back = max(dot(vN, SUN), 0.);
  c += (DEEP * .30 * back + HOT * .10 * pw(1. - abs(dot(vN, v)), 5.) * max(-v.z * -1., 0.)) * uSun;
  c += (PALE * .35 + VIOLET * .3) * uFlash * (.02 + .34 * max(dot(vN, normalize(vec3(.4, .7, .5))), 0.));
  c = haze(c, vW);
  gl_FragColor = vec4(c * (uMirror < 0. ? .62 : 1.), 1.);
}`;

interface Tower {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  seed: number;
  when: number;
  kind: number;
}

/** The same city every time: blocks on a grid, tallest around the plaza. */
function plan(dense: boolean): Tower[] {
  const rnd = seeded(20260612);
  // the building that carries the name. It stands from the first frame
  const out: Tower[] = [{ x: 0, z: (DECK.from + DECK.to) / 2, w: DECK.half * 2, d: DECK.to - DECK.from, h: ROOF[1] - 0.3, seed: 0.317, when: -1, kind: 0.7 }];
  const { x: X, zFrom, zTo, block } = CITY;
  for (let z = zFrom; z > zTo; z -= block) {
    for (let x = -X; x <= X; x += block) {
      const r = [rnd(), rnd(), rnd(), rnd(), rnd(), rnd(), rnd(), rnd()];
      const px = x + (r[0] - 0.5) * 3;
      const pz = z + (r[1] - 0.5) * 3;
      const w = 7.2 + r[2] * 4.2;
      const d = 7.2 + r[3] * 4.2;
      const side = Math.abs(px) - w / 2;
      if (side < AVENUE) continue;
      if (CLEAR.some(([cx, cz, cr]) => Math.hypot(px - cx, pz - cz) < cr + 5)) continue;
      const far = Math.abs(px) > 100;
      if (!dense && (r[4] < (far ? 0.55 : 0.18))) continue;
      if (r[4] < 0.05) continue;
      const heart = Math.exp(-((Math.hypot(px * 0.8, pz - PLAZA[2]) / 150) ** 2));
      const street = side < AVENUE + 16 ? 1 : 0;
      let h = 9 + Math.pow(r[5], 2.1) * 30 + heart * (14 + 34 * r[6]) + street * (6 + r[6] * 12);
      // keep the view from the roof open
      if (pz > -40) h = Math.min(h, 26 + r[6] * 8);
      out.push({ x: px, z: pz, w, d, h, seed: r[7], when: ((zFrom - pz) / (zFrom - zTo)) * 0.86 + r[6] * 0.13, kind: r[5] * 0.6 + r[3] * 0.4 });
    }
  }
  return out;
}

export function City({ full }: { full: boolean }) {
  const { geo, mats } = useMemo(() => {
    const towers = plan(full);
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = box.index;
    g.setAttribute('position', box.getAttribute('position'));
    g.setAttribute('normal', box.getAttribute('normal'));
    const a = new Float32Array(towers.length * 4);
    const b = new Float32Array(towers.length * 4);
    towers.forEach((t, i) => {
      a.set([t.x, t.z, t.h, t.seed], i * 4);
      b.set([t.w, t.d, t.when, t.kind], i * 4);
    });
    g.setAttribute('aPos', new THREE.InstancedBufferAttribute(a, 4));
    g.setAttribute('aDim', new THREE.InstancedBufferAttribute(b, 4));
    g.instanceCount = towers.length;
    const make = (mirror: number) =>
      new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms: { ...U, uMirror: { value: mirror } }, side: mirror < 0 ? THREE.BackSide : THREE.FrontSide });
    return { geo: g, mats: [make(1), make(-1)] };
  }, [full]);
  useEffect(
    () => () => {
      geo.dispose();
      mats.forEach((m) => m.dispose());
    },
    [geo, mats],
  );
  const mirror = useRef<THREE.Mesh>(null);
  useAct(0.9, STOP.vaults + 0.6, () => {
    if (mirror.current) mirror.current.visible = env.warm || Q.uWet.value > 0.02;
  });
  return (
    <>
      <mesh geometry={geo} material={mats[0]} frustumCulled={false} />
      {/* the same city upside down, seen through the wet street: a true reflection for one more draw call */}
      {full && (
        <Act from={0.9} to={STOP.vaults + 0.6}>
          <mesh ref={mirror} geometry={geo} material={mats[1]} frustumCulled={false} renderOrder={-2} />
        </Act>
      )}
    </>
  );
}
