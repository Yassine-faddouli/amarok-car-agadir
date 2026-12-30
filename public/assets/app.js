/* Amarok Car — site engine */
(() => {
'use strict';
const A = window.AMK, $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const R = document.documentElement, B = document.body, PG = B.dataset.page || 'home';
const LS = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
const SS = (k, v) => { try { if (v === undefined) return JSON.parse(sessionStorage.getItem(k) || 'null'); sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, c = '') => `<svg class="i ${c}" aria-hidden="true"><use href="#i-${n}"/></svg>`;
const LANGS = { fr: ['Français', 'FR', 'fr-FR'], en: ['English', 'EN', 'en-GB'], es: ['Español', 'ES', 'es-ES'], ar: ['العربية', 'AR', 'ar-MA'] };
let L = LS('amk-lang'); if (!LANGS[L]) L = 'fr';
let CUR = LS('amk-cur') === 'DH' ? 'DH' : 'EUR'; // euro unless the client chose dirhams
const FR = {}; // original French text of every [data-i] element
const tidy = v => typeof v !== 'string' || v === 'WhatsApp' ? v : L === 'ar' ? v.replace(/WhatsApp/g, 'واتساب') : L === 'fr' ? v.replace(/ ([?!:;»%])/g, '\u00a0$1').replace(/« /g, '«\u00a0') : v;
const t = k => tidy(t0(k));
const t0 = k => { const x = !LIVE && ((A.EX || {})[L] || {})[k]; if (x) return x; const d = (A.S[L] || {})[k]; return d !== undefined ? d : A.S.fr[k] !== undefined ? A.S.fr[k] : k; };
const tf = (k, ...a) => { const v = t(k); return typeof v === 'function' ? tidy(v(...a)) : v; };
const bagsT = n => L === 'ar' ? (n === 1 ? 'حقيبة واحدة' : n === 2 ? 'حقيبتان' : `${n} ${t('bags')}`) : `${n} ${n === 1 ? t('bags').replace(/s$/, '') : t('bags')}`;
const loc = () => LANGS[L][2];
const nf = n => Math.round(n).toLocaleString(L === 'ar' ? 'fr-FR' : loc(), { useGrouping: 'always' }).replace(/\u202f|\u00a0/g, ' ');
const iso2 = v => L === 'ar' ? `\u2066${v}\u2069` : v;
const money = (dh, unit) => iso2(CUR === 'EUR' ? `${nf(dh / A.EUR)} €` : `${nf(dh)} ${unit === false ? '' : 'DH'}`.trim());
const moneyParts = dh => CUR === 'EUR' ? [nf(dh / A.EUR), '€'] : [nf(dh), 'DH'];
const COL = () => L === 'fr' ? '\u00a0: ' : ': ';
const other = (dh, pre = '') => iso2(pre + (CUR === 'EUR' ? `${nf(dh)} DH` : `${nf(dh / A.EUR)} €`));
const car = id => A.CARS.find(c => c.id === id);
const drvFree = () => LIVE && A.OPTS.some(o => o.id === 'driver' && o.free);
const P = B.dataset.root || '';
const SMALL = matchMedia('(max-width:640px)').matches; // phones get photos half the size
const img = c => c.photo || (c.own ? `${P}img/cars/none.svg` : SMALL ? `${P}img/cars/${c.id}-m.webp?v=5985fb` : `${P}img/cars/${c.id}.webp?v=5985fb`);
const raw = c => c.photo && /\.jpg/.test(c.photo) ? ' class="raw"' : ''; // plain photo added by the owner (no cut-out)

/* ---------- live prices, stock and card payment: silent until the owner switches them on in /admin ---------- */
const BASE = A.CARS, FEAT = A.FEATURED, OPT0 = A.OPTS, TIER0 = A.TIERS;
// his own discounts and option prices; an option he left empty is not offered
const setRates = j => { A.TIERS = (j && j.tiers) || TIER0; A.OPTS = j && j.opts ? j.opts.map(o => { const b = OPT0.find(x => x.id === o.id); return b && { id: b.id, ic: b.ic, day: o.once ? b.day : o.v || b.day, once: o.once ? o.v || b.once : undefined, free: o.v === 0 ? 1 : 0 }; }).filter(Boolean) : OPT0; }; let LIVE = null, READY = false;
const liveURL = () => '/api/public' + (PG === 'recherche' || PG === 'reserver' ? `?from=${Q.d1}&to=${Q.d2}&h1=${Q.t1}&h2=${Q.t2}` : '');
function applyLive(j) {
  LIVE = j && j.on ? j : null;
  // Google waits until the owner has switched his own prices on
  let nr = $('meta[data-wait]'); if (j && j.on === false && !nr) { nr = document.createElement('meta'); nr.name = 'robots'; nr.content = 'noindex'; nr.dataset.wait = ''; document.head.appendChild(nr); } else if (LIVE && nr) nr.remove();
  setRates(LIVE); if (!LIVE) { A.CARS = BASE; A.FEATURED = FEAT; return; }
  const fuel = { essence: 'petrol', diesel: 'diesel', hybride: 'phev', electrique: 'ev' };
  A.CARS = j.cars.filter(c => c.day).map(c => { const b = BASE.find(x => x.id === c.id) || {}; return { id: c.id, name: c.name, cat: c.cat, gear: c.gear || '', seats: c.seats, doors: c.doors, bags: c.bags ?? b.bags ?? 2, fuel: fuel[c.fuel] || '', day: c.day, week: c.week, month: c.month, deposit: c.deposit, top: b.top, photo: c.img, own: !c.builtin }; });
  const ids = A.CARS.map(c => c.id); A.FEATURED = [...new Set([...FEAT.filter(i => ids.includes(i)), ...ids])].slice(0, 6);
}
// The answer is kept a moment in the tab, so moving from page to page does not ask the server each time.
async function loadLive() {
  const u = liveURL(), k = SS('amk-live'), off = k && k.j && !k.j.on, had = k && (k.u === u || off);
  if (had) { applyLive(k.j); READY = true; if (Date.now() - (k.at || 0) < (off ? 15000 : 45000)) return; }
  if (!/^https?:/.test(location.protocol)) { READY = true; return; }
  const early = window.__pub; window.__pub = null; // asked in the page head, before the scripts arrive
  let first = u === '/api/public' && early;
  const ask = () => { const f = first || fetch(u); first = null; return f.then(r => { if (!r.ok) throw r.status; return r.json(); }); };
  const get = ask().catch(() => new Promise(r => setTimeout(r, 900)).then(ask)).catch(() => null).then(j => {
    if (!j) return; const same = READY && JSON.stringify(j) === JSON.stringify((SS('amk-live') || {}).j || { on: false });
    SS('amk-live', { u, j, at: Date.now() }); if (same) return; applyLive(j); if (READY) render();
  });
  if (!READY) { await Promise.race([get, new Promise(r => setTimeout(r, 2200))]); READY = true; }
}
const free = c => LIVE && LIVE.avail ? LIVE.avail[c.id] ?? 0 : 1;
const WA = (msg) => `https://wa.me/${A.PHONE.replace(/\D/g, '')}?text=${encodeURIComponent(msg)}`;

/* ---------- dates ---------- */
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addD = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const today = () => iso(new Date());
const fmt = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => s ? new Date(s + 'T12:00:00').toLocaleDateString(loc(), o) : '';
const fmtUp = s => fmt(s, { day: 'numeric', month: 'short' }).toUpperCase().replace('.', '');
const TIMES = []; for (let h = 0; h < 24; h++) for (const m of ['00', '30']) TIMES.push(`${String(h).padStart(2, '0')}:${m}`);

/* ---------- search state ---------- */
const RES = ['MA', 'FR', 'ES', 'BE', 'GB', 'DE', 'IT', 'NL', 'XX'];
const DEF = () => { const d1 = addD(today(), 2); return { pick: 'air', drop: 'air', same: true, d1, t1: '10:30', d2: addD(d1, 5), t2: '10:30', age: '26', res: 'MA' }; };
function getQ() {
  const q = Object.assign(DEF(), SS('amk-q') || {});
  const u = new URLSearchParams(location.search);
  ['pick', 'drop', 'd1', 't1', 'd2', 't2', 'age', 'res'].forEach(k => { if (u.get(k)) q[k] = u.get(k); });
  if (u.get('same')) q.same = u.get('same') === '1';
  const okP = id => A.PLACES.some(p => p[0] === id);
  if (!okP(q.pick)) q.pick = 'air'; if (!okP(q.drop)) q.drop = q.pick;
  if (!TIMES.includes(q.t1)) q.t1 = '10:30'; if (!TIMES.includes(q.t2)) q.t2 = '10:30';
  const okD = s => /^20\d\d-\d\d-\d\d$/.test(s) && !isNaN(new Date(s + 'T12:00:00')); if (!okD(q.d1)) q.d1 = addD(today(), 2); if (!okD(q.d2)) q.d2 = addD(q.d1, 5);
  if (q.d1 < today()) { q.d1 = addD(today(), 2); }
  if (q.d2 <= q.d1) q.d2 = addD(q.d1, 3);
  if (q.same) q.drop = q.pick;
  if (!RES.includes(q.res)) q.res = 'MA'; if (!['21', '26'].includes(q.age)) q.age = '26'; // a link can carry anything: only known values reach the page
  return q;
}
let Q = getQ();
const saveQ = () => SS('amk-q', Q); if (/[?&]d1=/.test(location.search)) saveQ();
const qs = () => new URLSearchParams({ pick: Q.pick, drop: Q.same ? Q.pick : Q.drop, same: Q.same ? 1 : 0, d1: Q.d1, t1: Q.t1, d2: Q.d2, t2: Q.t2, age: Q.age, res: Q.res }).toString();
const days = () => Math.max(1, Math.ceil((Date.parse(`${Q.d2}T${Q.t2}:00Z`) - Date.parse(`${Q.d1}T${Q.t1}:00Z`)) / 864e5));
const factor = n => { let f = 1; for (const [d, x] of A.TIERS) if (n >= d) f = x; return f; };
// same rule on the server (_store.js price): own week/month price if set, else day price with the discount; a shorter stay never costs more than the next step
const flat = (c, n) => n >= 30 && c.month ? Math.round(c.month * n / 30) : n >= 7 && c.week ? Math.round(c.week * n / 7) : Math.round(c.day * factor(n) / 5) * 5 * n;
const priceOf = (c, n = days()) => Math.min(...[n, ...A.TIERS.map(x => x[0]).filter(d => d > n)].map(d => flat(c, d)));
const perDay = (c, n = days()) => Math.round(priceOf(c, n) / n);
const eur = v => Math.round(v / A.EUR);
const isFar = id => (A.PLACES.find(x => x[0] === id) || [])[2] === 'city', far = () => isFar(Q.pick) || (!Q.same && isFar(Q.drop)), hotel = () => Q.pick === 'hotel' || (!Q.same && Q.drop === 'hotel');
const canCard = () => !!(LIVE && LIVE.pay) && !far();
// full international number, whatever way the client typed it (0612…, 212612…, +33 6…, 0033 6…); '' when it cannot be right
const TLEN = { '+212': [9, 9], '+33': [9, 9], '+34': [9, 9], '+32': [8, 9], '+44': [9, 10], '+49': [7, 12], '+39': [8, 11], '+31': [9, 9], '+1': [10, 10] };
const telFull = (cc, v) => {
  const s = String(v).trim(), c = cc.slice(1), [lo, hi] = TLEN[cc] || [7, 12]; let d = s.replace(/\(0\)/, '').replace(/\D/g, '');
  if (s[0] === '+' || d.startsWith('00')) { d = d.replace(/^00/, ''); if (!d.startsWith(c)) return d.length >= 8 && d.length <= 15 ? '+' + d : ''; d = d.slice(c.length); }
  else if (d.startsWith(c) && d.length > hi) d = d.slice(c.length);
  if (cc !== '+39') d = d.replace(/^0+/, '');
  return d.length >= lo && d.length <= hi && (cc !== '+212' || /^[5-7]/.test(d)) ? '+' + c + d : '';
};
const telShow = (cc, v) => telFull(cc, v) || `${cc} ${v}`;
const telOk = (cc, v) => !!telFull(cc, v);
const placeName = id => { const p = A.PLACES.find(x => x[0] === id); return p ? (t('pl_' + id) !== 'pl_' + id ? t('pl_' + id) : p[1]) : id; };
const isAir = id => (A.PLACES.find(x => x[0] === id) || [])[2] === 'air';

/* ---------- i18n ---------- */
function capture() { $$('[data-i]').forEach(e => { if (!(e.dataset.i in FR)) FR[e.dataset.i] = e.textContent; }); $$('[data-ih]').forEach(e => { if (!(('h:' + e.dataset.ih) in FR)) FR['h:' + e.dataset.ih] = e.innerHTML; }); $$('[data-ip]').forEach(e => { if (!(('p:' + e.dataset.ip) in FR)) FR['p:' + e.dataset.ip] = e.getAttribute('placeholder'); }); $$('[data-ia]').forEach(e => { if (!(('a:' + e.dataset.ia) in FR)) FR['a:' + e.dataset.ia] = e.getAttribute('aria-label'); }); }
function applyLang() {
  A.CARS.forEach(c => { c.nm0 = c.nm0 || c.name; c.name = L === 'en' || L === 'es' ? c.nm0.replace(/ BVA\b/, ' Auto') : c.nm0; });
  R.classList.toggle('est', READY && !LIVE); $$('.indic').forEach(e => e.textContent = t('indic'));
  const D = (A.I18N || {})[L] || {};
  R.lang = L; R.dir = L === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i]').forEach(e => { const k = e.dataset.i; e.textContent = tidy(L === 'fr' ? FR[k] : (D[k] ?? FR[k])); });
  $$('[data-ih]').forEach(e => { const k = e.dataset.ih; e.innerHTML = L === 'fr' ? FR['h:' + k] : (D[k] ?? FR['h:' + k]); });
  $$('[data-ip]').forEach(e => { const k = e.dataset.ip; e.setAttribute('placeholder', L === 'fr' ? FR['p:' + k] : (D[k] ?? FR['p:' + k])); });
  $$('[data-ia]').forEach(e => { const k = e.dataset.ia; e.setAttribute('aria-label', L === 'fr' ? FR['a:' + k] : (D[k] ?? FR['a:' + k])); });
  if (LIVE) { ['t_t', 'v_p'].forEach(k => $$(`[data-i="${k}"]`).forEach(e => e.textContent = t('ov_' + k))); }
  ['t_n', 'l_n'].forEach(k => $$(`[data-i="${k}"]`).forEach(e => e.hidden = !!LIVE));
  if (LIVE && LIVE.pay) ['h_sub', 'ts3', 'ts3s', 'a1', 'cd4a', 'hw3p', 'cta_p'].forEach(k => $$(`[data-i="${k}"]`).forEach(e => e.textContent = t('ov_' + k)));
  const tt = $('title'); if (tt) { if (!FR.__title) FR.__title = tt.textContent; tt.textContent = L === 'fr' ? FR.__title : (D['title_' + PG] || FR.__title); }
  $$('[data-lang-label]').forEach(e => e.textContent = LANGS[L][1]);
  { const m = $('.mbar'); if (m) m.setAttribute('aria-label', { fr: 'Contact', en: 'Contact', es: 'Contacto', ar: 'اتصل بنا' }[L]); }
  $$('[data-cur-label]').forEach(e => e.textContent = CUR === 'EUR' ? '€ EUR' : 'DH');
  $$('[data-set-lang]').forEach(b => b.setAttribute('aria-current', b.dataset.setLang === L));
  $$('[data-set-cur]').forEach(b => b.setAttribute('aria-current', b.dataset.setCur === CUR));
}
function render() { applyLang(); $$('[data-wa-link]').forEach(a => a.href = WA(t('wa_hello'))); if (!B.querySelector('[data-sw]:focus-within')) renderSearch(); open24(); if (READY) ({ home, vehicules, recherche, reserver, tarifs, longue, compte, merci }[PG] || (() => 0))(); }

/* ---------- header ---------- */
function header() {
  const hd = $('.hd'), mb = $('.mbar'); let a0, b0; const sc = () => { const y = scrollY, a = y > 8, b = y > 320 || PG !== 'home'; if (a !== a0) hd && hd.classList.toggle('s', a0 = a); if (b !== b0) mb && mb.classList.toggle('on', b0 = b); }; addEventListener('scroll', sc, { passive: true }); sc();
  document.addEventListener('click', e => {
    const bl = e.target.closest('a[href*="reserver?car="]'); if (bl) SS('amk-car', (bl.getAttribute('href').match(/car=([^&]+)/) || [])[1]);
    const tg = e.target.closest('[data-dd]');
    $$('.dd.on').forEach(d => { if (!tg || d !== $('#' + tg.dataset.dd)) { d.classList.remove('on'); const b = $(`[data-dd="${d.id}"]`); b && b.setAttribute('aria-expanded', 'false'); } });
    if (tg) { const d = $('#' + tg.dataset.dd), on = !d.classList.contains('on'); d.classList.toggle('on', on); tg.setAttribute('aria-expanded', on); }
    const l = e.target.closest('[data-set-lang]'); if (l) { L = l.dataset.setLang; LS('amk-lang', L); closeDrawer(); render(); }
    const c = e.target.closest('[data-set-cur]'); if (c) { CUR = c.dataset.setCur; LS('amk-cur', CUR); closeDrawer(); render(); }
    const mn = e.target.closest('[data-menu]'); if (mn) { closeDrawer.back = mn; const d = $('#drawer'); d.classList.add('on'); mn.setAttribute('aria-expanded', 'true'); document.body.style.overflow = 'hidden'; hold(d); $('.x-btn', d).focus(); }
    if (e.target.closest('[data-close]')) closeDrawer();
    const sh = e.target.closest('[data-share]'); if (sh) share(sh.dataset.share);
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { closeDrawer(); closeModal(); $$('.dd.on').forEach(d => { d.classList.remove('on'); const b = $(`[data-dd="${d.id}"]`); if (b) { b.setAttribute('aria-expanded', 'false'); b.focus(); } }); } });
}
const hold = only => [...B.children].forEach(x => { x.inert = !!only && x !== only; }); // keyboard and taps stay inside the open window
const closeDrawer = () => { const d = $('#drawer'); if (d && d.classList.contains('on')) { d.classList.remove('on'); document.body.style.overflow = ''; hold(); const k = closeDrawer.back; if (k) { k.setAttribute('aria-expanded', 'false'); k.focus({ preventScroll: true }); } } };
function toast(m) { let e = $('.toast'); if (!e) { e = document.createElement('div'); e.className = 'toast'; e.setAttribute('role', 'status'); B.appendChild(e); } e.textContent = m; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2200); }
async function share(id) {
  const c = car(id), u = location.origin + location.pathname.replace(/[^/]*$/, '') + `reserver?car=${id}`;
  try { if (navigator.share) { await navigator.share({ title: `${c.name} · Amarok Car`, url: u }); return; } await navigator.clipboard.writeText(u); toast(t('copied')); } catch (e) { if (e && e.name === 'AbortError') return; const i = document.createElement('textarea'); i.value = u; B.appendChild(i); i.select(); const ok = document.execCommand('copy'); i.remove(); toast(ok ? t('copied') : u); }
}
function open24() { $$('[data-open]').forEach(e => e.textContent = t('open24')); }

/* ---------- search widget ---------- */
const placeOpts = sel => A.PLACES.map(p => `<option value="${p[0]}"${p[0] === sel ? ' selected' : ''}>${esc(placeName(p[0]))}</option>`).join('');
const timeOpts = sel => TIMES.map(x => `<option${x === sel ? ' selected' : ''}>${x}</option>`).join('');
function swHTML(id) {
  return `<form class="sw${Q.same ? '' : ' two'}" data-sw novalidate>
  <div class="sw-grid">
    <div class="fl"><div class="lb"><label for="${id}p">${t('sw_place')}</label><label class="chk"><input type="checkbox" data-same ${Q.same ? 'checked' : ''}>${t('sw_same')}</label></div>
      <div class="box">${ic('pin')}<select id="${id}p" data-k="pick">${placeOpts(Q.pick)}</select>${ic('chev-d', 's chev')}</div></div>
    <div class="fl sw-ret"><div class="lb"><label for="${id}r">${t('sw_ret')}</label></div>
      <div class="box">${ic('pin')}<select id="${id}r" data-k="drop">${placeOpts(Q.drop)}</select>${ic('chev-d', 's chev')}</div></div>
    <div class="fl"><div class="lb"><span id="${id}l1">${t('sw_dep')}</span></div>
      <div class="box dt"><label class="d">${ic('cal')}<span data-fd="d1">${fmt(Q.d1)}</span><input type="date" data-k="d1" value="${Q.d1}" min="${today()}" aria-labelledby="${id}l1"></label><div class="t"><select data-k="t1" aria-label="${t('sw_time1')}">${timeOpts(Q.t1)}</select></div></div></div>
    <div class="fl"><div class="lb"><span id="${id}l2">${t('sw_back')}</span></div>
      <div class="box dt"><label class="d">${ic('cal')}<span data-fd="d2">${fmt(Q.d2)}</span><input type="date" data-k="d2" value="${Q.d2}" min="${addD(Q.d1, 1)}" aria-labelledby="${id}l2"></label><div class="t"><select data-k="t2" aria-label="${t('sw_time2')}">${timeOpts(Q.t2)}</select></div></div></div>
    <button class="btn btn-red sw-go" type="submit">${ic('search')}${t('sw_go')}</button>
  </div>
  <div class="sw-row">
    <label class="mini">${t('sw_age')} <b data-mv="age">${iso2(Q.age === '21' ? '21-25' : '26+')}</b>${ic('chev-d', 's')}<select data-k="age" aria-label="${t('sw_age')}"><option value="21"${Q.age === '21' ? ' selected' : ''}>21-25</option><option value="26"${Q.age !== '21' ? ' selected' : ''}>26+</option></select></label>
    <label class="mini">${t('sw_res')} <b data-mv="res">${t('c_' + Q.res)}</b>${ic('chev-d', 's')}<select data-k="res" aria-label="${t('sw_res')}">${RES.map(r => `<option value="${r}"${r === Q.res ? ' selected' : ''}>${t('c_' + r)}</option>`).join('')}</select></label>
    <span class="sp"></span>
    <a class="manage" href="${P}compte">${t('sw_manage')}</a>
  </div>
  <p class="err" data-err role="alert"></p>
  </form>`;
}
function renderSearch() {
  $$('[data-search]').forEach((el, n) => { el.innerHTML = swHTML('sw' + n); bindSearch($('[data-sw]', el)); });
}
function bindSearch(f) {
  f.addEventListener('change', e => {
    $('[data-err]', f).classList.remove('on');
    const k = e.target.dataset.k;
    if (e.target.hasAttribute('data-same')) { Q.same = e.target.checked; if (Q.same) Q.drop = Q.pick; f.classList.toggle('two', !Q.same); saveQ(); return; }
    if (!k) return; Q[k] = e.target.value;
    if (k === 'pick' && Q.same) Q.drop = Q.pick;
    if (k === 'd1') { if (!Q.d1 || Q.d1 < today()) Q.d1 = today(); if (Q.d2 <= Q.d1) { Q.d2 = addD(Q.d1, 3); $('[data-k=d2]', f).value = Q.d2; } $('[data-k=d2]', f).min = addD(Q.d1, 1); }
    if (k === 'd2' && Q.d2 <= Q.d1) { Q.d2 = addD(Q.d1, 1); e.target.value = Q.d2; }
    $$('[data-fd]', f).forEach(s => s.textContent = fmt(Q[s.dataset.fd]));
    $('[data-mv=age]', f).textContent = iso2(Q.age === '21' ? '21-25' : '26+'); $('[data-mv=res]', f).textContent = t('c_' + Q.res);
    saveQ();
  });
  $$('input[type=date]', f).forEach(i => i.addEventListener('click', () => { try { i.showPicker(); } catch (e) { } }));
  f.addEventListener('submit', e => {
    e.preventDefault();
    const er = $('[data-err]', f);
    const now = new Date(), hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    if (Q.d1 === today() && Q.t1 <= hm) { er.textContent = t('err_past'); er.classList.add('on'); return; }
    if (Date.parse(`${Q.d2}T${Q.t2}:00Z`) <= Date.parse(`${Q.d1}T${Q.t1}:00Z`)) { er.textContent = t('err_dates'); er.classList.add('on'); return; }
    er.classList.remove('on'); saveQ();
    const cid = new URLSearchParams(location.search).get('car');
    location.href = PG === 'reserver' && cid ? `${P}reserver?car=${cid}&${qs()}` : `${P}recherche?${qs()}`;
  });
}

/* ---------- car card ---------- */
const gearT = c => c.gear ? t('gear_' + c.gear) : '', fuelT = c => c.fuel ? t('fuel_' + c.fuel) : '';
const kind = c => [t('cat_' + c.cat), gearT(c)].filter(Boolean).join(' · ');
function card(c, opt = {}) {
  const [p, u] = moneyParts(perDay(c, 15));
  return `<article class="card rv">${opt.badge !== false ? `<span class="badge">${t('cat_' + c.cat)}</span>` : ''}
  ${opt.share ? `<button class="share" type="button" data-share="${c.id}" aria-label="${t('share')} ${esc(c.name)}">${ic('share')}</button>` : ''}
  <div class="ph"><img${raw(c)} src="${img(c)}" alt="${esc(c.name)}" loading="lazy" width="640" height="400">${opt.wm ? `<span class="wm" aria-hidden="true">${t('cat_' + c.cat)}</span>` : ''}</div>
  <div class="bd">${opt.kind ? `<span class="kind">${kind(c)}</span>` : ''}
    <h3>${esc(c.name)}${opt.kind ? '' : ` <small>${t('similar')}</small>`}</h3>
    <div class="specs"><span>${ic('users')}${c.seats}</span>${opt.kind ? `${c.fuel ? `<span>${ic('fuel')}${fuelT(c)}</span>` : ''}<span>${ic('snow')}${t('ac')}</span>` : c.gear ? `<span>${ic('gear')}${gearT(c)}</span>` : `<span>${ic('snow')}${t('ac')}</span>`}</div>
    <div class="ft"><div class="price"><small>${opt.kind ? t('from_up') : t('from')}</small><b>${p}</b> <em>${u}/${t('day')}</em></div>
    <a class="btn btn-red btn-sm" href="${P}reserver?car=${c.id}&${qs()}">${opt.kind ? t('see') : t('select')} ${ic('chev-r', 's flip')}</a></div>
  </div></article>`;
}
function home() { const g = $('#featured'); if (g) g.innerHTML = A.FEATURED.map(id => card(car(id))).join(''); reveal(); }

/* ---------- vehicules ---------- */
let CAT = 'all', QTXT = '';
function vehicules() {
  const ch = $('#fleet-chips'); if (!ch) return;
  const cats = ['all', 'eco', 'suv', 'city', 'van', 'family', 'premium'];
  ch.innerHTML = cats.map(c => `<button class="chip" type="button" data-cat="${c}" aria-pressed="${CAT === c}">${t(c === 'all' ? 'all' : 'cat_' + c)}</button>`).join('');
  ch.onclick = e => { const b = e.target.closest('[data-cat]'); if (b) { CAT = b.dataset.cat; vehicules(); } };
  const q = $('#fleet-q'); q.oninput = () => { QTXT = q.value; grid(); };
  grid();
  function grid() {
    const norm = v => String(v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const s = norm(QTXT).trim();
    const hay = c => norm([c.name, c.id, c.cat, c.fuel, t('cat_' + c.cat), gearT(c), fuelT(c), c.seats + ' ' + t('places'), c.gear === 'auto' ? 'auto bva automatic' : ''].join(' ')), inCat = A.CARS.filter(c => CAT === 'all' || c.cat === CAT);
    let list = inCat.filter(c => !s || hay(c).includes(s)); if (!list.length) list = inCat.filter(c => s.split(/\s+/).every(w => (' ' + hay(c)).includes(' ' + w))); // « duster automatique »
    $('#fleet-count').textContent = tf('n_cars', list.length);
    $('#fleet-grid').innerHTML = list.length ? list.map(c => card(c, { kind: 1, share: 1, badge: true })).join('') : `<p class="empty">${t('no_car')}</p>`;
    reveal();
  }
}

/* ---------- trip bar + steps ---------- */
function steps(n) {
  return `<div class="steps"><div class="w"><ol>${[1, 2, 3].map(i => `<li class="${i < n ? 'ok' : i === n ? 'on' : ''}"><span class="n">${i < n ? ic('check', 's') : i}</span>${t('step' + i)}</li>`).join('')}</ol></div></div>`;
}
function tripBar() {
  const leg = (k, p, d, h) => `<div class="leg"><span class="k">${t(k)}</span><span class="pl">${esc(placeName(p))}</span><span class="dd2">${fmtUp(d)}</span><span class="tt">${h}</span><button class="ed" type="button" data-edit aria-label="${t('edit_search')}">${ic('edit')}</button></div>`;
  return `<div class="trip"><div class="w">${leg('dep', Q.pick, Q.d1, Q.t1)}${leg('ret', Q.same ? Q.pick : Q.drop, Q.d2, Q.t2)}</div></div>`;
}
function modalSearch() {
  let m = $('#mod'); if (!m) { m = document.createElement('div'); m.id = 'mod'; m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', t('edit_search')); B.appendChild(m); m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-x]')) closeModal(); }); }
  m.innerHTML = `<div class="in"><button class="x-btn" type="button" data-x aria-label="${t('close')}">${ic('x')}</button><div data-msearch></div></div>`;
  $('[data-msearch]', m).innerHTML = swHTML('ms'); bindSearch($('[data-sw]', m));
  modalSearch.back = document.activeElement; m.classList.add('on'); B.style.overflow = 'hidden'; hold(m); $('.x-btn', m) && $('.x-btn', m).focus();
}
const closeModal = () => { const m = $('#mod'); if (m && m.classList.contains('on')) { m.classList.remove('on'); B.style.overflow = ''; hold(); const k = modalSearch.back; if (k && k.isConnected) k.focus({ preventScroll: true }); } };

