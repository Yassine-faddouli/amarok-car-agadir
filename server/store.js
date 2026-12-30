import { env, waitUntil } from 'cloudflare:workers';
import { randomBytes, createHash } from 'node:crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';
import { SEED_CARS, DEPOSIT, TIERS, OPTS, FAR } from './fleet.js'; // generated from assets/data.js: one source for cars, prices and options

import { alerts } from './alerts.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const q = (sql, ...a) => { const s = env.DB.prepare(sql); return a.length ? s.bind(...a) : s; };

/* ---------- small records (login, Manza key) and photos ---------- */
export async function readJSON(k) { const r = await q('SELECT v FROM kv WHERE k = ?', k).first(); return r ? JSON.parse(r.v) : null; }
export const write = (k, o) => q('INSERT INTO kv (k, v) VALUES (?1, ?2) ON CONFLICT (k) DO UPDATE SET v = ?2', k, JSON.stringify(o)).run();
const PIECE = 9e5; // characters per row (a multiple of 4): D1 takes 2 MB per value at most
export async function putFile(p, b64, type) {
  const a = [q('DELETE FROM files WHERE p = ?', p)];
  for (let i = 0; i * PIECE < b64.length; i++) a.push(q('INSERT INTO files (p, n, type, b) VALUES (?, ?, ?, ?)', p, i, type, b64.slice(i * PIECE, (i + 1) * PIECE)));
  await env.DB.batch(a);
}
export async function getFile(p) {
  const { results: r } = await q('SELECT type, b FROM files WHERE p = ? ORDER BY n', p).all();
  return r.length ? { type: r[0].type, body: Buffer.concat(r.map(x => Buffer.from(x.b, 'base64'))) } : null;
}
export async function delFile(p) { try { await q('DELETE FROM files WHERE p = ?', p).run(); } catch (e) { console.error(e); } }
// text only; a half emoji left by the cut is removed (it made the admin page crash)
export const clean = (v, n = 200) => String(v === null || typeof v === 'object' ? '' : v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n).replace(/\p{Cs}/gu, '');
export const isoOk = v => { const s = String(v || ''); if (!/^20\d{2}-\d{2}-\d{2}$/.test(s)) return ''; const d = new Date(s + 'T12:00:00Z'); return !isNaN(d) && d.toISOString().slice(0, 10) === s ? s : ''; };
export const hmOk = v => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : '';
export class Stop extends Error { constructor(code, body) { super(body.error || 'stop'); this.code = code; this.body = body; } }

/* ---------- the site's data ----------
   settings + fleet + blocked dates in one record, one row per booking. Every change is "write only if nobody changed anything
   since I read it" (table ver), so two clients can never take the same last car and no change is lost. */
