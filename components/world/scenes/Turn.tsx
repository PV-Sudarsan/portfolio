'use client';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COMMON, NOISE, VERT, SUMS } from '@/lib/glsl';
import { layout, letters, type Width } from '@/lib/glyphs';
import { DOME_R, PLAZA } from '@/lib/places';
import { STOP, STOP_COUNT } from '@/lib/stops';
import { clamp01, easeOut, env, lerp, Q, seeded, smooth, U } from '@/lib/world';
import { useAct } from '../Act';
import { Crowd } from '../Crowd';
import { TURN } from '../shots/turn';
import { chisel, makeField, type Field } from '../steel';

/* ------------------------------------------------------------------ */
/* The stage. Everything on the plaza is built in metres around the     */
/* foot of SEC: x along the word, y up, z toward the camera             */
/* ------------------------------------------------------------------ */

const FACE: Width = 'tower';
/** Front of DEV and OPS, in the world. */
const STAGE_Z = -316.5;
/** Height of DEV and OPS. SEC is a little taller, and stands a little in front. */
const CAP = 9;
const TALLER = 1.12;
const AHEAD = 1.3;
const THICK = 3.2;
const TRACK = 0.05;
/** While the word is broken, each half stands this much too far out, and leans this much (radians). */
const WIDER = 0.7;
const LEAN = 0.045;
/** Where SEC starts to fall from. */
const DROP = 90;

/** Left edge of every letter, with SEC in the middle and a gap for it that is exactly wide enough. */
const WORD = (() => {
  const l = layout('DEVSECOPS', FACE, TRACK);
  const a = l.letters[3].x;
  const b = l.letters[5].x + l.letters[5].w;
  const mid = (a + b) / 2;
  const wider = ((b - a) / 2) * (TALLER - 1);
  const at = l.letters.map((g, i) => (i < 3 ? g.x - mid - wider : i < 6 ? (g.x - mid) * TALLER : g.x - mid + wider) * CAP);
  const gap = at[6] - at[2] - l.letters[2].w * CAP;
  return { at, left: at[0], right: (l.width - mid + wider) * CAP, half: ((b - a) / 2) * TALLER * CAP, shut: (gap - TRACK * CAP) / 2 };
})();

/** Shared by every shader of this scene, and written once per frame by Turn. */
const S = {
  /** Metres SEC still has to fall. */
  uDrop: { value: DROP },
  /** Seconds since it landed, or -1. */
  uAge: { value: -1 },
  /** 1 as it lands, then cooling. */
  uHeat: { value: 0 },
  /** Light coming out of SEC. */
  uGlow: { value: 0 },
  /** How far the attack has taken the plaza: 0..1, more for a moment as the word tears. */
  uRed: { value: 0 },
  /** DEV and OPS: metres toward the middle from where they end up, and how far they lean outward, in radians. */
  uTear: { value: new THREE.Vector2() },
  /** Red light in the joint between them, before it gives way. */
  uSeam: { value: 0 },
  /** Seconds since the tear, or -1. */
  uRip: { value: -1 },
  /** Violet light gathering over the gap, 0..1. */
  uGather: { value: 0 },
  /** Size of the stage. It shrinks on narrow screens, so the word always fits. */
  uFit: { value: 1 },
};

/** Nothing on the plaza can be seen before this. */
const FROM = STOP.build + 0.6;

/** DEV and OPS are one word until the attack pulls it apart, and each half leans on its outer corner until SEC locks them. */
const HALVES = /* glsl */ `
uniform vec2 uTear;
/* from a place in the finished word to where it is now */
vec2 torn(vec2 p){
  float s = p.x < 0. ? -1. : 1.; vec2 v = p - vec2(s < 0. ? ${WORD.left.toFixed(2)} : ${WORD.right.toFixed(2)}, 0.);
  return p + vec2(s * uTear.y * v.y - s * uTear.x, -s * uTear.y * v.x);
}
/* and back */
vec2 whole(vec2 p){
  float s = p.x < 0. ? -1. : 1.; p.x += s * uTear.x; vec2 v = p - vec2(s < 0. ? ${WORD.left.toFixed(2)} : ${WORD.right.toFixed(2)}, 0.);
  return p + vec2(-s * uTear.y * v.y, s * uTear.y * v.x);
}
`;

const STAGE = /* glsl */ `
${NOISE}
${COMMON}
uniform float uDrop, uAge, uHeat, uGlow, uRed, uSeam, uRip, uGather;
/* metal cooling from white through violet to black */
vec3 ember(float h){
  return VIOLET * smoothstep(0., .35, h) * .9 + HOT * smoothstep(.12, .7, h) * 1.5 + vec3(1., .93, 1.) * smoothstep(.40, 1., h) * 2.6;
}
`;

const FIELD = /* glsl */ `
${HALVES}
uniform sampler2D uField; uniform vec4 uBox;
/* metres inside the letters where they stand now: x for DEV and OPS, y for SEC */
vec2 field(vec2 p){
  return vec2(texture2D(uField, (whole(p) - uBox.xy) * uBox.zw).r, texture2D(uField, (p - vec2(0., uDrop) - uBox.xy) * uBox.zw).g);
}
`;

