// Makes the pictures other apps show for the site: npm run pictures
//   public/og.jpg             link preview (1200 x 630): the title of the 3D view, without buttons
//   app/apple-icon.png        home-screen icon, from app/icon.svg
//   app/favicon.ico           for older browsers and bookmarks
// Run it after changing the title scene, the name or the role.
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath, useLocalLibs } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
execFileSync(process.execPath, [join(root, 'tools/page.mjs'), '--view', '3d', '--tier', 'full', '--size', '1200x630', '--at', 'top', '--poster', '--tag', 'og-'], { stdio: 'inherit' });
copyFileSync(join(root, '.preview/og-top.jpg'), join(root, 'public/og.jpg'));

useLocalLibs(root);
const svg = readFileSync(join(root, 'app/icon.svg'), 'utf8');
const browser = await chromium.launch({ executablePath: browserPath() });
try {
  const draw = async (px) => {
    const page = await browser.newPage({ viewport: { width: px, height: px } });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${px}px;height:${px}px}</style>${svg}`);
    const png = await page.screenshot();
    await page.close();
    return png;
  };
  writeFileSync(join(root, 'app/apple-icon.png'), await draw(180));
  // an .ico is a small header followed by ordinary PNG files
  const sizes = [16, 32, 48];
  const pngs = await Promise.all(sizes.map(draw));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  pngs.forEach((png, i) => {
    const o = 6 + 16 * i;
    head.writeUInt8(sizes[i], o);
    head.writeUInt8(sizes[i], o + 1);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(png.length, o + 8);
    head.writeUInt32LE(at, o + 12);
    at += png.length;
  });
  writeFileSync(join(root, 'app/favicon.ico'), Buffer.concat([head, ...pngs]));
} finally {
  await browser.close();
}
