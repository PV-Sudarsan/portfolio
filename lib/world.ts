import * as THREE from 'three';
import { smooth } from './curves';
import { beatsFor } from './entry';
import { PLAZA } from './places';

export * from './curves';
export { seeded } from './random';

/**
 * The state of the world. The Director writes it once per frame, before
 * anything else runs; every scene only reads it.
 */
export const env = {
  /** Position in the film, in stops. Eased from the page scroll. */
  t: 0,
  /** Stops per second, signed. */
  speed: 0,
  /**
   * Film seconds since the page loaded. Rain, sparks and smoke run on them, so
   * all of it slows down together before a big hit. Use this instead of the
   * clock, so previews can set it.
   */
  time: 0,
  dt: 0,
  /** Real seconds, for the camera and for whatever follows the visitor's hand. */
  real: 0,
  step: 0,
  /** Speed of film time: 1 is normal, 0 a frozen picture. */
  rate: 1,
  /** Seconds since the curtain went up, and the times of the entry. */
  intro: 0,
  beats: beatsFor(16, 9),
  /** Rain speed: 1 is normal, near 0 hangs the drops in the air. */
  rain: 1,
  /** 0..1, how far the city has been built. */
  build: 0,
  /** 1 while the lights are on, 0 in the blackout. */
  power: 1,
  /** Metres from the plaza the lights have gone out to, row by row. */
  dark: 0,
  /** 1 while DEV and OPS stand closed as one word, 0 once they are torn apart. */
  shut: 1,
  /** Film seconds since the tear, or -1 before it. */
  rip: -1,
  /** Metres the red has spread from the plaza. */
  breach: 0,
  /** 0..1, violet light gathering high over the gap: by scrolling, or by holding the button. */
  charge: 0,
  /** 0..1, how far SEC has come down between DEV and OPS. 1 is the impact. */
  sec: 0,
  /** Seconds since the impact, or -1 before it. */
  impact: -1,
  /** Metres the shield has spread from the plaza. */
  shield: 0,
  /** Seconds since the first digit of the 1000 started to fall, or -1 before it. */
  score: -1,
  /** 0..1, the sleeping city waking up in the last shot. From -1 to 0 it falls asleep for it; -1 anywhere else. */
  wake: -1,
  /** Seconds since the hit that brings you to light in the last shot, and less than 0 before it. */
  bow: -1,
  /** 0..1, the camera flying into a project container, and which one: it stays set until the camera is out again. */
  dive: 0,
  inside: null as string | null,
  /** Camera shake, 0..1. */
  shake: 0,
  /** Lightning and impact flash, 0..1. */
  flash: 0,
  /** Where the camera is looking. */
  focus: new THREE.Vector3(),
  /** Camera movement in metres per second. */
  drive: new THREE.Vector3(),
  /** True while shaders are compiling: everything is visible for one pass. */
  warm: true,
  /** 'full' on capable machines; lite trims counts and effects. */
  full: true,
  /** The visitor asked for less movement. */
  calm: false,
};

/** Uniforms shared by every custom material. Spread them in: `uniforms: { ...U, uMine }`. */
export const U = {
  uTime: { value: 0 },
  uBuild: { value: 0 },
  uPower: { value: 1 },
  uDark: { value: 0 },
  uBreach: { value: 0 },
  uShield: { value: 0 },
  uSweep: { value: 1 },
  uWake: { value: -1 },
  uFlash: { value: 0 },
  /** The violet eclipse: how bright, where, how big, and how strong its corona is. */
  uSun: { value: 1 },
  uSunDir: { value: new THREE.Vector3(0, 0.0896, -0.99598) },
  uSunR: { value: 0.172 },
  uCorona: { value: 1 },
  /** 0..1, a bead of light breaking out at its rim. */
  uBead: { value: 0 },
  uFog: { value: 0.006 },
  uHeart: { value: new THREE.Vector2(PLAZA[0], PLAZA[2]) },
};

/** Uniforms that follow the speed of the machine: components/world/Pace.tsx. */
export const Q = {
  /** 1 while the wet streets mirror the city. */
  uWet: { value: 1, target: 1 },
  /** Steps a shaft of light is worked out in. */
  uRays: { value: 26 },
};

/** Set by preview and test scripts to freeze the film on one frame. Visitors never have it. */
export interface Snap {
  t: number;
  time?: number;
  intro?: number;
  /** Fine control of the timed moments, for previews. */
  rate?: number;
  /** Seconds into the lights going out, and into the word being torn apart. */
  out?: number;
  tear?: number;
  /** Seconds into the fall of SEC. */
  fall?: number;
  impact?: number;
  charge?: number;
  score?: number;
  wake?: number;
  /** Seconds into the last shot; the hit comes at 1.1. */
  bow?: number;
  dive?: number;
}
export const snapped = (): Snap | undefined => (window as unknown as { __snap?: Snap }).__snap;

/** 1 at a stop, falling to 0 `width` stops away. */
export const near = (stop: number, width = 1) => 1 - smooth(width * 0.35, width, Math.abs(env.t - stop));

/** The palette, for scene code. Red belongs to the attack and nothing else. */
export const C = {
  void: '#05030B',
  ink: '#0D0719',
  steel: '#2A2338',
  violet: '#8F1FFF',
  hot: '#B45CFF',
  pale: '#E7D6FF',
  white: '#FFFFFF',
  red: '#FF1F3D',
};
