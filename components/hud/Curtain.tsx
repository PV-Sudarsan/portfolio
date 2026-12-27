'use client';
import { useEffect, useRef, useState } from 'react';
import { learnDisplay } from '@/lib/quality';
import { useStore } from '@/lib/store';

/**
 * The black before the film: a violet ring that closes as the scene gets
 * ready. It stands exactly where the 3D eclipse stands in the first second of
 * the film, so one turns into the other. It never asks for a click.
 */
export function Curtain() {
  const mode = useStore((s) => s.mode);
  const entered = useStore((s) => s.entered);
  const enter = useStore((s) => s.enter);
  const [gone, setGone] = useState(false);
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (entered) return;
    let raf = 0;
    let shown = 0;
    let last = 0;
    const gaps: number[] = [];
    const step = (now: number) => {
      const { progress, mode: m } = useStore.getState();
      if (last) gaps.push(now - last);
      const dt = last ? Math.min(now - last, 60) : 0;
      last = now;
      // never ahead of the truth, never slower than it has to be
      shown = Math.min(progress, shown + dt / (m === 'flat' ? 160 : 900));
      ring.current?.style.setProperty('--p', shown.toFixed(3));
      if (shown < 1) return void (raf = requestAnimationFrame(step));
      learnDisplay(gaps);
      enter();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [entered, enter]);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.toggle('is-waiting', !entered);
    html.classList.toggle('is-entered', entered);
    const t = setTimeout(() => setGone(entered), entered ? 1200 : 0);
    return () => clearTimeout(t);
  }, [entered]);

  if (gone && entered) return null;
  return (
    <div className={`curtain${entered ? ' is-up' : ''}`} role="status">
      <div ref={ring} className="curtain-ring" aria-hidden="true" />
      <span className="sr-only">{entered || mode === 'flat' ? '' : 'Loading the 3D view'}</span>
    </div>
  );
}
