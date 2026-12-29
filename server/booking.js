import { env } from 'cloudflare:workers';
import { db, mutate, Stop, clean, isoOk, hmOk, REF, refFits, newRef, log, phone, freeUnits, rentalDays, price, far, manzaOn, createCheckout, settle, late, casaNow, tell, cleanOpts, optsTotal, tiersOf, optsOf, tooMany, hit, ip, ipTag } from './store.js';
import { SEED_CARS, FAR } from './fleet.js';
import { DEPOSIT } from './fleet.js';
import { otpTel } from './otp.js';

const PLACES = ['air', 'agence', 'hotel', ...FAR], place = v => PLACES.includes(v) ? v : '';
const LANGS = ['fr', 'en', 'es', 'ar'];
const words = v => clean(v, 120).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean);
const pub = b => ({ ref: b.ref, status: b.status, unpaid: !!b.unpaid, late: !!b.paidLate, carName: b.carName, from: b.from, to: b.to, h1: b.h1, h2: b.h2, days: b.days, total: b.total, channel: b.channel, card: b.card || '', lang: b.lang });

// a real client is worth more than a perfect number: an unusual one is kept as typed, the owner sees it
const rough = (cc, v) => { const d = (clean(cc, 6) + clean(v, 30)).replace(/\D/g, '').replace(/^00/, ''); return d.length >= 8 && d.length <= 15 ? '+' + d : null; };

