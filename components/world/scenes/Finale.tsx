'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { site } from '@/content/site';
import { SCORE } from '@/lib/entry';
import { COMMON, NOISE, VERT } from '@/lib/glsl';
import { layout, letters, paint } from '@/lib/glyphs';
import { MONUMENT } from '@/lib/places';
import { STOP } from '@/lib/stops';
import { clamp01, easeOut, env, lerp, seeded, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';
import { Beams } from './Hero';
import { block } from './Vaults';

const FROM = STOP.proof - 0.98;
const TO = STOP.proof + 0.75;

/* ------------------------------------------------------------------ */
/* Measures, in metres from the middle of the plinth, on the ground     */
/* ------------------------------------------------------------------ */

const NUMBER = '1000';
const CAP = 12.6;
const TRACK = 0.06;
const THICK = 3.2;
/** Top of the plinth, and the basin of water on it. */
const TOP = 2.9;
const POOL = { w: 38, d: 12 };
const STEPS = [
  { w: 47, h: 1.1, d: 21 },
  { w: 43.4, h: 1, d: 17.4 },
  { w: 39.8, h: 0.8, d: 13.8 },
];
/** The certificates: glass slabs in a shallow arc in front. */
const SLAB = { w: 4.5, h: 3.5, d: 0.24, step: 5.15, x: -0.6, z: 17.5 };

/** The two stars light up after the last numeral has landed. */
const STARS = 2.3;

/** Written once per frame, read by every shader of the monument. One entry for each numeral, and one for the stars. */
const S = {
  /** Light in it, 0..1. */
  uOn: { value: [0, 0, 0, 0, 0] },
  /** Metres it still has to fall, and seconds since it landed: less than 0 before. */
  uDrop: { value: [0, 0, 0, 0, 0] },
  uAge: { value: [9, 9, 9, 9, 9] },
};
/** The middle of each numeral, in metres from the middle of the plinth. */
const MID = (() => {
  const l = layout(NUMBER, 'tower', TRACK);
  return l.letters.map((g) => (g.x + g.w / 2 - l.width / 2) * CAP);
})();

const HEAD = /* glsl */ `
${NOISE}
${COMMON}
uniform float uOn[5], uDrop[5], uAge[5];
float all4(){ return (uOn[0] + uOn[1] + uOn[2] + uOn[3]) * .25; }
const vec3 HERE = vec3(${MONUMENT.map((n) => n.toFixed(1)).join(', ')});
`;

/** Standard material with our own surface, and the same haze as everything else. */
function metal(name: string, o: THREE.MeshStandardMaterialParameters, vert: [string, string, string?], head: string, surface: string, glow: string) {
  const m = new THREE.MeshStandardMaterial({ fog: false, ...o });
  m.customProgramCacheKey = () => `finale-${name}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, S);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP, vPn, vWp;\n${vert[0]}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvP = position; vPn = normal;\n${vert[1]}\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz;`)
      .replace('#include <project_vertex>', `#include <project_vertex>\n${vert[2] ?? ''}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vP, vPn, vWp;\n${HEAD}\n${head}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${surface}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${glow}`)
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = haze(gl_FragColor.rgb, vWp);');
  };
  return m;
}

/* ------------------------------------------------------------------ */
/* The number                                                           */
/* ------------------------------------------------------------------ */

function numerals(full: boolean) {
  const l = letters(NUMBER, { width: 'tower', depth: THICK / CAP, bevel: 0.03, tracking: TRACK, curves: full ? 14 : 7 });
  const parts = l.letters.map((x, i) => {
    const g = x.geometry.index ? x.geometry.toNonIndexed() : x.geometry.clone();
    x.geometry.dispose();
    g.deleteAttribute('uv');
    g.translate(x.x - l.width / 2, 0, THICK / CAP / 2).scale(CAP, CAP, CAP);
    g.setAttribute('aDigit', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(i), 1));
    return g;
  });
  return mergeGeometries(parts);
}

