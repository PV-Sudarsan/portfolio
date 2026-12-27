// Draws public/leds.svg, the wall of server lights behind the flat page. Run: node tools/leds.mjs
import { writeFileSync } from 'node:fs';
let s = 90210;
const rnd = () => ((s = Math.imul(s ^ (s >>> 15), 2246822519) ^ (s << 7)) >>> 0) / 4294967296;
const W = 168;
const H = 264;
const tones = ['#6a2bd9', '#8f1fff', '#b45cff', '#e7d6ff'];
const by = tones.map(() => '');
for (let y = 0; y < H; y += 22) {
  for (let g = 0; g < W; g += 42) {
    if (rnd() < 0.34) continue; // some units have no lights at all
    const n = 1 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      if (rnd() < 0.3) continue;
      const t = rnd() < 0.5 ? 0 : rnd() < 0.55 ? 1 : rnd() < 0.7 ? 2 : 3;
      by[t] += `M${g + 6 + i * 8} ${y + 9}h5v4h-5z`;
    }
  }
}
const seams = Array.from({ length: H / 22 }, (_, i) => `M0 ${i * 22}h${W}`).join('');
writeFileSync(new URL('../public/leds.svg', import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><path d="${seams}" stroke="#000" stroke-opacity=".55" stroke-width="2"/>${by.map((d, i) => `<path d="${d}" fill="${tones[i]}"/>`).join('')}</svg>`);
