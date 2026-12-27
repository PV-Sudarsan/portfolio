import { STOP } from '@/lib/stops';
import type { Shot } from './types';

/** One tower, x-rayed. The camera stands in the square in front of it. */
export const VAPT: Record<number, Shot> = {
  [STOP.vapt]: {
    pos: [92, 17, -373],
    look: [74, 24.5, -430],
    fov: 56,
    shift: [0.17, 0],
    tall: [0, 0.3],
    back: 1,
    fog: 0.0055,
    sun: 1,
    key: { at: [50, 50, -400], color: '#A45CFF', power: 3000 },
    rim: { at: [90, 60, -450], color: '#E7D6FF', power: 4000 },
    // a slow step closer while the ways in are locked, then past the west wall, down the side street and out onto the avenue
    via: [
      { pos: [84, 19, -383], look: [71, 27, -430] },
      { pos: [58.5, 21, -409], look: [50, 22, -440] },
      { pos: [34, 18, -423], look: [8, 15, -474] },
    ],
  },
};
