/**
 * Runs the film's director without a browser or a picture: scrolls through the
 * film up and down, at several speeds and window shapes, and reports every
 * value that jumps from one frame to the next. A jump is only right together
 * with a hit (the title, the lights going out, SEC, the 1000, the ending).
 *
 *   node tools/sweep.mjs                 all sweeps, only what is not a hit
 *   node tools/sweep.mjs --all           hits as well
 *   node tools/sweep.mjs --root <folder> another copy of the project
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? undefined : (process.argv[i + 1] ?? true);
};
const ROOT = resolve(arg('root') ?? join(import.meta.dirname, '..'));
const ALL = process.argv.includes('--all');
const need = createRequire(join(ROOT, 'package.json'));
const ts = need('typescript');
const THREE = need('three');
const DT = 1 / 60;

/** A film that can be moved on frame by frame. `first`: the entry plays from its beginning. */
export function film({ width = 1440, height = 900, calm = false, first = false } = {}) {
  const log = [];
  const clock = { now: 0 };
  const classes = new Set();
  const media = { calm };
  const wide = width >= 821 && height >= 540 && width >= height;
  globalThis.window = {
    matchMedia: (q) => ({
      get matches() {
        return /reduced-motion/.test(q) ? media.calm : /min-width: 821px/.test(q) ? wide : false;
      },
      addEventListener() {},
      removeEventListener() {},
    }),
    innerWidth: width,
    innerHeight: height,
    scrollY: 0,
  };
  const set = (c, on) => {
    if (on === classes.has(c)) return;
    log.push([clock.now, (on ? '+' : '-') + c]);
    if (on) classes.add(c);
    else classes.delete(c);
  };
  globalThis.document = {
    documentElement: {
      classList: { add: (...c) => c.forEach((x) => set(x, true)), remove: (...c) => c.forEach((x) => set(x, false)), toggle: set },
      style: { setProperty() {}, removeProperty() {} },
    },
    querySelector: () => null,
    querySelectorAll: () => [],
    getElementById: () => null,
  };

  // the few parts of React and three-fiber the director uses
  const kept = [];
  let at = 0;
  const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
  const remember = (make, deps) => {
    const i = at++;
    if (!kept[i] || !same(kept[i].deps, deps)) kept[i] = { deps, value: make() };
    return kept[i].value;
  };
  const lights = [];
  const state = { size: { width, height }, camera: new THREE.PerspectiveCamera(40, width / height, 0.1, 3000), scene: new THREE.Scene(), pointer: { x: 0, y: 0 } };
  state.scene.fog = new THREE.FogExp2(0, 0.01);
  let onFrame = null;
  const element = (type, props) => {
    if (type === 'pointLight' && props.ref && !props.ref.current) lights.push((props.ref.current = new THREE.PointLight()));
    return null;
  };
  const stubs = {
    react: { useRef: (v) => remember(() => ({ current: v }), []), useMemo: remember, useEffect: (f, d) => void remember(() => f() ?? null, d) },
    'react/jsx-runtime': { Fragment: 'f', jsx: element, jsxs: () => null },
    '@react-three/fiber': { useFrame: (f) => void (onFrame = f), useThree: (pick) => pick(state) },
    three: THREE,
  };
  const loaded = new Map();
  const load = (file) => {
    if (loaded.has(file)) return loaded.get(file).exports;
    const m = { exports: {} };
    loaded.set(file, m);
    if (file.endsWith('.json')) {
      m.exports = JSON.parse(readFileSync(file, 'utf8'));
      m.exports.default = m.exports;
      return m.exports;
    }
    const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } });
    const get = (id) => {
      if (stubs[id]) return stubs[id];
      const path = id.startsWith('@/') ? join(ROOT, id.slice(2)) : id.startsWith('.') ? resolve(dirname(file), id) : null;
      if (!path) return need(id);
      if (basename(path) === 'quality') return { firstShow: () => first, card: () => '', display: { rate: 60 } };
      if (basename(path) === 'audio') return { cue: (name, x) => void log.push([clock.now, `cue ${name}${typeof x === 'number' && x ? ` ${+x.toFixed(2)}` : ''}`]), setSoundEnabled() {} };
      if (basename(path) === 'Sky') return { sky: { uOpen: { value: 0 } } };
      const found = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'].map((e) => path + e).find((p) => existsSync(p) && statSync(p).isFile());
      if (!found) throw new Error(`${id} not found, asked for by ${file}`);
      return load(found);
    };
    new Function('require', 'module', 'exports', outputText)(get, m, m.exports);
    return m.exports;
  };

  const shop = load(join(ROOT, 'lib/store.ts'));
  const { useStore: store, scroll } = shop;
  shop.useStore = Object.assign((pick) => pick(store.getState()), store);
  const director = load(join(ROOT, 'components/world/Director.tsx'));
  const { env, U } = load(join(ROOT, 'lib/world.ts'));
  const render = () => {
    at = 0;
    director.Director();
  };
  const step = (dt = DT, n = 1) => {
    for (let i = 0; i < n; i++) {
      clock.now += dt;
      onFrame(state, dt);
    }
  };
  render();
  /** Opens the film at `t` and lets everything come to rest. */
  const start = (t, rest = 900) => {
    store.getState().setMode('full');
    scroll.t = env.t = t;
    step(DT, 5);
    store.getState().enter();
    render();
    step(DT, rest);
  };
  return { store, scroll, env, U, state, lights, classes, log, clock, media, step, start, render, load, director };
}

