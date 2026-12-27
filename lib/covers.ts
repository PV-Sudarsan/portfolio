import type { Project } from '@/content/site';
import { kit, n, type Tone, type V } from './iso';
import { FACES } from './outline';

/**
 * The project drawings. Each is a small night scene on a slab, with the
 * eclipse of the film behind it. Inner markup for a 640 x 400 view box.
 */
type Kind = Project['cover'];

const STEEL: Tone = { top: '#3a2478', left: '#120826', right: '#1f0f45', rim: '#d9b8ff' };
const DARK: Tone = { top: '#1c1040', left: '#090414', right: '#100722', rim: '#8b57e6' };
const MID: Tone = { top: '#6a35d6', left: '#231152', right: '#3b1a88', rim: '#e7d6ff' };
const HOT: Tone = { top: '#c98aff', left: '#5a16b8', right: '#8f1fff', rim: '#ffffff' };
const PALE: Tone = { top: '#ffffff', left: '#a57bea', right: '#d8bcff', rim: '#ffffff' };

const rect = (x: number, y: number, w: number, h: number, fill: string, r = 0, more = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}"${r ? ` rx="${r}"` : ''} fill="${fill}"${more}/>`;
const dot = (x: number, y: number, r: number, fill: string, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"${more}/>`;
const stroke = (d: string, color: string, width: number, more = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
/** A capital or a figure of the title face, `size` units high, standing on (x, y). */
const glyph = (ch: string, x: number, y: number, size: number, fill: string) => `<path transform="matrix(${n(size)} 0 0 ${n(-size)} ${n(x)} ${n(y)})" d="${FACES.mid.g[ch].d}" fill="${fill}"/>`;
const wide = (ch: string, size: number) => FACES.mid.g[ch].a * size;
const fade = (id: string, stops: [number, string, number?][], dir = 'x2="0" y2="1"') => `<linearGradient id="${id}" ${dir}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`;

type Kit = ReturnType<typeof kit>;

/** Sky, eclipse and slab. `pool` is where light falls on the slab. */
function stage(k: Kind, g: Kit, sun: [number, number, number], pool: [number, number, number], defs = '') {
  const [sx, sy, r] = sun;
  return (
    `<defs>${fade(`${k}-a`, [[0, '#06030d'], [0.55, '#1b0b40'], [1, '#07030f']])}` +
    `<radialGradient id="${k}-s"><stop offset=".6" stop-color="#05020b"/><stop offset=".625" stop-color="#fff"/><stop offset=".66" stop-color="#dcbcff"/><stop offset=".72" stop-color="#a63dff" stop-opacity=".75"/><stop offset=".84" stop-color="#8f1fff" stop-opacity=".25"/><stop offset="1" stop-color="#8f1fff" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="${k}-p"><stop stop-color="#c98aff" stop-opacity=".8"/><stop offset=".45" stop-color="#8f1fff" stop-opacity=".4"/><stop offset="1" stop-color="#8f1fff" stop-opacity="0"/></radialGradient>` +
    `<radialGradient id="${k}-v" r=".74"><stop offset=".55" stop-color="#05030b" stop-opacity="0"/><stop offset="1" stop-color="#05030b" stop-opacity=".92"/></radialGradient>${defs}</defs>` +
    `<path fill="url(#${k}-a)" d="M0 0h640v400H0z"/>` +
    `<circle cx="${sx}" cy="${sy}" r="${r}" fill="url(#${k}-s)"/>` +
    g.box(-6.4, -6.4, -0.55, 12.8, 12.8, 0.55, { top: '#120927', left: '#0a0418', right: '#0e0620', rim: '#b98cff' }, 1.6) +
    g.line([[-6.4, 6.4, 0], [6.4, 6.4, 0], [6.4, -6.4, 0]], '#6a2bd0', 1) +
    g.top([-6.4, -6.4, 0], stroke('M3.200 0V12.800M6.400 0V12.800M9.600 0V12.800M0 3.200H12.800M0 6.400H12.800M0 9.600H12.800', '#8b57e6', 0.025, ' opacity=".5"')) +
    g.ring(pool[0], pool[1], pool[2], `fill="url(#${k}-p)"`)
  );
}
const close = (k: Kind) => `<path fill="url(#${k}-v)" d="M0 0h640v400H0z"/>`;

const DRAW: Record<Kind, () => string> = {
  /** Secure file storage: a safe standing open, full of files. */
  storage() {
    const g = kit(262, 246, 25);
    const X = 2.7;
    const inside: V[] = [[X, 2.15, 5.3], [X, -2.15, 5.3], [X, -2.15, 0.7], [X, 2.15, 0.7]];
    let files = '';
    [2.0, 1.75, 2.1, 1.9, 1.6, 2.05, 1.85].forEach((h, i) => (files += g.box(-0.5, -1.85 + i * 0.55, 0.7, 2.8, 0.2, h, i % 3 === 1 ? HOT : PALE, 0)));
    let drives = '';
    [0, 1, 2].forEach((i) => (drives += g.box(-0.5, -1.8 + i * 1.3, 3.25, 2.8, 1.05, 1.25, STEEL, 0.8) + g.right([2.3, -0.75 + i * 1.3, 4.5], rect(0.15, 0.2, 0.75, 0.16, '#0a0418') + dot(0.25, 0.9, 0.1, '#fff') + dot(0.55, 0.9, 0.1, '#c98aff'))));
    return (
      stage('storage', g, [430, 128, 190], [4.6, 0.4, 3.6], `<clipPath id="storage-c">${g.poly(inside, '#fff')}</clipPath>` + fade('storage-b', [[0, '#5a16b8'], [1, '#e7d6ff']]) + fade('storage-d', [[0, '#8f4bff'], [1, '#1f0f45']], 'x2="1"')) +
      g.box(-2.7, -2.7, 0, 5.4, 5.4, 6, STEEL, 2) +
      `<g clip-path="url(#storage-c)">` +
      g.poly([[-0.9, 2.15, 5.3], [-0.9, -2.15, 5.3], [-0.9, -2.15, 0.7], [-0.9, 2.15, 0.7]], 'url(#storage-b)') +
      g.poly([[-0.9, -2.15, 5.3], [X, -2.15, 5.3], [X, -2.15, 0.7], [-0.9, -2.15, 0.7]], '#7a2be0') +
      g.poly([[-0.9, -2.15, 0.7], [X, -2.15, 0.7], [X, 2.15, 0.7], [-0.9, 2.15, 0.7]], '#e7d6ff') +
      files +
      g.box(-0.9, -2.15, 3.05, 3.5, 4.3, 0.2, HOT, 0) +
      drives +
      `</g>` +
      g.line([...inside, inside[0]], '#f3e8ff', 2) +
      // the door, swung wide, its lock work toward us
      g.box(X + 0.05, -3.3, 0.45, 4.5, 0.6, 5.1, STEEL, 1.8) +
      g.poly([[X + 0.05, -2.7, 5.55], [X + 4.55, -2.7, 5.55], [X + 4.55, -2.7, 0.45], [X + 0.05, -2.7, 0.45]], 'url(#storage-d)') +
      g.left([X + 0.05, -2.7, 5.55], rect(0.35, 0.35, 3.8, 4.4, 'none', 0.2, ' stroke="#e7d6ff" stroke-width=".06"') + dot(2.25, 2.55, 1.35, '#120826', ' stroke="#e7d6ff" stroke-width=".14"') + stroke('M2.250 1.200V3.900M1.080 1.870 3.420 3.230M3.420 1.870 1.080 3.230', '#d8bcff', 0.17) + dot(2.25, 2.55, 0.4, '#fff')) +
      [1.3, 2.75, 4.2].map((z) => g.box(X + 4.55, -3.15, z, 0.5, 0.3, 0.42, PALE, 0)).join('') +
      // copies on their way out
      [[4.6, 1.5], [6.0, 3.1]].map(([x, y], i) => g.top([x - 0.1, y - 1.1, 0.03], rect(0, 0, 1.25, 1.6, i ? '#a57bea' : '#f3e8ff', 0.12) + stroke('M.3 .45H.95M.3 .8H.95M.3 1.150H.7', '#5a16b8', 0.09))).join('') +
      close('storage')
    );
  },

  /** An online shop with a mobile app: the shop is the phone. */
  store() {
    const g = kit(306, 268, 25);
    let awning = '';
    const N = 8;
    const w = 5.8 / N;
    for (let i = 0; i < N; i++) {
      const a = 2.9 - i * w;
      const b = a - w;
      awning += g.poly([[0.45, a, 6.9], [0.45, b, 6.9], [2.7, b, 5.6], [2.7, a, 5.6]], i % 2 ? '#8f1fff' : '#f3e8ff');
    }
    let flaps = '';
    for (let i = 0; i < N; i++) flaps += `<path d="M${n(i * w)} 0h${n(w)}v.35a${n(w / 2)} ${n(w / 2)} 0 0 1-${n(w)} 0z" fill="${i % 2 ? '#5a16b8' : '#c9a8f5'}"/>`;
    return (
      stage('store', g, [196, 120, 185], [3, 0, 4.2], fade('store-b', [[0, '#3b1a88'], [0.45, '#8f1fff'], [1, '#e2c6ff']])) +
      g.box(-0.45, -2.6, 0, 0.9, 5.2, 9.2, STEEL, 2) +
      g.right([0.45, 2.6, 9.2], rect(0.2, 0.25, 4.8, 8.7, 'url(#store-b)', 0.45) + rect(1.8, 0.45, 1.6, 0.26, '#120826', 0.13) + rect(0.2, 5.15, 4.8, 0.14, '#120826') + rect(0.2, 7.05, 4.8, 0.14, '#120826') +
        rect(0.65, 4.15, 0.85, 1, '#fff', 0.1) + rect(1.75, 3.85, 0.65, 1.3, '#3b1a88', 0.1) + dot(3.1, 4.7, 0.45, '#fff') + rect(3.85, 4.2, 0.75, 0.95, '#5a16b8', 0.1) +
        rect(0.6, 5.95, 1.1, 1.1, '#3b1a88', 0.1) + dot(2.35, 6.6, 0.45, '#fff') + rect(3.1, 5.75, 0.6, 1.3, '#fff', 0.1) + rect(3.95, 6.15, 0.7, 0.9, '#5a16b8', 0.1) +
        rect(1.1, 7.6, 3, 0.8, '#120826', 0.4) + stroke('M2.050 7.720h.25l.25.420h.55l.18-.300h-.78', '#fff', 0.08) + dot(2.62, 8.24, 0.075, '#fff') + dot(3.03, 8.24, 0.075, '#fff')) +
      awning + g.line([[0.45, 2.9, 6.9], [0.45, -2.9, 6.9]], '#fff', 1.6) + g.right([2.7, 2.9, 5.6], flaps) +
      // a parcel and a full bag
      g.box(2.6, -4.6, 0, 1.9, 1.9, 1.5, MID) + g.poly([[3.35, -4.6, 1.5], [3.75, -4.6, 1.5], [3.75, -2.7, 1.5], [3.35, -2.7, 1.5]], '#e7d6ff') + g.poly([[3.35, -2.7, 1.5], [3.75, -2.7, 1.5], [3.75, -2.7, 0.8], [3.35, -2.7, 0.8]], '#b98cff') +
      g.box(3.6, 2.3, 0, 1.2, 1.9, 2.3, HOT) + g.right([4.8, 4.2, 2.3], stroke('M.5.45V-.25a.45.45 0 0 1 .9 0V.45', '#fff', 0.13)) +
      close('store')
    );
  },

  /** Movie streaming with recommendations: one film, and the next one already lit. */
  stream() {
    const g = kit(330, 244, 24);
    let row = '';
    const pick = 2;
    const art = (i: number, w: number, h: number) =>
      [
        `<path d="M0 ${n(h * 0.72)}l${n(w * 0.35)}-${n(h * 0.3)} ${n(w * 0.25)} ${n(h * 0.18)} ${n(w * 0.4)}-${n(h * 0.34)}V${n(h)}H0z" fill="#8b57e6"/>`,
        dot(w / 2, h * 0.4, w * 0.27, '#8b57e6') + rect(0, h * 0.74, w, h * 0.26, '#120826'),
        '',
        rect(w * 0.14, h * 0.5, w * 0.2, h * 0.5, '#8b57e6') + rect(w * 0.42, h * 0.28, w * 0.2, h * 0.72, '#b98cff') + rect(w * 0.7, h * 0.42, w * 0.18, h * 0.58, '#8b57e6'),
        `<path d="M${n(w / 2)} ${n(h * 0.18)}l${n(w * 0.4)} ${n(h * 0.62)}H${n(w * 0.1)}z" fill="#8b57e6"/>`,
      ][i];
    for (let i = 0; i < 5; i++) {
      const y = 5 - i * 2.05;
      const hot = i === pick;
      const [w, h] = hot ? [2.05, 3] : [1.6, 2.2];
      const z = hot ? 0.5 : 0;
      const top = y + (hot ? 0.22 : 0);
      row += g.box(3.3, top - w, z, 0.25, w, h, hot ? PALE : STEEL, hot ? 2 : 1.1);
      row += g.right([3.55, top, z + h], hot ? rect(0.13, 0.13, w - 0.26, h - 0.26, '#8f1fff', 0.1) + `<path d="M1.025.42l.25.62.62.25-.62.25-.25.62-.25-.62-.62-.25.62-.25z" fill="#fff"/>` + rect(0.45, 2.46, 1.15, 0.16, '#e7d6ff', 0.08) : rect(0.12, 0.12, w - 0.24, h - 0.24, i % 2 ? '#3b1a88' : '#4a23a8', 0.08) + `<g transform="translate(.12 .12)">${art(i, w - 0.24, h - 0.24)}</g>`);
    }
    return (
      stage('stream', g, [512, 92, 150], [1.8, -0.2, 5], fade('stream-b', [[0, '#2a1262'], [0.6, '#8f1fff'], [1, '#f0dcff']])) +
      g.box(-1.9, 2.6, 0, 0.6, 0.5, 1.2, DARK, 0) + g.box(-1.9, -3.1, 0, 0.6, 0.5, 1.2, DARK, 0) +
      g.box(-2, -5, 1.1, 0.7, 10, 5.8, STEEL, 2) +
      g.right([-1.3, 5, 6.9], rect(0.2, 0.2, 9.6, 5.4, 'url(#stream-b)', 0.12) + `<path d="M.2 4.400 2.200 2.500 3.500 3.500 5.300 1.900 7 3.600 8.200 2.700 9.800 4V5.600H.2z" fill="#3b1a88"/><path d="M.2 5 2.700 3.700 4.400 4.500 6.600 3.500 9.800 4.900V5.600H.2z" fill="#120826"/>` +
        dot(5, 2.6, 1.25, '#fff') + `<path d="M4.580 1.850v1.500l1.300-.75z" fill="#5a16b8"/>` + rect(0.8, 5, 8.4, 0.14, '#5a2bc0', 0.07) + rect(0.8, 5, 3.4, 0.14, '#fff', 0.07) + dot(4.2, 5.07, 0.19, '#fff')) +
      g.ring(3.4, -0.2, 2, 'fill="url(#stream-p)"') + row +
      close('stream')
    );
  },

  /** Private AI: the model glows inside its own walls, and the gate is shut. */
  ai() {
    const g = kit(320, 238, 24);
    const [cx, cy] = g.at(0, 0, 3.9);
    const star = (r: number, q: number) => `M0-${r}C${n(q)}-${n(q)} ${n(q)}-${n(q)} ${r} 0C${n(q)} ${n(q)} ${n(q)} ${n(q)} 0 ${r}C-${n(q)} ${n(q)}-${n(q)} ${n(q)}-${r} 0C-${n(q)}-${n(q)}-${n(q)}-${n(q)} 0-${r}Z`;
    const nodes: V[] = [[-2.5, 1.6, 1.4], [-2.3, -2.3, 2.2], [1.8, -2.5, 1.4], [-0.4, 2.5, 1.1]];
    const merlons = (from: number, to: number, put: (v: number) => string) => {
      let s = '';
      for (let v = from; v < to; v += 1.75) s += put(v);
      return s;
    };
    return (
      stage('ai', g, [320, 118, 215], [0, 0, 4], `<radialGradient id="ai-c"><stop stop-color="#fff"/><stop offset=".4" stop-color="#e2c6ff"/><stop offset="1" stop-color="#8f1fff"/></radialGradient>`) +
      merlons(-4.4, 4, (v) => g.box(v, -4.6, 2.7, 0.95, 0.8, 0.65, STEEL, 0.8)) + merlons(-2.65, 4, (v) => g.box(-4.6, v, 2.7, 0.8, 0.95, 0.65, STEEL, 0.8)) +
      g.box(-4.6, -4.6, 0, 9.2, 0.8, 2.7, STEEL, 1.6) + g.box(-4.6, -4.6, 0, 0.8, 9.2, 2.7, STEEL, 1.6) +
      g.ring(0, 0, 3.3, 'fill="url(#ai-p)"') +
      // the model, on the chip it runs on
      g.box(-1.7, -1.7, 0, 3.4, 3.4, 0.5, MID) + g.top([-1.7, -1.7, 0.5], rect(0.45, 0.45, 2.5, 2.5, '#120826', 0.15) + stroke('M.45 1.200H0M.45 1.700H0M.45 2.200H0M1.200.45V0M1.700.45V0M2.200.45V0M2.950 1.200H3.400M2.950 1.700H3.400M2.950 2.200H3.400M1.200 2.950V3.400M1.700 2.950V3.400M2.200 2.950V3.400', '#f3e8ff', 0.09)) +
      `<circle cx="${n(cx)}" cy="${n(cy)}" r="92" fill="url(#ai-p)"/>` +
      nodes.map((v) => { const [a, b] = g.at(...v); return stroke(`M${n(cx)} ${n(cy)}L${n(a)} ${n(b)}`, '#c98aff', 1.4) + dot(a, b, 6, '#e7d6ff') + dot(a, b, 11, 'none', ' stroke="#8f1fff"'); }).join('') +
      `<g transform="translate(${n(cx)} ${n(cy)})"><path d="${star(62, 9)}" fill="url(#ai-c)"/><path d="M0-62C9-9 9-9 62 0L0 0ZM0 62C-9 9-9 9-62 0L0 0Z" fill="#8f1fff" opacity=".45"/></g>` +
      // the near walls, with the gate
      g.box(-4.6, 3.8, 0, 9.2, 0.8, 2.7, STEEL, 1.4) + g.box(3.8, -4.6, 0, 0.8, 9.2, 2.7, STEEL, 1.4) +
      merlons(-4.4, 4.2, (v) => g.box(v, 3.8, 2.7, 0.95, 0.8, 0.65, STEEL, 0.9)) + merlons(-4.4, 4.2, (v) => g.box(3.8, v, 2.7, 0.8, 0.95, 0.65, STEEL, 0.9)) +
      g.right([4.6, 1.5, 2.35], `<path d="M0 2.350V.9A1.500.9 0 0 1 3 .9V2.350z" fill="#0a0418" stroke="#c98aff" stroke-width=".1"/>` + stroke('M1.500.1V2.350', '#5a2bc0', 0.06) + dot(1.5, 1.2, 0.27, '#fff') + `<path d="M1.380 1.300h.24l.12.65h-.48z" fill="#fff"/>`) +
      [[0.6, 1], [2.6, 1], [6, 1], [7.9, 1]].map(([a, b]) => g.left([-4.6, 4.6, 2.7], rect(a, b, 0.22, 0.9, '#8f1fff', 0.1))).join('') +
      close('ai')
    );
  },

  /** An automated phone line: press a key, and the call takes its own way. */
  phone() {
    const g = kit(306, 214, 23.5);
    const [X, Y] = [-5.2, -3.4];
    let keys = '';
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 3; i++) {
        const v = j * 3 + i + 1;
        const on = v === 2;
        const label = v <= 9 ? String(v) : v === 11 ? '0' : '';
        const x = X + 0.45 + i * 1.5;
        const y = Y + 0.45 + j * 1.5;
        const h = on ? 0.16 : 0.42;
        keys += g.box(x, y, 0.7, 1.2, 1.2, h, on ? PALE : MID, on ? 0 : 1);
        keys += g.top([x, y, 0.7 + h], label ? glyph(label, 0.6 - wide(label, 0.7) / 2, 0.95, 0.7, on ? '#5a16b8' : '#f3e8ff') : dot(0.6, 0.6, 0.18, '#b98cff'));
      }
    const doors: [number, number, boolean][] = [[4, -5.3, false], [4, -1.5, true], [4, 2.3, false]];
    const lane = (y: number, on: boolean) => {
      const pts: V[] = [[-0.2, -0.6, 0.02], [1.6, -0.6, 0.02], [1.6, y + 0.9, 0.02], [4, y + 0.9, 0.02]];
      return on ? g.line(pts, '#8f1fff', 13, ' opacity=".6"') + g.line(pts, '#fff', 4.5) : g.line(pts, '#6a2bd0', 4);
    };
    return (
      stage('phone', g, [474, 104, 170], [4.4, -0.6, 3.6]) +
      doors.filter((d) => !d[2]).map(([, y]) => lane(y, false)).join('') + lane(-1.5, true) +
      // the far door, then the phone itself
      g.box(4, -5.3, 0, 1.5, 1.8, 2.7, DARK, 1.3) + g.right([5.5, -3.5, 2.7], '<path d="M.5 2.700V1.250a.4.4 0 0 1 .8 0V2.700z" fill="#3b1a88"/>') +
      g.box(X, Y, 0, 5.1, 6.6, 0.7, STEEL, 2) + keys +
      // the handset, lifted off beside it
      stroke(`M${g.at(X + 2.4, 3.2, 0.2).map(n).join(' ')}q-6 14-14 6t-14 8`, '#b98cff', 3.5) +
      g.box(X - 0.3, 3.9, 0, 1.7, 1.7, 1.1, STEEL, 0) + g.box(X + 3.9, 3.9, 0, 1.7, 1.7, 1.1, STEEL, 0) +
      g.box(X - 0.3, 4.05, 1.1, 5.9, 1.4, 0.75, MID, 2) +
      g.left([X + 3.9, 5.6, 1.1], [0.45, 0.85, 1.25].map((x) => dot(x, 0.35, 0.1, '#e7d6ff') + dot(x, 0.7, 0.1, '#e7d6ff')).join('')) +
      // where the call lands
      g.box(4, -1.5, 0, 1.5, 1.8, 3.4, HOT, 2) + g.right([5.5, 0.3, 3.4], '<path d="M.42 3.400V1.350a.48.48 0 0 1 .96 0V3.400z" fill="#fff"/>') + dot(...g.at(4.75, -0.6, 4.35), 7, '#fff') + dot(...g.at(4.75, -0.6, 4.35), 14, 'none', ' stroke="#c98aff" stroke-width="2" opacity=".8"') +
      g.box(4, 2.3, 0, 1.5, 1.8, 2.7, DARK, 1.3) + g.right([5.5, 4.1, 2.7], '<path d="M.5 2.700V1.250a.4.4 0 0 1 .8 0V2.700z" fill="#3b1a88"/>') +
      close('phone')
    );
  },

  /** Support chatbots: one asks, the other already has the answer. */
  chat() {
    const g = kit(330, 262, 24);
    // the tail is drawn apart from the bubble, so the thickness behind it stays clean
    const big = 'M1 0H6a1 1 0 0 1 1 1V3.300a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1V1A1 1 0 0 1 1 0z';
    const small = 'M.8 0H4.200a.8.8 0 0 1 .8.8V2.100a.8.8 0 0 1-.8.8H.8a.8.8 0 0 1-.8-.8V.8A.8.8 0 0 1 .8 0z';
    const [ax, ay] = g.at(-1.7, -0.4, 7.4);
    return (
      stage('chat', g, [214, 112, 180], [1.8, 0.4, 4.8], fade('chat-b', [[0, '#ffffff'], [0.45, '#dcc4ff'], [1, '#9a35ff']])) +
      g.ring(-0.6, -0.6, 2.9, 'fill="#05020b" opacity=".6"') +
      // the bot
      stroke(`M${n(ax)} ${n(ay + 6)}V${n(ay - 18)}`, '#b98cff', 5) + dot(ax, ay - 24, 8, '#fff') + dot(ax, ay - 24, 15, 'none', ' stroke="#c98aff" stroke-width="2" opacity=".7"') +
      g.right([-0.9, 3, 6.6], '<path d="M1 4.200V5.700L2.700 4.200z" fill="#9a35ff"/>') +
      g.slab([-0.9, 3, 6.6], 1.3, big, '#3b1a88', `<path d="${big}" fill="url(#chat-b)"/>` + rect(0.95, 0.9, 5.1, 2.45, '#120826', 0.95) + rect(2.15, 1.45, 0.6, 1.35, '#fff', 0.3) + rect(4.25, 1.45, 0.6, 1.35, '#fff', 0.3), 14) +
      // the visitor
      g.ring(4, 0, 1.9, 'fill="#05020b" opacity=".6"') +
      g.right([3.9, 1.2, 4], '<path d="M4 2.800V4L2.900 2.800z" fill="#6a35d6"/>') +
      g.slab([3.9, 1.2, 4], 0.8, small, '#2a1262', `<path d="${small}" fill="#6a35d6"/>` + dot(1.5, 1.45, 0.36, '#fff') + dot(2.5, 1.45, 0.36, '#e2ccff') + dot(3.5, 1.45, 0.36, '#c3a0f5'), 9) +
      close('chat')
    );
  },

  /** Phishing awareness: a letter that looks fine, on a hook. */
  phish() {
    const g = kit(320, 262, 24);
    const letter = 'M.3 0H6.100a.3.3 0 0 1 .3.3V3.900a.3.3 0 0 1-.3.3H.3a.3.3 0 0 1-.3-.3V.3A.3.3 0 0 1 .3 0z';
    const face = `<path d="${letter}" fill="url(#phish-b)"/>` + `<path d="M.1 4.050 2.600 1.900M6.300 4.050 3.800 1.900" stroke="#8b57e6" stroke-width=".09"/>` + `<path d="M.12.1 3.200 2.650 6.280.1z" fill="#fff"/>` + stroke('M.1.15 3.200 2.700 6.300.15', '#8b57e6', 0.1) + dot(3.2, 2.55, 0.52, '#8f1fff') + dot(3.2, 2.55, 0.52, 'none', ' stroke="#fff" stroke-width=".08"');
    const [hx, hy] = g.at(0, 0, 6.2);
    const X = n(hx);
    const Y = (d: number) => n(hy + d);
    return (
      stage('phish', g, [452, 116, 185], [0, 0, 0.01], fade('phish-b', [[0, '#ffffff'], [1, '#b98cff']]) + fade('phish-h', [[0, '#8b57e6'], [0.45, '#ffffff'], [1, '#5a2bc0']], 'x2="1"')) +
      // black water
      g.poly([[-5.4, -5.4, 0.01], [5.4, -5.4, 0.01], [5.4, 5.4, 0.01], [-5.4, 5.4, 0.01]], '#07030f') +
      [1.2, 2.2, 3.3, 4.5].map((r, i) => g.ring(0, 0, r, `fill="none" stroke="#b45cff" stroke-width="${n(2.4 - i * 0.45)}" opacity="${n(0.95 - i * 0.22)}"`)).join('') +
      g.ring(0, 0, 2.6, 'fill="url(#phish-p)"') +
      stroke(`M${X} 0V${Y(-52)}`, '#e7d6ff', 1.6) +
      dot(hx, hy - 46, 8, 'none', ' stroke="url(#phish-h)" stroke-width="5"') +
      stroke(`M${X} ${Y(-38)}V${Y(40)}`, 'url(#phish-h)', 9) + stroke(`M${n(hx - 0.01)} ${Y(-38)}V${Y(40)}`, '#d8bcff', 7) +
      g.slab([0, 3.2, 5.4], 0.35, letter, '#5a2bc0', face, 5) +
      // the bend comes back through the paper
      stroke(`M${X} ${Y(34)}V${Y(58)}C${X} ${Y(98)} ${n(hx - 62)} ${Y(98)} ${n(hx - 62)} ${Y(52)}`, '#2a1262', 13) +
      stroke(`M${X} ${Y(34)}V${Y(58)}C${X} ${Y(98)} ${n(hx - 62)} ${Y(98)} ${n(hx - 62)} ${Y(52)}`, '#d8bcff', 8) +
      `<path d="M${n(hx - 62)} ${Y(30)}l-9 30 9-5 14 12z" fill="#fff" stroke="#2a1262" stroke-width="2"/>` +
      dot(hx, hy + 34, 7, '#2a1262') +
      close('phish')
    );
  },

  /** IoT parking: the reader knows the car, and the barrier goes up. */
  parking() {
    const g = kit(300, 232, 25);
    const side: [number, number][] = [[0, 0.5], [0, 1.55], [0.55, 2.5], [2.9, 2.55], [3.9, 1.6], [5.3, 1.35], [5.5, 1], [5.5, 0.5]];
    const [x0, y0, y1] = [-4.1, -0.7, 1.7];
    let car = '';
    const fills = ['', '#3b1a88', '#b98cff', '#120826', '#8f4bff', '#6a35d6', '#8f1fff'];
    for (let i = 1; i < side.length - 1; i++) {
      const [a, b] = [side[i], side[i + 1]];
      car += g.poly([[x0 + a[0], y0, a[1]], [x0 + b[0], y0, b[1]], [x0 + b[0], y1, b[1]], [x0 + a[0], y1, a[1]]], fills[i]);
    }
    const wheel = (x: number) => g.left([x0 + x, y1, 0.55], dot(0, 0, 0.6, '#05020b') + dot(0, 0, 0.36, '#8b57e6') + dot(0, 0, 0.16, '#fff'));
    const [rx, ry] = g.at(2.7, -2.5, 3.1);
    return (
      stage('parking', g, [176, 108, 175], [3.6, 0.6, 3.4], fade('parking-b', [[0, '#ffffff', 0.9], [1, '#8f1fff', 0]], 'x2="1" y2=".6"')) +
      g.top([-6, -5.8, 0.01], stroke('M0 0V3.300M3.200 0V3.300M6.400 0V3.300', '#d8bcff', 0.14)) +
      // the sign
      g.box(-5.6, 4, 0, 0.25, 0.25, 3.4, STEEL, 0) + g.box(-5.7, 2.9, 3.3, 0.45, 2.5, 2.9, HOT, 1.8) + g.right([-5.25, 5.4, 6.2], glyph('P', 1.25 - wide('P', 1.9) / 2, 2.4, 1.9, '#fff')) +
      // the barrier, open, its arm reaching over the lane
      g.line([[4, -2.7, 1.9], [4, 1.1, 7.1]], '#120826', 13) + g.line([[4, -2.7, 1.9], [4, 1.1, 7.1]], '#f3e8ff', 9) + g.line([[4, -2.2, 2.58], [4, 0.9, 6.83]], '#8f1fff', 9, ' stroke-dasharray="16 19" style="stroke-linecap:butt"') +
      // the reader on its post
      g.box(2.7, -3.4, 0, 0.7, 0.8, 2.3, STEEL, 1.2) + g.box(2.55, -3.6, 2.3, 1, 1.2, 1.5, MID, 1.8) + g.left([2.55, -2.4, 3.8], rect(0.2, 0.25, 0.6, 1, '#120826', 0.1) + dot(0.5, 0.75, 0.2, '#fff')) +
      g.box(3.6, -3.4, 0, 1, 1.1, 2.1, MID, 1.6) + g.left([3.6, -2.3, 2.1], rect(0.2, 0.3, 0.6, 0.18, '#fff', 0.09)) +
      [22, 38, 54].map((r, i) => `<path d="M${n(rx - r)} ${n(ry - r * 0.12)}A${r} ${r} 0 0 0 ${n(rx - r * 0.34)} ${n(ry + r * 0.93)}" fill="none" stroke="#fff" stroke-width="${n(4.5 - i * 0.6)}" stroke-linecap="round" opacity="${n(1 - i * 0.27)}"/>`).join('') +
      // headlights, then the car
      g.poly([[x0 + 5.5, y0 + 0.1, 0.02], [6.4, y0 - 1.6, 0.02], [6.4, y1 + 1.6, 0.02], [x0 + 5.5, y1 - 0.1, 0.02]], 'url(#parking-b)') +
      g.poly([[x0 - 0.1, y0 + 0.2, 0.01], [x0 + 5.6, y0 + 0.2, 0.01], [x0 + 5.6, y1 + 0.25, 0.01], [x0 - 0.1, y1 + 0.25, 0.01]], '#05020b') +
      car +
      g.poly(side.map(([a, z]) => [x0 + a, y1, z] as V), '#231152') +
      g.left([x0, y1, 0], `<path d="M.75-1.650 1.050-2.330H1.850V-1.650zM2.050-1.650V-2.330H2.800L3.500-1.650z" fill="#b98cff"/><path d="M0-1.200H5.450" stroke="#8b57e6" stroke-width=".07"/>`) +
      g.line([[x0, y1, 1.55], [x0 + 0.55, y1, 2.5], [x0 + 2.9, y1, 2.55], [x0 + 3.9, y1, 1.6], [x0 + 5.3, y1, 1.35]], '#e7d6ff', 1.4) +
      g.line([[x0 + 0.55, y1, 2.5], [x0 + 0.55, y0, 2.5], [x0 + 2.9, y0, 2.55]], '#fff', 1.8) +
      wheel(1.15) + wheel(4.35) +
      [0.25, 1.55].map((d) => g.poly([[x0 + 5.42, y0 + d, 1.15], [x0 + 5.42, y0 + d + 0.6, 1.15], [x0 + 5.5, y0 + d + 0.6, 0.85], [x0 + 5.5, y0 + d, 0.85]], '#fff')).join('') +
      close('parking')
    );
  },

  /** A smart switch: pressed, lit, and on the network. */
  switch() {
    const g = kit(284, 268, 25);
    const plate = 'M.8 0H4.600a.8.8 0 0 1 .8.8V4.600a.8.8 0 0 1-.8.8H.8a.8.8 0 0 1-.8-.8V.8A.8.8 0 0 1 .8 0z';
    const [cx, cy] = [6.2, 3.3];
    const arc = (r: number, color: string, width: number, more = '') => stroke(`M${n(cx - r * 0.76)} ${n(cy - r * 0.65)}A${r} ${r} 0 0 1 ${n(cx + r * 0.76)} ${n(cy - r * 0.65)}`, color, width, more);
    return (
      stage('switch', g, [556, 96, 124], [3, 0, 4.4], `<radialGradient id="switch-w" gradientUnits="userSpaceOnUse" cx="6.2" cy="4.600" r="6.600"><stop stop-color="#b45cff"/><stop offset=".45" stop-color="#5a16b8"/><stop offset="1" stop-color="#1a0b3c"/></radialGradient>` + fade('switch-b', [[0, '#ffffff'], [1, '#d8bcff']])) +
      g.box(-1.6, -6.2, 0, 1.2, 12.4, 8.6, STEEL, 2) + g.right([-0.4, 6.2, 8.6], rect(0, 0, 12.4, 8.6, 'url(#switch-w)') + rect(0, 8.2, 12.4, 0.4, '#120826') +
        // the signal, on the wall above it
        arc(1.6, '#fff', 0.42) + arc(2.55, '#fff', 0.42, ' opacity=".75"') + arc(3.5, '#fff', 0.42, ' opacity=".45"')) +
      g.ring(1.6, 0, 1.6, 'fill="#05020b" opacity=".35"') +
      g.slab([0.35, 2.7, 6], 0.7, plate, '#120826', `<path d="${plate}" fill="#3a2478"/><path d="${plate}" fill="none" stroke="#f3e8ff" stroke-width=".1"/>` + rect(1.15, 0.65, 3.1, 2.05, 'url(#switch-b)', 0.25) + rect(1.15, 2.7, 3.1, 2.05, '#1f0f45', 0.25) + rect(1.15, 2.55, 3.1, 0.3, '#8f1fff') + stroke('M2.700 1.250V2.050', '#5a16b8', 0.22) + dot(2.7, 3.75, 0.32, 'none', ' stroke="#8b57e6" stroke-width=".17"') + dot(4.8, 4.8, 0.14, '#fff'), 8) +
      close('switch')
    );
  },

  /** A web toolbox: open the page, take the tool. */
  tools() {
    const g = kit(312, 262, 25);
    const lay = (x: number, y: number, z: number, turn: number, inner: string) => g.left([x, y, z], `<g transform="rotate(${turn})">${inner}</g>`);
    return (
      stage('tools', g, [430, 122, 190], [1.4, 3, 4.6], fade('tools-b', [[0, '#ffffff'], [1, '#a57bea']], 'x2="1"')) +
      g.box(-4.3, -1.8, 0, 8.6, 3.6, 3, MID, 2) +
      g.poly([[-3.9, -1.4, 3], [3.9, -1.4, 3], [3.9, 1.4, 3], [-3.9, 1.4, 3]], '#07030f') +
      g.poly([[-3.9, -1.4, 3], [3.9, -1.4, 3], [3.9, -1.4, 2.4], [-3.9, -1.4, 2.4]], '#231152') +
      // handle
      g.line([[-2.3, -1.6, 3], [-2.3, -1.6, 5.2], [2.3, -1.6, 5.2], [2.3, -1.6, 3]], '#120826', 13) + g.line([[-2.3, -1.6, 3], [-2.3, -1.6, 5.2], [2.3, -1.6, 5.2], [2.3, -1.6, 3]], '#8b57e6', 7) +
      // ruler, wrench, screwdriver, pencil
      lay(-3, -0.6, 2.2, -4, rect(-0.6, -4.4, 1.2, 6.2, '#8f1fff', 0.08) + stroke('M.6-4H.1M.6-3.500H.3M.6-3H.1M.6-2.500H.3M.6-2H.1M.6-1.500H.3', '#fff', 0.09)) +
      lay(-0.9, 0, 2.2, 5, `<path d="M-.42 1.300V-3.400A1.150 1.150 0 0 1-.75-5.500V-4.450L0-4 .75-4.450V-5.500A1.150 1.150 0 0 1 .42-3.400V1.300z" fill="url(#tools-b)" stroke="#5a2bc0" stroke-width=".07"/>`) +
      lay(1.3, 0.1, 2.2, -5, rect(-0.14, -2.6, 0.28, 3.9, '#d8bcff') + rect(-0.5, -4.7, 1, 2.3, '#b45cff', 0.35) + stroke('M-.18-4.300V-2.800M.18-4.300V-2.800', '#5a16b8', 0.1)) +
      lay(3, 0.3, 2.2, 7, rect(-0.3, -3, 0.6, 4.1, '#5a2bc0') + rect(-0.1, -3, 0.2, 4.1, '#8b57e6') + `<path d="M-.3-3 0-4 .3-3z" fill="#f3e8ff"/><path d="M-.11-3.640 0-4 .11-3.640z" fill="#120826"/>`) +
      // the near rim and both near sides, which hide the lower ends of the tools, and the page on the front
      g.poly([[-4.3, 1.4, 3], [4.3, 1.4, 3], [4.3, 1.8, 3], [-4.3, 1.8, 3]], MID.top) + g.poly([[3.9, -1.8, 3], [4.3, -1.8, 3], [4.3, 1.8, 3], [3.9, 1.8, 3]], MID.top) +
      g.poly([[4.3, -1.8, 3], [4.3, 1.8, 3], [4.3, 1.8, 0], [4.3, -1.8, 0]], MID.right) + g.poly([[-4.3, 1.8, 3], [4.3, 1.8, 3], [4.3, 1.8, 0], [-4.3, 1.8, 0]], '#231152') + g.line([[-4.3, 1.8, 3], [4.3, 1.8, 3]], '#d8bcff', 1.4) +
      g.left([-4.3, 1.8, 3], rect(0.35, 0.35, 7.9, 2.35, '#f3e8ff', 0.18) + rect(0.35, 0.35, 7.9, 0.62, '#8f1fff', 0.18) + dot(0.75, 0.66, 0.13, '#fff') + dot(1.15, 0.66, 0.13, '#fff') + dot(1.55, 0.66, 0.13, '#fff') + rect(2.1, 0.5, 5.8, 0.32, '#3b1a88', 0.16) +
        [0, 1, 2, 3].map((i) => rect(0.75 + i * 1.87, 1.3, 1.5, 1.1, ['#5a16b8', '#a57bea', '#3b1a88', '#8f1fff'][i], 0.14)).join('') + stroke('M1.150 1.850l.25.25.5-.5', '#fff', 0.13) + dot(3.37, 1.85, 0.32, 'none', ' stroke="#fff" stroke-width=".1"') + stroke('M4.850 2.150V1.900M5.240 2.150V1.550M5.630 2.150V1.750M6.750 1.650H7.500M6.750 2.050H7.200M3.370 1.700v.17h.15', '#fff', 0.11)) +
      g.right([4.3, 1.8, 3], rect(1.2, 0.8, 1.2, 0.35, '#e7d6ff', 0.1)) +
      close('tools')
    );
  },

  /** School administration, with the app that goes home with you. */
  school() {
    const g = kit(318, 226, 21);
    let windows = '';
    const lit = [1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0];
    [0.6, 2.1].forEach((v, r) => [0.6, 2, 3.4, 9.1, 10.5, 11.9].forEach((x, i) => (windows += rect(x, v, 0.9, 1.05, lit[(i + r * 7) % 16] ? '#f3e8ff' : '#4a23a8', 0.06))));
    return (
      stage('school', g, [318, 92, 200], [4.6, 0, 3.8], fade('school-b', [[0, '#c98aff'], [1, '#ffffff']])) +
      g.box(-3.4, -6.7, 0, 3.4, 13.4, 3.9, STEEL, 2) + g.right([0, 6.7, 3.9], windows) +
      // flag
      g.line([[-1.6, 0, 5], [-1.6, 0, 9.6]], '#e7d6ff', 3) + g.right([-1.6, 0, 9.5], `<path d="M.05 0Q.9-.35 1.500.1T2.900.1V1.500Q2.100 1.850 1.500 1.400T.05 1.500z" fill="#b45cff"/>`) +
      // the front, with its clock
      g.box(0, -2.3, 0, 1.4, 4.6, 4.3, STEEL, 0) +
      g.poly([[-3.4, 2.5, 4.3], [-3.4, 0, 6.3], [1.5, 0, 6.3], [1.5, 2.5, 4.3]], '#2a1262') + g.poly([[-3.4, -2.5, 4.3], [-3.4, 0, 6.3], [1.5, 0, 6.3], [1.5, -2.5, 4.3]], '#5a2bc0') +
      g.poly([[1.5, 2.5, 4.3], [1.5, -2.5, 4.3], [1.5, 0, 6.3]], '#3b1a88') + g.line([[1.5, 2.5, 4.3], [1.5, 0, 6.3], [1.5, -2.5, 4.3]], '#fff', 2) + g.line([[-3.4, 0, 6.3], [1.5, 0, 6.3]], '#e7d6ff', 1.6) +
      g.right([1.5, 0.62, 5.6], dot(0.62, 0.52, 0.56, '#fff') + stroke('M.62.2V.52H.86', '#5a16b8', 0.1)) +
      g.right([1.4, 2.3, 4.3], rect(1.4, 1.5, 1.8, 2.8, 'url(#school-b)', 0.05) + stroke('M2.300 1.500V4.300', '#5a16b8', 0.07) + [0.15, 0.85, 3.4, 4.1].map((x) => rect(x, 0.15, 0.36, 4.15, '#a57bea')).join('') + rect(0, 0, 4.6, 0.25, '#d8bcff')) +
      g.box(1.4, -2.7, 0, 1.5, 5.4, 0.25, MID, 0) + g.box(1.4, -2.5, 0.25, 0.9, 5, 0.25, MID, 0) +
      g.poly([[2.9, -1, 0.02], [6.4, -1.5, 0.02], [6.4, 1.5, 0.02], [2.9, 1, 0.02]], '#8f1fff', ' opacity=".45"') +
      // the app, standing on the forecourt
      g.ring(4.4, 5, 1.5, 'fill="url(#school-p)"') + g.box(4.1, 3.4, 0, 0.4, 3, 5.2, PALE, 1.8) +
      g.right([4.5, 6.4, 5.2], rect(0.16, 0.2, 2.68, 4.8, '#5a16b8', 0.25) + rect(1, 0.36, 1, 0.16, '#120826', 0.08) + rect(0.4, 0.8, 2.2, 1.15, '#fff', 0.16) + dot(0.92, 1.37, 0.32, '#8f1fff') + rect(1.42, 1.1, 0.95, 0.17, '#8f1fff', 0.08) + rect(1.42, 1.45, 0.65, 0.17, '#c3a0f5', 0.08) +
        [0, 1, 2].map((r) => rect(0.4, 2.2 + r * 0.9, 2.2, 0.68, '#7a35d8', 0.12) + dot(0.76, 2.54 + r * 0.9, 0.17, '#fff') + rect(1.1, 2.46 + r * 0.9, [1.2, 0.9, 1.1][r], 0.16, '#e7d6ff', 0.08)).join('')) +
      close('school')
    );
  },
};

const DRAWINGS = Object.fromEntries((Object.keys(DRAW) as Kind[]).map((k) => [k, DRAW[k]()])) as Record<Kind, string>;

/** The drawing's inner markup, for inline SVG with viewBox="0 0 640 400". */
export const coverMarkup = (kind: Kind) => DRAWINGS[kind];

/** The whole drawing as a standalone SVG file. */
export const coverSvg = (kind: Kind) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="1280" height="800">${DRAWINGS[kind]}</svg>`;
