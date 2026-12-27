'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { site, type Project } from '@/content/site';
import { coverSvg } from '@/lib/covers';
import { COMMON, NOISE, VERT, SUMS } from '@/lib/glsl';
import { layout, paint, type Width } from '@/lib/glyphs';
import { YARD, type V3 } from '@/lib/places';
import { STOP } from '@/lib/stops';
import { useStore } from '@/lib/store';
import { env, near, seeded, smooth, snapped, U } from '@/lib/world';
import { Act, useAct } from '../Act';
import { dives } from '../Director';
import { crateGeometry } from '../parts/crate';
import { CRATE, STANDS } from '../shots/yard';

/* ------------------------------------------------------------------ */
/* Where things are                                                    */
/* ------------------------------------------------------------------ */

const FROM = STOP.toolkit + 0.02;
const TO = STOP.proof + 0.75;

const N = site.projects.length;
const { l: L, h: H, d: D } = CRATE;
/** The painted door: the whole long side inside the frame. */
const DOOR = { w: L - 0.4, h: H - 0.4 };
/** The drawing on the back wall: width, height, and how far behind the row's middle it hangs. */
const ART = { w: 6.08, h: 3.8, z: -1.98 };
/** The quay ends here and the water starts. */
const EDGE = YARD.z - 45;
/** The stacks behind the row. */
const STACK = YARD.z - 24;
/** The pier across the water, where the cranes stand. */
const PIER = YARD.z - 130;
const slotX = (i: number) => YARD.x + i * YARD.step;
const HOOK = STANDS.findIndex((s) => s.hang);

const f = (n: number) => n.toFixed(3);

/** Shader code for the row, the lettering of all containers, and the sky as wet things mirror it. */
const YARD_GLSL = /* glsl */ `
const float X0 = ${f(YARD.x)}, STEP = ${f(YARD.step)}, ROW = ${f(YARD.z)}, FRONT = ${f(YARD.z + D / 2)}, EDGE = ${f(EDGE)}, STACK = ${f(STACK)}, PIER = ${f(PIER)}, LAST = ${f(N - 1)};
const vec2 BOX = vec2(${f(L)}, ${f(H)}), DOOR = vec2(${f(DOOR.w)}, ${f(DOOR.h)});
/* one per project. x: height of its floor, y: how lit, z: how far its doors are open, w: hangs */
uniform vec4 uRow[${N}];
uniform sampler2D uNames;
/* 0 at the rack, 1 once the harbour has come out of the haze */
uniform float uShow;
vec2 cell(float id, vec2 q){ return vec2((mod(id, 2.) + clamp(q.x, .003, .997)) * .5, (5. - floor(id * .5) + clamp(q.y, .006, .994)) / 6.); }

/* the eclipse and the sky around it, softened by blur (radians) */
vec3 sky(vec3 d, float blur){
  vec3 c = skyBase(d);
  float ahead = dot(d, SUN);
  if (ahead > .3) {
    vec2 p = sunPlane(d);
    float l = length(p), off = l - uSunR, w = .0055 + blur;
    float rim = exp(-abs(off) / w) * (.0055 + blur * .35) / w * (.35 + 1.5 * smoothstep(-.35, 1., dot(p / max(l, 1e-4), vec2(-.468, .884))));
    float corona = exp(-max(off, 0.) / (.030 + blur));
    float disc = smoothstep(-.003 - blur, .001 + blur, off);
    vec3 s = mix(VOID * .12, c, disc) + ((VIOLET * corona * .55 + HOT * corona * corona * .55) * disc + PALE * rim * 2.2) * uSun;
    c = mix(s, c, smoothstep(.055, -.004, d.y));
  }
  return c;
}
`;

/** What the containers, the wet ground and the inside share. */
interface Row {
  rows: THREE.Vector4[];
  names: THREE.Texture;
  show: { value: number };
  /** 1 as a rule, 0 while the camera runs past the row. */
  calm: { value: number };
  hover: number[];
}

/* ------------------------------------------------------------------ */
/* Lettering: every name in one picture                                */
/* ------------------------------------------------------------------ */

function drawNames(full: boolean) {
  const w = full ? 1024 : 512;
  const h = w / 3;
  const m = w / DOOR.w; // pixels per metre
  const c = document.createElement('canvas');
  c.width = c.height = w * 2;
  const x = c.getContext('2d')!;
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff';
  site.projects.forEach((p, i) => {
    // the cut of the title face that gives the tallest letters
    const fit = (cut: Width) => Math.min((11.1 * m) / layout(p.paint, cut, 0.05).width, 2.36 * m);
    const cut = fit('mid') >= 1.8 * m ? 'mid' : 'tower';
    const note = 0.36 * m;
    const word = layout(p.paint, cut, 0.05);
    // the door opens in the middle: the name moves a little, and shrinks if it must, so no letter is cut in two
    const gaps = word.letters.slice(1).map((l, k) => {
      const from = word.letters[k].x + word.letters[k].w + 0.02;
      return Math.min(Math.max(word.width / 2, from), Math.max(l.x - 0.02, from)) - word.width / 2;
    });
    const move = gaps.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
    const size = Math.min(fit(cut), (5.6 * m) / (word.width / 2 + Math.abs(move)));
    const left = (i % 2) * w + w / 2 - (word.width / 2 + move) * size;
    const base = Math.floor(i / 2) * h + (h + size - note * 2.1) / 2;
    paint(x, p.paint, left, base, size, cut, 0.05);
    paint(x, p.field, left, base + note * 2.1, note, 'mid', 0.12);
  });
  const t = new THREE.CanvasTexture(c);
  t.format = THREE.RedFormat;
  t.anisotropy = 8;
  return t;
}

/* ------------------------------------------------------------------ */
/* Quay and water                                                      */
/* ------------------------------------------------------------------ */