/** Everything a visitor would notice if it jumped. */
function look(f) {
  const { env, U, state, lights } = f;
  const c = state.camera;
  const { frame } = f.director;
  const one = {
    sun: U.uSun.value, corona: U.uCorona.value, 'size of the ring': U.uSunR.value, fog: U.uFog.value * 100, power: env.power, 'city asleep': env.wake < 0 ? 1 - 0.9 * (env.wake + 1) : 0.1 + 1.1 * env.wake,
    red: env.breach / 250, rain: env.rain, flash: env.flash, shake: env.shake, charge: env.charge, sec: env.sec, shut: env.shut, build: env.build, bars: frame.bars, shafts: frame.shafts, bead: U.uBead.value,
    reflections: state.scene.environmentIntensity, 'turn of the reflections': state.scene.environmentRotation.y, lens: c.fov / 40, 'frame x': (c.view?.offsetX ?? 0) / state.size.width, 'frame y': (c.view?.offsetY ?? 0) / state.size.height,
  };
  ['key lamp', 'rim lamp', 'fill lamp'].forEach((n, i) => (one[n] = Math.log10(1 + lights[i].intensity / 50) / 3));
  return { one, turn: c.quaternion.clone(), at: c.position.clone(), lamps: lights.map((l) => l.position.clone()) };
}

/** Scrolls from one place to another at a steady speed and returns every jump: [place, what, before, after, was there a hit]. */
export function sweep(from, to, speed, size = {}) {
  const f = film(size);
  f.start(from);
  f.log.length = 0;
  const dir = Math.sign(to - from);
  const jumps = [];
  let [a, b] = [null, look(f)];
  let hit = 0;
  let left = 60 * 200;
  while (dir * (to - f.env.t) > 0.004 && left-- > 0) {
    const { impact, bow, score, rip, power } = f.env;
    f.scroll.t += dir * speed * DT;
    if (dir * (f.scroll.t - to) > 0) f.scroll.t = to;
    f.step();
    // a new hit covers a change of light for a few frames. Played backwards nothing covers anything
    const { SCORE } = f.load(join(ROOT, 'lib/entry.ts'));
    if ((impact < 0 && f.env.impact >= 0) || (bow < 0 && f.env.bow >= 0) || (rip < 0 && f.env.rip >= 0) || SCORE.some((s) => score < s && f.env.score >= s && f.env.score < 4) || (f.env.power < power && dir > 0)) hit = 3;
    else hit = Math.max(hit - 1, 0);
    const c = look(f);
    const add = (what, x, y) => jumps.push([f.env.t, what, x, y, hit > 0]);
    for (const k of Object.keys(c.one)) {
      const [now, was] = [Math.abs(c.one[k] - b.one[k]), a ? Math.abs(b.one[k] - a.one[k]) : 0];
      if (now > 0.1 && now > 3 * was) add(k, b.one[k], c.one[k]);
    }
    const [turn, turned] = [(c.turn.angleTo(b.turn) * 180) / Math.PI, a ? (b.turn.angleTo(a.turn) * 180) / Math.PI : 0];
    if (turn > 1.2 && turn > 3 * turned) add('direction of the camera', turned, turn);
    const [way, went] = [c.at.distanceTo(b.at), a ? b.at.distanceTo(a.at) : 0];
    if (way > 1 && way > 3 * went) add('place of the camera', went, way);
    c.lamps.forEach((l, i) => {
      const [d, e] = [l.distanceTo(b.lamps[i]), a ? b.lamps[i].distanceTo(a.lamps[i]) : 0];
      if (d > 8 && d > 4 * e && f.lights[i].intensity > 60) add(`place of lamp ${i + 1}`, e, d);
    });
    [a, b] = [b, c];
  }
  return { jumps, log: f.log };
}

if (resolve(process.argv[1]) === import.meta.filename) {
  let bad = 0;
  const wide = { width: 1440, height: 900 };
  const phone = { width: 390, height: 844 };
  // slowly from end to end, then through the attack and the ending as fast as people really scroll
  const runs = [
    [0, 23, 0.25, wide], [23, 0, 0.25, wide], [0, 23, 0.25, phone], [23, 0, 0.25, phone],
    ...[0.35, 0.6, 1, 2].flatMap((v) => [[3, 8, v, wide], [8, 3, v, wide], [20, 23, v, wide], [23, 20, v, wide], [3, 8, v, phone], [23, 20, v, phone]]),
  ];
  for (const [from, to, speed, size] of runs) {
    const { jumps } = sweep(from, to, speed, size);
    const shown = ALL ? jumps : jumps.filter((j) => !j[4]);
    bad += jumps.filter((j) => !j[4]).length;
    console.log(`${from} to ${to}, ${speed} stops a second, ${size.width}x${size.height}: ${shown.length ? '' : 'nothing jumps'}`);
    for (const [t, what, x, y, hit] of shown) console.log(`   at ${t.toFixed(3)}  ${what}: ${x.toFixed(3)} to ${y.toFixed(3)}${hit ? '  (with a hit)' : ''}`);
  }
  console.log(bad ? `${bad} jumps without a hit` : 'No jump without a hit.');
}
