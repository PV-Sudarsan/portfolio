'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COMMON, NOISE } from '@/lib/glsl';
import { paint } from '@/lib/glyphs';
import { AVENUE, CITY, CLEAR, CORE, DOME_R, PLAZA, PLAZA_R, TARGET, type V3 } from '@/lib/places';
import { STOP, STOP_COUNT } from '@/lib/stops';
import { env, near as around, seeded, smooth, U } from '@/lib/world';
import { Act, useAct } from '../Act';

/* ------------------------------------------------------------------ */
/* Measurements. Angles run clockwise on the map: 0 is north, toward    */
/* the eclipse, and a quarter turn is east                              */
/* ------------------------------------------------------------------ */

const { x: CX, z: CZ, floor: FLOOR, h: TOP } = CORE;
const DEG = Math.PI / 180;
const TURN = Math.PI * 2;

/** The wall of screens: radius, lower and upper edge, half the width of the middle screen, width of the others, and the gap between them. */
const WALL = { r: 17.6, y0: 79.3, y1: 91.1, half: 10.14, col: 5.5, gap: 0.16 };
const ROW = (WALL.y1 - WALL.y0 - WALL.gap * 2) / 3;
/** The glass leans out toward the top, as in any control tower. */
const GLASS = { r0: 20.6, r1: 22.2 };
/** Two bays without glass: one the camera comes in through, one it leaves by. In degrees. */
const BAYS: [number, number][] = [
  [155, 205],
  [85, 115],
];
/** What is left between them. */
const GLAZED = BAYS.map(([, end], i) => [end, BAYS[(i + 1) % 2][0] + (i ? 0 : 360)]);
/** Radius of the light in the ceiling. */
const RING = 9.4;
/** Ribs around the shaft. */
const RIBS = 18;
const MAST = 130;

/** Shared by the shaders of this scene. Control writes them once per frame. */
const S = {
  /** 1 while the camera is close enough for the real room; before that the windows only show a sketch of it. */
  uNear: { value: 0 },
  /** 0..1, the screens coming on. */
  uOn: { value: 1 },
  /** 0..1, the screens on the left step back while the words stand in front of them. */
  uCalm: { value: 0 },
};

/* ------------------------------------------------------------------ */
/* What is on the screens. Everything that stands still is painted once, */
/* in grey: the shader turns brightness into light and moves the rest   */
/* ------------------------------------------------------------------ */

/** The painting is a square with all the screens on it. Sizes are in design pixels; small devices get it at half size. */
const SHEET = 2048;
const SMALL = [512, 356];
const TALL = [512, 727];
const BIG = [1024, 596];
const PX = SMALL[0] / WALL.col;
const BIG_PX = BIG[0] / (WALL.half * 2);
/** Height of a line in the logs, and how many there are before they repeat. */
const LINE = 34;
const LINES = 20;
const LINES_B = 17;
/** Metres of city per design pixel on the map. */
const MPP = 0.5;

/** Upper left corner of every screen on the sheet, in the order the shader knows them. */
const PANES: [number, number][] = [
  [1024, 716], // 0 the city
  [0, 716], // 1 alerts
  [0, 0], // 2 events per hour
  [512, 0], // 3 flow
  [1024, 0], // 4 firewall log
  [1536, 0], // 5 endpoints
  [0, 358], // 6 clock
  [1024, 1316], // 7 sign-in log
  [512, 358], // 8 mail
  [1024, 358], // 9 sign-ins by hour
  [1536, 358], // 10 addresses
];
const LOG_A = [512, 716];
const LOG_B = [0, 1446];
const DIGITS = { at: [1024, 1390], w: 64 };

/** Alerts on the map: x and z in the city, size 1 to 3, and when it pulses. The big one is the tower of the next scene. */
const PINGS: [number, number, number, number][] = [
  [TARGET.x, TARGET.z, 3, 0],
  [-92, -304, 2, 0.35],
  [106, -262, 2, 0.7],
  [-134, -402, 1, 0.15],
  [-50, -234, 1, 0.55],
  [148, -346, 1, 0.8],
];

function paintSheet(ctx: CanvasRenderingContext2D, family: string) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, SHEET, SHEET);
  const tone = (v: number) => {
    const n = Math.round(v * 255);
    ctx.fillStyle = ctx.strokeStyle = `rgb(${n},${n},${n})`;
  };
  const rect = (x: number, y: number, w: number, h: number, v: number) => {
    tone(v);
    ctx.fillRect(x, y, w, h);
  };
  const text = (s: string, x: number, y: number, size: number, v: number, align: CanvasTextAlign = 'left', weight = 500) => {
    tone(v);
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = align;
    ctx.fillText(s, x, y);
  };
  const title = (s: string, x: number, y: number, cap: number, v: number) => {
    tone(v);
    return paint(ctx, s, x, y, cap, 'mid', 0.06);
  };
  const on = ([x, y]: number[], fn: () => void) => {
    ctx.save();
    ctx.translate(x, y);
    fn();
    ctx.restore();
  };
  const head = (name: string) => {
    title(name, 22, 45, 21, 0.95);
    text('SAMPLE DATA', 490, 45, 27, 0.68, 'right', 700);
    rect(22, 59, 468, 2, 0.28);
  };
  const rnd = seeded(192);
  const address = () => `192.0.2.${10 + Math.floor(rnd() * 90)}`;
  const time = (back: number) => {
    const s = 2 * 3600 + 14 * 60 - back;
    return [s / 3600, (s / 60) % 60, s % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':');
  };

  // the queue: one that matters, two that might, and the rest
  on(PANES[1], () => {
    head('ALERTS');
    rect(22, 78, 468, 206, 0.94);
    title('HIGH', 44, 172, 72, 0);
    text('02:14', 470, 134, 44, 0, 'right', 700);
    text('server', 44, 222, 38, 0, 'left', 700);
    text('192.0.2.44', 470, 222, 38, 0, 'right', 700);
    text('sign-in from a new address', 44, 262, 31, 0.12, 'left', 600);
    ['mail', 'endpoint'].forEach((s, i) => {
      const y = 302 + i * 116;
      rect(22, y, 468, 102, 0.13);
      rect(22, y, 9, 102, 0.8);
      title('MEDIUM', 50, y + 44, 29, 0.85);
      text(i ? '02:07' : '02:11', 470, y + 44, 30, 0.72, 'right', 600);
      text(s, 50, y + 83, 29, 0.66);
      text(i ? '192.0.2.61' : '192.0.2.17', 470, y + 83, 29, 0.66, 'right');
    });
    ['endpoint', 'sign-in', 'firewall', 'mail', 'sign-in'].forEach((s, i) => {
      const y = 566 + i * 36;
      title('LOW', 50, y, 14, 0.42);
      text(s, 120, y, 24, 0.4);
      text(address(), 372, y, 24, 0.4, 'right');
      text(time(520 + i * 131).slice(0, 5), 470, y, 24, 0.4, 'right');
    });
  });

  on(PANES[2], () => {
    head('EVENTS PER HOUR');
    [98, 170, 241].forEach((y) => rect(26, y, 464, 1.5, 0.12));
    rect(26, 313, 464, 2, 0.4);
    ['03', '09', '15', '21'].forEach((s, i) => text(s, 36 + i * 116.4, 341, 23, 0.6, 'center'));
    text('now', 490, 341, 23, 0.95, 'right', 700);
  });

  on(PANES[3], () => {
    head('FLOW');
    // from four addresses, through the firewall, to four services. The loud one is the alert
    const half = (rows: [string, number][], out: number, mid: number, side: 1 | -1) => {
      let y = 84;
      let m = 112;
      rows.forEach(([s, w], i) => {
        const loud = i === 2;
        tone(loud ? 0.44 : 0.15);
        ctx.lineWidth = w;
        ctx.beginPath();
        ctx.moveTo(out, y + w / 2);
        ctx.bezierCurveTo((out + mid) / 2, y + w / 2, (out + mid) / 2, m + w / 2, mid, m + w / 2);
        ctx.stroke();
        rect(out - 4, y, 8, w, loud ? 1 : 0.8);
        text(s, out - 16 * side, y + w / 2 + 8, 24, loud ? 1 : 0.66, side > 0 ? 'right' : 'left', loud ? 700 : 500);
        y += w + 28;
        m += w + 9;
      });
    };
    half([['.10', 18], ['.23', 32], ['.44', 46], ['.71', 24]], 92, 252, 1);
    half([['sign-in', 34], ['mail', 20], ['server', 44], ['endpoint', 22]], 396, 262, -1);
    rect(252, 104, 10, 162, 1);
    text('firewall', 257, 338, 25, 0.9, 'center', 600);
  });

  on(PANES[4], () => head('FIREWALL'));
  on(PANES[5], () => head('ENDPOINTS'));
  on(PANES[6], () => {
    head('CLOCK');
    ['hours', 'minutes', 'seconds'].forEach((s, i) => text(s, 96 + i * 160, 300, 27, 0.6, 'center'));
  });
  on(PANES[7], () => head('SIGN-IN'));
  on(PANES[8], () => {
    head('MAIL PER MINUTE');
    [128, 188, 248].forEach((y) => rect(22, y, 468, 1.5, 0.1));
    rect(22, 313, 468, 2, 0.4);
    text('02:04', 22, 341, 23, 0.6);
    text('02:09', 256, 341, 23, 0.6, 'center');
    text('02:14', 490, 341, 23, 0.6, 'right');
  });
  on(PANES[9], () => {
    head('SIGN-IN BY HOUR');
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].forEach((s, i) => text(s, 22, 100 + i * 32, 22, 0.55));
    ['00', '06', '12', '18'].forEach((s, i) => text(s, 74 + i * 105, 341, 22, 0.55));
  });
  on(PANES[10], () => {
    head('ADDRESSES');
    [44, 23, 71, 17, 61, 10, 38].forEach((n, i) => text(`192.0.2.${n}`, 22, 103 + i * 36, 25, i ? 0.62 : 1, 'left', i ? 500 : 700));
  });

  // the logs, long enough to scroll without anybody noticing where they start again
  const log = (n: number, row: (i: number) => { cells: [string, number, CanvasTextAlign?][]; loud: boolean }) => {
    for (let i = 0; i <= n; i++) {
      const r = row(i % n);
      if (r.loud) rect(14, i * LINE + 2, 484, LINE - 4, 0.2);
      r.cells.forEach(([s, x, align]) => text(s, x, i * LINE + 25, 25, r.loud ? 1 : 0.62, align, r.loud ? 700 : 500));
    }
  };
  const makeA = Array.from({ length: LINES }, (_, i) => {
    const loud = i === 6 || i === 15;
    return { loud, cells: [[time(400 - i * 7), 22], [address(), 142], [['mail', 'server', 'endpoint'][Math.floor(rnd() * 3)], 280], [loud ? 'blocked' : 'ok', 490, 'right']] as [string, number, CanvasTextAlign?][] };
  });
  const makeB = Array.from({ length: LINES_B }, (_, i) => {
    const loud = i === 4 || i === 5 || i === 11;
    return { loud, cells: [[time(300 - i * 5), 22], [address(), 142], [['in', 'out'][Math.floor(rnd() * 2)], 300], [loud ? 'blocked' : 'allowed', 490, 'right']] as [string, number, CanvasTextAlign?][] };
  });
  on(LOG_A, () => log(LINES, (i) => makeA[i]));
  on(LOG_B, () => log(LINES_B, (i) => makeB[i]));

  on(DIGITS.at, () => {
    for (let i = 0; i < 10; i++) {
      tone(1);
      paint(ctx, String(i), i * DIGITS.w + 3, 110, 100, 'tower');
    }
  });

  // words on the map, in the corners the shield leaves free
  on(PANES[0], () => {
    title('CITY', 24, 54, 30, 1);
    text('SAMPLE DATA', 1004, 44, 22, 0.9, 'right', 700);
    text('02:14', 1004, 84, 34, 0.7, 'right', 600);
    rect(1000 - 50 / MPP, 490, 50 / MPP, 2.5, 0.6);
    text('50 m', 1000, 478, 24, 0.6, 'right');
    const [hx, hy] = [512 + (TARGET.x - PLAZA[0]) / MPP, 298 + (TARGET.z - PLAZA[2]) / MPP];
    rect(hx + 38, hy - 1, 44, 2.5, 0.9);
    title('HIGH', hx + 90, hy + 2, 27, 1);
    text('192.0.2.44', hx + 90, hy + 31, 25, 0.85, 'left', 600);
  });
}