const quayFrag = /* glsl */ `
${NOISE}
${COMMON}
${YARD_GLSL}
uniform sampler2D uTops;
centroid varying vec3 vW; centroid varying vec3 vN; centroid varying vec2 vUv;
#ifdef LITE
const int WAVES = 2;
#else
const int WAVES = 4;
#endif

/* what a ray leaving the ground runs into: the sky, the stacks, the row and its lit letters */
vec3 mirror(vec3 o, vec3 r, float blur){
  vec3 c = sky(r, blur);
  float k = (STACK + 2. - o.z) / r.z;
  if (k > 0.) {
    vec3 h = o + r * k; float s = blur * k + .10;
    float top = texture2D(uTops, vec2((h.x + 100.) / 512., .5)).r * 32.;
    c = mix(c, VOID * .8, smoothstep(-s, s, top - h.y));
  }
  k = (FRONT - o.z) / r.z;
  if (k > 0.) {
    vec3 h = o + r * k; float s = blur * k + .04;
    float id = clamp(floor((h.x - X0) / STEP + .5), 0., LAST);
    vec4 row = uRow[int(id)];
    vec2 q = vec2(h.x - X0 - id * STEP, h.y - row.x);
    float side = smoothstep(-s, s, BOX.x * .5 - abs(q.x));
    float body = side * smoothstep(-s, s, BOX.y - q.y) * mix(1., smoothstep(-s, s, q.y), row.w);
    c = mix(c, VOID * .7, body);
    vec2 uv = vec2(q.x / DOOR.x + .5, (q.y - .2) / DOOR.y);
    float in01 = smoothstep(-.02, .02, uv.x) * smoothstep(1.02, .98, uv.x) * smoothstep(-.05, .05, uv.y) * smoothstep(1.05, .95, uv.y);
    float ink = textureLod(uNames, cell(id, uv), clamp(log2(s * float(textureSize(uNames, 0).x) * .5 / DOOR.x), 0., 6.)).r * in01;
    float seam = exp(-abs(q.y - .2) / (.08 + s)) * .16 / (.08 + s) * side;
    float open = smoothstep(-s, s, row.z * DOOR.x * .5 - abs(q.x)) * smoothstep(-s, s, BOX.y * .5 - .2 - abs(q.y - BOX.y * .5));
    float tube = exp(-abs(max(abs(q.x) - ${f(ART.w / 2)}, abs(q.y - BOX.y * .5) - ${f(ART.h / 2)})) * 2.2 / (1. + s * 3.));
    /* it loses strength on the way to the camera, so the ground stays dark behind the words */
    c += ((mix(HOT, PALE, .7) * ink * 1.5 + HOT * seam) * row.y * (1. - open) + mix(HOT, PALE, .4) * open * (.10 + .80 * tube)) * exp(-max(o.z - FRONT, 0.) * .05);
  }
  return c;
}

void main(){
  vec2 p = vW.xz;
  vec3 v = vW - cameraPosition; float dist = length(v); v /= dist;
  vec2 fw = fwidth(p) + 1e-4;
  float F = .035 + .965 * pw(1. - abs(v.y), 5.);
  vec3 c;
  if (p.y > EDGE) {
    float close = smoothstep(.55, .10, max(fw.x, fw.y));
    float fine = mix(.5, fbm(p * .9), smoothstep(1.6, .4, max(fw.x, fw.y))), big = fbm(p * .075 + 3.);
    float id = clamp(floor((p.x - X0) / STEP + .5), 0., LAST);
    vec4 row = uRow[int(id)];
    float x = abs(p.x - X0 - id * STEP), z = p.y - FRONT;
    /* water has collected in front of the containers that stand on the ground */
    big += .16 * exp(-sq((z - 7.) / 8.)) * smoothstep(9.5, 5., x) * step(row.x, 1.);
    float puddle = smoothstep(.40, .64, big + (fine - .5) * .16);
    /* slabs */
    vec2 j = abs(fract(p / vec2(9.5, 7.5)) - .5) * vec2(9.5, 7.5);
    float joint = max(smoothstep(fw.x + .05, .0, 4.75 - j.x), smoothstep(fw.y + .05, .0, 3.75 - j.y));
    vec2 g = vec2(vnoise(p * 1.7), vnoise(p * 1.7 + 40.)) - .5;
    vec2 h = (vec2(vnoise(p * 7. + 7.), vnoise(p * 7. + 90.)) - .5) * close;
    vec2 t = (g * .030 + h * .055) * mix(1., .10, puddle);
    vec3 r = reflect(v, normalize(vec3(t.x, 1., t.y))); r = normalize(vec3(r.x, abs(r.y) + .004, r.z));
    float blur = mix(.026, .005, puddle);
    vec3 m = mirror(vW, r, blur);
    /* rough concrete drags every light out into a streak */
#ifdef LITE
    vec3 s = mirror(vW, normalize(vec3(r.x, r.y * 1.6 + .015, r.z)), blur * 3.) * 3.;
#else
    vec3 s = mirror(vW, normalize(vec3(r.x, r.y * .62, r.z)), blur * 1.5) + mirror(vW, normalize(vec3(r.x, r.y * 1.6 + .015, r.z)), blur * 2.) + mirror(vW, normalize(vec3(r.x, r.y * 2.4 + .04, r.z)), blur * 3.);
#endif
    m = mix((m + s) * .27, m, puddle * .75);
    c = VOID * (.25 + .7 * fine) * (1. - joint * .6);
    c += m * F * mix(.60, 1., puddle) * (1. - joint * .5);
    /* light that falls out of a lit container onto the ground */
    float fall = z > 0. ? exp(-z * .8 / (1. + row.x * .3)) * .75 + .25 * exp(-z * .15) : exp(z * .8);
    float pool = fall * exp(-sq(max(x - 5.8, 0.)) * .14) / (1. + row.x * .15);
    c += HOT * pool * row.y * (.05 + .20 * fine * fine) * (1. - puddle * .5);
    /* and the flood when its doors slide apart */
    float w = row.z * 6. * (1. + max(z, 0.) * .05);
    c += mix(VIOLET, PALE, .45) * row.z * step(0., z) * exp(-z * .11) * smoothstep(w + .6 + z * .12, w - .4 - z * .12, x) * (.10 + .30 * fine) / (1. + row.x * .2);
    /* rails for the yard crane */
    float d = min(abs(p.y - (ROW + 11.5)), abs(p.y - (ROW - 13.)));
    c = mix(c, m * F * 1.5 + VOID, smoothstep(.09 + fw.y, .06, d) * .09 / (.09 + fw.y));
  } else {
    /* the harbour: slow swell, then small chop that catches the ring as glints */
    float lod = smoothstep(2.2, .25, max(fw.x, fw.y));
    vec2 q = p * vec2(.16, .30) + vec2(uTime * .10, uTime * .16);
    vec2 g = vec2(vnoise(q), vnoise(q + 31.)) - .5;
    vec2 h = (vec2(vnoise(p * vec2(.7, 1.3) + uTime * vec2(.5, .8)), vnoise(p * vec2(.7, 1.3) - uTime * vec2(.4, .7) + 57.)) - .5) * lod;
    vec3 a = vec3(0.);
    for (int i = 0; i < WAVES; i++) {
      float e = float(i) / float(WAVES - 1);
      vec3 r = reflect(v, normalize(vec3(g.x * .06 + h.x * .10, 1., g.y * .10 + h.y * .16 + .01 + e * .085)));
      r = normalize(vec3(r.x, abs(r.y) + .004, r.z));
      a += sky(r, .018) * (1. - e * .5);
      /* lamps on the far pier, one every 24 metres */
      float k = (PIER + 7. - p.y) / r.z;
      if (k > 0.) { float x = (fract((p.x + r.x * k) / 24.) - .5) * 24.; a += PALE * exp(-x * x / (.10 + .0004 * k * k)) * smoothstep(.2, .0, abs(r.y * k - 5.) / (6. + k * .1)) * .35; }
    }
    c = VOID * .25 + a / (float(WAVES) * .75) * F * 1.25;
  }
  c = haze(c, vW);
  gl_FragColor = vec4(c, uShow * smoothstep(-632., -664., p.y));
}`;