/* ---------- recherche (results) ---------- */
const F = { cat: 'all', auto: false, big: false, sort: 'price' };
function recherche() {
  const root = $('#search-root'); if (!root) return;
  const n = days();
  root.innerHTML = steps(1) + tripBar() + `<div class="filters"><div class="w">
    <label class="f"><span class="sr">${t('filter_cat')}</span><select data-f="cat">${['all', 'eco', 'city', 'suv', 'family', 'van', 'premium'].map(c => `<option value="${c}"${F.cat === c ? ' selected' : ''}>${t(c === 'all' ? 'all_cars' : 'cat_' + c)}</option>`).join('')}</select>${ic('chev-d', 's chev')}</label>
    <label class="f chk" style="color:var(--ink)"><input type="checkbox" data-f="auto"${F.auto ? ' checked' : ''}>${t('f_auto')}</label>
    <label class="f chk" style="color:var(--ink)"><input type="checkbox" data-f="big"${F.big ? ' checked' : ''}>${t('f_big')}</label>
    <label class="f"><span class="sr">${t('sort')}</span><select data-f="sort"><option value="price"${F.sort === 'price' ? ' selected' : ''}>${t('sort_up')}</option><option value="price-d"${F.sort === 'price-d' ? ' selected' : ''}>${t('sort_down')}</option><option value="small"${F.sort === 'small' ? ' selected' : ''}>${t('sort_small')}</option><option value="big"${F.sort === 'big' ? ' selected' : ''}>${t('sort_big')}</option></select>${ic('chev-d', 's chev')}</label>
    <span class="cnt" data-cnt></span></div></div><div class="w"><div class="res" data-res></div></div>`;
  $$('[data-edit]', root).forEach(b => b.onclick = modalSearch);
  $$('[data-f]', root).forEach(i => i.onchange = () => { const k = i.dataset.f; F[k] = i.type === 'checkbox' ? i.checked : i.value; list(); });
  list();
  function list() {
    let l = A.CARS.filter(c => (F.cat === 'all' || c.cat === F.cat) && (!F.auto || c.gear === 'auto') && (!F.big || c.seats > 5));
    const sz = c => c.seats * 10 + c.bags + (c.cat === 'van' ? 45 : 0); // a van has 2 seats but is not a small car
    l.sort(F.sort === 'price' ? (a, b) => priceOf(a, n) - priceOf(b, n) : F.sort === 'price-d' ? (a, b) => priceOf(b, n) - priceOf(a, n) : F.sort === 'small' ? (a, b) => sz(a) - sz(b) : (a, b) => sz(b) - sz(a));
    l.sort((a, b) => (free(b) > 0) - (free(a) > 0)); // booked-out cars go last
    $('[data-cnt]', root).textContent = `${tf('n_cars', l.length)} · ${tf('n_days', n)}`;
    $('[data-res]', root).innerHTML = l.length ? l.map(c => row(c, n)).join('') : `<p class="empty" style="margin-top:30px">${t('no_car')}</p>`;
  }
  function row(c, n) {
    const pd = perDay(c, n), tot = priceOf(c, n), [p, u] = moneyParts(pd), totS = money(tot);
    const out = free(c) < 1, low = LIVE && (LIVE.low || []).includes(c.id);
    return `<article class="rw${out ? ' out' : ''}"><div class="info"><div class="nm"><h2>${esc(c.name)}</h2>${c.top ? `<span class="topb">${c.top === 1 ? t('top1') : t('top3')}</span>` : ''}</div>
      <p class="sim">${t('similar_up')} · ${t('cat_' + c.cat)}</p>
      <span class="tag">${ic(isAir(Q.pick) ? 'plane' : 'key', 's')}${isAir(Q.pick) ? t('at_terminal') : t('at_place')}</span>${low ? `<span class="left">${t('last_one')}</span>` : ''}
      <div class="specs"><span title="${t('doors')}">${ic('door')}${c.doors}</span><span title="${t('places')}">${ic('users')}${c.seats}</span><span title="${t('bags')}">${ic('bag')}${c.bags}</span><span>${ic('snow')}${t('ac')}</span>${c.gear ? `<span>${ic('gear')}${gearT(c)}</span>` : ''}${c.fuel ? `<span>${ic('fuel')}${fuelT(c)}</span>` : ''}</div></div>
      <div class="img"><img${raw(c)} src="${img(c)}" alt="${esc(c.name)}" loading="lazy" width="640" height="400"><p class="cap">${esc(c.name)} · ${t('similar')}</p></div>
      <div class="pbox"><div class="hd2">${t(canCard() ? 'pay_at2' : 'pay_at')}</div><div class="in"><div class="pp"><b>${p}</b><em> ${u}/${t('day')}</em><small>${totS} · ${tf('n_days', n)} · ${other(tot, '≈ ')}${LIVE ? '' : `<br>${t('est_w')}`}</small></div>
      <ul class="ticks"><li>${t(drvFree() ? 'drv_free' : 'inc_driver')}</li><li>${t(canCard() ? 'inc_nopay2' : 'inc_nopay')}</li><li>${t('inc_cancel')}</li></ul>
      ${out ? `<span class="btn btn-off">${t('sold_out')}</span>` : `<a class="btn btn-red" href="${P}reserver?car=${c.id}&${qs()}">${t('select')}</a>`}</div></div>
      <p class="note2">${far() ? t('dlv') + COL() + t('quote') : tf(LIVE ? 'all_in' : 'est_in', n)}</p></article>`;
  }
}

