// WhatsApp code check through OTP.com. Shared by Amarok Car and Amarok Spa. No key set = the step is off.
const enc = new TextEncoder(), b64 = s => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''), unb = s => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
const mac = async (key, s) => { const k = await crypto.subtle.importKey('raw', enc.encode('amk-otp:' + key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return b64(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(s))))); };
const seal = async (key, o, min) => { const s = b64(JSON.stringify({ ...o, x: Date.now() + min * 6e4 })); return s + '.' + await mac(key, s); };
const open = async (key, v, kind) => { try { const [s, m] = String(v || '').slice(0, 900).split('.'); if (!s || !m || await mac(key, s) !== m) return null; const o = JSON.parse(unb(s)); return o.k === kind && o.x > Date.now() ? o : null; } catch { return null; } };
// the number this token proves, or ''
export const otpTel = async (key, vt) => (key && (await open(key, vt, 'ok'))?.t) || '';
async function call(c, path, body) {
  const r = await fetch((c.base || 'https://api.otp.com/api/v1') + '/otp/' + path, { method: 'POST', headers: { Authorization: 'Bearer ' + c.key, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(9000) });
  const j = await r.json().catch(() => ({})); return { ok: r.ok, code: r.status, j, type: j.error?.type || '', after: parseInt(r.headers.get('retry-after')) || 0 };
}
const link = u => /^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(u || '') ? u : '';
// c: { key, base, ip, from (full address), limit(name, max, seconds) -> true when too many, phone(v) -> +212… or null }
export async function otpApi(c, b) {
  if (!c.key) return [200, { on: false }];
  if (b.op === 'state') return [200, { on: true }];
  const off = r => { console.error('otp', r.code || '', r.type || r.message || ''); return [200, { off: true }]; };
  const send = async tel => {
    if (await c.limit('tel:' + tel, 5, 3600) || await c.limit('ip:' + c.ip, 12, 3600)) return [429, { error: 'many' }];
    if (await c.limit('day:' + c.ip, 30, 86400) || await c.limit('all', 300, 86400)) return off({ type: 'DayLimit' }); // nobody can empty the credit: the booking goes on, marked as not verified
    const r = await call(c, 'send', { recipient: tel, locale: ['fr', 'en', 'es', 'ar', 'de'].includes(b.lang) ? b.lang : 'fr', ...(/[.:]/.test(c.from || '') ? { client_ip: c.from } : {}) });
    if (r.type === 'InvalidRecipientError') return [400, { error: 'tel' }];
    if (!r.ok || !r.j.otp_id || r.j.completion === 'inbound') return off(r);
    return [200, { sid: await seal(c.key, { k: 'id', t: tel, i: r.j.otp_id }, 15), wa: r.j.channel === 'whatsapp', url: link(r.j.action_url) }];
  };
  try {
    if (b.op === 'send') { const tel = c.phone(b.tel); return tel ? await send(tel) : [400, { error: 'tel' }]; }
    const s = await open(c.key, b.sid, 'id'); if (!s) return [410, { error: 'old' }];
    if (b.op === 'resend') {
      if (await c.limit('re:' + s.t, 5, 3600)) return [429, { error: 'many' }];
      const r = await call(c, 'resend', { otp_id: s.i, channel: 'whatsapp' });
      if (r.type === 'ResendCooldownError') return [429, { error: 'wait', after: Math.min(r.after || 30, 300) }];
      if (['ResendNotAllowedError', 'OtpNotFoundError'].includes(r.type)) return await send(s.t);
      return r.ok ? [200, { sid: await seal(c.key, { k: 'id', t: s.t, i: s.i }, 15), wa: r.j.channel === 'whatsapp', url: link(r.j.action_url) }] : off(r);
    }
    if (b.op === 'check') {
      const code = String(b.code || '').replace(/\D/g, ''); if (code.length !== 6) return [400, { error: 'code' }];
      if (await c.limit('ck:' + s.t, 20, 1800)) return [429, { error: 'many' }];
      const r = await call(c, 'verify', { otp_id: s.i, code });
      if (r.ok && r.j.matched === true) return [200, { vt: await seal(c.key, { k: 'ok', t: s.t }, 60) }];
      if (r.type === 'OtpNotFoundError' || r.ok && r.j.status !== 'pending') return [410, { error: 'old' }];
      return r.ok || r.code === 422 ? [400, { error: 'code' }] : [502, { error: 'net' }];
    }
    return [400, { error: 'op' }];
  } catch (e) { return b.op === 'check' ? (console.error('otp', e.message), [502, { error: 'net' }]) : off(e); }
}