/** One number per pixel is enough: the colour is made in the shader. */
function useSheet(full: boolean) {
  const gl = useThree((s) => s.gl);
  const made = useMemo(() => {
    const size = full ? SHEET : SHEET / 2;
    const data = new Uint8Array(size * size);
    const map = new THREE.DataTexture(data, size, size, THREE.RedFormat);
    map.generateMipmaps = true;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.anisotropy = Math.min(full ? 8 : 4, gl.capabilities.getMaxAnisotropy());
    const draw = () => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d', { willReadFrequently: true })!;
      ctx.scale(size / SHEET, size / SHEET);
      paintSheet(ctx, `${getComputedStyle(document.documentElement).getPropertyValue('--font-body') || 'system-ui'}, sans-serif`);
      const px = ctx.getImageData(0, 0, size, size).data;
      for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
      map.needsUpdate = true;
    };
    draw();
    return { map, draw };
  }, [full, gl]);
  useEffect(() => {
    // the first drawing may have been made before the page's font arrived
    let live = true;
    const family = getComputedStyle(document.documentElement).getPropertyValue('--font-body');
    const sizes = [500, 600, 700].map((w) => `${w} 24px ${family || 'system-ui'}`);
    if (!sizes.every((s) => document.fonts.check(s))) Promise.all(sizes.map((s) => document.fonts.load(s))).then(() => live && made.draw(), () => undefined);
    return () => {
      live = false;
      made.map.dispose();
    };
  }, [made]);
  return made.map;
}

/** The city's own ground plan, one texel per block: offset x and z, width, and depth with the height packed on top. City.tsx draws its numbers in the same order. */
function usePlan() {
  const map = useMemo(() => {
    const rnd = seeded(20260612);
    const { x: X, zFrom, zTo, block } = CITY;
    const w = Math.floor((2 * X) / block) + 1;
    const h = Math.ceil((zFrom - zTo) / block);
    const data = new Float32Array(w * h * 4);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const r = Array.from({ length: 8 }, rnd);
        const [x, z] = [-X + i * block, zFrom - j * block];
        const [ox, oz] = [(r[0] - 0.5) * 3, (r[1] - 0.5) * 3];
        const [bw, bd] = [7.2 + r[2] * 4.2, 7.2 + r[3] * 4.2];
        const side = Math.abs(x + ox) - bw / 2;
        if (side < AVENUE || r[4] < 0.05 || CLEAR.some(([cx, cz, cr]) => Math.hypot(x + ox - cx, z + oz - cz) < cr + 5)) continue;
        const heart = Math.exp(-((Math.hypot((x + ox) * 0.8, z + oz - PLAZA[2]) / 150) ** 2));
        const tall = 9 + Math.pow(r[5], 2.1) * 30 + heart * (14 + 34 * r[6]) + (side < AVENUE + 16 ? 6 + r[6] * 12 : 0);
        data.set([ox, oz, bw, bd + Math.floor(tall) * 32], (j * w + i) * 4);
      }
    }
    const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
    t.needsUpdate = true;
    return t;
  }, []);
  useEffect(() => () => map.dispose(), [map]);
  return map;
}

/* ------------------------------------------------------------------ */
/* Shader code for the room                                             */
/* ------------------------------------------------------------------ */

const f = (n: number) => n.toFixed(4);
const v2 = (a: number[]) => `vec2(${f(a[0])}, ${f(a[1])})`;

const ROOM = /* glsl */ `
${NOISE}
${COMMON}
uniform float uNear, uOn, uCalm;
const vec2 MID = vec2(${f(CX)}, ${f(CZ)});
const float FLOOR = ${f(FLOOR)}, TOP = ${f(TOP)};
const float R = ${f(WALL.r)}, Y0 = ${f(WALL.y0)}, Y1 = ${f(WALL.y1)}, HALF = ${f(WALL.half)}, COL = ${f(WALL.col)}, GAP = ${f(WALL.gap)}, ROW = ${f(ROW)};
const float PX = ${f(PX)}, BIG_PX = ${f(BIG_PX)};
/* how far the screens reach along the wall, to either side of its middle */
const float REACH = HALF + (GAP + COL) * 2.;

/* which screen is at this point of the wall, and where on it: s runs along the wall from its middle, p in design pixels from the upper left */
int paneAt(float s, float y, out vec2 p){
  p = vec2(0.);
  float h = Y1 - y, m = abs(s) - HALF - GAP;
  if (h < 0. || y < Y0) return -1;
  if (m < -GAP) { p = vec2(s + HALF, h) * BIG_PX; return 0; }
  float col = floor(m / (COL + GAP)), u = m - col * (COL + GAP);
  float row = floor(h / (ROW + GAP)), v = h - row * (ROW + GAP);
  if (m < 0. || col > 1. || u > COL) return -1;
  if (s < 0.) u = COL - u;
  if (col < .5) {
    float cut = s > 0. ? 2. : 1.;                 /* the tall screen is above on the right, below on the left */
    bool tall = s > 0. ? row < 2. : row > .5;
    float from = tall == (s > 0.) ? 0. : cut * (ROW + GAP);
    float size = tall ? ROW * 2. + GAP : ROW;
    if (h - from > size) return -1;
    p = vec2(u, h - from) * PX;
    return s > 0. ? (tall ? 1 : 2) : (tall ? 7 : 6);
  }
  if (v > ROW) return -1;
  p = vec2(u, v) * PX;
  return (s > 0. ? 3 : 8) + int(row);
}

/* the ring of light in the ceiling, from anywhere in the room: r is the distance from its middle */
vec3 ringAt(float r, float soft){
  float d = abs(r - ${f(RING)});
  return (mix(HOT, PALE, .5) * 2.4 * smoothstep(.16 + soft, .05, d) * min(1., .16 / (soft + .1)) + VIOLET * (.16 * exp(-d * 1.8) + .012)) * uOn;
}
float calm(float s){ return 1. - uCalm * .68 * smoothstep(-HALF + .2, -HALF - .4, s); }
/* the wall of screens as a lamp: only its large shapes */
vec3 wallGlow(float s, float y, float soft){
  float m = abs(s);
  float inside = smoothstep(REACH + soft, REACH - soft, m) * smoothstep(Y0 - soft, Y0 + soft, y) * smoothstep(Y1 + soft, Y1 - soft, y);
  float seam = 1. - smoothstep(GAP + soft, GAP * .4, abs(m - HALF)) * .5;
  /* the round city in the middle, brightest at its heart, and the quieter screens around it */
  float d = length(vec2(s, y - ${f((WALL.y0 + WALL.y1) / 2)}));
  vec3 city = (VIOLET * .30 + HOT * .14) * exp(-d * d * .022) + VIOLET * (.10 + .16 * smoothstep(${f(DOME_R / MPP / BIG_PX)} + soft, ${f(DOME_R / MPP / BIG_PX)} - soft, d));
  vec3 c = mix(city, VIOLET * .10 + HOT * .06, smoothstep(-soft - .1, soft + .1, m - HALF));
  /* the one bright alert */
  vec2 q = vec2(s - HALF - 2.9, y - (Y1 - 1.95));
  c += PALE * .55 * smoothstep(2.5 + soft, 2.5 - soft, abs(q.x)) * smoothstep(1.1 + soft, 1.1 - soft, abs(q.y));
  return c * inside * seam * uOn * calm(s);
}
`;

/** The air in the room, lit by the screens: far things lift off the near ones, and what stands close stays black. */
const AIR = /* glsl */ `
vec3 air(vec3 c, vec3 w, vec3 eye){
  float k = exp(-min(distance(w, eye), 44.) * .030);
  return haze(mix((VIOLET * .005 + DEEP * .004) * uOn, c, k), w);
}
`;