/** Like VERT, plus the place on the stage in metres. */
const PLACE = /* glsl */ `
centroid varying vec2 vUv; centroid varying vec3 vL; centroid varying vec3 vW;
void main(){
  vUv = uv; vL = position;
  vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** Everything that only adds light. */
const glow = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });

/* ------------------------------------------------------------------ */
/* A distance field of the word, see ../steel.ts: it draws the light    */
/* lines in the steel, the shafts between the letters and their shadows */
/* ------------------------------------------------------------------ */

function useField(full: boolean): Field {
  const made = useMemo(
    () =>
      makeField(
        [
          { text: 'DEV', at: WORD.at[0], cap: CAP, group: 0 },
          { text: 'OPS', at: WORD.at[6], cap: CAP, group: 0 },
          { text: 'SEC', at: WORD.at[3], cap: CAP * TALLER, group: 1 },
        ],
        FACE,
        TRACK,
        [WORD.left, WORD.right, CAP * TALLER],
        full ? 14 : 8, // pixels per metre
      ),
    [full],
  );
  useEffect(() => () => made.uField.value.dispose(), [made]);
  return made;
}

/* ------------------------------------------------------------------ */
/* The letters                                                          */
/* ------------------------------------------------------------------ */

/** Chiselled steel. The distance field gives the slope of the faces. DEV and OPS go dark with the city; SEC brings its own light. */
function useSteel(field: Field, sec: boolean) {
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: '#8F87A8', metalness: 1, roughness: 0.32 });
    const own = { ...U, ...S, ...field, uSec: { value: sec ? 1 : 0 } };
    chisel(m, own, {
      ...(sec ? {} : { attributes: HALVES, move: 'transformed.xy = torn(transformed.xy);' }),
      head: `uniform float uSec; uniform sampler2D uField; uniform vec4 uBox;
        ${STAGE}
        float inside(vec2 p){ return dot(texture2D(uField, (p - uBox.xy) * uBox.zw).rg, vec2(1. - uSec, uSec)); }`,
      frame: 'mix(vec2(.34, .42), vec2(.10, .20), uSec)',
      ridge: 'mix(.50, .62, uSec)',
      surface: `
        float unit = floor(vP.y / .52), fy = fract(vP.y / .52);
        float seam = smoothstep(.09, .02, min(fy, 1. - fy)) * rimmed * (1. - uSec);
        diffuseColor.rgb *= mix(1., .32, wall * min(uRed, 1.) * (1. - uSec));
        diffuseColor.rgb *= (1. - seam * .55) * (1. - .55 * smoothstep(.30, .36, dIn) * smoothstep(.44, .38, dIn) * plate * (1. - uSec));`,
      light: `
        Grid gg = grid(vWp.xz, .5);
        float live = gg.power * (1. - gg.red);
        /* small lights in the plate */
        float cx = vP.x * 4.6 + unit * 3.7; vec2 cell = vec2(floor(cx), unit);
        float r = h21(cell);
        float led = step(.86, r) * step(.62, h21(vec2(unit, 5.))) * smoothstep(.34, .22, abs(fract(cx) - .5)) * smoothstep(.14, .07, abs(fy - .5)) * rimmed * step(.3, fract(uTime * (.2 + r) + r * 9.));
        if (uSec < .5) {
          e += HOT * bevel * .22 * live;
          e += VIOLET * exp(-abs(dIn - .37) * 14.) * plate * .30 * live;
          e += mix(VIOLET, PALE, step(.95, r)) * led * live;
          /* the attack burns behind the gap and under the letters */
          float near = exp(-max(length((vP.xy - vec2(0., 1.5)) * vec2(1., .8)) - 8., 0.) * .17);
          e += RED * uRed * (bevel * (.03 + .55 * near) + wall * near * near * .34 + exp(-vP.y * .9) * .05);
          float joint = max(abs(vP.x) - ${WORD.half.toFixed(1)}, 0.);
          e += RED * uSeam * exp(-joint * .55) * (bevel * 1.6 + wall * .8 + plate * .10);
          /* the edge that was torn is still hot */
          e += (RED * 1.2 + vec3(1., .5, .4)) * exp(-joint * 1.6) * exp(-uRip * 1.5) * step(0., uRip) * (1.2 * wall + bevel);
          e += ember(uHeat * exp(-joint * .28) * .8) * (wall + bevel);
          /* violet light from high above the gap */
          e += mix(VIOLET, PALE, .45) * max(vPn.y, 0.) * (bevel + wall) * uGather * exp(-joint * .07) * 1.1;
        } else {
          float foot = exp(-vP.y * .20);
          e += (HOT * 1.2 + PALE * 1.2) * bevel * 1.5;
          e += (HOT * .8 + PALE * .5) * exp(-dIn * 9.) * plate * .9;
          e += VIOLET * exp(-dIn * 1.6) * plate * .16;
          e += VIOLET * plate * foot * .10;
          e += VIOLET * wall * (.16 + .5 * foot);
          /* the shield's pattern is already etched into the steel; light climbs through it */
          vec2 hp = vP.xy * 1.55; float he = hexEdge(hexCell(hp).xy);
          float hl = smoothstep(.455, .49, he) * smoothstep(.45, .60, dIn) * plate;
          e += HOT * hl * (.05 + .50 * pw(.5 + .5 * sin(vP.y * .8 - uTime * 1.6 + vP.x * .12), 6.));
          e *= uGlow;
          /* white hot from the landing, the foot last to cool */
          e += ember(uHeat * (.86 - .34 * vnoise(vP.xy * 1.1) - vP.y * .040)) * mix(.55, 1., bevel + wall);
        }
        if (vWp.y < 0.) { e *= vec3(.24, .16, .34) * exp(vWp.y * .16); diffuseColor.rgb *= vec3(.42, .36, .5); }`,
    });
    return m;
  }, [field, sec]);
  useEffect(() => () => mat.dispose(), [mat]);
  return mat;
}

function Word({ field, full }: { field: Field; full: boolean }) {
  const steel = useSteel(field, false);
  const hot = useSteel(field, true);
  const parts = useMemo(() => {
    const l = letters('DEVSECOPS', { width: FACE, depth: THICK / CAP, bevel: 0.022, tracking: TRACK, curves: full ? 9 : 5 });
    const place = (i: number, size: number) => l.letters[i].geometry.scale(size, size, size).translate(WORD.at[i], 0, 0);
    return {
      steel: mergeGeometries([0, 1, 2, 6, 7, 8].map((i) => place(i, CAP))),
      sec: mergeGeometries([3, 4, 5].map((i) => place(i, CAP * TALLER))),
    };
  }, [full]);
  useEffect(
    () => () => {
      parts.steel.dispose();
      parts.sec.dispose();
    },
    [parts],
  );
  const sec = useRef<THREE.Mesh>(null);
  const twin = useRef<THREE.Mesh>(null);
  useAct(FROM, STOP_COUNT, () => {
    const y = S.uDrop.value;
    const up = env.warm || y < DROP - 0.01;
    if (sec.current) {
      sec.current.position.y = y;
      sec.current.visible = up;
    }
    if (twin.current) {
      twin.current.position.y = -y;
      twin.current.visible = up;
    }
  });
  return (
    <>
      <mesh geometry={parts.steel} material={steel} />
      <mesh ref={sec} geometry={parts.sec} material={hot} position={[0, DROP, AHEAD]} />
      {/* their reflection, under the wet plaza */}
      {full && <mesh geometry={parts.steel} material={steel} scale={[1, -1, 1]} renderOrder={-2} />}
      {full && <mesh ref={twin} geometry={parts.sec} material={hot} position={[0, -DROP, AHEAD]} scale={[1, -1, 1]} renderOrder={-2} />}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Air: smoke behind and in front of the word, and shafts of light      */
/* ------------------------------------------------------------------ */

const smokeFrag = /* glsl */ `
${STAGE}
centroid varying vec2 vUv; centroid varying vec3 vL; centroid varying vec3 vW;
void main(){
  float deep = -vL.z;
  vec2 p = vL.xy * .052 + deep * .7;
  float t = uTime * .045;
  float w = fbm(p * 1.2 + vec2(t, -t * 1.5));
  float n = fbm(p * vec2(1., 1.3) + w * 1.6 + vec2(-t * .5, -t * 1.2));
  float body = smoothstep(.30, .86, n); body *= body;
  float frame = smoothstep(0., .25, vUv.x) * smoothstep(1., .75, vUv.x) * smoothstep(1., .30, vUv.y);
  float heart = exp(-length((vL.xy - vec2(0., 1.5)) * vec2(.62, 1.)) * .085);
  float low = exp(-vL.y * .16);
  float front = step(deep, 0.);
  vec3 c = RED * uRed * body * (heart * heart * .85 + low * .07) * mix(1., .30, front);
  float calm = uGlow * step(0., uAge);
  c += mix(VIOLET, HOT, heart) * body * calm * (heart * heart * .26 + low * .015) * mix(1., .6, front);
  c += mix(VIOLET, PALE, heart) * body * heart * heart * uHeat * .7;
  gl_FragColor = vec4(c * frame, 1.);
}`;

function Smoke() {
  const { geo, mat } = useMemo(() => {
    const card = (w: number, h: number, z: number) => new THREE.PlaneGeometry(w, h).translate(0, h / 2 - 0.6, z);
    return {
      geo: mergeGeometries([card(170, 58, -30), card(120, 34, -8), card(104, 9, 5)]),
      mat: glow({ vertexShader: PLACE, fragmentShader: smokeFrag, uniforms: { ...U, ...S } }),
    };
  }, []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh geometry={geo} material={mat} renderOrder={2} />;
}

const rayFrag = /* glsl */ `
${STAGE}
${FIELD}
uniform int uRays;
centroid varying vec2 vUv; centroid varying vec3 vL; centroid varying vec3 vW;
float solid(vec2 p){ vec2 d = field(p); return smoothstep(-.12, .12, max(d.x, d.y)); }
void main(){
  /* where this line of sight meets the front of the letters */
  vec3 v = normalize(vW - cameraPosition);
  vec2 at = vL.xy - v.xy * v.z / max(v.z * v.z, 1e-6) * vL.z;
  /* the light is a tear in the ground, so the shafts do not meet in one point */
  vec2 from = vec2(clamp(at.x * .22, -5.5, 5.5), .8);
  vec2 to = from - at;
  float j = h21(gl_FragCoord.xy + fract(uTime) * 60.);
  float sum = 0., all = 0., w = 1.;
  for (int i = 0; i < 26; i++) {
    if (i >= uRays) break;
    vec2 q = at + to * (float(i) + j) / float(uRays);
    sum += exp(-length((q - from) * vec2(.8, 1.)) * .16) * (1. - solid(q)) * w;
    all += w; w *= pw(.40, 1. / float(uRays));
  }
  float ray = sum / all;
  float far = length(to), a = atan(to.x, to.y);
  float beam = vnoise(vec2(a * 5., uTime * .10)) * .65 + vnoise(vec2(a * 13. + 5., -uTime * .08)) * .5;
  ray *= mix(1., smoothstep(.18, .95, beam) * 1.7, smoothstep(4., 15., far));
  ray *= smoothstep(0., .18, vUv.x) * smoothstep(1., .82, vUv.x) * smoothstep(1., .55, vUv.y);
  vec2 d = field(at);
  float mask = smoothstep(-.06, .06, max(d.x, d.y));
  ray *= mix(1., .14, mask) * exp(-max(at.y - 3., 0.) * .030);
  float smoke = fbm(at * .11 + vec2(uTime * .05, -uTime * .09));
  ray *= .72 + .60 * smoothstep(.25, .75, smoke);
  vec3 c = RED * uRed * (pw(ray, 1.9) * .72 + exp(-length(to * vec2(.55, 1.5)) * .30) * (1. - mask) * .55);
  c += mix(VIOLET, HOT, ray) * pw(ray, 1.5) * uGlow * step(0., uAge) * .26;
  c += mix(VIOLET, vec3(1., .92, 1.), pw(ray, 1.5)) * pw(ray, 2.6) * uHeat * 1.7 * mix(1., .35, mask);
  c += RED * uSeam * (1. - mask) * (exp(-abs(at.x) * 7.) * 2.2 + exp(-abs(at.x) * 1.3) * .35) * smoothstep(11.5, 6., at.y) * step(.05, at.y);
  c += (RED + vec3(.5, .2, .2)) * step(0., uRip) * exp(-uRip * 5.) * exp(-abs(at.x) * .16) * (1. - mask * .8) * .55;
  /* light behind SEC spills around its outline */
  float gap = max(-d.y, 0.);
  c += (VIOLET * exp(-gap * .55) * .16 + HOT * exp(-gap * 2.4) * .40) * uGlow * (1. - mask) * step(.1, vL.y);
  gl_FragColor = vec4(c, 1.);
}`;

function Rays({ field }: { field: Field }) {
  const { geo, mat } = useMemo(
    () => ({
      geo: new THREE.PlaneGeometry(124, 46).translate(0, 22.4, 2.4),
      mat: glow({ vertexShader: PLACE, fragmentShader: rayFrag, uniforms: { ...U, ...S, ...field, uRays: Q.uRays } }),
    }),
    [field],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh geometry={geo} material={mat} renderOrder={4} />;
}

/* ------------------------------------------------------------------ */
/* The floor: long shadows, reflections, and the cracks of the landing  */
/* ------------------------------------------------------------------ */

const floorFrag = /* glsl */ `
${STAGE}
${FIELD}
centroid varying vec2 vUv; centroid varying vec3 vL; centroid varying vec3 vW;

