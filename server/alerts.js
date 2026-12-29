// Phone alerts for the owner (web push, RFC 8030 / 8291 / 8292). Free, no outside account: the phone's own push service carries the message, encrypted.
// Shared by Amarok Car and Amarok Spa. Tables: push (the phones), told (what was already announced, so each booking rings once).
const enc = new TextEncoder(), cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const b64 = u => btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un64 = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const MAX = 12, P256 = { name: 'ECDH', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', namedCurve: 'P-256' };
// only the real push services: Google, Apple, Mozilla, Microsoft
const HOSTS = /^https:\/\/(fcm\.googleapis\.com|([\w-]+\.)*push\.apple\.com|([\w-]+\.)*push\.services\.mozilla\.com|([\w-]+\.)*notify\.windows\.com)\//;
const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));

export async function seal(text, p256dh, auth) {
  const ua = un64(p256dh), me = await crypto.subtle.generateKey(P256, true, ['deriveBits']), pub = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, P256, false, []) }, me.privateKey, 256));
  const ikm = await hkdf(un64(auth), secret, cat(enc.encode('WebPush: info\0'), ua, pub), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']), iv = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, cat(enc.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, body);
}

// push.who: '' for the owner, or the person of the team who uses this phone.
// db: the D1 database (tables kv, push, told), any: accept any address (local tests only)
export function alerts({ db, any = () => false }) {
  const q = (s, ...a) => a.length ? db().prepare(s).bind(...a) : db().prepare(s);
  let KEY = null;
  async function key() { // the site's own signing key, made once and kept in its database
    const get = () => q("SELECT v FROM kv WHERE k = 'push-key'").first(); if (KEY) return KEY; let k = await get();
    if (!k) { const p = await crypto.subtle.generateKey(SIGN, true, ['sign']); await q("INSERT OR IGNORE INTO kv (k, v) VALUES ('push-key', ?)", JSON.stringify({ pub: b64(await crypto.subtle.exportKey('raw', p.publicKey)), jwk: await crypto.subtle.exportKey('jwk', p.privateKey) })).run(); k = await get(); }
    return KEY = JSON.parse(k.v);
  }
  async function pass(ep, site) {
    const k = await key(), s = b64(enc.encode('{"typ":"JWT","alg":"ES256"}')) + '.' + b64(enc.encode(JSON.stringify({ aud: new URL(ep).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: site })));
    return `vapid t=${s}.${b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('jwk', k.jwk, SIGN, false, ['sign']), enc.encode(s)))}, k=${k.pub}`;
  }
  // true = the push service took it. A phone that no longer exists is forgotten.
  async function one(s, note, site) {
    for (let i = 0; i < 2; i++) try {
      const r = await fetch(s.ep, { method: 'POST', headers: { Authorization: await pass(s.ep, site), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high' }, body: await seal(JSON.stringify(note), s.p256, s.auth), signal: AbortSignal.timeout(8000) });
      if (r.ok) return true;
      if (r.status === 404 || r.status === 410) { await q('DELETE FROM push WHERE ep = ?', s.ep).run(); return false; }
      console.error('push', r.status, (await r.text()).slice(0, 200)); if (r.status < 500 && r.status !== 429) return false;
      await new Promise(d => setTimeout(d, 1500));
    } catch (e) { console.error('push', String(e)); }
    return false;
  }
  const phones = async () => (await db().prepare('SELECT ep, p256, auth FROM push ORDER BY at DESC LIMIT ' + MAX).all()).results;
  return {
    key,
    // rings every phone once for this id
    async tell(id, note, site) {
      try {
        const l = await phones(); if (!l.length) return;
        if (!(await q('INSERT OR IGNORE INTO told (id, at) VALUES (?, ?)', id, Date.now()).run()).meta.changes) return;
        await Promise.all(l.map(s => one(s, note, site)));
      } catch (e) { console.error(e); } // an alert never blocks a booking
    },
    clean: () => q('DELETE FROM told WHERE at < ?', Date.now() - 90 * 864e5).run(),
    // someone's page, already signed in. The owner sees every phone, a person of the team only his own. Returns [status, answer]
    async page(method, b, site, hello, who = '') {
      const all = async () => (await db().prepare('SELECT count(*) n FROM push').first()).n, count = async () => who ? (await q('SELECT count(*) n FROM push WHERE who = ?', who).first()).n : all(), ep = String(b.ep || '').slice(0, 1000);
      if (method === 'GET') return [200, { key: (await key()).pub, n: await count() }];
      if (b.op === 'on') {
        const s = b.sub || {}, k = s.keys || {}, e = String(s.endpoint || '');
        if (e.length > 1000 || !(HOSTS.test(e) || any()) || !/^[\w-]{80,100}={0,2}$/.test(k.p256dh || '') || !/^[\w-]{16,32}={0,2}$/.test(k.auth || '')) return [400, { error: 'Ce navigateur ne permet pas les alertes. Essayez avec Chrome, ou Safari sur iPhone.' }];
        if (await all() >= MAX && !await q('SELECT 1 FROM push WHERE ep = ?', e).first()) return [409, { error: `${MAX} appareils reçoivent déjà les alertes. Coupez-les d’abord sur un appareil que vous n’utilisez plus.` }];
        await q('INSERT INTO push (ep, p256, auth, at, who) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (ep) DO UPDATE SET p256 = ?2, auth = ?3, who = ?5', e, k.p256dh, k.auth, Date.now(), who).run();
        const ok = await one({ ep: e, p256: k.p256dh, auth: k.auth }, hello, site); // the first alert is the test
        return ok ? [200, { n: await count() }] : [502, { error: 'Le téléphone n’a pas accepté l’alerte. Réessayez dans un instant.' }];
      }
      if (b.op === 'have') { // the phone belongs to the person who uses it now: removing him stops its alerts
        const s = await q("SELECT coalesce(who, '') who FROM push WHERE ep = ?", ep).first(); if (s && s.who !== who) await q('UPDATE push SET who = ? WHERE ep = ?', who, ep).run(); return [200, { on: !!s, n: await count() }];
      }
      if (b.op === 'off') { await q('DELETE FROM push WHERE ep = ?', ep).run(); return [200, { n: await count() }]; }
      if (b.op === 'others') { await (who ? q('DELETE FROM push WHERE ep <> ? AND who = ?', ep, who) : q('DELETE FROM push WHERE ep <> ?', ep)).run(); return [200, { n: await count() }]; }
      return [400, { error: 'op' }];
    }
  };
}