export const DEFAULT_SETTINGS = { showFleet: false, payOnline: false, holdPendingH: 48, holdCardMin: 30 };
let MEM = null, MEM_AT = 0;
const shape = d => ({ ...d, settings: { ...DEFAULT_SETTINGS, ...(d.settings || {}) }, fleet: Array.isArray(d.fleet) ? d.fleet : SEED.map(c => ({ ...c })), blocks: d.blocks || [] });
const over = b => ['terminée', 'annulée'].includes(b.status) ? 0 : 1;
// only what can still matter: open bookings, the last 8 days, and the ones asked for
async function load({ refs = [] } = {}) {
  const list = q(`SELECT ref, data FROM bookings WHERE active = 1 OR created > ? ${refs.length ? `OR ref IN (${refs.map(() => '?').join()})` : ''} ORDER BY created, rowid`, new Date(Date.now() - 8 * 864e5).toISOString(), ...refs);
  const [v, s, b] = await env.DB.batch([q('SELECT n FROM ver WHERE id = 1'), q("SELECT v FROM kv WHERE k = 'state'"), list]);
  const raw = s.results.length ? s.results[0].v : '{}', d = shape(JSON.parse(raw)); d.bookings = b.results.map(x => JSON.parse(x.data));
  return { d, n: v.results[0].n, raw, had: new Map(b.results.map(x => [x.ref, x.data])) };
}
export async function db(maxAge = 0, opt = {}) {
  if (!opt.refs && MEM && Date.now() - MEM_AT < maxAge) return MEM;
  const { d } = await load(opt); if (!opt.refs) { MEM = d; MEM_AT = Date.now(); } return d;
}
// The bookings for the owner's page, newest first, as stored (JSON text), without the visitor's tag.
// Each answer carries every open booking, the newest PAGE ones and the one he just changed; the page asks for the older ones by itself.
export const PAGE = 400;
const untag = r => r.map(x => x.data.replace(/,"tag":"[0-9a-f]*"/, ''));
export async function newest(ref = '') {
  const [v, c, l] = await env.DB.batch([q('SELECT n FROM ver WHERE id = 1'), q('SELECT count(*) n FROM bookings'),
    q(`SELECT data FROM bookings WHERE active = 1 OR ref = ? OR ref IN (SELECT ref FROM bookings ORDER BY created DESC, rowid LIMIT ${PAGE}) ORDER BY created DESC, rowid`, ref)]);
  return { list: untag(l.results), v: v.results[0].n, total: c.results[0].n };
}
export const older = async from => untag((await q(`SELECT data FROM bookings ORDER BY created DESC, rowid LIMIT ${PAGE} OFFSET ?`, from).all()).results);
export const siteSettings = async () => shape(await readJSON('state') || {}).settings;
export async function mutate(fn, opt = {}) {
  for (let i = 0; i < 6; i++) { // 50 queries per request at most on the free plan
    const { d, n, raw, had } = await load(opt), out = await fn(d), w = [], seen = new Set();
    const { bookings, ...rest } = d, state = JSON.stringify(rest);
    if (state !== raw) w.push(q("INSERT INTO kv (k, v) VALUES ('state', ?1) ON CONFLICT (k) DO UPDATE SET v = ?1", state));
    for (const b of bookings) {
      const s = JSON.stringify(b); seen.add(b.ref);
      if (!had.has(b.ref)) w.push(q('INSERT INTO bookings (ref, created, active, data) VALUES (?, ?, ?, ?)', b.ref, b.createdAt || '', over(b), s));
      else if (had.get(b.ref) !== s) w.push(q('UPDATE bookings SET active = ?, data = ? WHERE ref = ?', over(b), s, b.ref));
    }
    for (const r of had.keys()) if (!seen.has(r)) w.push(q('DELETE FROM bookings WHERE ref = ?', r));
    if (!w.length) return { d, out };
    // someone wrote in between: n becomes NULL, which the table refuses, and the whole batch is cancelled
    try { await env.DB.batch([q('UPDATE ver SET n = CASE WHEN n = ? THEN n + 1 ELSE NULL END WHERE id = 1', n), ...w]); MEM = null; return { d, out }; }
    catch (e) { if (!/NOT NULL|UNIQUE/i.test(e.message || '')) throw e; await sleep(20 + Math.random() * 120 * (i + 1)); }
  }
  throw new Stop(503, { error: 'Beaucoup de demandes en même temps. Réessayez.' });
}
export const forget = () => { MEM = null; };

/* ---------- fleet ---------- */
// The 24 models of the site, 1 unit each. Prices are the example prices (ex:true) until the owner saves his own.
const FUEL = { petrol: 'essence', diesel: 'diesel', phev: 'hybride' };
export const CATS = ['eco', 'city', 'suv', 'family', 'van', 'premium'];
export const SEED = SEED_CARS.map((c, i) => ({ id: c.id, name: c.name, brand: '', cat: c.cat, seats: c.seats, doors: c.doors, bags: c.bags, gear: c.gear, fuel: FUEL[c.fuel] || '', units: 1, day: c.day, week: null, month: null, deposit: DEPOSIT[c.cat] || null, img: '', visible: true, order: i, builtin: true, ex: true }));
const PRICE = { day: 'prix par jour', week: 'prix par semaine', month: 'prix par mois', deposit: 'caution' };
function money(c, cur, k) {
  if (c[k] === undefined) return cur[k] ?? null;
  if (c[k] === null || c[k] === '') return null;
  const n = Math.round(Number(c[k]));
  if (!Number.isFinite(n) || n < 1 || n > 1e6) throw new Stop(400, { error: `Le ${PRICE[k]} n’est pas correct.`.replace('Le caution', 'La caution').replace('caution n’est pas correct', 'caution n’est pas correcte') });
  return n;
}
export function cleanCar(c, cur = {}) {
  const id = cur.id || clean(c.id || c.name, 60).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'voiture';
  const n = {
    ...cur, id,
    name: clean(c.name ?? cur.name, 60) || 'Voiture', brand: clean(c.brand ?? cur.brand, 40),
    cat: CATS.includes(c.cat) ? c.cat : (cur.cat || 'eco'),
    bags: Math.min(Math.max(parseInt(c.bags ?? cur.bags ?? 2) || 0, 0), 20),
    seats: Math.min(Math.max(parseInt(c.seats ?? cur.seats) || 5, 1), 9), doors: Math.min(Math.max(parseInt(c.doors ?? cur.doors) || 5, 2), 5),
    gear: (c.gear ?? cur.gear) === 'auto' ? 'auto' : (c.gear ?? cur.gear) === 'man' ? 'man' : '',
    fuel: ['diesel', 'essence', 'hybride', 'electrique'].includes(c.fuel ?? cur.fuel) ? (c.fuel ?? cur.fuel) : '',
    units: Math.min(Math.max((parseInt(c.units ?? cur.units) || 0) + (parseInt(c.du) || 0), 0), 99),
    day: money(c, cur, 'day'), week: money(c, cur, 'week'), month: money(c, cur, 'month'), deposit: money(c, cur, 'deposit'),
    visible: c.visible !== undefined ? !!c.visible : (cur.visible ?? true),
    order: Number.isFinite(+c.order) ? +c.order : (cur.order ?? 999), img: cur.img || '', builtin: !!cur.builtin
  };
  n.ex = !!cur.ex && n.day === cur.day && c.exOk !== true; // "example price" stays until the price changes or the owner says it is his
  return n;
}

