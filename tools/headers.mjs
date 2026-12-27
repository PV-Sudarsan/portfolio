// Runs after every build, on the finished pages in out/:
//
// 1. Next writes its page data as well over a hundred inline scripts. They are
//    folded into one file per page, so the browser can be told to run nothing
//    inline except the one-line starter script, which is named by its hash.
// 2. The security headers are written, as
//      out/_headers               read by Netlify and Cloudflare Pages by themselves
//      deploy/nginx-headers.conf  the same headers for nginx (see README.md)
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'out');
const files = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(out, join(e.parentPath, e.name)));
const pages = files.filter((f) => f.endsWith('.html'));
const sha = (s, enc) => createHash('sha256').update(s).digest(enc);

// data for moving between pages without a reload; this site is one page
for (const f of files) if (/(^|\/)(index|404)\.txt$/.test(f)) rmSync(join(out, f));

const SCRIPT = /<script\b([^>]*)>([\s\S]*?)<\/script>/g;
const isData = (attrs, body) => !/\bsrc=/.test(attrs) && /^\(?self\.__next_f\b/.test(body);
mkdirSync(join(out, '_next/static/data'), { recursive: true });

const allowed = new Set();
let folded = 0;
for (const f of pages) {
  let html = readFileSync(join(out, f), 'utf8');
  const data = [...html.matchAll(SCRIPT)].filter(([, a, b]) => isData(a, b));
  if (data.length) {
    const body = data.map((m) => m[2]).join(';\n');
    const name = `/_next/static/data/${sha(body, 'hex').slice(0, 16)}.js`;
    writeFileSync(join(out, name), body);
    // They sit together at the end of the page. The new script is a plain blocking
    // one, so the page still counts as loading until all of the data has arrived.
    const from = data[0].index;
    const last = data.at(-1);
    const to = last.index + last[0].length;
    const rest = html.slice(from, to).replace(SCRIPT, (all, a, b) => (isData(a, b) ? '' : all));
    if (rest.trim()) throw new Error(`${f}: something else sits between the page data scripts: ${rest.slice(0, 120)}`);
    html = `${html.slice(0, from)}<script src="${name}"></script>${html.slice(to)}`;
    writeFileSync(join(out, f), html);
    folded += data.length;
  }
  for (const [, attrs, body] of html.matchAll(SCRIPT)) {
    // data blocks such as JSON-LD are never run, so they need no permission
    if (/\bsrc=/.test(attrs) || /type="application\/(ld\+)?json"/.test(attrs)) continue;
    allowed.add(`'sha256-${sha(body, 'base64')}'`);
  }
  if (/\son[a-z]+="/i.test(html.replace(SCRIPT, ''))) throw new Error(`${f} has an inline event handler, which the policy blocks`);
}

const csp = [
  "default-src 'none'",
  `script-src 'self' ${[...allowed].sort().join(' ')}`,
  "style-src 'self'",
  "style-src-attr 'unsafe-inline'", // positions and sizes set on elements; no code can run from these
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');
// Cloudflare Pages ignores a longer line without saying so
if (csp.length > 1900) throw new Error(`The policy is ${csp.length} characters, too long for some hosts. Too many inline scripts?`);

const headers = {
  'Content-Security-Policy': csp,
  'Strict-Transport-Security': 'max-age=31536000',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'accelerometer=(), camera=(), geolocation=(), gyroscope=(), microphone=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
const forever = 'public, max-age=31536000, immutable';

writeFileSync(join(out, '_headers'), `/*\n${Object.entries(headers).map(([k, v]) => `  ${k}: ${v}`).join('\n')}\n\n/_next/static/*\n  Cache-Control: ${forever}\n`);
mkdirSync(join(root, 'deploy'), { recursive: true });
writeFileSync(
  join(root, 'deploy/nginx-headers.conf'),
  `# Written by tools/headers.mjs after every build. Copy it to the server together with out/.\n${Object.entries(headers).map(([k, v]) => `add_header ${k} "${v}" always;`).join('\n')}\n`,
);
console.log(`headers: ${pages.length} pages, ${folded} data scripts folded away, ${allowed.size} inline script allowed, policy ${csp.length} characters`);
