// The team, shared by Amarok Car and Amarok Spa. The owner adds a person by first name; his page makes a personal code and sends only a proof of it:
// the code is never stored and never reaches the server. What a person may do is decided by each site (admin.js / main.js).
// Table team: id, name, h (fingerprint of the proof), at, last. A new code, or removing the person, cancels the old access at once, with the alerts on that phone.
const enc = new TextEncoder(), hex = u => [...new Uint8Array(u)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t))), rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const PROOF = /^[0-9a-f]{64}$/, ID = /^[0-9a-f]{12}$/, DAYS = 30, MAX = 20;
const eq = (a, b) => { let r = a.length ^ b.length; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return !r; };
const same = (a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }) === 0;

export function team({ db }) {
  const q = (s, ...a) => db().prepare(s).bind(...a);
  const sign = async (h, id, exp) => hex(await crypto.subtle.sign('HMAC', await crypto.subtle.importKey('raw', enc.encode(await sha('amk-team-pass:' + h)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']), enc.encode(id + '.' + exp)));
  let SALT = '';
  const list = async () => (await db().prepare('SELECT id, name, at, last FROM team ORDER BY at').all()).results;
  const salt = async () => { // made once, kept in the site's database
    const get = () => db().prepare("SELECT v FROM kv WHERE k = 'team-salt'").first(); if (SALT) return SALT; let r = await get();
    if (!r) { await q("INSERT OR IGNORE INTO kv (k, v) VALUES ('team-salt', ?)", JSON.stringify(rnd(16))).run(); r = await get(); }
    return SALT = JSON.parse(r.v);
  };
  return {
    salt, list,
    // the code is right: a signed pass for this browser, 30 days
    async login(proof) {
      if (!PROOF.test(proof || '')) return ''; const r = await q('SELECT id, h FROM team WHERE h = ?', await sha('amk-team:' + proof)).first(); if (!r) return '';
      await q('UPDATE team SET last = ? WHERE id = ?', Date.now(), r.id).run(); const exp = Date.now() + DAYS * 864e5; return `m.${r.id}.${exp}.${await sign(r.h, r.id, exp)}`;
    },
    // who holds this pass: { id, name }, or null (removed, new code, too old)
    async who(k) {
      const m = /^m\.([0-9a-f]{12})\.(\d{13})\.([0-9a-f]{64})$/.exec(String(k || '')); if (!m || +m[2] < Date.now()) return null;
      const r = await q('SELECT name, h FROM team WHERE id = ?', m[1]).first(); return r && eq(await sign(r.h, m[1], m[2]), m[3]) ? { id: m[1], name: r.name } : null;
    },
    // the owner's page, already signed in as the owner. Returns [status, answer], or null when it is not about the team
    async manage(b) {
      if (!['team', 'teamAdd', 'teamCode', 'teamDel'].includes(b.op)) return null;
      const out = async () => [200, { team: await list(), code: await salt() }], id = ID.test(b.id || '') ? b.id : '', gone = [404, { error: 'Cette personne n’est plus dans l’équipe.' }];
      if (b.op === 'team') return out();
      if (b.op === 'teamDel') { await db().batch([q('DELETE FROM team WHERE id = ?', id), q('DELETE FROM push WHERE who = ?', id || '-')]); return out(); }
      if (!PROOF.test(b.proof || '')) return [400, { error: 'Le code n’a pas pu être créé. Réessayez.' }];
      const h = await sha('amk-team:' + b.proof);
      if (b.op === 'teamCode') {
        if (!(await q('UPDATE team SET h = ?, last = NULL WHERE id = ?', h, id).run()).meta.changes) return gone;
        await q('DELETE FROM push WHERE who = ?', id).run(); return out();
      }
      const name = String(typeof b.name === 'string' ? b.name : '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} .'’-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30).trim(), l = await list();
      if (!/\p{L}/u.test(name)) return [400, { error: 'Écrivez le prénom de la personne.' }];
      if (['admin', 'gérant', 'propriétaire', 'client', 'manza'].some(x => same(x, name))) return [400, { error: 'Choisissez un autre nom.' }]; // these words already mean something in the history
      if (l.some(x => same(x.name, name))) return [409, { error: `Il y a déjà « ${name} » dans l’équipe. Ajoutez une initiale, par exemple « ${name} B. ».` }];
      if (l.length >= MAX) return [409, { error: `${MAX} personnes au maximum. Retirez d’abord quelqu’un.` }];
      await q('INSERT INTO team (id, name, h, at) VALUES (?, ?, ?, ?)', rnd(6), name, h, Date.now()).run(); return out();
    }
  };
}