/** Follows a line of sight through the room until it meets the wall of screens, the ceiling or the windows. `wall` says what the screens look like there. */
const TRACE = (wall: string) => /* glsl */ `
vec3 lookAt(vec3 o, vec3 d, float soft){
  vec2 q = o.xz - MID;
  float A = max(dot(d.xz, d.xz), 1e-5), B = dot(q, d.xz), C = dot(q, q) - R * R, D = B * B - A * C;
  if (D < 0.) return skyBase(d);
  float t = (-B + sqrt(D)) / A;
  float up = d.y > 1e-4 ? (TOP - o.y) / d.y : 1e5;
  /* from outside, the back of the screens may be in the way */
  float t1 = (-B - sqrt(D)) / A;
  if (t1 > 0.) {
    vec3 p = o + d * t1; float a = atan(p.x - MID.x, MID.y - p.z);
    if (abs(a) * R < REACH && p.y > Y0 && p.y < Y1) return VOID * .4;
  }
  if (up < t) return ringAt(length((o + d * up).xz - MID), soft * up);
  if (t < 0.) return vec3(0.);
  vec3 p = o + d * t;
  if (p.y < FLOOR) return VOID;
  float s = atan(p.x - MID.x, MID.y - p.z) * R, b = soft * t;
  if (abs(s) < REACH + b) return ${wall};
  return skyBase(d) * .7;
}
`;

/** Every screen, drawn from the sheet and from numbers. */
const SCREENS = /* glsl */ `
uniform sampler2D uSheet, uPlan;
const vec2 ORG[11] = vec2[11](${PANES.map(v2).join(', ')});
const vec4 PING[${PINGS.length}] = vec4[${PINGS.length}](${PINGS.map((p) => `vec4(${p.map(f).join(', ')})`).join(', ')});
const float MPP = ${f(MPP)};

vec3 lamp(float v){
  vec3 dim = mix(vec3(.10, .035, .72), VIOLET, smoothstep(.05, .5, v));
  return dim * (.70 * smoothstep(0., .55, v) + .55 * v) + HOT * smoothstep(.25, .85, v) * .66 + PALE * smoothstep(.55, 1., v) * .95 + PALE * max(v - 1., 0.) * 1.5;
}
float ink(vec2 at, vec2 gx, vec2 gy){ return textureGrad(uSheet, at / ${f(SHEET)}, gx / ${f(SHEET)}, gy / ${f(SHEET)}).r; }
/* a filled box with edges as soft as one screen pixel */
float box(vec2 p, vec2 a, vec2 b, vec2 w){ vec2 q = smoothstep(a - w, a + w, p) * smoothstep(b + w, b - w, p); return q.x * q.y; }
/* a thin line that gets dimmer instead of thinner than a pixel */
float thin(float d, float half_, float px){ return smoothstep(half_ + px, max(half_ - px, 0.), abs(d)) * min(1., (half_ * 2. + .001) / px); }

float cityMap(vec2 p, vec2 gx, vec2 gy, vec2 w){
  float px = max(w.x, w.y) * MPP;
  vec2 m = (p - ${v2(BIG)} * .5) * MPP, at = m + uHeart;   /* metres from the plaza, and the place in the city */
  float d = length(m), v = 0.;
  /* every few seconds the tower takes a look around: a ring runs out and lights the blocks it passes */
  float core = length(at - MID), wave = fract(uTime / 6.5) * 330.;
  float lift = exp(-max(wave - core, 0.) * .030) * step(core, wave);
  float front = exp(-abs(core - wave) * .22);

  vec2 g = vec2(at.x + ${f(CITY.x)}, ${f(CITY.zFrom)} - at.y) / ${f(CITY.block)};
  vec2 id = floor(g + .5);
  float known = step(d, ${f(DOME_R)});
  if (id.x >= 0. && id.y >= 0. && id.x < float(textureSize(uPlan, 0).x) && id.y < float(textureSize(uPlan, 0).y)) {
    vec4 t = texelFetch(uPlan, ivec2(id), 0);
    float tall = floor(t.w / 32.); vec2 half_ = vec2(t.z, t.w - tall * 32.) * .5;
    vec2 q = abs((g - id) * ${f(CITY.block)} * vec2(1., -1.) - t.xy) - half_;
    float e = max(q.x, q.y), tone = smoothstep(12., 72., tall);
    float body = smoothstep(px, -px, e) * step(.1, t.z);
    float edge = body * smoothstep(-1.5 - px, -1.5 + px, e);
    float heart = exp(-d * .0125);
    v += (body * (.09 + .30 * tone + .38 * heart) + edge * (.18 + .42 * tone)) * (.85 + 1.5 * lift) * mix(.45, 1., known);
    v += body * step(.985, h21(id + floor(uTime * .7 + h21(id) * 9.))) * .5;
    /* streets between the blocks */
    vec2 r = abs(fract(g) - .5) * ${f(CITY.block)};
    v += .07 * max(thin(r.x, .35, px), thin(r.y, .35, px)) * step(${f(AVENUE + 4)}, abs(at.x)) * step(${f(PLAZA_R)}, d) * (1. + 2. * front);
  }
  /* light in the streets, strongest in the middle */
  v += (.21 * exp(-d * .016) + .06) * known;
  /* the avenue, with traffic, and the plaza with its rings */
  float out_ = step(${f(PLAZA_R)}, d);
  v += .34 * thin(abs(at.x) - ${f(AVENUE)}, .4, px) * out_;
  float lane = abs(at.x) - 7., dir = at.x < 0. ? 1. : -1.;
  float run = fract((at.y * dir - uTime * 26.) / 46.);
  v += thin(lane, .7, px) * exp(-run * 5.) * smoothstep(0., .04, run) * .9 * out_;
  v += .55 * thin(d - ${f(PLAZA_R)}, .6, px) + .22 * thin(d - 34., .35, px) + .22 * thin(d - 18., .35, px);
  v += box(at, vec2(-27., -318.5), vec2(27., -315.), vec2(px)) * .55;
  /* the shield */
  v += .62 * thin(d - ${f(DOME_R)}, .7, px) + .10 * exp(-max(${f(DOME_R)} - d, 0.) * .12) * known;
  v += .30 * thin(d - ${f(DOME_R)} + 4., 1.6, px) * step(.5, fract(atan(m.x, m.y) * 34.));
  /* this tower */
  v += 1.1 * thin(core - 11., .8, px) + smoothstep(5. + px, 5. - px, core) * 1.1 + front * .10;
  /* alerts: small, middle and large */
  for (int i = 0; i < ${PINGS.length}; i++) {
    vec2 q = abs(at - PING[i].xy); float n = PING[i].z, half_ = 1.6 + n * n * .95;
    float beat = fract(uTime * (.20 + n * .09) + PING[i].w), e = max(q.x, q.y);
    float tone = .34 + n * .29;
    v = mix(v, tone, smoothstep(half_ + px, half_ - px, e));
    v += thin(e - half_ - 2.5 - beat * (4. + n * 6.), .35 + n * .25, px) * (1. - beat) * tone * 1.2;
  }
  /* a quiet patch behind the one label that stands on top of houses */
  vec2 tag = ${v2([512 + (TARGET.x - PLAZA[0]) / MPP + 84, 298 + (TARGET.z - PLAZA[2]) / MPP - 34])};
  v *= 1. - .82 * box(p, tag, tag + vec2(134., 76.), w + 5.);
  return max(v, ink(ORG[0] + p, gx, gy));
}

float logs(vec2 at, vec2 p, float count, float rows, float every, vec2 gx, vec2 gy){
  float k = uTime / every, line = (p.y - 70.) / ${f(LINE)};
  float roll = floor(k) + smoothstep(0., .35, fract(k));
  float v = ink(at + vec2(p.x, mod(line + roll, count) * ${f(LINE)}), gx, gy);
  return v * mix(.70, 1.3, smoothstep(rows - 1.6, rows - 1., line)) * smoothstep(-.1, .5, line) * step(line, rows);
}

float events(float i){
  float day = exp(-sq((i - 8.) / 3.6)) * .62 + exp(-sq((i - 13.) / 2.4)) * .34;
  return .09 + day + .12 * h11(i + 3.);
}

/* light of one screen. gx and gy say how far p moves across one pixel of the picture */
vec3 pane(int k, vec2 p, vec2 gx, vec2 gy){
  vec2 w = max((abs(gx) + abs(gy)) * .5, .4);
  float v = 0.;
  if (k == 0) v = cityMap(p, gx, gy, w);
  else if (k == 7) v = p.y < 66. ? ink(ORG[7] + p, gx, gy) : logs(${v2(LOG_A)}, p, ${f(LINES)}, 19., 1.1, gx, gy);
  else {
    v = ink(ORG[k] + p, gx, gy);
    if (k == 1) {
      float beat = .5 + .5 * sin(uTime * 2.6);
      v *= p.y > 74. && p.y < 288. ? .80 + .24 * beat : 1.;
    } else if (k == 2) {
      float i = floor((p.x - 26.) / 19.4), u = p.x - 26. - i * 19.4;
      if (i >= 0. && i < 24.) {
        float now = step(22.5, i), h = mix(events(i), .84 + .14 * fract(uTime * .05), now), y = 312. - h * 222.;
        v += box(vec2(u, p.y), vec2(2.5, y), vec2(17.5, 312.), w) * mix(.26 + .30 * smoothstep(y + 90., y, p.y), .92 + .15 * sin(uTime * 3.), now);
      }
    } else if (k == 3) {
      float band = smoothstep(.06, .14, v) * step(v, .52);
      v += band * pw(.5 + .5 * sin(p.x * .06 - uTime * 3. + floor(p.y / 60.) * 1.9), 9.) * .42 * step(76., p.y);
    } else if (k == 4) {
      if (p.y > 66.) v = logs(${v2(LOG_B)}, p, ${f(LINES_B)}, 8., .7, gx, gy);
    } else if (k == 5) {
      vec2 g = (p - vec2(22., 80.)) / 26., id = floor(g);
      if (id.x >= 0. && id.y >= 0. && id.x < 18. && id.y < 10.) {
        float h = h21(id + 4.);
        v += box(fract(g) * 26., vec2(2.), vec2(22.), w) * (.10 + .34 * h * h + step(.955, h) * (.45 + .35 * sin(uTime * 2.4 + h * 900.)));
      }
    } else if (k == 6) {
      float t = floor(${2 * 3600 + 14 * 60}. + mod(uTime, 3600.)), x = p.x - 32., i = floor(x / 160.), u = x - i * 160.;
      if (i >= 0. && i < 3. && p.y > 128. && p.y < 248.) {
        float two = i < .5 ? floor(t / 3600.) : i < 1.5 ? mod(floor(t / 60.), 60.) : mod(t, 60.);
        float n = u < 64. ? floor(two / 10.) : mod(two, 10.), q = u < 64. ? u : u - 64.;
        if (u < 128.) v += ink(${v2(DIGITS.at)} + vec2(n * 64. + clamp(q, .5, 63.5), p.y - 128.), gx, gy) * (i < 1.5 ? 1. : .6);
        else if (i < 1.5) v += (box(vec2(u, p.y), vec2(139., 162.), vec2(149., 176.), w) + box(vec2(u, p.y), vec2(139., 200.), vec2(149., 214.), w)) * .8;
      }
    } else if (k == 8) {
      float x = p.x * .011 + uTime * .30;
      float y = vnoise(vec2(x, 3.)) * .60 + vnoise(vec2(x * 2.6, 9.)) * .28 + vnoise(vec2(x * 7., 5.)) * .10;
      float n = vnoise(vec2(x + .011, 3.)) * .60 + vnoise(vec2((x + .011) * 2.6, 9.)) * .28 + vnoise(vec2((x + .011) * 7., 5.)) * .10;
      float at = 306. - y * 200., slope = (n - y) * 200., e = (p.y - at) / sqrt(1. + slope * slope);
      if (p.x > 22. && p.x < 490. && p.y < 312.) v += thin(e, 1.7, w.y) * .95 + step(0., e) * .30 * smoothstep(150., 0., p.y - at);
    } else if (k == 9) {
      vec2 g = (p - vec2(70., 76.)) / vec2(17.5, 32.), id = floor(g);
      if (id.x >= 0. && id.y >= 0. && id.x < 24. && id.y < 7.) {
        float work = exp(-sq((id.x - 11.) / 4.2)) * (id.y < 5. ? 1. : .22);
        float h = clamp(work * (.55 + .6 * h21(id)) + .06 + step(.97, h21(id + 40.)) * .7, 0., 1.);
        v += box(fract(g) * vec2(17.5, 32.), vec2(1.2), vec2(16.3, 30.8), w) * h * .85;
      }
    } else if (k == 10) {
      float i = floor((p.y - 78.) / 36.), u = p.y - 78. - i * 36.;
      if (i >= 0. && i < 7.) {
        float len = (.98 * exp(-i * .34) + .02 * sin(uTime * 1.7 + i * 2.)) * 326.;
        v += box(vec2(p.x, u), vec2(162., 7.), vec2(162. + len, 28.), w) * (i < .5 ? .95 : .36);
      }
    }
  }
  return lamp(v) * uOn + VIOLET * .010 * uOn;
}
/* the same, by place on the wall: b is how blurred it is, in metres */
vec3 wallPane(float s, float y, float b){
  vec2 p; int k = paneAt(s, y, p);
  if (k < 0) return vec3(0.);
  float size = k == 0 ? BIG_PX : PX;
  return pane(k, p, vec2(b * size, 0.), vec2(0., b * size)) * calm(s);
}
`;

