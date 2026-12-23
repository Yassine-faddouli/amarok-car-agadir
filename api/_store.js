import { put, get, list, del } from '@vercel/blob';
import { SEED_CARS, DEPOSIT, TIERS, OPTS } from './_fleet.js'; // generated from assets/data.js: one source for cars, prices and options

/* ---------- blob helpers (private store) ---------- */
async function readJSON(p) {
  try { const r = await get(p, { access: 'private', useCache: false }); return r && r.statusCode === 200 ? JSON.parse(await new Response(r.stream).text()) : null; } catch { return null; }
}
const write = (p, o) => put(p, JSON.stringify(o), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
export const putFile = (p, buf, type) => put(p, buf, { access: 'private', contentType: type, addRandomSuffix: false, allowOverwrite: true });
export async function getFile(p) { try { const r = await get(p, { access: 'private' }); return r && r.statusCode === 200 ? r : null; } catch { return null; } }
export async function delFile(p) { try { await del(p); } catch {} }
export const clean = (v, n = 200) => String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
export const isoOk = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '';
export const hmOk = v => /^\d{2}:\d{2}$/.test(String(v || '')) ? String(v) : '';

/* ---------- settings: everything OFF by default ---------- */
export const DEFAULT_SETTINGS = { showFleet: false, payOnline: false, holdPendingH: 48, holdCardMin: 30 };
export async function getSettings() { return { ...DEFAULT_SETTINGS, ...(await readJSON('config/settings.json') || {}) }; }
export async function setSettings(s) { await write('config/settings.json', s); return s; }

/* ---------- fleet ---------- */
// The 24 models of the site, 1 unit each. Prices are the example prices (ex:true) until the owner saves his own.
const FUEL = { petrol: 'essence', diesel: 'diesel', phev: 'hybride' };
export const CATS = ['eco', 'city', 'suv', 'family', 'van', 'premium'];
export const SEED = SEED_CARS.map((c, i) => ({ id: c.id, name: c.name, brand: '', cat: c.cat, seats: c.seats, doors: c.doors, bags: c.bags, gear: c.gear, fuel: FUEL[c.fuel] || '', units: 1, day: c.day, week: null, month: null, deposit: DEPOSIT[c.cat] || null, img: '', visible: true, order: i, builtin: true, ex: true }));
export async function getFleet() { const f = await readJSON('fleet/cars-v2.json'); return Array.isArray(f) ? f : SEED.map(c => ({ ...c })); }
export async function setFleet(f) { await write('fleet/cars-v2.json', f); return f; }
const num = (v, max = 1e6) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(n, max) : null; };
export function cleanCar(c, cur = {}) {
  const id = cur.id || clean(c.id || c.name, 60).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'voiture';
  return {
    ...cur, id,
    name: clean(c.name ?? cur.name, 60) || 'Voiture', brand: clean(c.brand ?? cur.brand, 40),
    cat: CATS.includes(c.cat) ? c.cat : (cur.cat || 'eco'),
    bags: Math.min(Math.max(parseInt(c.bags ?? cur.bags) || 2, 0), 20),
    seats: Math.min(Math.max(parseInt(c.seats ?? cur.seats) || 5, 1), 9), doors: Math.min(Math.max(parseInt(c.doors ?? cur.doors) || 5, 2), 5),
    gear: (c.gear ?? cur.gear) === 'auto' ? 'auto' : (c.gear ?? cur.gear) === 'man' ? 'man' : '',
    fuel: ['diesel', 'essence', 'hybride', 'electrique'].includes(c.fuel ?? cur.fuel) ? (c.fuel ?? cur.fuel) : '',
    units: Math.min(Math.max(parseInt(c.units ?? cur.units) || 0, 0), 99),
    day: c.day !== undefined ? num(c.day) : cur.day ?? null, week: c.week !== undefined ? num(c.week) : cur.week ?? null,
    month: c.month !== undefined ? num(c.month) : cur.month ?? null, deposit: c.deposit !== undefined ? num(c.deposit) : cur.deposit ?? null,
    ex: c.day !== undefined ? false : !!cur.ex, visible: c.visible !== undefined ? !!c.visible : (cur.visible ?? true),
    order: Number.isFinite(+c.order) ? +c.order : (cur.order ?? 999), img: cur.img || '', builtin: !!cur.builtin
  };
}

