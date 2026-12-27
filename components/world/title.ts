import { clamp01, lerp } from '@/lib/curves';
import type { Frame } from '@/lib/entry';
import { ROOF, type V3 } from '@/lib/places';

/**
 * The first picture and the last one, laid out like film posters. The title:
 * the face inside the ring of the eclipse, the name in giant letters across the
 * chest, the words underneath. The ending: the name on fire, a crowd in front
 * of it, and you in front of everything. The words need a fixed amount of room
 * and windows come in every shape, so both pictures are worked out in pixels
 * first and then turned into places in the world.
 */

/** The lens of both pictures, in degrees from top to bottom. */
export const LENS = 40;
const TAN = Math.tan((LENS * Math.PI) / 360);
/** Metres from the camera to the name, and to the portrait behind it. */
export const TO_NAME = 75;
export const TO_PHOTO = 104;
/** Height of the camera over the roof: low, so the letters tower over it. */
const LOW = 3.1;

/** In the photo: the top of the hair and the tip of the beard, measured from the top edge. */
const HAIR = 0.03;
const CHIN = 0.515;
/** Pixels kept free above the hair. A phone on its side has nothing in the middle of its header. */
const HEADER = 74;
const HEADER_LOW = 14;

export interface Poster {
  /** Where the camera stands, and how far it looks up, in radians. */
  y: number;
  z: number;
  pitch: number;
  /** Height of the letters in metres. They stand on the roof, at ROOF[2]. */
  cap: number;
  /** The portrait: its height and the place of its middle, in metres. It leans back by `pitch`, so it faces the lens. */
  photo: { h: number; y: number; z: number };
  /** The eclipse: degrees above the horizon, and size (1 is the default). */
  ring: { up: number; size: number };
  /** Where things are in the window, for the entry. */
  frame: Frame;
}

/** Pixels from the top of the window to the first word of the title. */
function wordsAt(w: number, h: number) {
  const panel = typeof document === 'undefined' ? null : document.querySelector('.film .hero .panel');
  const words = panel?.querySelectorAll('.hero-role, .hero-tag');
  if (!panel || !words?.length) return w >= h ? h - 150 : h * 0.72;
  // on wide screens the panel fills the window and stays put while the page scrolls
  const from = panel.clientHeight > h * 0.9 ? panel : (panel.closest('.hero') ?? panel);
  return Math.min(...Array.from(words, (el) => el.getBoundingClientRect().top)) - from.getBoundingClientRect().top;
}

/** `row` is the width of the name, in capital heights. */
export function poster(w: number, h: number, row: number): Poster {
  const wide = clamp01((w / h - 0.75) / 0.75);
  const words = Math.min(wordsAt(w, h), h * 0.9);
  const low = h < 540 && w > h;

  // the name: as wide as the window allows, but never so tall that the face has no room
  const cap = Math.min((w * lerp(0.93, 0.87, wide)) / row, h * (low ? 0.25 : 0.335));
  const base = words - lerp(14, h * 0.022, wide);
  const top = base - cap;
  // the face: from under the header down to the letters
  const chin = top - lerp(10, h * 0.018, wide);
  const room = Math.max(chin - (low ? HEADER_LOW : HEADER), 80);
  const tall = Math.min(room / (CHIN - HAIR), w * 1.5, h * 0.86);
  const hair = chin - tall * (CHIN - HAIR);
  const edge = hair - tall * HAIR;
  const face = (hair + chin) / 2;

  // the ring: round the head like a halo, but never cut by the sides of a phone
  const r = Math.min(tall * 0.305, w * 0.46);
  const ringY = face - tall * 0.035;

  /** Up from the middle of the window, as the tangent of the angle. */
  const rise = (px: number) => (1 - (2 * px) / h) * TAN;
  const foot = Math.atan(LOW / TO_NAME);
  const pitch = -Math.atan(rise(base)) - foot;
  const y = ROOF[1] + LOW;
  const z = ROOF[2] + TO_NAME;
  /** The world height of a point of the picture that lies `d` metres away along the ground. */
  const height = (px: number, d: number) => y + Math.tan(pitch + Math.atan(rise(px))) * d;

  const from = Math.atan(rise(ringY - r));
  const to = Math.atan(rise(ringY + r));
  const mid = (rise(edge) + rise(edge + tall)) / 2;
  return {
    y,
    z,
    pitch,
    cap: height(top, TO_NAME) - ROOF[1],
    photo: {
      h: (tall / h) * 2 * TAN * TO_PHOTO,
      y: y + TO_PHOTO * (Math.sin(pitch) + mid * Math.cos(pitch)),
      z: z - TO_PHOTO * (Math.cos(pitch) - mid * Math.sin(pitch)),
    },
    ring: { up: ((pitch + (from + to) / 2) * 180) / Math.PI, size: Math.tan((from - to) / 2) / 0.172 },
    frame: { face: face / h, ring: ringY / h, radius: r / h, middle: (hair + base) / 2 / h },
  };
}