/* ------------------------------------------------------------------ */
/* Dark steel: stacks, cranes, everything that is only a silhouette     */
/* ------------------------------------------------------------------ */

const ironVert = /* glsl */ `
attribute vec2 aKind; /* 0 container, 1 beam, 2 lit window; seed */
centroid varying vec3 vW, vN, vT, vO, vS, vM; flat varying vec2 vK;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vO = position * vS; vM = normal; vK = aKind;
  vN = normalize(mat3(m) * normal); vT = normalize(m[0].xyz);
  vec4 w = m * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const ironFrag = /* glsl */ `
${NOISE}
${COMMON}
${YARD_GLSL}
uniform vec4 uSpot; /* light from the lit container's side: place, strength */
centroid varying vec3 vW, vN, vT, vO, vS, vM; flat varying vec2 vK;
void main(){
  if (uShow < .999 && h21(gl_FragCoord.xy) > uShow) discard;
  vec3 a = abs(vM);
  vec2 f = a.x > .5 ? vO.zy : a.z > .5 ? vO.xy : vO.xz;
  vec2 s = a.x > .5 ? vS.zy : a.z > .5 ? vS.xy : vS.xz;
  vec2 e = s * .5 - abs(f), fw = fwidth(f) + 1e-4;
  vec3 v = normalize(vW - cameraPosition), n = normalize(vN);
  float crate = step(vK.x, .5), seed = h11(vK.y * 91.7 + .3);
  vec3 c = VOID * (.55 + .9 * seed * crate);
  float frame = 1. - smoothstep(.16, .20 + fw.x, min(e.x, e.y)), flat1 = 0.;
  if (crate > .5 && a.x < .5) {
    /* ribs give way to a plain face before they get thinner than a few pixels, or they would sparkle */
    float px = fw.x / .4615, w = f.x / .4615, q = fract(w), lod = smoothstep(.30, .08, px) * (1. - frame);
    float tilt = (smoothstep(.32 - px, .32 + px, q) * smoothstep(.5 + px, .5 - px, q) - smoothstep(.82 - px, .82 + px, q)) * lod;
    n = normalize(n + vT * tilt * .8);
    flat1 = (1. - lod) * (1. - frame);
    c *= 1. - .35 * step(.5, q) * step(q, .82) * lod;
  } else if (crate > .5) {
    /* door end: locking bars and the gap between the leaves */
    float bar = smoothstep(.07 + fw.x, .05, abs(abs(f.x) - .55)) + smoothstep(.07 + fw.x, .05, abs(abs(f.x) - 1.35));
    c *= (1. + bar * 1.6) * mix(1., .3, smoothstep(.04 + fw.x, .02, abs(f.x)));
  }
  if (vK.x > .5) {
    /* beams: plates, bolts along the joints, and edges worn bright */
    float d = abs(fract(f.x / 2.6) - .5) * 2.6, near1 = smoothstep(.10, .02, fw.x);
    float bolt = smoothstep(.055, .035, length(vec2(d - 1.12, (fract(f.y / .26) - .5) * .26))) * near1;
    c *= 1. - .55 * smoothstep(.02 + fw.x, .0, abs(d - 1.29)) + bolt * 1.4;
    c += (DEEP * .016 + VOID) * smoothstep(.07 + fw.y, .02, min(e.x, e.y));
  }
  c *= (1. + frame * .8 * crate) * (1. - .8 * crate * (1. - smoothstep(.02, .05 + fw.y, e.y)));
  /* violet from the city behind us, and the eclipse on every face turned toward it */
  c += DEEP * .010 * max(dot(n, normalize(vec3(-.6, .35, .7))), 0.);
  vec3 l = uSpot.xyz - vW; float d2 = dot(l, l);
  c += HOT * max(dot(n, l) / sqrt(d2), 0.) * uSpot.w / (d2 + 10.);
  c += sky(reflect(v, n), mix(.05, .16, flat1)) * (.05 + .95 * pw(1. - max(dot(-v, n), 0.), 5.)) * mix(1., .35, flat1);
  if (vK.x > 1.5) c = PALE * 1.2;
  c = haze(c, vW);
  gl_FragColor = vec4(c, 1.);
}`;

const mistFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uShow;
centroid varying vec2 vUv; centroid varying vec3 vW; centroid varying vec3 vN;
void main(){
  vec2 p = vec2(vW.x * .040 + vW.z * .37, vW.y * .17);
  float n = fbm(p + vec2(uTime * .022, 0.) + fbm(p * 1.9 - vec2(uTime * .013, 0.)) * .9);
  float a = smoothstep(.34, .80, n) * pw(1. - vUv.y, 1.6) * smoothstep(0., .10, vUv.y + .04);
  float ahead = pw(dot(normalize(vW - cameraPosition), SUN), 46.);
  vec3 c = DEEP * .045 + mix(VIOLET, PALE, .35) * ahead * .34 * uSun;
  gl_FragColor = vec4(haze(c, vW), a * .62 * uShow);
}`;

/** Sheets of mist: distance from the row, height. The furthest is drawn first, and phones get only that one. */
const MIST = [
  [-46, 8],
  [-31, 6.5],
  [-9, 4],
];

interface Part {
  m: THREE.Matrix4;
  kind: number;
}

const AXIS = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);

/** A straight steel member between two points. */
function beam(a: V3, b: V3, w: number, d = w): Part {
  const p = new THREE.Vector3(...a);
  const q = new THREE.Vector3(...b);
  const v = q.clone().sub(p);
  const len = v.length();
  const turn = new THREE.Quaternion().setFromUnitVectors(AXIS, v.divideScalar(len));
  return { m: new THREE.Matrix4().compose(p.add(q).multiplyScalar(0.5), turn, new THREE.Vector3(len, w, d)), kind: 1 };
}

/** A block standing on y. `turn` is in radians. */
function block(x: number, y: number, z: number, w: number, h: number, d: number, kind = 1, turn = 0): Part {
  return { m: new THREE.Matrix4().compose(new THREE.Vector3(x, y + h / 2, z), new THREE.Quaternion().setFromAxisAngle(UP, turn), new THREE.Vector3(w, h, d)), kind };
}

/** Lamps: place, size, and how fast it blinks (0 is steady). */
type Lamp = [number, number, number, number, number];

