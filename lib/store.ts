'use client';
import { create } from 'zustand';

/** full and lite are the 3D film; flat is the 2D page. */
export type Mode = 'pending' | 'full' | 'lite' | 'flat';

interface State {
  mode: Mode;
  /** True once the curtain is up. */
  entered: boolean;
  sound: boolean;
  /** Stop nearest the middle of the screen. */
  active: number;
  /** 0..1, how much is ready behind the curtain. */
  progress: number;
  /** Project being flown into, or open. */
  slug: string | null;
  /** The project that was open last. */
  last: string | null;
  /** True once the project panel is on screen. */
  panel: boolean;
  /** Project the pointer is over, in the page or in the yard. */
  hover: string | null;
  /** The visitor scrolled, tapped or typed during the entry: run it out quickly. */
  hurry: boolean;
  /** Counts up when the entry should play again. */
  take: number;
  /** 0..1, how far the visitor has raised the shield by holding the button, and whether it is up. */
  raise: number;
  raised: boolean;
  setMode: (m: Mode) => void;
  enter: () => void;
  /** Drops the curtain again and starts the film, for a switch from the flat page. */
  premiere: (m: 'full' | 'lite') => void;
  setSound: (s: boolean) => void;
  setActive: (i: number) => void;
  setProgress: (p: number) => void;
  open: (slug: string, now: boolean) => void;
  show: () => void;
  close: () => void;
  setHover: (slug: string | null) => void;
  setHurry: () => void;
  replay: () => void;
  setRaise: (raise: number, raised?: boolean) => void;
}

export const useStore = create<State>((set) => ({
  mode: 'pending',
  entered: false,
  sound: false,
  active: 0,
  progress: 0,
  slug: null,
  last: null,
  panel: false,
  hover: null,
  hurry: false,
  take: 0,
  raise: 0,
  raised: false,
  setMode: (mode) => set({ mode }),
  enter: () => set({ entered: true }),
  premiere: (mode) => set({ mode, entered: false, progress: 0.35, slug: null, last: null, panel: false, hurry: false, raise: 0, raised: false }),
  setSound: (sound) => set({ sound }),
  setActive: (active) => set({ active }),
  setProgress: (p) => set((s) => ({ progress: Math.max(s.progress, p) })),
  open: (slug, now) => set({ slug, last: slug, panel: now }),
  show: () => set({ panel: true }),
  close: () => set({ slug: null, panel: false }),
  setHover: (hover) => set((s) => (s.hover === hover ? s : { hover })),
  setHurry: () => set((s) => (s.hurry ? s : { hurry: true })),
  // the press on the button counted as a wish to hurry
  replay: () => set((s) => ({ take: s.take + 1, hurry: false })),
  setRaise: (raise, raised) => set((s) => ({ raise, raised: raised ?? s.raised })),
}));

/**
 * Page scroll as a position in the film: t === i when stop i is centred.
 * Mutable on purpose. The 3D loop reads it every frame without React renders.
 */
export const scroll = { t: 0, count: 1 };
