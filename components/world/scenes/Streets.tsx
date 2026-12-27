'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { site } from '@/content/site';
import { COMMON, NOISE } from '@/lib/glsl';
import { layout, letters, paint, type Width } from '@/lib/glyphs';
import { CITY, GATES_Z, RAIL, type V3 } from '@/lib/places';
import { STOP } from '@/lib/stops';
import { clamp01, easeOut, env, lerp, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';
import { crateGeometry, cratePaint } from '../parts/crate';
import { STREETS } from '../shots/streets';

const FROM = 1;
const TO = 4.1;

/* ------------------------------------------------------------------ */
/* Shared: small geometry, steel, lines of light                        */
/* ------------------------------------------------------------------ */

type P2 = [number, number];
type Disposable = { dispose: () => void };
type Uniforms = Record<string, THREE.IUniform>;

/** A box. `turn` rolls it around Z. */
function box(w: number, h: number, d: number, x: number, y: number, z: number, turn = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (turn) g.rotateZ(turn);
  g.translate(x, y, z);
  return g;
}

/** A flat outline made solid along Z, from z to z + depth. */
function slab(points: P2[], z: number, depth: number, bevel = 0): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const edge = { bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 };
  const g = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, ...edge });
  g.translate(0, 0, z + bevel);
  return g;
}

/** Joins parts into one mesh. The tag of each part tells the shader what it is. */
function weld(parts: [THREE.BufferGeometry, number?][]): THREE.BufferGeometry {
  return mergeGeometries(
    parts.map(([g, tag = 0]) => {
      const n = g.index ? g.toNonIndexed() : g;
      n.deleteAttribute('uv');
      n.setAttribute('aTag', new THREE.BufferAttribute(new Float32Array(n.getAttribute('position').count).fill(tag), 1));
      return n;
    }),
  );
}

/** Everything on the avenue is poured in the same sweep as the towers beside it. */
const POUR = /* glsl */ `
float age(float z){ return uBuild - .30 - (${CITY.zFrom.toFixed(1)} - z) * ${(0.86 / (CITY.zFrom - CITY.zTo)).toFixed(6)}; }`;

const PLATES = /* glsl */ `
/* x: dark joints between steel plates, y: a row of bolts on each side of them. Both fade before they get too fine to draw */
vec2 plates(vec2 q, vec2 s){
  vec2 f = fwidth(q) + 1e-4, d = (.5 - abs(fract(q / s) - .5)) * s, k = (fract(q / .6) - .5) * .6;
  vec2 l = (1. - smoothstep(vec2(.015), vec2(.015) + f * 1.5, d)) * (1. - smoothstep(s * .08, s * .3, f));
  float w = max(f.x, f.y), near = min(length(vec2(k.x, d.y - .17)), length(vec2(d.x - .17, k.y)));
  return vec2(max(l.x, l.y), (1. - smoothstep(.04, .04 + w * 1.5, near)) * (1. - smoothstep(.02, .07, w)));
}`;

/** Any steel part: rain streaks, plates and bolts, and the eclipse mirrored in wet metal seen at a low angle. */
const WEAR = /* glsl */ `
  vec3 side = abs(vON);
  vec2 q = side.x > .6 ? vO.zy : side.y > .6 ? vO.xz : vO.xy;
  float dirt = vnoise(vec2(q.x * 5., q.y * .3)) * .5 + vnoise(vec2(q.x * 17., q.y * .9)) * .3 + vnoise(q * .6) * .2;
  vec2 joint = plates(q + .37, vec2(4.8, 3.6));
  roughnessFactor = clamp(roughnessFactor + (dirt - .5) * .5 - joint.y * .15, .16, .95);
  diffuseColor.rgb *= (.5 + .8 * dirt) * (1. - joint.x * .85) * (1. + joint.y * 1.6);
  vec3 V = normalize(vP - cameraPosition);
  float off = sqrt(max(2. - 2. * dot(reflect(V, N), SUN), 0.));
  float wet = pw(1. - abs(dot(N, V)), 4.) * (.35 + .8 * dirt) * (1. - joint.x) * uSun * sky;
  e += (HOT * .30 * exp(-off * 3.) * smoothstep(.10, .20, off) + PALE * .75 * exp(-abs(off - .172) * 16.)) * wet;`;

/**
 * Gives a standard material the haze of the film and a few lines of GLSL. They
 * may change diffuseColor and roughnessFactor, add light to `e`, and lower
 * `sky` where the lamps and the sky cannot reach.
 * vP, N: world position and normal. vO, vON: the same on the part itself.
 * `move` may shift the vertex `at` before it is placed in the world.
 */
