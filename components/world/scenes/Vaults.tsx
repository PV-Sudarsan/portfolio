'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { site } from '@/content/site';
import { cue } from '@/lib/audio';
import { COMMON, NOISE } from '@/lib/glsl';
import { letters, type Width } from '@/lib/glyphs';
import { WALL_Z } from '@/lib/places';
import { clamp01, easeInOut, env, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';

/* ------------------------------------------------------------------ */
/* Measures, in metres. The wall stands on z = 0 of its own group,      */
/* its front toward +Z                                                  */
/* ------------------------------------------------------------------ */

const DOORS = [-27, 0, 27];
export const DOOR_Y = 13;
const HALF = 75; // half the width of the wall
const TOP = 46;
const THICK = 5;
/** Radius of the way through. */
export const HOLE = 7.6;
/** The hinge pin, seen from the middle of its door. */
export const PIN = { x: -11.3, z: 2.6 };
const PUSH = 2.3; // the door comes straight out this far before it can swing
const SWING = 1.78; // and then turns by this much
const BOLTS = 12;

/** The wall comes out of the ground just after the checkpoint. */
const RISE = [8.06, 8.44];
/** When each door starts to lock. */
const LOCK = [8.45, 8.58, 8.71];
const OPEN = 9.1;
const FROM = 8.04;
const TO = 9.78;

/**
 * The middle door, for the light in the hall: how far it has come out, in metres, how far it has swung, in radians,
 * and the glare that floods out of it until the eye gets used to it.
 */
export const GATE = { uPush: { value: 0 }, uSwing: { value: 0 }, uGlare: { value: 0 } };

/** Shared by every shader of the wall, and written once per frame by Vaults. */
const S = {
  uGlare: GATE.uGlare,
  /** Light in the grooves of each door: 0 is dim, 1 is locked. */
  uHeat: { value: new THREE.Vector3() },
  /** How much of the middle door is open, 0..1. */
  uOpen: { value: 0 },
  /** Takes a point in the world to a point on its door, wherever the door has swung. */
  uLeaf: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] },
  /** Metres of wall still under the ground. */
  uSunk: { value: 0 },
};

/* ------------------------------------------------------------------ */
/* The workshop: solids with cut edges, turned bodies, welding          */
/* ------------------------------------------------------------------ */

type P3 = [number, number, number];

/** What a surface is made of. Every part of a door carries this number to the shader. */
const TURNED = 0;
const CAST = 1;
const POLISHED = 2;

/** A box with its edges cut off, so that every edge catches the light. */
export function block(w: number, h: number, d: number, cut = 0.08): THREE.BufferGeometry {
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const c = Math.min(cut, x * 0.6, y * 0.6, z * 0.6);
  const pos: number[] = [];
  const on = (sx: number, sy: number, sz: number, side: number): P3 => [sx * (side === 0 ? x : x - c), sy * (side === 1 ? y : y - c), sz * (side === 2 ? z : z - c)];
  const poly = (...p: P3[]) => {
    const [a, b, e] = p;
    const n = [(b[1] - a[1]) * (e[2] - a[2]) - (b[2] - a[2]) * (e[1] - a[1]), (b[2] - a[2]) * (e[0] - a[0]) - (b[0] - a[0]) * (e[2] - a[2]), (b[0] - a[0]) * (e[1] - a[1]) - (b[1] - a[1]) * (e[0] - a[0])];
    const flip = n[0] * a[0] + n[1] * a[1] + n[2] * a[2] < 0;
    for (let i = 1; i < p.length - 1; i++) pos.push(...a, ...(flip ? p[i + 1] : p[i]), ...(flip ? p[i] : p[i + 1]));
  };
  for (const s of [-1, 1]) {
    poly(on(s, -1, -1, 0), on(s, 1, -1, 0), on(s, 1, 1, 0), on(s, -1, 1, 0));
    poly(on(-1, s, -1, 1), on(1, s, -1, 1), on(1, s, 1, 1), on(-1, s, 1, 1));
    poly(on(-1, -1, s, 2), on(1, -1, s, 2), on(1, 1, s, 2), on(-1, 1, s, 2));
    for (const r of [-1, 1]) {
      poly(on(s, r, -1, 0), on(s, r, -1, 1), on(s, r, 1, 1), on(s, r, 1, 0));
      poly(on(-1, s, r, 1), on(-1, s, r, 2), on(1, s, r, 2), on(1, s, r, 1));
      poly(on(s, -1, r, 0), on(s, -1, r, 2), on(s, 1, r, 2), on(s, 1, r, 0));
      for (const q of [-1, 1]) poly(on(s, r, q, 0), on(s, r, q, 1), on(s, r, q, 2));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Cut edges on big machines, plain boxes on phones. */
const solids = (full: boolean) => (full ? block : (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d) as THREE.BufferGeometry);

/** A body turned on a lathe around Z with hard edges. The profile is [radius, z]; going outward it faces +Z. */
export function turned(profile: [number, number][], segs: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [r0, z0] = profile[i];
    const [r1, z1] = profile[i + 1];
    const l = Math.hypot(r1 - r0, z1 - z0);
    const nr = (z0 - z1) / l;
    const nz = (r1 - r0) / l;
    const base = pos.length / 3;
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pos.push(r0 * c, r0 * s, z0, r1 * c, r1 * s, z1);
      nor.push(nr * c, nr * s, nz, nr * c, nr * s, nz);
      const k = base + j * 2;
      if (j < segs) idx.push(k, k + 1, k + 3, k, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Puts a part in place: turned around Z first, then moved. */
export function put(g: THREE.BufferGeometry, x: number, y: number, z: number, turn = 0): THREE.BufferGeometry {
  if (turn) g.rotateZ(turn);
  return g.translate(x, y, z);
}

/** Marks what a part is made of. */
export function made(kind: number, g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.setAttribute('aKind', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(kind), 1));
  return g;
}

/** Gives a part a number of its own, for bodies whose parts move by themselves. All parts of the body need one. */
export function part(n: number, g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(n), 1));
  return g;
}

/** Joins parts into one body, so the whole thing is one draw call. */
export function weld(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (!g.getAttribute('aKind')) made(0, g);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'aKind', 'aPart'].includes(k)) g.deleteAttribute(k);
    return g;
  });
  const out = mergeGeometries(flat);
  parts.forEach((p) => p.dispose());
  flat.forEach((p) => p.dispose());
  return out;
}

const around = <T,>(n: number, fn: (angle: number, i: number) => T, start = 0): T[] => Array.from({ length: n }, (_, i) => fn(start + (i / n) * Math.PI * 2, i));

/** A part that sits on a circle, facing outward along its own X. */
const orbit = (g: THREE.BufferGeometry, r: number, z: number, a: number) => g.translate(r, 0, z).rotateZ(a);

/* ------------------------------------------------------------------ */
/* Parts of a door. The middle of the door is the origin                */
/* ------------------------------------------------------------------ */

const FIRST = Math.PI / BOLTS; // bolts sit between the points of the clock

