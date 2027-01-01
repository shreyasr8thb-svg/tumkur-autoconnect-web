/**
 * Firestore Admin Store Adapter for server/commandEngine.js.
 *
 * Keeps `firebase-admin` as an optional server-only runtime dependency so frontend
 * builds stay fast and light. If `FIREBASE_SERVICE_ACCOUNT_JSON` or `firebase-admin`
 * is missing, throws an honest 503 setup error instead of simulating persistence.
 */
import { CommandError } from './commandEngine.js';

let cachedDb = null;

export async function createFirestoreAdminStore() {
  if (!process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    throw new CommandError(
      'firebase_admin_not_configured',
      'Set FIREBASE_SERVICE_ACCOUNT_JSON on the server to enable live atomic Firestore transactions.',
      503,
    );
  }

  let adminMod;
  try {
    adminMod = await import('firebase-admin');
  } catch {
    throw new CommandError(
      'firebase_admin_package_missing',
      'Install firebase-admin in the server deployment environment before invoking live commands.',
      503,
    );
  }

  const admin = adminMod.default || adminMod;
  if (!cachedDb) {
    let serviceAccount;
    try {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } catch {
      throw new CommandError('invalid_service_account_json', 'FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON.', 503);
    }
    if (!admin.apps?.length) {
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount),
        projectId: process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id,
      });
    }
    cachedDb = admin.firestore();
  }

  return {
    async runTransaction(fn) {
      return cachedDb.runTransaction(async (fsTx) => {
        const tx = {
          async get(col, id) {
            const snap = await fsTx.get(cachedDb.collection(col).doc(String(id)));
            return snap.exists ? snap.data() : null;
          },
          async query(col, predicate) {
            // Bounded scan fallback for complex predicates; prefer indexed queries in production scale.
            const snap = await fsTx.get(cachedDb.collection(col).limit(200));
            const out = [];
            snap.forEach((docSnap) => {
              const data = docSnap.data();
              if (predicate(data, docSnap.id)) {
                out.push({ id: docSnap.id, ...data });
              }
            });
            return out;
          },
          set(col, id, data) {
            fsTx.set(cachedDb.collection(col).doc(String(id)), data);
          },
          merge(col, id, data) {
            fsTx.set(cachedDb.collection(col).doc(String(id)), data, { merge: true });
          },
          delete(col, id) {
            fsTx.delete(cachedDb.collection(col).doc(String(id)));
          },
        };
        return fn(tx);
      });
    },
  };
}
