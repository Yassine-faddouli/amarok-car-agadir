// Admin login: the owner's own password (hashed, private blob) once he sets one, else the ADMIN_KEY env var.
// Forgotten password: a one-time link (30 min) sent to the owner's email.
import { timingSafeEqual, scryptSync, randomBytes, createHash, createHmac } from 'node:crypto';
import { readJSON, write } from './_store.js';

const P = 'secret/admin.json', R = 'secret/reset.json';
const eq = (a, b) => { a = Buffer.from(String(a)); b = Buffer.from(String(b)); return a.length === b.length && timingSafeEqual(a, b); };
const hashPw = (pw, salt) => scryptSync(String(pw), salt, 32).toString('hex');
const sha = t => createHash('sha256').update(String(t)).digest('hex');

let CACHE = null, AT = 0;
export async function account(fresh) {
  if (!fresh && AT && Date.now() - AT < 60000) return CACHE;
  CACHE = (await readJSON(P)) || {}; AT = Date.now(); return CACHE;
}
async function saveAccount(a) { await write(P, a); CACHE = a; AT = Date.now(); }

export const configured = async () => !!((await account()).hash || process.env.ADMIN_KEY);
const tidy = pw => String(pw ?? '').normalize('NFC').trim();
// the browser keeps a signed pass (30 days), never the password. A new password cancels every pass.
const DAYS = 30, sign = (a, exp) => createHmac('sha256', sha('amk-pass' + (a.hash || process.env.ADMIN_KEY || randomBytes(16)))).update(String(exp)).digest('hex');
export const newPass = async () => { const exp = Date.now() + DAYS * 864e5; return `s.${exp}.${sign(await account(true), exp)}`; };
const passOk = (a, k) => { const m = /^s\.(\d{13})\.([0-9a-f]{64})$/.exec(k); return !!m && +m[1] > Date.now() && eq(sign(a, m[1]), m[2]); };
const match = (a, k) => k.startsWith('s.') && passOk(a, k) || (a.hash && a.salt ? eq(hashPw(k, a.salt), a.hash) : !!process.env.ADMIN_KEY && eq(sha(k), sha(process.env.ADMIN_KEY)));
// the browser sends the password URL-encoded, so accents, Arabic letters and symbols travel safely in a header
export async function checkKey(h) {
  h = String(h || ''); if (!h || h.length > 1500) return false;
  let k = h; try { k = decodeURIComponent(h); } catch {}
  k = tidy(k);
  if (match(await account(), k)) return true;
  return Date.now() - AT > 1500 && match(await account(true), k); // changed a moment ago on another server?
}
export const pwOk = pw => typeof pw === 'string' && tidy(pw).length >= 8 && pw.length <= 120;
export async function setPassword(pw) {
  const a = { ...(await account(true)) };
  a.salt = randomBytes(16).toString('hex'); a.hash = hashPw(tidy(pw), a.salt); a.pwAt = new Date().toISOString();
  await saveAccount(a);
}
export const emailOk = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(String(e || '').trim());
export async function setEmail(e) { const a = { ...(await account(true)) }; a.email = String(e).trim().toLowerCase(); await saveAccount(a); return a.email; }

/* ---------- email: Resend (RESEND_API_KEY) or any SMTP box (SMTP_HOST / SMTP_USER / SMTP_PASS) ---------- */
export const mailerReady = () => !!(process.env.RESEND_API_KEY || (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS));
async function sendMail(to, subject, text, html) {
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + process.env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from, to: [to], subject, text, html }) });
    if (!r.ok) throw new Error('resend ' + r.status + ' ' + (await r.text()).slice(0, 200));
    return;
  }
  const nm = (await import('nodemailer')).default;
  const port = +(process.env.SMTP_PORT || 465);
  const t = nm.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
  await t.sendMail({ from, to, subject, text, html });
}

export async function startReset(email, origin, site) {
  const a = await account(true);
  if (!a.email || !eq(String(email || '').trim().toLowerCase(), a.email)) return false;
  const r = await readJSON(R);
  if (r && r.sentAt && Date.now() - Date.parse(r.sentAt) < 60000) return true; // one email per minute
  const tok = randomBytes(24).toString('hex');
  await write(R, { h: sha(tok), exp: Date.now() + 30 * 60000, sentAt: new Date().toISOString() });
  const link = `${origin}/admin?reset=${tok}`;
  await sendMail(a.email, `${site} : nouveau mot de passe`,
    `Bonjour,\n\nPour choisir un nouveau mot de passe pour l’espace admin ${site}, ouvrez ce lien (valable 30 minutes) :\n${link}\n\nSi vous n’avez rien demandé, ignorez cet email : votre mot de passe actuel reste valable.`,
    `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#222"><p>Bonjour,</p><p>Pour choisir un nouveau mot de passe pour l’espace admin <b>${site}</b>, cliquez sur le bouton ci-dessous. Le lien est valable 30 minutes.</p><p><a href="${link}" style="display:inline-block;background:#111;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none">Choisir un nouveau mot de passe</a></p><p style="color:#777;font-size:13px">Si vous n’avez rien demandé, ignorez cet email : votre mot de passe actuel reste valable.</p></div>`);
  return true;
}
export async function finishReset(tok, pw) {
  const r = await readJSON(R);
  if (!r || !r.h || Date.now() > r.exp || !eq(sha(tok), r.h)) return false;
  await setPassword(pw);
  await write(R, { used: new Date().toISOString() }); // link works once
  return true;
}
