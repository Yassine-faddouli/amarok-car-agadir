import { blobReady, saveBooking, loadBooking, clean, isoOk, hmOk, getSettings, getFleet, allBookings, getBlocks, usage, freeUnits, rentalDays, price, manzaOn, createCheckout, refreshPaid, casaNow, cleanOpts, optsTotal } from './_store.js';
import { randomBytes } from 'node:crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js/min';

const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newRef = () => 'AMK-' + [...randomBytes(6)].map(b => ALPH[b % ALPH.length]).join('');
const REF = /^AMK-[A-Z0-9]{6}$/;
const pub = b => ({ ref: b.ref, status: b.status, name: b.name, carName: b.carName, from: b.from, to: b.to, h1: b.h1, h2: b.h2, days: b.days, total: b.total, channel: b.channel, card: b.card || '', lang: b.lang });
const phone = (cc, v) => { const p = parsePhoneNumberFromString((clean(cc, 6) + clean(v, 30)).replace(/[^\d+]/g, '').replace(/^00/, '+'), 'MA'); return p && p.isValid() ? p.number : null; };

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!blobReady()) return res.status(503).json({ error: 'off' });
  const b = req.body || {};
  try {
    if (b.action === 'create') {
      if (b.website) return res.status(200).json({ ref: 'AMK-OK' }); // honeypot
      const s = await getSettings();
      const fn = clean(b.fn, 40), ln = clean(b.ln, 40), tel = phone(b.cc, b.tel);
      if (!fn || !ln) return res.status(400).json({ error: 'name' });
      if (!tel) return res.status(400).json({ error: 'tel' });
      const from = isoOk(b.from), to = isoOk(b.to), today = casaNow();
      if (!from || !to || to < from || from < today) return res.status(400).json({ error: 'dates' });
      const fleet = await getFleet(), car = fleet.find(c => c.id === b.car);
      const days = rentalDays(from, to, b.h1, b.h2) || 1;
      const live = !!s.showFleet, opts = cleanOpts(b.opts), base = live && car ? price(car, days) : null;
      const shown = Math.round(Number(b.shown)); // amount the client saw while the live fleet is off, for information only
      const channel = live && b.channel === 'carte' ? 'carte' : 'whatsapp';
      let ref = REF.test(b.ref || '') ? b.ref : newRef();
      if (await loadBooking(ref)) ref = newRef();
      const bk = {
        ref, createdAt: new Date().toISOString(), lang: ['fr', 'en', 'es', 'ar'].includes(b.lang) ? b.lang : 'fr', channel, live,
        status: channel === 'carte' ? 'paiement en cours' : 'en attente',
        carId: car ? car.id : '', carName: car ? car.name : clean(b.carName || (b.car === 'other' ? 'Autre modèle' : 'Peu importe'), 60),
        from, to, h1: hmOk(b.h1) || '10:00', h2: hmOk(b.h2) || '10:00', days,
        city: clean(b.city, 40), ret: clean(b.ret, 40), seat: clean(b.seat, 10), drv: !!b.drv, flight: clean(b.fl, 30),
        name: (fn + ' ' + ln).trim(), tel, wa: b.same === false ? (phone(b.cc2, b.wa) || '') : tel, mail: clean(b.mail, 120), note: clean(b.note, 600),
        opts, total: live ? (base ? base + optsTotal(opts, days) : null) : (shown > 0 && shown < 1e6 ? shown : null), deposit: live && car ? car.deposit : null,
        history: []
      };
      bk.history.push({ at: bk.createdAt, status: bk.status, by: 'client · ' + (channel === 'carte' ? 'carte' : 'WhatsApp') });
      if (live && (!car || !car.visible || !car.day)) return res.status(409).json({ error: 'full' });
      if (live && car) {
        const u = usage(await allBookings(), await getBlocks(), s, from, to);
        if (freeUnits(car, u, from, to) < 1) return res.status(409).json({ error: 'full' });
      }
      if (channel === 'carte') {
        if (!(s.payOnline && await manzaOn()) || !bk.total) return res.status(400).json({ error: 'nopay' });
        await saveBooking(bk);
        const host = req.headers['x-forwarded-host'] || req.headers.host || '';
        const origin = (req.headers['x-forwarded-proto'] || (/^localhost/.test(host) ? 'http' : 'https')) + '://' + (req.headers['x-forwarded-host'] || req.headers.host);
        try {
          const ck = await createCheckout(bk, origin);
          bk.sessionId = ck.id; await saveBooking(bk);
          return res.status(200).json({ ref, url: ck.url, total: bk.total });
        } catch (e) {
          console.error(e); bk.status = 'en attente'; bk.channel = 'whatsapp'; bk.history.push({ at: new Date().toISOString(), status: 'en attente', by: 'paiement indisponible' }); await saveBooking(bk);
          return res.status(502).json({ error: 'pay', ref });
        }
      }
      await saveBooking(bk);
      return res.status(200).json({ ref, total: bk.total });
    }
    if (b.action === 'status') {
      const bk = await loadBooking(clean(b.ref, 20));
      if (!bk) return res.status(404).json({ error: 'notfound' });
      if (b.session_id && !bk.sessionId) return res.status(200).json(pub(bk));
      await refreshPaid(bk);
      return res.status(200).json(pub(bk));
    }
    return res.status(400).json({ error: 'action' });
  } catch (e) { console.error(e); return res.status(500).json({ error: 'server' }); }
}
