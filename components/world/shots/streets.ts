import { STOP } from '@/lib/stops';
import type { Shot } from './types';

/** Down into the avenue, along the pipeline track. */
export const STREETS: Record<number, Shot> = {
  [STOP.build]: {
    pos: [2, 11.6, -57],
    look: [2.6, 12, -117],
    fov: 43,
    shift: [0.08, -0.07],
    tall: [-0.02, 0.11],
    fog: 0.0056,
    sun: 1,
    key: { at: [-7, 13, -80], color: '#B06CFF', power: 1500 },
    rim: { at: [16, 25, -122], color: '#D9C2FF', power: 7000 },
    // on down, and along under the ribs of the track
    via: [
      { pos: [4.6, 5, -74], look: [7.2, 9.6, -118] },
      { pos: [4.5, 4.5, -91], look: [4.6, 10.8, -150] },
    ],
  },
  [STOP.route]: {
    pos: [2, 7, -128],
    look: [2, 7, -188],
    fov: 58,
    shift: [0.17, -0.3],
    tall: [0.03, 0],
    back: 1.49,
    fog: 0.006,
    sun: 1,
    // away early: the camera has to be on the plaza before the lights go out
    leave: 1.5,
    key: { at: [-10, 20, -150], color: '#A45CFF', power: 2600 },
    rim: { at: [10, 52, -262], color: '#C9A6FF', power: 12000 },
  },
};
