import data from './glyphs.json';

/**
 * Letter outlines of the title face (Anybody Black, SIL Open Font License),
 * at three widths. One unit is the height of a capital letter. They draw the
 * 3D letters, the painted signs and the big words of the flat page, so none
 * of those has to wait for a font.
 */
export type Width = 'tower' | 'mid' | 'wide';
type Glyphs = { g: Record<string, { a: number; d: string }>; k: Record<string, number> };
export const FACES = data as Record<Width, Glyphs>;
const SPACE = 0.34;

/** Lays a word out: x position of each letter, and the total width. */
export function layout(text: string, width: Width = 'mid', tracking = 0) {
  const face = FACES[width];
  const chars = text.toUpperCase().split('');
  const out: { ch: string; x: number; w: number }[] = [];
  let x = 0;
  chars.forEach((ch, i) => {
    const g = face.g[ch];
    const w = g ? g.a : SPACE;
    if (g) out.push({ ch, x, w });
    x += w + (face.k[ch + (chars[i + 1] ?? '')] ?? 0) + (i < chars.length - 1 ? tracking : 0);
  });
  return { letters: out, width: x };
}

/** Paints a word on a 2D canvas. `size` is the capital height in pixels; x, y is the left end of the baseline. */
export function paint(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, width: Width = 'mid', tracking = 0.04) {
  const l = layout(text, width, tracking);
  for (const { ch, x: lx } of l.letters) {
    ctx.save();
    ctx.translate(x + lx * size, y);
    ctx.scale(size, -size);
    ctx.fill(new Path2D(FACES[width].g[ch].d));
    ctx.restore();
  }
  return l.width * size;
}

/** The same letters as SVG path data. y points up, so draw them inside scale(1, -1). */
export function outline(text: string, width: Width = 'mid', tracking = 0.02) {
  const l = layout(text, width, tracking);
  return { width: l.width, letters: l.letters.map((o) => ({ ...o, d: FACES[width].g[o.ch].d })) };
}
