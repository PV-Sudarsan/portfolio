import { scroll } from './store';
import { STOP } from './stops';
import * as synth from './synth';

/** Moments that make a sound. Nothing plays until the visitor turns sound on. */
export type Cue = 'entry' | 'letter' | 'breath' | 'hit' | 'blackout' | 'tear' | 'raise' | 'drop' | 'impact' | 'score' | 'final' | 'open' | 'close' | 'tick';

let letGo: (() => void) | null = null;

/** `n` is the number of the letter, or a length in seconds. */
const PLAY: Record<Cue, (d: synth.Desk, t: number, n: number) => void> = {
  entry: synth.ignite,
  letter: synth.letter,
  breath: synth.breath,
  hit: synth.arrival,
  raise: (d, t) => (letGo = synth.charge(d, t)),
  drop: () => letGo?.(),
  blackout: synth.blackout,
  tear: synth.tear,
  impact: synth.impact,
  score: synth.score,
  final: synth.finale,
  open: synth.opening,
  close: synth.closing,
  tick: synth.tick,
};

let ac: AudioContext | null = null;
let desk: synth.Desk;
let master: GainNode;
let under: ReturnType<typeof synth.bed>;
let timer = 0;
let on = false;
let nextBar = 0;
let nextBeat = 0;
let lastTick = 0;
/** The drums play up until then, after a big arrival. */
let loud = 0;

/** How hard the drums play at each part of the film. */
function drive(t: number, now: number) {
  if (now < loud && (t < 1.2 || t > STOP.contact - 0.4)) return 0.9;
  if (t < 1.2) return 0.3;
  if (t < STOP.blackout - 0.48) return 0.62;
  if (t < STOP.shield - 0.25) return 0; // the lights are out
  if (t < STOP.soc - 0.4) return 1;
  if (t < STOP.projects - 0.5) return 0.4;
  if (t < STOP.proof - 0.5) return 0.55;
  if (t < STOP.contact - 0.4) return 1;
  return 0.3;
}

function conduct() {
  if (!ac || !on) return;
  const now = ac.currentTime;
  const level = drive(scroll.t, now);
  under.chord.setTargetAtTime(level === 0 ? 0.05 : 0.16 + level * 0.07, now, 0.6);
  if (now + 0.25 > nextBar) {
    const at = Math.max(nextBar, now + 0.05);
    if (level > 0) synth.march(desk, at, level);
    nextBar = at + synth.BAR;
  }
  if (level === 0 && now > nextBeat) {
    synth.heartbeat(desk, now + 0.05);
    nextBeat = now + 1.25;
  }
}

function start() {
  ac = new AudioContext({ latencyHint: 'interactive' });
  master = ac.createGain();
  master.gain.value = 0;
  // a limiter, so a landing never clips
  const lid = ac.createDynamicsCompressor();
  lid.threshold.value = -12;
  lid.knee.value = 10;
  lid.ratio.value = 12;
  lid.attack.value = 0.003;
  lid.release.value = 0.22;
  master.connect(lid).connect(ac.destination);
  desk = synth.makeDesk(ac, master);
  under = synth.bed(desk, ac.currentTime);
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) void ac.suspend();
    else if (on) void ac.resume();
  });
}

/** Called from the Sound button, so the browser allows it. With `replay` the entry starts over and brings its own sounds. */
export function setSoundEnabled(next: boolean, replay = false) {
  if (next === on) return;
  on = next;
  // an iPhone on silent plays nothing, not even right after somebody has asked for it
  const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
  if (session) session.type = on ? 'playback' : 'auto';
  if (on) {
    if (!ac) start();
    void ac!.resume();
    const now = ac!.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(0.85, now, 0.08);
    // turning it on is worth hearing
    if (!replay) synth.hello(desk, now + 0.05);
    // the drums wait for the hit
    nextBar = replay ? Infinity : now + 1.9;
    timer = window.setInterval(conduct, 90);
  } else if (ac) {
    window.clearInterval(timer);
    master.gain.cancelScheduledValues(ac.currentTime);
    master.gain.setTargetAtTime(0, ac.currentTime, 0.12);
    window.setTimeout(() => !on && void ac?.suspend(), 700);
  }
}

export function cue(name: Cue, n = 0) {
  if (!on || !ac) return;
  const now = ac.currentTime;
  if (name === 'tick') {
    // a fast scroll passes many stops: let only some of them click
    if (now - lastTick < 0.16) return;
    lastTick = now;
  }
  if (name === 'impact') nextBar = now + 1.1;
  if (name === 'entry') nextBar = Infinity;
  if (name === 'hit' || name === 'final') {
    nextBar = now + (name === 'hit' ? 1 : 2.1);
    loud = nextBar + 4 * synth.BAR;
  }
  PLAY[name](desk, now + 0.01, n);
}
