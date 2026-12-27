// What people do with a page besides scrolling it, tried on the finished site in out/:
//   node tools/habits.mjs [window reload back keys menu shield project turned letters contrast paper]   (no names: all of them)
// --root <folder> for another copy, --browser firefox or webkit (Safari's engine) if Playwright has them. Pictures go to .preview/habit-*.jpg
import * as playwright from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { browserPath, drawArgs, useLocalLibs as findLibs } from './browser.mjs';
import { serve } from './serve.mjs';

const args = process.argv.slice(2);
const given = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : '');
const root = resolve(given('--root') || join(dirname(fileURLToPath(import.meta.url)), '..'));
const kind = given('--browser') || 'chromium';
const shots = join(root, '.preview');
mkdirSync(shots, { recursive: true });
if (kind === 'chromium') findLibs(root);
const ALL = ['window', 'reload', 'back', 'keys', 'menu', 'shield', 'project', 'turned', 'letters', 'contrast', 'paper'];
const run = args.filter((a) => ALL.includes(a)).length ? args.filter((a) => ALL.includes(a)) : ALL;

let bad = 0;
const check = (ok, what) => {
  console.log(`  ${ok ? 'good' : 'BAD '}  ${what}`);
  if (!ok) bad++;
};
const site = await serve(join(root, 'out'));
const browser = await playwright[kind].launch(
  kind === 'chromium' ? { executablePath: browserPath(), args: drawArgs(root) } : {},
);

async function open({ size = [1000, 600], view = '3d', path = '', touch = false, before } = {}) {
  const ctx = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: touch, ...(kind !== 'firefox' && { isMobile: touch }) });
  await ctx.addInitScript((v) => localStorage.setItem('sp-view', v), view);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => check(false, `script error: ${e.message}`));
  if (before) await before(page, ctx);
  await page.goto(site.url + path);
  await page.waitForFunction(() => document.documentElement.classList.contains('is-entered') && !document.querySelector('.curtain'), null, { timeout: 90000 });
  await page.waitForTimeout(600);
  return page;
}
/** How far each text panel is shown. On wide screens that tells the place in the film. */
const shown = (page) => page.evaluate(() => [...document.querySelectorAll('[data-from]')].map((e) => Number(e.style.getPropertyValue('--k') || 0)));
const y = (page) => page.evaluate(() => Math.round(window.scrollY));
/** Waits for a movement to begin and to end. Slow as it is here, the page may take a second to start. */
async function rest(page) {
  const from = await y(page);
  for (let i = 0; i < 25 && (await y(page)) === from; i++) await page.waitForTimeout(120);
  let [last, same] = [-1, 0];
  for (let i = 0; same < 4 && i < 80; i++) {
    await page.waitForTimeout(120);
    const now = await y(page);
    same = now === last ? same + 1 : 0;
    last = now;
  }
  return last;
}
/** Waits until the page stands at `to`. This may take a while: without a graphics card every picture takes a third of a second. */
async function until(page, to) {
  for (let i = 0; i < 40 && (await y(page)) !== to; i++) await page.waitForTimeout(150);
  return y(page);
}
const goTo = async (page, stop, part = 0) => {
  await page.evaluate(([i, k]) => {
    const all = [...document.querySelectorAll('[data-stop]')];
    const mid = (e) => e.getBoundingClientRect().top + scrollY + e.getBoundingClientRect().height / 2 - innerHeight / 2;
    window.scrollTo({ top: mid(all[i]) + k * (mid(all[i + 1] ?? all[i]) - mid(all[i])), behavior: 'instant' });
  }, [stop, part]);
  await page.waitForTimeout(500);
};

