import { blobReady, getSettings, getFleet, allBookings, getBlocks, usage, freeUnits, rentalDays, isoOk, price, manzaOn } from './_store.js';

// What the public site may know. Returns {on:false} until the owner switches the fleet on in /admin.
export const publicCar = c => ({ id: c.id, name: c.name, cat: c.cat, seats: c.seats, doors: c.doors, bags: c.bags, gear: c.gear, fuel: c.fuel, day: c.day, week: c.week, month: c.month, deposit: c.deposit, img: c.img ? '/api/img?k=' + encodeURIComponent(c.img) : '', order: c.order, builtin: c.builtin });

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (!blobReady()) return res.status(200).json({ on: false });
    const s = await getSettings();
    if (!s.showFleet) return res.status(200).json({ on: false });
    const fleet = (await getFleet()).filter(c => c.visible && c.units > 0 && c.day).sort((a, b) => a.order - b.order);
    const out = { on: true, pay: !!(s.payOnline && await manzaOn()), cars: fleet.map(publicCar) };
    const q = req.query || {}, from = isoOk(q.from), to = isoOk(q.to);
    if (from && to && to >= from) {
      const u = usage(await allBookings(), await getBlocks(), s, from, to);
      const n = rentalDays(from, to, q.h1, q.h2);
      out.days = n;
      out.avail = Object.fromEntries(fleet.map(c => [c.id, freeUnits(c, u, from, to)]));
      out.low = fleet.filter(c => c.units > 1 && out.avail[c.id] === 1).map(c => c.id);
      out.total = Object.fromEntries(fleet.map(c => [c.id, price(c, n)]));
    }
    return res.status(200).json(out);
  } catch (e) { console.error(e); return res.status(200).json({ on: false }); }
}
