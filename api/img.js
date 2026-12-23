import { getFile } from './_store.js';
// serves the owner's car photos from the private store
export default async function handler(req, res) {
  const k = String((req.query || {}).k || '');
  if (!/^cars\/[a-z0-9-]+\.(jpg|webp|png)$/.test(k)) return res.status(404).end();
  const r = await getFile(k);
  if (!r) return res.status(404).end();
  res.setHeader('Content-Type', r.blob.contentType || 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=31536000, s-maxage=31536000, immutable');
  const buf = Buffer.from(await new Response(r.stream).arrayBuffer());
  return res.status(200).send(buf);
}