/** One lock ring: heavy segments with a slot between each two. */
function lockRing(r0: number, r1: number, z0: number, z1: number, n: number, gap: number, full: boolean) {
  const cut = full ? 0.06 : 0;
  const steps = Math.round((full ? 96 : 60) / n);
  const half = (r: number) => Math.asin(gap / 2 / r);
  const span = (Math.PI * 2) / n;
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = half(r1) + (i / steps) * (span - 2 * half(r1));
    pts.push(new THREE.Vector2(Math.cos(a) * r1, Math.sin(a) * r1));
  }
  for (let i = steps; i >= 0; i--) {
    const a = half(r0) + (i / steps) * (span - 2 * half(r0));
    pts.push(new THREE.Vector2(Math.cos(a) * r0, Math.sin(a) * r0));
  }
  const shape = new THREE.Shape(pts);
  const mid = (r0 + r1) / 2;
  const parts: THREE.BufferGeometry[] = [];
  around(n, (a) => {
    const seg = new THREE.ExtrudeGeometry(shape, { depth: z1 - z0 - cut * 2, bevelEnabled: full, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut, bevelSegments: 1 });
    parts.push(made(TURNED, seg.translate(0, 0, z0 + cut).rotateZ(a + FIRST)));
    // two bolt heads hold every segment down
    for (const k of [0.22, 0.78]) parts.push(made(POLISHED, orbit(new THREE.CylinderGeometry(0.15, 0.17, 0.14, 6).rotateX(Math.PI / 2), mid, z1 + 0.05, a + FIRST + span * k)));
  });
  return weld(parts);
}

/** The ring in the wall, with the stepped throat behind it and the keepers the bolts shoot into. */
function frameParts(segs: number, full: boolean) {
  const solid = solids(full);
  const parts = [
    made(
      TURNED,
      turned(
        [
          [HOLE, -THICK - 0.4],
          [HOLE, -3.5],
          [8.15, -3.5],
          [8.15, -2.3],
          [8.7, -2.3],
          [8.7, -1.1],
          [9.3, -1.1],
          [9.3, 1.12],
          [9.38, 1.2],
          [11.0, 1.2],
          [11.12, 1.08],
          [11.12, 0.62],
          [11.6, 0.5],
          [11.75, 0.1],
          [11.75, -0.2],
        ],
        segs,
      ),
    ),
  ];
  around(
    BOLTS,
    (a) => {
      parts.push(made(CAST, orbit(solid(1.25, 1.9, 1.55, 0.16), 10.22, 1.9, a)));
      parts.push(made(CAST, orbit(solid(0.5, 2.3, 0.6, 0.12), 10.75, 1.4, a)));
      for (const s of [-1, 1]) parts.push(made(POLISHED, orbit(new THREE.CylinderGeometry(0.2, 0.22, 0.2, 6).rotateX(Math.PI / 2), 10.3, 1.28, a + s * 0.137)));
    },
    FIRST,
  );
  // the two sockets the hinge slides out of
  for (const s of [-1, 1]) parts.push(made(CAST, put(block(2.5, 2.3, 2.2, 0.18), PIN.x, s * 7.4, 0.9)));
  return weld(parts);
}

/** The door itself: a stepped plug five metres deep. Rings, bolts and wheel are fitted to it. */
function plugParts(segs: number, full: boolean) {
  const solid = solids(full);
  const parts = [
    made(
      TURNED,
      turned(
        [
          [7.5, 0.8],
          [7.5, 1.08],
          [7.57, 1.15],
          [8.98, 1.15],
          [9.08, 1.05],
          [9.08, -1],
          [8.5, -1],
          [8.5, -2.2],
          [7.95, -2.2],
          [7.95, -3.4],
          [7.4, -3.4],
          [7.4, -4.2],
          [7.3, -4.3],
          [6.7, -4.3],
          [6.6, -4.2],
          [6.6, -3.9],
          [2.4, -3.9],
          [2.4, -4.5],
          [2.3, -4.6],
          [0.01, -4.6],
        ],
        segs,
      ),
    ),
    // the boss under the wheel
    made(
      TURNED,
      turned(
        [
          [0.01, 2.9],
          [1.05, 2.9],
          [1.15, 2.8],
          [1.15, 2.5],
          [2.75, 2.28],
          [3.15, 2.08],
          [3.25, 1.98],
          [3.25, 1.5],
        ],
        segs,
      ),
    ),
  ];
  around(
    BOLTS,
    (a) => {
      parts.push(made(CAST, orbit(solid(0.42, 1.5, 1.3, 0.12), 7.93, 1.7, a)));
      parts.push(made(CAST, orbit(solid(0.42, 1.5, 1.3, 0.12), 8.74, 1.7, a)));
    },
    FIRST,
  );
  // two arms carry it to the hinge
  for (const s of [-1, 1]) {
    parts.push(made(CAST, put(block(5.3, 1.75, 1.35, 0.2), PIN.x + 2.45, s * 4.7, 1.98)));
    parts.push(made(CAST, put(block(2.2, 2.5, 0.5, 0.16), -6.95, s * 4.7, 1.42)));
    parts.push(made(CAST, new THREE.CylinderGeometry(1.32, 1.32, 1.9, 20).translate(PIN.x, s * 4.7, PIN.z)));
  }
  return weld(parts);
}

/** The works on the inner side, which only the open door shows: rods that drive the bolts, a pinion on each, and a toothed ring. */
function innerParts(full: boolean) {
  const solid = solids(full);
  const parts: THREE.BufferGeometry[] = [];
  around(
    BOLTS,
    (a) => {
      parts.push(made(POLISHED, orbit(new THREE.CylinderGeometry(0.2, 0.2, 4.3, 8).rotateZ(Math.PI / 2), 4.5, -4.25, a)));
      parts.push(made(CAST, orbit(solid(0.6, 0.8, 0.7, 0.1), 6.2, -4.15, a)));
      parts.push(made(CAST, orbit(solid(0.9, 1.15, 0.55, 0.1), 3.95, -4.35, a)));
      parts.push(made(POLISHED, orbit(new THREE.CylinderGeometry(0.34, 0.34, 0.3, 10).rotateX(Math.PI / 2), 3.95, -4.7, a)));
      parts.push(made(CAST, orbit(solid(2.9, 0.34, 0.5, 0.08), 5, -4, a + FIRST)));
    },
    FIRST,
  );
  around(48, (a) => parts.push(made(CAST, orbit(solid(0.34, 0.2, 0.42, 0.05), 3.05, -4.05, a))));
  return weld(parts);
}

/** The hinge pin, and the two rams that push it out of the wall. */
function hingeParts() {
  const parts = [made(POLISHED, new THREE.CylinderGeometry(1, 1, 14.4, 24).translate(PIN.x, 0, PIN.z))];
  for (const y of [-6.4, -2.9, 0, 2.9, 6.4]) parts.push(made(CAST, new THREE.CylinderGeometry(1.2, 1.2, y ? 0.8 : 2.6, 20).translate(PIN.x, y, PIN.z)));
  for (const s of [-1, 1]) {
    parts.push(made(CAST, put(block(2.3, 1.5, 2.1, 0.2), PIN.x, s * 7.4, PIN.z)));
    parts.push(made(POLISHED, new THREE.CylinderGeometry(0.5, 0.5, 5, 16).rotateX(Math.PI / 2).translate(PIN.x, s * 7.4, PIN.z - 2.6)));
  }
  return weld(parts);
}

