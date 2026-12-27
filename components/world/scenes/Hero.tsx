'use client';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { useFrame, useLoader, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { site } from '@/content/site';
import { entryClock, entryTrace, landing } from '@/lib/entry';
import { COMMON, NOISE, VERT, SUMS } from '@/lib/glsl';
import { layout, letters } from '@/lib/glyphs';
import { DECK, ROOF } from '@/lib/places';
import { STOP, STOP_COUNT } from '@/lib/stops';
import { clamp01, easeOut, env, lerp, seeded, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';
import { Crowd } from '../Crowd';
import { frame, NAME_ROW } from '../Director';
import { chisel, makeField, type Field } from '../steel';
import { farewell, TO_NAME } from '../title';

/* ------------------------------------------------------------------ */
/* The roof is the first stage and the last one. The name is built at   */
/* 9 m high letters around the middle of its foot, then scaled to fit   */
/* the window                                                           */
/* ------------------------------------------------------------------ */

const CAP = 9;
const TRACK = 0.035;
const WORD = (() => {
  const l = layout(site.first, 'tower', TRACK);
  const left = (-l.width / 2) * CAP;
  return { at: l.letters.map((g) => left + g.x * CAP), wide: l.letters.map((g) => g.w * CAP), left, right: -left };
})();
const N = WORD.at.length;
/** How far a letter falls, in the same metres. */
const DROP = 34;

/** You are only there at the title. The name stays until the camera has passed over it, and is back for the last shot. */
const TITLE_END = 0.98;
const LEAVE = 1.4;
const RETURN = STOP.proof + 0.42;

/** Most of the film never sees the roof. */
function OnRoof({ children }: { children: ReactNode }) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (g.current) g.current.visible = env.warm || env.t < LEAVE || env.t > RETURN;
  }, -5);
  return <group ref={g}>{children}</group>;
}
/** True once the film is on its way back to the roof. */
const back = () => env.t > STOP.blackout;
/** 0..1, how much of the last picture is there. It goes as soon as somebody scrolls back up. */
const here = () => smooth(STOP.contact - 0.2, STOP.contact - 0.1, env.t);

/** Shared by everything up here, and written once per frame by Stage. */
const S = {
  /** 0 while there is only the ring, 1 once the stage is there. */
  uStage: { value: 1 },
  /** For each letter: metres still to fall, heat of the landing, seconds since. */
  uLift: { value: new Array<number>(N).fill(0) },
  uHot: { value: new Array<number>(N).fill(0) },
  uAge: { value: new Array<number>(N).fill(9) },
  /** Light in the letters: 0 before the hit, 1 after it, a little more while it flares. */
  uLit: { value: 1 },
  /** The last shot: the name on fire. */
  uBurn: { value: 0 },
  /** Metres in the world for each metre of the word. */
  uSize: { value: 2 },
  /** Where the light behind the name stands, in metres of the word. */
  uHalo: { value: new THREE.Vector2(0, 14) },
};

const STAGE = /* glsl */ `
${NOISE}
${COMMON}
uniform float uStage, uLit, uBurn, uSize; uniform vec2 uHalo;
uniform float uLift[${N}]; uniform float uHot[${N}]; uniform float uAge[${N}];
/* metal cooling from white through violet to black */
vec3 ember(float h){
  return VIOLET * smoothstep(0., .35, h) * .9 + HOT * smoothstep(.12, .7, h) * 1.5 + vec3(1., .93, 1.) * smoothstep(.40, 1., h) * 2.6;
}
`;

const glow = (o: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, ...o });

function Stage() {
  useAct(-1, STOP_COUNT, () => {
    const { title, home } = frame;
    if (!title || !home) return;
    const k = env.intro;
    const b = env.beats;
    const last = back();
    S.uSize.value = (last ? home.cap : title.cap) / CAP;
    if (last) S.uHalo.value.set(...home.halo).divideScalar(S.uSize.value);
    else S.uHalo.value.set(0, (title.y + Math.tan((title.ring.up * Math.PI) / 180) * TO_NAME - ROOF[1]) / S.uSize.value);
    S.uStage.value = env.warm ? 1 : k < b.cut ? 0 : 1;
    const clock = entryClock(k, b);
    for (let i = 0; i < N; i++) {
      const at = landing(b, i);
      const left = clamp01((at - k) / b.fall);
      S.uLift.value[i] = DROP * (1 - (1 - left) * (1 - left));
      const age = k < at ? -1 : clock - entryClock(at, b);
      S.uAge.value[i] = age;
      S.uHot.value[i] = age < 0 ? 0 : Math.exp(-age * 2.3);
    }
    const since = k - b.hit;
    S.uLit.value = since < 0 ? 0 : 1 + 1.1 * Math.exp(-since * 3) * smooth(0, 0.05, since);
    S.uBurn.value = env.wake < 0 ? 0 : smooth(0.52, 0.86, env.wake);
    // on the way back it stands there in the dark until it catches fire
    if (last) S.uLit.value = lerp(0.12, 1, S.uBurn.value) + (env.bow < 0 ? 0 : 0.8 * Math.exp(-env.bow * 3) * smooth(0, 0.05, env.bow));
  });
  return null;
}

