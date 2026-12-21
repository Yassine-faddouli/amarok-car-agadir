import { timingSafeEqual, randomBytes } from 'node:crypto';
import { blobReady, getSettings, setSettings, getFleet, setFleet, cleanCar, allBookings, saveBooking, loadBooking, STATUSES, getBlocks, setBlocks, clean, isoOk, hmOk, putFile, delFile, usage, freeUnits, rentalDays, price, refreshPaid, manzaOn, manzaKey, manzaFromEnv, setManzaKey, testManzaKey, casaNow } from './_store.js';

const ok = k => { const a = Buffer.from(String(k || '')), b = Buffer.from(process.env.ADMIN_KEY || '#none#'); return a.length === b.length && timingSafeEqual(a, b); };
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newRef = () => 'AMK-' + [...randomBytes(6)].map(b => ALPH[b % ALPH.length]).join('');
async function state() {
  const bookings = await allBookings();
  const recent = bookings.filter(b => b.status === 'paiement en cours' && b.sessionId && Date.now() - Date.parse(b.createdAt) < 48 * 3600e3);
  await Promise.all(recent.map(refreshPaid));
  const k = await manzaKey();
  return { settings: await getSettings(), fleet: (await getFleet()).sort((a, b) => a.order - b.order), bookings, blocks: await getBlocks(), statuses: STATUSES, today: casaNow(),
    manza: !!k, manzaInfo: k ? { end: k.slice(-4), live: k.startsWith('sk_live'), env: manzaFromEnv() } : null };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (!process.env.ADMIN_KEY) return res.status(503).json({ error: 'Admin pas encore configuré (ADMIN_KEY manquante sur Vercel).' });
  if (!ok(req.headers['x-admin-key'])) return res.status(401).json({ error: 'auth' });
  if (!blobReady()) return res.status(503).json({ error: 'Stockage pas encore connecté (Vercel Blob).' });
  try {
    if (req.method === 'GET') return res.status(200).json(await state());
    if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
    const body = req.body || {}, op = body.op;

    if (op === 'settings') {
      const cur = await getSettings(), x = body.settings || {};
      const next = { ...cur };
      if (x.showFleet !== undefined) next.showFleet = !!x.showFleet;
      if (x.payOnline !== undefined) next.payOnline = !!x.payOnline;
      if (x.holdPendingH !== undefined) next.holdPendingH = Math.min(Math.max(parseInt(x.holdPendingH) || 0, 1), 240);
      if (next.payOnline && !(await manzaOn())) return res.status(400).json({ error: 'Connectez d’abord Manza (onglet Paiement) pour activer le paiement en ligne.' });
      if (next.payOnline && !next.showFleet) return res.status(400).json({ error: 'Activez d’abord la flotte et les prix : le paiement en a besoin.' });
      if (next.showFleet) {
        const f = await getFleet();
        if (!f.some(c => c.visible && c.units > 0)) return res.status(400).json({ error: 'Ajoutez au moins une voiture visible avec 1 unité ou plus avant d’activer.' });
      }
      await setSettings(next); return res.status(200).json(await state());
    }

    if (op === 'car') {
      const f = await getFleet(), c = body.car || {};
      const i = f.findIndex(x => x.id === c.id);
      if (i >= 0) f[i] = cleanCar(c, f[i]);
      else {
        let n = cleanCar({ ...c, order: f.length }); let id = n.id, k = 2;
        while (f.some(x => x.id === id)) id = n.id + '-' + k++;
        n.id = id; f.push(n);
      }
      await setFleet(f); return res.status(200).json(await state());
    }
    if (op === 'carDel') {
      const f = await getFleet(), c = f.find(x => x.id === body.id);
      if (!c) return res.status(404).json({ error: 'Voiture introuvable.' });
      if (c.img) await delFile(c.img);
      await setFleet(f.filter(x => x.id !== body.id)); return res.status(200).json(await state());
    }
    if (op === 'carOrder') {
      const f = await getFleet(), ids = Array.isArray(body.ids) ? body.ids : [];
      f.forEach(c => { const k = ids.indexOf(c.id); c.order = k < 0 ? 999 : k; });
      await setFleet(f); return res.status(200).json(await state());
    }
    if (op === 'photo') {
      const f = await getFleet(), c = f.find(x => x.id === body.id);
      if (!c) return res.status(404).json({ error: 'Voiture introuvable.' });
      const m = /^data:(image\/(jpeg|webp|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
      if (!m) return res.status(400).json({ error: 'Image non valide.' });
      const buf = Buffer.from(m[3], 'base64');
      if (buf.length > 3e6) return res.status(400).json({ error: 'Image trop lourde (3 Mo max).' });
      const ext = m[2] === 'jpeg' ? 'jpg' : m[2], p = `cars/${c.id}-${Date.now().toString(36)}.${ext}`;
      await putFile(p, buf, m[1]);
      if (c.img) await delFile(c.img);
      c.img = p; await setFleet(f); return res.status(200).json(await state());
    }

    if (op === 'booking') {
      const bk = await loadBooking(clean(body.ref, 20));
      if (!bk) return res.status(404).json({ error: 'Réservation introuvable.' });
      if (body.status && STATUSES.includes(body.status) && body.status !== bk.status) {
        if (['confirmée', 'payée', 'en location'].includes(body.status) && bk.carId && !['confirmée', 'payée', 'en location'].includes(bk.status)) {
          const s = await getSettings(), car = (await getFleet()).find(c => c.id === bk.carId);
          if (car && !body.force) {
            const u = usage(await allBookings(), await getBlocks(), s, bk.from, bk.to, bk.ref);
            if (freeUnits(car, u, bk.from, bk.to) < 1) return res.status(409).json({ error: 'Plus aucune unité libre de ' + car.name + ' sur ces dates. Confirmer quand même ?', conflict: true });
          }
        }
        bk.status = body.status; bk.history.push({ at: new Date().toISOString(), status: body.status, by: 'admin' });
      }
      if (body.adminNote !== undefined) bk.adminNote = clean(body.adminNote, 600);
      if (body.total !== undefined) bk.total = Number(body.total) > 0 ? Math.round(Number(body.total)) : null;
      if (body.carId !== undefined) { const car = (await getFleet()).find(c => c.id === body.carId); if (car) { bk.carId = car.id; bk.carName = car.name; } }
      await saveBooking(bk); return res.status(200).json(await state());
    }
    if (op === 'bookingNew') {
      const x = body.booking || {}, f = await getFleet(), car = f.find(c => c.id === x.carId);
      const from = isoOk(x.from), to = isoOk(x.to);
      if (!car) return res.status(400).json({ error: 'Choisissez une voiture.' });
      if (!from || !to || to < from) return res.status(400).json({ error: 'Dates incorrectes.' });
      if (!clean(x.name, 80)) return res.status(400).json({ error: 'Nom du client requis.' });
      const s = await getSettings();
      if (!body.force) { const u = usage(await allBookings(), await getBlocks(), s, from, to); if (freeUnits(car, u, from, to) < 1) return res.status(409).json({ error: 'Plus aucune unité libre de ' + car.name + ' sur ces dates. Enregistrer quand même ?', conflict: true }); }
      const days = rentalDays(from, to, x.h1, x.h2) || 1, at = new Date().toISOString();
      const bk = { ref: newRef(), createdAt: at, channel: 'agence', live: true, lang: 'fr', status: STATUSES.includes(x.status) ? x.status : 'confirmée', carId: car.id, carName: car.name, from, to, h1: hmOk(x.h1) || '10:00', h2: hmOk(x.h2) || '10:00', days,
        city: clean(x.city, 40), name: clean(x.name, 80), tel: clean(x.tel, 30), wa: clean(x.tel, 30), mail: '', note: clean(x.note, 600), total: Number(x.total) > 0 ? Math.round(Number(x.total)) : price(car, days), deposit: car.deposit, history: [] };
      bk.history.push({ at, status: bk.status, by: 'admin · réservation manuelle' });
      await saveBooking(bk); return res.status(200).json(await state());
    }

    if (op === 'block') {
      const x = body.block || {}, f = await getFleet(), car = f.find(c => c.id === x.carId);
      const from = isoOk(x.from), to = isoOk(x.to) || from;
      if (!car || !from || to < from) return res.status(400).json({ error: 'Voiture et dates requises.' });
      const b = await getBlocks();
      b.push({ id: randomBytes(4).toString('hex'), carId: car.id, from, to, units: Math.min(Math.max(parseInt(x.units) || 1, 1), car.units || 1), note: clean(x.note, 120), at: new Date().toISOString() });
      await setBlocks(b); return res.status(200).json(await state());
    }
    if (op === 'blockDel') { await setBlocks((await getBlocks()).filter(x => x.id !== body.id)); return res.status(200).json(await state()); }

    if (body.manzaKey !== undefined) {
      const owner = process.env.OWNER_KEY && req.headers['x-owner-key'] === process.env.OWNER_KEY;
      if ((await manzaOn()) && !owner) return res.status(409).json({ error: 'Le paiement est déjà connecté et verrouillé. Pour toute modification, contactez Aura Acquisition.' });
      const key = clean(body.manzaKey, 300);
      if (!key) { if (owner) { await setManzaKey(null); const s = await getSettings(); if (s.payOnline) await setSettings({ ...s, payOnline: false }); } return res.status(200).json(await state()); }
      if (!/^sk_(live|test)_[A-Za-z0-9]{10,}$/.test(key)) return res.status(400).json({ error: 'Cette clé ne ressemble pas à une clé Manza (elle commence par sk_live_).' });
      const t = await testManzaKey(key);
      if (!t.ok) return res.status(400).json({ error: t.status === 401 || t.status === 403 ? 'Manza refuse cette clé : vérifiez qu’elle est copiée en entier et qu’elle a la permission Comptes (lecture).' : 'Manza ne répond pas (' + t.status + '). Réessayez.' });
      await setManzaKey(key); return res.status(200).json(await state());
    }
    return res.status(400).json({ error: 'op' });
  } catch (e) { console.error(e); return res.status(500).json({ error: 'Erreur serveur. Réessayez.' }); }
}