function dress(m: THREE.MeshStandardMaterial, body: string, extra: Uniforms = {}, head = '', move = '') {
  m.fog = false;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, extra);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aTag;\nvarying vec3 vO, vON, vP, vQ; centroid varying float vTag;\n${move && head}`)
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        mat4 place = modelMatrix;
        #ifdef USE_INSTANCING
          place = modelMatrix * instanceMatrix;
        #endif
        vec3 at = position;
        ${move}
        transformed = at;
        vO = position; vON = normal; vTag = aTag;
        vP = (place * vec4(at, 1.)).xyz; vQ = mat3(place) * normal;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vO, vON, vP, vQ; centroid varying float vTag;\n${NOISE}\n${COMMON}\n${POUR}\n${PLATES}\n${head}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nfloat sky = 1.;\n{ vec3 e = vec3(0.), N = normalize(vQ);\n${body}\ntotalEmissiveRadiance += e; }`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        reflectedLight.directDiffuse *= sky; reflectedLight.directSpecular *= sky; reflectedLight.indirectSpecular *= sky;
        /* the lamps turn red on the way to the attack: none of it shows before the lights are out */
        vec2 cap = vec2(reflectedLight.directDiffuse.b, reflectedLight.directSpecular.b) * .7 + (1. - uPower) * 9.;
        reflectedLight.directDiffuse.r = min(reflectedLight.directDiffuse.r, cap.x); reflectedLight.directSpecular.r = min(reflectedLight.directSpecular.r, cap.y);
        /* in the dark they only skim the steel */
        reflectedLight.directSpecular /= 1. + (1. - uPower) * 4. * reflectedLight.directSpecular.r;`,
      )
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = haze(gl_FragColor.rgb, vP);');
  };
  m.customProgramCacheKey = () => head + move + body;
  return m;
}

const steel = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ color: '#2C2839', metalness: 1, roughness: 0.4, ...o });

/** A straight line of light. `run` is where it lies on a longer path, so light can travel along it. */
interface Line {
  a: V3;
  b: V3;
  /** Half its width. */
  w: number;
  group: number;
  run?: P2;
  cuts?: number;
}
/** Group 0 is the track, the others are the gates. */
const GROUPS = 1 + GATES_Z.length;

const lineVert = /* glsl */ `
attribute vec3 aDir;
attribute vec4 aLine; /* side, half width, group, place along the path */
uniform float uMirror, uGain[${GROUPS}], uReach[${GROUPS}];
centroid varying vec3 vW; centroid varying float vX, vRun, vReach, vGain, vGroup;
void main(){
  vec3 w = position, dir = aDir;
  vW = w;
  w.y *= uMirror; dir.y *= uMirror;
  vec3 v = w - cameraPosition;
  /* never thinner than a pixel: far lines get dimmer instead of breaking up */
  float wide = max(aLine.y, length(v) * .0009);
  w += normalize(cross(dir, v)) * aLine.x * wide;
  int g = int(aLine.z + .5);
  vX = aLine.x; vRun = aLine.w; vReach = uReach[g]; vGroup = aLine.z;
  vGain = uGain[g] * mix(1., aLine.y / wide, .6);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;

const lineFrag = /* glsl */ `
${COMMON}
${POUR}
uniform float uMirror;
centroid varying vec3 vW; centroid varying float vX, vRun, vReach, vGain, vGroup;
void main(){
  float old = age(vW.z);
  if (old < 0. || vRun > vReach) discard;
  float k = 1. - abs(vX);
  /* pulses: along the track toward the plaza, and up and over each gate in turn */
  float flow = vGroup < .5 ? exp(-fract(vW.z / 58. + uTime * .62) * 5.) : exp(-abs(vRun - fract(uTime * .34 - vGroup * .13) * 1.5) * 14.);
  vec3 c = mix(HOT * 1.1, PALE * 2., smoothstep(.15, .8, k)) * vGain * (.85 + .9 * flow);
  c += PALE * 3. * (exp(-old * 60.) + exp(-(vReach - vRun) * 30.) * step(vReach, .999));
  c = haze(c, vW);
  gl_FragColor = vec4(c * (uMirror < 0. ? .75 : 1.), smoothstep(0., .45, k));
}`;

function lineGeometry(lines: Line[]) {
  const pos: number[] = [];
  const dir: number[] = [];
  const info: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  for (const { a, b, w, group, run = [0, 0], cuts = 1 } of lines) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const d = to.clone().sub(from).normalize();
    for (let i = 0; i <= cuts; i++) {
      p.copy(from).lerp(to, i / cuts);
      const n = pos.length / 3;
      for (const s of [-1, 1]) {
        pos.push(p.x, p.y, p.z);
        dir.push(d.x, d.y, d.z);
        info.push(s, w, group, lerp(run[0], run[1], i / cuts));
      }
      if (i < cuts) idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
  g.setAttribute('aLine', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  return g;
}

/** Brightness of each group of lines, and how far along its path the light has come. */
const gain = { uGain: { value: new Array<number>(GROUPS).fill(1) }, uReach: { value: new Array<number>(GROUPS).fill(1) } };

function lineMaterial(mirror: 1 | -1) {
  return new THREE.ShaderMaterial({
    vertexShader: lineVert,
    fragmentShader: lineFrag,
    uniforms: { ...U, ...gain, uMirror: { value: mirror } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

/** Dark shapes for the reflection in the wet street. */
function shadeMaterial(extra: Uniforms = {}, head = '', move = '') {
  return new THREE.ShaderMaterial({
    vertexShader: /* glsl */ `
attribute float aTag;
${head}
centroid varying vec3 vP;
void main(){
  vec3 at = position;
  ${move}
  vP = at; at.y *= -1.;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}`,
    fragmentShader: /* glsl */ `
${COMMON}
${POUR}
centroid varying vec3 vP;
void main(){
  if (age(vP.z) < 0. || vP.y < 0.) discard;
  gl_FragColor = vec4(haze(VOID, vP), 1.);
}`,
    uniforms: { ...U, ...extra },
    side: THREE.DoubleSide,
  });
}

/** Builds a set of parts once for each plan, and frees them afterwards. */
function useKit<P, T extends { made: Disposable[] }>(make: (plan: P) => T, plan: P): T {
  const kit = useMemo(() => make(plan), [make, plan]);
  useEffect(() => () => kit.made.forEach((d) => d.dispose()), [kit]);
  return kit;
}

/* ------------------------------------------------------------------ */
/* The track                                                            */
/* ------------------------------------------------------------------ */

/** Cars follow each other at this distance, nose to nose. */
const PITCH = 17;
const CAR = 11.6;
const SPEED = 17;
/** The train comes round again after this many metres. */
const LOOP = 272;
/** Cars disappear inside the buffer at the end of the track. */
const MOUTH = RAIL.to + 11;

/** Where the train is. The track reads it too, for the light under each car and the trail behind it. */
const train = { uHead: { value: RAIL.from }, uRun: { value: 1 }, uCars: { value: 10 } };

const RIDE = /* glsl */ `
uniform float uHead, uRun, uCars;
/* metres behind the nose of the car ahead of this point */
float behind(float z){ float s = mod(z - uHead, ${LOOP.toFixed(1)}); return s - min(floor(s / ${PITCH.toFixed(1)}), uCars - 1.) * ${PITCH.toFixed(1)}; }
/* light on a surface from an endless line along Z at (x, y) */
float strip(vec2 at){
  vec2 d = at - vP.xy; float r = length(d) + .03;
  return (max(dot(normalize(vQ).xy, d / r), 0.) + .45 * abs(normalize(vQ).z)) / (r + .16);
}`;

const X = RAIL.x;
const Y = RAIL.y;

const trackBody = /* glsl */ `
  float old = age(vP.z);
  if (old < 0.) discard;
  /* the deck keeps the sky and the lamps off whatever lies right below it */
  sky = 1. - mix(.35, .93, smoothstep(.3, .8, N.y)) * smoothstep(5.4, 6.8, vO.y) * step(vO.y, ${(Y - 0.27).toFixed(2)});
  ${WEAR}
  float dim = .35 + .65 * dirt;
  /* the hot lines on the lower edges light the beam, its ribs and the pylons */
  e += HOT * (strip(vec2(${(X - 1.62).toFixed(2)}, ${(Y - 2).toFixed(2)})) + strip(vec2(${(X + 1.62).toFixed(2)}, ${(Y - 2).toFixed(2)}))) * .085 * uPower * dim;
  e += HOT * smoothstep(.6, .9, -N.y) * step(6., vO.y) * (.015 + .11 * exp(-abs(1.5 - abs(vO.x - ${X.toFixed(1)})) * 2.6)) * uPower * dim;
  float b = behind(vP.z);
  float under = smoothstep(.2, 1.2, b) * smoothstep(${CAR.toFixed(1)}, ${(CAR - 1).toFixed(1)}, b);
  e += mix(HOT, PALE, .3) * (strip(vec2(${(X - 2.2).toFixed(2)}, ${(Y - 0.6).toFixed(2)})) + strip(vec2(${(X + 2.2).toFixed(2)}, ${(Y - 0.6).toFixed(2)}))) * .13 * under * uPower * dim;
  /* the rail glows where a car has just passed */
  float gone = b - ${CAR.toFixed(1)};
  if (vTag > .5) {
    float hot = step(0., gone) * exp(-max(gone, 0.) * .42);
    float ahead = exp(-mod(uHead - vP.z, ${LOOP.toFixed(1)}) * .12);
    vec2 r = abs(vP.xy - vec2(${X.toFixed(2)}, ${(Y + 0.17).toFixed(2)}));
    float rim = smoothstep(.09, .03, abs(N.y) > .5 ? abs(r.x - .24) : abs(r.y - .13));
    e += mix(VIOLET, PALE, hot * hot * rim) * hot * (.3 + 1.7 * rim) * uRun + mix(HOT, PALE, rim) * ahead * (.12 + .8 * rim) * uPower;
  }
  e += PALE * 3. * exp(-old * 60.);`;

function makeTrack(full: boolean) {
  const long = RAIL.from - RAIL.to;
  const parts: [THREE.BufferGeometry, number?][] = [];
  const half: P2[] = [
    [1.9, 0],
    [1.9, -0.26],
    [1.45, -0.36],
    [1.08, -1.72],
    [1.42, -1.8],
    [1.42, -2],
  ];
  parts.push([slab([...half, ...half.map(([x, y]): P2 => [-x, y]).reverse()], RAIL.to, long)]);
  parts.push([box(0.56, 0.34, long, 0, 0.17, RAIL.to + long / 2), 1]);
  for (const s of [-1, 1]) for (const y of [-0.8, -1]) parts.push([box(0.09, 0.09, long, s * 1.42, y, RAIL.to + long / 2)]);
  const every = full ? 2 : 4;
  for (let z = RAIL.from - 1; z > MOUTH; z -= every) {
    for (const s of [-1, 1]) {
      const rib: P2[] = [
        [s * 1.4, -0.3],
        [s * 1.82, -0.24],
        [s * 1.42, -1.82],
        [s * 1.04, -1.74],
      ];
      parts.push([slab(rib, z, 0.12)]);
    }
    parts.push([box(2.7, 0.2, 0.2, 0, -2.1, z + 0.06)]);
  }
  // Y-shaped pylons, one every 24 metres
  const arm: P2[] = [
    [0.95, 0],
    [0.62, 3.4],
    [2.05, 6.4],
    [2.05, 6.8],
    [1.15, 6.8],
  ];
  const wye: P2[] = [...arm, [0, 4.5], ...arm.map(([x, y]): P2 => [-x, y]).reverse()];
  for (let z = -32; z > MOUTH; z -= 24) {
    const p = slab(wye, z - 0.8, 1.6, 0.09);
    p.translate(0, -Y, 0);
    parts.push([p], [box(3.3, 0.5, 3.6, 0, 0.25 - Y, z)], [box(3.5, 0.26, 2.2, 0, -2.25, z)], [box(4.1, 0.5, 0.5, 0, -0.2, z)]);
  }
  // the buffer: a closed steel dock that the cars run into
  const mid = RAIL.to + 6;
  for (const s of [-1, 1]) parts.push([box(0.8, 8.5, 12, s * 3, 1.65, mid)], [box(1.3, 9.8, 1.6, s * 3.2, 1.6, MOUTH + 1)]);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 5; k++) parts.push([box(0.3, 8.7, 0.36, s * 3.5, 1.65, RAIL.to + 0.9 + k * 2.1)]);
    for (const y of [-0.4, 3.9]) parts.push([box(0.22, 0.3, 10.4, s * 3.46, y, RAIL.to + 5.2)]);
  }
  parts.push([box(6.8, 0.8, 12, 0, 5.5, mid)], [box(6.8, 0.7, 12, 0, -2.4, mid)], [box(6.8, 8.6, 1, 0, 1.6, RAIL.to + 0.5)]);
  parts.push([box(7.7, 1.3, 1.6, 0, 5.85, MOUTH + 1)], [box(7.7, 1.3, 1.6, 0, -2.65, MOUTH + 1)]);
  const pier = slab(
    [
      [-3, 0],
      [3, 0],
      [2.2, 2.2],
      [3.2, 6.5],
      [-3.2, 6.5],
      [-2.2, 2.2],
    ],
    mid - 3,
    6,
    0.15,
  );
  pier.translate(0, -Y, 0);
  parts.push([pier]);
  const body = weld(parts);
  body.translate(X, Y, 0);
  const mat = dress(steel(), trackBody, train, RIDE);
  const shade = shadeMaterial();
  return { body, mat, shade, made: [body, mat, shade] };
}

/** One hot line along each lower edge of the beam, and a frame around the mouth of the buffer. */
function trackLines(): Line[] {
  const lines: Line[] = [-1, 1].map((s) => ({ a: [X + s * 1.47, Y - 1.98, RAIL.from], b: [X + s * 1.47, Y - 1.98, MOUTH], w: 0.05, group: 0, cuts: 40 }));
  const z = MOUTH + 1.9;
  const loop: V3[] = [
    [X - 2.6, Y - 1.95, z],
    [X - 2.6, Y + 5.15, z],
    [X + 2.6, Y + 5.15, z],
    [X + 2.6, Y - 1.95, z],
  ];
  loop.forEach((a, i) => lines.push({ a, b: loop[(i + 1) % 4], w: 0.06, group: 0 }));
  return lines;
}

function Track({ full }: { full: boolean }) {
  const kit = useKit(makeTrack, full);
  return (
    <>
      <mesh geometry={kit.body} material={kit.mat} frustumCulled={false} />
      {full && <mesh geometry={kit.body} material={kit.shade} frustumCulled={false} renderOrder={-2} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The train                                                            */
/* ------------------------------------------------------------------ */

const STEPS = [
  { text: 'Build', tone: '#3A0E4C' },
  { text: 'Test', tone: '#2B1766' },
  { text: 'Deploy', tone: '#150A26' },
];

/** Side view of the lead unit: distance from the nose, height above the deck. */
const NOSE: P2[] = [
  [0, 0.1],
  [0.3, 0.95],
  [2.7, 2.9],
  [4.9, 3.9],
  [11.6, 3.9],
  [11.6, -0.4],
  [1.1, -0.4],
];

const carBody = /* glsl */ `
  if (age(vP.z) < 0. || vP.z < ${MOUTH.toFixed(1)}) discard;
  ${WEAR}
  if (vTag > 1.5) e += (vTag > 2.5 ? PALE * 6. : mix(HOT, PALE, .45) * 2.4) * uPower;
  e += HOT * exp(-max(vO.y + .5, 0.) * 2.2) * .22 * uPower * step(vTag, .5);
  if (vTag > .5 && vTag < 1.5 && abs(vON.x) > .9) {
    /* one line of light follows the outline of the lead unit */
    vec2 p = vec2(vO.z, vO.y); float d = 1e3, s = 1.;
    for (int i = 0, j = ${NOSE.length - 1}; i < ${NOSE.length}; j = i, i++) {
      vec2 a = uNose[j] - uNose[i], w = p - uNose[i];
      vec2 r = w - a * clamp(dot(w, a) / dot(a, a), 0., 1.);
      d = min(d, dot(r, r));
      bvec3 c = bvec3(p.y >= uNose[i].y, p.y < uNose[j].y, a.x * w.y > a.y * w.x);
      if (all(c) || all(not(c))) s *= -1.;
    }
    d = s * sqrt(d) + .42;
    float f = fwidth(d);
    e += mix(HOT, PALE, .5) * 2.4 * (1. - smoothstep(.045, .045 + f * 1.5, abs(d))) * uPower;
    e += HOT * .30 * exp(-abs(d) * 3.4) * uPower;
    /* cooling louvres, glowing from inside */
    float fin = abs(fract(p.x / .34) - .5) * .34;
    float vent = step(d, -.4) * step(5.2, p.x) * step(p.x, 10.6) * step(.7, p.y) * step(p.y, 2.7);
    e += VIOLET * vent * (1. - smoothstep(.05, .05 + fwidth(p.x), fin)) * (.25 + .75 * smoothstep(2.7, .7, p.y)) * .8 * uPower;
  }
  if (vTag > .5 && vTag < 1.5 && vON.z < -.45 && vON.y > .4) {
    /* the windscreen */
    float pane = smoothstep(1.5, 1.45, abs(vO.x)) * smoothstep(1.35, 1.4, vO.y) * smoothstep(3.7, 3.65, vO.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.01), pane); roughnessFactor = mix(roughnessFactor, .08, pane);
    e += HOT * .5 * exp(-abs(vO.y - 1.4) * 5.) * pane * uPower;
  }`;

const paintBody = /* glsl */ `
  if (age(vP.z) < 0. || vP.z < ${MOUTH.toFixed(1)}) discard;
  totalEmissiveRadiance *= uPower;
  float up = vO.y - .8;
  e += HOT * (diffuseColor.rgb * 6. + .02) * exp(-up * 1.7) * uPower;
  vec3 V = normalize(vP - cameraPosition);
  float off = sqrt(max(2. - 2. * dot(reflect(V, N), SUN), 0.));
  e += (HOT * .3 * exp(-off * 4.) + PALE * .7 * exp(-abs(off - .172) * 20.)) * pw(1. - abs(dot(N, V)), 3.) * (.4 + .6 * vnoise(vec2(vO.z * 9., vO.y * .7))) * uSun;
  if (vON.z > .9 && vO.z > 11.1) {
    /* the doors, lit from below by the rail behind the car, with a lamp in each upper corner */
    vec2 d = vec2(abs(vO.x), up);
    float f = fwidth(d.x), seam = smoothstep(.03, .03 + f * 1.5, d.x), bar = step(11.31, vO.z);
    float sheet = .55 + .45 * smoothstep(.2, .8, abs(fract(up / .62) - .5) * 2.);
    e += mix(HOT, PALE, .25) * exp(-up * .75) * (.045 * sheet * seam + .16 * bar) * uRun * uPower;
    float lamp = length((d - vec2(1.5, 3.42)) * vec2(1., 2.2));
    e += (PALE * 5. * (1. - smoothstep(.10, .10 + f * 1.5, lamp)) + HOT * .10 / (.05 + lamp * lamp * 6.)) * uPower;
  }`;

const coneVert = /* glsl */ `
centroid varying vec3 vP, vQ; centroid varying float vK;
void main(){
  vK = uv.y; vQ = mat3(modelMatrix) * normal;
  vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const coneFrag = /* glsl */ `
${NOISE}
${COMMON}
${POUR}
centroid varying vec3 vP, vQ; centroid varying float vK;
void main(){
  if (age(vP.z) < 0. || vP.z < ${MOUTH.toFixed(1)}) discard;
  vec3 v = cameraPosition - vP; float d = length(v);
  float body = pw(abs(dot(normalize(vQ), v / d)), 2.2);
  float dust = .6 + .7 * vnoise(vec2(vP.z * .5 + uTime * 3., vP.y * .8));
  /* added light: the haze can only take it away */
  float clear = exp(-pw(d * uFog, 1.4));
  gl_FragColor = vec4(mix(HOT, PALE, .6) * body * pw(1. - vK, 1.8) * dust * clear * .55 * uPower, 1.);
}`;

function makeTrain(full: boolean) {
  const cars = full ? 9 : 7;
  // containers, one mesh for each word
  const crate = crateGeometry(11, 3.7, 3.5);
  crate.rotateY(-Math.PI / 2);
  crate.translate(0, 0.8, 5.8);
  const frame = dress(steel({ color: '#2A2048', metalness: 0.8, roughness: 0.46 }), paintBody, train, RIDE);
  const made: Disposable[] = [crate, frame];
  const boxes = STEPS.map(({ text, tone }, i) => {
    const { map, glow } = cratePaint({ text, tone, px: full ? 1024 : 512, seed: i + 3, ratio: 3.02 });
    const side = dress(new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: '#CDB4FF', emissiveIntensity: 0.26, metalness: 0.4, roughness: 0.46 }), paintBody, train, RIDE);
    made.push(map, glow, side);
    return new THREE.InstancedMesh(crate, [side, frame], Math.ceil((cars - i) / 3));
  });

  const under = (long: number): [THREE.BufferGeometry, number?][] => [
    [box(3.3, 0.34, long - 0.2, 0, 0.62, long / 2)],
    ...[-1, 1].flatMap((s): [THREE.BufferGeometry, number?][] => [
      [box(0.2, 0.95, long - 0.8, s * 1.99, 0.05, long / 2)],
      [box(0.12, 0.1, long - 1.4, s * 2.02, -0.47, long / 2), 2],
      [box(0.5, 0.34, 0.5, s * 1.7, 0.72, 0.5)],
      [box(0.5, 0.34, 0.5, s * 1.7, 0.72, long - 0.5)],
    ]),
    [box(0.46, 0.3, PITCH - long + 0.4, 0, 0.55, (long + PITCH) / 2)],
  ];
  const wagon = weld(under(CAR));
  const metal = dress(steel({ roughness: 0.36 }), carBody, { uNose: { value: NOSE.map((p) => new THREE.Vector2(...p)) } }, `uniform vec2 uNose[${NOSE.length}];`);
  const wagons = new THREE.InstancedMesh(wagon, metal, cars);

  const shell = slab(NOSE, -1.75, 3.5, 0.12);
  shell.rotateY(-Math.PI / 2);
  const lead = weld([[shell, 1], ...under(CAR), [box(2.7, 0.2, 0.2, 0, 0.72, 0.14), 3]]);
  const cone = new THREE.CylinderGeometry(4.4, 0.5, 44, 32, 1, true);
  cone.translate(0, 22, 0);
  cone.rotateX(-Math.PI / 2 - 0.02);
  cone.translate(0, 0.9, 0);
  const beam = new THREE.ShaderMaterial({
    vertexShader: coneVert,
    fragmentShader: coneFrag,
    uniforms: { ...U },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  made.push(wagon, metal, lead, cone, beam);
  const moving = [...boxes, wagons];
  moving.forEach((m) => {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    made.push(m);
  });
  // the same cars again, upside down under the wet street
  const twins = full
    ? moving.map((m) => {
        const t = new THREE.InstancedMesh(m.geometry, m.material, m.count);
        t.instanceMatrix = m.instanceMatrix;
        t.frustumCulled = false;
        t.renderOrder = -2;
        return t;
      })
    : [];
  return { cars, boxes, wagons, twins, lead, metal, cone, beam, made };
}

const spot = new THREE.Matrix4();

function Train({ full }: { full: boolean }) {
  const kit = useKit(makeTrain, full);
  const lead = useRef<THREE.Group>(null);
  const run = useRef({ s: 62, v: SPEED, clock: 0, t: 0 });
  useAct(FROM, TO, () => {
    const r = run.current;
    const live = env.dt < 0.2;
    // the train sets off as you come down into the street, so it overtakes you there
    if (live && !env.warm && r.t < 1.2 && env.t >= 1.2) r.s = 6;
    r.t = env.t;
    r.v += ((env.power > 0.5 ? SPEED : 0) - r.v) * (1 - Math.exp(-env.dt * (env.power > 0.5 ? 0.9 : 1.8)));
    r.s += r.v * (env.time - r.clock);
    r.clock = env.time;
    const nose = (k: number) => RAIL.from - ((((r.s - k * PITCH) % LOOP) + LOOP) % LOOP);
    train.uHead.value = nose(0);
    train.uRun.value = clamp01(r.v / SPEED);
    train.uCars.value = kit.cars + 1;
    lead.current?.position.set(X, Y, nose(0));
    for (let i = 0; i < kit.cars; i++) {
      spot.makeTranslation(X, Y, nose(i + 1));
      kit.boxes[i % 3].setMatrixAt(Math.floor(i / 3), spot);
      kit.wagons.setMatrixAt(i, spot);
    }
    for (const m of [...kit.boxes, kit.wagons]) m.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      {kit.boxes.map((b, i) => (
        <primitive key={i} object={b} />
      ))}
      <primitive object={kit.wagons} />
      <group ref={lead}>
        <mesh geometry={kit.lead} material={kit.metal} frustumCulled={false} />
        <mesh geometry={kit.cone} material={kit.beam} frustumCulled={false} renderOrder={5} />
      </group>
      <group scale={[1, -1, 1]}>
        {kit.twins.map((b, i) => (
          <primitive key={i} object={b} />
        ))}
      </group>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Neon signs                                                           */
/* ------------------------------------------------------------------ */

interface Sign {
  /** Where the wall is, and where on it the sign hangs. */
  wall: number;
  y: number;
  z: number;
  /** Free space between wall and sign. */
  gap: number;
  /** Capital height in metres. */
  cap: number;
  /** Tall screens see less of the walls, so a sign can reach further out there. */
  tall?: { y: number; gap: number; cap: number };
  width: Width;
  /** One letter under the other. */
  stack?: boolean;
  /** 0 indigo, 0.5 violet, 1 orchid. */
  tint: number;
  flicker?: boolean;
}

/** In the order of site.build.signs. Each one is bolted to a tower that City always builds. */
const HANG: Sign[] = [
  { wall: 27.8, gap: 1.9, y: 38.2, z: -204.5, cap: 2.1, width: 'wide', stack: true, tint: 0.45 },
  { wall: 29.1, gap: 0.5, y: 26.6, z: -117.5, cap: 2.05, width: 'wide', stack: true, tint: 0.05 },
  { wall: -18.3, gap: 1, y: 25, z: -133.5, cap: 2.3, width: 'mid', stack: true, tint: 0.8 },
  { wall: -17.6, gap: 0.9, y: 18, z: -178.5, cap: 1.75, width: 'mid', stack: true, tint: 1 },
  { wall: 30.6, gap: 1.5, y: 22, z: -134.5, cap: 3.2, width: 'mid', tint: 0.5, tall: { y: 24.1, gap: 9, cap: 2.2 } },
  { wall: -17.9, gap: 1, y: 8.4, z: -106, cap: 1.7, width: 'mid', tint: 0.9, flicker: true },
  { wall: 30.6, gap: 1.5, y: 33, z: -134.5, cap: 2.8, width: 'tower', tint: 0.25, tall: { y: 29.9, gap: 9, cap: 1.9 } },
];

/** Moves an outline into the letter and rounds its corners, the way glass is bent. */
function bend(points: THREE.Vector2[], inset: number, hole: boolean) {
  const p = points.filter((v, i) => v.distanceTo(points[(i + points.length - 1) % points.length]) > 1e-3);
  const n = p.length;
  const inward = (THREE.ShapeUtils.area(p) > 0 ? 1 : -1) * (hole ? -1 : 1);
  const q = p.map((v, i) => {
    const a = v.clone().sub(p[(i + n - 1) % n]).normalize();
    const b = p[(i + 1) % n].clone().sub(v).normalize();
    const m = new THREE.Vector2(-(a.y + b.y), a.x + b.x).normalize();
    return v.clone().addScaledVector(m, (inward * inset) / Math.max(m.x * -a.y + m.y * a.x, 0.45));
  });
  return q.flatMap((v, i) => {
    const a = v.clone().sub(q[(i + n - 1) % n]);
    const b = q[(i + 1) % n].clone().sub(v);
    if (Math.abs(a.angleTo(b)) < 0.5) return [v];
    const c = Math.min(0.06, a.length() * 0.4, b.length() * 0.4);
    const from = v.clone().addScaledVector(a.normalize(), -c);
    const to = v.clone().addScaledVector(b.normalize(), c);
    return [from, from.clone().add(to).multiplyScalar(0.25).addScaledVector(v, 0.5), to];
  });
}

/** A closed glass tube of radius r along an outline, in the plane z = 0. */
function tube(path: THREE.Vector2[], r: number, sides: number) {
  const n = path.length;
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  path.forEach((v, i) => {
    const t = path[(i + 1) % n].clone().sub(path[(i + n - 1) % n]).normalize();
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const x = Math.cos(a);
      const z = Math.sin(a);
      pos.push(v.x - t.y * x * r, v.y + t.x * x * r, z * r);
      nor.push(-t.y * x, t.x * x, z);
      const k = i * sides + j;
      const side = i * sides + ((j + 1) % sides);
      const next = (k + sides) % (n * sides);
      const both = (side + sides) % (n * sides);
      idx.push(k, side, next, next, side, both);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

const GAS = /* glsl */ `
vec3 gas(float k){ return k < .5 ? mix(vec3(.12, .06, 1.), vec3(.34, .035, 1.), k * 2.) : mix(vec3(.34, .035, 1.), vec3(.60, .13, 1.), k * 2. - 1.); }`;

const signVert = /* glsl */ `
attribute vec2 aSign; /* which sign, tint */
uniform float uMirror, uTube, uLevel[${HANG.length}];
centroid varying vec3 vW, vN; centroid varying vec2 vUv; centroid varying float vLevel, vTint;
void main(){
  vec3 w = position; vN = normal; vUv = uv;
  vLevel = uLevel[int(aSign.x + .5)]; vTint = aSign.y;
  /* far tubes are drawn a little thicker, so they do not break up */
  w += normal * uTube * max(distance(w, cameraPosition) * .0008 - .06, 0.);
  vW = w; w.y *= uMirror;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
}`;

const tubeFrag = /* glsl */ `
${COMMON}
${POUR}
${GAS}
uniform float uMirror;
centroid varying vec3 vW, vN; centroid varying vec2 vUv; centroid varying float vLevel, vTint;
void main(){
  if (age(vW.z) < 0.) discard;
  float f = abs(dot(normalize(vN), normalize(cameraPosition - vW)));
  vec3 g = gas(vTint);
  vec3 c = mix(g * 1.3, mix(g, vec3(1.), .55) * 2.6, smoothstep(.40, .92, f)) * vLevel;
  c += (VOID * 3. + PALE * .05 * pw(1. - f, 3.)) * (1. - vLevel);
  c = haze(c, vW);
  gl_FragColor = vec4(c * (uMirror < 0. ? .8 : 1.), 1.);
}`;

const plateFrag = /* glsl */ `
${NOISE}
${COMMON}
${POUR}
${GAS}
uniform sampler2D uMap; uniform float uMirror;
centroid varying vec3 vW, vN; centroid varying vec2 vUv; centroid varying float vLevel, vTint;
void main(){
  if (age(vW.z) < 0.) discard;
  float t = texture2D(uMap, vUv).r;
  float dirt = .55 + .6 * vnoise(vW.xy * vec2(1.3, 2.1));
  vec3 c = VOID * 1.3 * dirt;
  c += gas(vTint) * (t * .16 + t * t * .55) * dirt * vLevel;
  c = haze(c, vW);
  gl_FragColor = vec4(c * (uMirror < 0. ? .8 : 1.), 1.);
}`;

const frameBody = /* glsl */ `
  if (age(vP.z) < 0.) discard;
  ${WEAR}
  e += HOT * .10 * uLevel[int(vTag + .5)] * (.3 + .7 * abs(vON.z));`;

const level = { uLevel: { value: new Array<number>(HANG.length).fill(0) } };

function tagged(g: THREE.BufferGeometry, sign: number, tint: number) {
  const n = g.getAttribute('position').count;
  g.setAttribute('aSign', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [sign, tint]).flat(), 2));
  return g;
}

function makeSigns({ full, tall }: { full: boolean; tall: boolean }) {
  const tubes: THREE.BufferGeometry[] = [];
  const plates: THREE.BufferGeometry[] = [];
  const frames: [THREE.BufferGeometry, number?][] = [];
  const res = full ? 1024 : 512;
  const px = full ? 26 : 13; // pixels per metre
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = res;
  const ctx = canvas.getContext('2d')!;
  ctx.fillRect(0, 0, res, res);
  let sx = 0;
  let sy = 0;
  let row = 0;

  site.build.signs.slice(0, HANG.length).forEach((name, i) => {
    const h = { ...HANG[i], ...(tall && HANG[i].tall) };
    const lines = h.stack ? name.split('') : name.split(' ');
    const lead = h.stack ? 0.16 : 0.34;
    const wide = lines.map((l) => layout(l, h.width, 0.06).width);
    const pad = h.cap * 0.42;
    const W = Math.max(...wide) * h.cap + pad * 2;
    const H = (lines.length + (lines.length - 1) * lead) * h.cap + pad * 2;
    const s = h.wall < 0 ? 1 : -1;
    const place = new THREE.Matrix4()
      .makeTranslation(h.wall, h.y, h.z)
      .multiply(new THREE.Matrix4().makeRotationY(s * 0.16))
      .multiply(new THREE.Matrix4().makeTranslation(s * (h.gap + W / 2), 0, 0));
    const put = (g: THREE.BufferGeometry) => g.applyMatrix4(place);

    // glow of the lettering on the plate behind it
    const cw = Math.ceil(W * px);
    const ch = Math.ceil(H * px);
    if (sx + cw > res) {
      sx = 0;
      sy += row + 2;
      row = 0;
    }
    row = Math.max(row, ch);

    lines.forEach((l, k) => {
      const x0 = -(wide[k] * h.cap) / 2;
      const y0 = H / 2 - pad - h.cap - k * (1 + lead) * h.cap;
      for (const c of letters(l, { width: h.width, depth: 0.1, bevel: 0, tracking: 0.06, curves: full ? 5 : 3 }).letters) {
        const shapes = c.geometry.parameters.shapes as THREE.Shape[];
        for (const shape of shapes) {
          const { shape: outer, holes } = shape.extractPoints(full ? 5 : 3);
          [outer, ...holes].forEach((loop, j) => {
            const g = tube(bend(loop, 0.05, j > 0), 0.024, full ? 6 : 4);
            g.scale(h.cap, h.cap, h.cap);
            g.translate(x0 + c.x * h.cap, y0, 0.34);
            tubes.push(tagged(put(g), i, h.tint));
          });
        }
      }
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy, cw, ch);
      ctx.clip();
      const bx = sx + (W / 2 + x0) * px;
      const by = sy + (H / 2 - y0) * px;
      ctx.fillStyle = '#fff';
      ctx.shadowColor = '#fff';
      ctx.shadowBlur = h.cap * px * 0.5;
      ctx.shadowOffsetX = res * 2;
      ctx.globalAlpha = 0.8;
      paint(ctx, l, bx - res * 2, by, h.cap * px, h.width, 0.06);
      ctx.shadowColor = 'transparent';
      ctx.globalAlpha = 0.35;
      paint(ctx, l, bx, by, h.cap * px, h.width, 0.06);
      ctx.restore();
    });
    const plate = new THREE.PlaneGeometry(W, H);
    const uv = plate.getAttribute('uv');
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (sx + uv.getX(k) * cw) / res, 1 - (sy + (1 - uv.getY(k)) * ch) / res);
    plate.translate(0, 0, 0.02);
    plates.push(tagged(put(plate), i, h.tint));
    sx += cw + 2;

    // steel: a rim, a back, and brackets to the wall
    const rim = 0.22;
    const bits = [
      box(W + rim, H + rim, 0.12, 0, 0, -0.08),
      ...[-1, 1].flatMap((k) => [box(rim, H + rim * 2, 0.6, (k * (W + rim)) / 2, 0, 0), box(W + rim * 2, rim, 0.6, 0, (k * (H + rim)) / 2, 0)]),
    ];
    const arms = Math.max(2, Math.round(H / 5));
    for (let k = 0; k < arms; k++) {
      const y = lerp(-H * 0.36, H * 0.36, k / (arms - 1));
      bits.push(box(h.gap + W * 0.5, 0.26, 0.3, -s * (W * 0.25 + h.gap / 2), y, -0.32), box(h.gap * 1.5, 0.12, 0.12, -s * (W / 2 + h.gap * 0.5), y - 0.45, -0.32, s * 0.7));
    }
    bits.forEach((b) => frames.push([put(b), i]));
  });

  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  const glass = mergeGeometries(tubes);
  const back = mergeGeometries(plates);
  const frame = weld(frames);
  const make = (fragmentShader: string, mirror: 1 | -1, isTube: 0 | 1) =>
    new THREE.ShaderMaterial({
      vertexShader: signVert,
      fragmentShader,
      uniforms: { ...U, ...level, uMap: { value: map }, uMirror: { value: mirror }, uTube: { value: isTube } },
      side: mirror < 0 ? THREE.BackSide : THREE.FrontSide,
    });
  const mats = { tube: make(tubeFrag, 1, 1), plate: make(plateFrag, 1, 0), tube2: make(tubeFrag, -1, 1), plate2: make(plateFrag, -1, 0) };
  const metal = dress(steel(), frameBody, level, `uniform float uLevel[${HANG.length}];`);
  return { glass, back, frame, metal, ...mats, made: [map, glass, back, frame, metal, ...Object.values(mats)] };
}

function Signs({ full, tall }: { full: boolean; tall: boolean }) {
  const plan = useMemo(() => ({ full, tall }), [full, tall]);
  const kit = useKit(makeSigns, plan);
  useAct(FROM, TO, () => {
    HANG.forEach((h, i) => {
      let on = U.uPower.value;
      if (h.flicker) {
        // a bad tube: nearly out until you come past, then it catches, and never quite settles.
        // Two short drops in five seconds and no more: quick flashes can harm people
        const s = env.time % 5.2;
        on *= lerp(0.09, 1, smooth(2.18, 2.3, env.t)) * (s < 0.12 || (s > 0.6 && s < 0.85) ? 0.12 : 1);
      }
      level.uLevel.value[i] = on;
    });
  });
  return (
    <>
      <mesh geometry={kit.glass} material={kit.tube} frustumCulled={false} />
      <mesh geometry={kit.back} material={kit.plate} frustumCulled={false} />
      <mesh geometry={kit.frame} material={kit.metal} frustumCulled={false} />
      {full && (
        <>
          <mesh geometry={kit.glass} material={kit.tube2} frustumCulled={false} renderOrder={-2} />
          <mesh geometry={kit.back} material={kit.plate2} frustumCulled={false} renderOrder={-2} />
        </>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Year gates                                                           */
/* ------------------------------------------------------------------ */

const LEG = 15.5;
const BEAM = 1.2;
const DIGIT = 5.4;
/** Inner face of the legs. */
const IN = LEG - 1;
/** One gate per station, as far as there are places for them. Their years stand left and right in turn, the last one in front of the eclipse. */
const GATES = site.route.stations
  .slice(0, GATES_Z.length)
  .map(({ year }, i, all) => ({ year, z: GATES_Z[i], x: i === all.length - 1 ? 3.8 : i % 2 ? 7.3 : -7.3 }));
const COUNT = GATES.length;

interface Plan {
  full: boolean;
  /** Clear height under each beam. */
  tops: number[];
}

/**
 * Hangs the beams for the place where the camera stands at the stop: every year
 * shows whole, just under the beam in front of it. `wide` is 0 on tall screens.
 * On wide ones the last year hangs lower, in the dark of the eclipse, and the ring shows above it.
 */
function clearHeights(wide: number) {
  const { pos, look, back = 1.55 } = STREETS[STOP.route];
  const far = lerp(back, 1, wide);
  const eyeY = lerp(look[1], pos[1], far);
  const eyeZ = lerp(look[2], pos[2], far);
  const tops = GATES.map(() => lerp(24, 25.5, wide));
  for (let i = COUNT - 2; i >= 0; i--) {
    const slope = (tops[i + 1] + BEAM + DIGIT + 0.3 - eyeY) / (eyeZ - GATES[i + 1].z - 0.8);
    const gap = i === COUNT - 2 ? lerp(0.3, 4.6, wide) : 0.3;
    tops[i] = Math.max(eyeY + slope * (eyeZ - GATES[i].z + 1.4) + gap, 20);
  }
  return tops;
}

const GATE_HEAD = /* glsl */ `uniform float uLit[${COUNT}], uTop[${COUNT}], uSink[${COUNT}], uStir[${COUNT}];`;
const GATE_MOVE = 'at.y -= uSink[int(aTag + .5)];';

const gateBody = /* glsl */ `
  if (vP.y < 0.) discard;
  ${WEAR}
  int i = int(vTag + .5);
  float H = uTop[i], lit = uLit[i];
  vec2 a = vec2(abs(vO.x), vO.y);
  float d = min(length(vec2(a.x - ${IN.toFixed(1)}, max(a.y - H, 0.))), length(vec2(max(a.x - ${IN.toFixed(1)}, 0.), a.y - H)));
  e += HOT * lit * .24 / (1. + d * d * 9.) * (.3 + .7 * dirt);
  /* light from the slot in the street while the gate comes up through it */
  e += mix(HOT, PALE, .4) * exp(-vP.y * .7) * uStir[i] * 1.6 * (.4 + .6 * dirt);`;

const yearBody = /* glsl */ `
  if (vP.y < 0.) discard;
  ${WEAR}
  int i = int(vTag + .5);
  float h = (vO.y - uTop[i] - ${BEAM.toFixed(1)}) / ${DIGIT.toFixed(1)}, lit = uLit[i];
  float face = step(.97, vON.z);
  /* a light box: the grid of its lamps shows from close by */
  vec2 cell = abs(fract(vO.xy / .2) - .5);
  float lamps = mix(smoothstep(.5, .1, length(cell)) * 1.5, .9, smoothstep(.012, .04, fwidth(vO.y)));
  vec3 lamp = mix(HOT * .85, PALE * 1.15, smoothstep(-.1, .8, h));
  e += lamp * face * lamps * lit * (1. + .22 * vTag);
  e += HOT * .35 * lit * (1. - face) * step(.05, vON.z);
  e += HOT * exp(-vP.y * .7) * uStir[i];`;

const lit = { uLit: { value: GATES.map(() => 0) }, uSink: { value: GATES.map(() => 0) }, uStir: { value: GATES.map(() => 0) } };

function makeGates({ full, tops }: Plan) {
  const parts: [THREE.BufferGeometry, number?][] = [];
  const years: [THREE.BufferGeometry, number?][] = [];
  GATES.forEach(({ year, z, x: middle }, i) => {
    const top = tops[i];
    const add = (g: THREE.BufferGeometry) => parts.push([g, i]);
    for (const s of [-1, 1]) {
      add(box(2, top + BEAM + 0.6, 2.6, s * LEG, (top + BEAM + 0.6) / 2, z));
      add(box(3, 1.6, 3.8, s * LEG, 0.8, z));
      add(box(0.5, top, 3.1, s * (LEG + 0.5), top / 2, z));
      const brace: P2[] = [
        [s * (IN + 0.1), top - 2.1],
        [s * (IN + 0.1), top + 0.1],
        [s * (IN - 2.1), top + 0.1],
      ];
      add(slab(brace, z - 0.7, 1.4));
    }
    add(box(LEG * 2, BEAM, 2.2, 0, top + BEAM / 2, z));
    add(box(LEG * 2 + 2.4, 0.3, 3, 0, top + BEAM + 0.05, z));

    // the year stands on the beam, held up from behind
    const word = letters(year, { width: 'tower', depth: 0.2, bevel: 0.03, tracking: 0.05, curves: full ? 8 : 5 });
    const left = middle - (word.width * DIGIT) / 2;
    for (const c of word.letters) {
      c.geometry.scale(DIGIT, DIGIT, DIGIT);
      c.geometry.translate(left + c.x * DIGIT, top + BEAM + 0.2, z + 0.8);
      years.push([c.geometry, i]);
      const x = left + (c.x + c.w / 2) * DIGIT;
      for (const k of [-0.9, 0.9]) add(box(0.16, DIGIT * 0.86, 0.16, x + k, top + BEAM + DIGIT * 0.43, z - 0.9));
    }
    for (const k of [0.28, 0.62]) add(box(word.width * DIGIT, 0.16, 0.16, middle, top + BEAM + DIGIT * k, z - 0.9));
  });
  const body = weld(parts);
  const year = weld(years);
  const uniforms = { ...lit, uTop: { value: tops } };
  const metal = dress(steel(), gateBody, uniforms, GATE_HEAD, GATE_MOVE);
  const face = dress(steel({ color: '#5E5676', roughness: 0.3 }), yearBody, uniforms, GATE_HEAD, GATE_MOVE);
  const shade = shadeMaterial(uniforms, GATE_HEAD, GATE_MOVE);
  return { body, year, metal, face, shade, made: [body, year, metal, face, shade] };
}

/** Light runs up both legs of a gate and meets in the middle of the beam. */
function gateLines(tops: number[]): Line[] {
  return GATES.flatMap(({ z }, i) => {
    const top = tops[i];
    const turn = top / (top + IN);
    const x = IN - 0.03;
    const y = top - 0.03;
    return [z + 1.34, z - 1.34].flatMap((f) =>
      [-1, 1].flatMap((s): Line[] => [
        { a: [s * x, 1.6, f], b: [s * x, y, f], w: 0.055, group: i + 1, run: [0, turn], cuts: 3 },
        { a: [s * x, y, f], b: [0, y, f], w: 0.055, group: i + 1, run: [turn, 1], cuts: 3 },
      ]),
    );
  });
}

/** In stops: when each gate comes up out of the street, and when it lights. */
const rise = (i: number) => 2.12 + i * 0.09;
const strike = (i: number) => 2.55 + i * 0.105;

function Gates({ plan }: { plan: Plan }) {
  const kit = useKit(makeGates, plan);
  useAct(FROM, TO, () => {
    const p = U.uPower.value;
    gain.uGain.value[0] = p;
    plan.tops.forEach((top, i) => {
      const up = clamp01((env.t - rise(i)) / 0.34);
      lit.uSink.value[i] = (1 - easeOut(up)) * (top + BEAM + DIGIT + 1);
      lit.uStir.value[i] = up > 0 && up < 1 ? Math.min(up * 8, 1) * (1 - up) * p : 0;
      const k = (env.t - strike(i)) / 0.12;
      lit.uLit.value[i] = smooth(0.45, 1, k) * p;
      gain.uGain.value[i + 1] = p * 0.9;
      gain.uReach.value[i + 1] = clamp01(k * 1.4);
    });
  });
  return (
    <>
      <mesh geometry={kit.body} material={kit.metal} frustumCulled={false} />
      <mesh geometry={kit.year} material={kit.face} frustumCulled={false} />
      {plan.full && <mesh geometry={kit.body} material={kit.shade} frustumCulled={false} renderOrder={-2} />}
    </>
  );
}

function makeLines({ tops }: Plan) {
  const geo = lineGeometry([...trackLines(), ...gateLines(tops)]);
  const front = lineMaterial(1);
  const back = lineMaterial(-1);
  return { geo, front, back, made: [geo, front, back] };
}

/** Every thin line of light on the avenue in one mesh, and once more in the wet street. */
function Lines({ plan }: { plan: Plan }) {
  const kit = useKit(makeLines, plan);
  return (
    <>
      <mesh geometry={kit.geo} material={kit.front} frustumCulled={false} renderOrder={2} />
      {plan.full && <mesh geometry={kit.geo} material={kit.back} frustumCulled={false} renderOrder={-2} />}
    </>
  );
}

/** The streets: the avenue with its neon, the pipeline as a track that runs down it, and a gate for every year. */
export function Streets({ full }: { full: boolean }) {
  // 0 on tall screens, 1 on wide ones, like the Director. In steps, so dragging a window edge does not rebuild the gates on every frame
  const wide = useThree((s) => Math.round(clamp01((s.size.width / Math.max(s.size.height, 1) - 0.75) / 0.75) * 8) / 8);
  const plan = useMemo(() => ({ full, tops: clearHeights(wide) }), [full, wide]);
  return (
    <Act from={FROM} to={TO}>
      <Track full={full} />
      <Train full={full} />
      <Signs full={full} tall={wide < 0.3} />
      <Gates plan={plan} />
      <Lines plan={plan} />
    </Act>
  );
}