/* ------------------------------------------------------------------ */
/* The name                                                             */
/* ------------------------------------------------------------------ */

function useNameField(full: boolean) {
  const field = useMemo(() => makeField([{ text: site.first, at: WORD.left, cap: CAP, group: 0 }], 'tower', TRACK, [WORD.left, WORD.right, CAP], full ? 16 : 9), [full]);
  useEffect(() => () => field.uField.value.dispose(), [field]);
  return field;
}

/** Eight letters of steel in one piece. Each knows its number, so it can fall on its own. */
function Name({ field, full }: { field: Field; full: boolean }) {
  const mesh = useRef<THREE.Mesh>(null);
  const { geo, mat } = useMemo(() => {
    const l = letters(site.first, { width: 'tower', depth: 0.3, bevel: 0.02, tracking: TRACK, curves: full ? 12 : 6 });
    const geo = mergeGeometries(
      l.letters.map((x, i) => {
        const g = x.geometry.scale(CAP, CAP, CAP).translate(WORD.at[i], 0, 0);
        return g.setAttribute('aI', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(i), 1));
      }),
    );
    const m = new THREE.MeshStandardMaterial({ color: '#8C86A2', metalness: 1, roughness: 0.27 });
    chisel(m, { ...U, ...S, ...field }, {
      attributes: `attribute float aI; flat varying int vI; uniform float uLift[${N}];`,
      move: 'vI = int(aI + .5); transformed.y += uLift[vI];',
      head: `flat varying int vI; uniform sampler2D uField; uniform vec4 uBox;
        ${STAGE}
        float inside(vec2 p){ return texture2D(uField, (p - uBox.xy) * uBox.zw).r; }`,
      frame: 'vec2(.15, .24)',
      ridge: '.60',
      surface: `
        /* rack units, cut into the steel */
        float unit = floor(vP.y / .47), fy = fract(vP.y / .47);
        float seam = smoothstep(.11, .02, min(fy, 1. - fy)) * smoothstep(.42, .55, dIn) * plate;
        diffuseColor.rgb *= (1. - seam * .55) * (1. - .75 * smoothstep(.12, .17, dIn) * smoothstep(.25, .19, dIn) * plate);
        diffuseColor.rgb *= mix(1., .35, wall);`,
      light: `
        float foot = exp(-vP.y * .62), heat = uHot[vI];
        float up = max(vPn.y, 0.);
        /* only the ring behind it: a cold line along everything that faces up */
        e += mix(VIOLET, PALE, .45) * (bevel * up * .55 + bevel * .035 + wall * up * .20) * uSun;
        /* the landing: white at the foot, and a flash up the walls */
        e += ember(heat * (1.15 * foot + .10)) * (.22 * plate + .8 * wall + bevel);
        /* the hit: every edge that faces the ring takes its light, the nearest ones most */
        vec2 to = uHalo - vP.xy; float away = length(to); to /= max(away, .01);
        float near = exp(-away * .075), faces = max(dot(normalize(vPn.xy + 1e-4), to), 0.);
        float groove = exp(-sq((dIn - .185) / .040)) * plate;
        e += (HOT * .35 + PALE) * bevel * (.045 + pw(faces, 1.5) * (.22 + 3.2 * near)) * uLit;
        e += (HOT * 1.1 + PALE * .2) * groove * (.16 + max(dot(-slope, to), 0.) * (.25 + 2.2 * near)) * uLit;
        e += mix(VIOLET, PALE, .3) * wall * (faces * (.10 + 1.4 * near) + .22 * foot) * uLit;
        /* light on the wet roof comes back up the faces */
        e += VIOLET * plate * foot * .16 * uLit;
        e += (HOT + PALE * .6) * max(uLit - 1., 0.) * (plate * (.03 + .30 * foot) + bevel * .5);
        /* small lights in the rack */
        float cx = vP.x * 5.2 + unit * 3.7; vec2 cell = vec2(floor(cx), unit);
        float r = h21(cell + float(vI) * 7.);
        float led = step(.80, r) * step(.55, h21(vec2(unit, float(vI)))) * smoothstep(.36, .22, abs(fract(cx) - .5)) * smoothstep(.15, .07, abs(fy - .5)) * smoothstep(.45, .6, dIn) * plate;
        e += mix(VIOLET * 1.4, PALE, step(.95, r)) * led * step(.3, fract(uTime * (.2 + r) + r * 9.)) * min(uLit, 1.) * 1.3;
        /* the last shot: it burns from one end to the other */
        float here = smoothstep(0., .25, uBurn * 1.25 - (vP.x - ${WORD.left.toFixed(1)}) / ${(WORD.right - WORD.left).toFixed(1)});
        float flame = .75 + .5 * vnoise(vec2(vP.x * .7, vP.y * .45 - uTime * 1.3));
        e += (HOT * 1.1 + PALE * 1.2) * bevel * 1.5 * here;
        e += (HOT * 1.5 + PALE * .7) * groove * 1.4 * here;
        e += (VIOLET * .34 + HOT * .16) * (exp(-dIn * 1.7) * 1.5 + .20 + .9 * foot) * plate * flame * flame * (1. - seam * .7) * here;
        e += (VIOLET * .30 + HOT * .20) * wall * (.5 + .8 * foot) * here;`,
    });
    return { geo, mat: m };
  }, [field, full]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useAct(-1, STOP_COUNT, () => {
    if (!mesh.current) return;
    mesh.current.scale.setScalar(S.uSize.value);
    mesh.current.visible = env.warm || S.uStage.value > 0;
  });
  return <mesh ref={mesh} geometry={geo} material={mat} position={ROOF} frustumCulled={false} />;
}