/** Metres from the last camera to the name, and to you. The crowd stands on both sides of you. */
const TO_FIRE = 100;
const TO_YOU = 40;
/** How far the last camera is turned to the left, in radians: the name runs away from you. */
const TURN = 0.27;
/** Height of its lens over the roof: just above the heads. */
const EYES = 3.6;

export interface Farewell {
  /** The camera stands upright and looks along `ahead`; `rise` is the part of the window it is shifted by, so no wall leans. */
  pos: V3;
  ahead: V3;
  turn: number;
  rise: number;
  cap: number;
  /** The photo stands upright too, and faces the lens. */
  photo: { h: number; at: V3; /** its lower end is inside the window, and has to fade */ ends: boolean };
  ring: { side: number; up: number; size: number };
  /** The light behind the name, on the plane of its letters: metres from the middle of its foot. */
  halo: [number, number];
  /** Where the words are: their right edge and their top edge, as parts of the window. The crowd keeps its lights down there. */
  quiet: [number, number];
  /** Your left edge, as a part of the window. */
  edge: number;
}

/** Pixels from the top of the window to the last words, and from its left side to their right end. */
function lastWords(w: number, h: number): [number, number] {
  const panel = typeof document === 'undefined' ? null : document.querySelector<HTMLElement>('.film .contact .panel');
  const first = panel?.firstElementChild;
  if (!panel || !first) return w >= h ? [h * 0.6, w * 0.44] : [h * 0.55, w];
  const box = panel.getBoundingClientRect();
  // on phones the words come up from below, and stop when the last of them can be read
  const top = box.height > h * 0.9 ? first.getBoundingClientRect().top - box.top : h * 0.965 - box.height;
  return [Math.max(top, h * 0.42), Math.min(box.width, w)];
}

export function farewell(w: number, h: number, row: number): Farewell {
  const wide = clamp01((w / h - 0.75) / 0.75);
  const [words, edge] = lastWords(w, h);
  const px = h / (2 * TAN); // pixels for a tangent of 1
  const low = h < 540 && w > h;
  const header = low ? HEADER_LOW : HEADER;

  // the name: upper left on wide screens, across the top on phones, with room for the crowd below it
  const from = w * lerp(0.035, 0.04, wide);
  const above = header + h * lerp(0.008, 0.055, wide);
  const span = Math.min(w * lerp(0.93, 0.62, wide), Math.max(words - above - h * 0.07, 60) * 0.88 * row);
  const turn = TURN * wide;
  const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
  const left = TO_FIRE * Math.tan(Math.atan((from - w / 2) / px) - turn);
  const right = TO_FIRE * Math.tan(Math.atan((from + span - w / 2) / px) - turn);
  const cap = (right - left) / row;
  const near = TO_FIRE * cos - right * sin; // its right end is the closer one, and the taller
  const horizon = above + ((cap - EYES) / near) * px;
  const base = horizon + (EYES / near) * px;

  // you: as tall as the window on wide screens; on phones the chin stays above the words
  const hair = lerp(base - (cap / near) * px * 0.12, low ? 54 : header + h * 0.055, wide);
  const tall = lerp(Math.min((words - 10 - hair) / (CHIN - HAIR), w * 1.45), (h * 1.01 - hair) / (1 - HAIR), wide);
  const middle = w * lerp(0.5, 0.785, wide);
  const face = hair + (tall * (CHIN - HAIR)) / 2;
  // the eclipse comes up behind you. It stands on the horizon, or higher
  const ringY = Math.min(face - tall * 0.03, horizon);
  const r = Math.min(tall * 0.33, w * 0.46, ringY - header * 0.3);

  const pos: V3 = [-(left + right) / 2, ROOF[1] + EYES, ROOF[2] + TO_FIRE];
  const ahead: V3 = [-sin, 0, -cos];
  /** The direction of a point of the window, one metre deep. */
  const ray = (x: number, y: number): V3 => [ahead[0] + (cos * (x - w / 2)) / px, (horizon - y) / px, ahead[2] - (sin * (x - w / 2)) / px];
  const you = ray(middle, hair + tall * (0.5 - HAIR));
  const sun = ray(middle, ringY);
  const far = -TO_FIRE / sun[2];
  return {
    pos,
    ahead,
    turn,
    rise: 0.5 - horizon / h,
    cap,
    photo: { h: (tall / px) * TO_YOU, at: [pos[0] + you[0] * TO_YOU, pos[1] + you[1] * TO_YOU, pos[2] + you[2] * TO_YOU], ends: hair + tall * (1 - HAIR) < h },
    ring: {
      side: (Math.atan2(sun[0], -sun[2]) * 180) / Math.PI,
      up: (Math.atan2(sun[1], Math.hypot(sun[0], sun[2])) * 180) / Math.PI,
      size: Math.atan(r / px / Math.hypot(...sun)) / 0.172,
    },
    halo: [pos[0] + sun[0] * far, EYES + sun[1] * far],
    quiet: [edge / w, words / h],
    edge: (middle - (tall * 0.83) / 2) / w,
  };
}