/* ---------- reserver (options + driver) ---------- */
let BK = null;
const ME = ['fn', 'ln', 'cc', 'tel', 'bd', 'nat']; // the driver stays filled in when the client picks another car
function reserver() {
  const root = $('#book-root'); if (!root) return;
  const asked = new URLSearchParams(location.search).get('car'); if (asked && !car(asked)) { location.replace(`${P}recherche?${qs()}`); return; } // hidden or unknown car
  const id = asked || SS('amk-car'); const c = car(id) || A.CARS[0];
  const sv = SS('amk-bk-' + c.id) || {}, out = free(c) < 1 && !sv.ref; // his own unpaid attempt holds the car: the server decides
  if (sv.step === 4 && !['reload', 'back_forward'].includes((performance.getEntriesByType('navigation')[0] || {}).type) && !BK) { sv.step = 2; sv.ref = ''; sv.opts = LIVE && A.OPTS.some(o => o.id === 'driver' && o.free) ? { driver: 1 } : {}; }
  if (!BK || BK.car !== c.id) BK = Object.assign({ car: c.id, opts: LIVE && A.OPTS.some(o => o.id === 'driver' && o.free) ? { driver: 1 } : {}, step: 2, more: false, fn: '', ln: '', cc: '+212', tel: '', fl: '', adr: '', bd: '', nat: '', note: '', pay: 'agency', ref: '' }, SS('amk-me') || {}, sv);
  if (BK.ref && BK.step === 3 && SS('amk-paid') === BK.ref) { location.replace(`${P}merci?ref=${BK.ref}`); return; } // "Back" after paying: show the paid booking, never the pay button again
  const n = days(), base = priceOf(c, n);
  const optPrice = o => !LIVE || o.free ? 0 : o.once ? o.once : o.day * n;
  const extras = A.OPTS.filter(o => BK.opts[o.id]).reduce((s, o) => s + optPrice(o), 0);
  const total = base + extras, dep = c.deposit || A.DEPOSIT[c.cat];
  if (BK.pay === 'card' && !canCard()) BK.pay = 'agency';
  // in euros the lines are rounded first, then added, so the total is always the sum the client sees
  const totalS = CUR === 'EUR' ? iso2(`${nf(eur(base) + A.OPTS.filter(o => BK.opts[o.id]).reduce((x, o) => x + eur(optPrice(o)), 0))} €`) : money(total);
  const save = () => { SS('amk-bk-' + c.id, BK); SS('amk-me', ME.reduce((o, k) => (o[k] = BK[k], o), {})); };
  const sum = `<aside class="sum"><span class="k">${t('rent_info')}</span><div class="img"><img${raw(c)} src="${img(c)}" alt="${esc(c.name)}" width="640" height="400"></div>
    <h2>${esc(c.name)} <small>${t('similar')}</small></h2><p class="meta"><b>${t('cat_' + c.cat)}</b>${c.gear ? ' · ' + gearT(c) : ''} · ${L === 'ar' && c.seats === 2 ? 'مقعدان' : c.seats + ' ' + t('places')} · ${bagsT(c.bags)}</p>
    <div class="lg"><b>${t('dep')}${COL().trimEnd()}</b> ${esc(placeName(Q.pick))}<br>${fmt(Q.d1, { day: 'numeric', month: 'short', year: 'numeric' })} · ${Q.t1}</div>
    <div class="lg"><b>${t('ret')}${COL().trimEnd()}</b> ${esc(placeName(Q.same ? Q.pick : Q.drop))}<br>${fmt(Q.d2, { day: 'numeric', month: 'short', year: 'numeric' })} · ${Q.t2}</div>
    <span class="k">${t('price_detail')}</span>
    <div><div class="prow"><span>${tf('rate_n', n)}</span><b>${money(base)}</b></div>${A.OPTS.filter(o => BK.opts[o.id]).map(o => `<div class="prow"><span>${t('o_' + o.id)}</span><b>${!LIVE ? t('quote') : o.free ? t('free') : money(optPrice(o))}</b></div>`).join('')}
    ${far() ? `<div class="prow"><span>${t('dlv')}</span><b>${t('quote')}</b></div>` : ''}
    <div class="prow dep"><span>${t('deposit')}</span><b>${money(dep)}</b></div></div>
    <span class="k">${t('final')}</span><div class="final"><span>${t(BK.pay === 'card' ? 'pay_online' : 'pay_pickup')}</span><span class="amt">${totalS}</span></div><p class="eq">${other(total, '≈ ')}</p>${LIVE ? '' : `<p class="est">${t('indic')}</p>`}</aside>`;
  const fld = (k, lab, type = 'text', extra = '') => `<div class="ff" data-ff="${k}"><label for="b-${k}">${t(lab)}</label><input id="b-${k}" type="${type}" value="${esc(BK[k])}" data-b="${k}" ${extra}><p class="er">${t('req')}</p></div>`;
  let main;
  if (BK.step === 2) main = `<div style="display:grid;gap:16px">
    ${out ? `<div class="promo full">${ic('cal')}<span>${t('err_full')} <a class="lnk" href="${P}recherche?${qs()}">${t('see_others')}</a></span></div>` : `<div class="promo">${ic('gift')}${t(drvFree() ? 'drv_free2' : 'promo')}</div>`}
    <details class="inc" open><summary>${ic('check')}${t('inc_title')}${ic('chev-d', 's chev')}</summary><ul class="ticks">${['b1', 'b2', 'b3', isAir(Q.pick) ? 'b4' : isFar(Q.pick) ? '' : Q.pick === 'agence' ? '' : 'b4b', Date.parse(`${addD(Q.d1, -1)}T${Q.t1}:00`) > Date.now() ? 'b5' : ''].filter(Boolean).map(k => `<li>${tf(k, fmt(addD(Q.d1, -1)) + ' · ' + Q.t1)}</li>`).join('')}</ul></details>
    ${far() ? `<div class="promo soft">${ic('route')}<span>${t('far_note')}</span></div>` : ''}${Q.age === '21' ? `<div class="promo soft">${ic('id')}<span>${t('age_note')}</span></div>` : ''}
    <section class="panel" aria-label="${t('driver')}"><div class="g2">${fld('fn', 'fn', 'text', 'autocomplete="given-name"')}${fld('ln', 'ln', 'text', 'autocomplete="family-name"')}
      <div class="ff" data-ff="tel"><label for="b-tel">${t('tel')}</label><div class="telf"><select dir="ltr" data-b="cc" aria-label="${t('cc')}">${['+212', '+33', '+34', '+32', '+44', '+49', '+39', '+31', '+1'].map(x => `<option${x === BK.cc ? ' selected' : ''}>${x}</option>`).join('')}</select><input id="b-tel" type="tel" inputmode="tel" autocomplete="tel-national" value="${esc(BK.tel)}" data-b="tel"></div>${OT && OT.on ? OT.hint() : `<p class="hint" data-th>${t('tel_hint')}</p>`}<p class="er">${t('req_tel')}</p></div>
      ${isAir(Q.pick) ? fld('fl', 'flight') : ''}${hotel() ? fld('adr', 'adr', 'text', 'autocomplete="street-address" maxlength="160"') : ''}</div>
      <button class="more-btn" type="button" data-more>${BK.more ? '−' : '+'} ${t('more')}<small>${t('more_s')}</small></button>
      ${BK.more ? `<div class="g2" style="margin-top:12px">${fld('bd', 'bdate', 'date')}${fld('nat', 'nat')}<div class="ff" style="grid-column:1/-1"><label for="b-note">${t('msg')}</label><textarea id="b-note" maxlength="500" data-b="note">${esc(BK.note)}</textarea></div></div>` : ''}
    </section>
    <section><h2 style="font-size:24px;font-weight:900;margin:10px 0 14px">${t('opts')}</h2><div class="opts">${A.OPTS.map(o => `<label class="opt${BK.opts[o.id] ? ' on' : ''}"><span class="chk"><input type="checkbox" data-o="${o.id}"${BK.opts[o.id] ? ' checked' : ''}></span>${ic(o.ic, 'ic')}<span><b>${t('o_' + o.id)}</b><small>${o.once ? t('once') : LIVE && !o.free ? tf('per_day', money(o.day), money(o.day * n)) : ''}</small></span><span class="pr">${!LIVE ? t('quote') : o.free ? `<span class="free">${t('free_up')}</span>` : iso2('+' + money(optPrice(o)))}</span></label>`).join('')}</div>
    <p class="hint" style="margin-top:10px;color:var(--mute);font-size:14px">${t(canCard() ? 'opts_note2' : 'opts_note')}</p></section></div>`;
  else if (BK.step === 3) main = `<section class="panel"><h2>${t('pay_title')}</h2><div class="payc">${canCard() ? `<label class="pay${BK.pay === 'card' ? ' on' : ''}"><input type="radio" name="pay" value="card"${BK.pay === 'card' ? ' checked' : ''}><span><b>${t('pay_card')}</b><small>${t('pay_card_s')}</small></span></label>` : ''}<label class="pay${BK.pay !== 'card' ? ' on' : ''}"><input type="radio" name="pay" value="agency"${BK.pay !== 'card' ? ' checked' : ''}><span><b>${t('pay_agency')}</b><small>${t(canCard() ? 'pay_agency_s2' : 'pay_agency_s')}</small></span></label></div><p class="err2" data-berr role="alert" hidden></p>
    <div class="final" style="margin-top:18px"><span>${t('total')}</span><span class="amt">${totalS}</span></div>
    <p style="color:var(--mute);font-size:14.5px;margin-top:14px">${BK.pay !== 'card' && OT && OT.on ? OT.t('cn') : t(BK.pay === 'card' ? 'card_note' : 'confirm_note')}${BK.pay === 'card' && CUR === 'EUR' ? ` ${tf('card_dh', iso2(nf(total) + '\u00a0DH'))}` : ''}</p>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:20px"><button class="btn btn-line" type="button" data-back>${ic('chev-r', 's flip-back')} ${t('back')}</button></div></section>`;
  else main = `${doneBox(BK.vf, BK.ref, WA(msg(c, n, totalS)), BK.lost, BK.nocard)}
    <p style="margin-top:18px"><a class="lnk" href="/" data-reset>${t('new_bk')}</a></p></div>`;
  root.innerHTML = steps(BK.step === 4 ? 4 : BK.step) + tripBar() + (BK.step === 4 ? `<div class="w">${main}</div>` : `<div class="w"><div class="bk">${sum}${main}</div></div>
    <div class="cbar"><div class="w"><div class="tot"><small>${t('total')}</small><b>${totalS}</b></div><button class="btn btn-red" type="button" data-next${out ? ' disabled' : ''}>${out ? t('sold_out') : BK.step === 2 ? t('continue') : BK.pay === 'card' ? t('pay_now') : t('confirm')}</button><span class="msg">${t(BK.pay === 'card' ? 'cbar_msg3' : BK.step === 2 ? (canCard() ? 'cbar_msg4' : 'cbar_msg') : 'cbar_msg2')}</span></div></div>`);
  $$('[data-edit]', root).forEach(b => b.onclick = modalSearch);
  $$('[data-b]', root).forEach(i => i.oninput = () => { BK[i.dataset.b] = i.value; i.closest('.ff') && i.closest('.ff').classList.remove('bad'); save(); });
  $$('[data-o]', root).forEach(i => i.onchange = () => { BK.opts[i.dataset.o] = i.checked ? 1 : 0; save(); reserver(); });
  $$('[name=pay]', root).forEach(i => i.onchange = () => { BK.pay = i.value; save(); reserver(); });
  const mb = $('[data-more]', root); if (mb) mb.onclick = () => { BK.more = !BK.more; save(); reserver(); };
  const bb = $('[data-back]', root); if (bb) bb.onclick = () => { BK.step = 2; save(); reserver(); scrollTo(0, 0); };
  const rs = $('[data-reset]', root); if (rs) rs.onclick = () => { try { sessionStorage.removeItem('amk-bk-' + c.id); } catch (e) { } };
  const nx = $('[data-next]', root); if (nx) nx.onclick = () => {
    if (Date.parse(`${Q.d1}T${Q.t1}`) < Date.now()) { toast(t('err_past')); modalSearch(); return; }
    if (BK.step === 2) {
      const bad = []; ['fn', 'ln'].forEach(k => { if (!BK[k].trim()) bad.push(k); });
      
      if (!telOk(BK.cc, BK.tel)) bad.push('tel');
      if (hotel() && !BK.adr.trim()) bad.push('adr');
      const young = BK.bd && `${+BK.bd.slice(0, 4) + 21}${BK.bd.slice(4)}` > Q.d1; if (young) { bad.push('bd'); if (!BK.more) { BK.more = true; save(); reserver(); $('[data-next]').click(); return; } }
      $$('.ff', root).forEach(f => f.classList.toggle('bad', bad.includes(f.dataset.ff)));
      
      const b2 = $('[data-ff=bd] .er', root); if (b2) b2.textContent = t('age_min');
      if (bad.length) { const f = $(`[data-ff=${bad[0]}]`, root); f.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => { const i = $('input', f); i && i.focus({ preventScroll: true }); }, 400); return; }
      BK.step = 3; save(); try { history.pushState({ st: 3 }, ''); } catch (e) { } reserver(); scrollTo({ top: 0, behavior: 'smooth' });
    } else if (BK.step === 3) {
      confirmBk(c, n, total, nx, save, totalS);
    }
  };
}
function msg(c, n, total) {
  const o = A.OPTS.filter(x => BK.opts[x.id]).map(x => t('o_' + x.id)).join(L === 'ar' ? '، ' : ', ');
  return [tf('wa_hi'), `${t('wa_ref')}${COL()}${BK.ref}`, `${t('wa_car')}${COL()}${c.name} (${[t('cat_' + c.cat), gearT(c)].filter(Boolean).join(L === 'ar' ? '، ' : ', ')})`,
    `${t('dep')}${COL()}${placeName(Q.pick)} · ${fmt(Q.d1)} ${Q.t1}`, `${t('ret')}${COL()}${placeName(Q.same ? Q.pick : Q.drop)} · ${fmt(Q.d2)} ${Q.t2}`,
    `${t('wa_days')}${COL()}${n}`, o ? `${t('wa_opts')}${COL()}${o}${LIVE ? '' : ` (${t('quote')})`}` : '', `${t('total')}${COL()}${total}${CUR === 'EUR' && BK.dh ? ` ≈ ${iso2(nf(BK.dh) + ' DH')}` : ''} (${LIVE ? '' : t('est_w') + ' · '}${t('pay_pickup')})`, far() ? `${t('dlv')}${COL()}${t('quote')}` : '',
    `${t('wa_name')}${COL()}${BK.fn} ${BK.ln}`, `${t('tel')}${COL()}${telShow(BK.cc, BK.tel)}`, BK.fl && isAir(Q.pick) ? `${t('flight_s')}${COL()}${BK.fl}` : '', hotel() && BK.adr ? `${t('adr')}${COL()}${BK.adr}` : '', `${t('wa_age')}${COL()}${iso2(Q.age === '21' ? '21-25' : '26+')}`, BK.bd ? `${t('bdate')}${COL()}${fmt(BK.bd)}` : '', BK.nat ? `${t('nat')}${COL()}${BK.nat}` : '', BK.note ? `${t('msg')}${COL()}${BK.note}` : ''].filter(Boolean).join('\n');
}
const last4 = tel => (String(tel || '').replace(/\D/g, '').match(/\d{4}$/) || [''])[0]; // the reference carries the end of the client's number: AMK-5678-K7PQ
const newRef = tel => { const e = last4(tel); return 'AMK-' + (e && e + '-') + [...crypto.getRandomValues(new Uint8Array(e ? 4 : 6))].map(b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join(''); };
const payload = (c, total, channel) => JSON.stringify({ action: 'create', ref: BK.ref, channel, car: c.id, carName: c.name, from: Q.d1, to: Q.d2, h1: Q.t1, h2: Q.t2, city: Q.pick, ret: Q.same ? Q.pick : Q.drop, opts: A.OPTS.filter(x => BK.opts[x.id]).map(x => x.id), shown: total, live: !!LIVE, age: Q.age, addr: hotel() ? BK.adr : '', nat: BK.nat, bd: BK.bd, drv: !!BK.opts.driver, seat: BK.opts.baby ? 'bebe' : BK.opts.child || BK.opts.booster ? 'enfant' : '', fl: isAir(Q.pick) ? BK.fl : '', fn: BK.fn, ln: BK.ln, cc: '', tel: telShow(BK.cc, BK.tel), vt: BK.vt || '', note: [Q.res && Q.res !== 'MA' && 'Réside en : ' + (A.S.fr['c_' + Q.res] || Q.res), BK.note].filter(Boolean).join(' · '), lang: L });
// a short cut of the connection: tried once more by itself
const post2 = async body => { let r = await post(body).catch(() => null); if (!r || r.status >= 500) { await new Promise(z => setTimeout(z, 1500)); r = await post(body).catch(() => null); } return r; };
const post = body => fetch('/api/booking', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body });
function toWA(c, n, total) { const a = document.createElement('a'); a.href = WA(msg(c, n, total)); a.target = '_blank'; a.rel = 'noopener'; B.appendChild(a); a.click(); a.remove(); }
// WhatsApp code before the request leaves. Off (no key) = nothing changes. Returns false when the client must stay on the page.
const OT = window.AmkOtp;
async function proveTel(cc, tel, o) {
  const r = await OT.ask(phoneE(cc, tel), telShow(cc, tel)); if (!r || r.edit) return r ? 'edit' : false;
  o.vt = r.vt || ''; o.vf = r.off ? undefined : r.vt ? 1 : 0; return true;
}
if (OT) OT.ready.then(on => { if (on) $$('[data-th]').forEach(e => { e.outerHTML = OT.hint(); }); });
const phoneE = (cc, tel) => telShow(cc, tel).replace(/[^\d+]/g, '');
const doneBox = (vf, ref, wa, lost, nocard) => `<div class="done"><div class="ok${lost ? ' no' : ''}">${ic(lost ? 'wa' : 'check', 'l')}</div><h2>${t(lost ? 'lost_t' : 'done_t')}</h2>${vf === undefined ? '' : `<p style="margin:0 0 14px">${OT.badge(vf)}</p>`}<span class="ref">${ref}</span><p>${nocard ? t('err_pay') : lost ? t('lost_p') : vf === undefined ? t('done_p') : OT.t(vf ? 'dv' : 'dn')}</p>
    <div class="row">${vf === 0 ? '' : `<a class="btn btn-wa"${vf ? ' style="background:#17703D;box-shadow:none"' : ''} href="${wa}" target="_blank" rel="noopener">${ic('wa', 'waf')} ${vf ? OT.t('wa') : t('open_wa')}</a>`}<a class="btn btn-line" href="tel:${A.PHONE}">${ic('phone')} ${t('call')}</a></div>`;
