/** Curves for movement. On their own here, so the flat page can use them without loading the 3D engine. */
export const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const smooth = (a: number, b: number, x: number) => {
  const k = clamp01((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
export const easeOut = (x: number, p = 3) => 1 - Math.pow(1 - clamp01(x), p);
export const easeInOut = (x: number) => {
  const k = clamp01(x);
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
};

/** A curve through points [x, y], eased from each one to the next. */
export function through(x: number, points: readonly (readonly [number, number])[]) {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [b, y] = points[i];
    if (x < b) return lerp(points[i - 1][1], y, smooth(points[i - 1][0], b, x));
  }
  return points[points.length - 1][1];
}

/**
 * The way from one shot to the next, 0..1. `leave` is how long the camera
 * hangs on to the first shot and `arrive` how hard it brakes at the second:
 * 1 is a glide, 2 is gentle, 4 is a rush into a dead stop. `hold` 1 stands
 * still at both ends; less than that keeps it creeping.
 */
export function pace(x: number, hold: number, leave: number, arrive: number) {
  const k = clamp01(x);
  const a = Math.pow(k, leave);
  const b = Math.pow(1 - k, arrive);
  return lerp(k, a / (a + b), hold);
}
