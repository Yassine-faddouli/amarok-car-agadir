import { randomBytes, createHash } from 'node:crypto';
import { who } from './auth.js';
import { OPTS, TIERS } from './fleet.js';
import { newest, older, PAGE, tiersOf, optsOf, readJSON, db, mutate, forget, Stop, cleanCar, STATUSES, HARD, clean, isoOk, hmOk, REF, newRef, log, phone, putFile, delFile, freeUnits, rentalDays, price, settle, open, manzaOn, manzaKey, setManzaKey, testManzaKey, casaNow } from './store.js';

// The answer to every action: settings, cars, blocked dates and bookings (see newest). The bookings are passed on as they are stored,
// without opening them one by one: with thousands of them the page stays fast.
const send = (res, list, o) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); return res.status(200).send(`{"bookings":[${list.join()}],${JSON.stringify(o).slice(1)}`); };
async function answer(res, d, more, ref) {
  const [k, { list, v, total }] = await Promise.all([manzaKey(), newest(ref)]);
  const o = { v, total, next: PAGE, settings: d.settings, rates: { tiers: tiersOf(d.settings), opts: OPTS.map(o => ({ id: o.id, once: !!o.once, v: (optsOf(d.settings).find(x => x.id === o.id) || { v: null }).v })), exT: !d.settings.tiers, exO: !d.settings.opts }, fleet: [...d.fleet].sort((a, b) => a.order - b.order), blocks: d.blocks, statuses: STATUSES, today: casaNow(),
    manza: !!k, manzaInfo: k ? { end: k.slice(-4), live: !k.startsWith('sk_test'), env: false } : null, ...more };
  return send(res, list, o);
}
const bad = (error, code = 400, more = {}) => { throw new Stop(code, { error, ...more }); };
const taken = c => c.units > 1 ? `Vos ${c.units} ${c.name} sont déjà prises ou bloquées sur ces dates.` : c.units ? `Votre ${c.name} est déjà prise ou bloquée sur ces dates.` : `Aucune ${c.name} n’est en service pour le moment.`;
const sellable = c => c.visible && c.units > 0 && c.day;
const carOf = (d, id) => d.fleet.find(c => c.id === id) || bad('Voiture introuvable.', 404);
const bkOf = (d, ref) => d.bookings.find(b => b.ref === clean(ref, 20)) || bad('Réservation introuvable.', 404);
// dates + times from a form
function period(x) {
  const q = { from: isoOk(x.from), to: isoOk(x.to), h1: hmOk(x.h1) || '10:00', h2: hmOk(x.h2) || '10:00' };
  q.days = rentalDays(q.from, q.to, q.h1, q.h2);
  if (!q.from || !q.to) bad('Dates incorrectes.');
  if (!q.days) bad('Le retour doit être après le départ.');
  if (q.days > 366) bad('Une réservation dure un an au maximum.');
  return q;
}
const amount = v => { if (v === '' || v == null) return null; const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < 0 || n > 1e7) bad('Montant incorrect.'); return n || null; };
const tel = v => phone('', v) || clean(v, 30);

