// Draws public/portrait-rim.webp from the cut-out photo: where its outline is and which way it faces.
// Run it once after changing public/portrait.webp:   node tools/outline.mjs
//   red, green   direction the outline faces (x right, y up), 128 is zero
//   blue         distance to the outline: 128 on it, more inside, 255 at RANGE pixels of the photo
// Light from behind is drawn from this map, so the photo itself is never touched.
import { build } from 'esbuild';
import sharp from 'sharp';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const RANGE = 48;
const SHRINK = 2;

const js = await build({ entryPoints: [join(root, 'lib/distance.ts')], bundle: true, write: false, format: 'esm' });
const { distances } = await import('data:text/javascript;base64,' + Buffer.from(js.outputFiles[0].contents).toString('base64'));

const photo = join(root, 'public/portrait.webp');
const { data, info } = await sharp(photo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
// the photo ends at its left, right and lower edge, but the person does not: go on past them, so no light runs along a cut
const pad = RANGE * 3;
const W = info.width + pad * 2;
const H = info.height + pad;
const wide = new Uint8ClampedArray(W * H * 4);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const sx = Math.min(Math.max(x - pad, 0), info.width - 1);
    const sy = Math.min(y, info.height - 1);
    wide[(y * W + x) * 4 + 3] = data[(sy * info.width + sx) * 4 + 3];
  }
}
const far = distances(wide, W, H);

/** Smooth, so single hairs do not make the light flicker from pixel to pixel. */
function blur(src, w, h, r) {
  let a = Float32Array.from(src);
  for (let pass = 0; pass < 3; pass++) {
    for (const [n, m, step, line] of [[w, h, 1, w], [h, w, w, 1]]) {
      const b = new Float32Array(a.length);
      for (let j = 0; j < m; j++) {
        let sum = 0;
        const at = (i) => a[j * line + Math.min(Math.max(i, 0), n - 1) * step];
        for (let i = -r; i <= r; i++) sum += at(i);
        for (let i = 0; i < n; i++) {
          b[j * line + i * step] = sum / (2 * r + 1);
          sum += at(i + r + 1) - at(i - r);
        }
      }
      a = b;
    }
  }
  return a;
}
const soft = blur(far, W, H, 5);

const w = Math.round(info.width / SHRINK);
const h = Math.round(info.height / SHRINK);
const out = Buffer.alloc(w * h * 3);
for (let y = 0; y < h; y++) {
  for (let x = 0; x < w; x++) {
    const px = Math.min(Math.round(((x + 0.5) * info.width) / w - 0.5), info.width - 1) + pad;
    const py = Math.min(Math.round(((y + 0.5) * info.height) / h - 0.5), info.height - 1);
    const at = (dx, dy) => soft[Math.min(Math.max(py + dy, 0), H - 1) * W + Math.min(Math.max(px + dx, 0), W - 1)];
    // away from the person: down the slope of the distance. Pictures count y downward, the scene upward
    const gx = at(-3, 0) - at(3, 0);
    const gy = at(0, 3) - at(0, -3);
    const l = Math.hypot(gx, gy) || 1;
    const i = (y * w + x) * 3;
    out[i] = Math.round(127.5 + (gx / l) * 127.5);
    out[i + 1] = Math.round(127.5 + (gy / l) * 127.5);
    out[i + 2] = Math.round(Math.min(Math.max(127.5 + (far[py * W + px] / RANGE) * 127.5, 0), 255));
  }
}
const file = join(root, 'public/portrait-rim.webp');
const made = await sharp(out, { raw: { width: w, height: h, channels: 3 } }).webp({ nearLossless: true, quality: 60, effort: 6 }).toFile(file);
console.log(`${file} ${w}x${h}, ${Math.round(made.size / 1024)} KB`);
