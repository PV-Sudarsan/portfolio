'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { site } from '@/content/site';
import { COMMON, NOISE, VERT } from '@/lib/glsl';
import { layout, paint } from '@/lib/glyphs';
import { TARGET, type V3 } from '@/lib/places';
import { STOP } from '@/lib/stops';
import { clamp01, easeInOut, env, seeded, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';

const FROM = STOP.vapt - 0.8;
const TO = STOP.vapt + 0.95;

/* ------------------------------------------------------------------ */
/* The plan. Metres from the middle of the tower's base: +z is the side */
/* the camera stands on                                                 */
/* ------------------------------------------------------------------ */

const HALF = TARGET.w / 2;
const GROUND = 6.5;
const STOREY = 4.5;
const ROOF = 13;
/** Height of a floor: 0 is the street, 13 the roof. */
const floorAt = (i: number) => (i ? GROUND + (i - 1) * STOREY : 0);

/** The probe's way in: the street, then nine nodes, the last one near the top. */
const WAY: V3[] = [
  [15, 1.1, 31],
  [-7.3, 3.3, 8],
  [7.2, 8.7, 8],
  [-7.3, 17.7, 8],
  [2.2, 22.4, 1.5],
  [7.5, 31.4, 6.5],
  [-6.8, 35.8, 7],
  [-0.5, 44.8, -1],
  [7.2, 49.2, 6],
  [-2.6, 58, 5],
];
const NODES = WAY.length - 1;

/**
 * Where the probe is, in nodes: 2.5 is halfway between the second and the
 * third. It rests at every node, and at stop 7 it rests at the sixth.
 */
function hops(t: number) {
  const s = STOP.vapt;
  const q = t < s ? ((t - s + 0.45) / 0.45) * 5.86 : 5.86 + ((t - s) / 0.13) * 2.8;
  const k = Math.floor(q);
  return Math.min(Math.max(k + easeInOut((q - k) / 0.62), 0), NODES);
}

/** Written once per frame, read by every shader of the scene. */
const S = {
  /** How far down the x-ray has come, in metres above the street. */
  uScan: { value: 99 },
  /** The tip of the probe, in the world. */
  uTip: { value: new THREE.Vector3() },
  uHops: { value: 0 },
  /** How many nodes have been closed again. */
  uShut: { value: 0 },
};

const XRAY = /* glsl */ `
${NOISE}
${COMMON}
uniform float uScan, uHops, uShut; uniform vec3 uTip;
const vec2 AXIS = vec2(${TARGET.x.toFixed(1)}, ${TARGET.z.toFixed(1)});
/* light only gets weaker in the air. It never adds haze of its own */
float air(vec3 w){ return exp(-pw(distance(w, cameraPosition) * uFog, 1.4)); }
/* 1 on the side of the building that faces us, 0 on the far side, so the near half reads first */
float nearSide(vec3 w){ return smoothstep(13., -13., dot(w.xz - AXIS, normalize(AXIS - cameraPosition.xz))); }
/* how much of a pixel a line of half-width w covers, x away from its middle */
float rule(float x, float w, float px){ return clamp((w + px * .5 - x) / px, 0., 1.) * min(1., w * 2.4 / px); }
/* 1 once node k is locked */
float shut(float k){ return smoothstep(0., 3., uShut - k); }
`;

const glow = (o: THREE.ShaderMaterialParameters) =>
  new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o, uniforms: { ...U, ...S, ...o.uniforms } });

/** One shape drawn many times. Each list holds the numbers for every copy, one after the other. */
function copies(base: THREE.BufferGeometry, lists: Record<string, [number[], number]>) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const name in base.attributes) g.setAttribute(name, base.attributes[name]);
  for (const name in lists) {
    const [list, size] = lists[name];
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list), size));
    g.instanceCount = list.length / size;
  }
  return g;
}

/* ------------------------------------------------------------------ */
/* Inside: floors, columns and racks, all of them boxes                 */
/* ------------------------------------------------------------------ */

const KIND = { floor: 0, column: 1, rack: 2, plant: 3 };