const OPS = {
  async settings(d, b) {
    const x = b.settings || {}, n = d.settings;
    if (x.showFleet !== undefined) n.showFleet = !!x.showFleet;
    if (x.showFleet === false) n.payOnline = false; // card payment needs the owner's prices
    if (x.payOnline !== undefined) n.payOnline = !!x.payOnline;
    if (x.opts) { n.opts = {}; for (const o of OPTS) { const v = x.opts[o.id]; if (v === null || v === '' || v === undefined) n.opts[o.id] = null; else { const k = Math.round(Number(v)); if (!(k >= 0 && k <= 20000)) bad('Prix d’option incorrect.'); n.opts[o.id] = k; } } }
    if (x.tiers) { const p = x.tiers.slice(0, TIERS.length - 1).map(Number); if (p.length !== TIERS.length - 1 || p.some(v => !(v >= 0 && v <= 80))) bad('Remise incorrecte : un pourcentage entre 0 et 80.'); if (p.some((v, i) => i && v < p[i - 1])) bad('Une location plus longue ne peut pas avoir une remise plus petite.'); n.tiers = TIERS.map(([d], i) => [d, i ? Math.round(100 - p[i - 1]) / 100 : 1]); }
    if (n.payOnline && !n.showFleet) bad('Activez d’abord vos prix et votre stock : le paiement en a besoin.');
    if (n.showFleet && !d.fleet.some(sellable)) bad('Ajoutez au moins une voiture visible, avec un prix et 1 unité ou plus, avant d’activer.');
  },
  car(d, b) {
    const c = b.car || {}, i = d.fleet.findIndex(x => x.id === c.id);
    if (i >= 0) { d.fleet[i] = cleanCar(c, d.fleet[i]); return { id: c.id }; }
    if (c.id) bad('Voiture introuvable.', 404);
    const n = cleanCar({ ...c, order: d.fleet.length }), base = n.id; let k = 2;
    while (d.fleet.some(x => x.id === n.id)) n.id = base + '-' + k++;
    d.fleet.push(n); return { id: n.id };
  },
  carDel(d, b) { const c = carOf(d, b.id); d.fleet = d.fleet.filter(x => x !== c); d.blocks = d.blocks.filter(x => x.carId !== c.id); return { file: c.img }; },
  carOrder(d, b) { const ids = Array.isArray(b.ids) ? b.ids : []; d.fleet.forEach(c => { const k = ids.indexOf(c.id); c.order = k < 0 ? 999 : k; }); },
  photo(d, b) { const c = carOf(d, b.id), file = c.img; c.img = b.path; return { file, id: c.id }; },
  booking(d, b) {
    const k = bkOf(d, b.ref);
    if (b.edit) { // dates, car, client
      const x = b.edit, q = period(x), car = x.carId === k.carId ? d.fleet.find(c => c.id === k.carId) : carOf(d, x.carId), name = clean(x.name, 80);
      if (!name) bad('Nom du client requis.');
      const moved = x.carId !== k.carId || ['from', 'to', 'h1', 'h2'].some(p => q[p] !== k[p]);
      if (car && moved && !b.force && !['terminée', 'annulée'].includes(k.status) && freeUnits(d, car, q, k.ref, true) < 1) bad(taken(car) + ' Enregistrer quand même ?', 409, { conflict: true });
      if (tel(x.tel) !== k.tel) delete k.telOk; // another number: the code no longer proves anything
      Object.assign(k, q, { name, tel: tel(x.tel), wa: k.wa && k.wa !== k.tel ? k.wa : tel(x.tel) }, car ? { carId: car.id, carName: car.name } : {});
      if (moved) log(k, k.status, b.by + ' · dates ou voiture modifiées');
    }
    if (b.status && STATUSES.includes(b.status) && b.status !== k.status) {
      const car = d.fleet.find(c => c.id === k.carId);
      if (HARD.includes(b.status) && !HARD.includes(k.status) && car && !b.force && freeUnits(d, car, k, k.ref, true) < 1) bad(taken(car) + ' Confirmer quand même ?', 409, { conflict: true });
      k.status = b.status; if (b.status !== 'annulée') { k.unpaid = false; k.paidLate = false; }
      log(k, b.status, b.by);
    }
    if (b.seen) k.paidLate = false; // "payée après annulation" dealt with
    if (b.adminNote !== undefined) k.adminNote = clean(b.adminNote, 600);
    if (b.total !== undefined) { const v = amount(b.total), s = n => n == null ? 'aucun' : n + ' DH'; if (v !== (k.total ?? null)) log(k, k.status, `${b.by} · montant ${s(k.total)} → ${s(v)}`); k.total = v; }
  },
  bookingDel(d, b) { const k = bkOf(d, b.ref); if (!['terminée', 'annulée'].includes(k.status)) bad('Annulez d’abord cette réservation.'); d.bookings = d.bookings.filter(x => x !== k); },
  bookingNew(d, b) {
    const x = b.booking || {}, q = period(x), name = clean(x.name, 80); if (!x.carId) bad('Choisissez une voiture.'); const car = carOf(d, x.carId);
    if (!name) bad('Nom du client requis.');
    if (!b.force && freeUnits(d, car, q, '', true) < 1) bad(taken(car) + ' Enregistrer quand même ?', 409, { conflict: true });
    const n = { ref: newRef(d, x.tel), createdAt: new Date().toISOString(), channel: 'agence', live: true, lang: 'fr', status: HARD.includes(x.status) ? x.status : 'confirmée', carId: car.id, carName: car.name, ...q,
      city: clean(x.city, 40), name, tel: tel(x.tel), wa: tel(x.tel), mail: '', note: '', adminNote: clean(x.note, 600), total: amount(x.total) ?? price(car, q.days, tiersOf(d.settings)), deposit: car.deposit, history: [] };
    log(n, n.status, b.by + ' · réservation manuelle'); d.bookings.push(n); return { ref: n.ref };
  },
  block(d, b) {
    const x = b.block || {}, car = carOf(d, x.carId), from = isoOk(x.from), to = isoOk(x.to || x.from);
    if (!from || !to || to < from) bad('Dates incorrectes.');
    const n = Math.min(Math.max(parseInt(x.units) || 1, 1), Math.max(car.units, 1)); // over a rented car: he is asked first
    if (!b.force && car.units && freeUnits(d, car, { from, to, h1: '00:00', h2: '23:59' }, '', true) < n) bad(`${car.name} est déjà louée ou bloquée sur une partie de ces dates. Bloquer quand même ?`, 409, { conflict: true });
    d.blocks.push({ id: randomBytes(4).toString('hex'), carId: car.id, from, to, units: n, note: clean(x.note, 120), at: new Date().toISOString(), ...(b.by === 'admin' ? {} : { by: b.by }) });
  },
  blockDel(d, b) { d.blocks = d.blocks.filter(x => x.id !== b.id); }
};

