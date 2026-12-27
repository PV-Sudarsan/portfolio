/**
 * Where everything stands. One unit is roughly a metre. The film runs down
 * the avenue toward -Z: rooftop, streets, plaza, the wall, then the harbour.
 */
export type V3 = [number, number, number];

/** The rooftop with the giant name on it. */
export const ROOF: V3 = [0, 60, 40];
/** The roof itself, along z, and half its width. It reaches past every camera that stands on it. */
export const DECK = { from: 15, to: 190, half: 104 };
/** Half-width of the avenue that stays clear of towers. */
export const AVENUE = 17;
/** The elevated pipeline track beside the avenue. */
export const RAIL = { x: 9.5, y: 9, from: -20, to: -276 };
/** Gates over the avenue, one per station. */
export const GATES_Z = [-166, -190, -214, -238];
/** The plaza where the blackout and the shield happen. */
export const PLAZA: V3 = [0, 0, -330];
export const PLAZA_R = 50;
/** The shield: a dome over the city, centred on the plaza. */
export const DOME_R = 215;
/** The control tower behind the plaza; the SOC is the room at its top. */
export const CORE = { x: 0, z: -374, r: 21, floor: 78, h: 92 };
/** The tower that gets x-rayed for the VAPT scene. */
export const TARGET = { x: 74, z: -430, w: 20, d: 20, h: 62 };
/** The sign-in checkpoint over the avenue. */
export const CHECKPOINT: V3 = [0, 15, -484];
/** The wall with the three vault doors. The city ends here. */
export const WALL_Z = -566;
/** The open rack, just behind the wall. */
export const RACK: V3 = [0, 0, -606];
/** The container yard: containers stand in a row along X. */
export const YARD = { x: 20, z: -700, step: 19 };
/** The 1000 monument, at the end of the quay. */
export const MONUMENT: V3 = [20 + 19 * 11 + 34, 0, -716];

/** Ground kept clear of generated towers: circles (x, z, radius). */
export const CLEAR: [number, number, number][] = [
  [PLAZA[0], PLAZA[2], PLAZA_R + 5],
  [CORE.x, CORE.z, CORE.r + 12],
  [TARGET.x, TARGET.z, 27],
  [CHECKPOINT[0], CHECKPOINT[2], 34],
  // a square in front of the tower that gets x-rayed, and the street from there back to the avenue
  [80, -386, 20],
  [34, -422, 6],
  // the forecourt of the three vault doors
  [0, WALL_Z + 10, 44],
];

/** City limits for generated towers. */
export const CITY = { x: 176, zFrom: 4, zTo: -548, block: 14 };
