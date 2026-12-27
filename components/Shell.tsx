'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { film, goToStop, keepMoment, momentLeft, stay, stopOf } from '@/lib/film';
import { detectMode, tier } from '@/lib/quality';
import { useStore } from '@/lib/store';
import { toFlat } from '@/lib/views';
import { WorldBoundary } from './WorldBoundary';
import { Curtain } from './hud/Curtain';
import { Header } from './hud/Header';
import { ProjectPanel } from './hud/ProjectPanel';
import { ScrollTracker } from './hud/ScrollTracker';
import { SmoothScroll } from './hud/SmoothScroll';
import { Track } from './hud/Track';

const Experience = dynamic(() => import('./world/Experience'), { ssr: false });
/** Only for the address /?speed. */
const SpeedTest = dynamic(() => import('./hud/SpeedTest').then((m) => m.SpeedTest), { ssr: false });
const PATIENCE = 12000; // ms the film gets to start before the flat page takes over
const TEST_PATIENCE = 120000; // the speed test wants to know how long it takes

/** Chooses the view, starts the film, and holds everything that floats over the page. */
export function Shell() {
  const mode = useStore((s) => s.mode);
  const setMode = useStore((s) => s.setMode);
  const setProgress = useStore((s) => s.setProgress);
  const isFilm = mode === 'full' || mode === 'lite';
  const entered = useStore((s) => s.entered);
  const [speed, setSpeed] = useState(false);

  useEffect(() => {
    const c = document.documentElement.classList;
    // the starter script takes this away when the others are very late. Then somebody is reading already: no curtain, no film
    const late = !c.contains('js');
    c.add('js');
    if (late) {
      setProgress(1);
      useStore.getState().enter();
    }
    const test = !late && new URLSearchParams(location.search).has('speed');
    setSpeed(test);
    setMode(late ? 'flat' : test ? tier() : detectMode());
    // small lettering on 3D screens is drawn with the page font, so it has to be here first
    document.fonts.ready.then(() => setProgress(0.35));
  }, [setMode, setProgress]);

  useEffect(() => {
    if (mode === 'pending') return;
    const c = document.documentElement.classList;
    c.toggle('film', isFilm);
    c.toggle('flat', !isFilm);
    if (!isFilm) {
      // open once the letters are the right ones, but do not wait long for them
      let live = true;
      const open = () => live && setProgress(1);
      const late = setTimeout(open, 1200);
      document.fonts.ready.then(open);
      return () => {
        live = false;
        clearTimeout(late);
      };
    }
    // the preview tools have all the time they need
    if ('__snap' in window) return;
    // browsers pause the film in a tab nobody is looking at, so the clock stops there as well
    let late = 0;
    const wait = () => {
      window.clearTimeout(late);
      if (!document.hidden) late = window.setTimeout(() => useStore.getState().progress < 1 && toFlat(), speed ? TEST_PATIENCE : PATIENCE);
    };
    wait();
    document.addEventListener('visibilitychange', wait);
    return () => {
      window.clearTimeout(late);
      document.removeEventListener('visibilitychange', wait);
    };
  }, [mode, isFilm, speed, setProgress]);

  // the entry waits for nobody: a key, a tap or a turn of the wheel, and it runs out in under a second
  useEffect(() => {
    if (!isFilm || !entered) return;
    const hurry = () => useStore.getState().setHurry();
    const kinds = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    kinds.forEach((k) => window.addEventListener(k, hurry, { passive: true }));
    return () => kinds.forEach((k) => window.removeEventListener(k, hurry));
  }, [isFilm, entered]);

  // open at the section in the address, or where the other view was left, while the curtain is still down
  useEffect(() => {
    if (mode === 'pending') return;
    const jump = (id: string) => {
      if (!id) return;
      if (isFilm) goToStop(Math.max(stopOf(id), 0), true);
      else document.getElementById(id)?.scrollIntoView({ behavior: 'instant' });
    };
    // loaded once more: open where it was left. The flat page gets back there by itself
    const moment = isFilm && !film.place ? momentLeft() : null;
    // the browser tries it too when everything has loaded, and would land in another scene
    if (moment && document.readyState !== 'complete') {
      history.scrollRestoration = 'manual';
      window.addEventListener('load', () => setTimeout(() => (history.scrollRestoration = 'auto'), 1000), { once: true });
    }
    const place = film.place || location.hash.slice(1);
    film.place = '';
    const go = () => {
      if (!moment) return jump(place);
      film.at = moment;
      stay();
    };
    // two frames: one for the new layout, one for the tracker to measure it
    let raf = requestAnimationFrame(() => (raf = requestAnimationFrame(go)));
    // Back and Forward: the browser knows the exact place. This only ends a flight that is under way
    const onPop = () => isFilm && film.glide?.(window.scrollY, true);
    const keep = () => useStore.getState().entered && keepMoment(isFilm);
    window.addEventListener('popstate', onPop);
    window.addEventListener('pagehide', keep);
    document.addEventListener('visibilitychange', keep);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pagehide', keep);
      document.removeEventListener('visibilitychange', keep);
    };
  }, [mode, isFilm]);

  return (
    <>
      {isFilm && (
        <WorldBoundary onError={toFlat}>
          <Experience />
          <div className="shade" aria-hidden="true" />
        </WorldBoundary>
      )}
      <ScrollTracker />
      <SmoothScroll />
      <Header />
      <Track />
      <ProjectPanel />
      <Curtain />
      {speed && <SpeedTest />}
    </>
  );
}
