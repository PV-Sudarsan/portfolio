'use client';
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { display } from '@/lib/quality';
import { useStore } from '@/lib/store';
import { env, Q, snapped } from '@/lib/world';

/** How finely the film is drawn. */
export interface Level {
  /** Pixels drawn for each pixel of the page. */
  dpr: number;
  /** The city mirrored in the wet streets. */
  mirror: boolean;
  /** Steps a shaft of light is worked out in. */
  rays: number;
  /** Smoothed edges. */
  smooth: boolean;
  /** Frames a second. Below this, the next step is taken. The last step shows as blur, so it is only for a film that really stutters. */
  floor: number;
}

/**
 * What is given up when the film runs slowly, one thing at a time, the least
 * visible first. Never a tower, a letter or a person: whatever stands in the
 * picture stays in it. It does not climb back during a visit.
 */
export const LEVELS: Record<'full' | 'lite', Level[]> = {
  full: [
    { dpr: 1.75, mirror: true, rays: 26, smooth: true, floor: 40 },
    { dpr: 1.35, mirror: true, rays: 26, smooth: true, floor: 40 },
    { dpr: 1.35, mirror: false, rays: 26, smooth: true, floor: 40 },
    { dpr: 1.35, mirror: false, rays: 13, smooth: true, floor: 40 },
    { dpr: 1.35, mirror: false, rays: 13, smooth: false, floor: 40 },
    { dpr: 1, mirror: false, rays: 13, smooth: false, floor: 27 },
    { dpr: 0.75, mirror: false, rays: 10, smooth: false, floor: 0 },
  ],
  lite: [
    { dpr: 1.3, mirror: false, rays: 13, smooth: false, floor: 40 },
    { dpr: 1, mirror: false, rays: 13, smooth: false, floor: 27 },
    { dpr: 0.75, mirror: false, rays: 9, smooth: false, floor: 0 },
  ],
};

/** Pixels drawn for each pixel of the page on this screen: never finer than the screen itself, and coarser than the page only on the last step. */
export const fineness = (level: Level): [number, number] => [Math.min(1, level.dpr), level.dpr];

/** The levels that differ from each other on this screen. Where it has one pixel for each of the page, 1.75 and 1.35 are the same. */
export function levelsFor(mode: 'full' | 'lite') {
  const known = new Set<string>();
  return LEVELS[mode].filter((level) => {
    const [least, most] = fineness(level);
    const look = [Math.min(Math.max(least, window.devicePixelRatio), most), level.mirror, level.rays, level.smooth].join();
    return !known.has(look) && known.add(look);
  });
}

/** For the speed page: every step taken, and the place in the film where it happened. */
export const steps: { t: number; fps: number; level: Level }[] = [];

const LONG = 2; // seconds that are looked at together
const FAR = 24; // frames a second; a machine this slow gives up two things at once, after one look

/** Watches the frame rate, and asks for the next level when the film cannot keep up. */
export function Pace({ levels, at, onStep }: { levels: Level[]; at: number; onStep: (to: number) => void }) {
  const m = useRef({ frames: 0, time: 0, slow: 0, wait: 3 });
  // a step takes a moment to show
  useEffect(() => {
    m.current = { frames: 0, time: 0, slow: 0, wait: at ? 1.2 : 3 };
  }, [at]);
  useEffect(() => {
    // browsers slow down pages nobody is looking at; that says nothing about the machine
    const away = () => (m.current = { frames: 0, time: 0, slow: 0, wait: 1.5 });
    document.addEventListener('visibilitychange', away);
    return () => document.removeEventListener('visibilitychange', away);
  }, []);
  useFrame((_, dt) => {
    const c = m.current;
    if (at >= levels.length - 1 || env.warm || snapped() || !useStore.getState().entered) return;
    if (c.wait > 0) return void (c.wait -= dt);
    c.frames++;
    c.time += dt;
    if (c.time < LONG) return;
    const fps = c.frames / c.time;
    const jump = fps < FAR ? 2 : 1;
    // a screen that is held at 30 to save the battery never shows more, whatever is given up
    c.slow = fps < Math.min(levels[at].floor, display.rate * 0.9) ? c.slow + jump : 0;
    c.frames = c.time = 0;
    if (c.slow < 2) return;
    c.slow = 0;
    const to = Math.min(at + jump, levels.length - 1);
    steps.push({ t: env.t, fps, level: levels[to] });
    onStep(to);
  });
  // the mirror fades instead of vanishing
  useFrame((_, dt) => {
    const u = Q.uWet;
    u.value += (u.target - u.value) * (snapped() ? 1 : 1 - Math.exp(-dt * 2));
  }, -20);
  return null;
}
