// /api/alert: the owner or someone of the team switches the alerts of his phone on or off (signed in only)
import { who } from './auth.js';
import { ring } from './store.js';
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).json({ error: 'method' });
  try {
    const me = await who(req.headers['x-admin-key']); if (!me) return res.status(401).json({ error: 'auth' });
    const [code, o] = await ring.page(req.method, req.body || {}, req.origin, { t: 'Alertes activées', b: 'Vous serez prévenu ici à chaque nouvelle réservation.', g: 'hello' }, me.id);
    return res.status(code).json(o);
  } catch (e) { console.error(e); return res.status(500).json({ error: 'Le serveur n’a pas répondu. Réessayez.' }); }
}
