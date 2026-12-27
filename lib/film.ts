import { scroll, useStore } from './store';

/**
 * Ties the page to the film: where each stop sits on the page, and how to
 * get there. components/hud/ScrollTracker.tsx keeps the numbers current.
 */
export const film = {
  /** Page scroll at which the camera reaches each stop, and at which it leaves again. Between the two it rests while the words are read. */
  anchors: [] as number[],
  leaves: [] as number[],
  /** Where the page stands: the stop, how much of its words has gone by, and how much of the way to the next one. */
  at: [0, 0, 0],
  /** Set by SmoothScroll while the film is running. */
  glide: null as null | ((y: number, now: boolean) => void),
  /** Section to return to after the view changes. */
  place: '',
};

/**
 * When the words stand beside the picture instead of below it. app/film.css
 * uses the same rule: upright tablets and phones on their side are not wide.
 */
export const WIDE = '(min-width: 821px) and (min-height: 540px) and (min-aspect-ratio: 1/1)';

/** Scrolls to a stop of the film. */
export function goToStop(i: number, now = false) {
  const y = film.anchors[i];
  if (y === undefined) return;
  if (film.glide) return film.glide(y, now);
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: y, behavior: now || calm ? 'instant' : 'smooth' });
}

/** First stop inside a section, by the section's id. -1 if there is none. */
export function stopOf(id: string): number {
  if (!id) return -1;
  const all = Array.from(document.querySelectorAll<HTMLElement>('[data-stop]'));
  const section = document.getElementById(id);
  return all.findIndex((el) => el === section || section?.contains(el));
}

/** Page scroll to film position. */
export function track(y: number) {
  const { anchors, leaves } = film;
  const last = anchors.length - 1;
  let t = 0;
  if (last > 0) {
    let i = 0;
    while (i < last && y >= anchors[i + 1]) i++;
    const part = (from: number, to: number) => Math.min(Math.max((y - from) / Math.max(to - from, 1), 0), 1);
    film.at = [i, part(anchors[i], leaves[i]), i < last ? part(leaves[i], anchors[i + 1]) : 0];
    t = i + film.at[2];
  }
  scroll.t = t;
  scroll.count = anchors.length;
  const at = Math.round(t);
  if (at !== useStore.getState().active) useStore.getState().setActive(at);
  return t;
}

const KEY = 'sp-moment';

/** Notes the moment for a reload, and for a tab that the phone drops to save memory. */
export function keepMoment(isFilm: boolean) {
  try {
    if (!isFilm) return sessionStorage.removeItem(KEY);
    track(window.scrollY);
    sessionStorage.setItem(KEY, JSON.stringify(film.at));
  } catch {
    /* storage is blocked: the film opens at the section in the address */
  }
}

/**
 * The moment this tab was left at, when the same page is loaded once more. The browser
 * cannot go back there by itself: the page only gets its length when the film starts.
 */
export function momentLeft(): number[] | null {
  try {
    const [load] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];
    const at: unknown = !load || load.type === 'navigate' ? null : JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    return Array.isArray(at) && at.length === 3 && at.every((n) => Number.isFinite(n)) ? at : null;
  } catch {
    return null;
  }
}

/** Shows the same moment again after the page has changed its length: a window of another height makes every stop longer or shorter. */
export function stay() {
  const [i, read, way] = film.at;
  const from = film.anchors[i];
  const leave = film.leaves[i];
  if (from === undefined) return;
  const y = way > 0 ? leave + way * ((film.anchors[i + 1] ?? leave) - leave) : from + read * (leave - from);
  if (film.glide) film.glide(y, true);
  else window.scrollTo({ top: y, behavior: 'instant' });
}