// what someone of the team may do. Everything else (prices, cars, photos, site settings, Manza, deleting a booking) belongs to the owner
const TEAM = new Set(['booking', 'bookingNew', 'block', 'blockDel']);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const me = await who(req.headers['x-admin-key']); if (!me) return res.status(401).json({ error: 'auth' });
    const mine = me.owner ? { me: { owner: true } } : { me: { owner: false, name: me.name }, manzaInfo: null };

    if (req.method === 'GET' && req.query.old) { const from = Math.min(Math.max(parseInt(req.query.old) || 0, 0), 1e6), list = await older(from); return send(res, list, { next: list.length < PAGE ? null : from + PAGE }); }
    if (req.method === 'GET') return await answer(res, await settle(await db(), open), mine);
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    const b = req.body || {}; b.by = me.owner ? 'admin' : me.name; // written in the booking's history
    if (!me.owner && (b.manzaKey !== undefined || !TEAM.has(b.op))) bad('Cette action est réservée au propriétaire.', 403);

    if (b.manzaKey !== undefined) {
      const ow = await readJSON('owner'), owner = !!ow && !!req.headers['x-owner-key'] && createHash('sha256').update('amk-owner:' + req.headers['x-owner-key']).digest('hex') === ow.h; // Aura's key, kept as a fingerprint
      const cur = await manzaKey(true), test = cur && cur.startsWith('sk_test'); // a test key can be replaced by the real one
      if (cur && !owner && !test) bad('Le paiement est déjà connecté et verrouillé. Pour toute modification, contactez Aura Acquisition.', 409);
      const key = clean(b.manzaKey, 400).replace(/[\s"'«»“”]/g, '');
      if (!key) { await setManzaKey(null); return await answer(res, (await mutate(d => { d.settings.payOnline = false; })).d, mine); }
      if (/^pk_/.test(key)) bad('Ceci est la clé publique (pk_). Copiez la clé secrète : elle commence par sk_live_.');
      if (!/^sk_[A-Za-z0-9_-]{12,}$/.test(key)) bad('Cette clé ne ressemble pas à une clé Manza. Copiez-la en entier : elle commence par sk_live_.');
      const t = await testManzaKey(key, req.origin);
      if (!t.ok) {
        const no = t.status === 401 || t.status === 403;
        bad(({
          entity_inactive: 'Votre compte Manza n’est pas encore activé. Terminez son activation dans Manza, puis collez la clé à nouveau.',
          entity_restricted: 'Manza a mis votre compte en pause. Écrivez à leur support, puis collez la clé à nouveau.',
          ip_not_allowed: 'Cette clé est limitée à certaines adresses IP. Dans Manza, videz la liste d’adresses IP de la clé, puis collez-la à nouveau.',
          forbidden_error: 'Manza n’a pas encore activé cet accès sur votre compte. Demandez-leur d’activer le paiement par carte sur votre site (« checkout sessions »), puis collez la clé à nouveau.'
        }[t.type] || (t.status === 429 ? 'Trop d’essais en peu de temps. Attendez une minute, puis réessayez.' : !no && ['net', 'accounts', 'read'].includes(t.step) ? 'Manza ne répond pas' + (t.status ? ' (' + t.status + ')' : '') + '. Réessayez dans un instant.' : {
          accounts: t.status === 401 ? 'Manza ne reconnaît pas cette clé : copiez-la en entier.' : 'Il manque la permission Comptes (lecture). Créez une nouvelle clé avec cette permission.',
          none: 'Aucun compte en dirhams (MAD) avec cette clé. Vérifiez que votre compte Manza est bien ouvert.',
          closed: 'Votre compte en dirhams n’est pas encore ouvert chez Manza. Attendez son ouverture, puis collez la clé à nouveau.',
          write: no ? 'Il manque la permission Sessions de paiement (écriture). Créez une nouvelle clé avec cette permission.' : 'Manza refuse de créer une page de paiement (' + t.status + '). Demandez à Manza si le paiement par carte est activé sur votre compte.',
          read: 'Il manque la permission Sessions de paiement (lecture). Créez une nouvelle clé avec cette permission.' }[t.step])) + ' Rien n’a été enregistré.');
      }
      await setManzaKey(key);
      // a real key puts card payment on the site by itself, with the prices and the stock it needs. A test key never does.
      if (key.startsWith('sk_test')) return await answer(res, await db(), mine);
      return await answer(res, (await mutate(d => { if (d.fleet.some(sellable)) d.settings.showFleet = d.settings.payOnline = true; })).d, mine);
    }

    const op = OPS[b.op]; if (!op || !Object.hasOwn(OPS, b.op)) return res.status(400).json({ error: 'op' });
    const one = { refs: [clean(b.ref, 20)] }; // the open bookings and the one he is working on, even an old one
    if (b.op === 'settings' && b.settings && b.settings.payOnline && !(await manzaOn())) bad('Connectez d’abord Manza (onglet Paiement) pour activer le paiement en ligne.');
    if (b.op === 'photo') {
      const m = /^data:(image\/(jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(b.data || '')); if (!m) bad('Cette image n’est pas valide. Utilisez un JPG ou un PNG.');
      if (m[3].length > 4e6) bad('Image trop lourde (3 Mo max).');
      carOf(await db(), b.id);
      b.path = `cars/${clean(b.id, 70)}-${Date.now().toString(36)}.${m[2] === 'jpeg' ? 'jpg' : m[2]}`; await putFile(b.path, m[3], m[1]);
    }
    if (b.op === 'booking' && b.status === 'annulée' && !b.force) { // did he pay in the meantime?
      const d = await db(0, one), k = bkOf(d, b.ref);
      if (k.status === 'paiement en cours' && k.sessionId && (await settle(d, x => x.ref === k.ref)).bookings.find(x => x.ref === k.ref).status === 'payée') bad('Ce client vient de payer par carte. Annuler quand même ?', 409, { conflict: true });
    }
    const { d, out } = await mutate(x => op(x, b), one);
    if (out && out.file) await delFile(out.file);
    return await answer(res, d, { ...mine, done: out ? { id: out.id, ref: out.ref } : null }, one.refs[0]);
  } catch (e) {
    if (e instanceof Stop) return res.status(e.code).json(e.body);
    console.error(e); forget(); return res.status(500).json({ error: 'Le serveur n’a pas répondu. Rien n’a été perdu : réessayez.' });
  }
}
