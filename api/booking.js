import { blobReady, db, mutate, Stop, clean, isoOk, hmOk, REF, newRef, log, phone, freeUnits, rentalDays, price, far, manzaOn, createCheckout, settle, late, casaNow, cleanOpts, optsTotal, tooMany, hit, ip, ipTag } from './_store.js';
import { DEPOSIT } from './_fleet.js';

const LANGS = ['fr', 'en', 'es', 'ar'];
const words = v => clean(v, 120).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
const pub = b => ({ ref: b.ref, status: b.status, unpaid: !!b.unpaid, late: !!b.paidLate, carName: b.carName, from: b.from, to: b.to, h1: b.h1, h2: b.h2, days: b.days, total: b.total, channel: b.channel, card: b.card || '', lang: b.lang });

async function create(req, res, b) {
  if (b.website) return res.status(200).json({ ref: 'AMK-OK' }); // honeypot
  const key = 'bk' + ip(req); if (tooMany(key, 12, 36e5)) throw new Stop(429, { error: 'many' });
  const fn = clean(b.fn, 40), ln = clean(b.ln, 40), tel = phone(b.cc, b.tel);
  if (!fn || !ln) throw new Stop(400, { error: 'name' });
  if (!tel) throw new Stop(400, { error: 'tel' });
  const from = isoOk(b.from), to = isoOk(b.to), h1 = hmOk(b.h1) || '10:00', h2 = hmOk(b.h2) || '10:00', days = rentalDays(from, to, h1, h2);
  if (!days || days > 366 || from < casaNow()) throw new Stop(400, { error: 'dates' });
  hit(key);
  let d = await db();
  const long = Math.min(Math.max(parseInt(b.long) || 0, 0), 12), card = !long && !!d.settings.showFleet && b.channel === 'carte';
  if (card && far({ city: clean(b.city, 40), ret: clean(b.ret, 40) })) throw new Stop(400, { error: 'nopay' });
  if (card && !(d.settings.payOnline && await manzaOn())) throw new Stop(400, { error: 'nopay' });
  // the same client starts again after leaving the card page: his own unpaid attempt must not block him
  const mine = x => x.tel === tel && x.status === 'paiement en cours' && x.sessionId;
  if (d.bookings.some(mine)) d = await settle(d, mine, true, 'remplacée par une nouvelle demande');
  // same car, card page left unpaid for too long: ask Manza, then free it (or keep it if it was paid)
  if (d.settings.showFleet) { const l = late(d.settings); d = await settle(d, x => x.carId === b.car && l(x)); }
  const opts = cleanOpts(b.opts), tag = ipTag(req);
  const shown = Math.round(Number(b.shown)); // amount the client saw while the live fleet is off, for information only

  const { out: bk } = await mutate(d => {
    const s = d.settings, live = !!s.showFleet && !long, car = d.fleet.find(c => c.id === b.car);
    if (card && !(live && s.payOnline)) throw new Stop(400, { error: 'nopay' });
    // same client, same car, same dates sent twice: the new request replaces the old one
    for (const x of d.bookings) if (x.status === 'en attente' && x.tel === tel && x.from === from && x.to === to && x.carId === (car ? car.id : '')) { x.status = 'annulée'; log(x, 'annulée', 'remplacée par une nouvelle demande du client'); }
    const wait = d.bookings.filter(x => ['en attente', 'paiement en cours'].includes(x.status) && Date.now() - Date.parse(x.createdAt) < 864e5);
    if (wait.filter(x => x.tel === tel).length >= 4 || wait.filter(x => x.tag === tag).length >= 8) throw new Stop(429, { error: 'many' });
    if (live) {
      if (!car || !car.visible || !car.day) throw new Stop(409, { error: 'full' });
      if (freeUnits(d, car, { from, to, h1, h2 }) < 1) throw new Stop(409, { error: 'full' });
    }
    const base = live ? price(car, days) : null;
    const n = {
      ref: REF.test(b.ref || '') && !d.bookings.some(x => x.ref === b.ref) ? b.ref : newRef(d), createdAt: new Date().toISOString(), lang: LANGS.includes(b.lang) ? b.lang : 'fr', channel: card ? 'carte' : 'whatsapp', live,
      status: card ? 'paiement en cours' : 'en attente',
      carId: car ? car.id : '', carName: car ? car.name : clean(b.carName || (b.car === 'other' ? 'Autre modèle' : 'Peu importe'), 60),
      from, to, h1, h2, days, city: clean(b.city, 40), ret: clean(b.ret, 40), flight: clean(b.fl, 30), addr: clean(b.addr, 160), age: b.age === '21' ? '21-25' : '', nat: clean(b.nat, 40), born: /^(19|20)\d{2}-\d{2}-\d{2}$/.test(b.bd || '') ? b.bd : '', long,
      name: (fn + ' ' + ln).trim(), tel, wa: b.same === false ? (phone(b.cc2, b.wa) || '') : tel, mail: clean(b.mail, 120), note: clean(b.note, 600),
      opts, total: live ? base + optsTotal(opts, days) : (shown > 0 && shown < 1e6 ? shown : null), deposit: live ? car.deposit ?? DEPOSIT[car.cat] : null, tag, history: []
    };
    log(n, n.status, 'client · ' + (long ? 'longue durée' : card ? 'carte' : 'WhatsApp'));
    d.bookings.push(n); return n;
  });
  if (!card) return res.status(200).json({ ref: bk.ref, total: bk.total });

  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const origin = (req.headers['x-forwarded-proto'] || (/^localhost/.test(host) ? 'http' : 'https')) + '://' + host;
  try {
    const ck = await createCheckout(bk, origin);
    await mutate(d => { const x = d.bookings.find(y => y.ref === bk.ref); if (x) x.sessionId = ck.id; });
    return res.status(200).json({ ref: bk.ref, url: ck.url, total: bk.total });
  } catch (e) { // card page unavailable: the booking stays, to be paid at pickup
    console.error(e);
    await mutate(d => { const x = d.bookings.find(y => y.ref === bk.ref); if (x) { x.status = 'en attente'; x.channel = 'whatsapp'; log(x, 'en attente', 'paiement indisponible'); } });
    return res.status(502).json({ error: 'pay', ref: bk.ref });
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!blobReady()) return res.status(503).json({ error: 'off' });
  const b = req.body || {};
  try {
    if (b.action === 'create') return await create(req, res, b);
    if (b.action === 'status') {
      const key = 'st' + ip(req); if (tooMany(key, 60, 6e5)) throw new Stop(429, { error: 'many' }); hit(key);
      const ref = clean(b.ref, 20).toUpperCase(); if (!REF.test(ref)) throw new Stop(404, { error: 'notfound' });
      let d = await db(); const find = () => d.bookings.find(x => x.ref === ref);
      if (!find() || (b.name !== undefined && !words(find().name).some(w => words(b.name).includes(w)))) throw new Stop(404, { error: 'notfound' });
      // back from the card page: paid, or cancelled there (then the car is free again at once)
      if (find().sessionId && !find().paidAt) d = await settle(d, x => x.ref === ref && ['paiement en cours', 'annulée'].includes(x.status), b.off === true && b.session_id === undefined, 'paiement abandonné par le client');
      return res.status(200).json(pub(find()));
    }
    return res.status(400).json({ error: 'action' });
  } catch (e) {
    if (e instanceof Stop) return res.status(e.code).json(e.body);
    console.error(e); return res.status(500).json({ error: 'server' });
  }
}