/** A quay crane seen from the side. Local x runs out over the water; `lift` is the angle of the boom. Phones get one of its two frames. */
function quayCrane(x: number, s: number, dir: number, lift: number, parts: Part[], lamps: Lamp[], full: boolean) {
  type P = [number, number];
  const at = ([px, py]: P, pz: number): V3 => [x + px * s * dir, py * s, PIER + pz * s];
  const legs = full ? [0, -13] : [0];
  const arms = full ? [-3, -10] : [-6.5];
  const pair = (a: P, b: P, w: number, zs = legs) => zs.forEach((z) => parts.push(beam(at(a, z), at(b, z), w * s)));
  const top: P = [14, 55];
  const tip = (k: number): P => [21 + 46 * k * Math.cos(lift), 33 + 46 * k * Math.sin(lift)];
  pair([0, 0], [1.5, 32], 1.5);
  pair([18, 0], [18, 32], 1.6);
  pair([0, 1.4], [18, 1.4], 1.7);
  pair([0.6, 14], [18, 14], 1.5);
  pair([1, 14.5], [17.4, 31], 0.8);
  pair([18, 32], top, 1.2);
  pair([2, 32], top, 0.9);
  pair([-17, 33], [21, 33], 2.3, arms);
  pair([21, 33], tip(1), 1.9, arms);
  pair(top, tip(0.46), 0.4, arms);
  pair(top, tip(0.93), 0.4, arms);
  pair(top, [-15, 34], 0.4, arms);
  if (full) for (const p of [[18, 14], [0, 14], top] as P[]) parts.push(beam(at(p, 0), at(p, -13), 1.4 * s));
  parts.push(block(x - 4.5 * s * dir, 34 * s, PIER - 6.5 * s, 11 * s, 5 * s, 9 * s));
  const lamp = (p: P, size: number, blink = 0) => lamps.push([...at(p, 1.2), size, blink]);
  lamp(top, 1.7, 1.9);
  lamp(tip(1), 1.5, 1.9);
  lamp([4, 14.9], 0.9);
  lamp([14, 14.9], 0.9);
  lamp([-16, 32], 1);
}

/** Plain containers behind the row: x, how many high, end-on to the camera. Phones get every second pile. */
const PILES: [number, number, boolean?][] = [
  [-66, 4], [-52, 3], [-38, 4], [-24, 2],
  [33, 3, true], [37.7, 3, true],
  [70, 3],
  [90, 1],
  [146, 2],
  [165, 4, true], [169.7, 5, true],
  [204, 1, true],
];

function buildIron(full: boolean) {
  const rnd = seeded(907);
  const parts: Part[] = [];
  const lamps: Lamp[] = [];
  // how high the piles are along x, in steps of 25 cm from -100: the wet ground mirrors them from this
  const tops = new Uint8Array(2048);
  for (const [x, n, end] of PILES.filter((_, i) => full || i % 2 === 0)) {
    const w = end ? D : L;
    const off = () => (rnd() - 0.5) * 0.22;
    for (let i = 0; i < n; i++) parts.push(block(x + off(), i * H, STACK - (end ? 4 : 0) + off(), L, H, D, 0, end ? Math.PI / 2 : 0));
    const from = Math.round((x - w / 2 + 100) * 4);
    for (let k = Math.max(from, 0); k < Math.min(from + w * 4, tops.length); k++) tops[k] = Math.max(tops[k], (n * H * 255) / 32);
  }
  // the edge of the quay with its bollards, and the pier across the water
  parts.push(block(140, 0, EDGE + 0.4, 560, 0.5, 0.8), block(140, 0, PIER - 6, 700, 1.6, 26));
  for (let x = -120; x <= 340; x += full ? 19 : 38) parts.push(block(x + 9.5, 0.4, EDGE + 0.5, 0.7, 0.9, 0.7), block(x + 9.5, 1.2, EDGE + 0.5, 1.1, 0.3, 1.1));
  for (let x = -156; x <= 420; x += 24) {
    parts.push(beam([x, 1.6, PIER + 6.5], [x, 7.4, PIER + 6.5], 0.24));
    lamps.push([x, 7.5, PIER + 7, 0.95, 0]);
  }
  quayCrane(34, 0.86, 1, 1.25, parts, lamps, full);
  quayCrane(118, 0.8, -1, 0.02, parts, lamps, full);
  quayCrane(176, 0.86, 1, 1.25, parts, lamps, full);
  // the yard crane that holds one container over the row
  const x = slotX(HOOK);
  for (const z of [YARD.z + 11.5, YARD.z - 13]) {
    for (const s of [-1, 1]) {
      parts.push(beam([x + s * 8.6, 1.2, z], [x + s * 7.9, 20, z], 1.1, 1.2), block(x + s * 8.6, 0.15, z, 4.2, 1.2, 1.3));
      lamps.push([x + s * 8.2, 13.4, z + 0.7, 0.5, 0]);
    }
    parts.push(beam([x - 9.4, 20.4, z], [x + 9.4, 20.4, z], 1.7, 1.4));
  }
  for (const s of [-2.4, 2.4]) parts.push(beam([x + s, 22, YARD.z + 15], [x + s, 22, YARD.z - 17], 1.8, 1));
  parts.push(block(x, 22.9, YARD.z, 6.4, 1.3, 4.2));
  return { parts, lamps, tops };
}

/** Cable, hook and slings, hung from the trolley. The origin is up there, so the whole thing can swing. */
const PIVOT = 22;
function buildRig() {
  const parts: Part[] = [];
  const roof = STANDS[HOOK].up + H + 0.06 - PIVOT;
  const eye = roof + 3.3;
  for (const s of [-0.34, 0.34]) for (const z of [-0.3, 0.3]) parts.push(beam([s, 0, z], [s, eye + 2.4, z], 0.09));
  parts.push(block(0, eye + 1.5, 0, 1.3, 1.2, 0.9));
  // the hook: a bent bar with its opening to the left
  const bend = (k: number): V3 => [Math.sin(k) * 0.82, eye + 0.35 + Math.cos(k) * 0.82, 0];
  for (let i = 0; i < 18; i++) parts.push(beam(bend(0.08 + i * 0.25), bend(0.12 + (i + 1) * 0.25), 0.36 - i * 0.009));
  for (const s of [-1, 1]) for (const z of [-1, 1]) parts.push(beam([0, eye - 0.4, 0], [s * (L / 2 - 0.3), roof, z * (D / 2 - 0.3)], 0.12));
  return parts;
}

/** The crane with its boom down is at work: a trolley runs along it with a container. The origin is on the boom. */
const LOAD = { x: 118, s: 0.8, y: 33 * 0.8 };
function buildLoad() {
  const { s } = LOAD;
  const z = PIER - 6.5 * s;
  const parts: Part[] = [block(0, -2.6 * s, z, 4 * s, 1.4 * s, 9 * s), block(0, -20 * s, z, L * 0.86, H * 0.8, D * 0.8, 0), block(0, -20 * s + H * 0.8, z, 8, 0.5, 1.6)];
  for (const x of [-1.6, 1.6]) parts.push(beam([x, -2.4 * s, z], [x, -20 * s + H * 0.8, z], 0.16));
  return parts;
}

