# Tumkur Connect 3.0 — Complete Audit, Implementation & Handover Report

**Branch:** `upgrade/tumkur-connect-v3` (branched locally from `main` at `44e095c`; **no push, no public deployment, no live DB migration, no real messages sent**)  
**Preserved Identity:** Product `Tumkur Connect` · City `Tumakuru` · Android Package `com.tumukuru.connect` · Original TC gear emblem (`src/assets/tc-emblem.png`) · Stack: React 19, Vite 8, Firebase Auth & Firestore, Capacitor 8 Android, Leaflet, Lucide, EN/ಕನ್ನಡ/हिन्दी.

> Status legend used throughout: **Implemented**, **Tested Locally**, **Device-Verified**, **Blocked**, **Untested**.

---

## 1. Complete Application Audit

| ID | Finding | Status | Severity | Affected Files | Reproduction & Root Cause | Resolution |
| --- | --- | --- | --- | --- | --- | --- |
| A-01 | Missing server Firestore Admin adapter | **Verified** | P0 | `api/commands/[action].js`, `server/firestoreAdminAdapter.js` | `api/commands/[action].js` dynamically imported `../../server/firestoreAdminAdapter.js`, which did not exist on disk. | **Fixed:** Created `server/firestoreAdminAdapter.js` returning honest HTTP `503` when `FIREBASE_SERVICE_ACCOUNT_JSON` or `firebase-admin` is unavailable; verified in unit tests. |
| A-02 | Baseline `"Uncaught"` page error on non-Vercel hosts | **Verified** | P1 | `src/main.jsx` | `<Analytics />` unconditionally injected `/_vercel/insights/script.js`; on local loopback / SPA fallback it received HTML (`SyntaxError: Unexpected token '<'`). | **Fixed:** Mounted `<Analytics />` only on non-localhost public web hosts (`!isNativePlatform()`). After-QA reports `pageErrors: []`, `consoleErrors: []`. |
| A-03 | Login SVG label clipped | **Verified** | P1 | `src/components/Login.jsx` | `"Tumakuru · 05:15 AM"` rendered as `"umakuru · 05:15 AM"` because `cx="48"` sat too close to the edge of `viewBox="0 0 420 260"`. | **Fixed:** Widened `viewBox` to `0 0 460 260` and shifted route coordinates right (`cx="78"`). Verified in `after-login-desktop-dark.png`. |
| A-04 | Duplicate sidebar link & non-collapsible sidebar | **Verified** | P1 | `src/components/HRDashboard.jsx`, `src/components/DashboardShell.jsx` | `"Profile & Settings"` appeared twice in HR desktop sidebar (once in `MORE`, once in `PREFERENCES`); `"Android App / Download"` wrapped onto 2 lines; sidebar could not collapse. | **Fixed:** Removed duplicate HR `extraLinks` entry (`profileSettingsCount: 1`), shortened label to `Download App`, added persistent collapsible sidebar (`256px` ↔ `76px`) with tooltips. |
| A-05 | Leaflet center-map button overlapped zoom controls & attribution | **Verified** | P1 | `src/components/LiveMap.jsx` | Center-map button at `bottom: 96px; right: 12px` sat directly over zoom `+` on desktop and then over OpenStreetMap attribution at `bottom: 14px`. | **Fixed:** Moved to `bottom: 28px; right: 62px` (`driverMapOverlap.overlaps: false`, `centerRight: 1322`, `zoomLeft: 1328`) and added high-contrast `.map-viewport-pill`. |
| A-06 | Small touch targets (<36px) on Login | **Verified** | P1 | `src/components/Login.jsx`, `src/index.css` | Baseline Chrome QA found 3 targets under 36px (`Forgot password?`, `Android App`, `Explore Isolated Demo`). | **Fixed:** Raised `.btn-link` and `.btn-outline-sm` minimum heights to `44px`; `.btn` minimum height `46px`. After-QA reports `smallTargetsUnder36px: 0`. |
| A-07 | Empty desktop canvas on Worker & Driver portals | **Verified** | P1 | `src/components/WorkerDashboard.jsx`, `src/components/DriverDashboard.jsx` | Desktop views left >50% blank area below the hero/map cards. | **Fixed:** Added 4-card KPI strips, Worker Attendance Calendar + Leave Application + Employment History + Grievance form, Driver `320px` map + Daily/Weekly/Monthly earnings + Trip History + Ratings + Renewal Reminders. |
| A-08 | Scroll position not reset/restored on tab navigation | **Verified** | P1 | `src/components/DashboardShell.jsx` | Switching tabs kept the previous scroll offset inside `#scroll-area`. | **Fixed:** Added `scrollAreaRef` + `scrollPositionsRef` resetting scroll on new views and restoring scroll when returning to list views (`jobs`, `saved`, `applications`, `workforce`, `hiring`, `bookings`). |
| A-09 | Palette, glass, and typography drift from 3.0 tokens | **Verified** | P2 | `src/index.css`, `src/components/common/{Skeleton,StateView}.tsx` | v2 used `#0a1628`/`#10243e`/`#00796b` instead of 3.0 tokens; no reusable skeleton or state components. | **Fixed:** Updated centralized tokens (`#071426`, `#080F1C`, `#111D30`, `#0D9488`, `#2DD4BF`, `#F4F7FA`, `#FFFFFF`, `#10243E`, `#16A34A`, `#D97706`, `#DC2626`), 16px body, 26–32px H1, shimmer skeletons, `StateView` & `DataSourceBadge`. |
| A-10 | Unused starter stylesheet | **Verified** | P2 | `src/App.css` | Vite template CSS remained unused in the repo. | **Fixed:** Deleted `src/App.css`. |
| A-11 | Missing `hatchback` & `tempo_traveller` discrete vehicle options | **Verified** | P2 | `src/types/contracts.ts`, `src/components/DriverDashboard.jsx` | Mini/Hatchback and Van/Tempo Traveller were merged instead of all 9 requested options. | **Fixed:** Exposed `auto`, `mini`, `hatchback`, `sedan`, `suv`, `van`, `tempo_traveller`, `minibus`, `company_bus` (with `moto` gated behind `VITE_ALLOW_MOTO=true`). |
| A-12 | Hardcoded English labels in shell, modals & HR KPIs | **Verified** | P2 | `src/i18n/translations.ts`, `DashboardShell.jsx`, `HRDashboard.jsx`, `UpdatePrompt.tsx`, `ThemeToggle.jsx` | Several group headers, HR KPI subtitles, and Update/Notification labels remained English under KN/HI. | **Fixed:** Expanded EN/ಕನ್ನಡ/हिन्दी dictionaries and wired them across sidebar groups, HR KPIs, Update popup, notifications, and theme toggle. (Some deep secondary descriptions remain English — see Blockers.) |
| A-13 | Update popup & AI verification scale alignment | **Verified** | P2 | `src/components/common/UpdatePrompt.tsx`, `src/components/common/VerifyDocumentsModal.tsx`, `public/version.json`, `src/domain/updates.ts` | Update popup lacked `Improvements`/`Bug fixes` sections and exact button labels; Verify modal lacked explicit 5-color legend & human-review confirmation. | **Fixed:** Retitled to `"New Update Available"` with `Update Now`, `Remind Me Later`, `View Changes` + `improvements[]`/`bugFixes[]`; added explicit `GREEN/BLUE/YELLOW/GREY/RED` legend, correction note, and human-review queuing. |
| A-14 | Client `deleteProfile()` vs Firestore `allow delete: if false` | **Verified** | P1 | `src/components/ProfileView.jsx`, `firestore.rules` | `users/{uid}` rules deny client deletes so permanent account deletion requires a trusted server retention endpoint. | **Open / Documented:** Intentionally kept deny-by-default in rules; wire `account.delete` server command once Firebase Admin credentials are configured. |
| A-15 | Broad authenticated read rules on chat, announcements & companies | **Suspected** | P2 | `firestore.rules` | `chatRooms/{roomId}/messages` and `announcements` use `allow read: if isSignedIn();` (acceptable for legacy schema compatibility, too broad for strict multi-tenant production). | **Open / Documented:** Tighten to room-participant and `companyId` scoping during live schema v2 cutover. |
| A-16 | Physical Android device, FCM push delivery & Play update channel | **Untested** | P1 | `android/`, `NotificationsPanel.jsx`, `public/sw.js` | No `adb` / physical device, no `VITE_FIREBASE_VAPID_KEY`, and no release keystore available in this environment. | **Blocked:** See Sections 10, 11, 13 & 15. |

