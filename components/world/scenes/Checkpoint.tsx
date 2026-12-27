'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COMMON, NOISE, VERT } from '@/lib/glsl';
import { CHECKPOINT } from '@/lib/places';
import { STOP } from '@/lib/stops';
import { env, seeded, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';
import { block, turned } from './Vaults';

const FROM = STOP.identity - 0.72;
const TO = STOP.identity + 0.75;

/* ------------------------------------------------------------------ */
/* Measures, in metres, from the middle of the rings                    */
/* ------------------------------------------------------------------ */

/** Inner radius, outer radius and depth of each ring, from the outside in. Each one hangs inside the one before. */
const RINGS = [
  { r0: 12.5, r1: 14.3, d: 2.1, clamps: 8 },
  { r0: 9.9, r1: 11.5, d: 1.8, clamps: 6 },
  { r0: 7.4, r1: 8.9, d: 1.5, clamps: 6 },
];
/** Radius of the sheet of light. */
const LENS = 7.42;
const HIGH = CHECKPOINT[1];
/** Where the badges come from, how far they travel, and how fast. */
const START = -60;
const LONG = 112;
const SPEED = 8;
/** One badge in this many is refused. */
const REFUSE = 7;

/** Written once per frame, read by every shader here. */
const S = {
  /** Which way the sheet of light faces. */
  uFace: { value: new THREE.Vector3(0, 0, 1) },
  /** The badges that went through last: x, y, seconds ago, 1 if refused. */
  uHits: { value: Array.from({ length: 5 }, () => new THREE.Vector4(0, 0, 99, 0)) },
};

/* ------------------------------------------------------------------ */
/* Steel: the rings, their clamps and pins, and the two pylons          */
/* ------------------------------------------------------------------ */

/** Marks how a part shines: `lit` 0..1, and the number of its ring (3 for the pylons). */
function mark(g: THREE.BufferGeometry, lit: number, ring: number) {
  const out = g.index ? g.toNonIndexed() : g;
  const n = out.getAttribute('position').count;
  out.deleteAttribute('uv');
  out.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(n).fill(lit), 1));
  out.setAttribute('aRing', new THREE.BufferAttribute(new Float32Array(n).fill(ring), 1));
  return out;
}

function ringGeometry(i: number, full: boolean) {
  const { r0, r1, d, clamps } = RINGS[i];
  const w = r1 - r0;
  const h = d / 2;
  const c = 0.16;
  const e = 0.34; // the lit edge, cut wide so it faces the camera and the axis at once
  const segs = full ? 120 : 64;
  const g = [
    mark(turned([[r0 + e, h], [r0 + w * 0.46, h], [r0 + w * 0.52, h - 0.2], [r0 + w * 0.74, h - 0.2], [r0 + w * 0.8, h], [r1 - c, h], [r1, h - c], [r1, c - h], [r1 - c, -h], [r0 + e, -h]], segs), 0, i),
    mark(turned([[r0, e - h], [r0, h - e]], segs), 0, i),
    mark(turned([[r0 + e, -h], [r0, e - h]], segs), 0.7, i),
    mark(turned([[r0, h - e], [r0 + e, h]], segs), 1, i),
  ];
  for (let k = 0; k < clamps; k++) {
    const a = ((k + 0.5) / clamps) * Math.PI * 2;
    const at = (b: THREE.BufferGeometry, r: number, z: number) => b.translate(r, 0, z).rotateZ(a);
    g.push(mark(at(block(w - 0.28, 1.7, d + 0.44, 0.12), (r0 + r1) / 2 + 0.3, 0), 0, i));
    if (full) for (const y of [-0.55, 0.55]) g.push(mark(at(block(w * 0.5, 0.16, 0.12, 0.04).translate(0, y, 0), (r0 + r1) / 2 + 0.36, h + 0.24), 0, i));
    g.push(mark(at(block(0.5, 0.2, 0.06, 0.02), (r0 + r1) / 2 + 0.36, h + 0.25), 0.8, i));
  }
  // the pins it hangs on: left and right, or above and below
  const from = i ? RINGS[i - 1].r0 : 17.4;
  for (const s of [-1, 1]) {
    const pin = new THREE.CylinderGeometry(0.42, 0.42, from - r1 + 0.5, full ? 20 : 10).translate(0, (from + r1) / 2, 0);
    const collar = new THREE.CylinderGeometry(0.72, 0.72, 0.3, full ? 20 : 10).translate(0, r1 + 0.14, 0);
    const turn = (i === 1 ? 0 : -Math.PI / 2) + (s < 0 ? Math.PI : 0);
    g.push(mark(pin.rotateZ(turn), 0, i), mark(collar.rotateZ(turn), 0, i));
  }
  return mergeGeometries(g);
}

