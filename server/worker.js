// Amarok Car on Cloudflare Workers. The pages are static files (public/); only /api/* runs this code.
import { env } from 'cloudflare:workers';
import admin from './admin.js';
import account from './account.js';
import booking from './booking.js';
import img from './img.js';
import pub from './public.js';
import verif from './verif.js';

const API = { admin, account, booking, img, public: pub, verif };
const SAFE = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'strict-origin-when-cross-origin', 'Strict-Transport-Security': 'max-age=63072000' };
const json = (o, status) => new Response(JSON.stringify(o), { status, headers: { ...SAFE, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

export default {
  async fetch(request) {
    const url = new URL(request.url), name = /^\/api\/([a-z]+)\/?$/.exec(url.pathname)?.[1];
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!name || !Object.hasOwn(API, name)) return json({ error: 'notfound' }, 404);

    const headers = Object.fromEntries(request.headers);
    headers['x-real-ip'] = (env.TEST_IP && (headers['x-t'] || 't' + Math.random())) || headers['cf-connecting-ip'] || ''; // never what the visitor claims (TEST_IP: local tests only)
    let body = {};
    if (request.method === 'POST') {
      if (+(headers['content-length'] || 0) > 6e6) return json({ error: 'Fichier trop lourd.' }, 413);
      try { body = JSON.parse(await request.text()); } catch { return json({ error: 'json' }, 400); }
      if (!body || typeof body !== 'object') body = {};
    }
    const req = { method: request.method, headers, body, query: Object.fromEntries(url.searchParams), origin: url.origin };
    let status = 200; const h = new Headers(SAFE);
    return await new Promise((done, fail) => {
      const end = b => { done(new Response(request.method === 'HEAD' ? null : b ?? null, { status, headers: h })); return res; };
      const res = { status(c) { status = c; return res; }, setHeader(k, v) { h.set(k, v); return res; }, json(o) { h.set('Content-Type', 'application/json; charset=utf-8'); return end(JSON.stringify(o)); }, send: end, end };
      Promise.resolve(API[name](req, res)).catch(fail);
    }).catch(e => { console.error(e); return json({ error: 'server' }, 500); });
  }
};
