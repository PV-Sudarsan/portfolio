'use client';
import { useEffect, useRef, useState } from 'react';
import { film } from '@/lib/film';
import { card, display } from '@/lib/quality';
import { STOP, STOP_COUNT } from '@/lib/stops';
import { scroll, useStore } from '@/lib/store';
import { levelsFor, steps } from '../world/Pace';

/** What the numbers in the table are called. */
const NAMES: [number, string][] = [
  [STOP.top, 'Title'],
  [STOP.about, 'Above the city'],
  [STOP.build, 'Streets'],
  [STOP.route, 'Pipeline'],
  [STOP.blackout, 'Attack'],
  [STOP.shield, 'SEC and shield'],
  [STOP.soc, 'SOC room'],
  [STOP.vapt, 'VAPT tower'],
  [STOP.identity, 'Microsoft 365 gate'],
  [STOP.vaults, 'Vaults'],
  [STOP.toolkit, 'Skills rack'],
  [STOP.projects, 'Projects'],
  [STOP.proof, '1000 score'],
  [STOP.contact, 'Last picture'],
];
const nameOf = (stop: number) => [...NAMES].reverse().find(([from]) => stop >= from)?.[1] ?? '';

interface Row {
  name: string;
  frames: number[];
}

const fps = (ms: number) => (ms > 0 ? Math.round(1000 / ms) : 0);
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / Math.max(a.length, 1);
/** Average of the slowest hundredth. */
const worst = (a: number[]) => {
  const s = [...a].sort((x, y) => y - x);
  return mean(s.slice(0, Math.max(Math.ceil(s.length / 100), 1)));
};

/**
 * The speed test, only at /?speed. It plays the whole film by itself, then
 * shows how fast this machine drew each part. Nothing is sent anywhere: the
 * visitor copies the result.
 */
export function SpeedTest() {
  const entered = useStore((s) => s.entered);
  const mode = useStore((s) => s.mode);
  const [at, setAt] = useState(0);
  const [report, setReport] = useState('');
  const [copied, setCopied] = useState(false);
  const text = useRef<HTMLTextAreaElement>(null);
  const isFilm = mode === 'full' || mode === 'lite';

  useEffect(() => {
    if (!entered || !isFilm || report) return;
    // ?speed=0.2 plays it five times as fast, for testing the test
    const long = Number(new URLSearchParams(location.search).get('speed')) || 1;
    const entry = 7.5 * long;
    const travel = 1.7 * long;
    const rest = 0.75 * long;
    const rows: Row[] = [{ name: 'Entry', frames: [] }];
    let raf = 0;
    let last = performance.now();
    const start = last;
    const frame = (now: number) => {
      const dt = now - last;
      last = now;
      const time = (now - start) / 1000;
      const k = Math.max(time - entry, 0) / (travel + rest);
      const stop = Math.min(Math.floor(k), STOP_COUNT - 1);
      const part = Math.min(((k - stop) * (travel + rest)) / travel, 1);
      const from = film.anchors[stop] ?? 0;
      const to = film.anchors[stop + 1] ?? from;
      const ease = part * part * (3 - 2 * part);
      window.scrollTo({ top: from + (to - from) * ease, behavior: 'instant' });
      const name = time < entry ? 'Entry' : nameOf(Math.round(scroll.t));
      if (rows[rows.length - 1].name !== name) rows.push({ name, frames: [] });
      if (time > 0.3 && dt > 0) rows[rows.length - 1].frames.push(dt);
      setAt(Math.min(time / (entry + (STOP_COUNT - 1) * (travel + rest) + rest), 1));
      if (k < STOP_COUNT - 1 + rest / (travel + rest)) raf = requestAnimationFrame(frame);
      else setReport(write(rows, mode as 'full' | 'lite', start / 1000, (now - start) / 1000));
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [entered, isFilm, mode, report]);

  if (!entered) return null;
  if (!isFilm) return <p className="speed speed-run">The speed test needs the 3D view, and this device cannot show it.</p>;
  if (!report)
    return (
      <p className="speed speed-run" role="status">
        Speed test running, {Math.round(at * 100)}%. Please leave this page open and do not touch it.
      </p>
    );
  const copy = async () => {
    text.current?.select();
    try {
      await navigator.clipboard.writeText(report);
    } catch {
      // the modern way needs https, and the test address has none
      document.execCommand('copy');
    }
    setCopied(true);
  };
  return (
    <div className="speed speed-done" role="dialog" aria-label="Speed test result">
      <p>The test is finished. Copy this text and send it.</p>
      <textarea ref={text} readOnly value={report} rows={Math.min(report.split('\n').length, 24)} aria-label="Result" />
      <p className="speed-go">
        <button type="button" className="btn" onClick={copy}>
          {copied ? 'Copied' : 'Copy the result'}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => location.reload()}>
          Run it again
        </button>
      </p>
    </div>
  );
}

/** `ready`: seconds from opening the page to the first picture. */
function write(rows: Row[], mode: 'full' | 'lite', ready: number, seconds: number) {
  const all = rows.flatMap((r) => r.frames);
  const canvas = document.querySelector<HTMLCanvasElement>('.world canvas');
  const gl = canvas?.getContext('webgl2');
  const line = (name: string, f: number[]) => `${name.padEnd(20)}${String(fps(mean(f))).padStart(5)}${String(fps(worst(f))).padStart(9)}${String(f.filter((x) => x > 25).length).padStart(8)}${String(f.filter((x) => x > 50).length).padStart(8)}`;
  const now = steps.length ? steps[steps.length - 1].level : levelsFor(mode)[0];
  return [
    `Speed test of the portfolio, ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`,
    `Graphics card: ${gl ? card(gl) || 'not told by the browser' : 'none'}`,
    `Window ${innerWidth} x ${innerHeight}, screen pixels ${devicePixelRatio}, film drawn at ${canvas?.width} x ${canvas?.height}`,
    `Version ${mode}, ${navigator.hardwareConcurrency ?? '?'} processor threads, ${Math.round(seconds)} seconds`,
    `Ready to play ${ready.toFixed(1)} seconds after opening the page. This screen shows up to ${Math.round(display.rate)} pictures a second`,
    '',
    `${'Part'.padEnd(20)}${'fps'.padStart(5)}${'slowest'.padStart(9)}${'>25 ms'.padStart(8)}${'>50 ms'.padStart(8)}`,
    ...rows.filter((r) => r.frames.length > 2).map((r) => line(r.name, r.frames)),
    line('Whole film', all),
    '',
    steps.length ? `Made lighter ${steps.length} time${steps.length > 1 ? 's' : ''}: ${steps.map((s) => `${nameOf(Math.round(s.t))} at ${Math.round(s.fps)} fps`).join(', ')}` : 'Never had to be made lighter',
    `At the end: ${now.dpr} x resolution, mirror ${now.mirror ? 'on' : 'off'}, ${now.rays} light steps, edge smoothing ${now.smooth ? 'on' : 'off'}`,
    navigator.userAgent,
  ].join('\n');
}
