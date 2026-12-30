/**
 * Shared HTTP utilities for Vercel serverless functions under api/.
 * - Strict CORS origin allowlist (no wildcard '*' with credentials!)
 * - HTML escaping for server-rendered email templates
 * - Request tracing ID generation
 * - Firebase ID token verification adapter (uses Identity Toolkit REST / service config)
 */
import crypto from 'node:crypto';

export function getAllowedOrigins() {
  const raw = process.env.ALLOWED_CORS_ORIGINS || 'https://tumkur-autoconnect.vercel.app,http://localhost:5173,http://127.0.0.1:4173';
  return raw
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export function getCanonicalOrigin() {
  return (process.env.APP_CANONICAL_ORIGIN || 'https://tumkur-autoconnect.vercel.app').replace(/\/+$/, '');
}

export function applyCors(req, res) {
  const origin = req.headers?.origin;
  const allowlist = getAllowedOrigins();
  if (origin && allowlist.includes(origin.replace(/\/+$/, ''))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Idempotency-Key, X-Request-Id');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Request-Id', req.headers?.['x-request-id'] || crypto.randomUUID());
}

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function parseJsonBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'object') return req.body;
  try {
    return JSON.parse(req.body);
  } catch {
    return {};
  }
}

/**
 * Simple in-memory per-instance token-bucket limiter (best-effort on serverless;
 * pair with edge/Redis WAF rate limits in production).
 */
const buckets = new Map();
export function checkRateLimit(key, maxRequests = 20, windowMs = 60_000) {
  const now = Date.now();
  const entry = buckets.get(key) || { count: 0, resetAt: now + windowMs };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  buckets.set(key, entry);
  return { allowed: entry.count <= maxRequests, remaining: Math.max(0, maxRequests - entry.count) };
}

/**
 * Verify a Firebase Bearer ID token via Firebase Auth REST lookup (when API key available)
 * or return null if missing/invalid. Never trusts raw UID from request body!
 */
export async function verifyBearerUser(req) {
  const header = req.headers?.authorization || '';
  if (!header.startsWith('Bearer ')) return { ok: false, status: 401, error: 'missing_bearer_token' };
  const idToken = header.slice('Bearer '.length).trim();
  if (!idToken || idToken.length < 20) return { ok: false, status: 401, error: 'invalid_bearer_token' };

  const firebaseApiKey = process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY;
  if (!firebaseApiKey) {
    return { ok: false, status: 503, error: 'auth_verifier_not_configured' };
  }

  try {
    const resp = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    if (!resp.ok) return { ok: false, status: 401, error: 'token_verification_failed' };
    const data = await resp.json();
    const user = data?.users?.[0];
    if (!user?.localId) return { ok: false, status: 401, error: 'token_user_not_found' };
    let customAttrs = {};
    try {
      customAttrs = user.customAttributes ? JSON.parse(user.customAttributes) : {};
    } catch {
      customAttrs = {};
    }
    return {
      ok: true,
      user: {
        uid: user.localId,
        email: user.email || '',
        emailVerified: Boolean(user.emailVerified),
        phoneNumber: user.phoneNumber || '',
        platformReviewer: Boolean(customAttrs.platformReviewer),
      },
    };
  } catch {
    return { ok: false, status: 502, error: 'token_verifier_unreachable' };
  }
}
