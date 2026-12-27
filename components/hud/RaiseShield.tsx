'use client';
import { useEffect, useRef } from 'react';
import { site } from '@/content/site';
import { cue } from '@/lib/audio';
import { goToStop } from '@/lib/film';
import { STOP } from '@/lib/stops';
import { useStore } from '@/lib/store';

const FILL = 1.15; // seconds of holding
const DRAIN = 0.5; // seconds back to nothing after letting go
const TOUCH = 20; // ms; no hand presses and lets go this fast

/**
 * Hold it and the shield comes down on the attack. It is an extra: scrolling on
 * does the same. It works with a mouse, a finger, Enter and Space, and a plain
 * click from a screen reader is enough. While it is held, the section around it
 * gets --raise, 0 to 1.
 */
export function RaiseShield() {
  const ref = useRef<HTMLButtonElement>(null);
  const hand = useRef({ held: false, raf: 0, last: 0, down: 0 });

  useEffect(() => {
    const el = ref.current!;
    const h = hand.current;
    // once it is out of sight on the flat page it can be held again. In the film the director decides
    const seen = new IntersectionObserver(([e]) => {
      const { mode, raised, setRaise } = useStore.getState();
      if (e.isIntersecting || mode !== 'flat' || !raised) return;
      setRaise(0, false);
      show(0);
    });
    const show = (v: number) => {
      el.style.setProperty('--raise', v.toFixed(3));
      el.closest<HTMLElement>('[data-stop]')?.style.setProperty('--raise', v.toFixed(3));
    };
    seen.observe(el);
    const off = useStore.subscribe((s, was) => s.raise !== was.raise && show(s.raise));
    return () => {
      off();
      seen.disconnect();
      cancelAnimationFrame(h.raf);
    };
  }, []);

  const done = () => {
    hand.current.held = false;
    useStore.getState().setRaise(1, true);
    navigator.vibrate?.(60);
    goToStop(STOP.shield);
  };
  const step = (now: number) => {
    const h = hand.current;
    const { raise, raised, setRaise } = useStore.getState();
    const dt = Math.min((now - h.last) / 1000, 0.1);
    h.last = now;
    h.raf = 0;
    if (raised) return;
    const next = Math.min(Math.max(raise + (h.held ? dt / FILL : -dt / DRAIN), 0), 1);
    if (next >= 1) return done();
    setRaise(next);
    if (next > 0 || h.held) h.raf = requestAnimationFrame(step);
  };
  const hold = () => {
    const h = hand.current;
    if (h.held || useStore.getState().raised) return;
    h.held = true;
    cue('raise');
    if (h.raf) return;
    h.last = performance.now();
    h.raf = requestAnimationFrame(step);
  };
  const letGo = () => {
    if (!hand.current.held) return;
    hand.current.held = false;
    cue('drop');
  };
  const key = (e: React.KeyboardEvent) => e.key === 'Enter' || e.key === ' ';

  return (
    <button
      ref={ref}
      type="button"
      className="raise"
      // Lenis ends every glide when a finger moves, and this finger still lies here when the flight to the shield begins
      data-lenis-prevent-touch
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        hand.current.down = e.timeStamp;
        e.currentTarget.setPointerCapture(e.pointerId);
        hold();
      }}
      onPointerUp={letGo}
      onPointerCancel={letGo}
      onLostPointerCapture={letGo}
      onBlur={letGo}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if (!key(e)) return;
        e.preventDefault();
        if (!e.repeat) hold();
      }}
      onKeyUp={(e) => {
        if (!key(e)) return;
        e.preventDefault();
        letGo();
      }}
      // screen readers and voice control click without holding anything down. Some browsers report that as a press of no length
      onClick={(e) => {
        const nobody = e.detail === 0 || (e.nativeEvent as PointerEvent).pointerType === '' || e.timeStamp - hand.current.down < TOUCH;
        if (nobody && !useStore.getState().raised) done();
      }}
    >
      <span>{site.blackout.raise}</span>
    </button>
  );
}