/** Polished steel. When its turn comes, light runs up the cut edges of a numeral and stays. */
const steel = (mirror: boolean) =>
  metal(
    mirror ? 'mirror' : 'steel',
    { color: '#8C7FA8', metalness: 1, roughness: 0.24, envMapIntensity: 0.8, side: mirror ? THREE.BackSide : THREE.FrontSide },
    mirror
      ? [
          'attribute float aDigit; flat varying float vDigit; centroid varying vec2 vHit; uniform float uDrop[5];',
          'vDigit = aDigit; transformed.y += uDrop[int(aDigit + .5)];',
          // slid along the line of sight until it lies just under the water: it looks the same, and the steps below cannot hide it
          `{ vec3 q = vWp; float k = (cameraPosition.y - ${(TOP - 0.1).toFixed(2)}) / max(cameraPosition.y - q.y, .001);
             vec3 h = mix(cameraPosition, q, min(k, 1.)); vHit = h.xz - vec2(${MONUMENT[0].toFixed(1)}, ${MONUMENT[2].toFixed(1)});
             gl_Position = projectionMatrix * viewMatrix * vec4(mix(h, q, .02), 1.); }`,
        ]
      : ['attribute float aDigit; flat varying float vDigit; uniform float uDrop[5];', 'vDigit = aDigit; transformed.y += uDrop[int(aDigit + .5)];'],
    `flat varying float vDigit;${mirror ? ' centroid varying vec2 vHit;' : ''}`,
    /* glsl */ `
    ${
      mirror
        ? `/* only what the water shows */
    if (abs(vHit.x) > ${(POOL.w / 2).toFixed(1)} || abs(vHit.y) > ${(POOL.d / 2).toFixed(1)}) discard;`
        : ''
    }
    float brushed = vnoise(vec2(vP.x * 1.6, vP.y * 38.)) * .5 + vnoise(vP.xy * vec2(.5, .3)) * .5;
    float plate = smoothstep(.9, .99, vPn.z);
    diffuseColor.rgb *= mix(1.3, (.45 + .55 * brushed) * mix(1., .5, smoothstep(.1, .9, vP.y / ${CAP.toFixed(1)})), plate);
    roughnessFactor = clamp(roughnessFactor + (brushed - .5) * .26 * plate, .1, .9);`,
    /* glsl */ `
    int me = int(vDigit + .5);
    float on = uOn[me], age = uAge[me], up = vP.y / ${CAP.toFixed(1)};
    float lit = smoothstep(0., .16, on * 1.18 - up), front = on * smoothstep(.10, .0, abs(on * 1.18 - up - .04)) * step(on, .97);
    /* it lands white-hot at the foot, and cools upward */
    float hot = age < 0. ? 0. : exp(-age * 2.4);
    float cut = smoothstep(.12, .3, vPn.z) * smoothstep(.985, .93, vPn.z);
    /* the edge burns, the face takes a little of it, and a slow band of light goes over all of it */
    float band = vP.x + vP.y * .45 - mod(uTime * 7., 96.) + 40.;
    float sweep = exp(-band * band * .05) + .5 * exp(-abs(band + 5.) * 1.5);
    totalEmissiveRadiance += mix(HOT, PALE, .62) * cut * (lit * 2.1 + front * 3.) + mix(HOT, PALE, .5) * plate * front * .8;
    totalEmissiveRadiance += VIOLET * plate * lit * (.05 + .10 * exp(-up * 3.));
    totalEmissiveRadiance += (HOT * .8 + PALE * .8) * hot * (exp(-up * 3.2) * (.8 * plate + .5) + .10 + cut * 1.2);
    totalEmissiveRadiance += (HOT * .16 + PALE * .20) * sweep * (plate * (.35 + .5 * brushed) + cut * 1.4) * (.25 + .75 * on);
    totalEmissiveRadiance *= ${mirror ? '.62' : '1.'};`,
  );

/* ------------------------------------------------------------------ */
/* What it stands on                                                    */
/* ------------------------------------------------------------------ */

