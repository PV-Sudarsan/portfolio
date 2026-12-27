// Writes public/Sudarsan-P-Resume.pdf from content/resume.ts and content/site.ts: npm run resume
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { browserPath, useLocalLibs } from './browser.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
useLocalLibs(root);
mkdirSync(join(root, '.preview'), { recursive: true });
const tmp = join(root, '.preview/resume-data.mjs');
const js = await build({ stdin: { contents: "export { site } from './content/site'; export { resume } from './content/resume';", resolveDir: root, loader: 'ts' }, bundle: true, write: false, format: 'esm' });
writeFileSync(tmp, js.outputFiles[0].text);
const { site, resume } = await import(pathToFileURL(tmp).href + `?${Date.now()}`);

const e = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const font = (f) => readFileSync(join(root, 'app/fonts', f)).toString('base64');
const bare = (u) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const list = (items, cls = '') => `<ul${cls ? ` class="${cls}"` : ''}>${items.map((i) => `<li>${i}</li>`).join('')}</ul>`;
const school = site.route.stations[0];
const contact = [
  `<a href="mailto:${e(site.contact.email)}">${e(site.contact.email)}</a>`,
  site.contact.phone && e(site.contact.phone),
  `<a href="${e(site.contact.linkedin)}">${e(bare(site.contact.linkedin))}</a>`,
  `<a href="${e(site.url)}">${e(bare(site.url))}</a>`,
].filter(Boolean);

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${e(site.name)}, ${e(site.role)}</title><style>
@font-face{font-family:Display;src:url(data:font/woff2;base64,${font('Anybody.woff2')});font-weight:100 900;font-stretch:50% 150%}
@font-face{font-family:Body;src:url(data:font/woff2;base64,${font('AnekLatin.woff2')});font-weight:100 800;font-stretch:75% 125%}
@page{size:A4;margin:14mm 16mm 13mm}
*{box-sizing:border-box;margin:0}
body{font:400 9.45pt/1.385 Body,sans-serif;color:#17121f}
a{color:inherit;text-decoration-color:#b9a3e6;text-underline-offset:2px}
h1{font:900 25pt/1 Display;font-stretch:92%;letter-spacing:-.01em}
.role{margin-top:4pt;font-size:12.5pt;font-weight:600;color:#5a1fb0}
.contact{display:flex;flex-wrap:wrap;gap:0 14pt;margin-top:5pt}
h2{margin:11.5pt 0 4.5pt;padding-top:6pt;border-top:1.6pt solid #5a1fb0;font:900 11.5pt/1 Display;font-stretch:92%;color:#5a1fb0;break-after:avoid}
h3{font-size:10.4pt;font-weight:700;line-height:1.3}
.job{margin-top:7pt}
.job:first-of-type{margin-top:0}
.head{display:flex;justify-content:space-between;gap:12pt;break-after:avoid}
.when{flex:none;color:#51475f}
ul{margin:2pt 0 0;padding-left:11pt}
li{margin-top:1.2pt;break-inside:avoid}
li::marker{color:#8f1fff}
.two{columns:2;column-gap:18pt}.two li{margin:0;padding:1.6pt 0 0;break-inside:avoid}
.skills p{margin-top:2pt}
b{font-weight:700}
</style></head><body>
<header><h1>${e(site.name)}</h1><p class="role">${e(site.role)}</p><p class="contact">${contact.map((c) => `<span>${c}</span>`).join(' ')}</p></header>
<section><h2>Summary</h2><p>${e(resume.summary)}</p></section>
<section><h2>Experience</h2>${resume.jobs.map((j) => `<div class="job"><div class="head"><h3>${e(j.title)}</h3> <span class="when">${e(j.when)}</span></div>${list(j.points.map(e), j.short ? 'two' : '')}</div>`).join('')}</section>
<section class="skills"><h2>Skills</h2>${site.toolkit.groups.map((g) => `<p><b>${e(g.name)}:</b> ${e(g.items.join(', '))}</p>`).join('')}</section>
<section><h2>Projects</h2>${list(site.projects.map((p) => `<b>${e(p.name)}:</b> ${e(p.line)}`))}</section>
<section><h2>Certifications</h2>${list(site.proof.certificates.map((c) => `<b>${e(c.name)}</b>, ${e(c.by)}`))}</section>
<section><h2>Education</h2><div class="head"><h3>${e(school.title)}, ${e(school.place)}</h3> <span class="when">${e(school.period)}</span></div><p>${e(school.text)}</p></section>
<section><h2>Awards</h2>${list(site.proof.awards.map(e))}</section>
</body></html>`;

const browser = await chromium.launch({ executablePath: browserPath() });
try {
  const page = await browser.newPage();
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const out = join(root, 'public', site.contact.resume);
  const pdf = await page.pdf({ path: out, preferCSSPageSize: true, printBackground: true, tagged: true, outline: true });
  console.log(out, `${Math.round(pdf.length / 1024)} KB`, `${(pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length} pages`);
} finally {
  await browser.close();
}
