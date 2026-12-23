// temporary: checks on a private preview that "write only if unchanged" really holds on Vercel Blob. Uses its own file, then deletes it.
import { put, get, del, BlobPreconditionFailedError } from '@vercel/blob';
const P = 'selftest/check.json', o = { access: 'private', contentType: 'application/json', addRandomSuffix: false };
const read = async () => { const r = await get(P, { access: 'private', useCache: false }); return r && { json: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag }; };
export default async function handler(req, res) {
  const out = {};
  try {
    await del(P); out.missing = await read();
    const a = await put(P, JSON.stringify({ n: 0 }), { ...o, allowOverwrite: false }); out.putEtag = a.etag;
    try { await put(P, '{}', { ...o, allowOverwrite: false }); out.secondCreate = 'ALLOWED'; } catch (e) { out.secondCreate = e.message.slice(0, 80); }
    const r = await read(); out.getEtag = r.etag;
    await put(P, JSON.stringify({ n: 0, b: 1 }), { ...o, allowOverwrite: true, ifMatch: r.etag }); out.freshWrite = 'ok';
    try { await put(P, JSON.stringify({ n: 99 }), { ...o, allowOverwrite: true, ifMatch: r.etag }); out.staleWrite = 'ALLOWED'; } catch (e) { out.staleWrite = (e instanceof BlobPreconditionFailedError ? 'refused' : 'other') + ' · ' + e.message.slice(0, 80); }
    let tries = 0; const t = Date.now();
    await Promise.all([...Array(6)].map(async () => { for (let i = 0; i < 12; i++) { const c = await read(); c.json.n++; tries++; try { await put(P, JSON.stringify(c.json), { ...o, allowOverwrite: true, ifMatch: c.etag }); return; } catch (e) { if (!(e instanceof BlobPreconditionFailedError)) throw e; await new Promise(k => setTimeout(k, 40 + Math.random() * 160 * (i + 1))); } } }));
    out.sixAtOnce = (await read()).json.n; out.tries = tries; out.ms = Date.now() - t;
  } catch (e) { out.error = e.name + ' ' + e.message; }
  try { await del(P); } catch {}
  res.setHeader('Cache-Control', 'no-store'); return res.status(200).json(out);
}
