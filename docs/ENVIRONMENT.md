# Environment Setup & Integration Checklist

Copy `.env.example` to `.env.local` for local development. **Never commit `.env.local` or print secret values in CI logs.**

## Required Services & Setup Status
| Area | Variables | Owner / Scope | Behavior When Unconfigured |
| --- | --- | --- | --- |
| Canonical Origin | `VITE_APP_ORIGIN`, `APP_CANONICAL_ORIGIN`, `ALLOWED_CORS_ORIGINS` | Client + Server | Defaults to `window.location.origin` (web) / `https://tumkur-autoconnect.vercel.app` (native fallback). |
| Firebase Client | `VITE_FIREBASE_*` | Client | Preserves existing `spark-a73bb` project and `com.tumukuru.connect` registration. |
| Firebase Admin | `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT_JSON` | Server only | API returns explicit `503 setup_required` for live Firestore admin transactions (never fakes success!). |
| Email SMTP | `SMTP_USER`, `EMAIL_PASSWORD`, `SMTP_FROM_NAME` | Server only | `/api/send-email` reports `configured: false` in `/api/health` and returns `503` instead of pretending sent. |
| Gemini Grounding | `GEMINI_API_KEY`, `GEMINI_MODEL` | Server only | Document verification reports `provider: gemini, status: unavailable` while preserving Grok/manual review. |
| Grok Web Search | `XAI_API_KEY`, `GROK_MODEL` | Server only | Document verification reports `provider: grok, status: unavailable` while preserving Gemini/manual review. |
| Geocoding / Routing | `GEOCODE_PROVIDER`, `GEOCODE_API_URL`, `GEOCODE_API_KEY`, `ROUTING_*` | Server only | Uses verified Tumakuru industrial gates/landmarks index & explicitly labeled estimates (never client Nominatim keystroke spam). |
| Payments / UPI | `PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET` | Server only | Online UPI checkout reports "Provider not configured"; cash recording works with explicit confirmation. |
| SOS Dispatch | `SOS_PROVIDER`, `SOS_TEST_MODE`, `SOS_WEBHOOK_URL`, `SOS_WEBHOOK_SECRET` | Server only | Dialler (`tel:112`) works natively; server alert reports `pending`/`failed`/`test_mode_recorded` honestly. |
| Android Signing | `ANDROID_KEYSTORE_*` | GitHub Secrets | CI builds debug APK artifacts only; protected signed release job refuses to promote debug keys. |

## Required OAuth & Domain Configuration
1. **Firebase Console → Authentication → Settings → Authorized domains:** `tumkur-autoconnect.vercel.app`, `localhost`, staging preview domain(s).
2. **Firebase Console → Phone Auth:** Enable Phone provider and verify authorized domains for reCAPTCHA.
3. **Android SHA-1 / SHA-256 fingerprints:** Register both existing debug SHA-1 (for legacy dev continuity) AND new release upload keystore SHA-1/SHA-256 before shipping a signed APK/AAB.
4. **Vercel Environment Variables:** Set all server-only keys in Production & Preview environments separately (keep `SOS_TEST_MODE=true` in Preview/Staging).
