import type { CSSProperties } from 'react';
import { seeded } from '@/lib/random';

/**
 * The attack, seen from above: red running through the streets from one way
 * in. The scroll draws it. Red appears here and nowhere else on the page.
 */
const COLS = 24;
const ROWS = 14;
const CELL = 60;

function veins() {
  const rnd = seeded(41);
  const seen = new Set(['23,6']);
  const heads: { x: number; y: number; at: number }[] = [{ x: 23, y: 6, at: 0 }];
  const out: { d: string; at: number; len: number; w: number }[] = [];
  const free = (x: number, y: number) => x >= 0 && x <= COLS && y >= 0 && y <= ROWS && !seen.has(`${x},${y}`);
  while (heads.length && out.length < 96) {
    // the oldest head moves first, so it spreads evenly
    heads.sort((a, b) => a.at - b.at);
    const h = heads.shift()!;
    let { x, y } = h;
    const steps = 2 + Math.floor(rnd() * 5);
    const turn: [number, number] = rnd() < 0.62 ? [-1, 0] : rnd() < 0.5 ? [0, 1] : [0, -1];
    const pts = [[x, y]];
    let [dx, dy] = turn;
    for (let i = 0; i < steps; i++) {
      if (!free(x + dx, y + dy) || rnd() < 0.24) [dx, dy] = rnd() < 0.5 ? [dy, dx] : [-dy, -dx];
      if (!free(x + dx, y + dy)) break;
      x += dx;
      y += dy;
      seen.add(`${x},${y}`);
      pts.push([x, y]);
    }
    if (pts.length < 2) continue;
    const len = pts.length - 1;
    out.push({ d: 'M' + pts.map(([a, b]) => `${a * CELL} ${b * CELL}`).join('L'), at: h.at, len, w: Math.max(2.4, 11 - h.at * 0.3) });
    heads.push({ x, y, at: h.at + len });
    // a branch starts when the red gets there, never before
    const m = 1 + Math.floor(rnd() * (pts.length - 1));
    heads.push({ x: pts[m][0], y: pts[m][1], at: h.at + m });
    if (rnd() < 0.45) heads.push({ x: pts[1][0], y: pts[1][1], at: h.at + 1 });
  }
  const end = Math.max(...out.map((v) => v.at + v.len));
  return out.map((v) => ({ ...v, a: v.at / end, l: v.len / end }));
}

const lines = veins();

const rnd = seeded(8);
/** A few windows still lit on the roofs. */
const windows = Array.from({ length: COLS * ROWS }, (_, i) => {
  const x = (i % COLS) * CELL + 9;
  const y = Math.floor(i / COLS) * CELL + 9;
  return Array.from({ length: 1 + Math.floor(rnd() * 3) }, () => `M${x + 5 + Math.floor(rnd() * 5) * 7} ${y + 5 + Math.floor(rnd() * 5) * 7}h4v4h-4z`).join('');
}).join('');

export function Breach() {
  return (
    <div className="breach" aria-hidden="true">
      <svg viewBox={`0 0 ${COLS * CELL} ${ROWS * CELL}`} preserveAspectRatio="xMaxYMid slice" focusable="false">
        <g className="blocks">
          {Array.from({ length: COLS * ROWS }, (_, i) => (
            <rect key={i} x={(i % COLS) * CELL + 9} y={Math.floor(i / COLS) * CELL + 9} width={CELL - 18} height={CELL - 18} />
          ))}
          <path d={windows} />
        </g>
        {['haze', 'glow', 'edge', '', 'heat'].map((layer) => (
          <g key={layer} className="vein">
            {lines.map((v, i) => (
              <path key={i} className={layer || undefined} d={v.d} pathLength={1} style={{ '--a': v.a.toFixed(3), '--l': v.l.toFixed(3), '--w': v.w.toFixed(1) } as CSSProperties} />
            ))}
          </g>
        ))}
      </svg>
    </div>
  );
}
