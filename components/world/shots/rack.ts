import { RACK } from '@/lib/places';
import { STOP } from '@/lib/stops';
import type { Shot } from './types';

const [x, , z] = RACK;

/** The open rack behind the wall: everything Sudarsan works with. */
export const RACK_SHOT: Record<number, Shot> = {
  [STOP.toolkit]: {
    pos: [x + 4.6, 7.4, z + 26],
    look: [x, 8.2, z],
    fov: 43,
    shift: [0.17, 0],
    tall: [0, 0.09],
    back: 1.22,
    fog: 0.005,
    sun: 0.9,
    // high up: on its way here from the wall it must not pass close to the open door
    key: { at: [x - 11, 34, z + 31], color: '#D9C4FF', power: 2400 },
    rim: { at: [x + 9, 12, z - 5], color: '#B45CFF', power: 1200 },
    fill: { at: [x + 5, 2, z + 13], color: '#7A2BFF', power: 160 },
    // around the left side of the rack, out through the open end of the hall
    via: [
      { pos: [x - 13, 12, z + 1], look: [x - 3, 9, z - 24] },
      { pos: [-26, 22, -646], look: [10, 6, -700] },
    ],
  },
};