const parts = {
  /** Full screen, a smaller window, developer tools at the bottom: the film stays where it is. */
  async window() {
    const page = await open();
    for (const [stop, part, name] of [[11, 0, 'project 1'], [5, 0.3, 'between the shield and the SOC room'], [22, 0, 'the 1000'], [23, 0, 'the last picture']]) {
      for (const [w, h] of [[1000, 600], [900, 760], [1300, 560], [1000, 900]]) {
        if (h === 600) {
          await page.setViewportSize({ width: w, height: h });
          await page.waitForTimeout(400);
          await goTo(page, stop, part);
          continue;
        }
        const before = await shown(page);
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(700);
        const after = await shown(page);
        const off = Math.max(...before.map((k, i) => Math.abs(k - after[i])));
        check(off < 0.05, `${name}: window changed to ${w}x${h}, the words moved by ${off.toFixed(3)}`);
      }
    }
    await page.context().close();
  },
  /** The page the server sends is shorter than the film, so the browser cannot return to a place far down by itself. */
  async reload() {
    for (const [size, stop, part, path] of [[[1000, 600], 15, 0.4, ''], [[390, 700], 20, 0.5, '#about'], [[1000, 600], 23, 0, '']]) {
      const page = await open({ size, path, touch: size[0] < 500 });
      await goTo(page, stop, part);
      await page.waitForTimeout(600);
      const before = await y(page);
      await page.reload();
      await page.waitForFunction(() => document.documentElement.classList.contains('is-entered') && !document.querySelector('.curtain'), null, { timeout: 90000 });
      await page.waitForTimeout(900);
      const after = await y(page);
      check(before > 3000 && Math.abs(after - before) < 3, `${size.join('x')}, loaded again at stop ${stop + part}: ${before}, then ${after}`);
      await page.context().close();
    }
  },
  /** A project is opened upright and closed with the phone on its side. */
  async turned() {
    const page = await open({ size: [390, 700], path: '#projects', touch: true });
    const names = () => page.evaluate(() => [...document.querySelectorAll('.crates h3')].map((e) => [e.textContent, Math.abs(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2 - innerHeight / 2)]).sort((a, b) => a[1] - b[1])[0][0]);
    await goTo(page, 14);
    const before = await names();
    await page.evaluate(() => document.querySelectorAll('[data-project]')[3].click());
    await page.waitForSelector('dialog[open]', { timeout: 30000 });
    await page.setViewportSize({ width: 700, height: 390 });
    await page.waitForTimeout(700);
    await page.evaluate(() => document.querySelector('.project-close').click());
    await page.waitForTimeout(1200);
    check(before === (await names()), `opened upright at ${before}, closed sideways at ${await names()}`);
    await page.context().close();
  },
  async back() {
    const page = await open();
    await goTo(page, 7);
    const from = await y(page);
    await page.click('#pages a[href="#contact"]');
    await rest(page);
    const far = await y(page);
    await page.goBack();
    const now = await until(page, from);
    check(far > from + 2000 && Math.abs(now - from) < 3, `Back returns to the place: ${from}, ${far}, ${now}`);
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 100);
    const on = await rest(page);
    check(on > now && on - now < 300, `the next turn of the wheel goes on from there: ${on}`);
    await page.context().close();
  },
  async keys() {
    const page = await open();
    await goTo(page, 8);
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(500);
    await page.keyboard.press('Home');
    check((await until(page, 0)) === 0, `Home right after a turn of the wheel: ${await y(page)}`);
    await page.click('#pages a[href="#contact"]');
    await page.waitForTimeout(900);
    await page.keyboard.press('Home');
    check((await until(page, 0)) === 0, `Home during a flight: ${await y(page)}`);
    await page.waitForTimeout(1500);
    check((await y(page)) === 0, `and it stays there: ${await y(page)}`);
    await page.context().close();
  },
  async menu() {
    for (const view of ['3d', 'flat']) {
      const page = await open({ size: [800, 700], view });
      await page.focus('.tool-menu');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      const first = await page.evaluate(() => document.activeElement?.getAttribute('href'));
      check(first === '#about', `${view}: Tab after opening the menu leads to ${first}`);
      for (let i = 0; i < 12 && (await page.evaluate(() => document.activeElement?.className)) !== 'tool tool-menu'; i++) await page.keyboard.press('Tab');
      await page.keyboard.press('Tab');
      check(!(await page.evaluate(() => document.querySelector('.bar').classList.contains('is-open'))), `${view}: tabbing on into the page closes the menu`);
      await page.context().close();
    }
    const page = await open({ size: [390, 700], view: 'flat', touch: true });
    await page.tap('.tool-menu');
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(shots, 'habit-menu.jpg'), type: 'jpeg', quality: 80 });
    await page.tap('.tool-menu');
    await page.waitForTimeout(300);
    const lit = await page.evaluate(() => getComputedStyle(document.querySelector('.tool-menu')).backgroundColor);
    check(!/231, 214, 255/.test(lit), `a button that was tapped does not stay lit: ${lit}`);
    await page.context().close();
  },
  /** A screen reader's click is a press of no length. A quick click of a hand is not. */
  async shield() {
    const page = await open();
    await goTo(page, 4);
    await page.waitForTimeout(1500);
    const box = await page.locator('.raise').boundingBox();
    const [bx, by] = [box.x + box.width / 2, box.y + box.height / 2];
    const raise = () => page.evaluate(() => Number(getComputedStyle(document.querySelector('.raise')).getPropertyValue('--raise') || 0));
    const from = await y(page);
    await page.mouse.click(bx, by, { delay: 160 });
    await page.waitForTimeout(900);
    check((await raise()) < 0.05 && (await y(page)) === from, `a short click raises nothing: ${await raise()}`);
    await page.mouse.click(bx, by);
    const up = await raise();
    const to = await rest(page);
    check(up === 1 && to > from + 200, `a press of no length raises it and flies on: ${up}, ${from} to ${to}`);
    await page.click('.tool-view');
    await page.waitForTimeout(900);
    check((await raise()) === 0, `in the flat view it can be raised again: ${await raise()}`);
    await page.context().close();
  },
  /** Next inside an open project: closing it leaves the right container, with its button in reach. */
  async project() {
    const page = await open({ path: '#projects' });
    await page.click('[data-project]:not(.is-off *)');
    await page.waitForSelector('dialog[open]', { timeout: 30000 });
    const first = await page.textContent('#project-name');
    await page.click('text=Next');
    await page.waitForTimeout(500);
    const second = await page.textContent('#project-name');
    await page.click('.project-close');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: join(shots, 'habit-project-1.jpg'), type: 'jpeg', quality: 80 });
    await page.waitForTimeout(4000);
    await page.screenshot({ path: join(shots, 'habit-project-2.jpg'), type: 'jpeg', quality: 80 });
    const focus = await page.evaluate(() => [...document.querySelectorAll('[data-project]')].indexOf(document.activeElement));
    const k = await page.evaluate(() => [...document.querySelectorAll('.crates [data-from]')].map((e) => Number(e.style.getPropertyValue('--k') || 0)));
    check(first !== second && focus === 1 && k[1] > 0.95, `${first}, then ${second}: after closing, button ${focus + 1} has the focus and the words of container ${k.indexOf(Math.max(...k)) + 1} are shown`);
    await page.context().close();
  },
  /** Larger letters set in the browser: nothing in the header may leave the window. */
  async letters() {
    for (const letters of [16, 20, 24, 32]) {
      const page = await open({ view: 'flat', before: async (p, ctx) => (await ctx.newCDPSession(p)).send('Page.setFontSizes', { fontSizes: { standard: letters } }) });
      for (const w of [320, 360, 412, 481, 560, 700, 900, 961, 1100, 1280, 1440, 1700, 1920]) {
        await page.setViewportSize({ width: w, height: 800 });
        await page.waitForTimeout(60);
        const over = await page.evaluate(() => Math.max(...[...document.querySelectorAll('.bar-name, .bar-tools .tool')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect().right)) - document.documentElement.clientWidth);
        if (over > 0) check(false, `letters of ${letters}px, window ${w}: the header is ${Math.round(over)}px too wide`);
      }
      check(true, `letters of ${letters}px tried at 13 widths`);
      await page.context().close();
    }
  },
  async contrast() {
    const page = await open();
    await page.emulateMedia({ forcedColors: 'active' });
    await page.click('.tool-sound');
    await page.waitForTimeout(700);
    await page.screenshot({ path: join(shots, 'habit-contrast.jpg'), type: 'jpeg', quality: 85, clip: { x: 0, y: 0, width: 900, height: 90 } });
    const bars = await page.evaluate(() => getComputedStyle(document.querySelector('.eq i')).backgroundColor);
    const ground = await page.evaluate(() => getComputedStyle(document.querySelector('.tool-sound')).backgroundColor);
    check(bars !== ground, `high contrast: the bars of the Sound button are ${bars} on ${ground}`);
    await page.context().close();
  },
  /** Printed: the words one after the other, on a few pages. */
  async paper() {
    for (const view of ['3d', 'flat']) {
      const page = await open({ view, size: [1200, 700] });
      for (const landscape of [false, true]) {
        const pdf = await page.pdf({ format: 'A4', landscape, path: join(shots, `habit-paper-${view}${landscape ? '-sideways' : ''}.pdf`) });
        const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) ?? []).length;
        check(pages <= 6, `${view}, ${landscape ? 'sideways' : 'upright'}: ${pages} pages`);
      }
      await page.emulateMedia({ media: 'print' });
      await page.setViewportSize({ width: 794, height: 1123 });
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(shots, `habit-paper-${view}.jpg`), type: 'jpeg', quality: 70, fullPage: true });
      const lost = await page.evaluate(() => [...document.querySelectorAll('main :is(h1, h2, h3, p, li, dt, dd, a)')].filter((e) => { for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n); if (c.display === 'none') return false; if (Number(c.opacity) < 0.9 || c.visibility === 'hidden') return true; } return false; }).length);
      check(lost === 0, `${view}: ${lost} pieces of text are printed too pale to read`);
      await page.context().close();
    }
  },
};

for (const name of run) {
  const from = Date.now();
  console.log(`${name}`);
  await parts[name]().catch((e) => check(false, `${name} stopped: ${String(e.message).split('\n')[0]}`));
  console.log(`  ${Math.round((Date.now() - from) / 1000)} s`);
}
await browser.close();
site.close?.();
console.log(bad ? `${bad} problems` : 'No problems.');
process.exit(bad ? 1 : 0);
