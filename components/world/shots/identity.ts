import { STOP } from '@/lib/stops';
import type { Shot } from './types';

/** The sign-in checkpoint over the avenue. */
export const IDENTITY: Record<number, Shot> = {
  [STOP.identity]: {
    pos: [-7, 12.5, -438],
    look: [0, 15.5, -484],
    fov: 44,
    shift: [0.17, 0],
    back: 1.25,
    fog: 0.0055,
    sun: 1,
    key: { at: [-16, 26, -462], color: '#A45CFF', power: 3000 },
    rim: { at: [12, 28, -500], color: '#E7D6FF', power: 5000 },
    // straight through the rings, then down in front of the wall
    via: [{ pos: [1.5, 14.6, -484], look: [5, 14.5, -566] }],
  },
};