function Iron({ parts, mat, seed }: { parts: Part[]; mat: THREE.Material; seed: number }) {
  const mesh = useMemo(() => {
    const rnd = seeded(seed);
    const g = new THREE.BoxGeometry(1, 1, 1);
    g.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(parts.flatMap((p) => [p.kind, rnd()])), 2));
    const m = new THREE.InstancedMesh(g, mat, parts.length);
    parts.forEach((p, i) => m.setMatrixAt(i, p.m));
    m.frustumCulled = false;
    m.raycast = () => null;
    return m;
  }, [parts, mat, seed]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
}

const lampVert = /* glsl */ `
${SUMS}
attribute vec2 aLamp; /* size, blink */
uniform float uTime, uScale, uFog, uShow;
centroid varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.);
  float d = -mv.z, s = uScale * aLamp.x / d, px = max(s, 2.5);
  vA = (s / px) * (s / px) * exp(-pw(d * uFog * .8, 1.4)) * uShow;
  if (aLamp.y > 0.) vA *= smoothstep(.1, .8, sin(uTime * aLamp.y + position.x));
  gl_PointSize = px;
  gl_Position = projectionMatrix * mv;
}`;
const lampFrag = /* glsl */ `
${SUMS}
centroid varying float vA;
void main(){
  float d = length(gl_PointCoord - .5) * 2.;
  float glow = pw(1. - d, 3.);
  gl_FragColor = vec4((vec3(.86, .72, 1.) * smoothstep(.34, .12, d) * 3. + vec3(.36, .06, 1.) * glow * .8) * vA, 1.);
}`;

function Lamps({ lamps, row }: { lamps: Lamp[]; row: Row }) {
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => l.slice(0, 3)), 3));
    g.setAttribute('aLamp', new THREE.Float32BufferAttribute(lamps.flatMap((l) => l.slice(3)), 2));
    const m = new THREE.ShaderMaterial({
      vertexShader: lampVert,
      fragmentShader: lampFrag,
      uniforms: { uTime: U.uTime, uFog: U.uFog, uShow: row.show, uScale: { value: 1000 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo: g, mat: m };
  }, [lamps, row]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useAct(FROM, TO, ({ size, viewport, camera }) => {
    const lens = 2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360);
    mat.uniforms.uScale.value = (size.height * viewport.dpr) / lens;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} raycast={() => null} />;
}

/* ------------------------------------------------------------------ */
/* The containers                                                      */
/* ------------------------------------------------------------------ */

/** Dark plum steels, one per project. The lamps make them violet. */
const TONES = ['#2C2236', '#27233A', '#302238', '#292134', '#25243A', '#2F253A', '#2B2137', '#282439', '#312438', '#292638', '#2D2237'];

/** Plain containers that carry the raised ones: which project they stand under, and their height. */
const UNDER = STANDS.slice(0, N).flatMap((s, i) => (s.hang ? [] : Array.from({ length: Math.round(s.up / H) }, (_, k) => ({ i, y: k * H }))));
const ALL = N + UNDER.length;

/** The container cut up: everything that stays put, and the two halves of the door. aPaint is 1 on the door, 2 on corner castings, 3 on the edges where the halves meet. */
function cutCrate() {
  const g = crateGeometry(L, H, D);
  const get = (name: string) => g.getAttribute(name) as THREE.BufferAttribute;
  const [pos, nor, uv] = [get('position'), get('normal'), get('uv')];
  const front = g.groups[0].count / 2;
  const pick = (kind: number, test: (i: number, x: number) => boolean) => {
    const keep: number[] = [];
    for (let i = 0; i < pos.count; i += 3) if (test(i, pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2))) keep.push(i, i + 1, i + 2);
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(keep.flatMap((i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]), 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(keep.flatMap((i) => [nor.getX(i), nor.getY(i), nor.getZ(i)]), 3));
    out.setAttribute('uv', new THREE.Float32BufferAttribute(keep.flatMap((i) => [uv.getX(i), uv.getY(i)]), 2));
    out.setAttribute('aPaint', new THREE.Float32BufferAttribute(keep.map(() => kind), 1));
    return out;
  };
  const add = (kind: number, w: number, h: number, d: number, x: number, y: number, z: number) => {
    const b = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    b.translate(x, y, z);
    b.setAttribute('aPaint', new THREE.Float32BufferAttribute(new Float32Array(36).fill(kind), 1));
    return b;
  };
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((z) => [0.17, H - 0.17].map((y) => add(2, 0.42, 0.36, 0.42, x * (L / 2 - 0.19), y, z * (D / 2 - 0.19)))));
  const leaf = (s: number) => mergeGeometries([pick(1, (i, x) => i < front && x * s > 0), add(3, 0.05, DOOR.h, 0.2, s * 0.03, H / 2, D / 2 - 0.08)]);
  // the long side at the back is never seen, so it is left out
  const cut = [mergeGeometries([pick(0, (i) => i >= front * 2), ...corners]), leaf(-1), leaf(1)];
  g.dispose();
  return cut;
}

