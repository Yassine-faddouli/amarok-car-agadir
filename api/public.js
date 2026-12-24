import { blobReady, db, freeUnits, rentalDays, isoOk, hmOk, price, tiersOf, optsOf, settle, late } from './_store.js';
import { DEPOSIT } from './_fleet.js';

// What the public site may know. Returns {on:false} until the owner switches the fleet on in /admin.
export const publicCar = c => ({ id: c.id, name: c.name, cat: c.cat, seats: c.seats, doors: c.doors, bags: c.bags, gear: c.gear, fuel: c.fuel, day: c.day, week: c.week, month: c.month, deposit: c.deposit ?? DEPOSIT[c.cat], img: c.img ? '/api/img?k=' + encodeURIComponent(c.img) : '', order: c.order, builtin: c.builtin });

export default async function handler(req, res) {
  try {
    if (!blobReady()) { res.setHeader('Cache-Control', 'no-store'); return res.status(200).json({ on: false }); }
    // kept 30 s on Vercel's network: fewer reads, and an owner's change still shows in under a minute (bookings are always re-checked live)
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=30, stale-while-revalidate=30');
    let d = await db(6e5); if (d.settings.showFleet) d = await db(3e5); const s = d.settings; // a booking is always re-checked live
    if (!s.showFleet) { res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, stale-while-revalidate=600'); return res.status(200).json({ on: false }); }
    const fleet = d.fleet.filter(c => c.visible && c.units > 0 && c.day).sort((a, b) => a.order - b.order);
    const out = { on: true, pay: !!s.payOnline, cars: fleet.map(publicCar), tiers: tiersOf(s), opts: optsOf(s) };
    const q = req.query || {}, w = { from: isoOk(q.from), to: isoOk(q.to), h1: hmOk(q.h1) || '10:00', h2: hmOk(q.h2) || '10:00' }, n = rentalDays(w.from, w.to, w.h1, w.h2);
    if (n) {
      d = await settle(d, late(s)); // a card payment made after the client closed the page still keeps his car
      out.days = n;
      out.avail = Object.fromEntries(fleet.map(c => [c.id, freeUnits(d, c, w)]));
      out.low = fleet.filter(c => c.units > 1 && out.avail[c.id] === 1).map(c => c.id);
      out.total = Object.fromEntries(fleet.map(c => [c.id, price(c, n, tiersOf(s))]));
    }
    return res.status(200).json(out);
  } catch (e) { console.error(e); res.setHeader('Cache-Control', 'no-store'); return res.status(503).json({ error: 'server' }); }
}