/* ------------------------------------------------------------------ */
/* Building with rings and boxes                                        */
/* ------------------------------------------------------------------ */

const polar = (a: number, r: number, y: number, at: [number, number] = [CX, CZ]): V3 => [at[0] + Math.sin(a) * r, y, at[1] - Math.cos(a) * r];

/** Collects flat and curved pieces into one mesh. Every piece carries a number that tells the shader what it is. */
function builder() {
  const pos: number[] = [];
  const nor: number[] = [];
  const part: number[] = [];
  /** Four corners in order around the face; it is turned to face along its normals. */
  const quad = (c: V3[], n: V3[], kind: number, along: number[] = [0, 0, 0, 0]) => {
    const [a, b, d] = [c[0], c[1], c[2]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const facing = (u[1] * v[2] - u[2] * v[1]) * n[0][0] + (u[2] * v[0] - u[0] * v[2]) * n[0][1] + (u[0] * v[1] - u[1] * v[0]) * n[0][2];
    (facing >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).forEach((i) => {
      pos.push(...c[i]);
      nor.push(...n[i]);
      part.push(kind, along[i]);
    });
  };
  /**
   * A line of [radius, height] turned around the middle. Listed so that the
   * outside is on its right going up. Corners flatter than about 35 degrees are rounded.
   */
  const ring = (line: [number, number][], kind: number, o: { from?: number; to?: number; steps?: number; at?: [number, number] } = {}) => {
    const { from = 0, to = TURN, steps = 72, at } = o;
    const flat = line.slice(1).map(([r, y], i) => {
      const [dr, dy] = [r - line[i][0], y - line[i][1]];
      const l = Math.hypot(dr, dy) || 1;
      return [dy / l, -dr / l];
    });
    const soft = (i: number, own: number) => {
      const other = flat[i === own ? own - 1 : own + 1];
      const me = flat[own];
      if (!other || other[0] * me[0] + other[1] * me[1] < 0.82) return me;
      const s = [other[0] + me[0], other[1] + me[1]];
      const l = Math.hypot(s[0], s[1]);
      return [s[0] / l, s[1] / l];
    };
    let run = 0;
    for (let i = 0; i < line.length - 1; i++) {
      const [p, q] = [line[i], line[i + 1]];
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const [n0, n1] = [soft(i, i), soft(i + 1, i)];
      for (let k = 0; k < steps; k++) {
        const a = from + ((to - from) * k) / steps;
        const b = from + ((to - from) * (k + 1)) / steps;
        const n = (t: number, m: number[]): V3 => [Math.sin(t) * m[0], m[1], -Math.cos(t) * m[0]];
        quad([polar(a, p[0], p[1], at), polar(b, p[0], p[1], at), polar(b, q[0], q[1], at), polar(a, q[0], q[1], at)], [n(a, n0), n(b, n0), n(b, n1), n(a, n1)], kind, [run, run, run + len, run + len]);
      }
      run += len;
    }
  };
  /** A curved bar: a box bent around the middle. */
  const arc = (a: number, b: number, r0: number, r1: number, y0: number, y1: number, kind: number, at?: [number, number]) => {
    const steps = Math.max(1, Math.ceil(((b - a) * r1) / 0.9));
    ring([[r0, y0], [r1, y0], [r1, y1], [r0, y1], [r0, y0]], kind, { from: a, to: b, steps, at });
    [a, b].forEach((t, i) => {
      const n: V3 = [Math.cos(t) * (i ? 1 : -1), 0, Math.sin(t) * (i ? 1 : -1)];
      quad([polar(t, r0, y0, at), polar(t, r1, y0, at), polar(t, r1, y1, at), polar(t, r0, y1, at)], [n, n, n, n], kind);
    });
  };
  const geometry = () => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
    return g;
  };
  return { quad, ring, arc, geometry };
}

/* ------------------------------------------------------------------ */
/* The tower                                                            */
/* ------------------------------------------------------------------ */

const P = { shaft: 0, side: 1, edge: 2, head: 3, mast: 4, glass: 5 };
/** Where the ribs end, under the room. */
const NECK = 76.4;

/** Radius of the ribs and of the shaft between them, by height: roots, a slender middle, and arms that open to carry the room. */
const ribAt = (y: number) => 6.3 + 7.2 * Math.exp(-y / 6.5) + 15.4 * Math.pow(Math.max(0, (y - 48) / (NECK - 48)), 2.7);
const shaftAt = (y: number) => 4.7 + 4.2 * Math.exp(-y / 5) + 16.2 * Math.pow(Math.max(0, (y - 50) / (NECK - 50)), 3.2);

function towerGeometry(full: boolean) {
  const b = builder();
  const rows = full ? 34 : 20;
  // close together where the curve is tight
  const ys = Array.from({ length: rows + 1 }, (_, i) => {
    const k = i / rows;
    return NECK * (k < 0.35 ? 0.62 * Math.pow(k / 0.35, 1.7) * 0.9 : 0.558 + 0.442 * Math.pow((k - 0.35) / 0.65, 0.8));
  });
  b.ring(ys.map((y) => [shaftAt(y), y]), P.shaft, { steps: RIBS * 2 });
  for (let i = 0; i < RIBS; i++) {
    const a = ((i + 0.5) / RIBS) * TURN;
    const t: V3 = [Math.cos(a), 0, Math.sin(a)];
    for (let j = 0; j < rows; j++) {
      const [y0, y1] = [ys[j], ys[j + 1]];
      const [r0, r1] = [ribAt(y0), ribAt(y1)];
      const half = 0.3;
      const side = (r: number, y: number, s: number): V3 => {
        const p = polar(a, r, y);
        return [p[0] + t[0] * half * s, y, p[2] + t[2] * half * s];
      };
      for (const s of [1, -1]) {
        const n: V3 = [t[0] * s, 0, t[2] * s];
        b.quad([side(shaftAt(y0) - 0.2, y0, s), side(r0, y0, s), side(r1, y1, s), side(shaftAt(y1) - 0.2, y1, s)], [n, n, n, n], P.side, [y0, y0, y1, y1]);
      }
      const slope = Math.atan2(r1 - r0, y1 - y0);
      const n: V3 = [Math.sin(a) * Math.cos(slope), -Math.sin(slope), -Math.cos(a) * Math.cos(slope)];
      b.quad([side(r0, y0, -1), side(r0, y0, 1), side(r1, y1, 1), side(r1, y1, -1)], [n, n, n, n], P.edge, [y0, y0, y1, y1]);
    }
  }
  const steps = full ? 96 : 72;
  // the balcony below the glass, and the roof above it
  b.ring([[20.4, 76.1], [22.7, 76.5], [23.1, 76.9], [23.1, 77.9], [22.8, 78.15], [GLASS.r0 - 0.1, 78.15]], P.head, { steps });
  b.ring([[GLASS.r1 - 0.2, 91.9], [24.2, 92.2], [24.5, 92.5], [24.5, 93.1], [24, 93.4], [15, 94.7], [8, 95.6], [7.4, 95.7], [7.2, 98.4], [6.8, 98.7], [2.4, 99.3]], P.head, { steps });
  b.ring([[GLASS.r0, 78.1], [GLASS.r1, 91.95]], P.glass, { steps });
  // the mast, with a few platforms and whips
  b.ring([[2.4, 99.3], [1.35, 102], [1, 108], [0.72, 116], [0.46, 123], [0.2, MAST]], P.mast, { steps: 10 });
  [[103, 2.9], [108.5, 2.2], [115, 1.6], [121, 1.1]].forEach(([y, r]) => b.ring([[0.3, y - 0.12], [r, y - 0.12], [r, y + 0.12], [0.3, y + 0.12]], P.mast, { steps: full ? 20 : 12 }));
  const whip = (a: number, r: number, y: number, h: number) => {
    const at = polar(a, r, 0);
    b.ring([[0.09, y], [0.05, y + h]], P.mast, { steps: 4, at: [at[0], at[2]] });
  };
  [[0.4, 5.6, 98.5, 7], [1.9, 5.9, 98.5, 4.5], [3.4, 5.4, 98.5, 9], [5.1, 5.8, 98.5, 5.5], [0.9, 2.6, 103, 5], [4.1, 2.6, 103, 4]].forEach(([a, r, y, h]) => whip(a, r, y, h));
  return b.geometry();
}

