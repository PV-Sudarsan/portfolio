/**
 * A small kit for isometric drawings, as SVG markup. x runs down to the
 * right, y down to the left, z up; one unit is `u` pixels. Things are painted
 * in the order they are written, so write from the back to the front.
 */
export type V = readonly [number, number, number];

export interface Tone {
  top: string;
  /** The side that faces down to the left. */
  left: string;
  /** The side that faces down to the right. */
  right: string;
  /** The light that catches the back edges. */
  rim: string;
}

export const n = (v: number) => String(Math.round(v * 100) / 100);
const n1 = (v: number) => String(Math.round(v * 10) / 10);

export function kit(cx: number, cy: number, u: number) {
  const C = 0.866 * u;
  const S = 0.5 * u;
  const at = (x: number, y: number, z = 0): [number, number] => [cx + (x - y) * C, cy + (x + y) * S - z * u];
  const path = (pts: readonly V[]) => pts.map((v) => at(...v).map(n1).join(' ')).join('L');
  const poly = (pts: readonly V[], fill: string, more = '') => `<path d="M${path(pts)}Z" fill="${fill}"${more}/>`;
  const line = (pts: readonly V[], stroke: string, width = 1.4, more = '') => `<path d="M${path(pts)}" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round" stroke-linecap="round"${more}/>`;
  const plane = (a: number, b: number, c: number, d: number, o: V, inner: string, more = '') => `<g transform="matrix(${[a, b, c, d, ...at(...o)].map(n).join(' ')})"${more}>${inner}</g>`;

  return {
    u,
    at,
    poly,
    line,
    /** A solid box from its far lower corner. */
    box(x: number, y: number, z: number, w: number, d: number, h: number, t: Tone, rim = 1.3) {
      const X = x + w;
      const Y = y + d;
      const Z = z + h;
      return (
        poly([[x, Y, Z], [X, Y, Z], [X, Y, z], [x, Y, z]], t.left) +
        poly([[X, y, Z], [X, Y, Z], [X, Y, z], [X, y, z]], t.right) +
        poly([[x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z]], t.top) +
        (rim ? line([[x, Y, Z], [x, y, Z], [X, y, Z]], t.rim, rim) : '')
      );
    },
    /** Flat shapes on a side that faces right: the corner is its upper left, then u to the right and v down, in units. */
    right: (o: V, inner: string, more = '') => plane(C, -S, 0, u, o, inner, more),
    /** The same on a side that faces left. */
    left: (o: V, inner: string, more = '') => plane(C, S, 0, u, o, inner, more),
    /** The same on a top: u down to the right, v down to the left. */
    top: (o: V, inner: string, more = '') => plane(C, S, -C, S, o, inner, more),
    /** A flat shape given thickness: copies pushed back along x, darkest first, then the front. */
    slab(o: V, depth: number, shape: string, side: string, front: string, steps = 7) {
      let s = '';
      for (let i = 0; i < steps; i++) s += plane(C, -S, 0, u, [o[0] - depth + (depth * i) / steps, o[1], o[2]], `<path d="${shape}" fill="${side}"/>`);
      return s + plane(C, -S, 0, u, o, front);
    },
    /** A circle lying on the ground. */
    ring: (x: number, y: number, r: number, attrs: string) => {
      const [a, b] = at(x, y);
      return `<ellipse cx="${n1(a)}" cy="${n1(b)}" rx="${n1(r * 1.2247 * u)}" ry="${n1(r * 0.7071 * u)}" ${attrs}/>`;
    },
  };
}
