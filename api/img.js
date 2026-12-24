import { getFile, db, tooMany, hit, ip } from './_store.js';
// serves the owner's car photos from the private store
export default async function handler(req, res) {
  const k = String((req.query || {}).k || '');
  if (!/^cars\/[a-z0-9-]+\.(jpg|webp|png)$/.test(k)) return res.status(404).end();
  // only photos of the fleet are read from the storage, and made-up names are cut off after 30
  const lk = 'im' + ip(req); if (tooMany(lk, 30, 6e5)) return res.status(404).end();
  const d = await db(6e4).catch(() => null);
  if (d && !d.fleet.some(c => c.img === k)) { hit(lk); return res.status(404).end(); }
  const r = await getFile(k);
  if (!r) return res.status(404).end();
  res.setHeader('Content-Type', r.blob.contentType || 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  const buf = Buffer.from(await new Response(r.stream).arrayBuffer());
  return res.status(200).send(buf);
}