const towerVert = /* glsl */ `
attribute vec2 aPart;
uniform float uMirror;
centroid varying vec3 vN, vW; centroid varying vec2 vPart;
void main(){
  vN = normal; vPart = aPart; vW = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position.x, position.y * uMirror, position.z, 1.);
}`;

const towerFrag = /* glsl */ `
${ROOM}
${TRACE('wallGlow(s, p.y, b)')}
uniform float uMirror;
centroid varying vec3 vN, vW; centroid varying vec2 vPart;
const float RIB = ${f(TURN / RIBS)};     /* angle from one rib to the next */
/* the haze eats less of the tower than of the houses, so it stays a black shape against the light */
vec3 dark(vec3 c, vec3 w){ return mix(c, haze(c, w), .24); }
/* a line of light: under a pixel wide it gets dimmer, not thinner */
float line(float d, float half_, float px){ return smoothstep(half_ + px, max(half_ - px * .5, 0.), abs(d)) * min(1., half_ * 2. / px); }

void main(){
  int part = int(vPart.x + .5);
  if (part == ${P.glass} && uNear > .5) discard;
  vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
  vec2 q = vW.xz - MID; float r = length(q);
  /* 0 faces the avenue. The other angle has its seam on the opposite side */
  float ang = atan(q.x, q.y), px = min(fwidth(ang), fwidth(atan(q.x, -q.y))) * r + 1e-4, py = fwidth(vW.y) + 1e-4;
  float k = ang / RIB, id = floor(k + .5), off = (k - id) * RIB * r;
  float main_ = part == ${P.shaft} && mod(id + 60., 3.) < .5 ? 1. : 0.;

  /* poured from the ground up after the plan has been drawn, like every other tower */
  float level = smoothstep(.36, .66, uBuild) * 134., drawn = smoothstep(.31, .40, uBuild) * 150.;
  if (vW.y > level) {
    float wire = part == ${P.edge} ? .55 : part == ${P.mast} ? .5 : part == ${P.shaft} ? 0. : line(fract(vW.y / 7.) * 7. - 3.5, .06, py);
    wire = max(wire, exp(-(vW.y - level) * .9) * step(.5, level));
    if (wire < .18 || vW.y > drawn) discard;
    gl_FragColor = vec4(dark(mix(VIOLET * .5, PALE * 1.4, exp(-(vW.y - level) * .5) * step(.5, level)) * wire, vW), 1.);
    return;
  }

  /* power comes and goes with the city. When the shield passes, the lights climb back up */
  Grid g = grid(MID, .3);
  float on = max(uPower * (1. - g.red), smoothstep(0., 16., uShield - 46. - vW.y * .8));

  vec3 c = VOID * (.20 + .25 * h21(vec2(floor(vW.y / 3.2), id)));
  if (part == ${P.glass}) {
    vec3 in_ = lookAt(vW - v * .4, -v, .006) * on;
    float post = max(line(fract(ang / ${f(10 * DEG)}) * ${f(10 * DEG)} * r - ${f(5 * DEG)} * r, .10, px), line(vW.y - 79.2, .07, py));
    c = mix(in_ * .8, VOID * .3, post) + skyBase(reflect(-v, n)) * .35;
  }
  if (part == ${P.shaft}) {
    /* the city's messages run up the shaft to the room */
    float up = vPart.y / 34. - uTime * .55 + h11(id + 40.) * 7.;
    float dot_ = exp(-(1. - fract(up)) * 13.) * smoothstep(0., .03, 1. - fract(up)) * step(.35, h11(floor(up) + id * 3.7 + 60.));
    float steady = line(off, .085, px);
    float high = smoothstep(16., 40., vW.y) * (uMirror < 0. ? .35 : 1.);      /* dark at the foot, where the words stand */
    c += (HOT * 1.5 + PALE * .5) * steady * main_ * on * high * (1. + 1.6 * dot_);
    c += VIOLET * exp(-abs(off) * 2.6) * main_ * on * (.16 + .5 * dot_) * high;
    c += HOT * line(off, .05, px) * dot_ * (1. - main_) * 1.3 * on * high;
  }
  if (part == ${P.head}) {
    float rim = line(vW.y - 77.4, .075, py) * step(22.9, r) + line(vW.y - 92.8, .06, py) * step(24.2, r);
    c += (HOT * 1.6 + PALE * .7) * rim * on;
    /* the glow of the windows on the balcony and under the eaves */
    float wall_ = vW.y > 85. ? r - ${f(GLASS.r1)} : r - ${f(GLASS.r0)};
    float seam = 1. - .7 * line(fract(ang / ${f(10 * DEG)}) * ${f(10 * DEG)} * r - ${f(5 * DEG)} * r, .03, px);
    c += (VIOLET * .11 + HOT * .03) * exp(-max(wall_, 0.) * 1.7) * seam * on * step(vW.y, 92.3) * step(77.95, vW.y) * uOn;
  }
  if (part == ${P.edge}) c += VIOLET * .035 * on * smoothstep(40., 76., vW.y);
  /* streets light it from below, and so does the attack */
  float under = max(-n.y, 0.) * .75 + .25;
  c += VIOLET * .045 * under * on * (exp(-vW.y * .05) + .35 * smoothstep(55., 76., vW.y));
  c += RED * g.red * exp(-vW.y * .10) * (part == ${P.edge} ? .09 : .012);

  /* the eclipse is right behind it: edges mirror the glow and burn */
  float graze = pw(1. - abs(dot(n, v)), 2.6) * min(1., 90. / distance(vW, cameraPosition));     /* far away it would only sparkle */
  vec3 back = reflect(-v, n);
  c += (skyBase(back) * 6. + PALE * .5 * pw(dot(back, SUN), 90.) * uSun) * graze * (part == ${P.glass} ? .3 : 1.);
  c += DEEP * .10 * max(dot(n, SUN), 0.) * uSun;
  c += (PALE * .35 + VIOLET * .3) * uFlash * (.08 + .5 * max(dot(n, normalize(vec3(.4, .7, .5))), 0.));
  c = dark(c, vW);
  gl_FragColor = vec4(c * (uMirror < 0. ? .62 : 1.), 1.);
}`;

function Tower({ full }: { full: boolean }) {
  const { geo, mats } = useMemo(() => {
    const make = (mirror: number) =>
      new THREE.ShaderMaterial({ vertexShader: towerVert, fragmentShader: towerFrag, uniforms: { ...U, ...S, uMirror: { value: mirror } }, side: mirror < 0 ? THREE.BackSide : THREE.FrontSide });
    return { geo: towerGeometry(full), mats: [make(1), make(-1)] };
  }, [full]);
  useEffect(
    () => () => {
      geo.dispose();
      mats.forEach((m) => m.dispose());
    },
    [geo, mats],
  );
  return (
    <>
      <mesh geometry={geo} material={mats[0]} frustumCulled={false} />
      {/* and upside down in the wet street */}
      {full && (
        <Act from={1.2} to={5.6}>
          <mesh geometry={geo} material={mats[1]} frustumCulled={false} renderOrder={-2} />
        </Act>
      )}
    </>
  );
}

/* ------------------------------------------------------------------ */
/* The beacon                                                           */
/* ------------------------------------------------------------------ */

const beaconVert = /* glsl */ `
uniform float uScale;
centroid varying vec2 vQ; centroid varying vec3 vW;
void main(){
  vQ = position.xy * 2.; vW = vec3(${f(CX)}, ${f(MAST + 0.4)}, ${f(CZ)});
  vec4 m = viewMatrix * vec4(vW, 1.);
  m.xy += position.xy * max(18., -m.z * uScale);
  gl_Position = projectionMatrix * m;
}`;
const beaconFrag = /* glsl */ `
${COMMON}
centroid varying vec2 vQ; centroid varying vec3 vW;
void main(){
  float d = length(vQ);
  /* on quickly, off slowly */
  float k = fract(uTime / 4.2), beat = smoothstep(0., .05, k) * exp(-max(k - .05, 0.) * 5.);
  Grid g = grid(vW.xz, .3);
  float on = max(uPower * (1. - g.red), smoothstep(150., 170., uShield)) * step(.655, uBuild);
  float core = exp(-d * d * 420.), halo = exp(-d * 7.) * (1. - smoothstep(.6, 1., d));
  vec3 c = PALE * core * (.8 + 5. * beat) + mix(VIOLET, HOT, .5) * halo * (.10 + 1.1 * beat);
  gl_FragColor = vec4(c * on * exp(-pw(distance(vW, cameraPosition) * uFog * .55, 1.4)), 1.);
}`;

