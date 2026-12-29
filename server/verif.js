import { env } from 'cloudflare:workers';
import { phone, clean, ip, limited } from './store.js';
import { otpApi } from './otp.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const [code, body] = await otpApi({ key: env.OTP_API_KEY || '', base: env.OTP_API_BASE, ip: ip(req), from: req.headers['x-real-ip'], limit: (name, max, sec) => limited('otp' + name, max, sec), phone: v => phone('', clean(v, 30)) }, req.body || {});
  return res.status(code).json(body);
}