function wheelParts(full: boolean) {
  const parts = [
    made(POLISHED, new THREE.TorusGeometry(2.45, 0.2, full ? 12 : 8, full ? 72 : 40).translate(0, 0, 3.75)),
    made(POLISHED, new THREE.CylinderGeometry(0.5, 0.62, 1.4, 20).rotateX(Math.PI / 2).translate(0, 0, 3.4)),
    made(CAST, new THREE.CylinderGeometry(0.72, 0.85, 0.36, 6).rotateX(Math.PI / 2).translate(0, 0, 4.12)),
  ];
  around(5, (a) => {
    parts.push(made(POLISHED, orbit(new THREE.CylinderGeometry(0.15, 0.22, 2, 10).rotateZ(-Math.PI / 2), 1.42, 3.75, a)));
    parts.push(made(POLISHED, orbit(new THREE.CapsuleGeometry(0.2, 0.62, 4, 10).rotateZ(-Math.PI / 2), 3.1, 3.75, a)));
  });
  return weld(parts);
}

const boltParts = (full: boolean) =>
  weld([
    made(
      POLISHED,
      turned(
        [
          [0.01, 1.7],
          [0.3, 1.7],
          [0.44, 1.52],
          [0.44, -1.7],
          [0.01, -1.7],
        ],
        full ? 20 : 12,
      ).rotateY(Math.PI / 2),
    ),
  ]);

/** The surface that glows at the bottom of the grooves and slots. */
const lightParts = (segs: number) =>
  weld([
    turned(
      [
        [3.2, 1.78],
        [4.6, 1.78],
        [4.6, 1.5],
        [5.93, 1.5],
        [5.93, 1.24],
        [7.36, 1.24],
        [7.36, 1.06],
        [7.6, 1.06],
      ],
      segs,
    ),
    turned(
      [
        [9.0, 1.0],
        [9.34, 1.0],
      ],
      segs,
    ),
  ]);

/** The three rings that turn: how far each one is off before the door locks. */
const RINGS = [
  { r: [6.07, 7.33], z: [0.9, 1.4], n: 12, gap: 0.2, off: (75 * Math.PI) / 180 },
  { r: [4.74, 5.9], z: [0.9, 1.66], n: 6, gap: 0.22, off: (-150 * Math.PI) / 180 },
  { r: [3.42, 4.57], z: [0.9, 1.94], n: 6, gap: 0.22, off: (210 * Math.PI) / 180 },
];

/* ------------------------------------------------------------------ */
/* Steel                                                                */
/* ------------------------------------------------------------------ */

const LIGHTS = /* glsl */ `
${NOISE}
${COMMON}
uniform vec3 uHeat; uniform float uOpen, uSunk, uGlare;
/* the circles of light on a door: radius, height */
const vec2 GROOVE[5] = vec2[5](vec2(9.19, 1.05), vec2(7.415, 1.12), vec2(5.985, 1.30), vec2(4.655, 1.56), vec2(3.335, 1.84));
/* light that the grooves throw on a point of the door */
float grooves(vec3 p, vec3 n){
  float r = length(p.xy); vec2 out2 = p.xy / max(r, .01);
  vec2 q = vec2(r, p.z), m = vec2(dot(n.xy, out2), n.z);
  float s = 0.;
  for (int i = 0; i < 5; i++) { vec2 d = GROOVE[i] - q; float l = length(d) + .04; s += max(dot(m, d / l) + .12, 0.) * exp(-l * 1.5) / (.35 + l * 3.); }
  return s;
}
/* the open way in the middle of the wall is a round lamp that faces +Z */
float spill(vec3 w, vec3 n){
  vec3 d = vec3(0., ${DOOR_Y.toFixed(1)}, ${(WALL_Z - 6).toFixed(1)}) - w; float l2 = dot(d, d) + 6.; d /= sqrt(l2);
  float before = smoothstep(-.02, .10, -d.z);
  return before * -d.z * max(dot(n, d) * .85 + .15, 0.) * 78. / (l2 + 40.) * (uOpen + .35 * uGlare) * (1. + 1.6 * uGlare);
}
`;

const STEEL_VERT = /* glsl */ `
#include <common>
attribute float aDoor, aKind;
uniform mat4 uLeaf[3];
centroid varying vec3 vP; centroid varying vec3 vPn; centroid varying vec3 vWp; centroid varying vec3 vWn; centroid varying vec3 vL; centroid varying vec3 vLn; centroid varying vec3 vTan; flat varying float vDoor, vKind;
`;
const STEEL_PLACE = /* glsl */ `
mat4 toWorld = modelMatrix;
#ifdef USE_INSTANCING
toWorld = modelMatrix * instanceMatrix;
#endif
vP = position; vPn = normal; vDoor = aDoor; vKind = aKind;
vWp = (toWorld * vec4(transformed, 1.)).xyz; vWn = mat3(toWorld) * normal;
mat4 leaf = uLeaf[int(aDoor + .5)];
vL = (leaf * vec4(vWp, 1.)).xyz; vLn = mat3(leaf) * vWn;
vTan = mat3(toWorld) * vec3(-position.y, position.x, 1e-3);
`;

interface Steel {
  name: string;
  color?: string;
  metal?: number;
  rough?: number;
  env?: number;
  /** Declarations for the vertex shader. */
  own?: string;
  /** Moves `transformed` before anything else uses it. */
  move?: string;
  /** Declarations and functions. */
  head?: string;
  /** Works on diffuseColor, roughnessFactor and metalnessFactor. */
  surface?: string;
  /** Works on `normal`, in view space. */
  relief?: string;
  /** Adds to totalEmissiveRadiance. */
  glow?: string;
  /** Works on reflectedLight, before it is added up. */
  shade?: string;
  /** Changes geometryNormal for reflections only. */
  bend?: string;
  uniforms?: Record<string, { value: unknown }>;
}