function Beacon() {
  const { geo, mat } = useMemo(
    () => ({
      geo: new THREE.PlaneGeometry(1, 1),
      mat: new THREE.ShaderMaterial({ vertexShader: beaconVert, fragmentShader: beaconFrag, uniforms: { ...U, uScale: { value: 0.05 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    }),
    [],
  );
  useEffect(
    () => () => {
      geo.dispose();
      mat.dispose();
    },
    [geo, mat],
  );
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={2} />;
}

/* ------------------------------------------------------------------ */
/* The room                                                             */
/* ------------------------------------------------------------------ */

const K = { metal: 0, ceiling: 1, light: 2, soft: 3, seat: 4 };
/** The seat in the middle, on a low step. From the stop its head rest stands inside the ring of the plaza on the map. Nobody sits there. */
const SEAT: [number, number] = [CX, -360.1];
const STEP = { h: 0.14, r: 1.4 };
/** The other places to work, in pairs to both sides of the aisle: x, z, and how far the chair on the left and on the right has been left turned. */
const PAIRS: [number, number, number, number][] = [
  [5.5, -364.8, 34, -28],
  [3.5, -368.6, -20, 12],
  [6.4, -374, 25, -16],
  [9.3, -367.2, 8, 38],
  [12, -373.2, -30, 5],
];
type Pod = { x: number; z: number; facing: number; turned: number };
/** Phones only see the ones near the aisle. */
const pods = (full: boolean): Pod[] =>
  PAIRS.slice(0, full ? 5 : 3).flatMap(([x, z, left, right]) =>
    [-1, 1].map((side) => ({ x: x * side, z, facing: Math.atan2(-x * side * 0.8, z + 392), turned: (side < 0 ? left : right) * DEG })),
  );
/** What the small displays show, over and over, three to a desk. */
const DISPLAYS = [3, 5, 8, 2, 9, 4, 10, 8, 5];

const inBay = (deg: number) => BAYS.some(([a, b]) => deg > a + 0.01 && deg < b - 0.01);

/** Frames, posts, rails, ceiling and desks: everything in the room that stands still and does not shine by itself. */
function shellGeometry() {
  const b = builder();
  const lean = (y: number) => GLASS.r0 + ((GLASS.r1 - GLASS.r0) * (y - FLOOR)) / (TOP - FLOOR);
  for (let d = 5; d < 360; d += 10) {
    if (inBay(d)) continue;
    const edge = BAYS.some((e) => e.includes(d));
    const [thick, deep] = edge ? [0.3, 0.5] : [0.12, 0.28];
    const a = d * DEG;
    const w = thick / 2 / GLASS.r1;
    b.ring([[lean(FLOOR) - deep, FLOOR], [lean(FLOOR) + 0.05, FLOOR], [lean(TOP) + 0.05, TOP], [lean(TOP) - deep, TOP], [lean(FLOOR) - deep, FLOOR]], K.metal, { from: a - w, to: a + w, steps: 1 });
    for (const s of [-1, 1]) {
      const t = a + w * s;
      const n: V3 = [Math.cos(t) * s, 0, Math.sin(t) * s];
      b.quad([polar(t, lean(FLOOR) - deep, FLOOR), polar(t, lean(FLOOR) + 0.05, FLOOR), polar(t, lean(TOP) + 0.05, TOP), polar(t, lean(TOP) - deep, TOP)], [n, n, n, n], K.metal);
    }
  }
  // a rail along the glass, but not across the open bays
  GLAZED.forEach(([p, q]) => {
    b.arc(p * DEG, q * DEG, 20.05, 20.15, 79.08, 79.16, K.metal);
    b.arc(p * DEG, q * DEG, 20.2, 20.6, FLOOR, 78.14, K.metal);
  });
  // the railing of the balcony outside, with a gate where the camera comes in
  const [from, to] = [195 * DEG, 535 * DEG];
  b.arc(from, to, 22.62, 22.67, 79.16, 79.2, K.metal);
  b.arc(from, to, 22.63, 22.66, 78.66, 78.68, K.metal);
  for (let d = 195; d <= 535; d += 4) b.arc(d * DEG - 0.001, d * DEG + 0.001, 22.62, 22.66, 78.15, 79.17, K.metal);
  // a line of light in the floor marks each open bay
  BAYS.forEach(([p, q]) => b.arc((p + 1) * DEG, (q - 1) * DEG, 20.3, 20.36, FLOOR, FLOOR + 0.03, K.light));

  // the screens hang in thin frames, with their backs closed
  const frame = (s0: number, s1: number, y0: number, y1: number) => {
    const [a, c, e] = [s0 / WALL.r, s1 / WALL.r, 0.07];
    const [r0, r1] = [WALL.r - 0.05, WALL.r + 0.3];
    b.arc(a, c, r0, r1, y0, y0 + e, K.metal);
    b.arc(a, c, r0, r1, y1 - e, y1, K.metal);
    b.arc(a, a + e / WALL.r, r0, r1, y0 + e, y1 - e, K.metal);
    b.arc(c - e / WALL.r, c, r0, r1, y0 + e, y1 - e, K.metal);
    b.arc(a, c, r1 - 0.04, r1, y0, y1, K.metal);
  };
  paneRects().forEach((p) => frame(p.s0, p.s1, p.y0, p.y1));
  // the ceiling, and the trough of light in it
  b.ring([[RING + 0.1, TOP], [GLASS.r1 + 0.2, TOP]], K.ceiling, { steps: 90 });
  b.ring([[0.01, TOP], [RING - 0.1, TOP]], K.ceiling, { steps: 60 });
  b.ring([[RING - 0.1, TOP - 0.02], [RING + 0.1, TOP - 0.02]], K.light, { steps: 90 });
  return b.geometry();
}

/** Where every screen hangs: along the wall and up. */
function paneRects() {
  const out: { k: number; s0: number; s1: number; y0: number; y1: number }[] = [{ k: 0, s0: -WALL.half, s1: WALL.half, y0: WALL.y0, y1: WALL.y1 }];
  const row = (from: number, count: number) => {
    const y1 = WALL.y1 - from * (ROW + WALL.gap);
    return { y1, y0: y1 - count * ROW - (count - 1) * WALL.gap };
  };
  const inner = WALL.half + WALL.gap;
  const outer = inner + WALL.col + WALL.gap;
  const put = (k: number, near: number, side: number, r: { y0: number; y1: number }) => out.push({ k, s0: side > 0 ? near : -near - WALL.col, s1: side > 0 ? near + WALL.col : -near, ...r });
  put(1, inner, 1, row(0, 2));
  put(2, inner, 1, row(2, 1));
  put(6, inner, -1, row(0, 1));
  put(7, inner, -1, row(1, 2));
  for (let i = 0; i < 3; i++) {
    put(3 + i, outer, 1, row(i, 1));
    put(8 + i, outer, -1, row(i, 1));
  }
  return out;
}

/** The glowing faces: the wall, or the small displays on the desks. */
function facesGeometry(make: (put: (c: V3[], p: [number, number][], k: number) => void) => void) {
  const pos: number[] = [];
  const at: number[] = [];
  make((c, p, k) =>
    [0, 1, 2, 0, 2, 3].forEach((i) => {
      pos.push(...c[i]);
      at.push(p[i][0], p[i][1], k);
    }),
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 3));
  return g;
}

const wallGeometry = () =>
  facesGeometry((put) =>
    paneRects().forEach(({ k, s0, s1, y0, y1 }) => {
      const steps = Math.ceil((s1 - s0) / 0.8);
      const [w, h] = k === 0 ? BIG : [SMALL[0], k === 1 || k === 7 ? TALL[1] : SMALL[1]];
      for (let i = 0; i < steps; i++) {
        const [u0, u1] = [i / steps, (i + 1) / steps];
        const [a, b] = [(s0 + (s1 - s0) * u0) / WALL.r, (s0 + (s1 - s0) * u1) / WALL.r];
        put([polar(a, WALL.r, y0), polar(b, WALL.r, y0), polar(b, WALL.r, y1), polar(a, WALL.r, y1)], [[u0 * w, h], [u1 * w, h], [u1 * w, 0], [u0 * w, 0]], k);
      }
    }),
  );

const podAt = ({ x, z, facing }: Pod) => new THREE.Matrix4().makeRotationY(-facing).setPosition(x, FLOOR, z);

/** The displays, three around each chair. */
function displays(full: boolean) {
  return pods(full).flatMap((pod, i) =>
    [-42, 0, 42].map((d, j) => ({
      m: podAt(pod).multiply(new THREE.Matrix4().makeRotationY(-d * DEG).multiply(new THREE.Matrix4().makeTranslation(0, 1.2, -1.36))),
      w: 0.84,
      h: 0.5,
      k: DISPLAYS[(i * 4 + j) % DISPLAYS.length],
    })),
  );
}

const displayGeometry = (full: boolean) =>
  facesGeometry((put) =>
    displays(full).forEach(({ m, w, h, k }) => {
      const p = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => new THREE.Vector3(x, y, 0.018).applyMatrix4(m).toArray() as V3);
      const cut = (SMALL[0] * h) / w;
      put(p, [[0, cut], [SMALL[0], cut], [SMALL[0], 0], [0, 0]], k);
    }),
  );

/** A closed skin over a stack of rounded slices: height, middle, half-width, half-depth, and how far the sides bend forward. */
type Slice = [y: number, z: number, w: number, d: number, bend?: number];
function loft(rows: Slice[], seg: number, square = 2.6, x = 0) {
  const pos: number[] = [];
  const index: number[] = [];
  const soft = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 2 / square);
  rows.forEach(([y, z, w, d, bend = 0]) => {
    for (let k = 0; k < seg; k++) {
      const u = soft(Math.cos((k / seg) * TURN));
      pos.push(x + u * w, y, z + soft(Math.sin((k / seg) * TURN)) * d - bend * u * u);
    }
  });
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = 0; k < seg; k++) {
      const [a, b] = [i * seg + k, i * seg + ((k + 1) % seg)];
      index.push(a, a + seg, b, b, a + seg, b + seg);
    }
  }
  [0, rows.length - 1].forEach((i, top) => {
    const mid = pos.length / 3;
    pos.push(x, rows[i][0], rows[i][1]);
    for (let k = 0; k < seg; k++) {
      const [a, b] = [i * seg + k, i * seg + ((k + 1) % seg)];
      index.push(mid, top ? b : a, top ? a : b);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** An office chair with its back to the camera, standing on the floor at the origin. The good one has a high back and a head rest. */
function chairGeometry(good: boolean, fine: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    parts.push(flat);
  };
  const n = fine ? 28 : 12;
  const back = (rows: Slice[]) =>
    rows.filter((_, i) => fine || i % 2 === 0 || i === rows.length - 1).map(([y, ...r]): Slice => [good ? y : 0.47 + (y - 0.47) * 0.78, ...r]);
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => add(new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, z));
  // back, narrow at the waist and wide at the shoulders, and a head rest on two pins
  add(loft(back([[0.47, 0.27, 0.09, 0.02], [0.5, 0.275, 0.17, 0.042, 0.02], [0.58, 0.28, 0.202, 0.048, 0.04], [0.7, 0.285, 0.212, 0.05, 0.06], [0.84, 0.295, 0.238, 0.05, 0.075], [1, 0.318, 0.276, 0.048, 0.09], [1.14, 0.344, 0.3, 0.045, 0.095], [1.22, 0.36, 0.298, 0.043, 0.09], [1.3, 0.376, 0.255, 0.038, 0.065], [1.35, 0.387, 0.2, 0.03, 0.035], [1.37, 0.391, 0.13, 0.013, 0.01]]), n, 2.9));
  if (good) {
    add(loft(back([[0.56, 0.303, 0.12, 0.03, 0.012], [0.62, 0.308, 0.15, 0.036, 0.024], [0.8, 0.318, 0.168, 0.036, 0.034], [1, 0.342, 0.2, 0.034, 0.042], [1.14, 0.366, 0.215, 0.032, 0.044], [1.2, 0.377, 0.19, 0.026, 0.034], [1.23, 0.382, 0.12, 0.012, 0.012]]), n, 4));
    add(loft(back([[1.4, 0.386, 0.09, 0.012], [1.418, 0.389, 0.142, 0.034, 0.02], [1.47, 0.396, 0.166, 0.042, 0.03], [1.53, 0.403, 0.168, 0.04, 0.03], [1.578, 0.409, 0.148, 0.032, 0.018], [1.602, 0.412, 0.1, 0.018, 0.006], [1.608, 0.413, 0.05, 0.006]]), n));
    [-0.075, 0.075].forEach((x) => box(0.016, 0.14, 0.012, x, 1.385, 0.392, 0.1));
  }
  // the bracket behind it
  add(loft([[0.4, 0.34, 0.03, 0.02], [0.6, 0.348, 0.045, 0.02], [0.82, 0.362, 0.04, 0.018], [0.95, 0.378, 0.02, 0.008]], 8, 4));
  box(0.07, 0.03, 0.34, 0, 0.4, 0.18);
  // seat, arms
  add(loft([[0.425, -0.01, 0.2, 0.19], [0.44, -0.01, 0.265, 0.25], [0.49, -0.01, 0.285, 0.268], [0.53, -0.01, 0.28, 0.262], [0.552, -0.01, 0.245, 0.23], [0.557, -0.01, 0.15, 0.14]], n, 4));
  [-0.335, 0.335].forEach((x) => {
    add(loft([[0.685, 0.02, 0.028, 0.13], [0.696, 0.02, 0.043, 0.155], [0.716, 0.02, 0.045, 0.16], [0.728, 0.02, 0.032, 0.14]], fine ? 14 : 8, 3, x));
    box(0.026, 0.25, 0.055, x, 0.57, 0.06);
    box(0.13, 0.024, 0.055, x * 0.85, 0.452, 0.06);
  });
  // column, star and castors
  box(0.2, 0.05, 0.26, 0, 0.405, 0.02);
  add(new THREE.CylinderGeometry(0.026, 0.026, 0.2, 10).translate(0, 0.3, 0.02));
  add(new THREE.CylinderGeometry(0.04, 0.046, 0.15, 12).translate(0, 0.165, 0.02));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TURN + 0.3;
    add(loft([[0.02, 0, 0.034, 0.034], [0.18, 0, 0.026, 0.026], [0.35, 0, 0.018, 0.016]], 8, 4).rotateX(Math.PI / 2 + 0.1).rotateY(a).translate(0, 0.115, 0.02));
    add(new THREE.CylinderGeometry(0.034, 0.034, 0.05, fine ? 12 : 8).rotateZ(Math.PI / 2).translate(0, 0.034, 0.335).rotateY(a).translate(0, 0, 0.02));
  }
  return mergeGeometries(parts);
}