function furniture(full: boolean) {
  const rnd = seeded(7430);
  const at: number[] = [];
  const size: number[] = [];
  /** x, z: middle of the box. y: its underside. */
  const put = (kind: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
    at.push(x, y + h / 2, z, rnd());
    size.push(w, h, d, kind);
  };
  for (let i = 1; i <= ROOF; i++) put(KIND.floor, 0, floorAt(i) - 0.36, 0, 19.5, 0.36, 19.5);
  for (const x of [-9, -3, 3, 9]) for (const z of [-9, -3, 3, 9]) if (full || Math.abs(x) > 5 || Math.abs(z) > 5) put(KIND.column, x, 0, z, 0.55, floorAt(ROOF), 0.55);
  const rows = full ? [-6.8, -2.6, 1.4] : [-5.6, 0.6];
  for (let i = 0; i < ROOF; i++) {
    for (const z of i ? rows : rows.slice(0, 1)) {
      let x = -8.6 + rnd() * 1.6;
      while (x < 7.4) {
        const run = 2 + Math.floor(rnd() * 4);
        const tall = rnd() < 0.2 ? 2.9 : 2.35;
        for (let k = 0; k < run && x < 8; k++, x += 1.32) put(KIND.rack, x + 0.6, floorAt(i) + 0.02, z, 1.22, tall, 1.7);
        x += 1.1 + rnd() * 2.6;
      }
    }
  }
  const top = floorAt(ROOF);
  put(KIND.plant, -4.5, top, -3, 6, 2.6, 5);
  put(KIND.plant, 4.4, top, 3.4, 4, 1.8, 3.4);
  put(KIND.plant, 5.2, top, -5, 0.3, 14, 0.3);
  return copies(new THREE.BoxGeometry(1, 1, 1), { aAt: [at, 4], aSize: [size, 4] });
}

const boxVert = /* glsl */ `
attribute vec4 aAt;    /* middle, seed */
attribute vec4 aSize;  /* size, kind */
centroid varying vec3 vW, vP; flat varying vec3 vS, vN; flat varying float vSeed, vKind;
void main(){
  vP = (position + .5) * aSize.xyz; vS = aSize.xyz; vN = normal; vSeed = aAt.w; vKind = aSize.w;
  vec4 w = modelMatrix * vec4(aAt.xyz + position * aSize.xyz, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const boxFrag = /* glsl */ `
