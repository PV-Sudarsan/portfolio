import { YARD } from '@/lib/places';
import { PROJECTS, STOP } from '@/lib/stops';
import type { Shot } from './types';

/** Size of a project container: length, height, depth. */
export const CRATE = { l: 12.4, h: 4.4, d: 4.4 };

interface Stand {
  /** Height of its floor. 4.4 is on top of one plain container, 8.8 on top of two. */
  up: number;
  /** Hangs from the crane instead. */
  hang?: boolean;
  /** Where the camera stands: metres to the right, height, distance. */
  eye: [number, number, number];
  /** What it looks at: metres to the right, height. */
  aim: [number, number];
  fov: number;
  shift?: [number, number];
  tall?: [number, number];
  back?: number;
}

/** How each project container stands, and how it is filmed. The row goes up and down so the track has a rhythm. */
export const STANDS: Stand[] = [
  { up: 0, eye: [3.5, 2.6, 34], aim: [0, 4.8], fov: 31 },
  { up: 4.4, eye: [4, 4.6, 33], aim: [0, 7.8], fov: 31 },
  { up: 0, eye: [3, 2.4, 31], aim: [0, 4.6], fov: 31 },
  { up: 8.8, eye: [4.5, 11.6, 33], aim: [0, 13], fov: 31 },
  { up: 4.4, eye: [5.4, 5.6, 33], aim: [0, 7.6], fov: 31 },
  { up: 0, eye: [0.6, 2.4, 33], aim: [0, 5], fov: 31 },
  { up: 4.2, hang: true, eye: [3, 3, 33], aim: [0, 8], fov: 31 },
  { up: 0, eye: [3.5, 2.5, 32], aim: [0, 4.8], fov: 31 },
  { up: 4.4, eye: [4, 4.4, 33], aim: [0, 7.8], fov: 31 },
  { up: 8.8, eye: [2, 11.6, 33], aim: [0, 12.2], fov: 31 },
  { up: 0, eye: [3, 2.5, 33], aim: [0, 4.8], fov: 31 },
];

/** Sideways along the row of containers, one stop each. */
export const YARD_SHOTS: Record<number, Shot> = {};
for (let i = 0; i < PROJECTS; i++) {
  const s = STANDS[i % STANDS.length];
  const x = YARD.x + i * YARD.step;
  YARD_SHOTS[STOP.projects + i] = {
    pos: [x + s.eye[0], s.eye[1], YARD.z + s.eye[2]],
    look: [x + s.aim[0], s.aim[1], YARD.z],
    fov: s.fov,
    shift: s.shift ?? [0.17, 0],
    tall: s.tall ?? [0, 0.2],
    back: s.back ?? 1.45,
    fog: 0.0038,
    sun: 0.85,
    key: { at: [x - 4, s.up + 11, YARD.z + 15], color: '#C9A6FF', power: 800 },
    rim: { at: [x + 12, s.up + 5, YARD.z + 9], color: '#B45CFF', power: 1300 },
  };
}
