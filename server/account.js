import { env } from 'cloudflare:workers';
import { who, staff, account, login, setPassword, proofOk, setEmail, emailOk, mailerReady, startReset, finishReset } from './auth.js';
import { limited, forgive, ip } from './store.js';
const SITE = 'Amarok Car', SLOW = 'Trop d’essais. Réessayez dans 10 minutes.';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const b = req.body || {}, key = req.headers['x-admin-key'];
  try {
    // public: what the login form needs, then sign in / forgotten password
    if (req.method === 'GET' && !key) { const a = await account(); return res.status(200).json({ ready: !!a.hash, salt: a.salt || '', code: await staff.salt() }); }
    if (b.op === 'login') { // 10 tries per 10 minutes and 40 per day for one visitor, given back when the password is right
      const k = ['lg' + ip(req), 'ld' + ip(req)];
      if (await limited(k[0], 10, 600) || await limited(k[1], 40, 86400)) return res.status(429).json({ error: SLOW });
      const pass = await login(b.proof) || await staff.login(b.code); // the owner's password, or a personal code
      if (!pass) return res.status(401).json({ error: b.code ? 'Ce code n’est plus valable. Demandez-en un nouveau au propriétaire.' : 'Mot de passe ou code incorrect.' });
      await forgive(...k); return res.status(200).json({ pass });
    }
    if (['forgot', 'reset'].includes(b.op) && await limited('pw' + ip(req), 8, 600)) return res.status(429).json({ error: SLOW });
    if (b.op === 'forgot') {
      if (!mailerReady()) return res.status(503).json({ error: 'La récupération par email n’est pas encore activée. Contactez Aura Acquisition.' });
      await startReset(b.email, (env.SITE_URL || 'https://' + req.headers.host).replace(/\/$/, ''), SITE);
      return res.status(200).json({ ok: true }); // same answer whether the email matches or not
    }
    if (b.op === 'reset') {
      if (!proofOk(b.salt, b.proof)) return res.status(400).json({ error: 'Le mot de passe doit faire au moins 8 caractères.' });
      const pass = await finishReset(String(b.token || ''), b.salt, b.proof);
      return pass ? res.status(200).json({ ok: true, pass }) : res.status(400).json({ error: 'Ce lien a expiré ou a déjà servi. Refaites une demande.' });
    }
    // signed in
    const me = await who(key); if (!me) return res.status(401).json({ error: 'Votre session a expiré. Reconnectez-vous.' });
    if (!me.owner) return res.status(403).json({ error: 'Cette action est réservée au propriétaire.' });
    const t = await staff.manage(b); if (t) return res.status(t[0]).json(t[1]);
    if (req.method === 'GET') { const a = await account(); return res.status(200).json({ email: a.email || '', custom: !!a.hash && !a.demo, mailer: mailerReady() }); }
    if (b.op === 'password') {
      if (!proofOk(b.salt, b.proof)) return res.status(400).json({ error: 'Le mot de passe doit faire au moins 8 caractères.' });
      return res.status(200).json({ ok: true, pass: await setPassword(b.salt, b.proof) });
    }
    if (b.op === 'email') {
      if (!emailOk(b.email)) return res.status(400).json({ error: 'Adresse email non valide.' });
      return res.status(200).json({ email: await setEmail(b.email) });
    }
    return res.status(400).json({ error: 'op' });
  } catch (e) { console.error(e); return res.status(500).json({ error: 'Erreur serveur. Réessayez.' }); }
}