/* cracks run out from the landing like broken glass: cells grow with the distance */
float crack(vec2 p, float r, float a){
  vec2 q = vec2(a * 5.4, log(max(r, .001)) * 2.3) + (vec2(vnoise(p * .8), vnoise(p * .8 + 40.)) - .5) * .30;
  vec2 i = floor(q), f = fract(q); float d1 = 8., d2 = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y); float d = length(g + h22(i + g) * .9 - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return (d2 - d1) * r * .17;   /* roughly metres */
}

void main(){
  vec2 p = vL.xz;
  float edge = smoothstep(0., .16, vUv.x) * smoothstep(1., .84, vUv.x) * smoothstep(0., .22, vUv.y) * smoothstep(1., .85, vUv.y);
  float puddle = smoothstep(.42, .60, fbm(vW.xz * .16));
  float grain = .55 + .45 * vnoise(vW.xz * 2.3);
  vec3 c = vec3(0.);

  /* light from behind the word reaches the floor only where no letter stands in the way */
  if (p.y > 0.) {
    vec3 lamp = vec3(0., 7., -11.);
    float k = p.y / (p.y - lamp.z);
    vec2 h = mix(vec2(p.x, 0.), lamp.xy, k);
    vec2 d = field(h);
    float open = 1. - smoothstep(-.10 - p.y * .012, .10 + p.y * .012, max(d.x, d.y));
    float far = exp(-length(p - lamp.xz) * .030);
    c += (RED * uRed * .30 + mix(VIOLET, HOT, .4) * uGlow * step(0., uAge) * .07 + PALE * uHeat * .9) * open * far * far * grain * mix(.6, 1.2, puddle);

    /* the word mirrored in the wet, broken up by ripples */
    vec3 v = normalize(vW - cameraPosition);
    float run = p.y / max(-v.z, .05);
    vec2 rip = vec2(vnoise(vW.xz * vec2(2.6, 1.1) + uTime * .35), vnoise(vW.xz * vec2(1.3, .9) - uTime * .28)) - .5;
    vec2 m = vec2(p.x + v.x * run + rip.x * .9, (-v.y * run) * (1. + rip.y * .5));
    vec2 o = field(m);
    float sheen = pw(1. - abs(v.y), 4.) * mix(.30, 1., puddle);
    Grid g = grid(vW.xz, .5);
    c += (HOT * 1.1 + PALE * .3) * (exp(-abs(o.y - .3) * 1.7) + smoothstep(-.1, .5, o.y) * .22) * uGlow * sheen * .30 * exp(-max(m.y, 0.) * .13);
    c += VIOLET * exp(-abs(o.x - .3) * 2.) * g.power * (1. - g.red) * sheen * .28;
    c += ember(uHeat) * smoothstep(-.4, .3, o.y) * sheen * .6;
    c += RED * uRed * (1. - smoothstep(-.3, .3, max(o.x, o.y))) * exp(-length((m - vec2(0., .8)) * vec2(.50, 1.6)) * .17) * sheen * 1.1;
  }

  /* the ground tears open from the gap toward us, and closes again under SEC */
  if (uRip >= 0. && p.y > -4.) {
    float open = (1. - exp(-uRip * 3.2)) * (uAge < 0. ? 1. - smoothstep(6., 40., uShield) : exp(-uAge * 3.));
    float mid = (vnoise(vec2(p.y * .20, 3.)) - .5) * (1.5 + max(p.y, 0.) * .16) + (vnoise(vec2(p.y * 1.1, 9.)) - .5) * 1.1;
    float reach = 40. * open;
    float wide = (2.1 * exp(-max(p.y, 0.) * .075) + .12) * (.55 + .8 * vnoise(vec2(p.y * 1.9, 21.))) * smoothstep(reach, reach * .35, p.y) * open;
    float d = abs(p.x - mid), px = fwidth(p.x) + fwidth(p.y) * .3;
    float hole = smoothstep(wide + px, wide - px * .5, d) * step(.01, wide);
    float deep = smoothstep(wide, 0., d);
    vec3 glowing = mix(RED * 1.5, RED * .55, deep) * (.7 + .6 * vnoise(vec2(p.x * 1.4, p.y * .9 - uTime * .7)));
    glowing += vec3(1., .55, .45) * exp(-abs(d - wide) * 9.) * 1.1;
    vec3 spill = RED * exp(-max(d - wide, 0.) * .85) * .42 * grain * smoothstep(reach * 1.1, reach * .3, p.y);
    c += mix(glowing * hole + spill, mix(VIOLET, PALE, .5) * (hole * 1.4 + exp(-max(d - wide, 0.) * .9) * .4), uAge < 0. ? 0. : 1.) * open;
  }

  /* SEC lights the ground as it comes down */
  vec2 q = vec2(max(abs(p.x) - ${WORD.half.toFixed(2)}, 0.), max(abs(p.y - ${(AHEAD - THICK / 2).toFixed(2)}) - ${(THICK / 2).toFixed(2)}, 0.));
  float foot = length(q);
  float close = 1. - smoothstep(0., 60., uDrop);
  c += HOT * uGlow * close * exp(-foot * mix(.09, .30, close)) * grain * .24;

  /* the paving has given way */
  if (uAge >= 0.) {
    vec2 o = vec2(p.x * .62, p.y + 4.5);
    float r = length(o), a = atan(o.x, o.y);
    float reach = (9. + 26. * vnoise(vec2(a * 3.4, 3.)) * vnoise(vec2(a * 8. + 9., 7.)) * 1.6) * (1. - exp(-uAge * 7.));
    float d = crack(p, r, a);
    float wide = .20 * smoothstep(reach, reach * .25, r) + .015;
    float px = fwidth(p.y) * .5 + fwidth(p.x) * .5;
    float line = smoothstep(wide + px, wide - px * .5, d) * smoothstep(reach, reach * .82, r) * min(1., wide * 3. / px);
    float bed = exp(-foot * .34);
    float hot = uHeat + .24 + .06 * sin(uTime * 1.3 - r * .5);
    c += (ember(hot * (1.15 - r * .012)) + HOT * .55) * line * (.45 + bed);
    c += (ember(hot) + HOT * .5) * exp(-foot * .62) * .8;
  }
  gl_FragColor = vec4(c * edge, 1.);
}`;

function Floor({ field }: { field: Field }) {
  const { geo, mat } = useMemo(
    () => ({
      geo: new THREE.PlaneGeometry(150, 84).rotateX(-Math.PI / 2).translate(0, 0.05, 26),
      mat: glow({
        vertexShader: PLACE,
        fragmentShader: floorFrag,
        uniforms: { ...U, ...S, ...field },
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    }),
    [field],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh geometry={geo} material={mat} renderOrder={1} />;
}

/* ------------------------------------------------------------------ */
/* The landing: broken paving, rubble, sparks, dust and a column of     */
/* light                                                                */
/* ------------------------------------------------------------------ */

type P2 = [number, number];
/** Middle of SEC's footprint. */
const FOOT_Z = AHEAD - THICK / 2;

/** The part of a polygon on the near side of a line. */
function clip(poly: P2[], nx: number, nz: number, c: number): P2[] {
  const out: P2[] = [];
  poly.forEach((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const da = a[0] * nx + a[1] * nz - c;
    const db = b[0] * nx + b[1] * nz - c;
    if (da <= 0) out.push(a);
    if (da * db < 0) out.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
  });
  return out;
}

/** Paving around SEC, cut into plates like broken glass. Each plate knows how it gets thrown up. */
function pavingGeometry(count: number) {
  const rnd = seeded(5150);
  const outside = (x: number, z: number) => Math.hypot(Math.max(Math.abs(x) - WORD.half, 0), Math.max(Math.abs(z - FOOT_Z) - THICK / 2, 0));
  const pts: P2[] = [];
  for (let i = 0; i < 6000 && pts.length < count; i++) {
    const x = (rnd() - 0.5) * 2 * (WORD.half + 8);
    const z = FOOT_Z - 7 + rnd() * 19;
    const d = outside(x, z);
    if (d < 9.5 && pts.every(([a, b]) => Math.hypot(a - x, b - z) > 0.8 + d * 0.2)) pts.push([x, z]);
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const at: number[] = [];
  const move: number[] = [];
  pts.forEach(([x, z], i) => {
    const d = outside(x, z);
    if (d <= 0) return;
    const reach = 1.2 + d * 0.32;
    let poly: P2[] = [
      [-reach, -reach],
      [reach, -reach],
      [reach, reach],
      [-reach, reach],
    ];
    pts.forEach(([a, b], j) => {
      const dx = a - x;
      const dz = b - z;
      if (j !== i && Math.hypot(dx, dz) < reach * 3) poly = clip(poly, dx, dz, (dx * dx + dz * dz) / 2);
    });
    if (poly.length < 3) return;
    const gap = 1 - 0.09 / Math.sqrt(reach);
    const edge = poly.map(([a, b]): P2 => [a * gap, b * gap]);
    const deep = -(0.45 + rnd() * 0.5);
    const force = Math.pow(1 - d / 9.5, 1.5);
    const away = Math.atan2(z - FOOT_Z, x - THREE.MathUtils.clamp(x, -WORD.half, WORD.half));
    const tilt = force * (0.12 + rnd() * 0.42) * (rnd() < 0.72 ? 1 : -0.7);
    const loose = () => (rnd() - 0.5) * 0.16 * force;
    const how = [force * (0.18 + rnd() * 0.62) - 0.1, Math.sin(away) * tilt + loose(), Math.cos(away) * tilt + loose(), d / 70];
    const put = (p: [number, number, number], n: [number, number, number], rim: number) => {
      pos.push(...p);
      nor.push(...n);
      uv.push(rim, i * 0.137);
      at.push(x, z);
      move.push(...how);
    };
    edge.forEach((a, k) => {
      const b = edge[(k + 1) % edge.length];
      put([0, 0, 0], [0, 1, 0], 0);
      put([b[0], 0, b[1]], [0, 1, 0], 1);
      put([a[0], 0, a[1]], [0, 1, 0], 1);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const n: [number, number, number] = [(b[1] - a[1]) / len, 0, -(b[0] - a[0]) / len];
      const quad: [P2, number][] = [
        [a, 0],
        [b, 0],
        [b, deep],
        [a, 0],
        [b, deep],
        [a, deep],
      ];
      quad.forEach(([q, y]) => put([q[0], y, q[1]], n, 2));
    });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
  g.setAttribute('aMove', new THREE.Float32BufferAttribute(move, 4));
  return g;
}

const pavingVert = /* glsl */ `
attribute vec2 aAt; attribute vec4 aMove;
uniform float uAge;
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vL; centroid varying vec3 vW;
vec3 turn(vec3 p, float x, float z){
  p.yz = mat2(cos(x), sin(x), -sin(x), cos(x)) * p.yz;
  p.xy = mat2(cos(z), sin(z), -sin(z), cos(z)) * p.xy;
  return p;
}
void main(){
  /* thrown up, then settling with a shudder */
  float t = max(uAge - aMove.w, 0.);
  float k = 1. - exp(-t * 9.) * cos(t * 21.);
  vUv = uv; vN = turn(normal, -aMove.y * k, aMove.z * k);
  vL = turn(position, -aMove.y * k, aMove.z * k) + vec3(aAt.x, aMove.x * k, aAt.y);
  vec4 w = modelMatrix * vec4(vL, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const pavingFrag = /* glsl */ `
${STAGE}
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vL; centroid varying vec3 vW;
void main(){
  if (uAge < 0. || vL.y < .02) discard;
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  float side = step(1.5, vUv.x);
  float rough = fbm(vL.xz * 1.4 + vL.y * 2.);
  vec3 c = VOID * (.5 + rough);
  /* lit by the letters */
  vec3 to = vec3(clamp(vL.x, -${WORD.half.toFixed(1)}, ${WORD.half.toFixed(1)}), 3.5, ${AHEAD.toFixed(1)}) - vL;
  float d = length(to); to /= d;
  float lamp = uGlow * 9. / (d * d + 9.);
  c += HOT * max(dot(n, to), 0.) * lamp * rough * rough * .16;
  c += (HOT + PALE) * pw(dot(n, normalize(to + v)), 50.) * lamp * .8;
  /* and from the tear below them */
  float under = exp(-vL.y * 2.6);
  c += (ember(uHeat * 1.05 + .30) + HOT * .5) * side * under * (.35 + rough) * exp(-max(d - 4., 0.) * .10);
  c += HOT * smoothstep(.90, .99, vUv.x) * (1. - side) * lamp * .30;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

const rubbleVert = /* glsl */ `
attribute vec3 aFrom; attribute vec3 aVel; attribute vec4 aSpin; attribute float aSize;
uniform float uAge;
centroid varying vec3 vL; centroid varying vec3 vW; centroid varying float vSeed; centroid varying float vFly;
const float G = 19.;
void main(){
  /* a thrown stone: up, down, and still once it is on the ground */
  float land = (aVel.y + sqrt(aVel.y * aVel.y + 2. * G * aFrom.y)) / G;
  float t = clamp(uAge, 0., land);
  float a = aSpin.w * t;
  vec3 p = position * aSize * (vec3(1.) + .45 * sin(position.yzx * 5. + aSpin.wxy * vec3(5., 9., 7.)));
  p = p * cos(a) + cross(aSpin.xyz, p) * sin(a) + aSpin.xyz * dot(aSpin.xyz, p) * (1. - cos(a));
  vL = p + aFrom + aVel * t - vec3(0., .5 * G * t * t, 0.);
  vL.y += aSize * .35;
  vSeed = fract(aSpin.w * 7.31); vFly = step(uAge, land);
  vec4 w = modelMatrix * vec4(vL, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const rubbleFrag = /* glsl */ `
${STAGE}
centroid varying vec3 vL; centroid varying vec3 vW; centroid varying float vSeed; centroid varying float vFly;
void main(){
  if (uAge < 0.) discard;
  vec3 n = normalize(cross(dFdx(vW), dFdy(vW))), v = normalize(cameraPosition - vW);
  vec3 to = vec3(clamp(vL.x, -${WORD.half.toFixed(1)}, ${WORD.half.toFixed(1)}), 4., ${(AHEAD - 1).toFixed(1)}) - vL;
  float d = length(to); to /= d;
  float lamp = uGlow * 14. / (d * d + 14.);
  vec3 c = VOID * .6 + HOT * max(dot(n, to), 0.) * lamp * .55 + PALE * sq(1. - abs(dot(n, v))) * max(dot(-v, to), 0.) * (lamp + uHeat) * .9 + VIOLET * max(n.y, 0.) * .06 * uGlow;
  c += ember(uHeat * (.35 + .75 * vSeed)) * .55;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

/** Something thrown out from under SEC: where from and how fast. */
function thrown(rnd: () => number, up: number, out: number) {
  const x = (rnd() - 0.5) * 2 * (WORD.half + 0.6);
  const front = rnd() < 0.72 ? 1 : -1;
  const lean = x / WORD.half;
  const speed = 0.35 + 0.65 * rnd() * rnd() + 0.25 * rnd();
  return {
    from: [x, 0.1 + rnd() * 0.5, FOOT_Z + front * (THICK / 2 + 0.2)] as const,
    vel: [(lean * 0.8 + (rnd() - 0.5) * 1.3) * out * speed, up * (0.35 + 0.65 * rnd()) * speed * 1.3, front * (0.35 + rnd() * 0.9) * out * speed] as const,
  };
}

function rubbleGeometry(count: number) {
  const rnd = seeded(77001);
  const rock = new THREE.BoxGeometry(1.5, 0.8, 1.1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = rock.index;
  g.setAttribute('position', rock.getAttribute('position'));
  const from = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const spin = new Float32Array(count * 4);
  const size = new Float32Array(count);
  const axis = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const t = thrown(rnd, 17, 9);
    from.set(t.from, i * 3);
    vel.set(t.vel, i * 3);
    axis.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
    spin.set([axis.x, axis.y, axis.z, 3 + rnd() * 9], i * 4);
    size[i] = 0.14 + 0.72 * Math.pow(rnd(), 2.4);
  }
  g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 3));
  g.setAttribute('aVel', new THREE.InstancedBufferAttribute(vel, 3));
  g.setAttribute('aSpin', new THREE.InstancedBufferAttribute(spin, 4));
  g.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 1));
  g.instanceCount = count;
  return g;
}

/** Sparks are short streaks along their own path: thrown out by the landing, by the tear, or dripping from the dead letters. */
type Spark = 'land' | 'rip' | 'drip';
const sparkVert = (kind: Spark) => {
  const loop = kind === 'drip';
  return /* glsl */ `
${HALVES}
attribute vec3 aFrom; attribute vec3 aVel; attribute vec3 aSeed;
uniform float uTime, uAge, uRip;
centroid varying float vA; centroid varying float vAge; centroid varying vec2 vQ;
vec3 path(float t){
  float e = (1. - exp(-1.1 * t)) / 1.1;
  vec3 p = ${loop ? 'vec3(torn(aFrom.xy), aFrom.z)' : 'aFrom'} + aVel * vec3(e, e, e); p.y -= 5.2 * t * t;
  p.y = p.y < .06 ? .06 + abs(p.y - .06) * .28 : p.y;
  return p;
}
void main(){
  float life = ${{ drip: '.45 + .95 * aSeed.y', land: '.55 + 1.7 * aSeed.y', rip: '.30 + 1.2 * aSeed.y * aSeed.y' }[kind]};
  float t = ${{ drip: 'mod(uTime + aSeed.z, 2.6 + fract(aSeed.z * .73) * 2.) - aSeed.x * aSeed.x * .55', land: 'uAge - aSeed.x * .06', rip: 'uRip - aSeed.z - aSeed.x * .05' }[kind]};
  float on = step(0., t) * step(t, life);
  vec4 a = viewMatrix * modelMatrix * vec4(path(max(t, 0.)), 1.);
  vec4 b = viewMatrix * modelMatrix * vec4(path(max(t - ${loop ? '.12' : '.045'}, 0.)), 1.);
  vec2 d = a.xy - b.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0., 1.);
  float w = max(${loop ? '.050' : '.045'} * (.5 + aSeed.y), -a.z * .00085);
  vec4 m = mix(b, a, position.x + .5);
  m.xy += (vec2(-d.y, d.x) * position.y * 2. + d * sign(position.x) * .5) * w;
  vQ = vec2(position.x + .5, position.y * 2.); vAge = t / life;
  vA = on * smoothstep(1., .55, vAge);
  gl_Position = on > .5 ? projectionMatrix * m : vec4(2., 2., 2., 1.);
}`;
};

const sparkFrag = (kind: Spark) => /* glsl */ `
${SUMS}
uniform float uRed, uAge;
centroid varying float vA; centroid varying float vAge; centroid varying vec2 vQ;
void main(){
  vec3 hot = vec3(1., .90, 1.), cool = ${kind === 'land' ? 'vec3(.42, .08, 1.)' : 'vec3(1., .05, .09)'};
  vec3 c = mix(hot, cool, smoothstep(.0, .6, vAge)) * ${kind === 'drip' ? '3. * min(uRed, 1.)' : '2.6'};
  gl_FragColor = vec4(c * vA * max(1. - sq(abs(vQ.y) / (.25 + .75 * vQ.x)), 0.) * vQ.x * vQ.x, 1.);
}`;

function sparkGeometry(count: number, make: (rnd: () => number, i: number) => { from: readonly number[]; vel: readonly number[]; phase: number }) {
  const rnd = seeded(31337);
  const quad = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = quad.index;
  g.setAttribute('position', quad.getAttribute('position'));
  const from = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const s = make(rnd, i);
    from.set(s.from, i * 3);
    vel.set(s.vel, i * 3);
    seed.set([rnd(), rnd(), s.phase], i * 3);
  }
  g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 3));
  g.setAttribute('aVel', new THREE.InstancedBufferAttribute(vel, 3));
  g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
  g.instanceCount = count;
  return g;
}

/** Broken cables on the dead letters: x, y, and when they spit. */
const SHORTS: [number, number, number][] = [
  [-21.6, 8.9, 0.4],
  [-15.1, 5.6, 2.9],
  [-10.6, 8.8, 1.5],
  [12.4, 8.9, 3.6],
  [17.8, 4.4, 0.9],
  [23.7, 8.6, 2.2],
];

const dustVert = /* glsl */ `
attribute float aShell;
uniform float uShield, uAge, uFit;
centroid varying vec2 vUv; centroid varying vec3 vW; centroid varying float vShell;
void main(){
  /* it runs with the ring the shield draws on the ground */
  float r = max(uShield - 2. - aShell * 5.5, .1) / uFit;
  float h = (2.4 + 7. * (1. - exp(-uAge * 2.4))) * (1. - aShell * .16);
  vUv = uv; vShell = aShell;
  vec4 w = modelMatrix * vec4(position.x * r, position.y * h, position.z * r, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const dustFrag = /* glsl */ `
${STAGE}
centroid varying vec2 vUv; centroid varying vec3 vW; centroid varying float vShell;
void main(){
  float n = fbm(vec2(vUv.x * 96. + vShell * 9.7, vUv.y * 2.1 - uAge * 1.5 + vShell * 3.));
  float m = fbm(vec2(vUv.x * 230. - vShell * 5., vUv.y * 4. - uAge * 2.2));
  float puff = smoothstep(.34, .80, n * .95 + m * .45 + .14 - vUv.y * .78);
  float fade = smoothstep(150., 50., uShield) * smoothstep(1., 9., uShield) * smoothstep(8., 34., distance(vW, cameraPosition));
  /* thin where it passes between us and the word */
  fade *= mix(1., .34, smoothstep(${(STAGE_Z + 6).toFixed(1)}, ${(STAGE_Z + 24).toFixed(1)}, vW.z) * smoothstep(50., 20., abs(vW.x)));
  vec3 c = mix(PALE * 1.3, VIOLET * .8, smoothstep(0., .42, vUv.y)) * puff * puff * smoothstep(0., .22, vUv.y);
  gl_FragColor = vec4(c * fade * (.62 - vShell * .16) * step(0., uAge), 1.);
}`;

const columnVert = /* glsl */ `
uniform float uAge, uWide, uFit;
centroid varying vec2 vP; centroid varying vec3 vW;
void main(){
  vec4 base = modelMatrix * vec4(0., 0., ${FOOT_Z.toFixed(2)}, 1.);
  vec3 to = cameraPosition - base.xyz; to.y = 0.;
  vec3 side = normalize(cross(vec3(0., 1., 0.), to));
  float y = position.y * ${DOME_R.toFixed(1)};
  vP = vec2(position.x * 2., y);
  /* flares where it meets the shield */
  float wide = uWide * uFit * (1. + 2.6 * smoothstep(${(DOME_R * 0.72).toFixed(1)}, ${DOME_R.toFixed(1)}, y));
  vW = base.xyz + side * position.x * 2. * wide + vec3(0., y, 0.);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`;
const columnFrag = /* glsl */ `
${STAGE}
uniform float uTop, uBurst, uCalm;
centroid varying vec2 vP; centroid varying vec3 vW;
void main(){
  float x = abs(vP.x);
  float tip = 1. - smoothstep(uTop - 14., uTop, vP.y);
  float flow = fbm(vec2(vP.x * 3.2 + 7., vP.y * .040 - uTime * 3.2)) * fbm(vec2(vP.x * 9. - 3., vP.y * .085 - uTime * 6.5)) * 3.6;
  float core = exp(-x * x * 26.), body = exp(-x * 4.6) * (1. - x);
  vec3 c = (mix(HOT, vec3(1., .93, 1.), smoothstep(.15, .7, uBurst)) * core * 2.4 + mix(VIOLET, HOT, core) * body * 1.5 * flow) * uBurst;
  /* later it is a thread that keeps the shield fed */
  float thread = exp(-x * x * 700.) * .34 + exp(-x * x * 40.) * (.05 + .13 * flow);
  c += mix(HOT, PALE, .35) * thread * uCalm * (1. - .55 * smoothstep(20., 190., vP.y));
  /* before it falls: threads of light that find each other over the gap */
  float wind = sin(vP.y * .11 + uTime * .8) * .34 * smoothstep(4., 60., vP.y), wind2 = sin(vP.y * .083 - uTime * .6 + 2.) * .30 * smoothstep(4., 60., vP.y);
  float strands = exp(-sq((vP.x - wind) * 34.)) + exp(-sq((vP.x - wind2) * 40.)) * .7;
  c += (mix(HOT, PALE, .5) * (strands * .8 + exp(-x * x * 900.) * 1.2) + VIOLET * exp(-x * x * 26.) * (.10 + .24 * flow)) * uGather * (1. - step(0., uAge)) * smoothstep(-2., 5., vP.y);
  gl_FragColor = vec4(c * tip, 1.);
}`;

function Landing({ full }: { full: boolean }) {
  const made = useMemo(() => {
    const shells = [0, 1, 2].slice(0, full ? 3 : 2).map((k) => {
      const g = new THREE.CylinderGeometry(1, 1, 1, full ? 120 : 64, 1, true).rotateY(Math.PI).translate(0, 0.5, 0);
      return g.setAttribute('aShell', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(k), 1));
    });
    const all = { ...U, ...S };
    const burst = { uTop: { value: 0 }, uWide: { value: 1 }, uBurst: { value: 0 }, uCalm: { value: 0 } };
    return {
      paving: new THREE.Mesh(
        pavingGeometry(full ? 190 : 100),
        new THREE.ShaderMaterial({ vertexShader: pavingVert, fragmentShader: pavingFrag, uniforms: { ...all } }),
      ),
      rubble: new THREE.Mesh(
        rubbleGeometry(full ? 72 : 32),
        new THREE.ShaderMaterial({ vertexShader: rubbleVert, fragmentShader: rubbleFrag, uniforms: { ...all } }),
      ),
      sparks: new THREE.Mesh(
        sparkGeometry(full ? 520 : 200, (rnd) => ({ ...thrown(rnd, 26, 17), phase: 0 })),
        glow({ vertexShader: sparkVert('land'), fragmentShader: sparkFrag('land'), uniforms: { ...all } }),
      ),
      rip: new THREE.Mesh(
        sparkGeometry(full ? 420 : 170, (rnd, i) => {
          // most are ground out from under the two halves as they are dragged apart, the rest fly out of the joint
          const s = i % 2 ? 1 : -1;
          if (i % 10 < 3) return { from: [(rnd() - 0.5) * 0.6, rnd() * 9, 0.2], vel: [(rnd() - 0.5) * 30, rnd() * 11 - 1, 5 + rnd() * 16], phase: rnd() * 0.07 };
          const f = rnd();
          return { from: [s * (0.3 + f * (WORD.half - 0.3)), 0.12, 0.4 - rnd() * 2.6], vel: [-s * (1 + rnd() * 13), 2 + rnd() * rnd() * 17, 1 + rnd() * 11], phase: 0.8 * (1 - Math.pow(1 - f * 0.985, 0.25)) };
        }),
        glow({ vertexShader: sparkVert('rip'), fragmentShader: sparkFrag('rip'), uniforms: { ...all } }),
      ),
      shorts: new THREE.Mesh(
        sparkGeometry(full ? 96 : 48, (rnd, i) => {
          const [x, y, phase] = SHORTS[i % SHORTS.length];
          return { from: [x, y, 0.1], vel: [(rnd() - 0.5) * 10, rnd() * 6 - 1, 0.6 + rnd() * 4], phase };
        }),
        glow({ vertexShader: sparkVert('drip'), fragmentShader: sparkFrag('drip'), uniforms: { ...all } }),
      ),
      dust: new THREE.Mesh(mergeGeometries(shells), glow({ vertexShader: dustVert, fragmentShader: dustFrag, uniforms: { ...all }, side: THREE.DoubleSide })),
      column: new THREE.Mesh(
        new THREE.PlaneGeometry(1, 1, 1, 24).translate(0, 0.5, 0),
        glow({ vertexShader: columnVert, fragmentShader: columnFrag, uniforms: { ...all, ...burst }, side: THREE.DoubleSide }),
      ),
    };
  }, [full]);
  useEffect(() => {
    const all = Object.values(made);
    all.forEach((m, i) => {
      m.frustumCulled = false;
      m.renderOrder = 5 + i;
    });
    return () =>
      all.forEach((m) => {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
  }, [made]);
  useAct(FROM, STOP_COUNT, () => {
    const age = env.impact;
    const near = env.t < STOP.soc;
    const show = (m: THREE.Mesh, on: boolean) => (m.visible = env.warm || on);
    show(made.paving, age >= 0 && near);
    show(made.rubble, age >= 0 && near);
    show(made.sparks, age >= 0 && age < 2.4 && near);
    show(made.rip, env.rip >= 0 && env.rip < 2.2 && near);
    show(made.shorts, age < 0 && S.uRed.value > 0.01);
    show(made.dust, age >= 0 && age < 1.5 && near);
    show(made.column, age >= 0 || env.sec > 0.3 || env.charge > 0.02);
    const c = (made.column.material as THREE.ShaderMaterial).uniforms;
    c.uTop.value = age < 0 ? DOME_R * 2 : 20 + (DOME_R + 20) * easeOut(age / 0.3, 2);
    c.uWide.value = lerp(7.5, 5, smooth(0, 1.2, age));
    c.uBurst.value = age < 0 ? Math.pow(smooth(0.35, 1, env.sec), 2) * 0.2 : 0.8 * Math.exp(-Math.max(age - 0.12, 0) * 2.6);
    c.uCalm.value = smooth(0.8, 2.6, age);
  });
  return (
    <>
      {Object.values(made).map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The shield                                                           */
/* ------------------------------------------------------------------ */

const domeFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform vec3 uMid; uniform float uFront, uShow, uLines; uniform vec4 uHits[3];
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW;
const float K = 17.;        /* cells from the crown to the ground */
const float R = ${DOME_R.toFixed(1)};
void main(){
  vec3 n = normalize(vW - uMid);
  vec3 v = vW - cameraPosition; float dist = length(v); v /= dist;
  float facing = dot(n, v), graze = 1. - abs(facing);
  float outside = step(R, distance(cameraPosition, uMid));
  float side = mix(1., mix(1., .30, step(0., facing)), outside);   /* from outside, the far half steps back */
  /* a stereographic map keeps every cell a regular hexagon, small at the ground and large at the crown */
  vec2 p = n.xz / (1. + n.y) * K;
  float px = max(length(dFdx(p)), length(dFdy(p)));
  vec4 cell = hexCell(p);
  float e = hexEdge(cell.xy), seed = h21(cell.zw + 3.);
  float tilt = 2. * atan(length(p - cell.xy) / K);   /* how far the middle of the cell is from the crown */
  float here = acos(clamp(n.y, -1., 1.));

  /* cells lock in one after another, from the crown to the ground */
  float age = uFront - tilt - seed * .07;
  float on = step(0., age);
  float snap = exp(-max(age, 0.) * 13.) * on;
  float wide = .012 + .05 * snap;
  float line = smoothstep(.5 - wide - px, .5 - wide * .5, e) * min(1., wide * 2.6 / px);
  float fill = smoothstep(.5, .15, e);

  /* calm: faint lines, a slow breath of light running down, brighter at the rim */
  float breath = pw(.5 + .5 * cos(here * 2.6 - uTime * .55), 10.);
  float rim = pw(graze, 2.6);
  float ground = exp(-max(vW.y, 0.) * .10);
  vec3 c = mix(VIOLET, HOT, .4) * line * (uLines * (.6 + .8 * seed) + breath * .16 + rim * 1.5) * on;
  c += VIOLET * (rim * .26 + breath * .008 + .004) * (.7 + .6 * seed) * on;
  c += HOT * ground * .30 * on;
  /* seen from outside it is glass: a soft sheen that slides over the near side */
  float sheen = pw(dot(reflect(v, n), normalize(vec3(-.62, .50, .60))), 9.);
  c += (VIOLET * .10 + HOT * .10 * line) * sheen * outside * step(facing, 0.) * on;
  /* a lit cell here and there */
  c += VIOLET * fill * step(.965, h21(cell.zw + floor(uTime * .4 + seed * 4.))) * (.03 + rim * .5) * on;

  /* the edge as it closes */
  c += (PALE * 1.5 * line + HOT * fill * .45) * snap * uShow;
  c += mix(HOT, PALE, .55) * exp(-abs(here - uFront) * 60.) * 1.5 + HOT * exp(-abs(here - uFront) * 14.) * .30;

  /* something bounces off: a ring runs out through the cells */
  for (int i = 0; i < 3; i++) {
    float a = length(n - uHits[i].xyz) * R, t = uHits[i].w;
    float ring = exp(-sq((a - t * 34.) / (4. + t * 5.))) * exp(-t * 1.25);
    float spot = exp(-a * .16) * exp(-t * 3.2);
    c += (HOT * line * 2.2 + VIOLET * fill * .20) * ring + (PALE * line * 2. + HOT * fill * .6) * spot;
  }
  float air = exp(-pw(dist * uFog * .55, 1.4));
  /* it opens for the camera, and never stands in front of what is close behind it */
  air *= mix(.06, 1., smoothstep(14., 95., dist));
  gl_FragColor = vec4(c * air * uShow * side, 1.);
}`;

function Shield({ full }: { full: boolean }) {
  const mesh = useMemo(() => {
    const m = glow({
      vertexShader: VERT,
      fragmentShader: domeFrag,
      side: THREE.DoubleSide,
      uniforms: {
        ...U,
        uMid: { value: new THREE.Vector3(...PLAZA) },
        uFront: { value: 0 },
        uShow: { value: 0 },
        uLines: { value: 0 },
        uHits: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      },
    });
    const out = new THREE.Mesh(new THREE.SphereGeometry(DOME_R, full ? 96 : 56, full ? 32 : 20, 0, Math.PI * 2, 0, Math.PI / 2), m);
    out.position.set(...PLAZA);
    out.renderOrder = 3;
    return out;
  }, [full]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
    [mesh],
  );
  useAct(-1, STOP_COUNT, () => {
    const u = mesh.material.uniforms;
    const age = env.impact;
    // scrolling back lifts SEC again, and the shield goes out with it
    u.uShow.value += ((age < 0 ? 0 : 1) - u.uShow.value) * (1 - Math.exp(-env.dt * 7));
    if (age >= 0) u.uFront.value = age < 0.25 ? 0 : 1.72 * Math.pow(clamp01((age - 0.25) / 1.95), 0.75) + (age > 2.2 ? 9 : 0);
    u.uLines.value = lerp(0.07, 0.24, smooth(STOP.soc, STOP.shield, env.t) + smooth(STOP.proof, STOP.contact, env.t));
    mesh.visible = env.warm || u.uShow.value > 0.01;
    for (let i = 0; i < 3; i++) {
      const every = 5.2 + i * 2.3;
      const turn = Math.floor((env.time + i * 1.9) / every);
      const rnd = seeded(turn * 31 + i * 977 + 5);
      // two on the far side, as seen from inside; one on the near side, for the last shot
      const az = (i === 2 ? 0 : Math.PI) + (rnd() - 0.5) * 1.5;
      const up = 0.24 + rnd() * 0.4;
      const since = age > 3 ? env.time + i * 1.9 - turn * every : 99;
      (u.uHits.value as THREE.Vector4[])[i].set(Math.sin(az) * Math.cos(up), Math.sin(up), Math.cos(az) * Math.cos(up), since);
    }
  });
  return <primitive object={mesh} />;
}

/** Turns the state of the film into light. It comes first, so everything below it reads fresh values. */
function Clock({ scale }: { scale: number }) {
  useAct(FROM, STOP_COUNT, () => {
    const age = env.impact;
    S.uFit.value = scale;
    S.uDrop.value = DROP * (1 - env.sec);
    S.uAge.value = age;
    S.uHeat.value = age < 0 ? 0 : 0.85 * Math.exp(-age * 2.8);
    S.uGlow.value = smooth(0, 0.3, env.sec) * (1 + 0.06 * Math.sin(env.time * 1.7));
    S.uRip.value = env.rip;
    S.uGather.value = env.charge * (age < 0 ? 1 - smooth(6, 40, env.shield) : 1);
    S.uSeam.value = (1 - env.power) * env.shut * (age < 0 ? 1 : 0);
    const burst = env.rip < 0 ? 0 : 1.5 * Math.exp(-env.rip * 3.2);
    S.uRed.value = Math.max(smooth(6, 42, env.breach), burst > 0.1 ? 0.5 * smooth(0, 0.1, env.rip) : 0) * (1 + burst) * (1 - smooth(6, 40, env.shield));
    // torn a little too far, leaning; the landing throws them upright against SEC
    const lock = age < 0 ? 1 - smooth(6, 40, env.shield) : Math.exp(-age * 9) * Math.cos(age * 17);
    S.uTear.value.set(lerp(-WIDER * lock, WORD.shut, env.shut), LEAN * (1 - env.shut) * lock);
  });
  return null;
}

/** Light in the air and on the ground. Nothing to draw until there is some. */
function Lit({ children }: { children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useAct(FROM, STOP_COUNT, () => {
    if (g.current) g.current.visible = env.warm || S.uRed.value + S.uGlow.value > 0.01;
  });
  return <group ref={g}>{children}</group>;
}

/** The plaza is on screen from the streets to the tower, and again in the last shot. */
function Plaza({ scale, children }: { scale: number; children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useAct(-1, STOP_COUNT, () => {
    if (g.current) g.current.visible = env.warm || (env.t > FROM && env.t < STOP.soc + 0.3) || env.t > STOP.proof + 0.1;
  });
  return (
    <group ref={g} position={[0, 0, STAGE_Z]} scale={scale}>
      {children}
    </group>
  );
}

/** Scenes 5 and 6: DEV and OPS in the dark, SEC coming down between them, and the shield. */
/* ------------------------------------------------------------------ */
/* The people who see it happen                                         */
/* ------------------------------------------------------------------ */

/** Loose groups in front of the word, so small that the letters look their size. Three of them stand right before the breach. */
function witnesses(count: number) {
  const rnd = seeded(1984);
  const out: number[][] = [[-1.7, 0, -307.4], [1.1, 0, -306.6], [3.4, 0, -308.2]];
  const groups = Array.from({ length: 9 }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    return [side * (9 + rnd() * 27), -311.5 + rnd() * 11, 1.2 + rnd() * 2.2];
  });
  while (out.length < count) {
    const [x, z, r] = groups[out.length % groups.length];
    const [a, d] = [rnd() * 6.28, Math.sqrt(rnd()) * r];
    out.push([x + Math.cos(a) * d * 1.6, 0, Math.max(z + Math.sin(a) * d, -311.8)]);
  }
  return new Float32Array(out.sort((a, b) => a[2] - b[2]).flat());
}

const EMBER = new THREE.Color(1.5, 0.05, 0.09);
const DAWN = new THREE.Color(0.82, 0.44, 1.3);
const cast = new THREE.Color();

function Witnesses({ full }: { full: boolean }) {
  const at = useMemo(() => witnesses(full ? 84 : 40), [full]);
  return (
    <Crowd
      at={at}
      from={STOP.route + 0.35}
      to={STOP.soc - 0.45}
      mirror={full}
      mood={() => {
        const safe = 1 - Math.exp(-1.6 * (env.impact < 0 ? Math.pow(env.shield / 118, 0.8) : env.impact));
        const fire = smooth(0, 1, S.uRed.value);
        return {
          up: safe,
          fire: [0, 4, STAGE_Z],
          glow: lerp(0.25 + 1.5 * fire, 1.5 + 2 * S.uHeat.value, safe),
          tint: cast.copy(DAWN).lerp(EMBER, fire * (1 - safe)),
          show: smooth(STOP.route + 0.35, STOP.route + 0.6, env.t),
        };
      }}
    />
  );
}

export function Turn({ full }: { full: boolean }) {
  const aspect = useThree((s) => s.size.width / Math.max(s.size.height, 1));
  const field = useField(full);

  // the whole word fits both shots, whatever the screen
  const scale = useMemo(() => {
    const wide = clamp01((aspect - 0.75) / 0.75);
    const fit = [TURN[STOP.blackout], TURN[STOP.shield]].map((s) => {
      const away = s.look[2] + (s.pos[2] - s.look[2]) * lerp(s.back ?? 1.55, 1, wide) - STAGE_Z - AHEAD;
      const half = Math.tan((s.fov * Math.PI) / 360) * away * aspect;
      return (half * 0.95) / WORD.right;
    });
    return Math.min(1, ...fit);
  }, [aspect]);

  return (
    <>
      <Clock scale={scale} />
      <Plaza scale={scale}>
        <Word field={field} full={full} />
        <Lit>
          <Smoke />
          <Floor field={field} />
          <Rays field={field} />
        </Lit>
        <Landing full={full} />
      </Plaza>
      <Witnesses full={full} />
      <Shield full={full} />
    </>
  );
}

