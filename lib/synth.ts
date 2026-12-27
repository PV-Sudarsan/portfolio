import { BREATH, SCORE } from './entry';

/**
 * The instruments. Every sound on the site is built here from oscillators and
 * noise: nothing is recorded, downloaded or borrowed. Each voice schedules
 * itself at time `t` and cleans up after itself, so the same code can also be
 * rendered offline by tools/listen.mjs.
 */
export interface Desk {
  ac: BaseAudioContext;
  /** Straight to the mix. */
  dry: AudioNode;
  /** Into the hall. */
  wet: AudioNode;
  noise: AudioBuffer;
  /** Soft distortion, shared. */
  heat: Float32Array<ArrayBuffer>;
}

export function makeDesk(ac: BaseAudioContext, out: AudioNode): Desk {
  const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const n = noise.getChannelData(0);
  let s = 1;
  for (let i = 0; i < n.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    n[i] = s / 2147483648 - 1;
  }
  // a big concrete hall: noise that dies away, darker as it goes
  const len = Math.floor(ac.sampleRate * 3.4);
  const hall = ac.createBuffer(2, len, ac.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = hall.getChannelData(c);
    let low = 0;
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const k = i / len;
      low += (s / 2147483648 - 1 - low) * (0.55 - 0.47 * k);
      d[i] = low * Math.pow(1 - k, 2.6) * (i < 600 ? i / 600 : 1);
    }
  }
  const room = ac.createConvolver();
  room.buffer = hall;
  const send = ac.createGain();
  send.gain.value = 0.55;
  send.connect(room).connect(out);
  const heat = new Float32Array(257);
  for (let i = 0; i < 257; i++) heat[i] = Math.tanh((i / 128 - 1) * 2.6);
  return { ac, dry: out, wet: send, noise, heat };
}

/** Gain that jumps to `peak` and falls away over `len` seconds. */
function fall(d: Desk, t: number, peak: number, len: number, attack = 0.004) {
  const g = d.ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  return g;
}
function tone(d: Desk, type: OscillatorType, f: number, t: number, len: number) {
  const o = d.ac.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  o.start(t);
  o.stop(t + len + 0.05);
  return o;
}
function hiss(d: Desk, t: number, len: number) {
  const b = d.ac.createBufferSource();
  b.buffer = d.noise;
  b.loop = true;
  b.start(t, (t * 0.37) % 1.5);
  b.stop(t + len + 0.05);
  return b;
}
function filter(d: Desk, type: BiquadFilterType, f: number, q = 0.7) {
  const n = d.ac.createBiquadFilter();
  n.type = type;
  n.frequency.value = f;
  n.Q.value = q;
  return n;
}

/** A deep hit whose pitch drops through the floor. */
export function boom(d: Desk, t: number, gain = 0.9, from = 150, to = 31, len = 2.6) {
  const o = tone(d, 'sine', from, t, len);
  o.frequency.exponentialRampToValueAtTime(to, t + 0.42);
  const drive = d.ac.createWaveShaper();
  drive.curve = d.heat;
  const g = fall(d, t, gain, len);
  o.connect(drive).connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
  const n = hiss(d, t, 0.2);
  const ng = fall(d, t, gain * 0.7, 0.16, 0.002);
  n.connect(filter(d, 'lowpass', 420)).connect(ng).connect(d.dry);
}

/** Something very heavy made of steel. */
export function clang(d: Desk, t: number, gain = 0.3, f = 98, len = 2.4) {
  [1, 1.47, 2.09, 2.56, 3.43, 4.17, 5.33].forEach((m, i) => {
    const o = tone(d, 'sine', f * m, t, len);
    const g = fall(d, t, (gain / (1 + i * 0.55)) * 0.7, len * (1 - i * 0.105), 0.002);
    o.connect(g);
    g.connect(d.dry);
    g.connect(d.wet);
  });
  const n = hiss(d, t, 0.12);
  const g = fall(d, t, gain * 0.9, 0.1, 0.001);
  n.connect(filter(d, 'bandpass', 2600, 0.8)).connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
}

