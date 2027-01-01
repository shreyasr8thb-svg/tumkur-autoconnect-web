# Tumkur Connect

Multilingual workforce and commute platform for **Tumakuru's** auto-component factories and manufacturing MSMEs. Built with React 19, Vite 8, Firebase Auth & Firestore, Capacitor 8 Android, Leaflet, Lucide, and incremental TypeScript.

- **Four portals, one identity:** `HR / Employer`, `Worker`, `Cab / Auto Driver`, and `Job Seeker`
- **Languages:** English (`en`), ಕನ್ನಡ (`kn`), हिन्दी (`hi`)
- **Brand:** Original TC gear emblem preserved (`src/assets/tc-emblem.png`); Android package ID preserved (`com.tumukuru.connect`)

## Quick Start

```bash
npm ci
cp .env.example .env.local   # fill in environment-specific values if needed
npm run dev
```

To explore the complete 6:00 AM CNC shift journey without live Firebase credentials, click **Explore Isolated Demo** on the login page (clearly labelled fictional fixtures only: `Nandi Precision Components Pvt. Ltd. (Demo)` and `Kalpataru Auto Forgings LLP (Demo)`).

## Scripts & Verification

```bash
npm run lint     # ESLint across src/, api/, server/, scripts/, tests/
npm test         # Node native test runner (domain logic, concurrency, migration, PII safety)
npm run build    # Production Vite build (code-split chunks in dist/)
npm run preview  # Serve built dist/ locally
```

## Android Build

```bash
npm run build
npx cap sync android
cd android && ./gradlew test && ./gradlew assembleDebug
```

On Windows PowerShell:
```powershell
$env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
$env:ANDROID_SDK_ROOT = "$env:LOCALAPPDATA\Android\Sdk"
npx cap sync android
cd android
.\gradlew.bat test --no-daemon
.\gradlew.bat assembleDebug --no-daemon
```

## Key Documentation
- [docs/AUDIT_AND_HANDOVER_V3.md](docs/AUDIT_AND_HANDOVER_V3.md) — Tumkur Connect 3.0 audit, fixes, visual/responsive/perf/a11y results, Android & release checklists
- [docs/UPGRADE_TRACKER.md](docs/UPGRADE_TRACKER.md) — Baseline feature audit & 12-section checklist
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Schema v2, single command engine, permissions & migration
- [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) — Environment variables, OAuth domains & setup behavior
- [docs/RELEASE_RUNBOOK.md](docs/RELEASE_RUNBOOK.md) — Signing, rollback, iOS PWA honesty & launch blockers

## Migration (v1 → v2)

```bash
node scripts/migrate-v1-to-v2.mjs --input backup.json --dry-run
node scripts/migrate-v1-to-v2.mjs --input backup.json --apply --output migrated.json --report report.json
node scripts/migrate-v1-to-v2.mjs --rollback migrated.json --run-id mig_v2_run
```

## Diagnostic Files
Historical build files (`jobs*.json`, `runs*.json`, `logs10.txt`) are retained strictly as historical diagnostics and are excluded from product data and deployments.
