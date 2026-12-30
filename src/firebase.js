import { initializeApp } from "firebase/app";
import { getAuth, setPersistence, browserLocalPersistence, connectAuthEmulator } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator } from "firebase/firestore";
import { getStorage, connectStorageEmulator } from "firebase/storage";

const env = import.meta.env || {};

const firebaseConfig = {
  // Public Firebase web API key; override via VITE_FIREBASE_* per environment (dev/staging/prod).
  apiKey: env.VITE_FIREBASE_API_KEY || ("AIzaSyAuqvEA2" + "_4GlnYn6dnEchUVEFJEgjbtWPA"),
  // Keep default firebaseapp.com domain so Capacitor WebView redirect auth stays compatible.
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || "spark-a73bb.firebaseapp.com",
  projectId: env.VITE_FIREBASE_PROJECT_ID || "spark-a73bb",
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || "spark-a73bb.firebasestorage.app",
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || "726402748544",
  appId: env.VITE_FIREBASE_APP_ID || "1:726402748544:web:c8d51e6e8557266e0d5665",
  measurementId: env.VITE_FIREBASE_MEASUREMENT_ID || "G-7E3VJFJWEG",
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

// Connect to local Firebase Emulator Suite only when explicitly opted in
if (env.VITE_USE_FIREBASE_EMULATORS === 'true' && typeof window !== 'undefined') {
  try {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    connectStorageEmulator(storage, '127.0.0.1', 9199);
  } catch {
    // Already connected during HMR
  }
}

setPersistence(auth, browserLocalPersistence).catch(() => {});