/* ---------- bookings ---------- */
export const STATUSES = ['paiement en cours', 'en attente', 'confirmée', 'payée', 'en location', 'terminée', 'annulée'];
export const HARD = ['confirmée', 'payée', 'en location'];
export const REF = /^AMK-(\d{4}-[A-Z0-9]{4}|[A-Z0-9]{5,8})$/; // AMK-5678-K7PQ (5678 = end of the client's number), or the older AMK-X7K2PQ
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const last4 = tel => (String(tel || '').replace(/\D/g, '').match(/\d{4}$/) || [''])[0];
export const refFits = (ref, tel) => REF.test(ref) && (!/^AMK-\d{4}-/.test(ref) || ref.slice(4, 8) === last4(tel));
export const newRef = (d, tel) => { const e = last4(tel); let r; do r = 'AMK-' + (e && e + '-') + [...randomBytes(e ? 4 : 6)].map(b => ALPH[b % ALPH.length]).join(''); while (d && d.bookings.some(b => b.ref === r)); return r; };
export const log = (b, status, by) => { b.history = [...(b.history || []), { at: new Date().toISOString(), status, by }].slice(-40); };
export const phone = (cc, v) => { const p = parsePhoneNumberFromString((clean(cc, 6) + clean(v, 30)).replace(/[^\d+]/g, '').replace(/^00/, '+'), 'MA'); return p && p.isValid() ? p.number : null; };

