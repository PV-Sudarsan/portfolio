import { STOP } from '@/lib/stops';
import type { Shot } from './types';

/** The title shot, then up and over the letters to see the whole city. */
export const OPEN: Record<number, Shot> = {
  [STOP.top]: {
    // place, lens and eclipse depend on the window: see ../title.ts
    pos: [0, 63, 115],
    look: [0, 76, 40],
    fov: 40,
    shift: [0, 0],
    tall: [0, 0],
    back: 1,
    fog: 0.0032,
    sun: 1.1,
    hold: 0.9,
    leave: 1.5,
    key: { at: [-58, 92, 92], color: '#9A4DFF', power: 9000 },
    rim: { at: [10, 112, 4], color: '#D9C2FF', power: 26000 },
    fill: { at: [52, 63, 74], color: '#5A25E0', power: 2600 },
    via: [{ pos: [-5, 92, 76], look: [1, 66, -60] }],
  },
  [STOP.about]: {
    pos: [0, 70, 20],
    look: [0, 47, -150],
    fov: 46,
    shift: [0.12, 0],
    tall: [0, -0.02],
    back: 1,
    fog: 0.0025,
    sun: 1,
    key: { at: [-30, 90, 60], color: '#9B4DFF', power: 6000 },
    rim: { at: [30, 104, 0], color: '#B98CFF', power: 3000 },
    via: [{ pos: [-6, 50, -14], look: [6, 8, -110] }],
  },
};