/** Standard metal with our own surface on it, and the same haze as everything else. */
export function steel(o: Steel): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? '#8D83A8', metalness: o.metal ?? 1, roughness: o.rough ?? 0.3, envMapIntensity: o.env ?? 1, fog: false });
  const own = { ...U, ...S, ...o.uniforms };
  m.customProgramCacheKey = () => o.name;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, own);
    s.vertexShader = s.vertexShader.replace('#include <common>', STEEL_VERT + (o.own ?? '')).replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.move ?? ''}\n${STEEL_PLACE}`);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        centroid varying vec3 vP; centroid varying vec3 vPn; centroid varying vec3 vWp; centroid varying vec3 vWn; centroid varying vec3 vL; centroid varying vec3 vLn; centroid varying vec3 vTan; flat varying float vDoor, vKind;
        ${LIGHTS}
        /* a slope from a height map, after Mikkelsen. dh is the height one pixel to the right and one pixel up, minus the height here */
        vec3 carve(vec3 at, vec3 n, vec2 dh){
          vec3 sx = dFdx(at), sy = dFdy(at), a = cross(sy, n), b = cross(n, sx);
          float det = dot(sx, a);
          return normalize(abs(det) * n - sign(det) * (dh.x * a + dh.y * b));
        }
        ${o.head ?? ''}`,
      )
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\nfloat shut = 1.;\n${o.surface ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.relief ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.glow ?? ''}`)
      .replace('#include <lights_fragment_maps>', `${o.bend ?? ''}\n#include <lights_fragment_maps>`)
      .replace(
        '#include <aomap_fragment>',
        `${o.shade ?? ''}
        reflectedLight.directDiffuse *= shut; reflectedLight.directSpecular *= shut; reflectedLight.indirectDiffuse *= shut; reflectedLight.indirectSpecular *= shut;`,
      )
      .replace('#include <fog_fragment>', 'gl_FragColor.rgb = haze(gl_FragColor.rgb, vWp);');
  };
  return m;
}

/** Everything on a door: turned faces with the fan of light that lathe marks give, cast iron, and polished rods. */
const doorSteel = () =>
  steel({
    name: 'vault-door',
    color: '#FFFFFF',
    env: 0.4,
    surface: /* glsl */ `
      float iron = step(.5, vKind) * step(vKind, 1.5), rod = step(1.5, vKind), lathe = 1. - iron - rod;
      float rr = length(vP.xy), fine = fwidth(rr);
      float marks = (vnoise(vec2(rr * 34., 1.7)) - .5) * smoothstep(.8, .2, fine * 34.) + (vnoise(vec2(rr * 7., 5.1)) - .5) * .8 * smoothstep(.8, .2, fine * 7.);
      float worn = fbm(vP.xy * .5 + vP.z * .7 + vDoor * 9.);
      float pit = vnoise(vP.xy * 9. + vP.z * 7.);
      diffuseColor.rgb = lathe * vec3(.24, .21, .31) * (.72 + .56 * worn + marks * .25) + iron * vec3(.050, .043, .072) * (.7 + .6 * worn) + rod * vec3(.62, .57, .74) * (.8 + .4 * worn);
      metalnessFactor = 1. - iron * .25;
      roughnessFactor = clamp(lathe * (.33 + marks * .16 + (worn - .5) * .30) + iron * (.50 + (pit - .5) * .22) + rod * (.17 + (worn - .5) * .22), .10, .9);
      float flat1 = smoothstep(.90, .99, abs(vPn.z)) * lathe;
      shut = mix(1., .14, smoothstep(-3.3, -3.8, vP.z) * step(vPn.z, .5));`,
    bend: /* glsl */ `
      vec3 tang = normalize((viewMatrix * vec4(vTan, 0.)).xyz);
      vec3 fanN = normalize(geometryViewDir - tang * dot(geometryViewDir, tang));
      geometryNormal = normalize(mix(normal, fanN, .72 * flat1));`,
    shade: /* glsl */ `
      #if NUM_POINT_LIGHTS > 0
      vec3 acrossT = normalize(cross(normal, tang) + 1e-4), fan = vec3(0.);
      for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
        vec3 l = pointLights[i].position + vViewPosition; float d2 = dot(l, l); l /= sqrt(d2);
        vec3 h = normalize(l + geometryViewDir); float a = dot(tang, h) / .10, b = dot(acrossT, h) / .60, n = max(dot(normal, h), .01);
        fan += pointLights[i].color / d2 * exp(-(a * a + b * b) / (n * n)) * max(dot(normal, l), 0.);
      }
      reflectedLight.directSpecular += fan * diffuseColor.rgb * .9 * flat1;
      #endif`,
    glow: /* glsl */ `
      float heat = uHeat[int(vDoor + .5)];
      vec3 nl = normalize(vLn);
      float lit = grooves(vL, nl);
      totalEmissiveRadiance += (VIOLET * .16 + (HOT * .75 + PALE * .22) * heat) * lit * (.45 + .55 * diffuseColor.rgb / .3);
      totalEmissiveRadiance += (HOT * .5 + PALE * .6) * spill(vWp, normalize(vWn)) * (.10 + diffuseColor.rgb);`,
  });

/* ------------------------------------------------------------------ */
/* The wall                                                             */
/* ------------------------------------------------------------------ */

/** Armour plates in a plain grid, four to a bay: seams, welded frames, rivets, ribs and louvres, as a height in metres. */
const PLATES = /* glsl */ `
const vec2 PLATE = vec2(6.075, 4.6);
/* metres inside the plate, and its number */
vec4 plateAt(vec2 p){
  float bay = floor((p.x + 13.5) / 27.), x = p.x - bay * 27. + 12.15;
  vec2 k = vec2(floor(x / PLATE.x), floor(p.y / PLATE.y));
  return vec4(vec2(x, p.y) - k * PLATE, k + vec2(bay * 7., 0.));
}
float height(vec2 p){
  vec4 c = plateAt(p); vec2 q = c.xy, e = min(q, PLATE - q); float edge = min(e.x, e.y);
  float kind = h21(c.zw + 3.1);
  float field = smoothstep(.62, .74, edge);
  float h = smoothstep(.03, .14, edge) * .10 - field * .08;
  if (kind > .74) { float k = fract((q.y - .2) / .30); h -= smoothstep(.95, 1.05, edge) * .10 * smoothstep(.0, .8, k) * smoothstep(1., .94, k); }
  else if (kind > .40) h += field * .07 * smoothstep(.16, .08, abs(mod(q.x + PLATE.x * .5, 1.5) - .75)) * step(.9, e.y);
  vec2 rv = (fract(q / .42) - .5) * .42; float rim = step(.14, edge) * step(edge, .56);
  h += .03 * smoothstep(.085, .05, length(rv)) * rim;
  return h;
}
`;