function plinth() {
  let y = 0;
  const g: THREE.BufferGeometry[] = [];
  const lit = (b: THREE.BufferGeometry, on: number) => {
    const out = b.index ? b.toNonIndexed() : b;
    out.deleteAttribute('uv');
    out.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(out.getAttribute('position').count).fill(on), 1));
    return out;
  };
  STEPS.forEach((s, i) => {
    // every step floats on a line of light
    const last = i === STEPS.length - 1;
    g.push(lit(new THREE.BoxGeometry(s.w - 0.5, 0.16, s.d - 0.5).translate(0, y + 0.08, 0), 1));
    if (last) {
      // the top step is a frame round the water
      const [w, d] = [(s.w - POOL.w) / 2, (s.d - POOL.d) / 2];
      const h = s.h - 0.16;
      const at = y + 0.16 + h / 2;
      for (const k of [-1, 1]) {
        g.push(lit(block(s.w, h, d, 0.06).translate(0, at, (k * (s.d - d)) / 2), 0));
        g.push(lit(block(w, h, POOL.d, 0.06).translate((k * (s.w - w)) / 2, at, 0), 0));
      }
    } else g.push(lit(block(s.w, s.h - 0.16, s.d, 0.08).translate(0, y + 0.16 + (s.h - 0.16) / 2, 0), 0));
    y += s.h;
  });
  // two feet for the stars
  for (const k of [-1, 1]) g.push(lit(block(2.6, 1.5, 2.2, 0.1).translate(k * 21.4, 1.1 + 0.75, 3.4), 0));
  return mergeGeometries(g);
}

const stone = () =>
  metal(
    'stone',
    { color: '#1B1326', metalness: 0.35, roughness: 0.3, envMapIntensity: 0.8 },
    ['attribute float aLit; flat varying float vLit;', 'vLit = aLit;'],
    'flat varying float vLit;',
    /* glsl */ `
    float vein = fbm(vP.xz * .35 + vP.y * .8), slab = min(abs(fract(vP.x / 4.7 + .5) - .5) * 4.7, 9.);
    float joint = 1. - smoothstep(.02, .02 + fwidth(slab) * 1.5, slab);
    diffuseColor.rgb *= (.6 + .9 * vein) * (1. - .7 * joint);
    roughnessFactor = clamp(.20 + .4 * vein, .12, .8);`,
    /* glsl */ `
    float on = all4();
    totalEmissiveRadiance += mix(HOT, PALE, .45) * vLit * (1. - step(.5, abs(vPn.y))) * (.25 + 1.5 * on);
    /* the light from under each step runs out over the one below */
    totalEmissiveRadiance += HOT * smoothstep(.6, 1., vPn.y) * (1. - vLit) * exp(-abs(abs(vP.z) - (vWp.y < 1.2 ? 8.5 : 6.7)) * 1.3) * step(vWp.y, 2.4) * (.03 + .12 * on);`,
  );