---

## 2. Verified Issues & Fixes Summary
- Fixed **missing `server/firestoreAdminAdapter.js`** import error (honest HTTP `503` until server credentials exist).
- Eliminated **100% of baseline page & console errors** (`pageErrors: []`, `consoleErrors: []`).
- Eliminated **SVG clipping**, **duplicate sidebar entry**, **sidebar wrapping**, **Leaflet zoom & attribution overlaps**, and **all `<36px` touch targets**.
- Added **collapsible desktop sidebar** (`256px` → `76px`), **scroll reset/restore**, **skeleton & state components**, **reusable `DataSourceBadge`**, **3.0 Liquid Glass palette & typography**, **Update Popup 3.0**, **5-color AI verification scale**, **7-step ride lifecycle stepper**, **9 discrete vehicle classes** (Moto safely gated), and expanded **EN / ಕನ್ನಡ / हिन्दी** translations.

---

## 3. Changed, Created & Deleted Files
**Modified (22 tracked files):**
- `android/app/src/main/assets/capacitor.config.json` *(synced by Capacitor)*
- `android/app/src/main/assets/public/index.html` *(synced by Capacitor)*
- `public/version.json`
- `src/components/DashboardShell.jsx`
- `src/components/DriverDashboard.jsx`
- `src/components/HRDashboard.jsx`
- `src/components/JobFinderDashboard.jsx`
- `src/components/LiveMap.jsx`
- `src/components/Login.jsx`
- `src/components/NotificationsPanel.jsx`
- `src/components/RideHailing.jsx`
- `src/components/ThemeToggle.jsx`
- `src/components/WorkerDashboard.jsx`
- `src/components/common/BrandMark.tsx`
- `src/components/common/UpdatePrompt.tsx`
- `src/components/common/VerifyDocumentsModal.tsx`
- `src/domain/runtimeConfig.ts`
- `src/domain/updates.ts`
- `src/i18n/translations.ts`
- `src/index.css`
- `src/main.jsx`
- `src/types/contracts.ts`
- `tests/domain-and-commands.test.mjs`
- `README.md`