/** Air rushing in; it stops dead at `t + len`. */
export function riser(d: Desk, t: number, len = 1.4, gain = 0.16) {
  const n = hiss(d, t, len);
  const f = filter(d, 'bandpass', 260, 1.1);
  f.frequency.setValueAtTime(260, t);
  f.frequency.exponentialRampToValueAtTime(5200, t + len);
  const g = d.ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + len);
  g.gain.setValueAtTime(0, t + len + 0.01);
  n.connect(f).connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
}

/** Low brass from the back of the hall. */
export function brass(d: Desk, t: number, notes: number[], len = 2.4, gain = 0.12) {
  const f = filter(d, 'lowpass', 180, 1.4);
  f.frequency.setValueAtTime(180, t);
  f.frequency.exponentialRampToValueAtTime(1900, t + 0.12);
  f.frequency.exponentialRampToValueAtTime(240, t + len);
  const g = d.ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.05);
  g.gain.setValueAtTime(gain, t + len * 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  const drive = d.ac.createWaveShaper();
  drive.curve = d.heat;
  notes.forEach((n) =>
    [-7, 6].forEach((cents) => {
      const o = tone(d, 'sawtooth', n, t, len);
      o.detune.value = cents;
      o.connect(f);
    }),
  );
  f.connect(drive).connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
}

/** Skin drums, tuned low. */
export function drum(d: Desk, t: number, f: number, gain: number, len = 0.34) {
  const o = tone(d, 'sine', f * 2.1, t, len);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
  const g = fall(d, t, gain, len, 0.002);
  o.connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
  const n = hiss(d, t, 0.05);
  const ng = fall(d, t, gain * 0.35, 0.04, 0.001);
  n.connect(filter(d, 'bandpass', f * 14, 0.9)).connect(ng).connect(d.dry);
}

/** A stick on the rim. */
export function rim(d: Desk, t: number, gain = 0.1) {
  const n = hiss(d, t, 0.06);
  const g = fall(d, t, gain, 0.055, 0.001);
  n.connect(filter(d, 'bandpass', 3400, 2.2)).connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
}

/** A loose contact. */
export function spark(d: Desk, t: number, gain = 0.07) {
  [0, 0.031, 0.05, 0.11].forEach((dt, i) => {
    const n = hiss(d, t + dt, 0.03);
    const g = fall(d, t + dt, gain * (1 - i * 0.18), 0.022, 0.001);
    n.connect(filter(d, 'highpass', 2600)).connect(g).connect(d.dry);
  });
}

/** Electricity dying: everything slides down and stops. */
export function powerDown(d: Desk, t: number, gain = 0.2) {
  [220, 331, 110].forEach((f, i) => {
    const o = tone(d, i === 2 ? 'sawtooth' : 'triangle', f, t, 1.7);
    o.frequency.exponentialRampToValueAtTime(f * 0.09, t + 1.6);
    const g = fall(d, t, gain * (i === 2 ? 0.5 : 0.8), 1.65, 0.01);
    o.connect(filter(d, 'lowpass', 1400)).connect(g);
    g.connect(d.dry);
    g.connect(d.wet);
  });
}

/** Hydraulics letting go. */
export function release(d: Desk, t: number, len = 0.7, gain = 0.1) {
  const n = hiss(d, t, len);
  const f = filter(d, 'bandpass', 3000, 0.7);
  f.frequency.setValueAtTime(3000, t);
  f.frequency.exponentialRampToValueAtTime(700, t + len);
  const g = fall(d, t, gain, len, 0.03);
  n.connect(f).connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
}

const BEAT = 60 / 92;
export const BAR = BEAT * 4;
const KICK = 'x..x..x...x.x...';
const LOW = '..x..x..x..x..xx';
const HIGH = '....x..x....x.x.';
const RIM = 'x.xxx.xxx.xxx.xx';