async function confirmBk(c, n, total, btn, save, shown) {
  if (OT && OT.on && BK.pay !== 'card') {
    const r = await proveTel(BK.cc, BK.tel, BK); if (!r) return; save();
    if (r === 'edit') { BK.step = 2; save(); reserver(); const f = $('[data-ff=tel]'); f.scrollIntoView({ block: 'center' }); setTimeout(() => $('input', f).focus({ preventScroll: true }), 80); return; }
  } else { delete BK.vt; delete BK.vf; }
  BK.lost = 0; BK.nocard = 0;
  const done = () => { BK.step = 4; save(); reserver(); scrollTo({ top: 0, behavior: 'smooth' }); };
  const fail = k => { const e = $('[data-berr]'); btn.disabled = false; btn.textContent = t(BK.pay === 'card' ? 'pay_now' : 'confirm'); if (e) { e.innerHTML = esc(t(k)) + (['err_net', 'err_many'].includes(k) ? ` <a class="lnk" href="${WA(msg(c, n, shown))}" target="_blank" rel="noopener">${t('open_wa')}</a>` : k === 'err_full' ? ` <a class="lnk" href="${P}recherche?${qs()}">${t('see_others')}</a>` : ''); e.hidden = false; e.scrollIntoView({ behavior: 'smooth', block: 'center' }); } };
  BK.dh = total; { const e = last4(phoneE(BK.cc, BK.tel)), m = /^AMK-(\d{4})-/.exec(BK.ref || ''); if (!BK.ref || m && m[1] !== e) BK.ref = newRef(e); } save(); saveQ();
  if (!LIVE) { // request mode: WhatsApp first, a copy goes to the back office
    if (BK.vf !== undefined) { // saved first: the client taps the WhatsApp button on the next screen
      btn.disabled = true; btn.textContent = t('wait'); const r = await post2(payload(c, total, 'whatsapp'));
      BK.lost = !r || !r.ok ? 1 : 0; if (BK.lost) delete BK.vf; done(); return; // not saved: the next screen says that WhatsApp is the only way
    }
    if (/^https?:/.test(location.protocol)) try { post(payload(c, total, 'whatsapp')).catch(() => { }); } catch (e) { }
    toWA(c, n, shown); done(); return;
  }
  const card = BK.pay === 'card'; btn.disabled = true; btn.textContent = t('wait');
  let r, j = {}; try { r = await post(payload(c, total, card ? 'carte' : 'whatsapp')); j = await r.json().catch(() => ({})); } catch (e) { return card ? fail('err_net') : (delete BK.vf, BK.lost = 1, toWA(c, n, shown), done()); }
  if (r.ok && j.url) { BK.ref = j.ref; save(); location.href = j.url; return; }
  if (r.ok) { BK.ref = j.ref || BK.ref; save(); if (BK.vf === undefined) toWA(c, n, shown); done(); return; }
  if (j.error === 'full') { try { sessionStorage.removeItem('amk-live'); } catch (e) { } BK.ref = ''; save(); return fail('err_full'); }
  if (j.error === 'pay') { BK.ref = j.ref || BK.ref; BK.pay = 'agency'; BK.nocard = 1; done(); return; } // booking kept, to be paid at pickup: the next screen says so
  if (j.error === 'tel') { BK.step = 2; save(); reserver(); const f = $('[data-ff=tel]'); f.classList.add('bad'); f.scrollIntoView({ block: 'center' }); return; }
  if (j.error === 'nopay') { BK.pay = 'agency'; if (LIVE) LIVE.pay = false; try { sessionStorage.removeItem('amk-live'); } catch (e) { } save(); reserver(); toast(t('err_pay')); return confirmBk(c, n, total, $('[data-next]'), save, shown); }
  if (j.error === 'price' && j.car) { Object.assign(car(c.id) || {}, j.car); setRates(j); try { sessionStorage.removeItem('amk-live'); } catch (e) { } reserver(); btn = $('[data-next]'); return fail('err_price'); }
  if (!card && !['full', 'dates', 'many'].includes(j.error)) { delete BK.vf; BK.lost = 1; toWA(c, n, shown); done(); return; }
  fail(j.error === 'dates' ? 'err_dates2' : j.error === 'many' ? 'err_many' : 'err_net');
}