/* ---------- bookings ---------- */
export const STATUSES = ['paiement en cours', 'en attente', 'confirmée', 'payée', 'en location', 'terminée', 'annulée'];
const bpath = ref => `bookings/${ref}.json`;
export async function saveBooking(b) { await write(bpath(b.ref), b); return b; }
export const loadBooking = ref => /^AMK-[A-Z0-9]{5,8}$/.test(String(ref || '')) ? readJSON(bpath(ref)) : Promise.resolve(null);
export async function allBookings() {
  const out = []; let cursor; let more = true;
  while (more) { const p = await list({ prefix: 'bookings/', cursor, limit: 1000 }); out.push(...p.blobs); cursor = p.cursor; more = p.hasMore; }
  const items = await Promise.all(out.map(x => readJSON(x.pathname)));
  return items.filter(Boolean).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
export async function getBlocks() { const b = await readJSON('fleet/blocks.json'); return Array.isArray(b) ? b : []; }
export async function setBlocks(b) { await write('fleet/blocks.json', b); return b; }

/* ---------- time & availability ---------- */
export function casaNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const g = t => p.find(x => x.type === t).value; return `${g('year')}-${g('month')}-${g('day')}`;
}
export function addDays(iso, n) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
export const dayList = (from, to) => { const o = []; for (let d = from; d < to && o.length < 400; d = addDays(d, 1)) o.push(d); return o; };
// rental days, same rule as the site: started 24 h counts as a day
export function rentalDays(from, to, h1 = '10:00', h2 = '10:00') {
  if (!isoOk(from) || !isoOk(to)) return 0;
  const a = Date.parse(`${from}T${hmOk(h1) || '10:00'}:00Z`), z = Date.parse(`${to}T${hmOk(h2) || '10:00'}:00Z`);
  return z > a ? Math.max(1, Math.ceil((z - a) / 864e5)) : 0;
}
// days the car is out: from pickup day up to (not incl.) return day, at least one day
export const occDays = (from, to) => { const d = dayList(from, to); return d.length ? d : (isoOk(from) ? [from] : []); };
export function holds(b, s, now = Date.now()) {
  if (!b.carId || !b.from || !b.to) return false;
  if (['confirmée', 'payée', 'en location'].includes(b.status)) return true;
  if (b.status === 'paiement en cours') return now - Date.parse(b.createdAt) < (s.holdCardMin || 30) * 6e4;
  if (b.status === 'en attente') return now - Date.parse(b.createdAt) < (s.holdPendingH || 48) * 36e5;
  return false;
}
// units used per car per day
export function usage(bookings, blocks, s, from, to, exceptRef) {
  const u = {}; const want = new Set(occDays(from, to));
  const add = (car, days, n) => { for (const d of days) if (want.has(d)) { u[car] ??= {}; u[car][d] = (u[car][d] || 0) + n; } };
  for (const b of bookings) if (b.ref !== exceptRef && holds(b, s)) add(b.carId, occDays(b.from, b.to), 1);
  for (const k of blocks) add(k.carId, occDays(k.from, addDays(k.to, 1)), Math.max(1, k.units || 1));
  return u;
}
export function freeUnits(car, u, from, to) {
  const days = occDays(from, to); let max = 0;
  for (const d of days) max = Math.max(max, (u[car.id] || {})[d] || 0);
  return Math.max(0, (car.units || 0) - max);
}
// Same rule as the site (assets/app.js perDay): own week/month price if set, else day price with the duration discount.
export function perDay(car, n) {
  if (!car || !n) return null;
  if (n >= 30 && car.month) return Math.round(car.month / 30);
  if (n >= 7 && car.week) return Math.round(car.week / 7);
  if (!car.day) return null;
  let f = 1; for (const [d, x] of TIERS) if (n >= d) f = x;
  return Math.round(car.day * f / 5) * 5;
}
export const price = (car, n) => { const p = perDay(car, n); return p ? p * n : null; };
export const cleanOpts = a => (Array.isArray(a) ? OPTS.filter(o => a.includes(o.id)).map(o => o.id) : []);
export const optsTotal = (ids, n) => OPTS.filter(o => ids.includes(o.id)).reduce((s, o) => s + (o.free ? 0 : o.once ? o.once : o.day * n), 0);

