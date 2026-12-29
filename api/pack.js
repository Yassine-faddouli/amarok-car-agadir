// Hands the public site files to Cloudflare. Runs only on a protected preview, with a one-time token, for a few days. Never in production, no client data.
import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
const TOKEN = '8007f38bf5cf78c568bef851b1e43dffce726e92d6c7ad79d80fb70c546efec7', UNTIL = Date.parse('2027-01-08T00:00:00Z');
const sha = t => createHash('sha256').update(t).digest('hex'), ROOT = process.cwd();
const TYPE = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', xml: 'application/xml', ico: 'image/x-icon', webmanifest: 'application/manifest+json' };
const walk = (d, o = []) => { for (const f of readdirSync(join(ROOT, 'public', d))) { const p = d + '/' + f; statSync(join(ROOT, 'public', p)).isDirectory() ? walk(p, o) : o.push(p); } return o; };
const files = () => walk('').filter(p => !/^\/_(headers|redirects)$/.test(p)).map(p => { const b = readFileSync(join(ROOT, 'public', p)), e = extname(p).slice(1); return { p, b, type: TYPE[e] || 'application/octet-stream', size: b.length, hash: sha(b.toString('base64') + e).slice(0, 32) }; });

export default async function handler(req, res) {
  const q = req.query, t = Buffer.from(sha(String(q.t || '')));
  if (process.env.VERCEL_ENV === 'production' || Date.now() > UNTIL || !timingSafeEqual(t, Buffer.from(TOKEN))) return res.status(404).end();
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  const out = o => res.status(200).send(Buffer.from(JSON.stringify(o)).toString('base64')); // base64: nothing for the reader to escape
  if (q.get === 'list') return out({ files: files().map(({ b, ...f }) => f), headers: readFileSync(join(ROOT, 'public/_headers'), 'utf8'), redirects: readFileSync(join(ROOT, 'public/_redirects'), 'utf8'), commit: process.env.VERCEL_GIT_COMMIT_SHA });
  if (q.get === 'files') { const h = String(q.h).split(','); return out(Object.fromEntries(files().filter(f => h.includes(f.hash)).map(f => [f.hash, f.b.toString('base64')]))); }
  if (q.get === 'worker') return out({ code: readFileSync(join(ROOT, 'dist/worker.js'), 'utf8') });
  return res.status(400).end();
}
