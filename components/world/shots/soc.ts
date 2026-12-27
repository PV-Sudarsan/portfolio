import { STOP } from '@/lib/stops';
import type { Shot } from './types';

/** The control room at the top of the core tower. */
export const SOC: Record<number, Shot> = {
  [STOP.soc]: {
    pos: [0, 78.85, -355],
    look: [0, 82.7, -390],
    fov: 58,
    shift: [0.14, 0],
    tall: [0, 0.17],
    back: 1,
    fog: 0.0036,
    sun: 1,
    key: { at: [0, 92, -372], color: '#A45CFF', power: 300 },
    rim: { at: [10, 86, -384], color: '#C9A6FF', power: 300 },
    // up over the desks, out through the open bay on the east side, and down
    via: [
      { pos: [8, 84, -367], look: [40, 76, -388] },
      { pos: [25.5, 83, -371.5], look: [66, 54, -414] },
    ],
  },
};