/* ---------- time & availability ---------- */
export function casaNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value; return `${g('year')}-${g('month')}-${g('day')}`;
}
// the clock on the wall in Agadir, on the same scale as at() below
export function casaMs() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value; return Date.parse(`${g('year')}-${g('month')}-${g('day')}T${g('hour')}:${g('minute')}:00Z`);
}
const at = (d, h) => Date.parse(`${d}T${hmOk(h) || '10:00'}:00Z`);
// rental days, same rule as the site: each started 24 h counts as a day. 0 = the return is not after the pickup.
export function rentalDays(from, to, h1, h2) {
  if (!isoOk(from) || !isoOk(to)) return 0;
  const a = at(from, h1), z = at(to, h2); return z > a ? Math.ceil((z - a) / 864e5) : 0;
}
// does this booking keep a car busy?
export function holds(b, s, now = Date.now()) {
  if (!b.carId || !isoOk(b.from) || !isoOk(b.to)) return false;
  if (HARD.includes(b.status)) return true;
  const age = now - Date.parse(b.createdAt);
  // a card payment keeps the car until Manza answers that it was not paid (see settle), one day at most
  if (b.status === 'paiement en cours') return age < (b.sessionId ? 1440 : (s.holdCardMin || 30)) * 6e4;
  if (b.status === 'en attente') return !b.long && !b.soft && age < (s.holdPendingH || 48) * 36e5;
  return false;
}
// Until when a booking keeps its car. A car that should be back but is still marked "en location" is not on the parking:
// it stays busy for the next 24 hours, again and again until « Voiture rendue » (after a week it was surely forgotten).
const LATE = 7 * 864e5;
function backAt(b, now) {
  const z = Math.max(at(b.to, b.h2), at(b.from, b.h1) + 36e5);
  return b.status === 'en location' && now > z && now - z < LATE ? now + 864e5 : z;
}
// units still free over the whole period, to the hour (a car back at 18:00 cannot leave at 09:00 the same day)
// firm: only what is really booked (the owner's own actions). A simple request does not take a car away from him.
export function freeUnits(d, car, q, except, firm) {
  const A = at(q.from, q.h1), Z = Math.max(at(q.to, q.h2), A + 36e5), now = casaMs(), ev = [];
  const add = (a, z, n) => { a = Math.max(a, A); z = Math.min(z, Z); if (z > a) ev.push([a, n], [z, -n]); };
  for (const b of d.bookings) if (b.carId === car.id && b.ref !== except && !(firm && b.status === 'en attente') && holds(b, d.settings)) add(at(b.from, b.h1), backAt(b, now), 1);
  for (const k of d.blocks) if (k.carId === car.id && isoOk(k.from) && isoOk(k.to)) add(at(k.from, '00:00'), at(k.to, '00:00') + 864e5, Math.max(1, k.units || 1));
  ev.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let n = 0, max = 0; for (const e of ev) max = Math.max(max, n += e[1]);
  return Math.max(0, (car.units || 0) - max);
}
// Same rule as the site (assets/app.js priceOf): own week/month price if set, else day price with the duration discount.
// A shorter stay never costs more than the next step (6 days ≤ 7 days, 29 days ≤ 30 days).
function flat(car, n, T) {
  if (n >= 30 && car.month) return Math.round(car.month * n / 30);
  if (n >= 7 && car.week) return Math.round(car.week * n / 7);
  if (!car.day) return null;
  let f = 1; for (const [d, x] of T) if (n >= d) f = x;
  return Math.round(car.day * f / 5) * 5 * n;
}
// his own discounts and option prices (admin, « Flotte & prix »); the examples from data.js until he saves them
export const tiersOf = s => s.tiers || TIERS;
export const optsOf = s => OPTS.map(o => { const v = s.opts && o.id in s.opts ? s.opts[o.id] : o.free ? 0 : o.once || o.day; return { id: o.id, once: !!o.once, v }; }).filter(o => o.v !== null);
export function price(car, n, T = TIERS) {
  if (!car || !n) return null;
  const a = [n, ...T.map(t => t[0]).filter(d => d > n)].map(d => flat(car, d, T)).filter(Boolean); return a.length ? Math.min(...a) : null;
}
export const far = b => FAR.includes(b.city) || FAR.includes(b.ret); // delivery outside Agadir: price on request, so no card payment online
export const cleanOpts = a => (Array.isArray(a) ? OPTS.filter(o => a.includes(o.id)).map(o => o.id) : []);
export const optsTotal = (ids, n, s = {}) => optsOf(s).filter(o => ids.includes(o.id)).reduce((t, o) => t + (o.once ? o.v : o.v * n), 0);

/* ---------- limits per visitor (kept in the database, the same everywhere) ---------- */
// one home or phone has a whole block of IPv6 addresses: its first half counts as one visitor
export const net = a => { if (!a.includes(':')) return a; const [h, t] = a.split('::'), l = h ? h.split(':') : [], r = t ? t.split(':') : []; return [...l, ...(t === undefined ? [] : Array(Math.max(0, 8 - l.length - r.length)).fill('0')), ...r].slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':'); };
export const ip = req => net(String(req.headers['x-real-ip'] || '').trim()) || 'x';
const now = () => Math.floor(Date.now() / 1000);
// one more try: true when there were already max of them in the last sec seconds
export async function limited(key, max, sec) {
  const t = now(); if (Math.random() < .03) waitUntil(q('DELETE FROM rl WHERE exp < ?', t).run().catch(() => {}));
  const r = await q('INSERT INTO rl (k, n, exp) VALUES (?1, 1, ?2) ON CONFLICT (k) DO UPDATE SET n = CASE WHEN exp <= ?3 THEN 1 ELSE n + 1 END, exp = CASE WHEN exp <= ?3 THEN ?2 ELSE exp END RETURNING n', key, t + sec, t).first();
  return r.n > max;
}
export async function tooMany(key, max) { const r = await q('SELECT n FROM rl WHERE k = ? AND exp > ?', key, now()).first(); return !!r && r.n >= max; }
export const hit = (key, sec) => limited(key, 1e9, sec);
export const forgive = (...keys) => env.DB.batch(keys.map(k => q('DELETE FROM rl WHERE k = ?', k)));
export const ipTag = req => createHash('sha256').update('amk' + ip(req)).digest('hex').slice(0, 10);