const waterFrag = /* glsl */ `
${HEAD}
const float MID[4] = float[4](${MID.map((x) => x.toFixed(2)).join(', ')});
centroid varying vec2 vUv; centroid varying vec3 vN, vW;
void main(){
  vec3 p = vW - HERE, v = normalize(vW - cameraPosition);
  /* a film of water, barely moving */
  vec2 q = p.xz * vec2(.9, 1.6);
  vec2 wave = vec2(vnoise(q + vec2(uTime * .22, 0.)), vnoise(q * 1.3 + vec2(4., -uTime * .19))) - .5;
  vec2 tilt = wave * vec2(.05, .10);
  /* every numeral that lands sends a ring through it, and lights it up */
  vec3 blow = vec3(0.);
  for (int i = 0; i < 4; i++) {
    float a = uAge[i]; if (a < 0. || a > 2.5) continue;
    vec2 o = p.xz - vec2(MID[i], 0.); float d = length(o), w = d - a * 13.;
    tilt += o / max(d, .1) * sin(w * 2.6) * exp(-w * w * .16) * exp(-a * 2.) * .16;
    blow += (HOT + PALE * .5) * (exp(-w * w * .35) * .55 + exp(-d * .5) * 1.2) * exp(-a * 3.2);
  }
  vec3 r = reflect(v, normalize(vec3(tilt.x, 1., tilt.y)));
  vec3 c = skyBase(r) * .8;
  float ahead = max(dot(r, SUN), .001);
  float l = length(sunPlane(r));
  c += PALE * exp(-abs(l - uSunR) * 60.) * .9 * uSun * step(.01, r.y);
  float on = all4();
  c += blow;
  c += VIOLET * .05 * on + HOT * exp(-abs(abs(p.z) - ${(THICK / 2).toFixed(1)}) * 1.4) * step(abs(p.x), 16.) * .10 * on;
  c += PALE * smoothstep(.80, .95, vnoise(q * 2.3 + wave * 2. + uTime * .1)) * .05;
  float rim = min(${(POOL.w / 2).toFixed(1)} - abs(p.x), ${(POOL.d / 2).toFixed(1)} - abs(p.z));
  c += mix(HOT, PALE, .4) * exp(-rim * 9.) * .5 * on;
  gl_FragColor = vec4(haze(c, vW), .34 + .22 * pw(1. - abs(v.y), 5.));
}`;

/* ------------------------------------------------------------------ */
/* Certificates                                                         */
/* ------------------------------------------------------------------ */

/** Four words make three lines, the first with two of them. */
function lines(name: string) {
  const w = name.split(' ');
  return w.length > 3 ? [w.slice(0, w.length - 2).join(' '), ...w.slice(-2)] : w;
}

function slabs(full: boolean) {
  const names = site.proof.certificates.map((c) => c.name);
  const px = full ? 512 : 256;
  const tall = Math.round((px * SLAB.h) / SLAB.w);
  const canvas = document.createElement('canvas');
  canvas.width = px * 2;
  canvas.height = tall * Math.ceil(names.length / 2);
  const x = canvas.getContext('2d')!;
  x.fillStyle = '#000';
  x.fillRect(0, 0, canvas.width, canvas.height);
  x.fillStyle = '#fff';
  const parts = names.map((name, i) => {
    const rows = lines(name);
    const [ox, oy] = [(i % 2) * px, Math.floor(i / 2) * tall];
    const size = Math.min(px * 0.135, (px * 0.86) / Math.max(...rows.map((r) => layout(r, 'tower', 0.05).width)));
    const pitch = size * 1.5;
    const top = oy + (tall - (pitch * (rows.length - 1) + size)) / 2 + size;
    rows.forEach((r, k) => paint(x, r, ox + (px - layout(r, 'tower', 0.05).width * size) / 2, top + k * pitch, size, 'tower', 0.05));
    const g = new THREE.BoxGeometry(SLAB.w, SLAB.h, SLAB.d);
    const uv = g.getAttribute('uv');
    const n = uv.count;
    const at = new Float32Array(n * 4);
    for (let k = 0; k < n; k++) at.set([uv.getX(k), uv.getY(k), i, 0], k * 4);
    g.setAttribute('aAt', new THREE.BufferAttribute(at, 4));
    const off = i - (names.length - 1) / 2;
    g.translate(0, SLAB.h / 2 + 0.12, 0);
    g.rotateX(-0.06);
    g.rotateY(-off * 0.13 - 0.1);
    g.translate(SLAB.x + off * SLAB.step, 0, SLAB.z + off * off * 0.55);
    return g;
  });
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 8;
  return { g: mergeGeometries(parts), map };
}

const slabVert = /* glsl */ `
attribute vec4 aAt;
centroid varying vec2 vUv; flat varying float vNo; centroid varying vec3 vN, vW; flat varying vec3 vO;
void main(){
  vUv = aAt.xy; vNo = aAt.z; vO = normal; vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const slabFrag = /* glsl */ `