**Created (4 files):**
- `server/firestoreAdminAdapter.js`
- `src/components/common/Skeleton.tsx`
- `src/components/common/StateView.tsx`
- `docs/AUDIT_AND_HANDOVER_V3.md`

**Deleted (1 file):**
- `src/App.css`

---

## 4. Before & After Screenshots
Stored in the conversation artifact directory `C:\Users\DELL\.gemini\antigravity\brain\c35d261d-8786-4de6-befc-74fd58881194\`:
- Login Desktop Dark: `before-login-desktop-dark.png` → `after-login-desktop-dark.png`
- Login Mobile Dark (390×844): `before-login-mobile-dark.png` → `after-login-mobile-dark.png`
- HR Desktop Dark (1440×900): `before-hr-desktop-dark.png` → `after-hr-desktop-dark.png`
- HR Desktop Light (1440×900): `before-hr-desktop-light.png` → `after-hr-desktop-light.png`
- HR Mobile Dark / KN / HI (390×844): `before-hr-mobile-dark.png` → `after-hr-mobile-dark.png`, `after-hr-mobile-kn.png`, `after-hr-mobile-hi.png`
- Worker Desktop & Mobile: `before-worker-desktop-dark.png` → `after-worker-desktop-dark.png`, `before-worker-mobile-dark.png` → `after-worker-mobile-dark.png`
- Driver Desktop & Mobile: `before-driver-desktop-dark.png` → `after-driver-desktop-dark.png`, `before-driver-mobile-dark.png` → `after-driver-mobile-dark.png`
- Job Seeker Desktop & Mobile: `before-jobfinder-desktop-dark.png` → `after-jobfinder-desktop-dark.png`, `before-jobfinder-mobile-dark.png` → `after-jobfinder-mobile-dark.png`
- Raw QA JSON reports: `before-qa-report.json`, `after-qa-report.json`

---

## 5. Portal-by-Portal Improvements
- **HR / Employer (`HRDashboard.jsx`):** Removed duplicate sidebar item; added 4-card live KPI strip (Total Staff, Checked In, On Leave, Uncovered), **Leave Approvals Queue**, **Company Announcements Composer**, **Export CSV Report** (Blob download), **Recruitment Job Poster** form, replacement guidance inside 7/30/60-day aggregate forecast, and `DataSourceBadge` + `StateView` empty states.
- **Worker (`WorkerDashboard.jsx`):** Added 4-card shift/ride KPI strip (Next Shift, Report Time, Calc. Pickup, Ride Status), **Attendance Calendar (month grid)**, **Leave Application form**, **Downloadable Payslip receipt**, **Employment History**, and **Private Grievance form**, preserving short-lived opaque QR pass & persisted Skill Passport.
- **Cab / Auto Driver (`DriverDashboard.jsx`):** Expanded vehicle wizard to all 9 standard vehicle classes (Auto Rickshaw, Mini Cab, Hatchback, Sedan, SUV, Van, Tempo Traveller, Mini Bus, Company Bus; Moto disabled unless `VITE_ALLOW_MOTO=true`), added **320px map**, **Daily / Weekly / Monthly earnings toggle**, **Document Renewal Reminder strip**, **Trip History**, **Ratings summary**, **Reject button** alongside Accept, and accessible `<label htmlFor>` bindings.
- **Job Seeker (`JobFinderDashboard.jsx`):** Added **Matched Criteria recommendation card**, **Interview Slot Scheduler**, **Conditional Offer Template preview modal**, **Wage Period selector** (`hourly`/`daily`/`weekly`/`monthly`) in Tumakuru vs Bengaluru cash-after-costs calculator, and cleaner mobile search bar.
- **Commute (`RideHailing.jsx`):** Added visual **7-step Ride Lifecycle stepper**, **Cancel Ride**, **Share Trip** clipboard copy, **Cash / UPI payment selector** (with honest unavailable message when gateway unconfigured), **Receipt & Refund request preview**, and **post-trip star rating/review**.
- **Notifications (`NotificationsPanel.jsx`):** Added per-category toggles (`shift`, `pay`, `job`, `transfer`, `ride`, `safety`), **Sound & Vibration** toggles persisted locally, demo-mode mark-read/mark-all-read, IST quiet hours, deduplication, and honest FCM/VAPID status.

---

## 6. Responsive Layout Verification (Headless Chrome CDP)
All tested viewports returned **`overflowPx: 0`**:
- **Login:** `320×568`, `360×800`, `390×844`, `412×915`, `768×1024`, `1366×768`, `1440×900` → **0px overflow**
- **HR Demo:** `320×568`, `360×800`, `390×844`, `412×915`, `768×1024`, `1366×768`, `1440×900` → **0px overflow** (`mainScrollW === mainClientW` on all 7)
- **Worker / Driver / Job Seeker (390×844):** **0px overflow**
- **Languages (`kn`, `hi`, 390×844):** `html.lang` updated (`"kn"`, `"hi"`), **0px overflow**
- **Themes:** Dark & Light inspected visually (`after-hr-desktop-dark.png`, `after-hr-desktop-light.png`)
- **Sidebar & Map checks:** `profileSettingsCount: 1`, `widthBefore: 256`, `widthAfterCollapse: 76`, `driverMapOverlap.overlaps: false`

---

## 7. Actual Lint, Test & Build Results
| Command | Result | Evidence |
| --- | --- | --- |
| `npm run lint` (`eslint .`) | **PASS** (exit `0`) | 0 errors, 0 warnings |
| `npm test` (`node --test tests/domain-and-commands.test.mjs`) | **PASS** (exit `0`) | **13 / 13 passed** (`367.83 ms`), including new 3.0 9-vehicle catalog, `moto` gating, `version.json` changelog sections, and `firestoreAdminAdapter` 503 honesty test |
| `npm run build` (`vite build`) | **PASS** (exit `0`) | Built in `1.22s`, `dist/` total `1367.4 KB`, `DIAG_IN_DIST=0`, initial JS chunk `index-CJMOH51D.js` = `96.89 kB` (`30.97 kB` gzip) |
| `npx cap sync android` | **PASS** (exit `0`) | Synced in `0.238s`, 5 Android plugins found |
| `android\gradlew.bat test --no-daemon` | **PASS** (exit `0`) | `GRADLE_TEST_EXIT=0` |
| `android\gradlew.bat assembleDebug --no-daemon` | **PASS** (exit `0`) | `BUILD SUCCESSFUL in 30s`, `app-debug.apk` = **`6,844,620` bytes** (`6.53 MiB`), SHA-256 `F8C2BBA7E8DBE9E9F5236251F0D3908E0AFAE554EB73C09C71B6013E6E39EE68` |
| `npm ci` | **Not re-run** | Lockfile unchanged (`package.json` / `package-lock.json` unmodified; zero new dependencies installed) |

---

## 8. Performance Measurements
**Measured locally (unthrottled Chrome headless on `127.0.0.1` serving production `dist/`):**
- **LCP:** `524 ms` (baseline `1220 ms` / diag `1048 ms`)
- **FCP:** `348 ms` (baseline `924 ms` / diag `752 ms`)
- **CLS:** `0` (baseline `0` / diag `0.0002`)
- **DOMContentLoaded / Load:** `271 ms` / `272 ms`
- **Tab-switch interaction latency proxy (HR Overview → Hiring, 2×rAF):** `15 ms` (down from `54 ms` on first post-edit run)
- **Initial resource requests:** `16`

> **Honesty caveat:** Loopback desktop measurements do **not** establish `<2.5s LCP / <200ms INP` on low-end Android devices over 3G/4G. Real-device field / throttled Lighthouse measurements remain **Untested**.

---

## 9. Accessibility Results
**Verified automatically in headless Chrome (Login):**
- `lang="en"`, `viewportMeta="width=device-width, initial-scale=1.0, viewport-fit=cover"` (pinch zoom enabled)
- `hasMain: true`, `h1Count: 1`
- `imgsMissingAlt: 0`, `buttonsNoName: 0`, `inputsNoLabel: 0`
- `smallTargetsUnder36px: 0` *(improved from 3)*
- Visible `:focus-visible` ring, `prefers-reduced-motion` and `prefers-reduced-transparency` media rules present.
- **Untested:** Full axe-core audit, TalkBack / NVDA screen-reader walkthrough, and keyboard-only modal focus trapping.

---

## 10. Android Build Status
- **Tested locally:** `npx cap sync android`, `gradlew.bat test --no-daemon` (`exit 0`), `gradlew.bat assembleDebug --no-daemon` (`exit 0`).
- **Package ID preserved:** `com.tumukuru.connect`, display name `Tumkur Connect`.
- **Debug APK:** `android/app/build/outputs/apk/debug/app-debug.apk` (`6,844,620` bytes, SHA-256 `F8C2BBA7E8DBE9E9F5236251F0D3908E0AFAE554EB73C09C71B6013E6E39EE68`).
- **Blocked / Untested:** Signed release APK/AAB (requires protected release keystore secrets in CI/local) and physical Android device installation/runtime verification (no `adb` device attached).

---

## 11. Notification Integration Status
- **Implemented & unit-tested locally:** Foreground glass alert banner, quiet hours (`22:00–06:00 IST`) with safety & active-trip overrides, privacy-redacted lock-screen payloads, deduplication keys, deep-link routing on tap, per-category toggles, sound/vibration preferences, SW `push` / `notificationclick` handlers.
- **Blocked / Untested:** Live FCM token registration & background delivery requires `VITE_FIREBASE_VAPID_KEY` and server Admin SDK credentials; Android heads-up channel & lock-screen checks require a physical device.

---

## 12. AI Integration Status (Gemini & Grok)
- **Implemented & unit-tested locally:** `api/verify-documents.js` server-side dual-provider checks with strict PII scrubbing, prompt-injection neutralization, upload validation, editable OCR preview, explicit **5-color scale** (`GREEN`/`BLUE`/`YELLOW`/`GREY`/`RED`), correction note, human-review option, and zero auto-rejection.
- **Blocked:** Live Gemini (`GEMINI_API_KEY`) and Grok (`XAI_API_KEY`) calls return honest unavailable status until API keys are set server-side. Never placed in frontend bundles.

---

## 13. Remaining Bugs, Security Gaps & Blockers
1. **Server credentials missing locally/live:** `FIREBASE_SERVICE_ACCOUNT_JSON`, `firebase-admin` server package, SMTP credentials, `GEMINI_API_KEY`, `XAI_API_KEY`, `VITE_FIREBASE_VAPID_KEY`, payment gateway keys, and SOS dispatch webhook are unconfigured; endpoints fail safely with HTTP `503`.
2. **Account deletion rule gap (`A-14`):** `ProfileView.jsx` calls client delete, blocked by `firestore.rules` (`allow delete: if false;`) — implement `account.delete` trusted server command.
3. **Chat/Announcement read scope (`A-15`):** Tighten `chatRooms` and `announcements` rules from `isSignedIn()` to participant / company membership before multi-tenant rollout.
4. **Partial secondary translation:** Primary shell, nav, headings, KPI cards/subtitles, Update popup, and notification controls are translated into EN/KN/HI; deeper prose notes (e.g., legal/telemetry notices, demo fixture descriptions, `ProfileView`, `DownloadPage`, `CompanyBus`) still contain English strings.
5. **Firebase Emulator integration & physical device tests:** Not executed in this workspace (`firebase` CLI, `adb`, and physical devices absent).
6. **Public deployment / DB migration:** Intentionally withheld per prompt instructions until explicitly approved.

---

## 14. Environment Configuration & Updated README
Updated [README.md](../README.md) with Windows PowerShell Android build commands and link to this report. See [ENVIRONMENT.md](ENVIRONMENT.md) and `.env.example` for exact variable names (`VITE_FIREBASE_VAPID_KEY`, `VITE_ALLOW_MOTO`, `VITE_APP_ORIGIN`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `GEMINI_API_KEY`, `XAI_API_KEY`, SMTP keys).

---

## 15. Manual Android Testing Checklist (Real Device)
- [ ] Install debug APK on Android 7.0+ (`minSdk 24`) and verify app name `Tumkur Connect` and TC gear icon.
- [ ] Test cold launch, rotation, pinch zoom, dark/light theme, and EN / ಕನ್ನಡ / हिन्दी font legibility.
- [ ] Verify hardware Back button closes modals/drawers before exiting app.
- [ ] Test Email login, Google Sign-In (`SHA-1` registered / `/native-login` browser fallback), Phone OTP, and logout.
- [ ] Verify GPS permission granted vs denied (must never report Tumakuru centre as real GPS or SOS location).
- [ ] Test notification permissions (Android 13+), foreground banner, background tap deep-link, quiet hours, and lock-screen privacy.
- [ ] Test offline banner, reconnection recovery, and `UpdatePrompt` defer behavior while a demo trip is active.
- [ ] Test `tel:112` dialler launch remains distinct from server SOS acknowledgement.
- [ ] Verify upgrade compatibility note before switching between debug-signed and release-signed builds.

---

## 16. Release Preparation Checklist
- [ ] Provision protected release keystore (`ANDROID_KEYSTORE_*` secrets) and build signed APK/AAB.
- [ ] Register production SHA-1 / SHA-256 fingerprints in Firebase Console.
- [ ] Configure `FIREBASE_SERVICE_ACCOUNT_JSON`, `firebase-admin`, `VITE_FIREBASE_VAPID_KEY`, `GEMINI_API_KEY`, `XAI_API_KEY`, SMTP, and payment/SOS webhooks on server.
- [ ] Tighten `firestore.rules` for `chatRooms` & `announcements`, deploy rules/indexes to staging emulator, and test account deletion via server command.
- [ ] Complete Firebase backup + dry-run `scripts/migrate-v1-to-v2.mjs --dry-run` and obtain explicit owner sign-off before live migration.
- [ ] Complete manual Android device QA checklist above, then update `public/version.json` with measured release APK size & SHA-256 before public release.
