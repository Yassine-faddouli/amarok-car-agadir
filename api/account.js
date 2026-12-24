import { checkKey, newPass, account, setPassword, pwOk, setEmail, emailOk, mailerReady, startReset, finishReset } from './_auth.js';
import { tooMany, hit, ip, lockedOut, letIn } from './_store.js';
const SITE = 'Amarok Car';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const b = req.body || {};
  try {
    // public: forgotten password
    if (req.method === 'POST' && ['forgot', 'reset'].includes(b.op)) { const k = 'pw' + ip(req); if (tooMany(k, 8, 6e5)) return res.status(429).json({ error: 'Trop d’essais. Réessayez dans 10 minutes.' }); hit(k); }
    if (req.method === 'POST' && b.op === 'forgot') {
      if (!mailerReady()) return res.status(503).json({ error: 'La récupération par email n’est pas encore activée. Contactez Aura Acquisition.' });
      const origin = process.env.SITE_URL || 'https://' + (req.headers['x-forwarded-host'] || req.headers.host);
      await startReset(b.email, origin.replace(/\/$/, ''), SITE);
      return res.status(200).json({ ok: true }); // same answer whether the email matches or not
    }
    if (req.method === 'POST' && b.op === 'reset') {
      if (!pwOk(b.password)) return res.status(400).json({ error: 'Le mot de passe doit faire au moins 8 caractères.' });
      if (!(await finishReset(String(b.token || ''), b.password))) return res.status(400).json({ error: 'Ce lien a expiré ou a déjà servi. Refaites une demande.' });
      return res.status(200).json({ ok: true, pass: await newPass() });
    }
    // signed in
    if (!req.headers['x-admin-key']) return res.status(401).json({ error: 'auth' });
    if (lockedOut(req)) return res.status(429).json({ error: 'Trop d’essais. Réessayez dans 10 minutes.' });
    if (!(await checkKey(req.headers['x-admin-key']))) return res.status(401).json({ error: 'auth' });
    letIn(req);
    if (b.op === 'login') return res.status(200).json({ pass: await newPass() });
    if (req.method === 'GET') { const a = await account(true); return res.status(200).json({ email: a.email || '', custom: !!a.hash, mailer: mailerReady() }); }
    if (b.op === 'password') {
      if (!pwOk(b.password)) return res.status(400).json({ error: 'Le mot de passe doit faire au moins 8 caractères.' });
      await setPassword(b.password); return res.status(200).json({ ok: true, pass: await newPass() });
    }
    if (b.op === 'email') {
      if (!emailOk(b.email)) return res.status(400).json({ error: 'Adresse email non valide.' });
      return res.status(200).json({ email: await setEmail(b.email) });
    }
    return res.status(400).json({ error: 'op' });
  } catch (e) { console.error(e); return res.status(500).json({ error: 'Erreur serveur. Réessayez.' }); }
}
