/**
 * Startup capability & setup check endpoint.
 * Never returns secret values — only boolean readiness flags.
 */
import { applyCors, getCanonicalOrigin } from './_lib/http.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method Not Allowed' });

  res.status(200).json({
    ok: true,
    product: 'Tumkur Connect',
    city: 'Tumakuru',
    canonicalOrigin: getCanonicalOrigin(),
    timestamp: new Date().toISOString(),
    services: {
      firebaseAuthVerifier: Boolean(process.env.FIREBASE_WEB_API_KEY || process.env.VITE_FIREBASE_API_KEY),
      firebaseAdmin: Boolean(process.env.FIREBASE_SERVICE_ACCOUNT_JSON),
      emailSmtp: Boolean(process.env.SMTP_USER && process.env.EMAIL_PASSWORD),
      geminiVerification: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_MODEL),
      grokVerification: Boolean(process.env.XAI_API_KEY && process.env.GROK_MODEL),
      geocodingProvider: process.env.GEOCODE_PROVIDER || 'local',
      routingProvider: process.env.ROUTING_PROVIDER || 'estimate',
      paymentProvider: process.env.PAYMENT_PROVIDER || 'disabled',
      sosProvider: process.env.SOS_PROVIDER || 'disabled',
      sosTestMode: process.env.SOS_TEST_MODE !== 'false',
      motoAuthorized: process.env.ALLOW_MOTO === 'true',
    },
  });
}
