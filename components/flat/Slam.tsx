import type { CSSProperties } from 'react';
import { outline } from '@/lib/outline';

/** DEVOPS, until SEC comes down in the middle. */
const word = outline('DevSecOps', 'tower', 0.015);
const part = (from: number, to: number) => word.letters.slice(from, to);
const gap = word.letters[6].x - word.letters[3].x; // the room SEC needs

export function Slam() {
  const draw = (ls: typeof word.letters) => ls.map((l) => <path key={l.x} d={l.d} transform={`translate(${l.x.toFixed(3)} 1) scale(1 -1)`} />);
  return (
    <div className="slam" aria-hidden="true">
      <div className="flood" />
      <svg viewBox={`0.005 -0.06 ${(word.width - 0.01).toFixed(3)} 1.12`} style={{ '--gap': `${(gap / 2).toFixed(3)}px` } as CSSProperties} focusable="false">
        <g className="slam-dev">{draw(part(0, 3))}</g>
        <g className="slam-ops">{draw(part(6, 9))}</g>
        <g className="slam-sec">{draw(part(3, 6))}</g>
      </svg>
    </div>
  );
}