/* ---------- back from the card payment ---------- */
const stat = s => t({ 'paiement en cours': 'st_wait', 'en attente': 'st_todo', 'confirmée': 'st_ok', 'payée': 'st_paid', 'en location': 'st_out', 'terminée': 'st_done', 'annulée': 'st_x' }[s] || 'st_todo');
const status = (ref, sid, more) => fetch('/api/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'status', ref, session_id: sid || undefined, ...more }) }).then(r => r.ok ? r.json() : null).catch(() => null);
const recap = b => `<dl class="recap"><div><dt>${t('wa_ref')}</dt><dd dir="ltr">${esc(b.ref)}</dd></div><div><dt>${t('wa_car')}</dt><dd>${esc(L === 'en' || L === 'es' ? b.carName.replace(/ BVA\b/, ' Auto') : b.carName)}</dd></div><div><dt>${t('dep')}</dt><dd>${fmt(b.from)} · ${esc(b.h1)}</dd></div><div><dt>${t('ret')}</dt><dd>${fmt(b.to)} · ${esc(b.h2)}</dd></div>${b.total ? `<div><dt>${t('total')}</dt><dd>${money(b.total)}</dd></div>` : ''}<div><dt>${t('st')}</dt><dd><span class="stt${b.status === 'annulée' ? ' x' : ['payée', 'confirmée', 'en location'].includes(b.status) ? ' good' : ''}">${b.unpaid ? t('st_unpaid') : stat(b.status)}</span></dd></div></dl>`;
let MB = null, MT = 0;
async function merci() {
  const root = $('#merci-root'); if (!root) return;
  const u = new URLSearchParams(location.search), ref = u.get('ref') || '', sid = u.get('session_id'), off = u.get('annule') === '1';
  if (!ref) { location.replace(`${P}compte`); return; }
  // his booking is still in this tab: "start again" goes straight back to it, everything filled in
  const mine = () => MB && A.CARS.find(c => c.name === MB.carName && (SS('amk-bk-' + c.id) || {}).ref === ref), again = () => { const c = mine(); return c ? `${P}reserver?car=${c.id}&${qs()}` : `${P}recherche`; };
  const draw = () => { const paid = MB && MB.status === 'payée', wait = !paid && !off && MT < 8 && !!ref;
    root.innerHTML = `<div class="w"><div class="done"><div class="ok${paid || wait ? '' : ' no'}">${ic(paid ? 'check' : wait ? 'clock' : off ? 'x' : 'clock', 'l')}</div><h2>${t(paid ? 'm_paid' : wait ? 'm_wait' : off ? 'm_off' : 'm_late')}</h2><p>${t(paid ? 'm_paid_p' : wait ? 'm_wait_p' : off ? 'm_off_p' : 'm_late_p')}</p>${MB ? recap(MB) : ''}
      <div class="row">${off && MB ? `<a class="btn btn-red" href="${again()}">${t('m_retry')}</a>` : ''}<a class="btn btn-wa" href="${WA(`${t('acct_wa')}\n${t('wa_ref')}${COL()}${ref}`)}" target="_blank" rel="noopener">${ic('wa')} WhatsApp</a><a class="btn btn-line" href="tel:${A.PHONE}">${ic('phone')} ${t('call')}</a></div></div></div>`; };
  draw(); if (merci.on || !ref) return; merci.on = true;
  for (; MT < 8; MT++) { MB = await status(ref, sid, off ? { off: true } : {}) || MB; draw(); if (MB && MB.status === 'payée') { const c = mine(); SS('amk-paid', ref); if (c) try { sessionStorage.removeItem('amk-bk-' + c.id); } catch (e) { } } if (off || (MB && MB.status === 'payée')) return; await new Promise(r => setTimeout(r, 2500)); }
  draw();
}

/* ---------- tarifs ---------- */
function tarifs() {
  const tb = $('#price-table'); if (!tb) return;
  const ti = $('.tiers'); if (ti) { ti.hidden = A.CARS.some(c => c.week || c.month); // his own week/month prices replace the general discounts
    if (LIVE) $$('.tier [data-i]', ti).forEach((e, i) => { const p = Math.round(100 - (A.TIERS[i] || [0, 1])[1] * 100); e.textContent = p ? tf('tier_n', p, A.TIERS[i][0]) : t('tier_0'); }); }
  tb.innerHTML = A.CARS.slice().sort((a, b) => a.day - b.day).map(c => `<tr><td>${esc(c.name)}</td><td>${t('cat_' + c.cat)}</td><td>${gearT(c) || '—'}</td><td class="r">${money(perDay(c, 1))}</td><td class="r">${money(perDay(c, 15))}</td><td class="r">${money(c.deposit || A.DEPOSIT[c.cat])}</td></tr>`).join('');
}

/* ---------- longue durée ---------- */
const LT = { car: 'sandero', dur: 3, fn: '', ln: '', cc: '+212', tel: '', start: '', note: '' };
function longue() {
  const root = $('#lt-root'); if (!root) return;
  Object.assign(LT, SS('amk-lt') || {}); if (!LT.start || LT.start < today()) LT.start = addD(today(), 7);
  const rentS = () => CUR === 'EUR' ? iso2(nf(eur(m) * LT.dur) + ' €') : money(rent), // the total is the monthly price shown, times the months
    monthly = (c, d) => { const disc = (A.LT.durs.find(x => x[0] === d) || [0, 0])[1]; return Math.round(priceOf(c, 30) * (1 - disc) / 10) * 10; };
  const c = car(LT.car) || A.CARS[0], m = monthly(c, LT.dur), rent = m * LT.dur, base1 = monthly(c, 1), dep = c.deposit || A.DEPOSIT[c.cat];
  const max = base1;
  const fld = (k, lab, type = 'text', ex = '') => `<div class="ff" data-ff="${k}"><label for="lt-${k}">${t(lab)}</label><input id="lt-${k}" type="${type}" value="${esc(LT[k])}" data-l="${k}" ${ex}><p class="er">${t('req')}</p></div>`;
  root.innerHTML = `<div class="w"><div class="lt"><div>
    <h2 class="sth"><span class="n">1</span>${t('lt_s1')}</h2>
    <div class="ltc">${A.CARS.filter(x => x.cat !== 'premium' || x.id === 'touareg').sort((a, b) => a.day - b.day).map(x => `<button type="button" class="lc" data-car="${x.id}" aria-pressed="${x.id === LT.car}"><span class="tickm">${ic('check', 's')}</span><span class="kind">${kind(x)}</span><b>${esc(x.name)}</b><img src="${img(x)}" alt="" loading="lazy" width="320" height="200"><span class="pm">${t('from_s')} <b>${money(monthly(x, 12))}</b>/${t('month')}</span></button>`).join('')}</div>
    <h2 class="sth" style="margin-top:34px"><span class="n">2</span>${t('lt_s2')}</h2>
    <div class="durs">${A.LT.durs.map(([d, x]) => `<button type="button" class="dur" data-dur="${d}" aria-pressed="${d === LT.dur}">${tf('n_months', d)}${x ? `<small dir="ltr">−${Math.round(x * 100)} %</small>` : ''}</button>`).join('')}</div>
    <div class="chart"><span class="k">${t('lt_chart')}</span><div class="bars">${A.LT.durs.map(([d, x]) => { const v = monthly(c, d); return `<div class="bar${d === LT.dur ? ' on' : ''}"><b>${money(v)}</b><i style="height:${Math.round(v / max * 120)}px"></i><span>${tf('n_months', d)}</span></div>`; }).join('')}</div></div>
    <h2 class="sth" style="margin-top:34px"><span class="n">3</span>${t('lt_s3')}</h2>
    <section class="panel"><div class="g2">${fld('fn', 'fn')}${fld('ln', 'ln')}<div class="ff" data-ff="tel"><label for="lt-tel">${t('tel')}</label><div class="telf"><select dir="ltr" data-l="cc" aria-label="${t('cc')}">${['+212', '+33', '+34', '+32', '+44', '+49', '+39', '+31', '+1'].map(x => `<option${x === LT.cc ? ' selected' : ''}>${x}</option>`).join('')}</select><input id="lt-tel" type="tel" inputmode="tel" value="${esc(LT.tel)}" data-l="tel"></div>${OT && OT.on ? OT.hint() : `<p class="hint" data-th>${t('tel_hint')}</p>`}<p class="er">${t('req_tel')}</p></div>${fld('start', 'lt_start', 'date', `min="${today()}"`)}
    <div class="ff" style="grid-column:1/-1"><label for="lt-note">${t('lt_note')}</label><textarea id="lt-note" maxlength="500" data-l="note">${esc(LT.note)}</textarea></div></div>
    <button class="btn btn-red" type="button" data-lt-send style="margin-top:20px;width:100%">${t('lt_send')}</button><p class="hint" style="margin-top:10px;color:var(--mute);font-size:14px;text-align:center">${t('lt_send_s')}</p></section>
  </div>
  <aside class="ltsum"><span class="k">${t('lt_your')}</span><h3>${esc(c.name)}</h3><p style="color:var(--mute)">${tf('n_months', LT.dur)} · ${iso2(nf(A.LT.kmYear))}${L === 'ar' ? ' كم' : ' km'}/${t('year')}</p>
    <div class="big"><span>${t('lt_monthly')}</span><span><b>${money(m)}</b>/${t('month')}</span></div>
    ${LT.dur > 1 ? `<div class="save">${ic('check', 's')}${tf('lt_save', Math.round((1 - m / base1) * 100))}</div>` : ''}<hr>
    <div class="prow"><span>${tf('lt_rents', LT.dur)}</span><b>${rentS()}</b></div><div class="prow"><span>${t('deposit')}</span><b>${money(dep)}</b></div><hr>
    <div class="tot"><span>${t('lt_total')}</span><span>${rentS()}</span></div><small>${tf('lt_km', iso2(nf(A.LT.kmYear)))}</small></aside></div></div>`;
  const sv = () => SS('amk-lt', LT);
  $$('[data-car]', root).forEach(b => b.onclick = () => { LT.car = b.dataset.car; sv(); const y = scrollY; longue(); scrollTo(0, y); });
  $$('[data-dur]', root).forEach(b => b.onclick = () => { LT.dur = +b.dataset.dur; sv(); const y = scrollY; longue(); scrollTo(0, y); });
  $$('[data-l]', root).forEach(i => i.oninput = () => { LT[i.dataset.l] = i.value; i.closest('.ff') && i.closest('.ff').classList.remove('bad'); sv(); });
  $('[data-lt-send]', root).onclick = async e => {
    const bad = []; ['fn', 'ln', 'start'].forEach(k => { if (!String(LT[k]).trim()) bad.push(k); }); if (LT.start && LT.start < today()) bad.push('start'); if (!telOk(LT.cc, LT.tel)) bad.push('tel');
    [['start', LT.start ? 'req_date' : 'req']].forEach(([k, s]) => { const e = $(`[data-ff=${k}] .er`, root); if (e) e.textContent = t(s); });
    $$('.ff', root).forEach(f => f.classList.toggle('bad', bad.includes(f.dataset.ff)));
    if (bad.length) { $(`[data-ff=${bad[0]}]`, root).scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    const btn = e.currentTarget, lab = btn.innerHTML, V = {};
    if (OT && OT.on) { const r = await proveTel(LT.cc, LT.tel, V); if (r === 'edit') { const f = $('[data-ff=tel]', root); f.scrollIntoView({ block: 'center' }); setTimeout(() => $('input', f).focus({ preventScroll: true }), 80); } if (r !== true) return; }
    const ref = newRef(phoneE(LT.cc, LT.tel)), txt = [t('lt_wa'), `${t('wa_ref')}${COL()}${ref}`, `${t('wa_car')}${COL()}${c.name}`, `${t('lt_s2')}${COL()}${tf('n_months', LT.dur)}`, `${t('lt_start')}${COL()}${fmt(LT.start)}`, `${t('lt_monthly')}${COL()}${money(m)}/${t('month')}`, `${t('lt_total')}${COL()}${rentS()}`, `${t('wa_name')}${COL()}${LT.fn} ${LT.ln}`, `${t('tel')}${COL()}${telShow(LT.cc, LT.tel)}`, LT.note ? `${t('msg')}${COL()}${LT.note}` : ''].filter(Boolean).join('\n');
    const end = new Date(LT.start + 'T12:00:00'); const day0 = end.getDate(); end.setMonth(end.getMonth() + LT.dur); if (end.getDate() !== day0) end.setDate(0); // a copy goes to the back office
    const body = JSON.stringify({ action: 'create', ref, vt: V.vt || '', long: LT.dur, car: c.id, carName: c.name, from: LT.start, to: iso(end), h1: '10:00', h2: '10:00', shown: rent, fn: LT.fn, ln: LT.ln, cc: '', tel: telShow(LT.cc, LT.tel), note: LT.note, lang: L });
    if (V.vf !== undefined) { btn.disabled = true; btn.textContent = t('wait'); const r = await post2(body); btn.disabled = false; btn.innerHTML = lab; if (!r || !r.ok) { delete V.vf; V.lost = 1; } }
    else { if (/^https?:/.test(location.protocol)) post(body).catch(() => { }); const w = document.createElement('a'); w.href = WA(txt); w.target = '_blank'; w.rel = 'noopener'; B.appendChild(w); w.click(); w.remove(); }
    root.innerHTML = `<div class="w">${doneBox(V.vf, ref, WA(txt), V.lost)}</div></div>`; root.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}

/* ---------- compte (manage booking) ---------- */
function compte() {
  const f = $('#acct'); if (!f) return;
  f.onsubmit = async e => {
    e.preventDefault(); const r0 = $('#ac-ref').value.trim().toUpperCase().replace(/^AMK\s*-?\s*/, '').replace(/^(\d{4})[\s-]*([A-Z0-9]{4})$/, '$1-$2'), r = r0 && 'AMK-' + r0, n = $('#ac-name').value.trim(); if (!r || !n) { $('#ac-err').hidden = false; return; } $('#ac-err').hidden = true;
    const link = WA(`${t('acct_wa')}\n${t('wa_ref')}${COL()}${r}\n${t('wa_name')}${COL()}${n}\n${t('acct_what')}${COL()}${$('#ac-act').selectedOptions[0].text}`), view = $('#ac-act').selectedIndex === 0, box = $('#ac-res');
    const b = await status(r, '', { name: n }), hit = !!b;
    box.innerHTML = `${hit ? recap(b) : ''}<p>${t(hit ? 'ac_hit' : 'ac_miss')}</p><a class="btn btn-wa" href="${link}" target="_blank" rel="noopener">${ic('wa')} ${t('open_wa')}</a>`; box.hidden = false; box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (!hit || !view) $('a', box).click();
  };
}

/* ---------- reveal ---------- */
// The browser tells us when a block comes into view: nothing is measured while the visitor scrolls.
const IO = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); IO.unobserve(e.target); } }), { rootMargin: SMALL ? '0px 0px 15% 0px' : '0px 0px -6% 0px' }) : null;
function reveal() { $$('.rv:not(.in):not([data-o])').forEach(e => { if (IO) { e.dataset.o = 1; IO.observe(e); } else e.classList.add('in'); }); }
const RD = $('.road2'); if (RD && IO) new IntersectionObserver(es => es.forEach(e => RD.parentElement.classList.toggle('run', e.isIntersecting))).observe(RD);

// already on the results: the bottom button goes to the first car instead of reloading the page
if (PG === 'recherche') document.addEventListener('click', e => { const a = e.target.closest('.mbar .go'), r = $('.rw'); if (a && r) { e.preventDefault(); scrollTo({ top: r.getBoundingClientRect().top + scrollY - 84, behavior: 'smooth' }); } });
// the phone's Back button on the last step returns to the previous step, not out of the booking
addEventListener('popstate', () => { if (PG === 'reserver' && BK && BK.step === 3) { BK.step = 2; reserver(); scrollTo(0, 0); } });

/* ---------- boot ---------- */
addEventListener('pageshow', e => { if (!e.persisted) return; // phone "Back": the page returns frozen as it was
  closeDrawer(); closeModal(); const l = LS('amk-lang'), m = LS('amk-cur'); if (LANGS[l]) L = l; if (m) CUR = m === 'DH' ? 'DH' : 'EUR';
  Q = getQ(); render(); reveal(); loadLive().then(() => { render(); reveal(); }); });
capture(); header(); render(); reveal(); loadLive().then(() => { render(); reveal(); });
})();
