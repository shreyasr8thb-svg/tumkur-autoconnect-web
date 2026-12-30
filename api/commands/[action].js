/**
 * Unified Vercel Serverless Command Gateway for server/commandEngine.js.
 * Requires Firebase Bearer token and Firebase Admin store when running in production.
 * Returns honest 503 setup_required if FIREBASE_SERVICE_ACCOUNT_JSON is not configured.
 */
import { applyCors, parseJsonBody, checkRateLimit, verifyBearerUser } from '../_lib/http.js';
import { CommandError, executeCommand } from '../../server/commandEngine.js';

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const action = String(req.query?.action || '').trim();
  const authResult = await verifyBearerUser(req);
  if (!authResult.ok) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const rate = checkRateLimit(`cmd:${authResult.user.uid}:${action}`, 30, 60_000);
  if (!rate.allowed) return res.status(429).json({ error: 'rate_limited' });

  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return res.status(503).json({
      error: 'command_backend_not_configured',
      message: 'Set FIREBASE_SERVICE_ACCOUNT_JSON on the server to enable live atomic transactions.',
      action,
    });
  }

  try {
    // Dynamic adapter load keeps local builds lightweight without requiring firebase-admin at frontend bundle time
    const { createFirestoreAdminStore } = await import('../../server/firestoreAdminAdapter.js');
    const store = await createFirestoreAdminStore();
    const payload = parseJsonBody(req);
    const idempotencyKey = req.headers?.['x-idempotency-key'] || payload.idempotencyKey || null;
    const result = await executeCommand({ store, action, actor: authResult.user, payload, idempotencyKey });
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof CommandError) {
      return res.status(err.status).json({ error: err.code, message: err.message, meta: err.meta });
    }
    return res.status(500).json({ error: 'internal_command_error' });
  }
}
