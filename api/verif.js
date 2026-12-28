import { phone, clean, ip, tooMany, hit } from './_store.js';
import { otpApi } from './_otp.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const limit = (name, max, sec) => { const k = 'otp' + name; if (tooMany(k, max, sec * 1000)) return true; hit(k); return false; };
  const [code, body] = await otpApi({ key: process.env.OTP_API_KEY || '', base: process.env.OTP_API_BASE, ip: ip(req), limit, phone: v => phone('', clean(v, 30)) }, req.body || {});
  return res.status(code).json(body);
}
