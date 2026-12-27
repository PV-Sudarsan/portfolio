// Shows the finished site in out/ exactly as a real host would, security headers included: npm start
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.pdf': 'application/pdf', '.xml': 'application/xml', '.txt': 'text/plain' };
const packed = /html|javascript|css|svg|xml|plain/;

/** Starts the server and returns { url, close }. Port 0 picks a free one. Only this machine can open it, unless host names another of its addresses. */
export async function serve(out, port = 0, host = '127.0.0.1') {
  const rules = [];
  for (const line of readFileSync(join(out, '_headers'), 'utf8').split('\n')) {
    const t = line.trim();
    if (/^\S/.test(line)) rules.push({ path: t, set: [] });
    else if (t) rules.at(-1).set.push([t.slice(0, t.indexOf(': ')), t.slice(t.indexOf(': ') + 2)]);
  }
  const server = createServer((q, r) => {
    let p = '/';
    try {
      p = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    } catch {
      return r.writeHead(400).end();
    }
    let f = resolve(join(out, p));
    if (f !== out && !f.startsWith(out + '/')) return r.writeHead(403).end();
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, 'index.html');
    const ok = existsSync(f);
    if (!ok) f = join(out, '404.html');
    for (const rule of rules) if (rule.path.endsWith('*') ? p.startsWith(rule.path.slice(0, -1)) : p === rule.path) for (const [k, v] of rule.set) r.setHeader(k, v);
    const type = mime[extname(f)] ?? 'application/octet-stream';
    r.setHeader('content-type', type);
    const body = readFileSync(f);
    if (packed.test(type)) r.setHeader('content-encoding', 'gzip').writeHead(ok ? 200 : 404).end(gzipSync(body));
    else r.writeHead(ok ? 200 : 404).end(body);
  });
  await new Promise((done, fail) => server.once('error', fail).listen(port, host, done));
  return { url: `http://${host}:${server.address().port}/`, close: () => server.close() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = resolve(dirname(fileURLToPath(import.meta.url)), '../out');
  if (!existsSync(join(out, '_headers'))) {
    console.error('Build the site first: npm run build');
    process.exit(1);
  }
  const { url } = await serve(out, Number(process.env.PORT ?? 4173), process.env.HOST || undefined);
  console.log(`The finished site: ${url}   (Ctrl+C stops it)`);
}
