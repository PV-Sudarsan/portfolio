'use client';
import { useEffect } from 'react';
import Lenis from 'lenis';
import { film } from '@/lib/film';
import { useStore } from '@/lib/store';

/** Keys that move the page by themselves. */
const KEYS = ['Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', ' '];

/** Weighted scrolling while the film runs. The flat page scrolls natively. */
export function SmoothScroll() {
  const mode = useStore((s) => s.mode);
  useEffect(() => {
    if (mode !== 'full' && mode !== 'lite') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 0.95 });
    let raf = requestAnimationFrame(function loop(time) {
      lenis.raf(time);
      raf = requestAnimationFrame(loop);
    });
    // the page holds still behind an open project
    const hold = (s: { panel: boolean; entered: boolean }) => (s.panel || !s.entered ? lenis.stop() : lenis.start());
    hold(useStore.getState());
    film.glide = (y, now) => {
      if (!now) return lenis.scrollTo(y, { duration: Math.min(1.2 + Math.abs(y - window.scrollY) / 9000, 3), force: true });
      // the page has just changed its length, and Lenis would stop at the old end of it
      lenis.resize();
      // drop a glide that is under way: Lenis would ignore a place it thinks it is at already
      lenis.stop();
      lenis.scrollTo(y, { immediate: true, force: true });
      hold(useStore.getState());
      // on the way back through the history Safari and Firefox move the page once more, and Lenis does not hear of it
      requestAnimationFrame(() => lenis.isScrolling !== 'smooth' && lenis.reset());
    };
    const off = useStore.subscribe(hold);
    // a turn of the wheel runs out for another second. Until then Lenis would pull the page back from wherever a key sends it
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || !KEYS.includes(e.key) || lenis.isScrolling !== 'smooth') return;
      if (e.key !== ' ' || !(e.target as Element).closest?.('button, a')) lenis.reset();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      off();
      window.removeEventListener('keydown', onKey);
      film.glide = null;
      cancelAnimationFrame(raf);
      lenis.destroy();
    };
  }, [mode]);
  return null;
}
