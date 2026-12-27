import type { CSSProperties } from 'react';
import { site } from '@/content/site';
import { outline, type Width } from '@/lib/outline';

/**
 * The flat page's title: the name as a row of server towers, one letter on
 * top of each, with the portrait standing in front. Phones get the name
 * stacked in three rows instead.
 */
const word = outline(site.first, 'tower', 0);
/** How far each tower stands below the tallest one, in hundredths of the page width. */
const DROP = [6.6, 2.7, 4.6, 0.9, 0, 3.4, 1.9, 5.4];
const DEPTH = 9;

const ROWS: { text: string; width: Width }[] = [
  { text: site.first.slice(0, 2), width: 'wide' },
  { text: site.first.slice(2, 5), width: 'mid' },
  { text: site.first.slice(5), width: 'mid' },
];

export function Skyline() {
  const mid = (word.letters.length - 1) / 2;
  let y = 0;
  const rows = ROWS.map((r) => {
    const o = outline(r.text, r.width, 0.03);
    const size = 100 / o.width;
    y += size;
    const row = { ...o, size, y };
    y += 2.4;
    return row;
  });
  return (
    <div className="sky" aria-hidden="true">
      <div className="sun" />
      <div className="towers" style={{ gridTemplateColumns: word.letters.map((l) => `${l.w}fr`).join(' ') }}>
        {word.letters.map((l, i) => {
          const off = (i - mid) / mid; // -1 at the left edge, 1 at the right
          return (
            <div key={i} className="tower" style={{ '--i': Math.abs(i - mid), '--n': i, '--drop': DROP[i % DROP.length], '--lit': 1 - Math.abs(off) } as CSSProperties}>
              <svg className="tower-letter" viewBox={`0 0 ${l.w} 1.01`}>
                {/* the sides of the letter, seen from the middle of the street */}
                {Array.from({ length: DEPTH }, (_, k) => (
                  <path key={k} className="side" d={l.d} transform={`translate(${(-off * 0.011 * (DEPTH - k)).toFixed(4)} ${(1.005 + 0.0045 * (DEPTH - k)).toFixed(4)}) scale(1 -1)`} />
                ))}
                <path className="face" d={l.d} transform="translate(0 1.005) scale(1 -1)" />
              </svg>
              <div className="tower-body" />
            </div>
          );
        })}
      </div>
      <svg className="stack" viewBox={`0 -1 100 ${(y - 1.4).toFixed(2)}`}>
        {rows.map((r, i) => (
          <g key={i} style={{ '--n': i } as CSSProperties}>
            {r.letters.map((l, j) => (
              <path key={j} className="face" d={l.d} transform={`translate(${(l.x * r.size).toFixed(2)} ${r.y.toFixed(2)}) scale(${r.size.toFixed(3)} ${(-r.size).toFixed(3)})`} />
            ))}
          </g>
        ))}
      </svg>
      <div className="hero-glow" />
      <div className="hero-photo">
        <img src={site.portrait.src} alt="" width={site.portrait.w} height={site.portrait.h} fetchPriority="high" />
      </div>
      <div className="hero-foot" />
    </div>
  );
}
