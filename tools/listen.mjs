// Renders the site's sounds to numbers and a picture, to check them without speakers: node tools/listen.mjs
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath, useLocalLibs } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
useLocalLibs(root);
const js = await build({ entryPoints: [join(root, 'lib/synth.ts')], bundle: true, write: false, format: 'iife', globalName: 'synth', target: 'es2022' });
const browser = await chromium.launch({ executablePath: browserPath() });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  await page.setContent('<body style="margin:0;background:#05030b"><canvas id=c width=1200 height=900></canvas>');
  await page.addScriptTag({ content: js.outputFiles[0].text });
  const rows = await page.evaluate(async () => {
    const S = window.synth;
    const list = [
      ['entry', 9, (d) => { S.ignite(d, 0.1); for (let i = 0; i < 8; i++) S.letter(d, 2.85 + i * 0.17, i); S.breath(d, 4.15, 0.55); S.arrival(d, 4.7); S.march(d, 5.7, 0.9); }],
      ['sound turned on', 5, (d) => S.hello(d, 0.1)],
      ['holding the shield', 2, (d) => S.charge(d, 0.1)],
      ['blackout', 5, (d) => S.blackout(d, 0.1)],
      ['impact', 5, (d) => S.impact(d, 0.1)],
      ['the 1000', 6, (d) => S.score(d, 0.1)],
      ['the ending', 6, (d) => S.finale(d, 0.1)],
      ['open', 3, (d) => S.opening(d, 0.1)],
      ['tick', 1, (d) => S.tick(d, 0.1)],
      ['march 0.3', 5.4, (d) => { const b = S.bed(d, 0); b.chord.value = 0.18; S.march(d, 0.1, 0.3); S.march(d, 0.1 + S.BAR, 0.3); }],
      ['march 1.0', 5.4, (d) => { const b = S.bed(d, 0); b.chord.value = 0.23; S.march(d, 0.1, 1); S.march(d, 0.1 + S.BAR, 1); }],
      ['impact over march', 6, (d) => { const b = S.bed(d, 0); b.chord.value = 0.23; S.march(d, 0.1, 1); S.march(d, 0.1 + S.BAR, 1); S.impact(d, 1); }],
    ];
    const g = document.getElementById('c').getContext('2d');
    const out = [];
    for (const [i, [name, len, play]] of list.entries()) {
      const sr = 44100;
      const ac = new OfflineAudioContext(1, sr * len, sr);
      const master = ac.createGain();
      master.gain.value = 0.85;
      const lid = ac.createDynamicsCompressor();
      lid.threshold.value = -12; lid.knee.value = 10; lid.ratio.value = 12; lid.attack.value = 0.003; lid.release.value = 0.22;
      master.connect(lid).connect(ac.destination);
      play(S.makeDesk(ac, master));
      const x = (await ac.startRendering()).getChannelData(0);
      let peak = 0, sum = 0, bad = 0;
      for (const v of x) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); sum += v * v; }
      // share of energy below 120 Hz, 120 to 2000, and above, from one-pole filters
      let l1 = 0, l2 = 0, e1 = 0, e2 = 0, e3 = 0;
      const a1 = 1 - Math.exp((-2 * Math.PI * 120) / sr), a2 = 1 - Math.exp((-2 * Math.PI * 2000) / sr);
      for (const v of x) { l1 += (v - l1) * a1; l2 += (v - l2) * a2; e1 += l1 * l1; e2 += (l2 - l1) ** 2; e3 += (v - l2) ** 2; }
      const all = e1 + e2 + e3 || 1;
      out.push({ name, peak: +peak.toFixed(3), rms_db: +(10 * Math.log10(sum / x.length + 1e-12)).toFixed(1), low: Math.round((e1 / all) * 100), mid: Math.round((e2 / all) * 100), high: Math.round((e3 / all) * 100), bad });
      const col = i % 2, row = i >> 1, X = col * 600, Y = row * 225;
      g.fillStyle = '#fff'; g.font = '14px sans-serif'; g.fillText(`${name} (${len}s)`, X + 10, Y + 18);
      g.fillStyle = '#b45cff';
      const per = Math.floor(x.length / 580);
      for (let p = 0; p < 580; p++) { let m = 0; for (let k = 0; k < per; k++) m = Math.max(m, Math.abs(x[p * per + k])); g.fillRect(X + 10 + p, Y + 120 - m * 95, 1, Math.max(m * 190, 1)); }
    }
    return out;
  });
  console.table(rows);
  mkdirSync(join(root, '.preview'), { recursive: true });
  writeFileSync(join(root, '.preview/sound.png'), await page.locator('#c').screenshot());
} finally {
  await browser.close();
}