/** Desks, chairs and the bodies of the displays, in one mesh: it is drawn twice, the second time as its own reflection. */
function furnitureGeometry(full: boolean) {
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, m: THREE.Matrix4, kind?: number) => {
    const flat = (g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(m);
    flat.deleteAttribute('uv');
    if (kind !== undefined) {
      const n = flat.getAttribute('position').count;
      flat.setAttribute('aPart', new THREE.Float32BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? 0 : kind)), 2));
    }
    parts.push(flat);
  };
  const turn = (a: number) => new THREE.Matrix4().makeRotationY(-a);
  // a thin top bent around the chair, on slim posts
  const b = builder();
  const here: [number, number] = [0, 0];
  const wing = 74 * DEG;
  b.arc(-wing, wing, 0.98, 1.66, 0.72, 0.752, K.metal, here);
  [-66, -22, 22, 66].forEach((d) => b.arc(d * DEG - 0.013, d * DEG + 0.013, 1.5, 1.54, 0, 0.72, K.metal, here));
  [-66, 66].forEach((d) => b.arc(d * DEG - 0.017, d * DEG + 0.017, 1.06, 1.1, 0, 0.72, K.metal, here));
  const desk = b.geometry();
  const chair = chairGeometry(false, false);
  pods(full).forEach((pod) => {
    add(desk, podAt(pod));
    add(chair, podAt(pod).multiply(turn(pod.turned)), K.soft);
  });
  displays(full).forEach(({ m, w, h }) => {
    add(new THREE.BoxGeometry(w + 0.024, h + 0.024, 0.03), m, K.metal);
    add(new THREE.BoxGeometry(0.05, 0.24, 0.03).translate(0, -0.33, -0.04), m, K.metal);
  });
  // the middle seat, on a step that floats on a line of light
  const s = builder();
  const steps = full ? 64 : 40;
  s.ring([[STEP.r - 0.08, 0], [STEP.r - 0.08, 0.018]], K.metal, { steps, at: here });
  s.ring([[STEP.r - 0.08, 0.018], [STEP.r - 0.08, 0.04]], K.light, { steps, at: here });
  s.ring([[STEP.r - 0.08, 0.04], [STEP.r - 0.01, 0.05], [STEP.r, STEP.h - 0.015], [STEP.r - 0.02, STEP.h]], K.metal, { steps, at: here });
  const at = new THREE.Matrix4().makeTranslation(SEAT[0], FLOOR, SEAT[1]);
  add(s.geometry(), at);
  add(chairGeometry(true, full), at.clone().multiply(new THREE.Matrix4().makeTranslation(0, STEP.h, 0)).multiply(turn(0.1)), K.seat);
  return mergeGeometries(parts);
}