/* ---------- Manza (same flow as Amarok Spa) ---------- */
const SITE = () => env.SITE_URL || 'https://amarok-car-agadir.aura-acquisition.workers.dev'; // who signs the alerts
const MZ = () => (env.MANZA_BASE_URL || 'https://ma.manza.finance').replace(/\/$/, '');
let KEY = null, KEY_AT = 0;
export async function manzaKey(fresh) {
  if (!fresh && KEY && Date.now() - KEY_AT < 60000) return KEY; // "no key" is never remembered: connecting works at once everywhere
  const c = await readJSON('manza'); KEY = c && c.key || null; KEY_AT = Date.now(); return KEY;
}
export async function setManzaKey(key) { await write('manza', { key: key || null, at: new Date().toISOString() }); KEY = key || null; KEY_AT = Date.now(); ACC = null; }
export const manzaOn = async () => !!(await manzaKey());
const isOpen = a => !a.status || a.status === 'open';
const inMAD = j => { const l = (Array.isArray(j) ? j : j.data || j.accounts || j.items || []).filter(a => (a.currency_code || a.currency || '').toUpperCase() === 'MAD'); return l.find(isOpen) || l[0]; }; // prices are charged in dirhams, on an account that is open
const why = async r => { const t = await r.text().catch(() => ''); console.error('manza test', r.status, t.slice(0, 300)); try { return JSON.parse(t).error.type || ''; } catch { return ''; } }; // Manza names the reason of a refusal
// Tries the key for real before it is kept: finds the dirham account, opens a card page nobody will pay, reads it back. The site switches payment on right after.
export async function testManzaKey(key, origin) {
  const go = (method, p, body) => fetch(MZ() + '/api/' + p, { method, headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(9000) });
  try {
    const r = await go('GET', 'accounts'); if (!r.ok) return { step: 'accounts', status: r.status, type: await why(r) };
    const a = inMAD(await r.json().catch(() => ({}))); if (!a || !isOpen(a)) return { step: a ? 'closed' : 'none', status: 200 };
    const w = await go('POST', 'checkout_sessions', { account_id: a.id, amount: '10.00', success_url: origin + '/merci?ref=TEST&session_id={CHECKOUT_SESSION_ID}', cancel_url: origin + '/', description: 'Test de connexion du site – ne pas payer', metadata: { ref: 'TEST' } });
    if (!w.ok) return { step: 'write', status: w.status, type: await why(w) };
    const s = await w.json().catch(() => ({})); if (!s.id || !s.url) return { step: 'write', status: 200 };
    const g = await go('GET', 'checkout_sessions/' + encodeURIComponent(s.id));
    return g.ok ? { ok: true } : { step: 'read', status: g.status, type: await why(g) };
  } catch (e) { console.error(e); return { step: 'net', status: 0 }; }
}
async function mz(method, p, body) {
  const key = await manzaKey();
  const r = await fetch(MZ() + '/' + p, { method, headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(9000) }); // Manza too slow: the client keeps his booking and pays at pickup
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {}
  if (!r.ok) { const e = new Error('manza ' + r.status + ' ' + t.slice(0, 300)); e.status = r.status; throw e; }
  return j;
}
// the account is found from the key itself, so the owner has nothing else to enter
let ACC = null, ACC_KEY = null;
async function accountId() {
  const key = await manzaKey(); if (ACC && ACC_KEY === key) return ACC;
  const j = await mz('GET', 'api/accounts');
  const a = inMAD(j);
  if (!a) throw new Error('manza: no account');
  ACC = a.id; ACC_KEY = key; return ACC;
}
// the account was closed or replaced in Manza since we looked: look again once
async function onAccount(go) { try { return await go(await accountId()); } catch (e) { if (e.status !== 422) throw e; ACC = null; return await go(await accountId()); } }
export async function createCheckout(b, origin) {
  const s = await onAccount(account_id => mz('POST', 'api/checkout_sessions', {
    account_id, amount: Number(b.total).toFixed(2),
    success_url: `${origin}/merci?ref=${b.ref}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/merci?ref=${b.ref}&annule=1`,
    description: `Location ${b.carName} – ${b.days} j – ${b.from} au ${b.to} – réf. ${b.ref}`.slice(0, 250),
    customer_name: b.name, metadata: { ref: b.ref, car: b.carId, from: b.from, to: b.to }
  }));
  if (!s.id || !s.url) throw new Error('manza: no card page');
  return { id: s.id, url: s.url };
}
export async function checkoutPaid(id) {
  const s = await mz('GET', 'api/checkout_sessions/' + encodeURIComponent(id));
  const paid = ['clearing', 'complete', 'completed', 'paid', 'succeeded', 'settled'].includes(String(s.status)) || !!s.completed_at || !!(s.transaction && /^(succeeded|successful|success|paid|completed?|cleared|clearing|settled)$/i.test(s.transaction.status || ''));
  return { paid, status: s.status, card: s.transaction && s.transaction.card_last_four ? `${s.transaction.card_brand || 'Carte'} •••• ${s.transaction.card_last_four}` : '' };
}
/* ---------- phone alerts for the owner ---------- */
export const ring = alerts({ db: () => env.DB, any: () => !!env.PUSH_TEST });
const when = (d, h) => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) + (h ? ' ' + h : '');
// after the answer to the client, so nobody waits for it
export function tell(b, site, kind = b.status === 'payée' ? 'paid' : 'new') {
  const head = { new: 'Nouvelle demande', paid: 'Réservation payée', late: 'Payée après annulation' }[kind];
  waitUntil(ring.tell(b.ref + ':' + kind, { t: head + ' : ' + (b.carName || 'voiture au choix'), g: b.ref,
    b: `${b.name}, ${when(b.from, b.h1)} → ${b.long ? b.long + ' mois' : when(b.to, b.h2)}${b.total ? '. ' + b.total + ' DH' : ''}${kind === 'late' ? '. Remboursez ce client ou remettez sa réservation.' : b.telOk === false ? '. Numéro non vérifié.' : ''}` }, site));
}
// Ask Manza about card bookings: paid ones become "payée", the ones left unpaid free the car.
// Someone can still pay after we freed it: then the booking comes back if the car is free, or the owner gets an alert (paidLate).
export function applyPay(d, r) {
  const b = d.bookings.find(x => x.ref === r.ref); if (!b || b.paidAt) return;
  if (r.paid) {
    b.paidAt = new Date().toISOString(); b.card = r.card;
    if (b.status === 'annulée') {
      const car = d.fleet.find(c => c.id === b.carId);
      if (!b.unpaid || !car || freeUnits(d, car, b, b.ref) < 1) { b.paidLate = true; log(b, 'annulée', 'Manza · payée après annulation'); return; }
    }
    if (['annulée', 'paiement en cours', 'en attente', 'confirmée'].includes(b.status)) b.status = 'payée';
    b.unpaid = false; log(b, b.status, 'Manza');
  } else if (b.status === 'paiement en cours' && r.free) { b.status = 'annulée'; b.unpaid = true; log(b, 'annulée', r.by || 'paiement non abouti'); }
}
const old = (b, s) => Date.now() - Date.parse(b.createdAt) > (s.holdCardMin || 30) * 6e4;
export async function settle(d, pick, freeNow, by) {
  const s = d.settings, todo = d.bookings.filter(b => b.sessionId && !b.paidAt && pick(b)).slice(-20);
  if (!todo.length || !(await manzaOn())) return d;
  // "processing": the bank is still answering, so the car stays kept
  const res = (await Promise.all(todo.map(async b => { try { const c = await checkoutPaid(b.sessionId); return { ref: b.ref, by, free: (freeNow || old(b, s)) && c.status !== 'processing', ...c }; } catch (e) { console.error(e); return null; } })))
    .filter(r => r && (r.paid || (r.free && todo.find(b => b.ref === r.ref).status === 'paiement en cours')));
  if (!res.length) return d;
  const { d: n, out } = await mutate(x => { const had = new Set(x.bookings.filter(b => b.paidAt).map(b => b.ref)); res.forEach(r => applyPay(x, r)); return x.bookings.filter(b => b.paidAt && !had.has(b.ref)); }, { refs: res.map(r => r.ref) });
  for (const b of out) tell(b, SITE(), b.paidLate ? 'late' : 'paid');
  return n;
}
export const late = s => b => b.status === 'paiement en cours' && old(b, s); // public pages: only the ones about to free a car
export const open = b => b.status === 'paiement en cours' || (b.status === 'annulée' && Date.now() - Date.parse(b.createdAt) < 7 * 864e5); // admin: also late payers