/** Two pylons on the kerbs that carry the outer ring. */
function pylons(full: boolean) {
  const g: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const x = s * 18.6;
    const leg = (z: number, lean: number) => {
      const b = block(2.1, HIGH + 1.5, 1.5, 0.16);
      b.rotateX(lean).translate(x, -(HIGH - 1.5) / 2 - 0.7, z);
      return mark(b, 0, 3);
    };
    g.push(leg(3.1, -0.24), leg(-3.1, 0.24));
    g.push(mark(block(2.6, 3.2, 4.4, 0.3).translate(x, 0, 0), 0, 3));
    g.push(mark(block(3.4, 1.4, 12, 0.25).translate(x, 0.7 - HIGH, 0), 0, 3));
    if (full) g.push(mark(block(1.5, 0.7, 7.2, 0.12).translate(x, -8.2, 0), 0, 3));
    for (const r of [1.15, 0.8]) g.push(mark(new THREE.CylinderGeometry(r, r, 0.3, full ? 28 : 14).rotateZ(Math.PI / 2).translate(x - s * (r > 1 ? 1.42 : 1.6), 0, 0), 0, 3));
    g.push(mark(block(0.1, 2.2, 0.2, 0.03).translate(x - s * 0.4, -0.1, 2.22), 1, 3), mark(block(0.12, 0.16, 9.6, 0.03).translate(x - s * 1.72, 0.7 - HIGH, 0), 1, 3));
  }
  return mergeGeometries(g);
}

