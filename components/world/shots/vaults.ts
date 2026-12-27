import { STOP } from '@/lib/stops';
import type { Shot } from './types';

/** Three doors in the wall at the end of the city. */
export const VAULTS: Record<number, Shot> = {
  [STOP.vaults]: {
    pos: [24, 5, -508],
    look: [5, 14.5, -566],
    fov: 59,
    shift: [0.21, 0],
    back: 1.2,
    fog: 0.0055,
    sun: 1,
    key: { at: [-16, 34, -540], color: '#CDB4FF', power: 2400 },
    rim: { at: [40, 20, -548], color: '#E7D6FF', power: 1900 },
    fill: { at: [10, 3, -536], color: '#7A2BFF', power: 500 },
    via: [
      { pos: [10, 10, -541], look: [0, 13, -578] },
      { pos: [0.6, 12.6, -564], look: [0, 10.5, -606] },
    ],
  },
};
