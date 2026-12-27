import type { CSSProperties } from 'react';
import { seeded } from '@/lib/random';

const vars = (v: Record<string, string | number>) => v as CSSProperties;

/* ---------- SOC: a wall of screens, and one alert that matters ---------- */

const rndLog = seeded(7);
const LOG = Array.from({ length: 15 }, () => {
  const a = 26 + rndLog() * 40;
  return { a, b: 20 + rndLog() * (96 - a), hot: rndLog() > 0.86 };
});
const rndBar = seeded(19);
const BARS = Array.from({ length: 13 }, (_, i) => (i === 9 ? 168 : 34 + rndBar() * 74));
const rndMap = seeded(3);
const BLOCKS = Array.from({ length: 13 * 8 }, (_, i) => ({ x: (i % 13) * 25 + 8, y: Math.floor(i / 13) * 26 + 8, k: rndMap() })).filter((b) => b.k > 0.12);

export function ScreenWall() {
  const log = (dy: number) =>
    LOG.map((l, i) => (
      <g key={`${dy}-${i}`} transform={`translate(12 ${dy + i * 18})`} className={l.hot ? 'log-hot' : undefined}>
        <rect width={18} height={6} />
        <rect x={26} width={l.a} height={6} />
        <rect x={32 + l.a} width={l.b} height={6} />
      </g>
    ));
  return (
    <svg className="draw draw-soc" viewBox="0 0 800 480" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="soc-l">
          <path d="M34 44 212 82v212L34 344z" />
        </clipPath>
        <clipPath id="soc-r">
          <path d="M766 44 588 82v212l178 50z" />
        </clipPath>
        <clipPath id="soc-c">
          <path d="M230 78h340v220H230z" />
        </clipPath>
        <linearGradient id="soc-glass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c0d3c" />
          <stop offset="1" stopColor="#0c0520" />
        </linearGradient>
        <radialGradient id="soc-room" cx=".5" cy=".38" r=".7">
          <stop offset="0" stopColor="#2b1160" />
          <stop offset=".6" stopColor="#0d0520" />
          <stop offset="1" stopColor="#05030b" />
        </radialGradient>
        <linearGradient id="soc-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8f1fff" stopOpacity=".34" />
          <stop offset="1" stopColor="#8f1fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width={800} height={480} fill="url(#soc-room)" />
      <path d="M0 372h800v108H0z" fill="#07030f" />
      <path d="M34 372h732l34 108H0z" fill="url(#soc-floor)" />

      <path className="screen" d="M26 34 218 76v224L26 354z" />
      <path className="screen" d="M774 34 582 76v224l192 54z" />
      <path className="screen" d="M222 70h356v236H222z" />

      <g clipPath="url(#soc-l)">
        <path d="M34 44 212 82v212L34 344z" fill="url(#soc-glass)" />
        <g transform="translate(34 52) skewY(12)">
          <g className="log">
            {log(0)}
            {log(270)}
          </g>
        </g>
      </g>

      <g clipPath="url(#soc-c)">
        <path d="M230 78h340v220H230z" fill="url(#soc-glass)" />
        <g transform="translate(230 78)">
          {BLOCKS.map((b, i) => (
            <rect key={i} className="block" x={b.x} y={b.y} width={18} height={19} opacity={0.28 + b.k * 0.5} />
          ))}
          <circle className="pulse" cx={67} cy={147} r={12} style={vars({ '--d': '0s' })} />
          <circle className="pulse" cx={292} cy={44} r={18} style={vars({ '--d': '.5s' })} />
          <circle className="pulse pulse-big" cx={192} cy={121} r={34} style={vars({ '--d': '1s' })} />
          <rect className="found" x={183} y={112} width={18} height={19} />
          <path className="lock" d="M152 98V81h17M215 81h17v17M232 144v17h-17M169 161h-17v-17" />
        </g>
      </g>

      <g clipPath="url(#soc-r)">
        <path d="M766 44 588 82v212l178 50z" fill="url(#soc-glass)" />
        <g transform="translate(588 90) skewY(-12)">
          {BARS.map((h, i) => (
            <rect key={i} className={`bar-h${i === 9 ? ' bar-hot' : ''}`} x={12 + i * 12.6} y={232 - h} width={8} height={h} style={vars({ '--d': `${(i * 0.37) % 2.2}s` })} />
          ))}
        </g>
      </g>

      {/* the desk, its two monitors and the two people on shift, dark against the wall */}
      <path fill="#0a0518" d="M96 424c190-46 418-46 608 0v56H96z" />
      <path fill="none" stroke="#7c3bdc" strokeWidth={2} d="M96 424c190-46 418-46 608 0" />
      <path fill="url(#soc-glass)" stroke="#6a35d0" strokeWidth={2} d="M286 338h108v62H286zM410 338h108v62H410z" />
      <path fill="#8f5fe0" d="M296 348h14v4h-14zM316 348h46v4h-46zM296 358h14v4h-14zM316 358h28v4h-28zM296 368h14v4h-14zM316 368h58v4h-58zM420 348h14v4h-14zM440 348h30v4h-30zM420 358h14v4h-14zM440 358h62v4h-62zM420 378h14v4h-14zM440 378h38v4h-38z" />
      <path fill="#e7d6ff" d="M296 378h14v4h-14zM316 378h40v4h-40zM420 368h14v4h-14zM440 368h48v4h-48z" />
      <path fill="#05030b" stroke="#6a35d0" strokeWidth={2} d="M236 352a18 20 0 0 1 36 0v24h-36zM532 352a18 20 0 0 1 36 0v24h-36z" />
      <path fill="#05030b" d="M216 410c0-26 14-38 38-38s38 12 38 38v70h-76zM512 410c0-26 14-38 38-38s38 12 38 38v70h-76z" />
      <path fill="none" stroke="#6a35d0" strokeWidth={2} d="M216 412c0-28 14-40 38-40s38 12 38 40M512 412c0-28 14-40 38-40s38 12 38 40" />
    </svg>
  );
}

/* ---------- VAPT: a house with its front wall taken off ---------- */

const NODES = [
  { x: 176, y: 470 },
  { x: 330, y: 378 },
  { x: 478, y: 286 },
  { x: 176, y: 194 },
  { x: 478, y: 102 },
];
const ROUTE = 'M-20 498H106q14 0 14-14t14-14H302q28 0 28-28V406q0-28 28-28H450q28 0 28-28V314q0-28-28-28H204q-28 0-28-28V222q0-28 28-28H450q28 0 28-28V102';

/** Close to the width of a tool's name in the page font at the size used here. */
const nameWidth = (s: string) => [...s].reduce((w, c) => w + (/[mwMW]/.test(c) ? 19 : /[ fijlrtI]/.test(c) ? 7 : 14), 0);

export function HouseTour({ tools }: { tools: string[] }) {
  const rnd = seeded(23);
  return (
    <svg className="draw draw-vapt" viewBox="14 0 712 560" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="vapt-sky" cx=".78" cy=".2" r=".9">
          <stop offset="0" stopColor="#35137a" />
          <stop offset=".55" stopColor="#0f0626" />
          <stop offset="1" stopColor="#05030b" />
        </radialGradient>
        <linearGradient id="vapt-room" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1d1040" />
          <stop offset="1" stopColor="#120928" />
        </linearGradient>
      </defs>
      <rect width={740} height={560} fill="url(#vapt-sky)" />
      <path fill="#0a0519" d="M0 300h54v-60h40v320H0zM610 210h70v90h60v260H610z" />
      {/* the shell */}
      <path fill="#2b1a55" d="M92 22h470v502H92z" />
      <path fill="#4a2a92" d="M92 22h470v5H92z" />
      {[0, 1, 2, 3, 4].map((f) =>
        [0, 1, 2].map((r) => {
          const x = [104, 256, 404][r];
          const w = [140, 136, 146][r];
          const y = 34 + f * 92;
          const kind = Math.floor(rnd() * 3);
          return (
            <g key={`${f}${r}`} transform={`translate(${x} ${y})`}>
              <rect width={w} height={80} fill="url(#vapt-room)" />
              {kind === 0 &&
                [0, 1, 2].map((i) => (
                  <g key={i} transform={`translate(${w - 78 + i * 24} 22)`}>
                    <path fill="#0a0518" d="M0 0h20v58H0z" />
                    <path className="led" fill="#8f1fff" d="M4 7h7v3H4zM4 15h7v3H4zM4 31h7v3H4zM4 39h7v3H4z" />
                  </g>
                ))}
              {kind === 1 && <path fill="#0a0518" d="M14 52h62v5H14zM18 57h5v23h-5zM68 57h5v23h-5zM30 30h32v20H30z" />}
              {kind === 2 && <path fill="#0a0518" d={`M${w - 44} 18h30v62h-30z`} />}
            </g>
          );
        }),
      )}
      <path fill="#0a0519" d="M0 524h740v36H0z" />
      <path fill="#05030b" d="M92 446h12v78H92z" />

      <path className="probe-glow" d={ROUTE} pathLength={1} />
      <path className="probe" d={ROUTE} pathLength={1} />
      {NODES.map((n, i) => (
        <g key={i} transform={`translate(${n.x} ${n.y})`} style={vars({ '--n': i })}>
          <circle className="node" r={15} />
          <g className="node-lock">
            <circle r={19} />
            <path d="M-7-2h14v10H-7zM-4.500-2v-4a4.500 4.500 0 0 1 9 0v4" />
          </g>
          {tools[i] && (
            <g className="node-name">
              <path d={`M24-17h${nameWidth(tools[i]) + 26}v34H24z`} />
              <text x={37} y={8}>
                {tools[i]}
              </text>
            </g>
          )}
        </g>
      ))}
    </svg>
  );
}

/* ---------- Microsoft 365: badges through a gate ---------- */

const CROWD = 5;
const REFUSED = 2;

const Badge = ({ lit }: { lit: boolean }) => (
  <g className={lit ? 'badge badge-lit' : 'badge'}>
    <path className="card" d="M-48-58q0-10 10-10h76q10 0 10 10V58q0 10-10 10h-76q-10 0-10-10z" />
    <path className="slot" d="M-14-58h28v7h-28z" />
    <circle className="who" cy={-20} r={15} />
    <path className="who" d="M-26 20c0-18 10-26 26-26s26 8 26 26z" />
    <path className="line-a" d="M-30 34h38v7h-38zM-30 47h26v7h-26z" />
    <path className="box" d="M16 34h20v20H16z" />
    {lit && <path className="ok" d="M20 44l5 5 8-10" />}
  </g>
);

export function BadgeGate() {
  const crowd = Array.from({ length: CROWD }, (_, i) => i);
  return (
    <svg className="draw draw-gate" viewBox="0 0 660 440" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id="gate-before">
          <path d="M-200-100h530v700h-530z" />
        </clipPath>
        <clipPath id="gate-after">
          <path d="M330-100h530v700H330z" />
        </clipPath>
        <linearGradient id="gate-steel" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#6b48b8" />
          <stop offset=".3" stopColor="#2a1a50" />
          <stop offset="1" stopColor="#0d0719" />
        </linearGradient>
        <radialGradient id="gate-air" cx=".5" cy=".5" r=".6">
          <stop offset="0" stopColor="#3a1583" />
          <stop offset=".7" stopColor="#0d0520" />
          <stop offset="1" stopColor="#05030b" />
        </radialGradient>
        <radialGradient id="gate-sheet">
          <stop offset="0" stopColor="#e7d6ff" stopOpacity=".7" />
          <stop offset=".6" stopColor="#8f1fff" stopOpacity=".42" />
          <stop offset="1" stopColor="#8f1fff" stopOpacity=".75" />
        </radialGradient>
      </defs>
      <rect width={660} height={440} fill="url(#gate-air)" />
      <path fill="#0a0519" d="M0 352h660v88H0z" />
      <path fill="#8f1fff" opacity={0.5} d="M0 352h660v2H0z" />
      {/* far half of the ring */}
      <path fill="none" stroke="#1d1238" strokeWidth={40} d="M330 32a62 170 0 0 0 0 340" />
      <ellipse className="sheet" cx={330} cy={202} rx={50} ry={156} fill="url(#gate-sheet)" />
      <g clipPath="url(#gate-before)">
        {crowd.map((i) => (
          <g key={i} className="walk" style={vars({ '--n': i })}>
            <Badge lit={false} />
          </g>
        ))}
      </g>
      <g clipPath="url(#gate-after)">
        {crowd.map((i) => (
          <g key={i} className="walk" style={vars({ '--n': i })}>
            <g className={i === REFUSED ? 'fall' : undefined}>
              <Badge lit={i !== REFUSED} />
            </g>
          </g>
        ))}
      </g>
      {/* near half, in front of whoever is passing */}
      <path fill="none" stroke="url(#gate-steel)" strokeWidth={44} d="M330 32a62 170 0 0 1 0 340" />
      <path fill="none" stroke="#b45cff" strokeWidth={4} d="M330 54a50 148 0 0 1 0 296" />
      <path fill="#1a0f34" d="M286 372h110l16 40H270z" />
      <path fill="#6a35d0" d="M286 372h110v3H286z" />
    </svg>
  );
}

/* ---------- Linux, Windows Server, cloud: three doors ---------- */

export function Doors({ names }: { names: string[] }) {
  return (
    <svg className="draw draw-doors" viewBox="0 0 840 486" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="door-disc" cx=".38" cy=".3" r=".8">
          <stop offset="0" stopColor="#5a3aa0" />
          <stop offset=".5" stopColor="#241545" />
          <stop offset="1" stopColor="#0d0719" />
        </radialGradient>
        <linearGradient id="door-wall" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f1240" />
          <stop offset="1" stopColor="#0a0518" />
        </linearGradient>
      </defs>
      <rect width={840} height={486} fill="url(#door-wall)" />
      <path fill="none" stroke="#05030b" strokeWidth={5} d="M0 74h840M280 0v486M560 0v486" opacity={0.7} />
      <path fill="none" stroke="#3b2470" strokeWidth={1.5} d="M0 78h840M284 0v486M564 0v486" opacity={0.8} />
      {names.map((name, i) => (
        <g key={name} transform={`translate(${140 + i * 280} 238)`} style={vars({ '--n': i })}>
          <circle r={126} fill="#0a0518" />
          <circle r={122} fill="none" stroke="#33206a" strokeWidth={10} />
          <circle className="groove" r={112} />
          {Array.from({ length: 10 }, (_, b) => (
            <g key={b} transform={`rotate(${b * 36})`}>
              <rect className="bolt" x={-8} y={-114} width={16} height={34} rx={3} />
            </g>
          ))}
          <circle r={94} fill="url(#door-disc)" />
          <circle className="dial" r={80} strokeDasharray="6 9.708" />
          <circle className="groove groove-in" r={66} />
          <g className="wheel">
            <circle r={44} fill="none" stroke="#7d5bcb" strokeWidth={9} />
            {[0, 72, 144, 216, 288].map((a) => (
              <path key={a} d="M-4 0h8v-44h-8z" fill="#7d5bcb" transform={`rotate(${a})`} />
            ))}
            <circle r={15} fill="#e7d6ff" />
          </g>
          <text y={176} textAnchor="middle">
            {name}
          </text>
        </g>
      ))}
    </svg>
  );
}