const wallSteel = () =>
  steel({
    name: 'vault-wall',
    color: '#FFFFFF',
    env: 0.16,
    head: PLATES,
    surface: /* glsl */ `
      vec3 an = abs(vPn);
      vec2 at = an.z > .6 ? vP.xy : an.x > .6 ? vP.zy + 40. : vP.xz;
      vec4 cell = plateAt(at); vec2 ed = min(cell.xy, PLATE - cell.xy); float edge = min(ed.x, ed.y);
      float far = smoothstep(.05, .35, fwidth(at.x) + fwidth(at.y));
      float soot = fbm(at * vec2(.22, .07) + 11.), streak = vnoise(vec2(at.x * 2.3, at.y * .16)) * .6 + vnoise(vec2(at.x * 7., at.y * .3)) * .4;
      float seam = 1. - smoothstep(.02, .13, edge);
      diffuseColor.rgb = vec3(.060, .051, .088) * (.40 + .85 * soot) * (.55 + .75 * streak) * (.80 + .3 * h21(cell.zw + 7.));
      metalnessFactor = .72;
      roughnessFactor = clamp(.52 + (soot - .5) * .3 + (streak - .5) * .25, .25, .95);
      shut = (1. - seam * mix(.8, .35, far)) * mix(1., .30, smoothstep(24., 46., vP.y)) * (.35 + .65 * smoothstep(0., 9., vP.y));`,
    relief: /* glsl */ `
      { float h0 = height(at); vec2 dh = vec2(height(at + dFdx(at)), height(at + dFdy(at))) - h0;
        normal = carve(-vViewPosition, normal, dh * (1. - .7 * far)); }`,
    glow: /* glsl */ `
      vec3 e = vec3(0.);
      /* a lamp at the foot of every buttress, grazing up over the plates */
      float col = 13.5 - abs(mod(vP.x + 13.5, 27.) - 13.5);
      float graze = max(dot(normal, normalize((viewMatrix * vec4(0., -.82, .57, 0.)).xyz)), 0.);
      e += (VIOLET * .4 + PALE * .6) * smoothstep(1.5, 1.2, col) * exp(-max(vP.y - 5.5, 0.) * .13) * smoothstep(3., 6., vP.y) * graze * 1.1;
      for (int i = 0; i < 3; i++) {
        vec2 d = vP.xy - vec2(float(i - 1) * 27., ${DOOR_Y.toFixed(1)});
        float ring = max(length(d) - 11.2, 0.);
        e += HOT * uHeat[i] * exp(-ring * .55) * .10;
        vec2 b = max(abs(d - vec2(0., 14.8)) - vec2(i == 1 ? 11. : 5.6, 1.), 0.);
        e += (HOT * .7 + PALE * .3) * uHeat[i] * exp(-length(b) * 1.1) * .55 * step(vP.z, 2.);
      }
      /* working lights along the terrace: the only thing here made for people */
      if (vPn.z > .9 && vP.z > 8.9 && vP.y < 3.4) {
        vec2 k = vec2(mod(vP.x, 4.5) - 2.25, vP.y - 2.55); vec2 px = fwidth(vP.xy) + 1e-3;
        float on = smoothstep(.34 + px.x, .34, abs(k.x)) * smoothstep(.05 + px.y, .05, abs(k.y)) * min(1., .16 / px.y);
        e += (HOT * .5 + PALE) * (on * 9. + .30 * exp(-length(k * vec2(1.4, 1.)) * 1.5) * step(k.y, .0));
      }
      totalEmissiveRadiance += e * (.4 + diffuseColor.rgb * 5.) * (1. - seam * .6);
      totalEmissiveRadiance += (HOT * .5 + PALE * .6) * spill(vWp, normalize(vWn)) * (.05 + diffuseColor.rgb * 2.);`,
  });

/** The profile is [z, y] and is pulled along X. */
function beam(profile: [number, number][], length: number, cut = 0.1) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(profile.map(([z, y]) => new THREE.Vector2(z, y))), {
    depth: length - cut * 2,
    bevelEnabled: true,
    bevelThickness: cut,
    bevelSize: cut,
    bevelOffset: -cut,
    bevelSegments: 1,
  });
  return g.rotateY(-Math.PI / 2).translate(length / 2 - cut, 0, 0);
}

/** Everything that stands still: armour, buttresses, ledges, parapet, and the terrace with its stairs. */
function wallParts(full: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const face = new THREE.Shape([new THREE.Vector2(-HALF, 0), new THREE.Vector2(HALF, 0), new THREE.Vector2(HALF, TOP), new THREE.Vector2(-HALF, TOP)]);
  for (const x of DOORS) face.holes.push(new THREE.Path().absarc(x, DOOR_Y, 9.6, 0, Math.PI * 2, true));
  parts.push(new THREE.ExtrudeGeometry(face, { depth: THICK, bevelEnabled: false, curveSegments: full ? 48 : 28 }).translate(0, 0, -THICK));
  for (let i = -3; i < 3; i++) {
    parts.push(
      beam(
        [
          [-0.2, 0],
          [8, 0],
          [8, 2.6],
          [4.6, 5.4],
          [2.6, 10.5],
          [2.3, 31],
          [3.4, 33.5],
          [3.4, 48.6],
          [2.6, 49.6],
          [-0.2, 49.6],
        ],
        2.7,
        0.16,
      ).translate(i * 27 + 13.5, 0, 0),
    );
  }
  for (let i = -3; i <= 3; i++) {
    const x = i * 27;
    const w = Math.abs(i) === 3 ? 0 : 24.3;
    if (!w) continue;
    // the shelf the name stands on, and the hood over it
    parts.push(put(block(w, 1.1, 2.9, 0.16), x, 25.6, 1.25));
    parts.push(put(block(w, 1, 2.4, 0.16), x, 31.6, 1));
    // upper armour
    for (const k of [-1.5, -0.5, 0.5, 1.5]) parts.push(put(block(5.5, 5.4, 1, 0.22), x + k * 6, 35.4, 0.3), put(block(5.5, 3.6, 0.7, 0.2), x + k * 6, 40.4, 0.2));
    parts.push(put(block(w, 1.3, 2.8, 0.2), x, 43.1, 1.2));
    parts.push(
      beam(
        [
          [-0.4, 43.6],
          [2.2, 43.6],
          [3.1, 44.6],
          [3.1, 46.6],
          [-0.4, 46.6],
        ],
        w,
        0.14,
      ).translate(x, 0, 0),
    );
    // a handrail, so the eye finds out how big all this is
    for (let k = 0; k <= 12; k++) parts.push(new THREE.BoxGeometry(0.09, 1.15, 0.09).translate(x - w / 2 + 0.2 + (k * (w - 0.4)) / 12, 47.15, 2.8));
    for (const y of [47.15, 47.7]) parts.push(new THREE.BoxGeometry(w, 0.08, 0.08).translate(x, y, 2.8));
  }
  for (let k = 0; k <= 74; k++) {
    const x = -HALF + 0.5 + k * 2;
    if (DOORS.every((d) => Math.abs(x - d) > 6.2)) parts.push(new THREE.BoxGeometry(0.08, 1.1, 0.08).translate(x, 3.85, 8.8));
  }
  for (const [a, b] of [
    [-HALF, -33.2],
    [-20.8, -6.2],
    [6.2, 20.8],
    [33.2, HALF],
  ])
    for (const y of [3.9, 4.38]) parts.push(new THREE.BoxGeometry(b - a, 0.07, 0.07).translate((a + b) / 2, y, 8.8));
  // terrace, and a flight of stairs in front of every door
  parts.push(put(block(HALF * 2, 3.3, 9, 0.12), 0, 1.65, 4.6));
  const steps = 18;
  for (const x of DOORS) {
    for (let k = 0; k < steps; k++) {
      const h = 3.3 * (1 - (k + 1) / (steps + 1));
      parts.push(put(new THREE.BoxGeometry(11, h, 0.32), x, h / 2, 9.1 + 0.16 + k * 0.32));
    }
    for (const s of [-1, 1])
      parts.push(
        beam(
          [
            [9, 0],
            [15.6, 0],
            [15.6, 0.5],
            [9, 3.9],
          ],
          0.7,
          0.06,
        ).translate(x + s * 5.9, 0, 0),
      );
  }
  return weld(parts);
}

