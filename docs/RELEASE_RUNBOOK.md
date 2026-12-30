# Tumkur Connect — Release, Signing & Rollback Runbook

## 1. Web & API Release (Vercel)
- Preview deploys run against staging Firebase / `SOS_TEST_MODE=true`.
- Verify `/api/health`, `/`, `/download`, `/native-login`, `/version.json`, `/manifest.json`, `/sw.js`, and a missing `/assets/missing.js` (must NOT return `index.html`).
- Rollback: promote previous Vercel deployment from the deployments dashboard; old service worker caches (`tc-shell-*`) clean up automatically on activation.

## 2. Android Release & Upgrade Compatibility
- **Package ID preserved:** `com.tumukuru.connect` (matches `android/app/google-services.json`).
- **Signing rule:** Debug keystores (`android/debug.keystore`) are ONLY for CI debug artifacts and local testing. Production releases require managed GitHub Actions secrets (`ANDROID_KEYSTORE_*`) and produce immutable versioned tags (never deleting the last good release).
- **Upgrade warning:** Android rejects installing a release-signed APK over an older debug-signed APK with the same package ID. Users on legacy debug APKs must sign out cleanly / verify their Google or email login, uninstall the debug APK, and install the signed release APK (data stays on the server via Firebase Auth UID).
- **iOS status:** Web/PWA only (Safari → Add to Home Screen). Do not advertise a native iOS App Store app until built, signed, and tested.

## 3. External Reviews & Launch Blockers
Before live rollout to Tumakuru factories, complete:
1. Managed Android release keystore + SHA-1/SHA-256 registered in Firebase Auth / Google Cloud OAuth.
2. Firebase Admin service account (`FIREBASE_SERVICE_ACCOUNT_JSON`) provisioned on Vercel for live atomic commands.
3. Gemini (`GEMINI_API_KEY`, `GEMINI_MODEL`) and Grok (`XAI_API_KEY`, `GROK_MODEL`) live credential tests on non-personal sample docs.
4. SMTP (`SMTP_USER`, `EMAIL_PASSWORD`) configured for server-rendered security notices.
5. Licensed geocoding/routing provider configured (`GEOCODE_PROVIDER`, `ROUTING_PROVIDER`).
6. Payment/UPI gateway webhook secrets configured (`PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET`).
7. Safety/SOS dispatch vendor SLA & escalation desk (`SOS_PROVIDER`, keep `SOS_TEST_MODE=true` until verified).
8. Legal & local employment-policy review of the release-before-rehire workflow, privacy retention schedule, and legacy Aadhaar deletion/migration.
9. Physical Android device QA (fresh install, upgrade compatibility, Google login, camera QR scanning, background resume, notification deep links).