function steel(row: Row) {
  const m = new THREE.MeshStandardMaterial({ metalness: 0.4, roughness: 0.46, envMapIntensity: 0.5 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uRow: { value: row.rows }, uNames: { value: row.names }, uShow: row.show, uCalm: row.calm });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 aSlot; attribute float aPaint; attribute vec3 aTone; uniform vec4 uRow[${N}];\nvarying vec4 vRow; flat varying vec2 vSlot; centroid varying vec2 vQ; centroid varying float vPaint; centroid varying vec3 vTone, vWp, vOb;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSlot = aSlot; vRow = uRow[int(aSlot.x + .5)]; vPaint = aPaint; vQ = uv; vTone = aTone; vOb = position; vWp = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        centroid varying vec4 vRow; flat varying vec2 vSlot; centroid varying vec2 vQ; centroid varying float vPaint; centroid varying vec3 vTone, vWp, vOb;
        uniform sampler2D uNames; uniform float uShow, uCalm;
        ${NOISE}
        vec2 cell(float id, vec2 q){ return vec2((mod(id, 2.) + clamp(q.x, .003, .997)) * .5, (5. - floor(id * .5) + clamp(q.y, .006, .994)) / 6.); }`,
      )
      .replace(
        '#include <map_fragment>',
        `
        if (uShow < .999 && h21(gl_FragCoord.xy) > uShow) discard;
        float id = floor(vSlot.x + .5), own = 1. - vSlot.y;
        float door = step(.5, vPaint) * step(vPaint, 1.5);
        vec2 mt = vec2((vQ.x - .5) * ${f(DOOR.w)}, vQ.y * ${f(DOOR.h)});
        float sd = id * 7.3 + vSlot.y * 31.;
        vec2 gp = mix(vOb.xy + vOb.z * vec2(.7, .2), mt, door);
        float grime = fbm(gp * vec2(.55, .5) + sd);
        float drip = vnoise(vec2(gp.x * 5.5 + sd, gp.y * .30)) * vnoise(vec2(gp.x * 1.3 + sd, 4.));
        float rib = fract(vQ.x * 26.);
        float corner = min(min(abs(rib - .32), abs(rib - .5)), min(abs(rib - .82), min(rib, 1. - rib)));
        float wear = door * smoothstep(.055, .0, corner) * smoothstep(.52, .74, vnoise(mt * vec2(2.6, 2.2) + sd));
        wear = max(wear, door * .6 * smoothstep(.72, .84, vnoise(mt * vec2(13., 9.) + sd * 3.)) * smoothstep(.42, .7, grime));
        float ink = door * own * texture2D(uNames, cell(id, vQ)).r;
        diffuseColor.rgb = vTone * (.35 + 1.05 * grime) * (1. - .6 * drip) * mix(1., mix(.45, 1.15, smoothstep(0., .7, vQ.y)), door) * mix(mix(.35, 1., min(vRow.y, 1.)), mix(.10, .50 - .34 * vRow.z, smoothstep(-6.5, 0., vWp.y - vRow.x)), vSlot.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.34, .28, .44) * (.7 + .5 * grime) * (1. - .35 * drip) * mix(mix(.08, .35, uCalm), 1., min(vRow.y, 1.)), ink * (1. - wear));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.030, .020, .040), wear * .6);
        /* the holes in the corner castings */
        diffuseColor.rgb *= 1. - .92 * step(1.5, vPaint) * step(vPaint, 2.5) * smoothstep(.30, .26, length((vQ - .5) * vec2(1., 1.25)));
        `,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(.26 + .46 * grime + .25 * wear + .1 * ink - .1 * drip + .4 * smoothstep(.10, .45, fwidth(vQ.x * 26.)), .24, .95);')
      .replace(
        '#include <emissivemap_fragment>',
        `
        vec3 pale = vec3(.80, .63, 1.), hot = vec3(.50, .115, 1.), violet = vec3(.30, .030, 1.);
        float on = vRow.y;
        /* the light comes on from the left as the camera arrives */
        float lit = on * smoothstep(0., .22, min(on, 1.) * 1.24 - vQ.x) * own * door;
        float relief = mix(.50, 1., smoothstep(.6, 1., abs(normalize(vNormal).z)));
        totalEmissiveRadiance += pale * ink * relief * (1. - wear * .75) * (.86 + .28 * grime) * (lit * 1.35 + .010);
        totalEmissiveRadiance += violet * door * lit * (1. - ink) * relief * textureLod(uNames, cell(id, vQ), log2(float(textureSize(uNames, 0).x) / 64.)).r * .07;
        /* light from inside finds every gap around the door */
        float low = max(mt.y, 0.), split = abs(mt.x), side = max(min(vQ.x, 1. - vQ.x), 0.) * ${f(DOOR.w)}, high = max(${f(DOOR.h)} - mt.y, 0.);
        float gap = .25 + 1.1 * vnoise(vec2(mt.x * 1.6 + sd, sd)), gapY = .3 + .9 * vnoise(vec2(mt.y * 1.8, sd + 5.));
        float line = exp(-low * 18.) * gap * 1.5 + exp(-split * 40.) * gapY * 1.3 + exp(-side * 30.) * gapY * .35 + exp(-high * 34.) * gap * .25;
        float leak = exp(-low * 1.9) * .24 * gap + exp(-split * 3.4) * .10 * gapY + exp(-side * 3.) * .04;
        totalEmissiveRadiance += (mix(hot, pale, .6) * line * 1.3 + violet * leak * .5 * relief) * lit * (1. - ink * .5);
        /* it also falls on the frame below the door, and on the plain container underneath, until the doors are open and the drawing takes over */
        float down = vRow.x + .2 - vWp.y;
        float face = step(.5, normalize(vNormal).z);
        totalEmissiveRadiance += violet * on * face * (vSlot.y * exp(-max(down, 0.) * .75) * .10 * relief + own * (1. - door) * exp(-abs(down) * 6.) * .5) * (1. - .8 * vRow.z);
        totalEmissiveRadiance += pale * step(2.5, vPaint) * vRow.z * 2. * own;
        `,
      )
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.indirectSpecular *= vec3(1.12, 1., .9) * mix(.4, 1., min(vRow.y, 1.));')
      // edge smoothing guesses wildly on hair-thin faces: keep bare steel from sparkling
      .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(vPaint > .5 && vPaint < 1.5 || vPaint > 2.5 ? 1.7 : .55));\n#include <opaque_fragment>');
  };
  return m;
}

const matrix = new THREE.Matrix4();
const slide = new THREE.Matrix4();

/** How far the hanging container swings, in radians. It holds still when the camera flies in. */
const swing = () => Math.sin(env.time * 0.55) * 0.011 * (1 - env.dive);

function Crates({ row }: { row: Row }) {
  const { meshes, mat } = useMemo(() => {
    const m = steel(row);
    const slot = new Float32Array(ALL * 2);
    const tone = new Float32Array(ALL * 3);
    for (let i = 0; i < ALL; i++) {
      const at = i < N ? i : UNDER[i - N].i;
      slot.set([at, i < N ? 0 : 1], i * 2);
      new THREE.Color(TONES[(i < N ? at : at * 3 + i) % TONES.length]).toArray(tone, i * 3);
    }
    const list = cutCrate().map((g) => {
      g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(slot, 2));
      g.setAttribute('aTone', new THREE.InstancedBufferAttribute(tone, 3));
      const mesh = new THREE.InstancedMesh(g, m, ALL);
      UNDER.forEach((u, k) => mesh.setMatrixAt(N + k, matrix.makeTranslation(slotX(u.i) + Math.sin(k * 5.1) * 0.14, u.y + 0.04, YARD.z - 0.04)));
      mesh.frustumCulled = false;
      mesh.raycast = () => null;
      return mesh;
    });
    return { meshes: list, mat: m };
  }, [row]);
  useEffect(
    () => () => {
      meshes.forEach((m) => {
        m.geometry.dispose();
        m.dispose();
      });
      mat.dispose();
    },
    [meshes, mat],
  );
  useAct(FROM, TO, () => {
    for (let i = 0; i < N; i++) {
      const r = row.rows[i];
      if (i === HOOK) matrix.makeTranslation(slotX(i), PIVOT, YARD.z).multiply(slide.makeRotationZ(swing())).multiply(slide.makeTranslation(0, r.x + 0.06 - PIVOT, 0));
      else matrix.makeTranslation(slotX(i), r.x + 0.06, YARD.z);
      // the halves come off their seals first, then run apart
      const pop = smooth(0, 0.14, r.z) * 0.26;
      const run = smooth(0.06, 1, r.z) * (DOOR.w / 2 - 0.1);
      meshes[0].setMatrixAt(i, matrix);
      meshes[1].setMatrixAt(i, slide.makeTranslation(-run, 0, pop).premultiply(matrix));
      meshes[2].setMatrixAt(i, slide.makeTranslation(run, 0, pop).premultiply(matrix));
    }
    meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));
  });
  return meshes.map((m, i) => <primitive key={i} object={m} />);
}

/* ------------------------------------------------------------------ */
/* Inside: the project's drawing, lit up on the back wall              */
/* ------------------------------------------------------------------ */

const insideVert = /* glsl */ `
centroid varying vec3 vL, vW; centroid varying vec2 vUv;
void main(){ vL = (modelMatrix * vec4(position, 1.)).xyz - modelMatrix[3].xyz; vUv = uv; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const wallFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uOn;
centroid varying vec3 vL, vW; centroid varying vec2 vUv;
void main(){
  float back = vL.z + 2.05;
  vec2 q = abs(vL.xy) - vec2(${f(ART.w / 2)}, ${f(ART.h / 2)});
  float d = length(max(q, 0.));
  bool deck = abs(vL.y) > 1.95;
  float rib = back < .02 ? fract(vL.x / .4615) : deck ? fract(vL.x / .6) : fract(vL.z / .4615);
  float shade = deck ? smoothstep(.0, .05, min(rib, 1. - rib)) : .55 + .45 * smoothstep(.25, .45, abs(rib - .5));
  float light = exp(-d * .85 - back * .55) * (vL.y < -1.95 ? 1.15 : .75);
  vec3 c = mix(DEEP, HOT, light) * light * shade * .62;
  /* a tube of light around the drawing, and one along each edge of the opening */
  c += mix(HOT, PALE, .75) * (back < .02 ? exp(-abs(d - .16) * 34.) * 2.2 : 0.);
  c += mix(HOT, PALE, .7) * (deck ? exp(-abs(vL.z - 1.72) * 28.) * 1.9 + exp(-abs(vL.z - 1.72) * 2.2) * .28 : 0.);
  gl_FragColor = vec4(c * uOn, 1.);
}`;
const artFrag = /* glsl */ `
uniform sampler2D uArt; uniform float uOn, uReady;
centroid varying vec3 vL, vW; centroid varying vec2 vUv;
void main(){
  vec3 c = mix(vec3(.02, .004, .06), texture2D(uArt, vUv).rgb, uReady);
  gl_FragColor = vec4(c * uOn * 1.12, 1.);
}`;
const burstFrag = /* glsl */ `
${COMMON}
uniform float uOpen, uPower2;
centroid varying vec3 vL, vW; centroid varying vec2 vUv;
void main(){
  /* the light that pours out through the gap, drawn as a glow around it */
  vec2 q = abs(vL.xy) - vec2(uOpen * 5.8, 1.85);
  float d = length(max(q, 0.));
  float fan = exp(-d * .60) * (.34 - .30 * step(d, .001) * smoothstep(.15, .5, uOpen)) + exp(-max(q.x, 0.) * .16) * exp(-abs(vL.y) * 3.4) * .42 * (1. - uOpen);
  float fade = smoothstep(14., 7., abs(vL.x)) * smoothstep(8., 4., abs(vL.y));
  gl_FragColor = vec4(mix(VIOLET, PALE, .28) * fan * fade * uPower2, 1.);
}`;

/** One picture, redrawn for whichever project may be opened next. */
function useArt(full: boolean) {
  const art = useMemo(() => {
    const c = document.createElement('canvas');
    c.width = full ? 1280 : 640;
    c.height = c.width / 1.6;
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const images = new Map<Project['cover'], HTMLImageElement>();
    let shown: Project['cover'] | null = null;
    /** True once this drawing is in the picture. Ask again on the next frame if it is not. */
    const show = (kind: Project['cover']) => {
      if (shown === kind) return true;
      let img = images.get(kind);
      if (!img) {
        img = new Image();
        img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(coverSvg(kind))}`;
        images.set(kind, img);
      }
      if (!img.complete || !img.naturalWidth) return false;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      map.needsUpdate = true;
      shown = kind;
      return true;
    };
    return { map, show };
  }, [full]);
  useEffect(() => () => art.map.dispose(), [art]);
  return art;
}

