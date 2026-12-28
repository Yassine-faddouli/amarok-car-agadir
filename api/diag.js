import { put, get, head, del } from '@vercel/blob';
export default async function handler(req, res) {
  if (process.env.VERCEL_ENV === 'production') return res.status(404).end();
  const out = {}, o = { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true };
  const info = async p => { const r = await get(p, { access: 'private', useCache: false }), n = (await new Response(r.stream).text()).length, h = await head(p); return { len: n, get: r.blob.etag, head: h.etag, enc: r.headers.get('content-encoding'), cache: r.headers.get('x-vercel-cache') }; };
  try {
    out.live = await info('db/state.json'); // read only, tags and size
    for (const size of [200, 8000]) {
      const p = `diag/t${size}.json`, body = JSON.stringify({ a: 'x'.repeat(size) }), w = await put(p, body, o), i = await info(p), t = {};
      const tryIt = async (k, tag) => { try { await put(p, body, { ...o, ifMatch: tag }); t[k] = 'ok'; } catch (e) { t[k] = e.name + ' ' + e.message.slice(0, 60); } };
      await tryIt('get', i.get); await tryIt('strip', i.get.replace(/^W\//, '')); await tryIt('head', i.head); await tryIt('wrong', '"nope"');
      out[size] = { put: w.etag, ...i, t }; await del(p);
    }
  } catch (e) { out.err = e.name + ': ' + e.message; }
  res.status(200).json(out);
}
