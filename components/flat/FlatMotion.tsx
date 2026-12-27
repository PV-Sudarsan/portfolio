'use client';
import { useEffect } from 'react';
import { useStore } from '@/lib/store';

/**
 * Everything that moves on the flat page is CSS. This only tells it when:
 *   [data-live]   gets .is-in once seen, and .is-on while on screen
 *   [data-track]  gets --p, 0 to 1 as it crosses the screen
 *   [data-tilt]   leans toward the pointer
 */
export function FlatMotion() {
  const flat = useStore((s) => s.mode === 'flat');
  const entered = useStore((s) => s.entered);

  useEffect(() => {
    if (!flat || !entered) return;
    const live = Array.from(document.querySelectorAll<HTMLElement>('[data-live]'));
    const lines = Array.from(document.querySelectorAll<HTMLElement>('.stretch'));
    /** Finds the letter width at which each headline line exactly fills its row. */
    const fit = () => {
      const probe = [50, 100, 150].map((s) => {
        lines.forEach((el) => (el.style.fontStretch = `${s}%`));
        return lines.map((el) => {
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect().width;
        });
      });
      lines.forEach((el, i) => {
        el.style.removeProperty('font-stretch');
        const room = el.parentElement!.clientWidth * 0.985;
        const [a, b, c] = probe.map((w) => w[i]);
        const s = room >= b ? 100 + (50 * (room - b)) / Math.max(c - b, 1) : 50 + (50 * (room - a)) / Math.max(b - a, 1);
        el.style.setProperty('--wide', String(Math.round(Math.min(Math.max(s, 50), 150) - 50)));
      });
    };
    fit();
    window.addEventListener('resize', fit);
    const tracked = Array.from(document.querySelectorAll<HTMLElement>('[data-track]'));
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm) {
      live.forEach((el) => el.classList.add('is-in'));
      tracked.forEach((el) => el.style.setProperty('--p', el.dataset.track === 'hero' ? '0' : '.62'));
      return () => {
        window.removeEventListener('resize', fit);
        live.forEach((el) => el.classList.remove('is-in'));
        tracked.forEach((el) => el.style.removeProperty('--p'));
      };
    }

    const seen = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) e.target.classList.add('is-in');
        }),
      { rootMargin: '0px 0px -28% 0px' },
    );
    const onScreen = new Set<HTMLElement>();
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      // read everything first, then write, so the browser lays the page out once
      const next = Array.from(onScreen, (el) => {
        const r = el.getBoundingClientRect();
        return [el, el.dataset.track === 'hero' ? -r.top / r.height : (vh - r.top) / (vh + r.height)] as const;
      });
      next.forEach(([el, p]) => el.style.setProperty('--p', Math.min(Math.max(p, 0), 1).toFixed(4)));
    };
    const ask = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    const near = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const el = e.target as HTMLElement;
        el.classList.toggle('is-on', e.isIntersecting);
        if (el.dataset.track === undefined) return;
        if (e.isIntersecting) onScreen.add(el);
        else onScreen.delete(el);
      });
      ask();
    });
    live.forEach((el) => {
      seen.observe(el);
      near.observe(el);
    });
    tracked.forEach((el) => near.observe(el));
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);

    // plates lean toward the pointer; a finger has nothing to lean toward
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    const plates = fine ? Array.from(document.querySelectorAll<HTMLElement>('[data-tilt]')) : [];
    const lean = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', ((e.clientX - r.left) / r.width).toFixed(3));
      el.style.setProperty('--my', ((e.clientY - r.top) / r.height).toFixed(3));
    };
    const rest = (e: PointerEvent) => {
      const el = e.currentTarget as HTMLElement;
      el.style.removeProperty('--mx');
      el.style.removeProperty('--my');
    };
    plates.forEach((el) => {
      el.addEventListener('pointermove', lean);
      el.addEventListener('pointerleave', rest);
    });

    return () => {
      seen.disconnect();
      near.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      window.removeEventListener('resize', fit);
      live.forEach((el) => el.classList.remove('is-in', 'is-on'));
      tracked.forEach((el) => {
        el.classList.remove('is-on');
        el.style.removeProperty('--p');
      });
      plates.forEach((el) => {
        el.removeEventListener('pointermove', lean);
        el.removeEventListener('pointerleave', rest);
      });
    };
  }, [flat, entered]);
  return null;
}