/** A point of the room, or its reflection in the floor. For the reflection the eye is the one under the floor. */
const roomVert = /* glsl */ `
attribute vec2 aPart; attribute vec3 aAt;
uniform float uMirror, uTime;
centroid varying vec3 vN, vW, vEye, vAt; centroid varying float vPart;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.);
  vN = normal; vPart = aPart.x; vAt = aAt;
  /* the seat in the middle swings a little, as if somebody had just got up */
  if (aPart.x > ${f(K.seat - 0.5)} && w.y > ${f(FLOOR + STEP.h + 0.25)}) {
    float a = .08 * sin(uTime * .5); mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
    w.xz = m * (w.xz - ${v2(SEAT)}) + ${v2(SEAT)}; vN.xz = m * vN.xz;
  }
  vW = w.xyz;
  vEye = cameraPosition;
  if (uMirror < 0.) { w.y = ${f(FLOOR * 2)} - w.y; vEye.y = ${f(FLOOR * 2)} - vEye.y; }
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** How much the polished floor gives back, by the angle of view. */
const POLISH = /* glsl */ `
float polish(vec3 v){ return .06 + .92 * pw(1. - abs(v.y), 3.); }
`;

const shellFrag = /* glsl */ `
${ROOM}
${TRACE('wallGlow(s, p.y, b)')}
${POLISH}
${AIR}
uniform float uMirror;
centroid varying vec3 vN, vW, vEye, vAt; centroid varying float vPart;
void main(){
  int kind = int(vPart + .5);
  vec3 n = normalize(vN), v = normalize(vEye - vW);
  vec3 c = VOID * .35;
  vec2 q = vW.xz - MID; float r = length(q);
  if (kind == ${K.light}) c = (HOT * 1.1 + PALE * 1.1) * uOn;
  else if (kind == ${K.ceiling}) {
    /* dark panels in rings, lit by the trough and by the top of the wall */
    float a = atan(q.x, -q.y), px = fwidth(r) + .002;
    float seam = smoothstep(.03 + px, .03, abs(fract(r / 2.35) - .5) * 2.35) * .6 + smoothstep(.02 + px, .02, abs(fract(a / ${f(TURN / 24)}) - .5) * ${f(TURN / 24)} * r) * .6;
    float d = abs(r - ${f(RING)});
    c = VOID * .35 + VIOLET * (.11 * exp(-d * 2.2) + .012 * exp(-d * .5)) * uOn;
    float s = abs(atan(q.x, -q.y)) * r;
    c += VIOLET * .07 * exp(-abs(R - r) * .8) * smoothstep(REACH + 3., REACH - 3., s) * uOn;
    c *= 1. - .6 * min(seam, 1.);
    c += lookAt(vW - vec3(0., .02, 0.), reflect(-v, n), .06) * .16 * pw(1. - abs(dot(n, v)), 3.);
  } else {
    /* the wall is the only lamp that matters, and it stands behind everything: black shapes with burning edges */
    vec3 to = vec3(MID.x, 85., MID.y - R) - vW;
    float near = length(to); to /= near;
    float graze = 1. - abs(dot(n, v)), gloss = kind >= ${K.soft} ? .30 : .08;
    c += lookAt(vW + n * .02, reflect(-v, n), gloss) * (.05 + .9 * pw(graze, 4.));
    float edge = pw(graze, 2.4) * smoothstep(.1, .9, dot(-v, to)) * smoothstep(-.5, .3, dot(n, to));
    if (kind >= ${K.soft}) c += (VIOLET * .8 + HOT * .9) * edge * uOn;
    c += VIOLET * max(dot(n, to), 0.) * .22 * uOn / (1. + near * .10);
    /* a little of the night comes in through the open front */
    c += (VIOLET * .010 + DEEP * .008) * sq(max(dot(n, vec3(-.38, .42, .82)), 0.));
    c += VIOLET * max(n.y, 0.) * .02 * uOn;
  }
  c = air(c, vW, vEye);
  if (uMirror < 0.) c *= polish(v) * .9;
  gl_FragColor = vec4(c, 1.);
}`;

const facesFrag = /* glsl */ `
${ROOM}
${SCREENS}
${POLISH}
uniform float uMirror;
centroid varying vec3 vN, vW, vEye, vAt; centroid varying float vPart;
void main(){
  vec3 v = normalize(vEye - vW);
  vec3 c = pane(int(vAt.z + .5), vAt.xy, dFdx(vAt.xy), dFdy(vAt.xy));
  vec2 q = vW.xz - MID;
  c *= length(q) > R - .3 ? calm(atan(q.x, -q.y) * R) : 1. - uCalm * .6 * smoothstep(-1., -3., q.x);
  if (uMirror < 0.) c *= polish(v);
  gl_FragColor = vec4(haze(c, vW), 1.);
}`;

/** Black stone, polished: it mirrors the wall, the ring and the windows by following the line of sight on. */
const floorFrag = /* glsl */ `
${ROOM}
${SCREENS}
${TRACE('wallPane(s, p.y, b)')}
${POLISH}
${AIR}
centroid varying vec3 vN, vW, vEye, vAt; centroid varying float vPart;
void main(){
  vec3 v = normalize(vW - cameraPosition);
  vec2 q = vW.xz - MID; float r = length(q), a = atan(q.x, -q.y), px = fwidth(r) + .001;
  /* slabs in rings around the middle, each a hair out of level */
  const float W = 2.35;
  float ring = floor(r / W), n = max(6., floor((ring + .5) * W * 6.2832 / 2.7)), k = a / 6.28318 * n + ring * .5;
  vec2 id = vec2(floor(k), ring);
  float joint = min(min(fract(r / W), 1. - fract(r / W)) * W, min(fract(k), 1. - fract(k)) * 6.2832 / n * r);
  float seam = smoothstep(.012 + px, .012, joint) * min(1., .04 / px);
  vec2 tilt = (h22(id + 7.) - .5) * .010 + (vec2(vnoise(vW.xz * 1.3), vnoise(vW.xz * 1.3 + 40.)) - .5) * .004;
  /* the top of the step is the same stone, in one piece, with a groove around the edge */
  vec2 at = vW.xz - ${v2(SEAT)}; float seat = length(at);
  bool raised = vW.y > FLOOR + .05;
  if (raised) { id = vec2(3.); tilt *= .3; seam = smoothstep(.008 + px, .008, abs(seat - ${f(STEP.r - 0.17)})) * min(1., .02 / px); }
  vec3 d = reflect(v, normalize(vec3(tilt.x, 1., tilt.y)));
  float soft = .006 + .012 * vnoise(vW.xz * .7) + .004 * h21(id);
  vec3 c = VOID * (.30 + .25 * h21(id));
  c += lookAt(vW, d, soft) * polish(v) * (1. - .75 * seam) * (.82 + .30 * h21(id + 3.));
  /* light that falls on it directly */
  float s = abs(a) * r;
  c += VIOLET * .055 * exp(-abs(R - r) * .42) * smoothstep(REACH + 2., REACH - 4., s) * uOn;
  if (raised) {
    /* the chair stands in its own shadow, and its column shows in the stone */
    float t = -at.y / min(d.z, -1e-3);
    c *= (1. - .8 * exp(-seat * seat * 8.)) * (1. - .75 * smoothstep(.07, .035, abs(at.x + d.x * t)) * step(0., t) * smoothstep(.55, .4, d.y * t));
  } else {
    /* the lines of light around the step and across the open bays */
    float bay = ${BAYS.map(([p, q]) => `step(${f(Math.cos(((q - p) / 2) * DEG))}, cos(a - ${f(((p + q) / 2) * DEG)}))`).join(' + ')};
    c += (VIOLET * .22 + HOT * .06) * (exp(-max(seat - ${f(STEP.r)}, 0.) * 3.2) + bay * .6 * exp(-abs(r - 20.33) * 2.6)) * uOn;
  }
  gl_FragColor = vec4(air(c, vW, cameraPosition), 1.);
}`;

/** Dark glass: a tint over the city, with the room mirrored in it. */
const glassFrag = /* glsl */ `
${ROOM}
${TRACE('wallGlow(s, p.y, b)')}
centroid varying vec3 vN, vW, vEye, vAt; centroid varying float vPart;
void main(){
  vec3 v = normalize(cameraPosition - vW), n = normalize(vN);
  bool inside = distance(cameraPosition.xz, MID) < ${f(GLASS.r0)} && cameraPosition.y < TOP;
  if (dot(n, v) < 0.) n = -n;
  float fr = .05 + .95 * pw(1. - max(dot(n, v), 0.), 5.);
  vec3 d = reflect(-v, n);
  vec3 c = (inside ? lookAt(vW + n * .05, d, .02) : skyBase(d) * 1.4) * fr;
  gl_FragColor = vec4(c, mix(.42, .85, fr));
}`;

function glassGeometry() {
  const b = builder();
  GLAZED.forEach(([p, q]) => b.ring([[GLASS.r0, FLOOR], [GLASS.r1, TOP]], 0, { from: p * DEG, to: q * DEG, steps: Math.round((q - p) / 5) }));
  return b.geometry();
}

function Room({ full }: { full: boolean }) {
  const sheet = useSheet(full);
  const plan = usePlan();
  const made = useMemo(() => {
    const look = { ...U, ...S, uSheet: { value: sheet }, uPlan: { value: plan } };
    const mat = (fragmentShader: string, mirror: number, o: THREE.ShaderMaterialParameters = {}) =>
      new THREE.ShaderMaterial({ vertexShader: roomVert, fragmentShader, uniforms: { ...look, uMirror: { value: mirror } }, ...o });
    const under = { side: THREE.BackSide, transparent: true };
    const [shell, faces, small, desks] = [shellGeometry(), wallGeometry(), displayGeometry(full), furnitureGeometry(full)];
    const mesh = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial, order = 0) => {
      const out = new THREE.Mesh(g, m);
      out.renderOrder = order;
      out.frustumCulled = false;
      return out;
    };
    const solid = mat(shellFrag, 1);
    const lit = mat(facesFrag, 1);
    return [
      mesh(shell, solid),
      mesh(desks, solid),
      mesh(faces, lit),
      mesh(small, lit),
      // the floor covers the city below it but leaves no depth, so the reflections can be drawn on top
      mesh(new THREE.CircleGeometry(20.6, full ? 72 : 48).rotateX(-Math.PI / 2).translate(CX, FLOOR, CZ), mat(floorFrag, 1, { transparent: true, depthWrite: false }), 5),
      mesh(new THREE.CircleGeometry(STEP.r - 0.02, full ? 64 : 40).rotateX(-Math.PI / 2).translate(SEAT[0], FLOOR + STEP.h, SEAT[1]), mat(floorFrag, 1)),
      mesh(desks, mat(shellFrag, -1, under), 6),
      mesh(small, mat(facesFrag, -1, under), 6),
      mesh(glassGeometry(), mat(glassFrag, 1, { transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide }), 8),
    ];
  }, [full, sheet, plan]);
  useEffect(
    () => () =>
      made.forEach((m) => {
        m.geometry.dispose();
        m.material.dispose();
      }),
    [made],
  );
  return (
    <>
      {made.map((m, i) => (
        <primitive key={i} object={m} />
      ))}
    </>
  );
}

/* ------------------------------------------------------------------ */

/** The camera is above the plaza or inside the room between these. */
const NEAR = [STOP.shield + 0.3, STOP.soc + 0.95];

/** Scene 7: the control tower, seen from everywhere, and the room at the top of it. */
export function Control({ full }: { full: boolean }) {
  const tower = useRef<THREE.Group>(null);
  useAct(-1, STOP_COUNT, () => {
    const near = env.t > NEAR[0] && env.t < NEAR[1];
    S.uNear.value = near ? 1 : 0;
    S.uOn.value = near ? smooth(150, 260, env.shield) : 1;
    S.uCalm.value = around(STOP.soc, 0.45);
    // in sight as long as the film is in the city, and again when it looks back from the end
    if (tower.current) tower.current.visible = env.warm || (env.t > 1.05 && env.t < STOP.vapt + 0.1) || env.t > STOP.proof + 0.1;
  });
  return (
    <>
      <group ref={tower}>
        <Tower full={full} />
        <Beacon />
      </group>
      <Act from={NEAR[0]} to={NEAR[1]}>
        <Room full={full} />
      </Act>
    </>
  );
}
