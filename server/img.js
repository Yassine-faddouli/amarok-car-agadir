import { getFile, tooMany, hit, ip } from './store.js';
// serves the owner's car photos. A photo never changes: a new one gets a new name.
export default async function handler(req, res) {
  const k = String((req.query || {}).k || '');
  if (!/^cars\/[a-z0-9-]+\.(jpg|webp|png)$/.test(k)) return res.status(404).end();
  const lk = 'im' + ip(req); if (await tooMany(lk, 30)) return res.status(404).end(); // made-up names are cut off after 30
  const f = await getFile(k); if (!f) { await hit(lk, 600); return res.status(404).end(); }
  res.setHeader('Content-Type', f.type); res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  return res.status(200).send(f.body);
}