${HEAD}
uniform sampler2D uNames; uniform float uRead;
centroid varying vec2 vUv; flat varying float vNo; centroid varying vec3 vN, vW; flat varying vec3 vO;
void main(){
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW), r = reflect(-v, n);
  bool front = vO.z > .8;
  float on = smoothstep(vNo * .16, vNo * .16 + .4, uRead);
  float graze = pw(1. - abs(dot(n, v)), 4.);
  vec3 c = VOID * 1.4 + skyBase(r) * (.25 + graze);
  c += VIOLET * (.02 + .05 * on) * (front ? 1.4 - vUv.y : 1.);
  vec2 m = (.5 - abs(vUv - .5)) * vec2(${SLAB.w.toFixed(2)}, ${SLAB.h.toFixed(2)});
  float e = min(m.x, m.y), px = fwidth(e);
  if (front) {
    vec2 cell = vec2(mod(vNo, 2.) + vUv.x, 1. - floor(vNo * .5) + vUv.y) * .5;
    float ink = smoothstep(.30, .62, texture2D(uNames, cell).r);
    c = mix(c, mix(PALE, vec3(1.), .3) * 1.05, ink * (.22 + .78 * on));
    c += HOT * textureLod(uNames, cell, 4.).r * .07 * on;
    c += mix(HOT, PALE, .45) * (1. - smoothstep(.035, .035 + px, e)) * (.4 + 1.1 * on) + HOT * exp(-e * 5.) * .16 * on;
    /* a streak of the sky in the glass */
    c += PALE * smoothstep(.0, .5, vUv.x * .7 + vUv.y - .95) * smoothstep(.75, .5, vUv.x * .7 + vUv.y - .95) * .022;
  } else c += mix(HOT, PALE, .5) * (.25 + 1.2 * on);
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

/** Two steel stars, one for each award. */
function stars() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 0.56 : 1.35;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const parts = site.proof.awards.slice(0, 2).map((_, i) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.2, bevelSize: 0.16, bevelOffset: -0.16, bevelSegments: 1 });
    const out = g.index ? g.toNonIndexed() : g;
    out.deleteAttribute('uv');
    out.translate(0, 0, -0.12).rotateY(i ? -0.35 : 0.12).translate(i ? 21.4 : -21.4, 2.6 + 1.2, 3.4);
    out.setAttribute('aDigit', new THREE.BufferAttribute(new Float32Array(out.getAttribute('position').count).fill(4), 1));
    return out;
  });
  return mergeGeometries(parts);
}

/* ------------------------------------------------------------------ */
/* Embers                                                               */
/* ------------------------------------------------------------------ */