function useSteel() {
  const m = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ color: '#8D83A8', metalness: 1, roughness: 0.32, envMapIntensity: 0.9, fog: false });
    mat.customProgramCacheKey = () => 'checkpoint-steel';
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, S);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aLit, aRing; flat varying float vLit, vRing; centroid varying vec3 vP, vPn, vWp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLit = aLit; vRing = aRing; vP = position; vPn = normal; vWp = (modelMatrix * vec4(position, 1.)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nflat varying float vLit, vRing; centroid varying vec3 vP, vPn, vWp;\n${NOISE}\n${COMMON}`)
        .replace(
          '#include <metalnessmap_fragment>',
          /* glsl */ `#include <metalnessmap_fragment>
          float r = length(vP.xy), ang = atan(vP.y, vP.x), ring = step(vRing, 2.5), front = smoothstep(.7, .95, abs(vPn.z)) * ring;
          float worn = fbm(vWp.xy * .55 + vWp.z * .4 + vRing * 7.);
          float fine = fwidth(r);
          float lathe = (vnoise(vec2(r * 26., vRing)) - .5) * smoothstep(.8, .2, fine * 26.) * front;
          /* plates bolted end to end */
          float n = vRing < .5 ? 24. : 18., seam = abs(fract(ang / 6.28318 * n) - .5) * 6.28318 / n * r, ps = fwidth(seam);
          float gap = (1. - smoothstep(.03, .03 + ps * 1.5, seam)) * ring * smoothstep(1.2, .3, ps * 8.);
          diffuseColor.rgb = mix(vec3(.27, .185, .255), vec3(.105, .066, .096), step(2.5, vRing)) * (.66 + .7 * worn + lathe * .35) * (1. - .8 * gap);
          roughnessFactor = clamp(.30 + (worn - .5) * .36 + lathe * .2 + step(2.5, vRing) * .16, .13, .9);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
          /* each ring carries a brighter arc round its lit edge, every other one the other way */
          float way = mod(vRing, 2.) < .5 ? 1. : -1., arc = fract(ang / 6.28318 * way - uTime * (.055 + .02 * vRing) + vRing * .37);
          float run = ring * exp(-arc * 5.5);
          totalEmissiveRadiance += vLit * (mix(HOT, PALE, .28 + .5 * run) * (.85 + 1.7 * run));
          /* a scale of fine marks in the groove, and the light the edge throws on its own ring */
          if (ring > .5) {
            float k = floor(vRing + .5);
            vec2 band = k < .5 ? vec2(12.5, 1.8) : k < 1.5 ? vec2(9.9, 1.6) : vec2(7.4, 1.5);
            float u = (r - band.x) / band.y, m = k < .5 ? 180. : k < 1.5 ? 144. : 120.;
            float q = ang / 6.28318 * m, cell = abs(fract(q) - .5) * 6.28318 / m * r, pq = fwidth(cell), ten = step(mod(floor(q), 12.), .5);
            float tick = (1. - smoothstep(.035 + ten * .03, .035 + ten * .03 + pq, cell)) * step(.56, u) * step(u, mix(.64, .70, ten)) * step(.9, vPn.z);
            totalEmissiveRadiance += mix(HOT, PALE, .5) * tick * (.35 + .9 * run + .3 * ten) * smoothstep(.12, .03, pq);
            totalEmissiveRadiance += HOT * exp(-max(u, 0.) * 9.) * (.05 + .20 * run) * (1. - vLit) * step(.2, vPn.z);
          }
          /* the sheet of light shines on everything beside it */
          vec3 to = vec3(${CHECKPOINT.map((n) => n.toFixed(1)).join(', ')}) - vWp; float l2 = dot(to, to);
          totalEmissiveRadiance += diffuseColor.rgb * HOT * 26. / (l2 + 30.) * (1. - vLit);`,
        )
        .replace('#include <fog_fragment>', 'gl_FragColor.rgb = haze(gl_FragColor.rgb, vWp);');
    };
    return mat;
  }, []);
  useEffect(() => () => m.dispose(), [m]);
  return m;
}

/* ------------------------------------------------------------------ */
/* The sheet of light                                                   */
/* ------------------------------------------------------------------ */

const sheetFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform vec4 uHits[5];
centroid varying vec2 vUv; centroid varying vec3 vN, vW;
void main(){
  vec2 p = (vUv - .5) * ${(LENS * 2).toFixed(2)}; float r = length(p), px = fwidth(r);
  if (r > ${LENS.toFixed(2)}) discard;
  float rim = exp(-(${LENS.toFixed(2)} - r) * 1.1);
  float e = hexEdge(hexCell(p * 1.15).xy), net = smoothstep(.5 - px * 1.8, .5, e) * smoothstep(.30, .08, px);
  /* the bar of the scanner goes up and down, slowly */
  float bar = p.y - sin(uTime * .8) * 6.2;
  float scan = exp(-bar * bar * 14.) * .55 + exp(-abs(bar) * .9) * .16;
  vec3 c = VIOLET * .10 + HOT * (rim * .42 + net * (.10 + .9 * exp(-abs(bar) * .8))) + mix(HOT, PALE, .6) * scan;
  /* rings run out from where a badge went through: bright if it was let in, thin and pale if not */
  for (int i = 0; i < 5; i++) {
    vec4 h = uHits[i]; float d = distance(p, h.xy), a = h.z * 5.2;
    float fade = exp(-h.z * 2.6) * smoothstep(0., .12, h.z);
    c += mix(mix(HOT, PALE, .55), PALE * .35, h.w) * exp(-sq((d - a) / (.16 + px))) * fade * 1.1;
    c += HOT * exp(-d * d * .5) * fade * (1. - h.w) * .7;
  }
  float d = distance(vW, cameraPosition);
  gl_FragColor = vec4(c * exp(-pw(d * uFog, 1.4)) * smoothstep(1.5, 9., d), 1.);
}`;

/* ------------------------------------------------------------------ */
/* Badges                                                               */
/* ------------------------------------------------------------------ */

type P2 = [number, number];
const CARD = { w: 0.86, h: 1.18, r: 0.17, d: 0.055 };

/** A rounded card, already cut into the pieces it breaks into when it is refused. Whole, the cuts cannot be seen. */
function cardGeometry(full: boolean) {
  const { w, h, r, d } = CARD;
  const round = full ? 5 : 2;
  const outline: P2[] = [];
  [[w - r, h - r, 0], [r - w, h - r, 1], [r - w, r - h, 2], [w - r, r - h, 3]].forEach(([x, y, q]) => {
    for (let k = 0; k <= round; k++) {
      const a = (q + k / round) * (Math.PI / 2);
      outline.push([x + Math.cos(a) * r, y + Math.sin(a) * r]);
    }
  });
  const seeds: P2[] = [[-0.42, 0.7], [0.5, 0.82], [0.1, 0.12], [-0.6, -0.2], [0.62, -0.18], [-0.3, -0.85], [0.42, -0.78]];
  const pos: number[] = [];
  const nor: number[] = [];
  const own: number[] = [];
  seeds.forEach((s, i) => {
    // everything nearer to this seed than to any other
    let poly = outline;
    seeds.forEach((o, j) => {
      if (i === j) return;
      const n: P2 = [o[0] - s[0], o[1] - s[1]];
      const m = (o[0] ** 2 + o[1] ** 2 - s[0] ** 2 - s[1] ** 2) / 2;
      const side = (p: P2) => m - (p[0] * n[0] + p[1] * n[1]);
      const cut: P2[] = [];
      poly.forEach((a, k) => {
        const b = poly[(k + 1) % poly.length];
        const [da, db] = [side(a), side(b)];
        if (da >= 0) cut.push(a);
        if (da * db < 0) cut.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
      });
      poly = cut;
    });
    const mid: P2 = [poly.reduce((q, p) => q + p[0], 0) / poly.length, poly.reduce((q, p) => q + p[1], 0) / poly.length];
    const add = (x: number, y: number, z: number, n: number[]) => {
      pos.push(x, y, z);
      nor.push(...n);
      own.push(mid[0], mid[1], (i + 0.5) / seeds.length);
    };
    const tri = (n: number[], ...v: [number, number, number][]) => v.forEach((p) => add(...p, n));
    poly.forEach((a, k) => {
      const b = poly[(k + 1) % poly.length];
      tri([0, 0, 1], [...mid, d], [...a, d], [...b, d]);
      tri([0, 0, -1], [...mid, -d], [...b, -d], [...a, -d]);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n = [(b[1] - a[1]) / l, (a[0] - b[0]) / l, 0];
      tri(n, [...a, d], [...a, -d], [...b, -d]);
      tri(n, [...a, d], [...b, -d], [...b, d]);
    });
  });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPiece', new THREE.Float32BufferAttribute(own, 3));
  return g;
}

const cardVert = /* glsl */ `
${NOISE}
uniform float uTime; uniform vec3 uFace;
attribute vec3 aPiece;  /* middle of the piece, its number */
attribute vec4 aBadge;  /* place in the queue, x and y where it goes through, 1 if refused */
centroid varying vec2 vC; centroid varying vec3 vN, vW; centroid varying float vPast; flat varying vec3 vWho;
mat3 rx(float a){ float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 ry(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rz(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void main(){
  float s = fract(aBadge.x + uTime * ${(SPEED / LONG).toFixed(5)}), go = ${START.toFixed(1)} + s * ${LONG.toFixed(1)};
  float seed = h11(aBadge.x * 317. + 3.), no = aBadge.w, past = max(go, 0.);
  /* refused: it stops, tips over and falls out of the queue */
  float along = go < 0. ? go : mix(go, 5. * (1. - exp(-go / 5.)), no);
  float fall = max(past / ${SPEED.toFixed(1)} - .12, 0.) * no;
  float k = max(along, 0.) / 52.;
  vec2 lane = aBadge.yz * (1. + .7 * smoothstep(0., -50., go) + k * .8);
  vec3 at = vec3(lane.x + 13. * k * k, lane.y - 3.5 * k * k + sin(uTime * .9 + seed * 40.) * .16, along);
  mat3 turn = ry(sin(uTime * .55 + seed * 30.) * .42 - k * .5) * rx(sin(uTime * .7 + seed * 50.) * .20 - fall * 1.3) * rz(sin(uTime * .45 + seed * 70.) * .13 + fall * (seed - .5) * 2.4);
  /* and then it comes apart */
  float open = smoothstep(.10, .9, fall) * no;
  vec3 r = vec3(h11(aPiece.z * 91. + seed * 7.), h11(aPiece.z * 53. + seed * 11.), h11(aPiece.z * 37. + seed * 5.)) - .5;
  mat3 spin = rx(r.x * 9. * open * fall) * ry(r.y * 8. * open * fall);
  vec3 p = vec3(aPiece.xy, 0.) + spin * (position - vec3(aPiece.xy, 0.));
  p += vec3(aPiece.xy * 1.4 + r.xy * 1.6, r.z * 3.) * open * fall;
  vC = position.xy; vPast = go; vWho = vec3(no, seed, aPiece.z);
  float grow = smoothstep(0., .06, s) * (1. - smoothstep(.95, 1., s)) * (1. - no * smoothstep(24., 32., go));
  vec3 w = at + turn * p * 1.06 * grow;
  w.y -= fall * fall * 4.2;
  w.y = max(w.y, ${(0.1 - HIGH).toFixed(2)} + .16 * r.x + .1);
  /* the true moment it meets the sheet, which hangs in a ring that is never quite straight */
  if (go < 3.) vPast = dot(w, uFace);
  vN = turn * spin * normal;
  vec4 wp = modelMatrix * vec4(w, 1.); vW = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const cardFrag = /* glsl */ `
${NOISE}
${COMMON}
centroid varying vec2 vC; centroid varying vec3 vN, vW; centroid varying float vPast; flat varying vec3 vWho;
float box(vec2 p, vec2 b){ vec2 d = abs(p) - b; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  vec2 p = vC; float px = max(fwidth(p.x), fwidth(p.y)), refused = vWho.x;
  float yes = smoothstep(.0, .5, vPast) * (1. - refused), no = smoothstep(.0, .3, vPast) * refused;
  #define INK(d) (1. - smoothstep(-px * .6, px * .6, d))
  float face = step(.5, abs(n.z) + .5) * smoothstep(${(CARD.d * 0.5).toFixed(3)}, 0., 0.);
  /* a person, a box to tick, and two lines about them */
  float who = min(length(p - vec2(0., .50)) - .235, max(length((p - vec2(0., -.10)) * vec2(1., 1.12)) - .44, -.06 - p.y));
  vec2 b = p - vec2(-.44, -.58);
  float frame = abs(box(b, vec2(.17))) - .028;
  float tick = min(seg(b, vec2(-.09, -.01), vec2(-.02, -.08)), seg(b, vec2(-.02, -.08), vec2(.11, .09))) - .032;
  float dash = box(b, vec2(.085, .022));
  float rows = min(box(p - vec2(.20 + (vWho.y - .5) * .16, -.50), vec2(.32 + (vWho.y - .5) * .16, .045)), box(p - vec2(.10, -.68), vec2(.22, .045)));
  float slot = box(p - vec2(0., 1.0), vec2(.15, .012)) - .028;
  float edge = abs(box(p, vec2(${(CARD.w - 0.17).toFixed(3)}, ${(CARD.h - 0.17).toFixed(3)})) - .10) - .014;
  float marks = max(max(INK(who), INK(rows)), INK(frame));
  float inbox = INK(box(b, vec2(.17)));
  float t1 = INK(tick) * yes, t2 = INK(dash) * no;

  vec3 key = normalize(vec3(-16., 26., -462.) - vW), half_ = normalize(key + v), back = normalize(SUN + vec3(0., .25, 0.));
  float dif = max(dot(n, key), 0.), spec = pw(dot(n, half_), 26.);
  float rim = pw(1. - abs(dot(n, v)), 3.) + max(dot(n, back), 0.) * .5;
  /* before the light: dull steel. After it: violet glass, or nothing at all */
  vec3 steel = vec3(.060, .053, .082) * (.6 + 1.5 * dif) + vec3(.16, .13, .23) * spec;
  vec3 c = steel + (vec3(.15, .125, .21) * (.45 + 1.1 * dif)) * marks + vec3(.10, .085, .14) * INK(edge);
  vec3 glass = VIOLET * (.26 + .20 * (p.y * .4 + .5)) + HOT * (.05 + .12 * dif + .5 * spec) + HOT * INK(edge) * 1.1;
  glass = mix(glass, mix(PALE, vec3(1.), .25) * 1.15, max(max(INK(who), INK(rows)), INK(frame) * (1. - yes)) * .96);
  glass = mix(glass, mix(HOT, PALE, .75) * 1.5, inbox * yes);
  glass = mix(glass, VIOLET * .16, t1);
  c = mix(c, glass, yes);
  c = mix(c, steel * .45 + PALE * .10 * max(marks * .35, t2), no);
  c += (HOT * .35 + PALE * .10) * rim * (.30 + .5 * yes) * uSun;
  c = mix(c, VOID, INK(slot) * .85);
  /* the sheet itself, as it runs over the card */
  c += mix(HOT, PALE, .6) * exp(-abs(vPast) * 5.) * 1.8 + HOT * exp(-abs(vPast) * .55) * .10;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

interface Queue {
  phase: number;
  x: number;
  y: number;
  no: number;
}

/** Everyone in the queue, spread so that no two badges go through at the same spot one after the other. */
function queue(count: number): Queue[] {
  const rnd = seeded(365);
  return Array.from({ length: count }, (_, i) => {
    const a = i * 2.39996;
    const r = 4.5 * Math.sqrt(0.06 + 0.94 * rnd());
    return { phase: (i + rnd() * 0.5) / count, x: Math.cos(a) * r, y: Math.sin(a) * r * 0.92, no: i % REFUSE === 3 ? 1 : 0 };
  });
}

/* ------------------------------------------------------------------ */

function build(full: boolean) {
  const line = queue(full ? 49 : 28);
  const rings = RINGS.map((_, i) => ringGeometry(i, full));
  const cards = cardGeometry(full);
  cards.setAttribute('aBadge', new THREE.InstancedBufferAttribute(new Float32Array(line.flatMap((q) => [q.phase, q.x, q.y, q.no])), 4));
  cards.instanceCount = line.length;
  const card = new THREE.ShaderMaterial({ vertexShader: cardVert, fragmentShader: cardFrag, uniforms: { ...U, ...S }, side: THREE.DoubleSide });
  const lens = new THREE.PlaneGeometry(LENS * 2, LENS * 2);
  const light = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: sheetFrag, uniforms: { ...U, ...S }, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  return { line, rings, posts: pylons(full), cards, card, lens, light };
}

/** Scene 9: everyone who wants to sign in goes through three rings of light. One in seven does not get past them. */
export function Checkpoint({ full }: { full: boolean }) {
  const made = useMemo(() => build(full), [full]);
  const steel = useSteel();
  const sets = useRef<(THREE.Group | null)[][]>([[], []]);
  useEffect(
    () => () => {
      [...made.rings, made.posts, made.cards, made.lens, made.card, made.light].forEach((x) => x.dispose());
    },
    [made],
  );
  useAct(FROM, TO, () => {
    const { t, time } = env;
    // they swing round to face you as you arrive, never hang quite still, and line up to let you through
    const come = 1 - smooth(STOP.identity - 0.5, STOP.identity - 0.02, t);
    const sway = 1 - smooth(STOP.identity + 0.06, STOP.identity + 0.24, t);
    const a = Math.sin(time * 0.31) * 0.15 * sway - come * 1.15 - 0.1 * sway;
    const b = (Math.sin(time * 0.26 + 1.3) * 0.17 + 0.24) * sway + come * 1.7;
    const c = Math.sin(time * 0.37 + 2.2) * 0.13 * sway + come * 0.9;
    for (const [i, set] of sets.current.entries()) {
      const s = i ? -1 : 1; // the second set is the reflection
      set[0]?.rotation.set(a * s, 0, 0);
      set[1]?.rotation.set(0, b, 0);
      set[2]?.rotation.set(c * s, 0, 0);
    }
    const inner = sets.current[0][2];
    if (inner) {
      inner.updateWorldMatrix(true, false);
      S.uFace.value.setFromMatrixColumn(inner.matrixWorld, 2).normalize();
    }
    const n = S.uFace.value;
    const hits = S.uHits.value;
    let k = 0;
    for (const q of made.line) {
      const go = START + ((((q.phase + (time * SPEED) / LONG) % 1) + 1) % 1) * LONG;
      const since = (go + (n.x * q.x + n.y * q.y) / Math.max(n.z, 0.3)) / SPEED;
      if (since > 0 && since < 1.5 && k < hits.length) hits[k++].set(q.x, q.y, since, q.no);
    }
    for (; k < hits.length; k++) hits[k].z = 99;
  });
  const gyro = (i: number) => (
    <group ref={(el) => void (sets.current[i][0] = el)}>
      <mesh geometry={made.rings[0]} material={steel} />
      <group ref={(el) => void (sets.current[i][1] = el)}>
        <mesh geometry={made.rings[1]} material={steel} />
        <group ref={(el) => void (sets.current[i][2] = el)}>
          <mesh geometry={made.rings[2]} material={steel} />
          {i ? null : <mesh geometry={made.lens} material={made.light} renderOrder={3} />}
        </group>
      </group>
    </group>
  );
  return (
    <Act from={FROM} to={TO} position={CHECKPOINT}>
      {gyro(0)}
      <mesh geometry={made.posts} material={steel} />
      <mesh geometry={made.cards} material={made.card} frustumCulled={false} />
      {full ? (
        <group position={[0, -2 * HIGH, 0]} scale={[1, -1, 1]}>
          {gyro(1)}
          <mesh geometry={made.posts} material={steel} />
        </group>
      ) : null}
    </Act>
  );
}
