'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { COMMON, NOISE, SUMS } from '@/lib/glsl';
import type { V3 } from '@/lib/places';
import { env, Q, seeded, U } from '@/lib/world';
import { Act, useAct } from './Act';

/* ------------------------------------------------------------------ */
/* A crowd at night, as far as the light behind it lets you see it:     */
/* dark heads and shoulders with a thin bright edge, and small lights   */
/* held up over them. One card per person, one point per light          */
/* ------------------------------------------------------------------ */

/** The card one person is drawn on, in metres. */
const CARD = { w: 1.24, h: 2.3 };
/** Part of the crowd that holds up a light. */
const LIGHTS = 0.58;

/** The same for the person and for the light in the hand. */
const POSE = /* glsl */ `
attribute vec3 aAt; attribute vec4 aSeed;  /* aSeed: height, kind, phase, moment the arm goes up */
uniform float uTime, uUp, uFlip; uniform vec2 uQuiet;
float tallness(){ return .90 + .17 * aSeed.x; }
float side(){ return aSeed.z > .5 ? 1. : -1.; }
float raised(){ return step(aSeed.y, ${LIGHTS.toFixed(2)}) * smoothstep(aSeed.w * .8, aSeed.w * .8 + .2, uUp); }
/* everybody sways a little, neighbours nearly together */
float sway(){ return sin(uTime * 1.15 + aAt.x * .13 + aAt.z * .07 + aSeed.z * 1.6); }
vec2 hand(float up){ return mix(vec2(.27, .95), vec2(.21 + .05 * aSeed.x, 1.93), up) + vec2(sway() * .07 * up, 0.); }
/* 1 where the words of the page are */
float quiet(vec4 clip){
  vec2 s = clip.xy / clip.w * vec2(.5, -.5) + .5;
  return smoothstep(uQuiet.x + .09, uQuiet.x - .02, s.x) * smoothstep(uQuiet.y - .05, uQuiet.y + .03, s.y);
}
`;

const bodyVert = /* glsl */ `
${POSE}
centroid varying vec2 vQ; flat varying vec2 vHand; flat varying vec4 vKind; centroid varying float vHush; centroid varying vec3 vW;
void main(){
  float up = raised(), s = side(), tall = tallness();
  vec2 p = vec2(position.x * ${CARD.w.toFixed(2)}, (position.y + .5) * ${CARD.h.toFixed(2)});
  vQ = vec2(p.x * s, p.y); vHand = hand(up); vKind = vec4(aSeed.xyz, up);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec4 w = vec4(aAt + right * (p.x + sway() * .022 * p.y) * tall + vec3(0., p.y * tall * uFlip, 0.), 1.);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
  vHush = quiet(projectionMatrix * viewMatrix * vec4(aAt + vec3(0., 1.5, 0.), 1.));
}`;

const bodyFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform vec3 uFire, uTint; uniform float uGlow, uShow, uFlip;
centroid varying vec2 vQ; flat varying vec2 vHand; flat varying vec4 vKind; centroid varying float vHush; centroid varying vec3 vW;
float limb(vec2 p, vec2 a, vec2 b, float r){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - r; }
/* metres to the outline of somebody seen from behind; less than 0 inside */
float person(vec2 p){
  float x = abs(p.x), d;
  vec2 h = p - vec2(.012 * sin(vKind.z * 40.), 1.585);
  d = length(h * vec2(1.16, .96)) - .117;
  if (vKind.x < .34) d = min(d, limb(p, vec2(0., 1.60), vec2(0., 1.40), .118));             /* long hair */
  else if (vKind.x < .44) d = min(d, length(p - vec2(0., 1.735)) - .058);                   /* a knot of it */
  d = min(d, max(x - .056, abs(p.y - 1.42) - .09));
  /* sloping shoulders, arms along the body, hips and two legs */
  d = min(d, limb(vec2(x, p.y), vec2(0., 1.385), vec2(.150 + .02 * vKind.y, 1.325), .078));
  d = min(d, limb(vec2(x, p.y), vec2(.06, 1.28), vec2(.055, .86), .135));
  d = min(d, limb(vec2(x, p.y), vec2(.085, .86), vec2(.095, .06), .072));
  if (vKind.w < .5 || p.x < 0.) d = min(d, limb(vec2(x, p.y), vec2(.205, 1.30), vec2(.245, .82), .046));
  if (vKind.w > .01) {
    vec2 joint = mix(vec2(.25, 1.08), vec2(.315, 1.49), vKind.w);
    d = min(d, min(limb(p, vec2(.185, 1.32), joint, .050), limb(p, joint, vHand, .037)));
    vec2 b = abs(p - vHand - vec2(0., .055)) - vec2(.030, .062); d = min(d, max(b.x, b.y));
  }
  return d;
}
void main(){
  float d = person(vQ), px = fwidth(vQ.y) * .75;
  float away = distance(vW, cameraPosition), soft = max(px, .034 * smoothstep(16., 4., away));   /* the nearest are out of focus */
  float a = smoothstep(soft, -soft, d) * uShow;
  /* on a wet floor: only the dark of them, and less the higher up it is */
  if (uFlip < 0.) a *= .62 * (1. - vQ.y * .42);
  if (a < .01) discard;
  if (uFlip < 0.) { gl_FragColor = vec4(VOID * .35, a); return; }
  /* the light is behind them. It catches hair, shoulders and raised arms from above, on the side it comes from, and nothing else */
  vec2 slope = vec2(person(vQ + vec2(.015, 0.)) - d, person(vQ + vec2(0., .015)) - d) / .015;
  vec3 to = uFire - vW; float near = exp(-length(to.xz) * .020);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  float lean = clamp(dot(to, right) / 60., -.5, .5) * (vKind.z > .5 ? 1. : -1.);
  float w = .008 + soft * .8;
  float edge = exp(min(d + soft * .6, 0.) / w) * sq(max(dot(slope, normalize(vec2(lean * .8, 1.))), 0.)) * min(1., .014 / w);
  vec3 c = VOID * .35 + uTint * edge * near * uGlow * 1.6 * (1. - .95 * vHush);
  gl_FragColor = vec4(c, a);
}`;

const lightVert = /* glsl */ `
${POSE}
uniform float uScale;
centroid varying float vA; centroid varying float vCore; flat varying float vTint;
void main(){
  float up = raised(), tall = tallness();
  vec2 h = hand(up) + vec2(sway() * .04, .07);
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec4 m = viewMatrix * vec4(aAt + right * h.x * side() * tall + vec3(0., h.y * tall * uFlip, 0.), 1.);
  gl_Position = projectionMatrix * m;
  float size = uScale * .62 / -m.z;
  gl_PointSize = clamp(size, 5., 46.);
  vCore = clamp(size * .045, .6, 1.9) / gl_PointSize;
  /* each one breathes on its own: never a flicker, never all together */
  vA = smoothstep(.5, 1., up) * (.80 + .20 * sin(uTime * (.5 + aSeed.x) + aSeed.z * 60.)) * mix(1., .55, smoothstep(30., 95., -m.z)) * (1. - quiet(gl_Position)) * (uFlip < 0. ? .30 : 1.);
  vTint = aSeed.x;
}`;

const lightFrag = /* glsl */ `
${SUMS}
uniform float uShow, uBright;
centroid varying float vA; centroid varying float vCore; flat varying float vTint;
void main(){
  float d = length(gl_PointCoord - .5);
  float core = smoothstep(vCore * 1.9, vCore * .7, d), halo = pw(1. - d * 2., 3.);
  gl_FragColor = vec4((mix(vec3(.78, .60, 1.), vec3(1., .97, 1.), vTint) * core * 2.6 + mix(vec3(.30, .03, 1.), vec3(.50, .115, 1.), vTint) * halo * .95) * vA * uShow * uBright, 1.);
}`;

export interface Mood {
  /** 0..1: how many of them hold up their light. */
  up: number;
  /** The light behind them: where it is, and how bright it falls on their edges. */
  fire: V3;
  glow: number;
  /** Its colour. */
  tint?: THREE.Color;
  /** 0..1, all of it. */
  show: number;
  bright?: number;
  /** Where the words are: right edge and top edge, as parts of the window. */
  quiet?: [number, number];
}

/** Fire on black hair and wet shoulders: violet, unless a scene says otherwise. */
const VIOLET = new THREE.Color(0.82, 0.44, 1.3);

interface Props {
  /** x, y and z of everybody's feet, the furthest first. */
  at: Float32Array;
  /** The same for those too far away to be seen: only their lights are drawn. */
  sea?: Float32Array;
  from: number;
  to: number;
  /** They stand on a wet floor. */
  mirror?: boolean;
  mood: () => Mood;
}

export function Crowd({ at, sea, from, to, mirror = false, mood }: Props) {
  const wet = useRef<THREE.Group>(null);
  const { body, lights, dark, bright, under, below, u, seen } = useMemo(() => {
    const rnd = seeded(5150);
    const n = at.length / 3;
    const card = new THREE.PlaneGeometry(1, 1);
    const seed = new Float32Array(n * 4).map(() => rnd());
    const g = new THREE.InstancedBufferGeometry();
    g.index = card.index;
    g.setAttribute('position', card.getAttribute('position'));
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 3));
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n;
    // only those who hold one
    const who = Array.from({ length: n }, (_, i) => i).filter((i) => seed[i * 4 + 1] <= LIGHTS);
    const p = new THREE.BufferGeometry();
    const far = Array.from(sea ?? []);
    const spots = new THREE.BufferAttribute(new Float32Array([...who.flatMap((i) => [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]]), ...far]), 3);
    p.setAttribute('position', spots);
    p.setAttribute('aAt', spots);
    p.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array([...who.flatMap((i) => Array.from(seed.subarray(i * 4, i * 4 + 4))), ...Array.from({ length: (far.length / 3) * 4 }, (_, i) => rnd() * (i % 4 === 1 ? LIGHTS : 1))]), 4));
    const own = {
      uUp: { value: 0 },
      uFire: { value: new THREE.Vector3() },
      uGlow: { value: 0 },
      uShow: { value: 0 },
      uBright: { value: 1 },
      uQuiet: { value: new THREE.Vector2(-1, 2) },
      uScale: { value: 1000 },
      uTint: { value: VIOLET.clone() },
      uFlip: { value: 1 },
    };
    const upside = { ...own, uFlip: { value: -1 }, uShow: { value: 0 } };
    // the picture keeps its alpha: only the portrait may change it, see Effects.tsx
    const keep = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
    const person = { vertexShader: bodyVert, fragmentShader: bodyFrag, ...keep, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const light = { vertexShader: lightVert, fragmentShader: lightFrag, ...keep, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
    return {
      body: g,
      lights: p,
      dark: new THREE.ShaderMaterial({ ...person, uniforms: { ...U, ...own } }),
      bright: new THREE.ShaderMaterial({ ...light, uniforms: { ...U, ...own } }),
      // the same crowd upside down, seen in the floor
      under: new THREE.ShaderMaterial({ ...person, uniforms: { ...U, ...upside }, depthTest: false }),
      below: new THREE.ShaderMaterial({ ...light, uniforms: { ...U, ...upside }, depthTest: false }),
      u: own,
      seen: upside.uShow,
    };
  }, [at, sea]);
  useEffect(() => () => [body, lights, dark, bright, under, below].forEach((x) => x.dispose()), [body, lights, dark, bright, under, below]);
  useAct(from, to, ({ size, viewport, camera }) => {
    const m = mood();
    u.uUp.value = m.up;
    u.uFire.value.set(...m.fire);
    u.uGlow.value = m.glow;
    u.uShow.value = m.show;
    // the mirrors go first when a machine is too slow
    seen.value = m.show * Q.uWet.value;
    if (wet.current) wet.current.visible = env.warm || seen.value > 0.01;
    u.uBright.value = m.bright ?? 1;
    if (m.quiet) u.uQuiet.value.set(...m.quiet);
    u.uTint.value.copy(m.tint ?? VIOLET);
    u.uScale.value = (size.height * viewport.dpr) / (2 * Math.tan(((camera as THREE.PerspectiveCamera).fov * Math.PI) / 360));
  });
  return (
    <Act from={from} to={to}>
      {mirror && (
        <group ref={wet}>
          <mesh geometry={body} material={under} frustumCulled={false} renderOrder={4} />
          <points geometry={lights} material={below} frustumCulled={false} renderOrder={5} />
        </group>
      )}
      <mesh geometry={body} material={dark} frustumCulled={false} renderOrder={6} />
      <points geometry={lights} material={bright} frustumCulled={false} renderOrder={7} />
    </Act>
  );
}