const emberVert = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uScale;
centroid varying float vA, vHot;
void main(){
  float life = fract(aSeed.x + uTime * (.022 + aSeed.w * .03));
  vec3 p = position;
  p.x += sin(uTime * .4 + aSeed.y * 40.) * 1.2 + life * 2.;
  p.y += life * 24.;
  p.z += cos(uTime * .3 + aSeed.z * 40.) * .8;
  vec4 mv = modelViewMatrix * vec4(p, 1.);
  vA = smoothstep(0., .1, life) * smoothstep(1., .5, life); vHot = aSeed.z;
  gl_PointSize = clamp(uScale * (.07 + .17 * aSeed.w * aSeed.w) / -mv.z, 1., 26.);
  gl_Position = projectionMatrix * mv;
}`;
const emberFrag = /* glsl */ `
uniform float uAmount; centroid varying float vA, vHot;
void main(){
  float a = smoothstep(.5, .0, length(gl_PointCoord - .5));
  gl_FragColor = vec4(mix(vec3(.42, .08, 1.), vec3(.88, .74, 1.), vHot) * 2.2, a * a * vA * uAmount);
}`;

function embers(count: number) {
  const rnd = seeded(1000);
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) p.set([(rnd() - 0.5) * 56, rnd() * 2, -9 + rnd() * 30], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(count * 4).map(() => rnd()), 4));
  return g;
}

/* ------------------------------------------------------------------ */

function Monument({ full }: { full: boolean }) {
  const m = useMemo(() => {
    const { g: glass, map } = slabs(full);
    const point = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    return {
      score: numerals(full),
      stars: stars(),
      base: plinth(),
      pool: new THREE.PlaneGeometry(POOL.w, POOL.d).rotateX(-Math.PI / 2),
      glass,
      map,
      dust: embers(full ? 240 : 100),
      steel: steel(false),
      mirror: steel(true),
      stone: stone(),
      water: new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: waterFrag, uniforms: { ...U, ...S }, transparent: true }),
      slab: new THREE.ShaderMaterial({ vertexShader: slabVert, fragmentShader: slabFrag, uniforms: { ...U, ...S, uNames: { value: map }, uRead: { value: 0 } } }),
      ember: new THREE.ShaderMaterial({ vertexShader: emberVert, fragmentShader: emberFrag, uniforms: { uTime: U.uTime, uAmount: { value: 0 }, uScale: { value: 1000 } }, ...point }),
    };
  }, [full]);
  useEffect(() => () => Object.values(m).forEach((x) => x.dispose()), [m]);
  useAct(FROM, TO, ({ size, viewport }) => {
    // they come from above the picture, and a phone sees further up
    const high = lerp(84, 46, clamp01((size.width / size.height - 0.75) / 0.75));
    // one numeral after the other, like a counter that reaches its end
    SCORE.forEach((land, i) => {
      const left = env.score < 0 ? 1 : clamp01((land - env.score) / 0.36);
      S.uDrop.value[i] = high * (1 - (1 - left) * (1 - left));
      S.uAge.value[i] = env.score < land ? -1 : env.score - land;
      S.uOn.value[i] = easeOut((env.score - land) / 0.5, 2);
    });
    S.uOn.value[4] = smooth(STARS, STARS + 0.4, env.score);
    S.uAge.value[4] = -1;
    m.slab.uniforms.uRead.value = 1.1 * smooth(0.2, 2.4, env.score);
    m.ember.uniforms.uAmount.value = smooth(SCORE[3], SCORE[3] + 0.6, env.score);
    m.ember.uniforms.uScale.value = (size.height * viewport.dpr) / 0.73;
  });
  return (
    <Act from={FROM} to={TO} position={MONUMENT}>
      <mesh geometry={m.score} material={m.steel} position={[0, TOP - 0.1, 0]} />
      <mesh geometry={m.score} material={m.mirror} position={[0, TOP - 0.1, 0]} scale={[1, -1, 1]} />
      <mesh geometry={m.stars} material={m.steel} />
      <mesh geometry={m.base} material={m.stone} />
      <mesh geometry={m.pool} material={m.water} position={[0, TOP - 0.1, 0]} />
      <mesh geometry={m.glass} material={m.slab} />
      <points geometry={m.dust} material={m.ember} frustumCulled={false} renderOrder={5} />
    </Act>
  );
}

/* ------------------------------------------------------------------ */
/* The last shot: air traffic over a city that is awake again           */
/* ------------------------------------------------------------------ */

const flyVert = /* glsl */ `
attribute vec4 aLane;  /* x, height, direction, place in the lane */
attribute vec2 aKind;  /* speed, seed */
uniform float uTime;
centroid varying vec2 vQ; centroid varying vec3 vW; flat varying float vSeed;
void main(){
  float s = fract(aLane.w + uTime * aKind.x / 600.);
  float z = aLane.z > 0. ? mix(-590., 10., s) : mix(10., -590., s);
  vec3 head = vec3(aLane.x + sin(z * .012 + aKind.y * 6.) * 2.5, aLane.y + sin(z * .02 + aKind.y * 40.) * 1.5, z);
  vec3 p = head - vec3(0., 0., aLane.z * position.y * 13.), eye = p - cameraPosition;
  float wide = max(.16, length(eye) * .0016);
  p += normalize(cross(vec3(0., 0., 1.), eye)) * position.x * wide;
  vQ = position.xy; vW = p; vSeed = aKind.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
}`;
const flyFrag = /* glsl */ `
${COMMON}
uniform float uAmount;
centroid varying vec2 vQ; centroid varying vec3 vW; flat varying float vSeed;
void main(){
  float head = exp(-vQ.y * 14.), tail = sq(1. - vQ.y) * .45;
  vec3 c = (mix(HOT, PALE, .8) * head * 3.2 + mix(VIOLET, HOT, vSeed) * tail) * smoothstep(1., .2, abs(vQ.x));
  c *= smoothstep(12., -10., vW.z) * smoothstep(-590., -550., vW.z);
  gl_FragColor = vec4(c * uAmount * exp(-pw(distance(vW, cameraPosition) * uFog, 1.4)), 1.);
}`;

function Traffic({ count }: { count: number }) {
  const { g, m } = useMemo(() => {
    const rnd = seeded(77);
    const strip = new THREE.PlaneGeometry(2, 1).translate(0, 0.5, 0);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = strip.index;
    geo.setAttribute('position', strip.getAttribute('position'));
    const lane: number[] = [];
    const kind: number[] = [];
    // two lanes down the avenue, one over each half, and a few loners high above
    for (let i = 0; i < count; i++) {
      const dir = i % 2 ? 1 : -1;
      const high = i % 9 === 0;
      lane.push(high ? (rnd() - 0.5) * 240 : dir * (6 + rnd() * 7), high ? 92 + rnd() * 40 : 24 + Math.floor(rnd() * 3) * 9 + rnd() * 2, dir, (i + rnd()) / count);
      kind.push(high ? 16 : 24 + rnd() * 10, rnd());
    }
    geo.setAttribute('aLane', new THREE.InstancedBufferAttribute(new Float32Array(lane), 4));
    geo.setAttribute('aKind', new THREE.InstancedBufferAttribute(new Float32Array(kind), 2));
    geo.instanceCount = count;
    const mat = new THREE.ShaderMaterial({
      vertexShader: flyVert,
      fragmentShader: flyFrag,
      uniforms: { ...U, uAmount: { value: 0 } },
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { g: geo, m: mat };
  }, [count]);
  useEffect(
    () => () => {
      g.dispose();
      m.dispose();
    },
    [g, m],
  );
  useAct(STOP.proof + 0.1, STOP.contact + 1, () => {
    m.uniforms.uAmount.value = smooth(STOP.proof + 0.15, STOP.proof + 0.6, env.t);
  });
  return (
    <Act from={STOP.proof + 0.1} to={STOP.contact + 1}>
      <mesh geometry={g} material={m} frustumCulled={false} renderOrder={2} />
    </Act>
  );
}

const PREMIERE = [
  { x: MONUMENT[0] - 27, y: 0, z: MONUMENT[2] - 14, tilt: 0.3, lean: -0.12, phase: 0.4 },
  { x: MONUMENT[0] + 27, y: 0, z: MONUMENT[2] - 14, tilt: -0.3, lean: -0.12, phase: 2.6 },
];
/** Behind the burning name, opening like a fan. */
const SKYLINE = [
  { x: -30, y: 58, z: 14, tilt: 0.62, lean: -0.16, phase: 0 },
  { x: 24, y: 58, z: 14, tilt: -0.3, lean: -0.16, phase: 2.2 },
  { x: -52, y: 58, z: 10, tilt: 0.28, lean: -0.2, phase: 4 },
  { x: 2, y: 58, z: 10, tilt: 0.12, lean: -0.2, phase: 5.3 },
  { x: 40, y: 58, z: 12, tilt: -0.62, lean: -0.16, phase: 1.2 },
];

/** Scenes 12 and 13: the perfect score at the end of the quay, then one long pull back over everything. */
export function Finale({ full }: { full: boolean }) {
  return (
    <>
      <Monument full={full} />
      <Beams at={PREMIERE} from={STOP.proof - 0.6} to={TO} power={0.34} />
      <Traffic count={full ? 90 : 44} />
      <Beams at={full ? SKYLINE : SKYLINE.slice(0, 3)} from={STOP.proof + 0.45} to={STOP.contact + 1} power={0.8} fire />
    </>
  );
}