/* ------------------------------------------------------------------ */
/* The roof itself: wet, black, and a mirror for the name               */
/* ------------------------------------------------------------------ */

const deckFrag = /* glsl */ `
${STAGE}
uniform sampler2D uField; uniform vec4 uBox; uniform float uAt[${N}]; uniform float uMid[${N}];
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW;
const float FACE = ${ROOF[2].toFixed(1)};

int letterAt(float x){ int i = 0; for (int n = 1; n < ${N}; n++) if (x > uAt[n] - .16) i = n; return i; }
/* metres inside the word at a point of its front, where the letters are right now */
float word(vec2 p, out int i){ i = letterAt(p.x); p.y -= uLift[i]; return texture2D(uField, (p - uBox.xy) * uBox.zw).r; }

/* rain on standing water: rings that open and fade. Returns the tilt of the surface */
vec2 drops(vec2 p, float seed){
  vec2 c = floor(p), f = fract(p) - .5; float r = h21(c + seed);
  float t = fract(uTime * .9 + r), on = step(.35, h21(c + floor(uTime * .9 + r) + seed));
  vec2 o = f - (h22(c + seed + floor(uTime * .9 + r)) - .5) * .5; float d = length(o);
  float ring = sin((d - t * .5) * 46.) * exp(-abs(d - t * .5) * 17.) * (1. - t) * on;
  return o / max(d, .02) * ring;
}

void main(){
  if (uStage < .5) { gl_FragColor = vec4(0., 0., 0., 1.); return; }
  vec2 p = vW.xz; vec3 v = vW - cameraPosition; float dist = length(v); v /= dist;
  float px = dist * .0011;
  float n1 = fbm(p * .085 + 3.), n2 = fbm(p * .55);
  float pool = smoothstep(.40, .56, n1 + (n2 - .5) * .22);         /* standing water */
  /* plates of the roof, four metres wide, with a joint between them */
  vec2 q = abs(fract(p / vec2(8., 5.)) - .5) * vec2(8., 5.); float joint = smoothstep(.05 + px, .0, min(4. - q.x, 2.5 - q.y));

  vec2 tilt = (vec2(vnoise(p * vec2(1.7, .8) + uTime * .5), vnoise(p * vec2(1.1, .7) - uTime * .4)) - .5) * mix(.030, .010, pool);
  float close = smoothstep(80., 14., dist);
  tilt += (drops(p * .9, 1.) + drops(p * 1.6 + 7., 5.)) * .050 * close * pool;
  tilt += (vnoise(p * 9.) - .5) * .06 * (1. - pool) * close;
  /* every letter that lands sends a ring through the water */
  for (int i = 0; i < ${N}; i++) {
    float a = uAge[i]; if (a < 0. || a > 1.6) continue;
    vec2 o = p - vec2(uMid[i] * uSize, FACE + 1.); float d = length(o), w = d - a * 26.;
    tilt += o / max(d, .1) * sin(w * 1.7) * exp(-w * w * .10) * exp(-a * 2.6) * .10;
  }
  vec3 n = normalize(vec3(tilt.x, 1., tilt.y)), r = reflect(v, n); r.y = abs(r.y);
  float fres = .05 + .95 * pw(1. - max(dot(-v, n), 0.), 5.);
  float gloss = mix(.42, 1., pool) * (1. - joint * .8);

  vec3 c = VOID * (.35 + .5 * n2) * (1. - joint * .6);

  /* what the water shows: the word if the ray meets it, otherwise the sky */
  vec3 m = skyBase(r) * 1.2 + sunRim(r, mix(.10, .025, pool)) * .8;
  float s = (vW.z - FACE) / max(-r.z, .02);
  if (vW.z > FACE) {
    vec2 h = vec2(vW.x + r.x * s, r.y * s) / uSize;
    /* wet stone smears a picture downward, more the further away it is */
    float soft = mix(.34, .06, pool) + s * mix(.010, .0022, pool);
    int i; float d = word(h, i);
    float mask = smoothstep(-soft, soft, d);
    float edge = exp(-abs(d - .10) / (soft + .10)) * .11 / (soft + .11);
    float near = exp(-length(uHalo - h) * .075);
    vec3 w = VOID * 1.5 + (HOT * 1.1 + PALE * 1.1) * edge * (.35 + 3. * near) * uLit + (VIOLET * .09 + PALE * .04) * mask * uLit;
    w += (HOT * .9 + PALE * .9) * uBurn * (mask * .8 + edge * 1.4);
    w += ember(uHot[i] * (1.1 * exp(-max(h.y - uLift[i], 0.) * .5) + .08)) * mask;
    m = mix(m, w, mask) + (w - VOID * 1.5) * (1. - mask) * .55 * step(-1.5, d);
  }
  c += m * fres * gloss;

  /* light from behind reaches the roof only between the letters: long shadows, toward us */
  if (vW.z > FACE) {
    float s2 = (vW.z - FACE) / max(-SUN.z, .2);
    vec2 h = vec2(vW.x + SUN.x * s2, SUN.y * s2) / uSize; int i; float d = word(h, i);
    float pen = .10 + s2 * .006, open = 1. - smoothstep(-pen, pen, d);
    float toward = pw(dot(normalize(vec3(v.x, 0., v.z)), normalize(vec3(SUN.x, 0., SUN.z))), 6.);
    c += mix(VIOLET, PALE, .28) * open * toward * uSun * uCorona * (.35 + 1.1 * n2 * n2) * mix(.055, .10, pool) * exp(-s2 * .012);
  }
  /* and the landing lights up the ground around its foot */
  for (int i = 0; i < ${N}; i++) {
    float a = uAge[i]; if (a < 0. || a > 3.) continue;
    vec2 o = p - vec2(uMid[i] * uSize, FACE); o.x = max(abs(o.x) - 2.2 * uSize, 0.);
    c += ember(uHot[i]) * exp(-length(o) * .30) * (.25 + n2) * .5;
  }
  c += HOT * max(uLit - 1., 0.) * exp(-abs(vW.z - FACE) * .09) * (.2 + n2) * .30;
  c += VIOLET * .06 * uLit * exp(-abs(vW.z - FACE) * .13) * (.3 + n2);
  c += (HOT * .30) * uBurn * exp(-abs(vW.z - FACE) * .07) * (.3 + n2);
  c = haze(c, vec3(vW.x, vW.y, vW.z));
  gl_FragColor = vec4(c, 1.);
}`;

