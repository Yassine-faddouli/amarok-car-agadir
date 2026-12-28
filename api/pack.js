// Moves the site and its data from Vercel to Cloudflare. Runs only on a protected preview, with a one-time token, for a few days. Never in production.
import { createHash, scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { get, list } from '@vercel/blob';
const TOKEN = '754cc87ac7505f2df80e185ff45742ad49d8551ab8fd5249684dae09088e2a3b', UNTIL = Date.parse('2027-01-08T00:00:00Z');
const sha = t => createHash('sha256').update(t).digest('hex'), ROOT = process.cwd();
const TYPE = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', xml: 'application/xml', ico: 'image/x-icon' };
const walk = (d, o = []) => { for (const f of readdirSync(join(ROOT, 'public', d))) { const p = d + '/' + f; statSync(join(ROOT, 'public', p)).isDirectory() ? walk(p, o) : o.push(p); } return o; };
const files = () => walk('').filter(p => !/^\/_(headers|redirects)$/.test(p)).map(p => { const b = readFileSync(join(ROOT, 'public', p)), e = extname(p).slice(1); return { p, b, type: TYPE[e] || 'application/octet-stream', size: b.length, hash: sha(b.toString('base64') + e).slice(0, 32) }; });
async function blob(p) { const r = await get(p, { access: 'private', useCache: false }); if (!r || r.statusCode !== 200) return null; return { type: r.blob.contentType, body: Buffer.from(await new Response(r.stream).arrayBuffer()) }; }
const j = async p => { const r = await blob(p).catch(e => { if (/not.?found/i.test(e.name + e.message)) return null; throw e; }); return r && JSON.parse(r.body.toString()); };

export default async function handler(req, res) {
  const q = req.query, t = Buffer.from(sha(String(q.t || '')));
  if (process.env.VERCEL_ENV === 'production' || Date.now() > UNTIL || !timingSafeEqual(t, Buffer.from(TOKEN))) return res.status(404).end();
  res.setHeader('Cache-Control', 'no-store'); res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  const out = o => res.status(200).send(Buffer.from(JSON.stringify(o)).toString('base64')); // base64: nothing for the reader to escape
  if (q.get === 'list') return out({ files: files().map(({ b, ...f }) => f), headers: readFileSync(join(ROOT, 'public/_headers'), 'utf8'), redirects: readFileSync(join(ROOT, 'public/_redirects'), 'utf8'), commit: process.env.VERCEL_GIT_COMMIT_SHA });
  if (q.get === 'files') { const h = String(q.h).split(','); return out(Object.fromEntries(files().filter(f => h.includes(f.hash)).map(f => [f.hash, f.b.toString('base64')]))); }
  if (q.get === 'worker') return out({ code: readFileSync(join(ROOT, 'dist/worker.js'), 'utf8') });
  if (q.get === 'names') { const a = []; let c, m = true; while (m) { const p = await list({ cursor: c, limit: 1000 }); a.push(...p.blobs.map(b => ({ p: b.pathname, size: b.size, at: b.uploadedAt }))); c = p.cursor; m = p.hasMore; } return out(a); }
  if (q.get === 'photo') { const r = await blob(String(q.p)); return r ? out({ type: r.type, b64: r.body.toString('base64') }) : res.status(404).end(); }
  if (q.get === 'data') {
    const state = await j('db/state.json'), a = await j('secret/admin.json') || {}, z = await j('secret/manza.json');
    const lock = proof => sha('amk:' + proof), adm = {};
    if (a.hash && a.salt) Object.assign(adm, { salt: a.salt, hash: lock(a.hash), pwAt: a.pwAt }); // same scrypt, so the same password keeps working
    else if (process.env.ADMIN_KEY) { const salt = randomBytes(16).toString('hex'); Object.assign(adm, { salt, hash: lock(scryptSync(process.env.ADMIN_KEY.normalize('NFC').trim(), salt, 32).toString('hex')), demo: true }); }
    if (a.email) adm.email = a.email;
    return out({ state, admin: adm, manza: z && z.key ? z : null, owner: process.env.OWNER_KEY ? { h: sha('amk-owner:' + process.env.OWNER_KEY) } : null, env: { mail: !!(process.env.RESEND_API_KEY || process.env.SMTP_HOST), manzaEnv: !!process.env.MANZA_API_KEY } });
  }
  return res.status(400).end();
}
