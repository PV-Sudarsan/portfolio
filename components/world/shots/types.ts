import type { V3 } from '@/lib/places';

/** One of the three lamps that travel with the camera. They light metal and painted surfaces only. */
export interface Lamp {
  at: V3;
  color: string;
  /** Candela. Metal a few metres away wants hundreds; a plaza wants tens of thousands. */
  power: number;
}

export interface Shot {
  pos: V3;
  look: V3;
  fov: number;
  /** Moves the subject inside the frame, as a fraction of it: +x right, +y up. For wide screens. */
  shift: [number, number];
  /** The same for tall screens. Default [0, 0.16], so the subject sits above the text. */
  tall?: [number, number];
  /** How much further back the camera stands on tall screens. Default 1.55. */
  back?: number;
  /** Haze density. 0.004 is clear, 0.012 is thick. */
  fog: number;
  /** The same halfway to the next stop, for a flight that needs a long view. */
  aloft?: number;
  /** Brightness of the eclipse. */
  sun: number;
  /** Where the eclipse hangs in this shot, in degrees: to the right of the avenue's end, and up. Default [0, 5.14]. */
  ring?: [number, number];
  /** Its size. 1 is the default, about 10 degrees from the middle to the rim. */
  ringSize?: number;
  /** Strength of its corona, and of the shafts of light it throws. Default 1. */
  corona?: number;
  shafts?: number;
  /** How much the camera stands still here: 1 is a dead stop, less keeps it creeping. Default 0.72. */
  hold?: number;
  /** How long it hangs on to this shot before it leaves for the next, and how hard it brakes when it arrives here. 2 is gentle, 4 is a rush. Default 2.4. */
  leave?: number;
  arrive?: number;
  /** Leans the camera, in degrees. */
  roll?: number;
  key: Lamp;
  rim: Lamp;
  fill?: Lamp;
  /** Points to fly through on the way to the next stop. */
  via?: { pos: V3; look: V3 }[];
}