${XRAY}
centroid varying vec3 vW, vP; flat varying vec3 vS, vN; flat varying float vSeed, vKind;
void main(){
  if (vW.y < uScan) discard;
  vec3 v = normalize(vW - cameraPosition);
  /* like a real x-ray: the more material lies along the ray, the brighter */
  vec3 way = mix(vP, vS - vP, step(0., v)) / max(abs(v), vec3(1e-3));
  float through = min(way.x, min(way.y, way.z));
  vec2 f, s;
  if (abs(vN.x) > .5) { f = vP.zy; s = vS.zy; } else if (abs(vN.y) > .5) { f = vP.xz; s = vS.xz; } else { f = vP.xy; s = vS.xy; }
  vec2 px = fwidth(f), e = min(f, s - f);
  float edge = max(rule(e.x, .02, px.x), rule(e.y, .02, px.y));
  float dense, line = 0.; vec3 lamp = vec3(0.);
  if (vKind < .5) {
    dense = 1. - exp(-through * .085);
    if (abs(vN.y) > .5) {
      vec2 q = abs(fract(f / 2.4375) - .5) * 2.4375;
      line = max(rule(1.21875 - q.x, .015, px.x), rule(1.21875 - q.y, .015, px.y)) * .16;
    } else line = .55;
  } else if (vKind < 1.5) {
    dense = (1. - exp(-through * 1.1)) * .55; line = edge * .30;
  } else if (vKind < 2.5) {
    dense = (1. - exp(-through * .16));
    line = edge * .42;
    if (abs(vN.z) > .5) {
      float u = f.y * 5.1, row = floor(u), q = fract(u);
      float fine = smoothstep(.55, .16, px.y * 5.1);
      float unit = h21(vec2(row, vSeed * 91.));
      line += fine * smoothstep(.10, .0, min(q, 1. - q)) * .12;
      dense *= mix(1., .55 + .9 * unit, fine);
      vec2 d = vec2(fract(f.x * 7.4) - .5, q - .5);
      float r = h21(vec2(floor(f.x * 7.4), row + vSeed * 57.));
      float on = step(.72, r) * step(.35, unit) * mix(1., step(.4, fract(uTime * (.3 + r) + r * 9.)), step(.9, r));
      lamp = mix(HOT, PALE, step(.94, r)) * on * mix(.05, smoothstep(.40, .22, abs(d.x)) * smoothstep(.34, .18, abs(d.y)), fine) * 1.5;
    }
  } else {
    dense = (1. - exp(-through * .2)) * .6; line = edge * .5;
  }
  float depth = nearSide(vW);
  /* the probe lights the rooms it is in, and what it has seen stays a little clearer */
  float d = distance(vW, uTip);
  float lit = 1. / (1. + d * d * .045);
  float seen = smoothstep(uTip.y + 7., uTip.y - 3., vW.y);
  float a = dense * .16 + line * .5;
  vec3 c = mix(VIOLET * .75, mix(HOT, PALE, .7), clamp(a * 1.6 + lit * .6, 0., 1.)) * a * (.55 + .35 * seen + lit * 3.2);
  c += lamp * (.45 + .4 * seen);
  c *= mix(.24, 1., depth);
  gl_FragColor = vec4(c * air(vW), 1.);
}`;

/* ------------------------------------------------------------------ */
/* The skin: glass, once the x-ray has passed. Before that, a tower like */
/* all the others                                                       */
/* ------------------------------------------------------------------ */

/** Takes the city behind the tower down, so the drawing stands on black. */
const backFrag = /* glsl */ `
${XRAY}
centroid varying vec2 vUv; centroid varying vec3 vN, vW;
void main(){
  if (vW.y < uScan) discard;
  gl_FragColor = vec4(haze(VOID * .5, vW), .86);
}`;

const skinFrag = /* glsl */ `
${XRAY}
centroid varying vec2 vUv; centroid varying vec3 vN, vW;
void main(){
  if (vW.y < uScan) discard;
  vec3 p = vec3(vW.x - AXIS.x, vW.y, vW.z - AXIS.y);
  vec3 v = normalize(vW - cameraPosition), n = normalize(vN);
  bool flat_ = abs(n.y) > .5;
  float h = flat_ ? p.x : abs(n.x) > .5 ? p.z : p.x;
  float y = flat_ ? p.z + ${HALF.toFixed(1)} : p.y;
  vec2 f = vec2(h, y), px = fwidth(f);
  float side = ${HALF.toFixed(1)} - abs(h);
  float corner = max(rule(side, .07, px.x), rule(${TARGET.h.toFixed(1)} - p.y, .07, px.y) * (flat_ ? 0. : 1.));
  if (flat_) corner = max(corner, rule(${HALF.toFixed(1)} - abs(p.z), .07, px.y));
  /* window frames: one line per floor, thinner ones between */
  float fl = abs(fract((p.y - ${GROUND.toFixed(1)}) / ${STOREY.toFixed(1)} + .5) - .5) * ${STOREY.toFixed(1)};
  float bar = abs(fract(h / 2.5) - .5) * 2.5;
  float frames = flat_ ? 0. : rule(fl, .03, px.y) * .34 + rule(1.25 - bar, .018, px.x) * .15;
  /* glass: it mirrors the eclipse at a low angle, and next to nothing from the front */
  float graze = 1. - abs(dot(n, v));
  float mirror = .03 + .97 * pw(graze, 5.);
  vec3 r = reflect(v, n);
  float off = sqrt(max(2. - 2. * dot(r, SUN), 0.));
  vec3 sky = skyBase(r) * 2.2 + (HOT * exp(-abs(off - .172) * 11.) * .75 + PALE * exp(-abs(off - .172) * 46.) * .8) * uSun * smoothstep(-.02, .05, r.y);
  float front = gl_FrontFacing ? 1. : 0.;
  float seen = smoothstep(uTip.y + 7., uTip.y - 3., vW.y);
  vec3 c = mix(HOT, PALE, .75) * (corner * .95 + frames * (.7 + .5 * seen)) * mix(.22, 1., front);
  c += sky * mirror * front + VIOLET * pw(graze, 3.) * .035;
  /* fresh from the x-ray it still burns */
  c += mix(HOT, PALE, .6) * exp(-(vW.y - uScan) * .9) * (.10 + corner + frames) * step(-5., uScan);
  gl_FragColor = vec4(c * air(vW), 1.);
}`;

/** The same racks as in City.tsx, so nobody can tell this tower from its neighbours until the x-ray comes. */
const wallFrag = /* glsl */ `
${XRAY}
centroid varying vec2 vUv; centroid varying vec3 vN, vW;
void main(){
  if (vW.y > uScan) discard;
  vec3 p = vec3(vW.x - AXIS.x, vW.y, vW.z - AXIS.y);
  vec2 f = vec2((abs(vN.x) > .5 ? p.z : p.x) + ${HALF.toFixed(1)}, p.y);
  vec2 fw = fwidth(f) + 1e-4, cell = f / vec2(.58, 1.18), id = floor(cell), q = fract(cell);
  float unit = h21(vec2(id.y, 613.) + vN.xz * 3.), on = h21(id + vec2(97., unit * 17.));
  float lod = smoothstep(.30, 1.05, max(fw.x / .58, fw.y / 1.18));
  float lit = step(.52, on) * step(.24, unit) * step(unit, .90);
  float led = smoothstep(.36, .26, abs(q.x - .5)) * smoothstep(.20, .12, abs(q.y - .46));
  vec3 c = VOID * 1.4;
  c += mix(VIOLET, PALE, step(.80, h11(on * 47.)) * .85) * mix(led * lit, .10, lod) * (1.1 + 1.6 * h11(on * 23.));
  c += HOT * mix(step(.90, unit) * smoothstep(.12, .05, abs(q.y - .5)), step(.90, unit) * .16, lod) * 1.5;
  c += HOT * rule(min(f.x, ${TARGET.w.toFixed(1)} - f.x), .10, fw.x) * 1.25;
  c += VIOLET * exp(-f.y * .13) * .20;
  c += mix(HOT, PALE, .6) * exp(-(uScan - vW.y) * .7) * .9;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

/** The x-ray itself: a sheet of light that comes down through the tower. */
const sheetFrag = /* glsl */ `
${XRAY}
centroid varying vec2 vUv; centroid varying vec3 vN, vW;
void main(){
  vec2 p = vW.xz - AXIS, d = abs(p) - ${HALF.toFixed(1)};
  float o = length(max(d, 0.)) + min(max(d.x, d.y), 0.);
  float line = exp(-abs(o) * 5.) * 1.6 + exp(-max(o, 0.) * .75) * step(0., o) * .32;
  vec2 g = abs(fract(p / 1.25) - .5);
  float net = smoothstep(.44, .5, max(g.x, g.y)) * .10 + .05;
  float show = smoothstep(-1., 3., uScan) * smoothstep(${(TARGET.h + 4).toFixed(1)}, ${(TARGET.h - 1).toFixed(1)}, uScan);
  gl_FragColor = vec4(mix(HOT, PALE, .5) * (line + net * step(o, 0.)) * show * air(vW), 1.);
}`;

/* ------------------------------------------------------------------ */
/* The network, and the probe that climbs through it                    */
/* ------------------------------------------------------------------ */

/** Nodes on every floor, joined along the floor and once to the floor above. */
function network(full: boolean) {
  const rnd = seeded(911);
  const small: V3[] = [];
  const links: [V3, V3][] = [];
  let below: V3[] = [];
  for (let i = 0; i < ROOF; i++) {
    const here: V3[] = WAY.slice(1).filter((p) => p[1] > floorAt(i) && p[1] < floorAt(i + 1));
    const n = full ? 4 : 2;
    for (let k = 0; k < n; k++) {
      const p: V3 = [-8 + ((k + 0.15 + rnd() * 0.7) * 16) / n, floorAt(i) + 3.35 + (i ? 0 : 1.6), [-4.7, 3.9, 8.4][Math.floor(rnd() * 3)]];
      if (WAY.some((w) => Math.hypot(w[0] - p[0], w[1] - p[1]) < 3)) continue;
      small.push(p);
      here.push(p);
    }
    here.sort((a, b) => a[0] - b[0]);
    for (let k = 1; k < here.length; k++) links.push([here[k - 1], here[k]]);
    const far = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    if (below.length && here.length) {
      const pairs = below.flatMap((a) => here.map((b): [V3, V3] => [a, b])).sort((p, q) => far(...p) - far(...q));
      links.push(pairs[0]);
      if (full && pairs.length > 5) links.push(pairs[4]);
    }
    below = here;
  }
  for (let k = 1; k < NODES; k++) links.push([WAY[k], WAY[k + 1]]);
  return { small, links };
}

const lineVert = /* glsl */ `
${XRAY}
attribute vec4 aA;  /* start; -1 for a cable, or the number of the hop */
attribute vec4 aB;  /* end, seed */
uniform float uMirror;
centroid varying float vX, vY; flat varying float vLong, vHop, vSeed; centroid varying vec3 vW;
void main(){
  vec3 a = (modelMatrix * vec4(aA.xyz, 1.)).xyz, b = (modelMatrix * vec4(aB.xyz, 1.)).xyz;
  a.y *= uMirror; b.y *= uMirror;
  vec3 p = mix(a, b, position.y), eye = p - cameraPosition;
  float wide = aA.w < 0. ? max(.12, length(eye) * .003) : 2.4;
  vX = position.x * wide; vY = position.y; vLong = distance(a, b); vHop = aA.w; vSeed = aB.w;
  p += normalize(cross(b - a, eye)) * vX; vW = p;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;

const lineFrag = /* glsl */ `
${XRAY}
uniform float uMirror;
centroid varying float vX, vY; flat varying float vLong, vHop, vSeed; centroid varying vec3 vW;
void main(){
  if (abs(vW.y) < uScan) discard;
  float x = abs(vX), px = fwidth(vX);
  vec3 c;
  if (vHop < 0.) {
    float l = rule(x, .022, px);
    float run = fract(vY * vLong / 13. - uTime * (.10 + .10 * vSeed) + vSeed * 7.);
    c = (VIOLET * .55 + HOT * .1) * l + mix(HOT, PALE, .5) * l * exp(-run * 26.) * 1.6;
    c *= mix(.3, 1., nearSide(vW));
  } else {
    float ahead = (uHops - vHop - vY) * vLong;   /* metres to the tip */
    float hot = exp(-max(ahead, 0.) * .13);
    float on = clamp(ahead / .25 + .5, 0., 1.) * (1. - shut(vHop));
    float shake = .94 + .12 * vnoise(vec2(ahead * 1.3 - uTime * 9., vHop));
    c = vec3(1., .94, 1.) * rule(x, .055, px) * (1.5 + 2.2 * hot) * shake;
    c += mix(HOT, PALE, .45) * (exp(-x * x * 26.) * (.30 + .6 * hot) + exp(-x * 2.6) * smoothstep(2.4, 1.2, x) * (.05 + .16 * hot));
    c *= on;
  }
  if (uMirror < 0.) c *= .55 * exp(vW.y * .25);
  gl_FragColor = vec4(c * air(vW), 1.);
}`;

/** Flat marks that always face the camera: small nodes, the ring around a node just reached, the flare at the tip. */
const markVert = /* glsl */ `
${XRAY}
attribute vec4 aAt;  /* middle, size */
attribute vec2 aIs;  /* 0 small node, 1 node on the way, 2 tip; number or seed */
centroid varying vec2 vP; flat varying vec2 vIs; flat varying float vSize; centroid varying vec3 vW;
void main(){
  vec3 at = aIs.x > 1.5 ? uTip : (modelMatrix * vec4(aAt.xyz, 1.)).xyz;
  vec3 r = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), u = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vP = position.xy * 2.; vIs = aIs; vSize = aAt.w;
  vW = at + (r * vP.x + u * vP.y) * aAt.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;

const markFrag = /* glsl */ `
${XRAY}
centroid varying vec2 vP; flat varying vec2 vIs; flat varying float vSize; centroid varying vec3 vW;
void main(){
  if (vW.y < uScan) discard;
  float r = length(vP) * vSize, px = fwidth(r);
  vec3 c = vec3(0.);
  if (vIs.x < .5) {
    c = mix(VIOLET, HOT, .6) * (rule(abs(r - .26), .045, px) * .9 + smoothstep(.12 + px, .10, r) * .8) * mix(.3, 1., nearSide(vW));
  } else if (vIs.x < 1.5) {
    float since = uHops - vIs.y;                 /* 0 as the probe arrives */
    float closing = clamp((uShut - vIs.y) / 3., 0., 1.);
    float here = step(-.001, since) * (1. - smoothstep(.02, .5, since)) * (1. - step(.001, closing));
    /* while the probe rests here, rings keep running out */
    for (int i = 0; i < 2; i++) {
      float a = fract(uTime * .55 + float(i) * .5);
      c += PALE * rule(abs(r - 1.5 - a * 3.6), .05 + .05 * (1. - a), px) * pw(1. - a, 1.6) * 1.1 * here;
    }
    /* the snap of the lock */
    c += mix(HOT, PALE, .5) * rule(abs(r - 1.7 - closing * 3.), .09, px) * sin(closing * 3.1416) * 1.6;
    c += HOT * exp(-r * r * .35) * sin(closing * 3.1416) * .9;
    c += mix(HOT, PALE, .5) * exp(-r * 1.5) * .22 * step(0., since) * (1. - closing);
  } else {
    float out_ = step(.001, uHops) * (1. - smoothstep(0., 1.5, uShut));
    c = vec3(1., .95, 1.) * (exp(-r * r * 9.) * 3. + exp(-r * 2.2) * .5 + exp(-abs(vP.y) * vSize * 9.) * exp(-abs(vP.x) * vSize * .75) * .7) * out_;
    c *= smoothstep(1., .6, length(vP));
  }
  gl_FragColor = vec4(c * air(vW), 1.);
}`;

/** A node on the probe's way: six blades of a hexagon, the shield's own shape. Open they leave a hole; the lock slides them together. */
function bladeGeometry() {
  const pos: number[] = [];
  const nor: number[] = [];
  const tip: number[] = [];
  const dir: number[] = [];
  const depth = 0.32;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    const b = a + Math.PI / 3;
    const m = a + Math.PI / 6;
    const c: V3[] = [
      [0, 0, 1],
      [Math.cos(a), Math.sin(a), 0],
      [Math.cos(b), Math.sin(b), 0],
    ];
    const tri = (v: [number, number, number, number][], n: V3) =>
      v.forEach(([x, y, z, w]) => {
        pos.push(x, y, z);
        nor.push(...n);
        tip.push(w);
        dir.push(Math.cos(m), Math.sin(m), k);
      });
    const p = (i: number, z: number): [number, number, number, number] => [c[i][0], c[i][1], z, c[i][2]];
    tri([p(0, depth), p(1, depth), p(2, depth)], [0, 0, 1]);
    tri([p(0, -depth), p(2, -depth), p(1, -depth)], [0, 0, -1]);
    tri([p(1, -depth), p(2, -depth), p(2, depth), p(1, -depth), p(2, depth), p(1, depth)], [Math.cos(m), Math.sin(m), 0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  g.setAttribute('aDir', new THREE.Float32BufferAttribute(dir, 3));
  return g;
}

const bladeVert = /* glsl */ `
${XRAY}
attribute vec4 aAt;   /* middle, number */
attribute float aTip; /* 1 in the middle of the hexagon, 0 on its rim */
attribute vec3 aDir;  /* the way this blade slides, and its number */
centroid varying float vTip, vShut, vSince; centroid varying vec3 vW, vN; centroid varying vec2 vQ; flat varying float vK;
void main(){
  vec3 at = (modelMatrix * vec4(aAt.xyz, 1.)).xyz;
  vShut = shut(aAt.w); vSince = uHops - aAt.w; vTip = aTip; vK = aDir.z;
  float open = 1. - vShut;
  float a = open * 1.05, ca = cos(a), sa = sin(a);
  vec3 p = position; p.xy += aDir.xy * open * .20; p.xy = mat2(ca, sa, -sa, ca) * p.xy; vQ = position.xy;
  vec3 n = normal; n.xy = mat2(ca, sa, -sa, ca) * n.xy;
  /* upright, and turned to the camera */
  vec3 to = cameraPosition - at; to.y = 0.; vec3 fz = normalize(to), fx = vec3(fz.z, 0., -fz.x);
  float size = 1.5 * (1. + .16 * sin(vShut * 3.1416));
  vN = fx * n.x + vec3(0., n.y, 0.) + fz * n.z;
  vW = at + (fx * p.x + vec3(0., p.y, 0.) + fz * p.z) * size;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;

const bladeFrag = /* glsl */ `
${XRAY}
centroid varying float vTip, vShut, vSince; centroid varying vec3 vW, vN; centroid varying vec2 vQ; flat varying float vK;
void main(){
  if (vW.y < uScan) discard;
  float px = fwidth(vTip);
  /* open, only the rim is there. The lock fills it from the rim to the middle */
  float fill = mix(.17, 1.02, vShut);
  float a = smoothstep(fill + px, fill, vTip);
  if (a < .02) discard;
  float reached = smoothstep(-.02, .02, vSince);
  vec3 idle = mix(VIOLET, HOT, .35) * .55;
  vec3 found = mix(PALE, vec3(1.), .5) * 1.25;
  vec3 v = normalize(cameraPosition - vW);
  /* closed, it is a piece of cut violet glass */
  float facet = .72 + .28 * cos(vK * 1.0472 + .6);
  vec3 solid = mix(VIOLET, HOT, .35 + .3 * vQ.y) * facet * .95;
  solid += mix(HOT, PALE, .6) * smoothstep(.12, .02, vTip) * .9;
  solid += PALE * pw(dot(reflect(-v, normalize(vN)), normalize(vec3(.3, .75, .55))), 24.) * .5;
  vec3 c = mix(mix(idle, found, reached), solid, vShut);
  c *= .55 + .45 * abs(dot(normalize(vN), v));
  gl_FragColor = vec4(haze(c, vW), a);
}`;

/* ------------------------------------------------------------------ */
/* The names of the tools, on the glass beside the first three nodes    */
/* ------------------------------------------------------------------ */

const CAP = 2.35;
const TRACK = 0.05;

function signs(full: boolean) {
  const words = site.guard.vapt.tools.slice(0, 3);
  const size = full ? 150 : 84;
  const pad = Math.round(size * 0.34);
  const wide = words.map((w) => layout(w, 'tower', TRACK).width);
  const c = document.createElement('canvas');
  c.width = Math.ceil(Math.max(...wide) * size) + pad * 2;
  c.height = words.length * (size + pad * 2);
  const x = c.getContext('2d')!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = '#fff';
  const pos: number[] = [];
  const uv: number[] = [];
  const own: number[] = [];
  words.forEach((w, i) => {
    const top = i * (size + pad * 2);
    paint(x, w, pad, top + pad + size, size, 'tower', TRACK);
    const k = CAP / size;
    const [nx, ny] = WAY[i + 1];
    const px = wide[i] * size + pad * 2;
    const long = px * k;
    const high = (size + pad * 2) * k;
    // the word starts at its node, on whichever side there is room
    const left = nx < 0 ? nx + 2.05 : nx - 2.05 - long;
    const y = ny - high / 2;
    const u1 = px / c.width;
    const v1 = 1 - top / c.height;
    const v0 = 1 - (top + size + pad * 2) / c.height;
    const at = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 0],
      [1, 1],
      [0, 1],
    ];
    for (const [a, b] of at) {
      pos.push(left + a * long, y + b * high, HALF + 0.12);
      uv.push(a * u1, v0 + (v1 - v0) * b);
      own.push(i + 1, nx < 0 ? a : 1 - a, b, long);
    }
  });
  const map = new THREE.CanvasTexture(c);
  map.anisotropy = 8;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aOwn', new THREE.Float32BufferAttribute(own, 4));
  return { map, g };
}

const signVert = /* glsl */ `
attribute vec4 aOwn;  /* node, distance from it 0..1, height 0..1, length */
centroid varying vec2 vUv; centroid varying vec4 vOwn; centroid varying vec3 vW;
void main(){
  vUv = uv; vOwn = aOwn;
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const signFrag = /* glsl */ `
${XRAY}
uniform sampler2D uMap;
centroid varying vec2 vUv; centroid varying vec4 vOwn; centroid varying vec3 vW;
void main(){
  /* the word is wiped on as the probe arrives, starting at the node */
  float since = uHops - vOwn.x;
  float open = smoothstep(-.10, .34, since) * 1.12;
  float edge = open - vOwn.y;
  float on = smoothstep(0., .02, edge);
  if (on < .01) discard;
  float ink = smoothstep(.32, .62, texture2D(uMap, vUv).r);
  float py = fwidth(vOwn.z);
  float rail = max(rule(vOwn.z, .008, py), rule(1. - vOwn.z, .008, py));
  float locked = shut(vOwn.x);
  vec3 c = mix(PALE * 1.02 + .1, mix(VIOLET, HOT, .55) * .9, locked) * ink;
  c += mix(HOT, PALE, .5) * rail * .55 + vec3(1., .93, 1.) * exp(-edge * 30.) * (1. - smoothstep(.34, .5, since)) * 1.4;
  gl_FragColor = vec4(haze(c, vW), max(ink, max(rail * .7, .74)) * on);
}`;

/* ------------------------------------------------------------------ */

function build(full: boolean) {
  const { small, links } = network(full);
  const box = () => new THREE.BoxGeometry(TARGET.w, TARGET.h, TARGET.d).translate(0, TARGET.h / 2, 0);
  const strip = new THREE.PlaneGeometry(2, 1, 1, 10).translate(0, 0.5, 0);
  const rnd = seeded(33);
  const a: number[] = [];
  const b: number[] = [];
  links.forEach(([p, q]) => (a.push(...p, -1), b.push(...q, rnd())));
  for (let k = 0; k < NODES; k++) {
    a.push(...WAY[k], k);
    b.push(...WAY[k + 1], 0);
  }
  const lines = copies(strip, { aA: [a, 4], aB: [b, 4] });
  const marks = copies(new THREE.PlaneGeometry(1, 1), {
    aAt: [[...small.flatMap((p) => [...p, 0.4]), ...WAY.slice(1).flatMap((p) => [...p, 5.6]), 0, 0, 0, 4.5], 4],
    aIs: [[...small.flatMap(() => [0, rnd()]), ...WAY.slice(1).flatMap((_, k) => [1, k + 1]), 2, 0], 2],
  });
  const { map, g: sign } = signs(full);
  const line = (mirror: number) => glow({ vertexShader: lineVert, fragmentShader: lineFrag, side: THREE.DoubleSide, uniforms: { uMirror: { value: mirror } } });
  const solid = { blending: THREE.NormalBlending };
  const parts: [string, THREE.BufferGeometry, THREE.ShaderMaterial, number][] = [
    ['wall', box(), glow({ vertexShader: VERT, fragmentShader: wallFrag, transparent: false, depthWrite: true, ...solid }), 0],
    ['back', box(), glow({ vertexShader: VERT, fragmentShader: backFrag, side: THREE.BackSide, ...solid }), 4],
    ['inside', furniture(full), glow({ vertexShader: boxVert, fragmentShader: boxFrag }), 5],
    ['lines', lines, line(1), 6],
    ['skin', box(), glow({ vertexShader: VERT, fragmentShader: skinFrag, side: THREE.DoubleSide }), 7],
    ['blades', copies(bladeGeometry(), { aAt: [WAY.slice(1).flatMap((p, k) => [...p, k + 1]), 4] }), glow({ vertexShader: bladeVert, fragmentShader: bladeFrag, depthWrite: true, ...solid }), 8],
    ['marks', marks, glow({ vertexShader: markVert, fragmentShader: markFrag }), 9],
    ['signs', sign, glow({ vertexShader: signVert, fragmentShader: signFrag, uniforms: { uMap: { value: map } }, ...solid }), 10],
    ['sheet', new THREE.PlaneGeometry(34, 34).rotateX(-Math.PI / 2), glow({ vertexShader: VERT, fragmentShader: sheetFrag, side: THREE.DoubleSide }), 11],
  ];
  // the probe again, upside down, seen through the wet street
  if (full) parts.push(['mirror', lines, line(-1), -2]);
  const meshes = Object.fromEntries(
    parts.map(([name, g, m, order]) => {
      const mesh = new THREE.Mesh(g, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      return [name, mesh];
    }),
  );
  return { meshes, map };
}

/** Scene 8: one tower, x-rayed. A probe finds nine ways through it, and every one of them gets locked. */
export function Xray({ full }: { full: boolean }) {
  const made = useMemo(() => build(full), [full]);
  useEffect(
    () => () => {
      Object.values(made.meshes).forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
      made.map.dispose();
    },
    [made],
  );
  useAct(FROM, TO, () => {
    const t = env.t;
    const { wall, sheet } = made.meshes;
    S.uScan.value = 68 - 80 * smooth(STOP.vapt - 0.6, STOP.vapt - 0.36, t);
    S.uHops.value = hops(t);
    S.uShut.value = (t - STOP.vapt - 0.13) / 0.013 + 1;
    const k = Math.min(Math.floor(S.uHops.value), NODES - 1);
    const f = clamp01(S.uHops.value - k);
    const [p, q] = [WAY[k], WAY[k + 1]];
    S.uTip.value.set(TARGET.x + p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, TARGET.z + p[2] + (q[2] - p[2]) * f);
    sheet.position.y = S.uScan.value;
    sheet.visible = env.warm || (S.uScan.value > -1 && S.uScan.value < 67);
    wall.visible = env.warm || S.uScan.value > 0;
  });
  return (
    <Act from={FROM} to={TO} position={[TARGET.x, 0, TARGET.z]}>
      {Object.entries(made.meshes).map(([name, m]) => (
        <primitive key={name} object={m} />
      ))}
    </Act>
  );
}
