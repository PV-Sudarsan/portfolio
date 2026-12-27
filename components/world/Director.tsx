'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { cue } from '@/lib/audio';
import { beatsFor, BREATH, entryMove, entryRate, landing, loadingRing, SCORE } from '@/lib/entry';
import { layout } from '@/lib/outline';
import { firstShow } from '@/lib/quality';
import { site } from '@/content/site';
import { scroll, useStore } from '@/lib/store';
import { STOP } from '@/lib/stops';
import { clamp01, easeInOut, easeOut, env, lerp, pace, smooth, snapped, through, U } from '@/lib/world';
import { sky } from './Sky';
import { SHOTS } from './shots';
import type { Lamp } from './shots/types';
import { farewell, poster, type Farewell, type Poster } from './title';

/** Where to fly when a project is opened. The yard fills this in, one entry per project. */
export const dives = new Map<string, { eye: THREE.Vector3; look: THREE.Vector3 }>();

/** Width of the name on one line, in capital heights. */
export const NAME_ROW = layout(site.first, 'tower', 0.035).width;

/* ------------------------------------------------------------------ */
/* Timed moments. They start at a place in the film and then run on a   */
/* clock, so the blow lands with the same weight however people scroll. */
/* Scrolling back rewinds them; scrolling on runs them out faster       */
/* ------------------------------------------------------------------ */

/** The lights go out row by row, coming toward us. Seconds to metres from the plaza. */
const OUT = 1.7;
const darkness = (s: number) => through(s, [[0, 0], [0.12, 14], [OUT, 470]]);
/** DEVOPS is torn apart once it is dark. */
const TEAR = 0.8;
/** SEC: light gathers high up, it drops, time slows for the last metres, and it lands. */
export const FALL = { drop: 0.5, slow: 1.05, land: 2.15 };
const SLOW_FROM = 0.86; // how far down it is when time slows
const fallen = (s: number) => {
  if (s <= FALL.drop) return 0;
  if (s < FALL.slow) return SLOW_FROM * Math.pow((s - FALL.drop) / (FALL.slow - FALL.drop), 2);
  return s >= FALL.land ? 1 : lerp(SLOW_FROM, 1, Math.pow((s - FALL.slow) / (FALL.land - FALL.slow), 1.5));
};

/** Closer to you by this much, in metres, while the last picture stands. */
const CREEP = 2.2;

/** Moves a clock toward its end or back to its start. */
const run = (now: number, on: boolean, dt: number, end: number, back: number) => Math.min(Math.max(now + (on ? dt : -dt * back), 0), end);

/** Tall screens get the same shot from further back; anything in between is blended. */
function rigFor(width: number, height: number) {
  const aspect = width / Math.max(height, 1);
  const wide = clamp01((aspect - 0.75) / 0.75);
  const title = poster(width, height, NAME_ROW);
  const home = farewell(width, height, NAME_ROW);
  const pos: THREE.Vector3[] = [];
  const look: THREE.Vector3[] = [];
  const start: number[] = [];
  const steps: number[] = [];
  SHOTS.forEach((s, i) => {
    const l = new THREE.Vector3(...s.look);
    const back = lerp(s.back ?? 1.55, 1, wide);
    start.push(pos.length);
    if (i === STOP.top) {
      pos.push(new THREE.Vector3(0, title.y, title.z));
      l.set(0, title.y + Math.sin(title.pitch) * 80, title.z - Math.cos(title.pitch) * 80);
    } else if (i === STOP.contact) {
      pos.push(new THREE.Vector3(...home.pos));
      l.set(...home.ahead).multiplyScalar(80).add(pos[pos.length - 1]);
    } else pos.push(new THREE.Vector3(...s.pos).sub(l).multiplyScalar(back).add(l));
    look.push(l);
    const via = i < SHOTS.length - 1 ? (s.via ?? []) : [];
    via.forEach((v) => {
      pos.push(new THREE.Vector3(...v.pos));
      look.push(new THREE.Vector3(...v.look));
    });
    steps.push(via.length + 1);
  });
  const shift = SHOTS.map((s, i) => {
    if (i === STOP.contact) return [0, home.rise];
    const t = s.tall ?? [0, 0.16];
    return [lerp(t[0], s.shift[0], wide), lerp(t[1], s.shift[1], wide)];
  });
  const ring = SHOTS.map((s, i) => {
    if (i === STOP.top) return { side: 0, up: title.ring.up, size: title.ring.size };
    if (i === STOP.contact) return home.ring;
    return { side: s.ring?.[0] ?? 0, up: s.ring?.[1] ?? 5.14, size: s.ringSize ?? 1 };
  });
  return {
    pos: new THREE.CatmullRomCurve3(pos, false, 'centripetal'),
    look: new THREE.CatmullRomCurve3(look, false, 'centripetal'),
    last: pos.length - 1,
    start,
    steps,
    shift,
    ring,
    title,
    home,
  };
}