/* ---------- Manza (same flow as Amarok Spa) ---------- */
const MZ = () => (process.env.MANZA_BASE_URL || 'https://ma.manza.finance').replace(/\/$/, '');
let KEY = null, KEY_AT = 0;
export async function manzaKey(fresh) {
  if (process.env.MANZA_API_KEY) return process.env.MANZA_API_KEY;
  if (!fresh && KEY_AT && Date.now() - KEY_AT < 60000) return KEY;
  const c = await readJSON('secret/manza.json'); KEY = c && c.key || null; KEY_AT = Date.now(); return KEY;
}
export async function setManzaKey(key) { await write('secret/manza.json', { key: key || null, at: new Date().toISOString() }); KEY = key || null; KEY_AT = Date.now(); ACC = null; }
export const manzaFromEnv = () => !!process.env.MANZA_API_KEY;
export const manzaOn = async () => !!(await manzaKey());
export async function testManzaKey(key) {
  try {
    const r = await fetch(MZ() + '/api/accounts', { headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' } });
    if (!r.ok) return { ok: false, status: r.status };
    const j = await r.json().catch(() => ({})); const arr = Array.isArray(j) ? j : (j.data || j.accounts || j.items || []);
    return { ok: true, accounts: arr.length };
  } catch { return { ok: false, status: 0 }; }
}
async function mz(method, p, body) {
  const key = await manzaKey();
  const r = await fetch(MZ() + '/' + p, { method, headers: { Authorization: 'Bearer ' + key, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {}
  if (!r.ok) { const e = new Error('manza ' + r.status + ' ' + t.slice(0, 300)); e.status = r.status; throw e; }
  return j;
}
let ACC = null;
async function accountId() {
  if (process.env.MANZA_ACCOUNT_ID) return process.env.MANZA_ACCOUNT_ID;
  if (ACC) return ACC;
  const j = await mz('GET', 'api/accounts');
  const arr = Array.isArray(j) ? j : (j.data || j.accounts || j.items || []);
  const a = arr.find(x => (x.currency_code || x.currency || '').toUpperCase() === 'MAD') || arr[0];
  if (!a) throw new Error('manza: no account');
  ACC = a.id; return ACC;
}
export async function createCheckout(b, origin) {
  const s = await mz('POST', 'api/checkout_sessions', {
    account_id: await accountId(), amount: Number(b.total).toFixed(2),
    success_url: `${origin}/merci?ref=${b.ref}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/merci?ref=${b.ref}&annule=1`,
    description: `Location ${b.carName} – ${b.days} j – ${b.from} au ${b.to} – réf. ${b.ref}`.slice(0, 250),
    customer_name: b.name, metadata: { ref: b.ref, car: b.carId, from: b.from, to: b.to }
  });
  return { id: s.id, url: s.url };
}
export async function checkoutPaid(id) {
  const s = await mz('GET', 'api/checkout_sessions/' + encodeURIComponent(id));
  const paid = ['clearing', 'complete', 'completed', 'paid', 'succeeded', 'settled'].includes(String(s.status)) || !!s.completed_at || !!(s.transaction && /succe|paid|complete|clear|settl/i.test(s.transaction.status || ''));
  return { paid, status: s.status, card: s.transaction && s.transaction.card_last_four ? `${s.transaction.card_brand || 'Carte'} •••• ${s.transaction.card_last_four}` : '' };
}
export async function refreshPaid(bk) {
  if (!bk || !bk.sessionId || bk.status !== 'paiement en cours' || !(await manzaOn())) return false;
  try {
    const r = await checkoutPaid(bk.sessionId);
    if (r.paid) { bk.status = 'payée'; bk.paidAt = new Date().toISOString(); bk.card = r.card; bk.history.push({ at: bk.paidAt, status: 'payée', by: 'Manza' }); await saveBooking(bk); return true; }
  } catch (e) { console.error(e); }
  return false;
}
export const blobReady = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_MOCK_DIR);
