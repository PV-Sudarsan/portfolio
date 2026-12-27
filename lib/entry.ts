import { clamp01, easeOut, lerp, smooth, through } from './curves';

/**
 * The entry: a ring in the dark, an outline, the name dropped letter by
 * letter, a breath, and one hit that brings the photo to full light. All times
 * are seconds from the moment the curtain opens, and everything that takes
 * part reads them from here: the camera, the letters, the light, the words on
 * the page and the drums.
 */
export interface Beats {
  /** Light starts to run along the outline. */
  outline: number;
  /** Cut to the stage. */
  cut: number;
  /** The first letter lands; the others follow, `gap` apart. */
  first: number;
  gap: number;
  /** How long a letter falls. */
  fall: number;
  /** Everything lights up. */
  hit: number;
  /** The words on the page appear. */
  words: number;
}

const WIDE: Beats = { outline: 0.75, cut: 2.25, first: 2.75, gap: 0.17, fall: 0.36, hit: 4.6, words: 5.1 };
/** Phones: the same beats, closer together. */
const TALL: Beats = { outline: 0.5, cut: 1.5, first: 1.9, gap: 0.13, fall: 0.3, hit: 3.35, words: 3.7 };

/** The 1000: seconds until each numeral lands. The ending: this long only the fire behind you, then everything at once. */
export const SCORE = [0.42, 0.92, 1.42, 1.92];
export const BREATH = 1.1;

export const beatsFor = (width: number, height: number) => (width >= height ? WIDE : TALL);

/** When letter `i` lands. */
export const landing = (b: Beats, i: number) => b.first + i * b.gap;

/** Speed of film time during the entry: the rain hangs before the hit, stops with it, then rushes. */
export function entryRate(k: number, b: Beats) {
  const last = landing(b, 7);
  return through(k, [
    [last - 0.1, 1],
    [last + 0.3, 0.1],
    [b.hit - 0.02, 0.04],
    [b.hit + 0.08, 0.04],
    [b.hit + 0.2, 1.9],
    [b.hit + 1.1, 1],
  ]);
}

/** Film seconds that have passed by then. Sparks and splashes run on these, so they hang in the air with the rain. */
export function entryClock(k: number, b: Beats) {
  const from = landing(b, 7) - 0.1;
  if (k <= from) return k;
  const to = b.hit + 1.1;
  const end = Math.min(k, to);
  const n = Math.max(Math.ceil((end - from) / 0.03), 1);
  const step = (end - from) / n;
  let sum = from;
  for (let i = 0; i < n; i++) sum += entryRate(from + (i + 0.5) * step, b) * step;
  return sum + Math.max(k - to, 0);
}

/** What the camera does during the entry, on top of the title shot. */
export interface Move {
  /** Closer by this factor, around a point of the picture (0..1 from the left and the top). */
  zoom: number;
  x: number;
  y: number;
  /** Metres further back than the title shot. */
  back: number;
}

/** Where things are in the title picture: 0..1 from the top, and the radius of the ring as a part of the height. */
export interface Frame {
  face: number;
  ring: number;
  radius: number;
  /** Halfway between the hair and the foot of the letters. */
  middle: number;
}

/** Radius of the ring while the page loads, as a part of the height. app/globals.css draws the same one. */
export const loadingRing = (width: number, height: number) => Math.min(0.27, (0.36 * width) / height);

export function entryMove(k: number, b: Beats, f: Frame, start: number): Move {
  if (k < b.outline) return { zoom: start / f.radius, x: 0.5, y: f.ring, back: 0 };
  if (k < b.cut) {
    // close on the dark shape: up along the shoulder and over the hair
    const m = smooth(b.outline, b.cut, k);
    return { zoom: lerp(2.9, 2.35, m), x: lerp(0.44, 0.5, m), y: lerp(f.face + 0.17, f.face - 0.02, m), back: 0 };
  }
  // low and wide while the letters fall; the hit throws the camera toward you
  const push = easeOut((k - b.hit) / 1.7, 4);
  const creep = 1 - Math.exp(-Math.max(k - b.hit - 0.4, 0) / 7);
  return { zoom: lerp(0.9, 1, push), x: 0.5, y: lerp(f.middle - 0.012, 0.5, push), back: lerp(11 - 2 * smooth(b.cut, b.hit, k), 1.6, push) - 1.6 * creep };
}

/** 0..1, how far the light has run along the outline: up both shoulders, until it meets over the hair. */
export const entryTrace = (k: number, b: Beats) => clamp01((k - b.outline - 0.05) / (b.cut - b.outline - 0.1));