/* ------------------------------------------------------------------ */
/* The names                                                            */
/* ------------------------------------------------------------------ */

const CAP = 2.7;
const NAME_Y = 26.12;
const FACE: Width[] = ['mid', 'tower', 'mid'];

/** The name of each door, standing on its shelf. */
function nameParts(full: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const doors: number[] = [];
  site.guard.vaults.doors.forEach((text, i) => {
    const l = letters(text, { width: FACE[i], depth: 0.42, bevel: 0.03, tracking: 0.07, curves: full ? 6 : 3 });
    l.letters.forEach((c) => {
      const g = c.geometry.scale(CAP, CAP, CAP).translate(DOORS[i] + (c.x - l.width / 2) * CAP, NAME_Y, 3);
      doors.push(...new Array<number>(g.getAttribute('position').count).fill(i));
      parts.push(g);
    });
  });
  const out = weld(parts);
  out.setAttribute('aDoor', new THREE.Float32BufferAttribute(doors, 1));
  return out;
}

const nameSteel = () =>
  steel({
    name: 'vault-name',
    color: '#8A80A8',
    metal: 0.7,
    rough: 0.5,
    glow: /* glsl */ `
      float heat = uHeat[int(vDoor + .5)];
      float front = smoothstep(.9, .98, vPn.z);
      float up = (vP.y - ${NAME_Y.toFixed(2)}) / ${CAP.toFixed(1)};
      totalEmissiveRadiance += mix(VIOLET * .10, PALE * (.50 + .16 * up), heat) * front;
      totalEmissiveRadiance += mix(VIOLET * .05, HOT * .55, heat) * (1. - front);`,
  });

/** Somebody in a long coat, 1.8 m tall, so the eye can measure the doors. Stands on the origin, seen from behind. */
function guardParts() {
  const round = (pts: [number, number][], n = 12) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
  const parts: THREE.BufferGeometry[] = [
    round([[0.27, 0.5], [0.25, 0.75], [0.205, 1.05], [0.225, 1.3], [0.215, 1.42], [0.13, 1.5], [0.075, 1.54], [0.06, 1.6]], 16).scale(1, 1, 0.68),
    new THREE.SphereGeometry(0.105, 12, 10).scale(0.92, 1.22, 1.05).translate(0, 1.68, 0),
  ];
  for (const s of [-1, 1]) {
    parts.push(new THREE.CylinderGeometry(0.095, 0.065, 0.8, 8).rotateZ(s * 0.09).translate(s * 0.13, 0.42, 0));
    parts.push(put(block(0.11, 0.09, 0.28, 0.02), s * 0.17, 0.045, -0.04));
    parts.push(new THREE.CapsuleGeometry(0.062, 0.52, 3, 8).rotateZ(s * 0.13).translate(s * 0.275, 1.13, -0.03));
  }
  return weld(parts);
}

const guardCloth = () =>
  steel({
    name: 'vault-guard',
    color: '#0A0810',
    metal: 0,
    rough: 0.8,
    env: 0.3,
    glow: /* glsl */ `
      /* light of the door runs around the edges */
      float rimN = 1. - abs(dot(normalize(vViewPosition), normal));
      totalEmissiveRadiance += (HOT * .6 + PALE * .3) * rimN * rimN * rimN * (.12 + .5 * uHeat.z) + (HOT * .5 + PALE * .6) * spill(vWp, normalize(vWn)) * .4;`,
  });

/* ------------------------------------------------------------------ */
/* The light in the grooves                                             */
/* ------------------------------------------------------------------ */

