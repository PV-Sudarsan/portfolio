'use client';
import { useEffect, useRef } from 'react';
import { scroll } from '@/lib/store';

/** How far along you are: a container riding down a rail at the edge of the screen. */
export function Track() {
  const car = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const loop = () => {
      const k = scroll.t / Math.max(scroll.count - 1, 1);
      if (Math.abs(k - shown) > 0.0005) {
        shown = k;
        car.current?.style.setProperty('--at', k.toFixed(4));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="track" aria-hidden="true">
      <span ref={car} />
    </div>
  );
}
