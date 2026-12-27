import { outline, type Width } from '@/lib/outline';

/** A word in the title face as a picture that scales with its box. Decorative: always pair it with real text. */
export function Word({ text, width = 'mid', tracking = 0.03, className, start }: { text: string; width?: Width; tracking?: number; className?: string; /** Sit at the left of the box instead of its middle. */ start?: boolean }) {
  const o = outline(text, width, tracking);
  return (
    <svg className={className} viewBox={`0 0 ${o.width.toFixed(3)} 1.02`} preserveAspectRatio={start ? 'xMinYMid meet' : undefined} aria-hidden="true" focusable="false">
      {o.letters.map((l, i) => (
        <path key={i} d={l.d} transform={`translate(${l.x.toFixed(3)} 1.01) scale(1 -1)`} />
      ))}
    </svg>
  );
}
