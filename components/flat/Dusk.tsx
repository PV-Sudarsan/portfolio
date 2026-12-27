import { seeded } from '@/lib/random';

/** The city at the foot of the page, with the eclipse coming up behind it as you reach the end. */
const W = 1600;
const H = 640;
const rnd = seeded(77);

function skyline(low: number, high: number, narrow: number) {
  let x = -10;
  // it closes below the edge, so its outline never shows as a line at the foot of the page
  let d = `M-10 ${H + 10}`;
  const lights: string[] = [];
  while (x < W + 10) {
    const w = narrow + rnd() * narrow * 1.5;
    // lower in the middle, so the sun has somewhere to rise
    const dip = Math.exp(-(((x + w / 2 - W / 2) / 260) ** 2));
    const h = (low + rnd() * (high - low)) * (1 - dip * 0.66);
    const y = Math.round(H - h);
    d += `V${y}`;
    if (rnd() < 0.22) d += `h${Math.round(w / 2 - 2)}v-${Math.round(16 + rnd() * 34)}h4V${y}H${Math.round(x + w)}`;
    else d += `H${Math.round(x + w)}`;
    for (let r = y + 16; r < H - 60; r += 16) for (let c = x + 9; c < x + w - 12; c += 13) if (rnd() < 0.2) lights.push(`M${Math.round(c)} ${r}h6v4h-6z`);
    x += w;
  }
  return { d: `${d}V${H + 10}z`, lights: lights.join('') };
}
const far = skyline(210, 430, 46);
const near = skyline(70, 270, 74);

export function Dusk() {
  return (
    <div className="dusk" data-track aria-hidden="true">
      <svg viewBox={`0 0 ${W} ${H}`} focusable="false">
        <defs>
          <radialGradient id="dusk-sun">
            <stop offset=".6" stopColor="#8f1fff" stopOpacity="0" />
            <stop offset=".66" stopColor="#b45cff" />
            <stop offset=".69" stopColor="#fff" />
            <stop offset=".72" stopColor="#a63dff" />
            <stop offset=".8" stopColor="#8f1fff" stopOpacity=".42" />
            <stop offset="1" stopColor="#8f1fff" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="dusk-far" x1="0" y1="0" x2="0" y2="1">
            <stop offset=".3" stopColor="#24104f" />
            <stop offset="1" stopColor="#0d0620" />
          </linearGradient>
        </defs>
        <circle className="dusk-sun" cx={W / 2} cy={330} r={410} fill="url(#dusk-sun)" />
        <path d={far.d} fill="url(#dusk-far)" />
        <path d={far.lights} fill="#6a35d0" />
        <path d={near.d} fill="#05020c" stroke="#3b1f7d" strokeWidth={2} />
        <path d={near.lights} fill="#b45cff" opacity={0.85} />
      </svg>
    </div>
  );
}
