import { STOP } from '@/lib/stops';
import type { Shot } from './types';

/** The plaza: lights out, then SEC lands and the shield goes up. */
export const TURN: Record<number, Shot> = {
  [STOP.blackout]: {
    pos: [-6, 2, -258.5],
    look: [0, 2.4, -316.5],
    fov: 36,
    shift: [-0.01, 0],
    tall: [0, 0.15],
    back: 1.3,
    fog: 0.005,
    sun: 0.6,
    corona: 0.8,
    arrive: 3.6,
    leave: 3,
    hold: 0.8,
    // nothing stands straight while the city is down
    roll: 2.4,
    key: { at: [-30, 30, -280], color: '#5A2BB0', power: 1000 },
    rim: { at: [0, 4, -329], color: '#FF1F3D', power: 1500 },
  },
  [STOP.shield]: {
    pos: [-5, 4.2, -271],
    look: [0, 4.6, -316.5],
    fov: 46,
    shift: [-0.01, 0.07],
    tall: [0, 0.19],
    back: 1.28,
    fog: 0.0032,
    sun: 1,
    arrive: 2.6,
    hold: 0.8,
    key: { at: [-24, 34, -290], color: '#B98CFF', power: 11500 },
    rim: { at: [20, 40, -360], color: '#8F1FFF', power: 26000 },
    fill: { at: [32, 16, -290], color: '#8E6BFF', power: 4200 },
    // up and over the word, then level into the top of the tower
    via: [
      { pos: [-15, 36, -266], look: [0, 22, -336] },
      { pos: [-10.5, 85, -331], look: [0, 84, -376] },
    ],
  },
};
