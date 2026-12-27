import { MONUMENT } from '@/lib/places';
import { STOP } from '@/lib/stops';
import { LENS } from '../title';
import type { Shot } from './types';

const [mx, , mz] = MONUMENT;

/** The perfect score, then one long pull back over the whole city. */
export const FINALE: Record<number, Shot> = {
  [STOP.proof]: {
    pos: [mx - 8, 6.4, mz + 59],
    look: [mx - 1.2, 9.6, mz],
    fov: 41,
    shift: [0.235, 0],
    back: 1.8,
    fog: 0.005,
    aloft: 0.0012,
    sun: 1,
    key: { at: [mx - 22, 20, mz + 22], color: '#C9A6FF', power: 3600 },
    rim: { at: [mx + 26, 22, mz - 8], color: '#B45CFF', power: 9000 },
    leave: 1.9,
    // up and backwards: the monument under the eclipse, then the city, then over the burning name
    via: [
      { pos: [196, 58, -548], look: [252, 44, -716] },
      { pos: [104, 122, -330], look: [128, 92, -560] },
      { pos: [14, 142, -74], look: [34, 66, -330] },
    ],
  },
  [STOP.contact]: {
    // place, frame and eclipse depend on the window: farewell() in ../title.ts
    pos: [52, 64, 140],
    look: [30, 64, 60],
    fov: LENS,
    shift: [0, 0],
    fog: 0.0024,
    sun: 1.1,
    shafts: 0.45,
    hold: 0.95,
    arrive: 3.2,
    key: { at: [-34, 88, 92], color: '#C9A6FF', power: 9000 },
    rim: { at: [30, 96, 8], color: '#B98CFF', power: 14000 },
  },
};
