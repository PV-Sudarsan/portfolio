/** Exact distance transform along one row or column (Felzenszwalb and Huttenlocher). */
function sweep(grid: Float64Array, offset: number, stride: number, n: number, f: Float64Array, v: Uint16Array, z: Float64Array) {
  v[0] = 0;
  z[0] = -Infinity;
  z[1] = Infinity;
  f[0] = grid[offset];
  for (let q = 1, k = 0; q < n; q++) {
    f[q] = grid[offset + q * stride];
    let s = 0;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = Infinity;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    grid[offset + q * stride] = f[r] + (q - r) * (q - r);
  }
}

/**
 * Distance to the edge of a drawing, in pixels: positive inside, negative
 * outside. `px` is RGBA, and only its alpha counts. Used for the letters in the
 * browser, and by tools/outline.mjs for the photo.
 */
export function distances(px: Uint8Array | Uint8ClampedArray, w: number, h: number) {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const v = new Uint16Array(n);
  const z = new Float64Array(n + 1);
  const out = new Float64Array(w * h);
  const inn = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const a = px[i * 4 + 3] / 255;
    const d = 0.5 - a;
    out[i] = a === 0 ? 1e10 : d > 0 ? d * d : 0;
    inn[i] = a === 1 ? 1e10 : d < 0 ? d * d : 0;
  }
  for (const g of [out, inn]) {
    for (let x = 0; x < w; x++) sweep(g, x, w, h, f, v, z);
    for (let y = 0; y < h; y++) sweep(g, y * w, 1, w, f, v, z);
  }
  return out.map((o, i) => Math.sqrt(inn[i]) - Math.sqrt(o));
}
