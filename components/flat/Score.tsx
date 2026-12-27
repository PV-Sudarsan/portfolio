import { outline } from '@/lib/outline';

/** The score as a block of solid numerals. */
const word = outline('1000', 'mid', 0.03);
const DEPTH = 16;

export function Score() {
  return (
    <div className="score" aria-hidden="true">
      <svg viewBox={`0.03 -0.02 ${(word.width + 0.21).toFixed(3)} 1.24`} focusable="false">
        {Array.from({ length: DEPTH }, (_, k) => (
          <g key={k} className="score-side" transform={`translate(${((DEPTH - k) * 0.0125).toFixed(4)} ${((DEPTH - k) * 0.0118).toFixed(4)})`}>
            {word.letters.map((l) => (
              <path key={l.x} d={l.d} transform={`translate(${l.x.toFixed(3)} 1) scale(1 -1)`} />
            ))}
          </g>
        ))}
        <g className="score-face">
          {word.letters.map((l) => (
            <path key={l.x} d={l.d} transform={`translate(${l.x.toFixed(3)} 1) scale(1 -1)`} />
          ))}
        </g>
      </svg>
    </div>
  );
}