const lightVert = /* glsl */ `
attribute float aDoor;
centroid varying vec3 vP; centroid varying vec3 vW; flat varying float vDoor;
void main(){
  vP = position; vDoor = aDoor;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const lightFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform vec3 uHeat;
centroid varying vec3 vP; centroid varying vec3 vW; flat varying float vDoor;
void main(){
  float heat = uHeat[int(vDoor + .5)];
  float r = length(vP.xy);
  float pulse = .88 + .12 * sin(uTime * 1.6 - r * 1.1 + vDoor * 2.);
  vec3 c = mix(VIOLET * .22, HOT * .9 + PALE * 1.5, heat) * pulse;
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

/* ------------------------------------------------------------------ */
/* Around the wall: what the wet ground mirrors, and the eclipse behind */
/* ------------------------------------------------------------------ */

const plainVert = /* glsl */ `
centroid varying vec3 vP; centroid varying vec3 vW;
void main(){
  vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/* The mirror image is worked out, not drawn: every light on the wall is a ring or a bar at a known place. */
const mirrorFrag = /* glsl */ `
${LIGHTS}
centroid varying vec3 vP; centroid varying vec3 vW;
/* what the wall shines with at a point (x, y), blurred by `+"`soft`"+` metres */
vec3 shine(vec2 p, vec2 soft){
  vec3 c = vec3(0.); float s = soft.x;
  for (int i = 0; i < 3; i++) {
    vec2 d = p - vec2(float(i - 1) * 27., ${DOOR_Y.toFixed(1)} - uSunk);
    float r = length(d), k = 0.;
    for (int j = 0; j < 5; j++) { float w = .12 + s; float g = (r - GROOVE[j].x) / w; k += exp(-g * g) * .15 / w; }
    k += exp(-pw(r / 9., 4.)) * .05;
    vec2 b = abs(d - vec2(0., 14.5)) - vec2(i == 1 ? 11.6 : 6.4, 1.35);
    k += .42 * smoothstep(soft.x + .3, -soft.x, b.x) * smoothstep(soft.y + .3, -soft.y, b.y);
    c += (HOT * .8 + PALE * .9) * mix(.07, 1., uHeat[i]) * k;
    if (i == 1) c += (HOT + PALE * .8) * uOpen * smoothstep(8.4 + s, 7. - s, r) * (.4 + 2.6 * uGlare);
  }
  return c;
}
void main(){
  vec3 v = vW - cameraPosition; float dist = length(v); v /= dist;
  float puddle = smoothstep(.42, .60, fbm(vW.xz * .16));
  float near = smoothstep(70., 12., dist);
  vec2 n = vec2(vnoise(vW.xz * vec2(1.1, .5) + 4.), vnoise(vW.xz * vec2(.8, 1.3) + 31.)) - .5 + near * .6 * (vec2(vnoise(vW.xz * vec2(4., 2.) + 9.), vnoise(vW.xz * vec2(2.4, 5.) + 57.)) - .5);
  vec3 r = normalize(vec3(v.x + n.x * .012, -v.y + n.y * .040 * (1.5 - puddle), v.z));
  float go = (${(WALL_Z + 1.4).toFixed(1)} - vW.z) / r.z;
  vec3 hit = vW + r * go;
  /* the terrace stands in the way of the lowest part */
  float ledge = vW.y + r.y * (${(WALL_Z + 9.1).toFixed(1)} - vW.z) / r.z;
  vec2 soft = go * vec2(.005, .010) * (1.8 - puddle) + .05;
  vec3 c = vec3(0.);
  /* wet asphalt pulls every light into a long upright streak */
  for (int k = 0; k < TAPS; k++) { float f = (float(k) + .5) / float(TAPS) * 2. - 1.; c += shine(hit.xy + vec2(0., f * go * .050 * (1.6 - puddle)), soft) * (1. - f * f * .7); }
  c *= 2.6 / float(TAPS) * smoothstep(2.6, 3.8, ledge);
  /* the small lamps on the front of the terrace */
  float way2 = (${(WALL_Z + 9.1).toFixed(1)} - vW.z) / r.z; vec2 low = vW.xy + r.xy * way2; low = vec2(mod(low.x, 4.5) - 2.25, low.y + uSunk - 2.55);
  float tall = .10 + way2 * .022;
  c += (PALE + HOT * .5) * exp(-low.x * low.x / (.14 + way2 * .004)) * exp(-low.y * low.y / (tall * tall)) * .9 / (1. + way2 * .05);
  float fres = .05 + .95 * pw(clamp(1. - abs(v.y), 0., 1.), 5.);
  c *= fres * mix(.30, 1., puddle) * smoothstep(75., 45., vW.z - (${WALL_Z.toFixed(1)})) * smoothstep(88., 60., abs(vW.x));
  /* light that falls on the ground in front of the doors */
  float dz = vW.z - (${(WALL_Z + 9).toFixed(1)});
  c += (HOT * .5 + PALE * .3) * uOpen * exp(-dz * .035) * exp(-pw(abs(vW.x) / (8. + dz * .30), 3.)) * (.08 + .5 * uGlare) * (.6 + .4 * puddle);
  float f = 1. - exp(-pw(dist * uFog, 1.4));
  gl_FragColor = vec4(c * (1. - f), 1.);
}`;

const crownFrag = /* glsl */ `
${NOISE}
${COMMON}
uniform float uSunk;
centroid varying vec3 vP; centroid varying vec3 vW;
void main(){
  float up = max(vP.y - ${(TOP + 1).toFixed(1)}, 0.);
  float a = atan(vP.x, vP.y - 14.);
  float ray = fbm(vec2(a * 5., uTime * .018 + 2.)) * .6 + fbm(vec2(a * 15. + 7., uTime * .03)) * .4;
  float wide = exp(-vP.x * vP.x / 3800.);
  float mist = .55 + .9 * fbm(vP.xy * .05 + vec2(uTime * .02, 0.));
  vec3 c = VIOLET * exp(-up * .060) * smoothstep(.28, .80, ray) * .85 + (HOT * .5 + PALE * .2) * exp(-up * .34) * .75 * mist;
  c *= wide * smoothstep(76., 54., abs(vP.x)) * uSun * (1. - uSunk / 49.) * smoothstep(118., 60., vP.y);
  gl_FragColor = vec4(c, 1.);
}`;

function Air({ full }: { full: boolean }) {
  const kit = useMemo(() => {
    const add = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    return {
      ground: new THREE.PlaneGeometry(190, 68).rotateX(-Math.PI / 2).translate(0, 0.04, 43),
      mirror: new THREE.ShaderMaterial({ vertexShader: plainVert, fragmentShader: mirrorFrag, defines: { TAPS: full ? 7 : 3 }, uniforms: { ...U, ...S }, ...add }),
      sky: new THREE.PlaneGeometry(240, 76).translate(0, 82, -9),
      crown: new THREE.ShaderMaterial({ vertexShader: plainVert, fragmentShader: crownFrag, uniforms: { ...U, ...S }, ...add }),
      // hides what is still under the ground while the wall comes up, because the wet street is see-through
      lid: new THREE.PlaneGeometry(190, 100).rotateX(-Math.PI / 2).translate(0, -0.03, 45),
      unseen: new THREE.MeshBasicMaterial({ colorWrite: false }),
    };
  }, [full]);
  useEffect(() => () => Object.values(kit).forEach((x) => x.dispose()), [kit]);
  const lid = useRef<THREE.Mesh>(null);
  const crown = useRef<THREE.Mesh>(null);
  useAct(FROM, TO, () => {
    if (lid.current) lid.current.visible = env.warm || S.uSunk.value > 0;
    if (crown.current) crown.current.position.y = -S.uSunk.value;
  });
  return (
    <group position={[0, 0, WALL_Z]}>
      <mesh ref={lid} geometry={kit.lid} material={kit.unseen} renderOrder={0.5} />
      <mesh ref={crown} geometry={kit.sky} material={kit.crown} renderOrder={-4} />
      <mesh geometry={kit.ground} material={kit.mirror} renderOrder={2} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* The machine                                                          */
/* ------------------------------------------------------------------ */

/** Gathers speed, then stops dead with a small recoil. */
const snap = (x: number) => {
  const k = clamp01(x);
  return k < 0.86 ? Math.pow(k / 0.86, 2.2) : 1 - 0.018 * Math.sin(((k - 0.86) / 0.14) * Math.PI);
};

interface Pose {
  /** 0 the rings are off, 1 they line up. */
  rings: number;
  /** 0 pulled in, 1 shot home. One number per bolt. */
  bolt: (j: number) => number;
  heat: number;
}

function poseOf(i: number, t: number): Pose {
  const a = LOCK[i];
  const undo = i === 1 ? smooth(OPEN, OPEN + 0.09, t) : 0;
  const rings = snap((t - a) / 0.14) * (1 - (i === 1 ? easeInOut((t - OPEN - 0.02) / 0.12) : 0));
  const home = (j: number) => snap((t - a - 0.13 - j * 0.0055) / 0.022) * (1 - (i === 1 ? smooth(0, 0.03, t - OPEN - j * 0.004) : 0));
  const flash = Math.exp(-Math.abs(t - a - 0.205) * 45) * 0.35;
  return { rings, bolt: home, heat: smooth(a + 0.195, a + 0.205, t) * (1 + flash) * (1 - undo * 0.35) };
}

/** How far the middle door is out of the wall, 0..1, and how far it has swung, 0..1. */
const gateAt = (t: number) => ({ out: easeInOut((t - 9.19) / 0.09), swing: easeInOut((t - 9.24) / 0.27) });

/** Moves the middle door for the shaders. The hall calls this as well, so a jump to any stop finds it right. */
export function moveGate(t: number) {
  const gate = gateAt(t);
  S.uOpen.value = gate.swing;
  GATE.uPush.value = gate.out * PUSH;
  GATE.uSwing.value = gate.swing * SWING;
  GATE.uGlare.value = smooth(9.21, 9.29, t) * (1 - smooth(9.35, 9.47, t));
}

const leaf = [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()];
const tmp = new THREE.Matrix4();
const tmp2 = new THREE.Matrix4();
const doorAttr = (n: number, per = 1) => new THREE.InstancedBufferAttribute(new Float32Array(n * per).map((_, k) => Math.floor(k / per)), 1);

function Doors({ full }: { full: boolean }) {
  const segs = full ? 128 : 64;
  const kit = useMemo(() => {
    const frame = frameParts(segs, full);
    const plug = plugParts(segs, full);
    const inner = innerParts(full);
    const hinge = hingeParts();
    const wheel = wheelParts(full);
    const bolt = boltParts(full);
    const light = lightParts(segs);
    const rings = RINGS.map((r) => lockRing(r.r[0], r.r[1], r.z[0], r.z[1], r.n, r.gap, full));
    for (const g of [frame, plug, hinge, wheel, light, ...rings]) g.setAttribute('aDoor', doorAttr(3));
    bolt.setAttribute('aDoor', doorAttr(3, BOLTS));
    inner.setAttribute('aDoor', new THREE.InstancedBufferAttribute(new Float32Array([1]), 1));
    const metal = doorSteel();
    const glow = new THREE.ShaderMaterial({ vertexShader: lightVert, fragmentShader: lightFrag, uniforms: { ...U, ...S } });
    return { frame, plug, inner, hinge, wheel, bolt, light, rings, metal, glow };
  }, [full, segs]);
  useEffect(
    () => () => {
      [kit.frame, kit.plug, kit.inner, kit.hinge, kit.wheel, kit.bolt, kit.light, ...kit.rings, kit.metal, kit.glow].forEach((x) => x.dispose());
    },
    [kit],
  );

  const frame = useRef<THREE.InstancedMesh>(null);
  const plug = useRef<THREE.InstancedMesh>(null);
  const inner = useRef<THREE.InstancedMesh>(null);
  const hinge = useRef<THREE.InstancedMesh>(null);
  const wheel = useRef<THREE.InstancedMesh>(null);
  const bolt = useRef<THREE.InstancedMesh>(null);
  const light = useRef<THREE.InstancedMesh>(null);
  const rings = useRef<(THREE.InstancedMesh | null)[]>([]);

  useAct(FROM, TO, () => {
    const t = env.t;
    const gate = gateAt(t);
    const all = [frame.current, plug.current, inner.current, hinge.current, wheel.current, bolt.current, light.current, ...rings.current];
    if (all.some((m) => !m)) return;
    for (let i = 0; i < 3; i++) {
      const p = poseOf(i, t);
      S.uHeat.value.setComponent(i, p.heat);
      const out = i === 1 ? gate.out * PUSH : 0;
      const swing = i === 1 ? gate.swing * SWING : 0;
      const at = leaf[i].makeTranslation(DOORS[i], DOOR_Y, 0);
      frame.current!.setMatrixAt(i, at);
      hinge.current!.setMatrixAt(i, tmp.copy(at).multiply(tmp2.makeTranslation(0, 0, out)));
      // out of the wall, then around the pin
      at.multiply(tmp.makeTranslation(PIN.x, 0, PIN.z + out)).multiply(tmp.makeRotationY(-swing)).multiply(tmp.makeTranslation(-PIN.x, 0, -PIN.z));
      plug.current!.setMatrixAt(i, at);
      if (i === 1) inner.current!.setMatrixAt(0, at);
      light.current!.setMatrixAt(i, at);
      RINGS.forEach((r, k) => rings.current[k]!.setMatrixAt(i, tmp.copy(at).multiply(tmp2.makeRotationZ((1 - p.rings) * r.off))));
      wheel.current!.setMatrixAt(i, tmp.copy(at).multiply(tmp2.makeRotationZ((p.rings - 1) * 5.2 + 0.31)));
      for (let j = 0; j < BOLTS; j++) {
        const a = FIRST + (j / BOLTS) * Math.PI * 2;
        const r = 7.35 + p.bolt(j) * 1.4;
        bolt.current!.setMatrixAt(i * BOLTS + j, tmp.copy(at).multiply(tmp2.makeRotationZ(a)).multiply(tmp2.makeTranslation(r, 0, 1.86)));
      }
      // for the shaders: from the world to this door
      S.uLeaf.value[i].makeTranslation(0, -S.uSunk.value, WALL_Z).multiply(at).invert();
    }
    all.forEach((m) => (m!.instanceMatrix.needsUpdate = true));
  });

  return (
    <>
      <instancedMesh ref={frame} args={[kit.frame, kit.metal, 3]} frustumCulled={false} />
      <instancedMesh ref={plug} args={[kit.plug, kit.metal, 3]} frustumCulled={false} />
      <instancedMesh ref={inner} args={[kit.inner, kit.metal, 1]} frustumCulled={false} />
      <instancedMesh ref={hinge} args={[kit.hinge, kit.metal, 3]} frustumCulled={false} />
      <instancedMesh ref={wheel} args={[kit.wheel, kit.metal, 3]} frustumCulled={false} />
      <instancedMesh ref={bolt} args={[kit.bolt, kit.metal, 3 * BOLTS]} frustumCulled={false} />
      <instancedMesh ref={light} args={[kit.light, kit.glow, 3]} frustumCulled={false} />
      {kit.rings.map((g, k) => (
        <instancedMesh key={k} ref={(m) => void (rings.current[k] = m)} args={[g, kit.metal, 3]} frustumCulled={false} />
      ))}
    </>
  );
}

function Wall({ full }: { full: boolean }) {
  const kit = useMemo(() => ({ wall: wallParts(full), steel: wallSteel(), names: nameParts(full), sign: nameSteel(), guard: guardParts(), cloth: guardCloth() }), [full]);
  useEffect(() => () => Object.values(kit).forEach((x) => x.dispose()), [kit]);
  return (
    <>
      <mesh geometry={kit.wall} material={kit.steel} />
      <mesh geometry={kit.names} material={kit.sign} />
      <mesh geometry={kit.guard} material={kit.cloth} position={[DOORS[2] - 3.4, 3.3, 8.3]} />
    </>
  );
}

/** Stop 9: the city ends at a wall. Three vault doors lock, one after the other, and the middle one opens for the camera. */
export function Vaults({ full }: { full: boolean }) {
  const group = useRef<THREE.Group>(null);
  const last = useRef(0);
  useAct(FROM, TO, () => {
    // only when the film runs forward, and not on a jump
    const passed = (x: number) => last.current < x && env.t >= x && env.t - last.current < 0.2;
    if (LOCK.some((a) => passed(a + 0.2))) cue('close');
    if (passed(9.2)) cue('open');
    last.current = env.t;
    const up = easeInOut((env.t - RISE[0]) / (RISE[1] - RISE[0]));
    S.uSunk.value = (1 - up) * 49;
    moveGate(env.t);
    if (group.current) group.current.position.y = -S.uSunk.value;
  });
  return (
    <Act from={FROM} to={TO}>
      <Air full={full} />
      <group ref={group} position={[0, 0, WALL_Z]} renderOrder={1}>
        <Wall full={full} />
        <Doors full={full} />
      </group>
    </Act>
  );
}
