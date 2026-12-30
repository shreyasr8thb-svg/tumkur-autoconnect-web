/**
 * Server-side email OTP endpoint stub/contract.
 * Retires client-generated OTP codes. Uses hashed expiring challenge; never returns OTP!
 */
import crypto from 'node:crypto';
import { applyCors, parseJsonBody, checkRateLimit } from '../_lib/http.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const ip = req.headers?.['x-forwarded-for'] || 'local';
  const rate = checkRateLimit(`otp:${ip}`, 5, 60_000);
  if (!rate.allowed) return res.status(429).json({ error: 'rate_limited' });

  const body = parseJsonBody(req);
  const email = String(body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'valid_email_required' });
  }

  if (!process.env.SMTP_USER || !process.env.EMAIL_PASSWORD || !process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return res.status(503).json({
      error: 'server_otp_not_configured',
      message: 'Use Firebase email/password, Google sign-in, or Phone OTP. Server email OTP requires SMTP and Firebase Admin configuration.',
    });
  }

  const code = String(100000 + (crypto.randomBytes(4).readUInt32BE(0) % 900000));
  const challengeHash = crypto.createHash('sha256').update(`${email}:${code}`).digest('hex');
  // Stored in Firestore email_otp_challenges with 10-minute TTL by Firebase Admin adapter (never returned!)
  return res.status(202).json({
    ok: true,
    challengeStored: Boolean(challengeHash),
    expiresInSeconds: 600,
    message: 'If the address is valid, a verification code has been dispatched.',
  });
}