const lampA = new THREE.Vector3();
const lampB = new THREE.Vector3();
const tintA = new THREE.Color();
const tintB = new THREE.Color();

function moveLamp(light: THREE.PointLight | null, a: Lamp | undefined, b: Lamp | undefined, k: number, gain: number) {
  if (!light) return;
  const from = a ?? b;
  const to = b ?? a;
  if (!from || !to) {
    light.intensity = 0;
    return;
  }
  light.position.copy(lampA.set(...from.at).lerp(lampB.set(...to.at), k));
  light.color.copy(tintA.set(from.color).lerp(tintB.set(to.color), k));
  light.intensity = lerp(a ? a.power : 0, b ? b.power : 0, k) * gain;
}

/** What the effects and the roof need to know about the shot. */
export const frame = { shafts: 1, bars: 0, title: null as Poster | null, home: null as Farewell | null };

/**
 * Runs first on every frame. It turns the page scroll into a place in the
 * film, plays the timed moments (entry, blackout, SEC, the score, the ending),
 * slows time down around them, and moves the camera, the lens and the lamps.
 */
export function Director() {
  const size = useThree((s) => s.size);
  const entered = useStore((s) => s.entered);
  // measured again when the curtain goes up: the words are in their final place by then
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rig = useMemo(() => rigFor(size.width, size.height), [size.width, size.height, entered]);
  // asked again on every frame: somebody who feels dizzy can switch it on in the middle of the film
  const less = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)'), []);

  // the words of the title, the shield and the ending come with the hit: app/film.css
  useEffect(() => {
    const c = document.documentElement.classList;
    const all = ['is-lit', 'is-safe', 'is-home'];
    c.remove(...all);
    return () => c.remove(...all);
  }, []);

  const key = useRef<THREE.PointLight>(null);
  const rim = useRef<THREE.PointLight>(null);
  const fill = useRef<THREE.PointLight>(null);

  const mem = useRef({
    started: false,
    entered: false,
    lit: false,
    take: 0,
    up: false,
    out: 0,
    tear: 0,
    tearing: false,
    fall: 0,
    guard: 0,
    reach: 0,
    force: 1,
    struck: -9,
    bow: 0,
    safe: false,
    home: false,
    cut: -1,
    look: new THREE.Vector3(),
    p: new THREE.Vector3(),
    l: new THREE.Vector3(),
    was: new THREE.Vector3(),
    dir: new THREE.Vector3(),
    fog: new THREE.Color(),
    bars: 0,
    px: 0,
    py: 0,
  });

  useFrame((state, delta) => {
    const m = mem.current;
    const snap = snapped();
    const store = useStore.getState();
    const dt = Math.min(delta, 0.05);
    env.step = snap ? 1 : dt;
    env.real = snap ? (snap.time ?? 20) : env.real + dt;

    // Next and Previous moved the page on while the film waited behind an open project: the camera is inside that one now
    const moved = !snap && env.dive >= 1 && store.last !== null && store.last !== env.inside;
    if (moved) {
      env.inside = store.last;
      env.t = scroll.t;
    }

    // the place in the film
    const before = env.t;
    if (!m.started) env.intro = 0;
    env.t = snap ? snap.t : store.entered ? env.t + (scroll.t - env.t) * (1 - Math.exp(-dt * 3.3)) : scroll.t;
    if (Math.abs(scroll.t - env.t) < 0.0004 && !snap) env.t = scroll.t;
    const v = snap || dt <= 0 ? 0 : THREE.MathUtils.clamp((env.t - before) / dt, -4, 4);
    env.speed += (v - env.speed) * (1 - Math.exp(-dt * 4));
    const t = env.t;
    const beats = (env.beats = beatsFor(size.width, size.height));

    /* ---------- the entry ---------- */
    if (snap) env.intro = snap.intro ?? 99;
    else if (store.entered) {
      env.calm = less.matches;
      if (!m.entered) {
        m.entered = true;
        m.take = store.take;
        // no show for people who asked for less movement, or who arrive in the middle of the film
        if (env.calm || t > 0.5) env.intro = beats.words;
        else if (!firstShow()) env.intro = landing(beats, 7) - beats.fall;
        if (env.intro < beats.hit) cue('entry');
      }
      // turning the sound on at the title plays the entry once more
      if (store.take !== m.take) {
        m.take = store.take;
        env.intro = 0;
        m.lit = false;
        document.documentElement.classList.remove('is-lit');
        cue('entry');
      }
      // whoever scrolls, taps or types is not made to wait
      const was = env.intro;
      env.intro += dt * (env.intro < beats.hit + 0.5 && (store.hurry || t > 0.04) ? 7 : 1);
      const passed = (at: number) => was < at && env.intro >= at;
      for (let i = 0; i < 8; i++) if (passed(landing(beats, i))) cue('letter', i);
      const breath = beats.hit - landing(beats, 7) - 0.15;
      if (passed(beats.hit - breath) && !store.hurry) cue('breath', breath);
      if (passed(beats.hit)) cue('hit');
    }
    const k = env.intro;
    if (!m.lit && k >= beats.words) {
      m.lit = true;
      document.documentElement.classList.add('is-lit');
    }

    // the city goes up as the camera comes over the roof
    env.build = lerp(0, 0.4, smooth(0.25, 1, t)) + lerp(0, 0.45, smooth(1, 2, t)) + lerp(0, 0.35, smooth(2, 2.9, t));

    /* ---------- the attack ---------- */
    const { blackout, shield } = STOP;
    // whoever asked for less movement gets the result, not the show. So does whoever opens the page further on
    const live = m.entered || Boolean(snap);
    const skip = env.calm || (!live && t > shield + 0.5);
    // and nothing is played behind the curtain
    const dark = t > blackout - 0.5 && (live || skip);
    const late = skip ? 1000 : t > blackout + 0.35 ? 3 : 1;
    // the blow stays on the plaza: it does not follow someone who has already left
    const near = 1 - smooth(shield + 0.45, shield + 0.8, t);
    // nor does the sound of it play for someone who only flies past
    const heard = t < shield && scroll.t < shield + 0.6;
    if (snap) m.out = snap.out ?? (dark ? OUT : 0);
    else {
      const was = m.out;
      m.out = run(m.out, dark, dt * late, OUT, 2.2);
      if (was === 0 && m.out > 0 && heard) cue('blackout');
    }
    env.dark = darkness(m.out);
    // for everything that is simply on or off, somewhere in the middle of it
    env.power = 1 - smooth(0.75, 1.15, m.out);
    if (snap) m.tear = snap.tear ?? (dark && t > blackout - 0.3 ? TEAR : 0);
    else {
      const was = m.tear;
      m.tear = run(m.tear, m.out >= OUT * 0.86 && t > blackout - 0.34, dt * late, TEAR, 2);
      m.tearing = m.tear > was;
      if (was === 0 && m.tear > 0 && heard) cue('tear');
    }
    env.shut = 1 - easeOut(m.tear / TEAR, 4);
    env.rip = m.tear <= 0 ? -1 : snap ? (m.tear < TEAR ? m.tear : 9) : skip ? 9 : Math.max(env.rip, 0) + env.dt;
    env.breach = 250 * smooth(blackout - 0.42, shield - 0.3, t) * smooth(0, 0.45, m.tear);

    /* ---------- the answer ---------- */
    // a shield raised by hand stays up until the film goes back past the moment it fell
    if (store.raised && t > shield - 0.3) m.up = true;
    if (store.raised && (t < blackout - 0.32 || (m.up && t < shield - 0.34))) store.setRaise(0, false);
    if (!store.raised) m.up = false;
    const drop = t > shield - 0.34 || (store.raised && t > blackout - 0.3);
    const gather = Math.max(smooth(blackout + 0.2, shield - 0.34, t) * 0.55, store.raise);
    if (snap) {
      m.fall = snap.fall ?? (drop ? FALL.land : 0);
      env.charge = snap.charge ?? (m.fall > 0 ? 1 : gather);
      env.sec = fallen(m.fall);
      env.impact = snap.impact ?? (env.sec >= 1 ? 9 : -1);
    } else {
      m.fall = run(m.fall, drop && m.tear >= TEAR, dt * (skip ? 1000 : t > shield + 0.45 ? 4 : 1), FALL.land, 1.6);
      env.charge += ((m.fall > 0 ? 1 : gather) - env.charge) * (1 - Math.exp(-dt * 6));
      env.sec = fallen(m.fall);
      if (env.sec < 1) env.impact = -1;
      else if (env.impact < 0) {
        env.impact = skip ? 9 : 0;
        // somebody who rocks back and forth over it gets one full blow, not a flicker
        m.force = smooth(0.6, 2, env.real - m.struck);
        m.struck = env.real;
        if (near > 0.2 && m.force > 0.3) cue('impact');
      }
    }
    const age = env.impact;
    if (m.safe !== age >= 0) {
      m.safe = age >= 0;
      document.documentElement.classList.toggle('is-safe', m.safe);
    }
    // when SEC lifts off again on the way back, the shield closes over the plaza and its light goes with it
    if (age >= 0) {
      m.guard = Math.min(Math.max(m.guard + dt / 0.6, m.force), 1); // without a full blow to cover it, the light comes back gently
      env.shield = age > 4 ? 1000 : Math.pow(age, 1.25) * 118;
      m.reach = Math.min(env.shield, 900);
    } else {
      m.guard = snap ? 0 : Math.max(m.guard - dt / 0.6, 0);
      env.shield = env.calm ? 0 : m.reach * Math.pow(m.guard, 3);
    }
    const blow = age < 0 ? 0 : Math.exp(-age * 4.2) * near * m.force;

    /* ---------- the score, and the last shot ---------- */
    const { proof, contact } = STOP;
    if (snap) env.score = snap.score ?? (t > proof - 0.35 ? 9 : -1);
    // on the way back it stands until it is out of the picture
    else if (t < proof - 0.8) env.score = -1;
    else if (env.score >= 0) env.score += env.dt * (t > proof + 0.2 ? 4 : 1);
    else if (m.entered) {
      // on a flight to the last picture nobody waits for it: it stands there before it comes into view, at about t 21.45
      const past = env.calm || scroll.t > proof + 0.25;
      if (past && t < proof - 0.5) env.score = 9;
      else if (t > proof - 0.3) {
        env.score = env.calm || t > proof + 0.3 ? 9 : 0;
        if (env.score === 0 && !past) cue('score');
      }
    }
    // first the streets behind it fall asleep, then the city wakes up
    env.wake = snap?.wake ?? (t < proof + 0.34 ? smooth(proof + 0.1, proof + 0.34, t) - 1 : smooth(proof + 0.34, contact - 0.12, t));
    // you: a dark shape in front of the fire, a breath, and then the hit
    // it stays until you are out of the picture again: one turn of the wheel does not undo it
    const home = t > contact - (env.bow >= 0 ? 0.21 : 0.07);
    if (snap) m.bow = snap.bow ?? (home ? 9 : 0);
    else if (home && m.entered) {
      if (m.bow === 0) cue('final');
      m.bow = env.calm ? 9 : m.bow + dt;
    } else m.bow = Math.max(Math.min(m.bow, BREATH) - dt * 3, 0); // back over the hit at once: played backwards it would flash and shake again
    env.bow = m.bow > 0 ? m.bow - BREATH : -BREATH;
    if (m.home !== env.bow >= 0) {
      m.home = env.bow >= 0;
      document.documentElement.classList.toggle('is-home', m.home);
    }

    /* ---------- film time ---------- */
    // it drags before a blow, stops dead as the blow lands, then rushes
    env.rate = 1;
    if (snap) env.rate = snap.rate ?? 1;
    else if (t < 0.6 && m.entered && !env.calm) env.rate = entryRate(k, beats);
    else if (drop && age < 0 && m.fall > FALL.drop) env.rate = lerp(1, through(m.fall, [[FALL.slow - 0.12, 1], [FALL.slow + 0.1, 0.13], [FALL.land, 0.05]]), near);
    else if (age >= 0 && age < 1) env.rate = lerp(1, through(age, [[0, 0.05], [0.012, 0.1], [0.05, 1.7], [1, 1]]), near);
    env.dt = snap ? 1 : dt * env.rate;
    env.time = snap ? (snap.time ?? 20) : env.time + env.dt;
    if (!snap && env.impact >= 0) env.impact += env.dt;

    // a flash with every blow, and the shake that goes with it
    const hit = k < beats.hit ? 0 : Math.exp(-(k - beats.hit) * 3.4) * (1 - smooth(0.2, 0.8, t));
    const last = env.bow < 0 ? 0 : Math.exp(-env.bow * 3.4);
    const full = env.score < SCORE[3] ? 0 : Math.exp(-(env.score - SCORE[3]) * 4) * (t < proof + 0.3 ? 1 : 0);
    env.flash = Math.max(blow, hit * 0.75, last * 0.6, full * 0.45);
    let thud = 0;
    if (env.score >= 0 && env.score < 3) for (const land of SCORE) if (env.score > land) thud = Math.max(thud, Math.exp(-(env.score - land) * 10) * (land === SCORE[3] ? 0.5 : 0.3));
    if (t < 0.5 && k < beats.hit) for (let i = 0; i < 8; i++) if (k > landing(beats, i)) thud = Math.max(thud, Math.exp(-(k - landing(beats, i)) * 11) * 0.34);
    const rip = m.tearing || snap ? Math.exp(-m.tear * 4) * 0.55 * near * Number(m.tear > 0 && m.tear < TEAR) : 0;
    env.shake = env.calm ? 0 : Math.max(age < 0 ? 0 : Math.exp(-age * 3) * near * m.force, hit * 0.6, last * 0.5, thud, rip);

    // the title rains in slow motion; the first turn of the wheel lets it go. The ending hangs in the air again
    const hang = Math.max(smooth(beats.hit + 0.9, beats.hit + 2.6, k) * (1 - smooth(0.12, 0.55, t)), smooth(contact - 0.35, contact - 0.1, t));
    env.rain = lerp(1, 0.13, hang);

    U.uTime.value = env.time;
    U.uBuild.value = env.build;
    U.uPower.value = env.power;
    U.uDark.value = env.dark;
    U.uBreach.value = env.breach;
    U.uShield.value = env.shield;
    U.uSweep.value = age < 0 ? 0.15 : 1;
    U.uWake.value = env.wake;
    U.uFlash.value = env.flash;

    /* ---------- camera ---------- */
    const i = Math.min(Math.floor(clamp01(t / (SHOTS.length - 1)) * (SHOTS.length - 1)), SHOTS.length - 2);
    const a = SHOTS[i];
    const b = SHOTS[i + 1];
    const raw = clamp01(t - i);
    const f = pace(raw, lerp(a.hold ?? 0.72, b.hold ?? 0.72, raw), a.leave ?? 2.4, b.arrive ?? 2.4);
    const u = (rig.start[i] + f * rig.steps[i]) / rig.last;
    rig.pos.getPoint(u, m.p);
    rig.look.getPoint(u, m.l);

    // the entry: a close shot, a cut, and then the camera comes toward you
    const show = 1 - smooth(0, 0.3, t);
    const move = entryMove(env.calm ? 99 : k, beats, rig.title.frame, loadingRing(size.width, size.height));
    const cut = k < beats.outline ? 0 : k < beats.cut ? 1 : 2;
    if (show > 0) {
      m.dir.copy(m.p).sub(m.l).normalize();
      m.p.addScaledVector(m.dir, move.back * show);
      m.l.addScaledVector(m.dir, move.back * show);
    }

    // the ending: closer and closer, for as long as anybody looks
    if (env.bow > 0) m.p.addScaledVector(m.dir.set(...rig.home.ahead), (env.calm ? 0 : CREEP) * (1 - Math.exp(-env.bow / 8)) * smooth(contact - 0.2, contact, t));

    // flying into a project
    if (store.slug) env.inside = store.slug;
    // real time, not film time: on a slow device the project still opens in about a second
    env.dive = snap ? (snap.dive ?? 0) : clamp01(env.dive + ((store.slug ? 1 : -1) * Math.min(delta, 0.35)) / 1.05);
    if (store.slug && !store.panel && env.dive >= 1) store.show();
    const target = env.inside ? dives.get(env.inside) : undefined;
    const dive = target ? easeInOut(env.dive) : 0;
    if (target) {
      m.p.lerp(target.eye, dive);
      m.l.lerp(target.look, dive);
    }
    if (!store.slug && env.dive <= 0) env.inside = null;

    // the operator: pointer parallax, a slow drift, and the shake of a hard landing
    const far = Math.min(m.p.distanceTo(m.l), 110);
    const reach = far * 0.02 * (1 - dive);
    m.px += (state.pointer.x - m.px) * (1 - Math.exp(-dt * 3));
    m.py += (state.pointer.y - m.py) * (1 - Math.exp(-dt * 3));
    let jx = 0;
    let jy = 0;
    if (!snap && !env.calm) {
      m.p.x += (m.px + Math.sin(env.real * 0.31) * 0.16) * reach;
      m.p.y += (m.py * 0.6 + Math.sin(env.real * 0.43 + 1.3) * 0.12) * reach;
      // one hard drop, then a heavy sway: never a buzz
      const s = env.shake * env.shake;
      jx = Math.sin(env.real * 31) * s * 0.012;
      jy = -Math.cos(env.real * 23) * s * 0.02;
    }

    // between two low cameras the curve can sag below the street
    m.p.y = Math.max(m.p.y, 1.6);

    const cam = state.camera as THREE.PerspectiveCamera;
    if (snap || moved || !m.started || !store.entered || (cut !== m.cut && show > 0.5)) {
      m.started = true;
      cam.position.copy(m.p);
      m.look.copy(m.l);
    } else {
      const s = 1 - Math.exp(-dt * 9);
      cam.position.lerp(m.p, s);
      m.look.lerp(m.l, s);
    }
    m.cut = cut;
    if (snap || dt <= 0) env.drive.set(0, 0, 0);
    else env.drive.lerp(m.dir.copy(cam.position).sub(m.was).divideScalar(dt), 1 - Math.exp(-dt * 8));
    m.was.copy(cam.position);
    cam.lookAt(m.look);
    const lean = lerp(a.roll ?? 0, b.roll ?? 0, f) * (1 - dive);
    if (!env.calm) cam.rotateZ((lean * Math.PI) / 180 - env.speed * 0.035);
    env.focus.copy(m.look);

    // lens: focal length, a push when moving fast, and the subject's place in the frame
    const push = env.calm ? 0 : Math.min(Math.abs(env.speed), 2.5) * 4;
    const zoom = lerp(1, move.zoom, show);
    const wide = lerp(lerp(a.fov, b.fov, f) + push, 34, dive);
    cam.fov = (Math.atan(Math.tan((wide * Math.PI) / 360) / zoom) * 360) / Math.PI;
    const side = [0, 1].map((n) => lerp(rig.shift[i][n], rig.shift[i + 1][n], f) * (1 - dive));
    const ox = -(side[0] + jx) + (move.x - 0.5) * zoom * show;
    const oy = side[1] + jy + (move.y - 0.5) * zoom * show;
    cam.setViewOffset(size.width, size.height, ox * size.width, oy * size.height, size.width, size.height);

    /* ---------- the eclipse ---------- */
    const ra = rig.ring[i];
    const rb = rig.ring[i + 1];
    const turn = (lerp(ra.side, rb.side, f) * Math.PI) / 180;
    const up = (lerp(ra.up, rb.up, f) * Math.PI) / 180;
    U.uSunDir.value.set(Math.sin(turn) * Math.cos(up), Math.sin(up), -Math.cos(turn) * Math.cos(up));
    U.uSunR.value = 0.172 * lerp(ra.size, rb.size, f);
    // the entry: a thin ring, a hair of light before the hit, then it flares and settles
    const { outline, hit: h } = beats;
    const dawn = through(k, [[0, 0.62], [outline, 0.62], [h - 1, 0.6], [h - 0.12, 0.2], [h + 0.1, 1.35], [h + 1.6, 1]]);
    const burst = through(k, [[0, 0.1], [outline, 0.14], [h - 1, 0.3], [h - 0.12, 0.02], [h + 0.12, 1.75], [h + 2.2, 1]]);
    // the attack chokes it to a thread; the shield gives it back. Only the blow ends the dark, however fast somebody scrolls:
    // `near` lets it fade for those who have left before it came
    const choke = smooth(0.5, 1.4, m.out) * near * (1 - m.guard);
    const night = (1 - env.power) * near * (1 - m.guard);
    U.uSun.value = lerp(a.sun, b.sun, f) * dawn * lerp(1, 0.32, choke) * (1 + blow * 0.9);
    U.uCorona.value = lerp(a.corona ?? 1, b.corona ?? 1, f) * burst * lerp(1, 0.25, choke) * (1 + blow * 1.5);
    U.uBead.value = env.bow < 0 ? 0 : (1 + 0.8 * Math.exp(-env.bow * 2.5)) * smooth(contact - 0.2, contact - 0.1, t);
    sky.uOpen.value = smooth(beats.cut - 0.05, beats.cut + 0.6, k);
    frame.shafts = lerp(a.shafts ?? 1, b.shafts ?? 1, f) * (1 - dive);
    frame.title = rig.title;
    frame.home = rig.home;
    // black bars above and below for the big moments
    const still = env.calm ? 0 : 1;
    const bars = still * Math.max(smooth(0.05, outline, k) * (1 - smooth(h + 0.1, h + 1.1, k)) * show, smooth(0.1, FALL.slow, m.fall) * (age < 0 ? (drop ? 1 : 0) : 1 - smooth(0.5, 1.5, age)) * near, smooth(proof + 0.5, proof + 0.72, t) * (1 - smooth(0.25, 1.2, env.bow)));
    // the entry moves them itself. After that they glide, also when somebody scrolls back past a hit
    m.bars = snap || k < h + 1.1 ? bars : m.bars + (bars - m.bars) * (1 - Math.exp(-dt * 6));
    frame.bars = m.bars;

    /* ---------- air and lamps ---------- */
    const between = lerp(a.fog, b.fog, f);
    const fog = lerp(between, a.aloft ?? between, smooth(0, 0.35, f) * (1 - smooth(0.65, 1, f)));
    U.uFog.value = fog;
    const mist = state.scene.fog as THREE.FogExp2 | null;
    if (mist) {
      // the same as skyBase() in lib/glsl.ts, straight ahead
      mist.density = fog * 0.85;
      cam.getWorldDirection(m.dir);
      const s = Math.max(m.dir.dot(U.uSunDir.value), 0);
      const s5 = Math.pow(s, 5) * 0.034 * U.uSun.value;
      const s24 = Math.pow(s, 24) * 0.05 * U.uSun.value;
      mist.color.copy(m.fog.setRGB(0.0036 + 0.105 * s5 + 0.3 * s24, 0.002 + 0.028 * s5 + 0.03 * s24, 0.0165 + 0.6 * s5 + s24));
    }
    // before the hit only the light from behind is on
    const lampsOn = smooth(h - 0.02, h + 0.25, k);
    const gain = lerp(1, 0.2, night);
    moveLamp(key.current, a.key, b.key, f, gain * lampsOn);
    moveLamp(rim.current, a.rim, b.rim, f, Math.max(lampsOn, 0.16 * smooth(beats.cut, beats.first, k)) * (1 + hit * 1.6));
    moveLamp(fill.current, a.fill, b.fill, f, lampsOn);

    // reflections glide across metal: a full sweep with the hit, then a little with the scroll
    state.scene.environmentRotation.set(0, lerp(-2.6, 0.35, easeOut((k - h) / 2.6, 2)) + t * 0.55 + Math.sin(env.real * 0.12) * 0.16, 0);
    state.scene.environmentIntensity = lerp(0.03, 1, lampsOn) * lerp(1, 0.14, night);
  }, -10);

  return (
    <>
      <pointLight ref={key} decay={2} />
      <pointLight ref={rim} decay={2} />
      <pointLight ref={fill} decay={2} />
    </>
  );
}