/** One bar of the march. `level` 0..1 brings the instruments in one by one. */
export function march(d: Desk, t: number, level: number) {
  const step = BEAT / 4;
  for (let i = 0; i < 16; i++) {
    const at = t + i * step + (i % 2 ? step * 0.1 : 0);
    if (KICK[i] === 'x' && (level > 0.35 || i === 0 || i === 6)) drum(d, at, 46, 0.62 * (0.45 + level * 0.55), 0.42);
    if (level > 0.45 && LOW[i] === 'x') drum(d, at, 82, 0.2 * level, 0.26);
    if (level > 0.7 && HIGH[i] === 'x') drum(d, at, 142, 0.17 * level, 0.2);
    if (level > 0.25 && RIM[i] === 'x') rim(d, at, 0.026 * level * (i % 4 === 0 ? 1.7 : 1));
  }
}

/** Two thumps, far away. All that is left in the dark. */
export function heartbeat(d: Desk, t: number, gain = 0.4) {
  drum(d, t, 38, gain, 0.4);
  drum(d, t + 0.27, 35, gain * 0.72, 0.42);
}

/** The bed under everything: a low chord and rain. Returns a dimmer for the chord. */
export function bed(d: Desk, t: number) {
  const chord = d.ac.createGain();
  chord.gain.setValueAtTime(0, t);
  const f = filter(d, 'lowpass', 210, 0.9);
  const sway = d.ac.createOscillator();
  sway.frequency.value = 0.045;
  const depth = d.ac.createGain();
  depth.gain.value = 95;
  sway.connect(depth).connect(f.frequency);
  sway.start(t);
  const stop: (AudioScheduledSourceNode)[] = [sway];
  [36.71, 36.9, 73.42, 110, 146.6].forEach((hz, i) => {
    const o = d.ac.createOscillator();
    o.type = i < 3 ? 'sawtooth' : 'triangle';
    o.frequency.value = hz;
    const g = d.ac.createGain();
    g.gain.value = [0.3, 0.3, 0.2, 0.16, 0.1][i];
    o.connect(g).connect(f);
    o.start(t);
    stop.push(o);
  });
  f.connect(chord);
  chord.connect(d.dry);
  const rain = d.ac.createBufferSource();
  rain.buffer = d.noise;
  rain.loop = true;
  const wash = d.ac.createGain();
  wash.gain.value = 0.02;
  rain.connect(filter(d, 'highpass', 1100)).connect(filter(d, 'lowpass', 6200)).connect(wash).connect(d.dry);
  rain.start(t);
  stop.push(rain);
  return { chord: chord.gain, rain: wash.gain, stop: () => stop.forEach((s) => s.stop()) };
}

/* the moments of the film */

