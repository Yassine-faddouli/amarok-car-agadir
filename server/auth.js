// Admin login. The browser turns the password into a proof (scrypt with the salt below, see admin.html) and sends only that;
// the server keeps a SHA-256 of the proof. Neither the password nor the proof is ever stored.
// Forgotten password: a one-time link (30 min) sent to the owner's email.
import { env } from 'cloudflare:workers';
import { timingSafeEqual, randomBytes, createHash, createHmac } from 'node:crypto';
import { readJSON, write } from './store.js';
import { team } from './team.js';

const eq = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && timingSafeEqual(a, b); };
const sha = t => createHash('sha256').update(String(t)).digest('hex');
const lock = proof => sha('amk:' + proof);

export const account = async () => (await readJSON('admin')) || {};
const saveAccount = a => write('admin', a);

// the browser keeps a signed pass (30 days). A new password cancels every pass.
const DAYS = 30, sign = (a, exp) => createHmac('sha256', sha('amk-pass' + a.hash)).update(String(exp)).digest('hex');
const pass = a => { const exp = Date.now() + DAYS * 864e5; return `s.${exp}.${sign(a, exp)}`; };
export async function checkPass(k) {
  const m = /^s\.(\d{13})\.([0-9a-f]{64})$/.exec(String(k || '')); if (!m || +m[1] < Date.now()) return false;
  const a = await account(); return !!a.hash && eq(sign(a, m[1]), m[2]);
}
// who is signed in: { owner: true }, { id, name } for someone of the team, or null
export const staff = team({ db: () => env.DB });
export const who = async k => await checkPass(k) ? { owner: true } : staff.who(k);
export const proofOk = (salt, proof) => /^[0-9a-f]{32}$/.test(salt || '') && /^[0-9a-f]{64}$/.test(proof || '');
export async function login(proof) { const a = await account(); return a.hash && /^[0-9a-f]{64}$/.test(proof || '') && eq(lock(proof), a.hash) ? pass(a) : ''; }
export async function setPassword(salt, proof) {
  const a = { ...(await account()), salt, hash: lock(proof), pwAt: new Date().toISOString() }; delete a.demo;
  await saveAccount(a); return pass(a);
}
export const emailOk = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(String(e || '').trim());
export async function setEmail(e) { const a = await account(); a.email = String(e).trim().toLowerCase(); await saveAccount(a); return a.email; }

/* ---------- email through Resend (RESEND_API_KEY + MAIL_FROM) ---------- */
export const mailerReady = () => !!(env.RESEND_API_KEY && env.MAIL_FROM);
async function sendMail(to, subject, text, html) {
  const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text, html }), signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error('resend ' + r.status + ' ' + (await r.text()).slice(0, 200));
}

export async function startReset(email, origin, site) {
  const a = await account();
  if (!a.email || !eq(String(email || '').trim().toLowerCase(), a.email)) return false;
  const r = await readJSON('reset');
  if (r && r.sentAt && Date.now() - Date.parse(r.sentAt) < 60000) return true; // one email per minute
  const tok = randomBytes(24).toString('hex');
  await write('reset', { h: sha(tok), exp: Date.now() + 30 * 60000, sentAt: new Date().toISOString() });
  const link = `${origin}/admin?reset=${tok}`;
  await sendMail(a.email, `${site} : nouveau mot de passe`,
    `Bonjour,\n\nPour choisir un nouveau mot de passe pour l’espace admin ${site}, ouvrez ce lien (valable 30 minutes) :\n${link}\n\nSi vous n’avez rien demandé, ignorez cet email : votre mot de passe actuel reste valable.`,
    `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222"><p>Bonjour,</p><p>Pour choisir un nouveau mot de passe pour l’espace admin <b>${site}</b>, cliquez sur le bouton ci-dessous. Le lien est valable 30 minutes.</p><p><a href="${link}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Choisir un nouveau mot de passe</a></p><p style="color:#777;font-size:13px">Si vous n’avez rien demandé, ignorez cet email : votre mot de passe actuel reste valable.</p></div>`);
  return true;
}
export async function finishReset(tok, salt, proof) {
  const r = await readJSON('reset');
  if (!r || !r.h || Date.now() > r.exp || !eq(sha(tok), r.h)) return '';
  await write('reset', { used: new Date().toISOString() }); // the link works once
  return setPassword(salt, proof);
}
