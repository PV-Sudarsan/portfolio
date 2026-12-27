import { outline } from '@/lib/outline';

/**
 * The pipeline, drawn literally: containers ride a rail through three gates.
 * They come in as a plan, get built, get checked, and leave lit. Each zone
 * shows the same moving train in the next state, so the change happens
 * exactly at the gate.
 */
const GATES = ['Build', 'Test', 'Deploy'];
const STEP = 240;
const W = 1440;
const RAIL = 318;
const gateX = (i: number) => 360 * (i + 1);

const Ribs = ({ className }: { className: string }) => (
  <g className={className}>
    {Array.from({ length: 11 }, (_, i) => (
      <rect key={i} x={12 + i * 14.6} y={12} width={6} height={74} />
    ))}
  </g>
);

const CRATE = (
  <>
    <rect className="c-box" width={176} height={98} />
    <Ribs className="c-rib" />
    <path className="c-frame" d="M0 0h176v98H0zM8 8v82h160V8z" fillRule="evenodd" />
  </>
);

const STATES = [
  <path key="plan" className="c-plan" d="M2 2h172v94H2zM22 2v94M42 2v94M62 2v94M82 2v94M102 2v94M122 2v94M142 2v94M162 2v94" />,
  <g key="built" className="c-built">
    {CRATE}
  </g>,
  <g key="tested" className="c-tested">
    {CRATE}
    <circle className="c-ok" cx={88} cy={49} r={27} />
    <path className="c-tick" d="M75 50l10 10 18-21" />
  </g>,
  <g key="live" className="c-live">
    {CRATE}
  </g>,
];

export function Pipeline() {
  const cars = Array.from({ length: Math.ceil(W / STEP) + 2 }, (_, i) => -STEP + 32 + i * STEP);
  return (
    <div className="pipeline" data-live data-track aria-hidden="true">
      <svg viewBox={`0 0 ${W} 430`} focusable="false">
        <defs>
          {STATES.map((_, i) => (
            <clipPath key={i} id={`zone-${i}`}>
              <rect x={i * 360} y={0} width={360} height={430} />
            </clipPath>
          ))}
          <linearGradient id="pipe-gate" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#3b1f74" />
            <stop offset=".35" stopColor="#1b1034" />
            <stop offset="1" stopColor="#0d0719" />
          </linearGradient>
          <linearGradient id="pipe-light" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#b45cff" stopOpacity=".95" />
            <stop offset="1" stopColor="#8f1fff" stopOpacity=".12" />
          </linearGradient>
          <linearGradient id="pipe-beam" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#33206a" />
            <stop offset="1" stopColor="#0e0720" />
          </linearGradient>
        </defs>

        {/* far half of each gate, behind the train */}
        {GATES.map((g, i) => (
          <g key={g} transform={`translate(${gateX(i)} 0)`}>
            <path fill="#140b2a" d="M18 66h22v252H18z" />
            <path className="gate-light" fill="url(#pipe-light)" d="M-6 110h28v208H-6z" />
          </g>
        ))}

        {/* the rail and its legs */}
        {Array.from({ length: 9 }, (_, i) => (
          <path key={i} fill="#120a26" d={`M${i * 180 - 20} ${RAIL + 26}h40l-10 30v60h-20v-60z`} />
        ))}
        <rect x={0} y={RAIL} width={W} height={28} fill="url(#pipe-beam)" />
        <rect x={0} y={RAIL} width={W} height={3} fill="#b45cff" />
        <rect className="pipe-run" x={0} y={RAIL + 20} width={W} height={3} />

        {STATES.map((state, i) => (
          <g key={i} clipPath={`url(#zone-${i})`}>
            <g className="train">
              {cars.map((x) => (
                <g key={x} transform={`translate(${x} ${RAIL - 106})`}>
                  {state}
                  <path className="c-wheels" d="M22 98h36v8H22zM118 98h36v8h-36z" />
                </g>
              ))}
            </g>
          </g>
        ))}

        {/* near half of each gate, in front, with its name */}
        {GATES.map((g, i) => {
          const o = outline(g, 'mid', 0.04);
          const size = Math.min(34, 148 / o.width);
          return (
            <g key={g} transform={`translate(${gateX(i)} 0)`}>
              <path fill="url(#pipe-gate)" d="M-22 110h24v320h-24z" />
              <path fill="#6a35d0" d="M-22 110h3v320h-3z" />
              <path fill="url(#pipe-gate)" d="M-104 42h208v68h-208z" />
              <path fill="#b45cff" d="M-104 42h208v3h-208z" />
              <g className="gate-name" transform={`translate(${(-o.width * size) / 2} ${76 + size / 2}) scale(${size} ${-size})`}>
                {o.letters.map((l, k) => (
                  <path key={k} d={l.d} transform={`translate(${l.x.toFixed(3)} 0)`} />
                ))}
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