function Deck({ field }: { field: Field }) {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: deckFrag,
        uniforms: { ...U, ...S, ...field, uAt: { value: WORD.at }, uMid: { value: WORD.at.map((x, i) => x + WORD.wide[i] / 2) } },
      }),
    [field],
  );
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, ROOF[1], (DECK.from + DECK.to) / 2]}>
      <planeGeometry args={[DECK.half * 2, DECK.to - DECK.from]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* The portrait                                                         */
/* ------------------------------------------------------------------ */

const portraitFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform sampler2D uMap, uRim;
uniform float uFull, uEdge, uTrace, uShow, uFoot;
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  vec4 t = texture2D(uMap, vUv);
  vec3 r = texture2D(uRim, vUv).rgb;
  vec2 n = r.xy * 2. - 1.;
  float far = (r.z * 255. - 127.5) / 127.5 * 48.;     /* pixels of the photo inside the outline */
  /* the photo itself is only ever made brighter or darker, as a whole */
  vec3 c = t.rgb * uFull;
  /* light from behind: a thin line on the outline, nothing further in */
  float line = exp(-max(far, 0.) / 3.2) + .30 * exp(-max(far, 0.) / 11.);
  float side = .25 + .75 * pw(dot(n, normalize(vec2(sign(vUv.x - .49) * .8, .6))), 1.5);
  /* it runs up both shoulders and meets over the hair */
  float a = abs(atan(vUv.x - .49, vUv.y - .60)) / 3.14159;
  float run = 1. - uTrace * 1.06, lit = smoothstep(run - .004, run + .02, a), head = exp(-abs(a - run) * 42.) * step(uTrace, .999);
  c += mix(HOT, PALE, .55) * line * side * lit * uEdge;
  c += vec3(1., .94, 1.) * line * head * 2.6 * step(.001, uTrace);
  c += PALE * line * side * uFlash * 1.2;
  /* it is cut off at the arms: let it sink into the dark there */
  float foot = smoothstep(uFoot, uFoot + .16, vUv.y);
  float arms = mix(smoothstep(.0, .16, vUv.x) * smoothstep(1., .84, vUv.x), 1., smoothstep(.36, .50, vUv.y));
  float alpha = t.a * foot * arms * uShow;
  if (alpha < .004) discard;
  gl_FragColor = vec4(c, alpha);
}`;

function Portrait() {
  const [map, rim] = useLoader(THREE.TextureLoader, [site.portrait.src, site.portrait.rim]);
  const gl = useThree((s) => s.gl);
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useMemo(() => {
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    rim.colorSpace = THREE.NoColorSpace;
    rim.generateMipmaps = false;
    rim.minFilter = THREE.LinearFilter;
    return new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: portraitFrag,
      uniforms: { ...U, uMap: { value: map }, uRim: { value: rim }, uFull: { value: 0 }, uEdge: { value: 0 }, uTrace: { value: 0 }, uShow: { value: 0 }, uFoot: { value: 0 } },
      transparent: true,
      depthWrite: false,
      // like normal blending, but it also wipes the alpha: Effects.tsx keeps the shafts of light off every pixel without it
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
  }, [map, rim, gl]);
  useEffect(() => () => mat.dispose(), [mat]);

  useAct(-1, STOP_COUNT, () => {
    const u = mat.uniforms;
    const m = mesh.current;
    const { title, home } = frame;
    if (!m || !title || !home) return;
    const last = back();
    const k = last ? 99 : env.intro;
    const b = env.beats;
    const since = last ? env.bow : k - b.hit;
    u.uShow.value = last ? here() : (k < b.outline ? 0 : 1) * (1 - smooth(0.05, 0.27, env.t));
    // dark until the hit, a touch too bright with it, then exactly the photo
    u.uFull.value = since < 0 ? 0 : easeOut(since / 0.16, 2) + 0.35 * Math.exp(-since * 5) * smooth(0, 0.08, since);
    // whatever stands behind you never shines through the face
    if (last) u.uFull.value *= smooth(0.8, 0.98, u.uShow.value);
    u.uTrace.value = entryTrace(k, b);
    u.uEdge.value = k < b.cut ? 1.15 : since < 0 ? 0.42 : 0.42 + 0.8 * Math.exp(-since * 1.6);
    m.visible = env.warm || u.uShow.value > 0.003;
    const h = last ? home.photo.h : title.photo.h;
    m.scale.set((h * site.portrait.w) / site.portrait.h, h, 1);
    if (last) {
      // in front of the name this time, and of everything else
      m.renderOrder = 12;
      mat.depthTest = false;
      m.position.set(...home.photo.at);
      m.rotation.set(0, home.turn, 0);
      u.uFoot.value = home.photo.ends ? 0 : -0.2;
    } else {
      m.renderOrder = 10;
      mat.depthTest = true;
      m.position.set(0, title.photo.y, title.photo.z);
      m.rotation.set(title.pitch, 0, 0);
      u.uFoot.value = 0;
    }
  });
  return (
    <mesh ref={mesh} material={mat} renderOrder={10}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

/* ------------------------------------------------------------------ */
/* Air: mist behind the letters, sparks, and searchlights               */
/* ------------------------------------------------------------------ */

const mistFrag = /* glsl */ `
${STAGE}
uniform float uAmount;
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  vec2 p = vec2(vW.x * .045, vW.y * .085);
  float n = fbm(p + vec2(uTime * .03, -uTime * .05) + fbm(p * 1.7 - uTime * .02) * .9);
  float low = exp(-max(vW.y - ${ROOF[1].toFixed(1)}, 0.) * .16);
  float a = smoothstep(.22, .80, n + low * .35) * low * smoothstep(0., .15, vUv.x) * smoothstep(1., .85, vUv.x) * smoothstep(1., .7, vUv.y);
  float mid = exp(-sq(vW.x / 34.));
  vec3 c = mix(VIOLET * .05, HOT * .42 + PALE * .06, mid * low) * uSun * (.2 + .8 * min(uLit, 1.)) + (HOT * .7 + PALE * .2) * max(uLit - 1., 0.) * low * low * mid * .45 + (HOT * .6 + PALE * .2) * uBurn * low;
  gl_FragColor = vec4(c, a * uAmount * uStage);
}`;

/** Mist on the roof just behind the name. It glows with the light from behind, so the letters stand out black against it. */
function Mist() {
  const mat = useMemo(() => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: mistFrag, uniforms: { ...U, ...S, uAmount: { value: 0 } }, transparent: true, depthWrite: false }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useAct(-1, STOP_COUNT, () => {
    mat.uniforms.uAmount.value = 0.85 * smooth(env.beats.cut, env.beats.hit, env.intro);
  });
  return (
    <mesh material={mat} position={[0, ROOF[1] + 9, ROOF[2] - 7]} renderOrder={11}>
      <planeGeometry args={[116, 18]} />
    </mesh>
  );
}

/** Sparks thrown out from under each letter as it lands: short streaks along their own path. */
const burstVert = /* glsl */ `
attribute vec3 aFrom; attribute vec3 aVel; attribute vec3 aSeed;
uniform float uAge[${N}]; uniform float uSize;
centroid varying float vA; centroid varying float vK; centroid varying vec2 vQ;
vec3 path(float t){
  float e = (1. - exp(-1.3 * t)) / 1.3;
  vec3 p = aFrom + aVel * e; p.y -= 6. * t * t;
  p.y = p.y < .05 ? .05 + abs(p.y - .05) * .3 : p.y;
  return p;
}
void main(){
  float t = uAge[int(aSeed.z + .5)] - aSeed.x * .05, life = .45 + 1.1 * aSeed.y;
  float on = step(0., t) * step(t, life);
  vec4 a = viewMatrix * modelMatrix * vec4(path(max(t, 0.)), 1.), b = viewMatrix * modelMatrix * vec4(path(max(t - .05, 0.)), 1.);
  vec2 d = a.xy - b.xy; float l = length(d); d = l > 1e-4 ? d / l : vec2(0., 1.);
  float w = max(.07 * (.5 + aSeed.y), -a.z * .00085);
  vec4 m = mix(b, a, position.x + .5);
  m.xy += (vec2(-d.y, d.x) * position.y * 2. + d * sign(position.x) * .5) * w;
  vQ = vec2(position.x + .5, position.y * 2.); vK = t / life;
  vA = on * smoothstep(1., .5, vK);
  gl_Position = on > .5 ? projectionMatrix * m : vec4(2., 2., 2., 1.);
}`;
const burstFrag = /* glsl */ `
${SUMS}
centroid varying float vA; centroid varying float vK; centroid varying vec2 vQ;
void main(){
  vec3 c = mix(vec3(1., .92, 1.), vec3(.42, .08, 1.), smoothstep(0., .6, vK)) * 2.8;
  gl_FragColor = vec4(c * vA * max(1. - sq(abs(vQ.y) / (.25 + .75 * vQ.x)), 0.) * vQ.x * vQ.x, 1.);
}`;

function Bursts({ each }: { each: number }) {
  const mesh = useRef<THREE.Mesh>(null);
  const { geo, mat } = useMemo(() => {
    const rnd = seeded(8128);
    const quad = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.getAttribute('position'));
    const count = each * N;
    const from = new Float32Array(count * 3);
    const vel = new Float32Array(count * 3);
    const seed = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const n = i % N;
      const side = rnd();
      const front = rnd() < 0.8 ? 1 : -1;
      const hard = 0.3 + 0.7 * rnd() * rnd() + 0.3 * rnd();
      from.set([WORD.at[n] + side * WORD.wide[n], 0.1, front > 0 ? 0.1 : -2.8], i * 3);
      vel.set([((side - 0.5) * 9 + (rnd() - 0.5) * 9) * hard, (3 + rnd() * 13) * hard, front * (2 + rnd() * 11) * hard], i * 3);
      seed.set([rnd(), rnd(), n], i * 3);
    }
    g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 3));
    g.setAttribute('aVel', new THREE.InstancedBufferAttribute(vel, 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 3));
    g.instanceCount = count;
    return { geo: g, mat: glow({ vertexShader: burstVert, fragmentShader: burstFrag, uniforms: { ...U, ...S } }) };
  }, [each]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useAct(-1, TITLE_END, () => {
    if (!mesh.current) return;
    mesh.current.scale.setScalar(S.uSize.value);
    mesh.current.visible = env.warm || (S.uAge.value[0] >= 0 && S.uAge.value[N - 1] < 1.7);
  });
  // before the portrait, like everything that flies
  return <mesh ref={mesh} geometry={geo} material={mat} position={ROOF} frustumCulled={false} renderOrder={9} />;
}

const sparkVert = /* glsl */ `
attribute vec4 aSeed;
uniform float uTime, uBurst, uScale;
centroid varying float vA; centroid varying float vHot;
void main(){
  float life = fract(aSeed.x + uTime * (.030 + aSeed.w * .035));
  vec3 p = position;
  p.x += sin(uTime * .5 + aSeed.y * 40.) * 1.2 + (aSeed.y - .5) * uBurst * 24.;
  p.y += life * 34. + uBurst * aSeed.z * 9.;
  p.z += (aSeed.z - .5) * 6. + uBurst * aSeed.x * 12.;
  vec4 mv = viewMatrix * vec4(p, 1.);
  vA = smoothstep(0., .12, life) * smoothstep(1., .55, life);
  vHot = aSeed.z;
  gl_PointSize = uScale * (.06 + .15 * aSeed.w * aSeed.w) / -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
const sparkFrag = /* glsl */ `
uniform float uAmount;
centroid varying float vA; centroid varying float vHot;
void main(){
  float d = length(gl_PointCoord - .5);
  float a = smoothstep(.5, .0, d);
  gl_FragColor = vec4(mix(vec3(.42, .08, 1.), vec3(.88, .74, 1.), vHot) * 2.2, a * a * vA * uAmount);
}`;

function Embers({ count }: { count: number }) {
  const { geo, mat } = useMemo(() => {
    const rnd = seeded(404);
    const g = new THREE.BufferGeometry();
    const p = new Float32Array(count * 3);
    const s = new Float32Array(count * 4).map(() => rnd());
    for (let i = 0; i < count; i++) p.set([(rnd() - 0.5) * 96, ROOF[1] - 2 + rnd() * 6, 34 + rnd() * 52], i * 3);
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(s, 4));
    const m = new THREE.ShaderMaterial({
      vertexShader: sparkVert,
      fragmentShader: sparkFrag,
      uniforms: { uTime: U.uTime, uBurst: { value: 0 }, uAmount: { value: 0 }, uScale: { value: 1000 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geo: g, mat: m };
  }, [count]);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useAct(-1, STOP_COUNT, ({ size, viewport }) => {
    const k = env.intro - env.beats.hit;
    const last = back();
    mat.uniforms.uScale.value = (size.height * viewport.dpr) / 0.728;
    mat.uniforms.uBurst.value = last ? 0.35 + 0.25 * easeOut(env.bow / 1.4, 3) * here() : easeOut(k / 1.4, 3) * 0.5 + smooth(0.1, 0.8, env.t);
    mat.uniforms.uAmount.value = last ? S.uBurn.value : smooth(0, 0.12, k) * (1 - smooth(0.6, TITLE_END, env.t));
  });
  // drawn before the portrait, so no spark ever crosses the face
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={9} />;
}

const beamFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uAmount;
centroid varying vec2 vUv; centroid varying vec3 vN; centroid varying vec3 vW;
void main(){
  vec3 v = normalize(cameraPosition - vW);
  float body = pw(abs(dot(normalize(vN), v)), 2.6);
  float fall = pw(1. - vUv.y, 1.7) * smoothstep(0., .02, vUv.y);
  float dust = .55 + .75 * fbm(vec2(vUv.x * 9., vUv.y * 7. - uTime * .10));
  gl_FragColor = vec4(mix(VIOLET, PALE, .35) * body * fall * dust * uAmount, 1.);
}`;

/** Searchlights on a roof. `fire` ties them to the burning name of the last shot. */
export function Beams({ at, from, to, power = 0.5, fire = false }: { at: { x: number; y: number; z: number; tilt: number; lean: number; phase: number }[]; from: number; to: number; power?: number; fire?: boolean }) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const { geo, mat } = useMemo(() => {
    const g = new THREE.CylinderGeometry(7, 0.5, 150, 40, 1, true);
    g.translate(0, 75, 0);
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: beamFrag, uniforms: { ...U, uAmount: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    return { geo: g, mat: m };
  }, []);
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  useAct(from, to, () => {
    mat.uniforms.uAmount.value = power * smooth(env.beats.hit, env.beats.hit + 0.5, env.intro) * (env.t < STOP.shield ? 1 - smooth(0.05, 0.4, env.t) : 1);
    if (fire) mat.uniforms.uAmount.value *= S.uBurn.value * S.uBurn.value * lerp(0.6, 1 + 0.8 * Math.exp(-env.bow * 1.8), env.bow < 0 ? 0 : here());
    at.forEach((b, i) => refs.current[i]?.rotation.set(b.lean + Math.sin(env.time * 0.17 + b.phase) * 0.09, 0, b.tilt + Math.sin(env.time * 0.23 + b.phase * 1.7) * 0.2));
  });
  return (
    <Act from={from} to={to}>
      {at.map((b, i) => (
        <group key={i} position={[b.x, b.y, b.z]} ref={(el) => void (refs.current[i] = el)}>
          <mesh geometry={geo} material={mat} renderOrder={-3} frustumCulled={false} />
        </group>
      ))}
    </Act>
  );
}

/* ------------------------------------------------------------------ */
/* The crowd of the last shot                                           */
/* ------------------------------------------------------------------ */

/** Everybody stands where the last camera sees them, closer together the nearer they are, and nobody stands right behind your arms. */
function audience(width: number, height: number, full: boolean) {
  const home = farewell(width, height, NAME_ROW);
  const rnd = seeded(2025);
  const px = (height / width) * 0.728; // half the width of the picture, one metre away, is 1 / px / 2
  const [sin, cos] = [Math.sin(home.turn), Math.cos(home.turn)];
  const reach = 1.12 / px / 2;
  const count = Math.round((full ? 1500 : 460) * Math.min(1, reach / 0.62));
  const taken = new Map<string, [number, number][]>();
  const out: { d: number; at: [number, number, number] }[] = [];
  for (let tries = 0; out.length < count && tries < count * 40; tries++) {
    const d = 4.4 + 92 * rnd();
    // shoulder to shoulder near the camera, thinner further away
    if (rnd() * 18 > (d < 18 ? 18 * Math.pow(d / 18, 0.45) : 18 * Math.pow(18 / d, 0.3))) continue;
    const s = (rnd() * 2 - 1) * reach;
    const part = s * px + 0.5;
    if (d < 20 && part > home.edge - 0.02) continue;
    const x = home.pos[0] - sin * d + cos * s * d;
    const z = home.pos[2] - cos * d - sin * s * d;
    if (Math.abs(x) > DECK.half - 1.5 || z < ROOF[2] + 4.5) continue;
    // nobody stands inside somebody else, least of all right in front of the camera
    const [cx, cz, room] = [Math.round(x), Math.round(z), d < 24 ? 0.95 : 0.6];
    const beside = [-1, 0, 1].some((i) => [-1, 0, 1].some((j) => taken.get(`${cx + i},${cz + j}`)?.some(([a, b]) => Math.hypot(a - x, b - z) < room)));
    if (beside) continue;
    const cell = `${cx},${cz}`;
    taken.set(cell, [...(taken.get(cell) ?? []), [x, z]]);
    out.push({ d, at: [x, ROOF[1], z] });
  }
  return new Float32Array(out.sort((a, b) => b.d - a.d).flatMap((o) => o.at));
}

/** Behind them the roof is full to its edge. Nobody can be told apart there, so these are only lights. */
function sea(width: number, height: number, full: boolean) {
  const home = farewell(width, height, NAME_ROW);
  const rnd = seeded(77);
  const reach = (0.6 * width) / (height * 0.728);
  const [sin, cos] = [Math.sin(home.turn), Math.cos(home.turn)];
  const count = Math.round((full ? 2400 : 900) * Math.min(1, reach / 0.62));
  const out: number[] = [];
  for (let tries = 0; out.length < count * 3 && tries < count * 20; tries++) {
    const d = 36 + 64 * Math.sqrt(rnd());
    const s = (rnd() * 2 - 1) * reach;
    const x = home.pos[0] - sin * d + cos * s * d;
    const z = home.pos[2] - cos * d - sin * s * d;
    if (Math.abs(x) < DECK.half - 1.5 && z > ROOF[2] + 4.5) out.push(x, ROOF[1] - rnd() * 0.25, z);
  }
  return new Float32Array(out);
}
function Audience({ full }: { full: boolean }) {
  const { width, height } = useThree((s) => s.size);
  const at = useMemo(() => audience(width, height, full), [width, height, full]);
  const lights = useMemo(() => sea(width, height, full), [width, height, full]);
  return (
    <Crowd
      at={at}
      sea={lights}
      from={RETURN}
      to={STOP_COUNT}
      mirror={full}
      mood={() => {
        const burn = S.uBurn.value;
        const roar = easeOut(env.bow / 1.5, 2) * here();
        return { up: 0.5 * burn + 0.5 * roar, fire: [frame.home?.halo[0] ?? 0, ROOF[1] + 10, ROOF[2]], glow: burn * (1 + 0.6 * roar), show: 1, quiet: frame.home?.quiet };
      }}
    />
  );
}

/** Scene 1: the ring, the outline, the name, and you. And the last one, on the same roof: the name on fire, a crowd, and you. */
export function Hero({ full }: { full: boolean }) {
  const field = useNameField(full);
  return (
    <>
      <Stage />
      <OnRoof>
        <Name field={field} full={full} />
        <Deck field={field} />
        <Mist />
        <Portrait />
        <Embers count={full ? 260 : 110} />
      </OnRoof>
      <Act from={-1} to={TITLE_END}>
        <Bursts each={full ? 46 : 20} />
      </Act>
      <Audience full={full} />
    </>
  );
}