function Inside({ row, full }: { row: Row; full: boolean }) {
  const group = useRef<THREE.Group>(null);
  const at = useRef(0);
  const art = useArt(full);
  const size = useThree((s) => s.size);

  // the drawing ends up exactly where the project panel shows it, so the picture never jumps
  useEffect(() => {
    const share = size.width <= 700 ? 0.62 : 1; // part of the window the panel gives it
    const shape = size.width / (size.height * share);
    const tall = (shape > ART.w / ART.h ? ART.w / shape : ART.h) / share;
    const far = tall / (2 * Math.tan((17 * Math.PI) / 180));
    site.projects.forEach((p, i) => {
      const y = STANDS[i].up + 0.06 + H / 2 - (0.5 - share / 2) * tall;
      dives.set(p.slug, { eye: new THREE.Vector3(slotX(i), y, YARD.z + ART.z + far), look: new THREE.Vector3(slotX(i), y, YARD.z + ART.z) });
    });
    return () => dives.clear();
  }, [size.width, size.height]);

  const { wall, screen, burst } = useMemo(() => {
    const on = { value: 0 };
    return {
      wall: new THREE.ShaderMaterial({ vertexShader: insideVert, fragmentShader: wallFrag, uniforms: { ...U, uOn: on }, side: THREE.BackSide }),
      screen: new THREE.ShaderMaterial({ vertexShader: insideVert, fragmentShader: artFrag, uniforms: { uArt: { value: art.map }, uOn: on, uReady: { value: 0 } } }),
      burst: new THREE.ShaderMaterial({ vertexShader: insideVert, fragmentShader: burstFrag, uniforms: { ...U, uOpen: { value: 0 }, uPower2: { value: 0 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    };
  }, [art]);
  useEffect(() => () => [wall, screen, burst].forEach((m) => m.dispose()), [wall, screen, burst]);
  // Next and Previous: the drawing is there by the time the panel closes and the camera backs out of it
  useEffect(() => useStore.subscribe((s, was) => void (s.slug && s.slug !== was.slug && art.show(site.projects.find((p) => p.slug === s.slug)!.cover))), [art]);

  useAct(FROM, TO, () => {
    const open = site.projects.findIndex((p) => p.slug === env.inside);
    if (open >= 0) at.current = open;
    const i = at.current;
    const wide = row.rows[i].z;
    if (group.current) {
      group.current.visible = env.warm || wide > 0;
      group.current.position.set(slotX(i), row.rows[i].x + 0.06 + H / 2, YARD.z);
    }
    // the next drawing gets ready while the camera rests at its container
    const rest = Math.round(env.t) - STOP.projects;
    if (wide > 0) screen.uniforms.uReady.value = art.show(site.projects[i].cover) ? 1 : 0;
    else if (site.projects[rest] && Math.abs(env.speed) < 0.2) art.show(site.projects[rest].cover);
    wall.uniforms.uOn.value = smooth(0, 0.12, wide);
    burst.uniforms.uOpen.value = smooth(0.06, 1, wide);
    burst.uniforms.uPower2.value = smooth(0, 0.1, wide) * (1 - smooth(0.4, 0.75, env.dive));
  });
  return (
    <group ref={group}>
      <mesh material={wall}>
        <boxGeometry args={[DOOR.w, DOOR.h, 4.1]} />
      </mesh>
      <mesh material={screen} position={[0, 0, ART.z]}>
        <planeGeometry args={[ART.w, ART.h]} />
      </mesh>
      <mesh material={burst} position={[0, 0, D / 2 + 0.5]}>
        <planeGeometry args={[30, 17]} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Pointer                                                             */
/* ------------------------------------------------------------------ */

/** Unseen boxes around the containers, so the pointer has something simple to hit. */
function Hits() {
  const over = useRef(-1);
  const close = (i: number) => Math.abs(env.t - STOP.projects - i) < 0.8;
  const enter = (i: number) => {
    if (over.current === i || !close(i)) return;
    over.current = i;
    useStore.getState().setHover(site.projects[i].slug);
    document.body.style.cursor = 'pointer';
  };
  const leave = () => {
    if (over.current < 0) return;
    over.current = -1;
    useStore.getState().setHover(null);
    document.body.style.cursor = '';
  };
  // the container can leave a pointer that does not move
  useAct(FROM, TO, () => {
    if (over.current >= 0 && (!close(over.current) || useStore.getState().slug)) leave();
  });
  useEffect(() => leave, []);
  return site.projects.map((p, i) => (
    <mesh
      key={p.slug}
      visible={false}
      position={[slotX(i), STANDS[i].up + H / 2, YARD.z]}
      onPointerOver={() => enter(i)}
      onPointerMove={() => enter(i)}
      onPointerOut={leave}
      onClick={() => {
        if (!close(i) || useStore.getState().slug) return;
        leave();
        useStore.getState().open(p.slug, false);
      }}
    >
      <boxGeometry args={[L, H, D]} />
    </mesh>
  ));
}

/* ------------------------------------------------------------------ */

function Scenery({ row, full }: { row: Row; full: boolean }) {
  const rig = useRef<THREE.Group>(null);
  const load = useRef<THREE.Group>(null);
  const { parts, lamps, hung, loaded, quay, iron, tops, mist, sheets } = useMemo(() => {
    const b = buildIron(full);
    const t = new THREE.DataTexture(b.tops, b.tops.length, 1, THREE.RedFormat);
    t.magFilter = t.minFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    const shared = { ...U, uRow: { value: row.rows }, uNames: { value: row.names }, uShow: row.show };
    return {
      ...b,
      mist: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: mistFrag, uniforms: { ...U, uShow: row.show }, transparent: true, depthWrite: false }),
      sheets: mergeGeometries(MIST.slice(0, full ? 3 : 1).map(([z, h]) => new THREE.PlaneGeometry(420, h).translate(120, h / 2, YARD.z + z))),
      hung: buildRig(),
      loaded: buildLoad(),
      tops: t,
      quay: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: quayFrag, uniforms: { ...shared, uTops: { value: t } }, defines: full ? {} : { LITE: 1 }, transparent: true }),
      iron: new THREE.ShaderMaterial({ vertexShader: ironVert, fragmentShader: ironFrag, uniforms: { ...shared, uSpot: { value: new THREE.Vector4() } } }),
    };
  }, [row, full]);
  useEffect(() => () => [quay, iron, tops, mist, sheets].forEach((x) => x.dispose()), [quay, iron, tops, mist, sheets]);
  useAct(FROM, TO, () => {
    const i = THREE.MathUtils.clamp(env.t - STOP.projects, 0, N - 1);
    const r = row.rows[Math.round(i)];
    (iron.uniforms.uSpot.value as THREE.Vector4).set(slotX(i), r.x + 2, YARD.z + 5, 0.9 * r.y);
    rig.current?.rotation.set(0, 0, swing());
    // out over the water, a pause, and back
    const run = 0.5 - 0.5 * Math.cos(env.time * 0.09);
    load.current?.position.set(LOAD.x - (4 + 54 * smooth(0.08, 0.92, run)) * LOAD.s, LOAD.y, 0);
  });
  return (
    <>
      <mesh material={quay} rotation={[-Math.PI / 2, 0, 0]} position={[130, 0.02, -911]} renderOrder={-0.5} raycast={() => null}>
        <planeGeometry args={[1300, 558]} />
      </mesh>
      <mesh geometry={sheets} material={mist} renderOrder={1} raycast={() => null} />
      <Iron parts={parts} mat={iron} seed={31} />
      <group ref={rig} position={[slotX(HOOK), PIVOT, YARD.z]}>
        <Iron parts={hung} mat={iron} seed={8} />
      </group>
      <group ref={load}>
        <Iron parts={loaded} mat={iron} seed={5} />
      </group>
      <Lamps lamps={lamps} row={row} />
    </>
  );
}

/** Scene 10: the harbour. Eleven containers in a row, one for every project. */
export function Yard({ full }: { full: boolean }) {
  const row = useMemo<Row>(() => ({ rows: STANDS.slice(0, N).map((s) => new THREE.Vector4(s.up, 0, 0, s.hang ? 1 : 0)), names: drawNames(full), show: { value: 0 }, calm: { value: 1 }, hover: STANDS.map(() => 0) }), [full]);
  useEffect(() => () => row.names.dispose(), [row]);
  const run = useRef({ t: 0, far: 0 });
  useAct(FROM, TO, () => {
    const { hover } = useStore.getState();
    // a jump down the page runs past all eleven in under a second. `far` is how many stops went by
    // lately: when it is more than a few, the row stays dark until the camera slows, so it never flashes
    const m = run.current;
    m.far = snapped() || env.inside ? 0 : (m.far + Math.min(Math.abs(env.t - m.t), 3)) * Math.exp(-env.dt * 2);
    m.t = env.t;
    const calm = 1 - smooth(1, 1.5, m.far);
    row.calm.value = calm;
    // from the wall the whole row glows a little, then each container waits for its stop
    const arrive = smooth(10.1, 10.5, env.t) * (1 - smooth(10.6, 11, env.t));
    row.show.value = smooth(FROM, FROM + 0.24, env.t);
    site.projects.forEach((p, i) => {
      const r = row.rows[i];
      row.hover[i] += ((hover === p.slug ? 1 : 0) - row.hover[i]) * (1 - Math.exp(-env.dt * 9));
      r.y = (Math.max(near(STOP.projects + i, 0.95), 0.34 * arrive) + row.hover[i] * 0.3) * calm;
      r.z = p.slug === env.inside ? smooth(0.04, 0.7, env.dive) : 0;
    });
  }, -1);
  return (
    <Act from={FROM} to={TO}>
      <Scenery row={row} full={full} />
      <Crates row={row} />
      <Inside row={row} full={full} />
      <Hits />
    </Act>
  );
}
