'use client';
import { useEffect } from 'react';
import { film, goToStop, stay, stopOf, track, WIDE } from '@/lib/film';
import { useStore } from '@/lib/store';
import { cue } from '@/lib/audio';
import { smooth } from '@/lib/curves';

/**
 * Measures the page and follows the scroll. In the film it also fades each
 * text panel in and out with the camera, and sends links and keyboard focus
 * to the right moment.
 */
export function ScrollTracker() {
  const mode = useStore((s) => s.mode);
  const isFilm = mode === 'full' || mode === 'lite';

  useEffect(() => {
    if (mode === 'pending') return;
    const panels = Array.from(document.querySelectorAll<HTMLElement>('[data-from]')).map((el) => ({ el, from: Number(el.dataset.from), to: Number(el.dataset.to ?? el.dataset.from), k: -1 }));
    const wide = window.matchMedia(WIDE);
    const root = document.documentElement;
    let raf = 0;
    let last = -1;
    let size = '';
    let long = 0;

    const update = () => {
      const t = track(window.scrollY);
      if (!isFilm) return;
      // the title has its words at the bottom, everything after it on the left; the turning point needs the whole width
      const open = wide.matches ? smooth(3.55, 3.85, t) * (1 - smooth(5.2, 5.6, t)) : 0;
      // and the last picture brings its own dark, so none of it falls on the face
      const end = smooth(film.anchors.length - 1.5, film.anchors.length - 1.15, t);
      root.style.setProperty('--shade', (smooth(0.3, 0.85, t) * (1 - 0.92 * open) * (1 - end)).toFixed(3));
      const at = Math.round(t);
      if (last >= 0 && at !== last) cue('tick');
      last = at;
      for (const p of panels) {
        const k = wide.matches ? smooth(p.from - 0.46, p.from - 0.2, t) * (1 - smooth(p.to + 0.2, p.to + 0.46, t)) : 1;
        const first = p.from === 0 ? 1 - smooth(0.1, 0.42, t) : k;
        const v = wide.matches ? first : 1;
        if (Math.abs(v - p.k) < 0.002) continue;
        p.k = v;
        p.el.style.setProperty('--k', v.toFixed(3));
        p.el.classList.toggle('is-off', v < 0.05);
      }
    };
    const measure = () => {
      const vh = window.innerHeight;
      const was = { size, long };
      size = `${window.innerWidth} ${vh}`;
      long = root.scrollHeight;
      const max = long - vh;
      const y = window.scrollY;
      const inside = (v: number) => Math.min(Math.max(v, 0), max);
      const stops = Array.from(document.querySelectorAll<HTMLElement>('[data-stop]'));
      if (wide.matches || !isFilm) {
        film.anchors = stops.map((el) => {
          const r = el.getBoundingClientRect();
          return inside(r.top + y + r.height / 2 - vh / 2);
        });
        film.leaves = film.anchors;
      } else {
        // the words scroll through the lower half: arrive with their first line in the middle of the screen, leave when the last one is up
        const text = stops.map((el) => (el.querySelector('.panel') ?? el).getBoundingClientRect());
        film.anchors = text.map((r, i) => (i ? inside(r.top + y - vh * Math.max(0.5, 0.67 - r.height / vh / 2)) : 0));
        film.leaves = text.map((r, i) => (i ? Math.max(film.anchors[i], inside(r.bottom + y - vh * 0.9)) : 0));
      }
      // full screen, a turned phone, developer tools: the film stays where it is. An address bar that moves changes nothing
      if (isFilm && was.size && was.size !== size && was.long !== long) stay();
      update();
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    // links inside the page go to the moment the camera arrives, not to the top edge of a section
    const onClick = (e: MouseEvent) => {
      if (!isFilm || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element).closest?.('a[href^="#"]');
      const id = a?.getAttribute('href')?.slice(1);
      if (!id || id === 'main') return;
      const i = stopOf(id);
      if (i < 0) return;
      e.preventDefault();
      history.pushState(null, '', `#${id}`);
      goToStop(i);
      // the browser would move the reading position to the section as well
      const section = document.getElementById(id);
      if (!section) return;
      section.tabIndex = -1;
      section.focus({ preventScroll: true });
    };
    // tabbing to something in a faded panel brings its scene up
    const onFocus = (e: FocusEvent) => {
      if (!isFilm) return;
      const panel = (e.target as Element).closest?.<HTMLElement>('[data-from]');
      if (panel?.classList.contains('is-off')) goToStop(Number(panel.dataset.from));
    };

    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', measure);
    document.addEventListener('click', onClick);
    document.addEventListener('focusin', onFocus);
    measure();
    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', measure);
      document.removeEventListener('click', onClick);
      document.removeEventListener('focusin', onFocus);
      root.style.removeProperty('--shade');
      panels.forEach(({ el }) => {
        el.style.removeProperty('--k');
        el.classList.remove('is-off');
      });
    };
  }, [mode, isFilm]);
  return null;
}