async function create(req, res, b) {
  if (b.website) return res.status(200).json({ ref: 'AMK-OK' }); // honeypot
  const key = 'bk' + ip(req); if (await tooMany(key, 40) || await tooMany(key + 'd', 60)) throw new Stop(429, { error: 'many' });
  const fn = clean(b.fn, 40), ln = clean(b.ln, 40), tel = phone(b.cc, b.tel) || rough(b.cc, b.tel);
  if (!fn || !ln) throw new Stop(400, { error: 'name' });
  if (!tel) throw new Stop(400, { error: 'tel' });
  const from = isoOk(b.from), to = isoOk(b.to), h1 = hmOk(b.h1) || '10:00', h2 = hmOk(b.h2) || '10:00', days = rentalDays(from, to, h1, h2);
  if (!days || days > 366 || from < casaNow()) throw new Stop(400, { error: 'dates' });
  await Promise.all([hit(key, 3600), hit(key + 'd', 86400)]);
  let d = await db();
  const long = Math.min(Math.max(parseInt(b.long) || 0, 0), 12), card = !long && !!d.settings.showFleet && b.channel === 'carte';
  if (card && (far(b) || [b.city, b.ret].some(v => v && !place(v)))) throw new Stop(400, { error: 'nopay' });
  if (card && !(d.settings.payOnline && await manzaOn())) throw new Stop(400, { error: 'nopay' });
  // the same client starts again after leaving the card page: his own unpaid attempt must not block him
  const mine = x => x.tel === tel && x.status === 'paiement en cours' && x.sessionId;
  if (d.bookings.some(mine)) d = await settle(d, mine, true, 'remplacée par une nouvelle demande');
  // same car, card page left unpaid for too long: ask Manza, then free it (or keep it if it was paid)
  if (d.settings.showFleet) { const l = late(d.settings); d = await settle(d, x => x.carId === b.car && l(x)); }
  const opts = cleanOpts(b.opts), tag = ipTag(req), want = clean(b.ref, 20), born = clean(b.bd, 10), seed = SEED_CARS.find(c => c.id === b.car);
  // launch state: the amount is worked out here from the site's own prices. Long rentals: what the page sent, unless it is far too low.
  const sent = Math.round(Number(b.shown)), shown = !seed ? null : !long ? price(seed, days) : sent >= long * price(seed, 30) * 0.65 && sent < 1e6 ? sent : null;

  // WhatsApp code: true = this number was proven, false = the client went on without it, absent = step off or card payment
  const otp = env.OTP_API_KEY || '', telOk = otp ? (await otpTel(otp, b.vt)) === tel : null;

  const { out: bk } = await mutate(d => {
    const s = d.settings, live = !!s.showFleet && !long && b.live !== false, car = d.fleet.find(c => c.id === b.car);
    // his page was opened before the owner switched his prices on: WhatsApp is already open, so the request is always kept,
    // with the owner's price, and it holds the car only if one is really free
    const old = !!s.showFleet && !long && b.live === false && !!car && car.visible && !!car.day, own = live || old;
    if (card && !(live && s.payOnline)) throw new Stop(400, { error: 'nopay' });
    // the very same request sent again by the page (the answer was lost on the way): it is already saved
    const twin = !card && want && d.bookings.find(x => x.ref === want && x.tel === tel && x.status === 'en attente' && Date.now() - Date.parse(x.createdAt) < 6e5 && x.carId === (car ? car.id : '') && x.from === from && x.to === to && x.h1 === h1 && x.h2 === h2
      && x.name === (fn + ' ' + ln).trim() && x.note === clean(b.note, 600) && x.city === place(b.city) && x.ret === place(b.ret) && x.addr === clean(b.addr, 160) && x.flight === clean(b.fl, 30) && x.opts.join() === opts.join() && (x.long || 0) === long);
    if (twin) return twin;
    // same client, same car, same dates sent twice: the new request replaces the old one
    for (const x of d.bookings) if (x.status === 'en attente' && x.tel === tel && x.from <= to && x.to >= from && !!x.long === !!long && x.carId === (car ? car.id : '')) { x.status = 'annulée'; log(x, 'annulée', 'remplacée par une nouvelle demande du client'); }
    const wait = d.bookings.filter(x => ['en attente', 'paiement en cours'].includes(x.status) && Date.now() - Date.parse(x.createdAt) < 864e5);
    if (wait.filter(x => x.tel === tel).length >= 4 || wait.filter(x => x.tag === tag).length >= 40) throw new Stop(429, { error: 'many' });
    if (live) {
      if (!car || !car.visible || !car.day) throw new Stop(409, { error: 'full' });
      if (freeUnits(d, car, { from, to, h1, h2 }) < 1) throw new Stop(409, { error: 'full' });
    }
    const base = own ? price(car, days, tiersOf(s)) : null, extra = own ? optsTotal(opts, days, s) : 0;
    // the owner changed a price while the client was booking: show him the new one before anything is charged
    if (live && b.live && sent !== base + extra) throw new Stop(409, { error: 'price', car: { day: car.day, week: car.week, month: car.month, deposit: car.deposit ?? DEPOSIT[car.cat] }, tiers: tiersOf(s), opts: optsOf(s) });
    const n = {
      ref: refFits(want, tel) && !d.bookings.some(x => x.ref === want) ? want : newRef(d, tel), createdAt: new Date().toISOString(), lang: LANGS.includes(b.lang) ? b.lang : 'fr', channel: card ? 'carte' : 'whatsapp', live: own,
      status: card ? 'paiement en cours' : 'en attente',
      carId: car ? car.id : '', carName: car ? car.name : clean(b.carName || (b.car === 'other' ? 'Autre modèle' : 'Peu importe'), 60),
      from, to, h1, h2, days, city: place(b.city), ret: place(b.ret), flight: clean(b.fl, 30), addr: clean(b.addr, 160), age: b.age === '21' ? '21-25' : '', nat: clean(b.nat, 40), born: /^(19|20)\d{2}-\d{2}-\d{2}$/.test(born) ? born : '', long,
      name: (fn + ' ' + ln).trim(), tel, wa: b.same === false ? (phone(b.cc2, b.wa) || '') : tel, note: clean(b.note, 600),
      opts, total: own ? base + extra : shown, deposit: own ? car.deposit ?? DEPOSIT[car.cat] : null, tag, history: []
    };
    if (live && !card && wait.filter(x => x.tag === tag && x.live && !x.soft).length >= 3) n.soft = true; // 4th unpaid request from one place: saved, but it no longer keeps a car busy
    if (old && freeUnits(d, car, { from, to, h1, h2 }) < 1) n.soft = true;
    if (telOk !== null && !card) n.telOk = telOk;
    log(n, n.status, 'client · ' + (long ? 'longue durée' : card ? 'carte' : 'WhatsApp'));
    d.bookings.push(n); return n;
  }, want ? { refs: [want] } : {});
  if (!card) { tell(bk, req.origin); return res.status(200).json({ ref: bk.ref, total: bk.total }); }

  const origin = req.origin;
  try {
    const ck = await createCheckout(bk, origin);
    await mutate(d => { const x = d.bookings.find(y => y.ref === bk.ref); if (x) x.sessionId = ck.id; }, { refs: [bk.ref] });
    return res.status(200).json({ ref: bk.ref, url: ck.url, total: bk.total });
  } catch (e) { // card page unavailable: the booking stays, to be paid at pickup
    console.error(e);
    await mutate(d => { const x = d.bookings.find(y => y.ref === bk.ref); if (x) { x.status = 'en attente'; x.channel = 'whatsapp'; if (telOk !== null) x.telOk = telOk; log(x, 'en attente', 'paiement indisponible'); } }, { refs: [bk.ref] });
    tell({ ...bk, status: 'en attente' }, req.origin); return res.status(502).json({ error: 'pay', ref: bk.ref });
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const b = req.body || {};
  try {
    if (b.action === 'create') return await create(req, res, b);
    if (b.action === 'status') {
      const key = 'st' + ip(req); if ((await Promise.all([tooMany(key, 40), tooMany(key + 'd', 200), tooMany(key + 'x', 15)])).some(Boolean)) throw new Stop(429, { error: 'many' }); await Promise.all([hit(key, 600), hit(key + 'd', 86400)]);
      const ref = clean(b.ref, 20).toUpperCase(); if (!REF.test(ref)) throw new Stop(404, { error: 'notfound' });
      let d = await db(0, { refs: [ref] }); const find = () => d.bookings.find(x => x.ref === ref);
      if (!find()) await hit(key + 'x', 86400);
      if (!find() || (b.name !== undefined && !words(find().name).some(w => words(b.name).includes(w)))) throw new Stop(404, { error: 'notfound' });
      // back from the card page: paid, or cancelled there (then the car is free again at once)
      if (find().sessionId && !find().paidAt) d = await settle(d, x => x.ref === ref && ['paiement en cours', 'annulée'].includes(x.status), b.off === true && b.session_id === undefined, 'paiement abandonné par le client');
      return res.status(200).json({ ...pub(find()), ...(b.name === undefined && b.session_id !== find().sessionId ? { card: '' } : {}) });
    }
    return res.status(400).json({ error: 'action' });
  } catch (e) {
    if (e instanceof Stop) return res.status(e.code).json(e.body);
    console.error(e); return res.status(500).json({ error: 'server' });
  }
}