/** One blow, for sound that is turned on in the middle of the film. */
export function hello(d: Desk, t: number) {
  riser(d, t, 0.36, 0.2);
  boom(d, t + 0.36, 0.95, 170, 29, 3.4);
  clang(d, t + 0.36, 0.26, 73.4, 3);
  brass(d, t + 0.36, [36.71, 73.42, 110], 3, 0.15);
}
/** The entry begins: a ring lights up in an empty hall. */
export function ignite(d: Desk, t: number) {
  const f = filter(d, 'lowpass', 70, 2.2);
  f.frequency.setValueAtTime(70, t);
  f.frequency.exponentialRampToValueAtTime(520, t + 2.1);
  const g = d.ac.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 2);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 3);
  [36.71, 36.95, 55].forEach((hz) => tone(d, 'sawtooth', hz, t, 3).connect(f));
  f.connect(g);
  g.connect(d.dry);
  g.connect(d.wet);
  drum(d, t + 0.1, 36, 0.5, 0.6);
}
/** Letter `i` of the name hits the roof. Each one a little harder than the last. */
export function letter(d: Desk, t: number, i: number) {
  const up = i / 7;
  drum(d, t, 41 + up * 8, 0.6 + up * 0.3, 0.55);
  drum(d, t + 0.012, 84 + up * 26, 0.24 + up * 0.14, 0.24);
  clang(d, t, 0.06 + up * 0.09, 49 * Math.pow(2, i / 12), 0.9 + up);
}
/** Everybody breathes in. */
export function breath(d: Desk, t: number, len: number) {
  riser(d, t, len, 0.17);
}
/** The name burns and the photo comes up; then the drums walk in. */
export function arrival(d: Desk, t: number) {
  boom(d, t, 1, 185, 28, 3.8);
  clang(d, t, 0.34, 73.4, 3.4);
  brass(d, t + 0.01, [36.71, 73.42, 110, 146.83], 3.4, 0.19);
  [0.49, 0.65, 0.82].forEach((dt, i) => drum(d, t + dt, 62 + i * 14, 0.42 + i * 0.1, 0.3));
}
/** Power building up under the hand. Call what it returns to let it go. */
export function charge(d: Desk, t: number, len = 1.15) {
  const out = d.ac.createGain();
  const f = filter(d, 'lowpass', 240, 3);
  f.frequency.setValueAtTime(240, t);
  f.frequency.exponentialRampToValueAtTime(2400, t + len);
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.13, t + len);
  out.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.25);
  [55, 82.5, 110.6].forEach((hz) => {
    const o = tone(d, 'sawtooth', hz, t, len + 0.3);
    o.frequency.exponentialRampToValueAtTime(hz * 2, t + len);
    o.connect(f);
  });
  f.connect(out);
  out.connect(d.dry);
  out.connect(d.wet);
  return () => {
    const now = d.ac.currentTime;
    out.gain.cancelScheduledValues(now);
    out.gain.setTargetAtTime(0, now, 0.07);
  };
}
export function blackout(d: Desk, t: number) {
  powerDown(d, t);
  spark(d, t + 0.35);
  spark(d, t + 0.9, 0.05);
  boom(d, t + 1.15, 0.5, 80, 27, 2.2);
}
export function impact(d: Desk, t: number) {
  boom(d, t, 1, 190, 28, 3.8);
  clang(d, t, 0.42, 65.4, 3.6);
  clang(d, t + 0.05, 0.16, 146.8, 2.2);
  brass(d, t + 0.02, [36.71, 73.42, 87.31, 110], 3.6, 0.2);
  release(d, t + 0.25, 1.6, 0.09);
}
export function opening(d: Desk, t: number) {
  release(d, t, 0.6, 0.11);
  clang(d, t + 0.04, 0.12, 130, 1);
  boom(d, t + 0.86, 0.4, 110, 38, 1.2);
}
export function closing(d: Desk, t: number) {
  clang(d, t, 0.13, 104, 0.9);
  boom(d, t, 0.34, 100, 40, 0.9);
}
export function tick(d: Desk, t: number) {
  rim(d, t, 0.05);
  drum(d, t, 120, 0.05, 0.09);
}
/** The word torn apart: steel screaming, then two blocks hitting the ground. */
export function tear(d: Desk, t: number) {
  [0, 0.05, 0.11].forEach((dt, i) => clang(d, t + dt, 0.24 - i * 0.05, 61 + i * 23, 1.6));
  spark(d, t + 0.02, 0.09);
  spark(d, t + 0.3, 0.06);
  boom(d, t, 0.8, 120, 26, 2.6);
}
/** The score lands one digit at a time, each a little higher. */
export function score(d: Desk, t: number) {
  SCORE.forEach((dt, i) => {
    drum(d, t + dt, 44 + i * 5, 0.75, 0.6);
    clang(d, t + dt, 0.2 + i * 0.05, 65.4 * [1, 1.125, 1.26, 1.5][i], 1.6 + i * 0.5);
  });
  brass(d, t + SCORE[3] + 0.01, [65.4, 98, 130.8], 3, 0.15);
}
/** A breath in front of the fire, and then the hit that brings you to light. */
export function finale(d: Desk, t: number) {
  riser(d, t, BREATH, 0.14);
  boom(d, t + BREATH, 0.95, 170, 29, 3.6);
  brass(d, t + BREATH, [36.71, 73.42, 110, 146.83], 4, 0.18);
  clang(d, t + BREATH + 0.02, 0.2, 73.4, 3);
}
