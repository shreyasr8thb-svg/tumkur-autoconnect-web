# Tumkur Connect — Architecture, Schema v2 & Permissions

## 1. Topology (Single Trusted Backend)
- **Web Frontend:** React 19 + Vite 8 + incremental TypeScript (`src/types/`, `src/domain/`, `src/i18n/`, modular portal views), deployed on Vercel.
- **Native Shell:** Capacitor 8 Android (`com.tumukuru.connect`, preserved for update compatibility).
- **Identity & Data:** Firebase Auth (Google, Email/Password, Phone OTP) + Cloud Firestore + restricted Firebase Storage (`spark-a73bb`).
- **Trusted Server Layer:** Shared atomic command engine (`server/commandEngine.js`) exposed via Vercel Serverless Functions (`api/commands/[action].js`, `api/send-email.js`, `api/verify-documents.js`, `api/geocode.js`, `api/health.js`, `api/auth/email-otp.js`) and usable directly in Firebase Cloud Functions / local tests / emulator runs. Every privileged action has **one authoritative owner** in `server/commandEngine.js`.

## 2. Role & Identity Model
Four user-facing portals (preserving legacy role IDs without breaking accounts):
| Stored ID | Display Name | Notes |
| --- | --- | --- |
| `hr` | HR / Employer | Consolidates legacy OwnerDashboard tools; scoped company RBAC (`owner`, `recruiter`, `payroll_reviewer`, `shift_manager`, `transport_coordinator`). |
| `worker` | Worker | Stable Firebase UID + portable skill passport; separate globally unique company Worker ID issued **only** on confirmed joining (`TC-W-XXXX-XXXX`). |
| `driver` | Cab / Auto Driver | Private, company, or fleet affiliation; separate driver & vehicle eligibility review. |
| `jobfinder` | Job Seeker | Private job search without Aadhaar or blood group; no résumé required to apply. |

**Security invariant:** Client-chosen `role` controls **onboarding UI only**. Server-issued custom claims / `roleGrants` / `companyStaff` documents control every privileged operation. Normal HR cannot verify their own company, grant themselves platform review permissions, or read another employer's records.

## 3. Firestore Collections (Schema v2)
- `users/{uid}` — Non-sensitive public/session profile (`fullName`, `preferredLanguage`, `role`, `approvedRoles`, `profileComplete`, `photoURL`, legacy aliases kept read-only).
- `users_private/{uid}` — Restricted PII (phone, DOB, emergency contacts, residential address, migration retention metadata). Never copied into badges, reports, or job cards.
- `skill_passports/{uid}` — Portable verified/self-reported skills, certificates (persisted Storage paths + status), practical assessments, career ladder progress.
- `companies/{companyId}` — Decoupled from HR UID! Legacy HR-UID company IDs are preserved via `legacyOwnerUid` mapping. Fields: `name`, `industry`, `verificationStatus` (`pending|verified|suspended`), `sites[]`, `gates[]`, `shifts[]`, `memberCount`.
- `company_staff/{companyId_uid}` — Scoped HR staff roles (`owner`, `recruiter`, `payroll_reviewer`, `shift_manager`, `transport_coordinator`).
- `employments/{employmentId}` — Dated employment records (`workerUid`, `companyId`, `siteId`, `trade`, `badgeId`, `status`: `invited|accepted|active|exit_requested|left_release_pending|released|disputed`, `version`, `startDate`, `exitEffectiveDate`, `releaseRef`).
- `active_employment_pointers/{workerUid}` — Single authoritative pointer guaranteeing **at most one** active assignment per person under concurrent confirms.
- `badge_reservations/{badgeId}` — Atomic uniqueness reservation for `TC-W-XXXX-XXXX` (never reused after permanent retirement).
- `pass_tokens/{tokenId}` — Short-lived opaque QR pass tokens bound to `purpose` (`gate_checkin|shuttle_boarding|canteen`), `employmentId`, `expiresAt`, `revokedAt`, `usedAt`.
- `releases/{releaseId}` — Dated one-use release tied to exact `employmentId`, `fromCompanyId`, `issuedBy`, `consumedByEmploymentId`, `status`.
- `release_disputes/{disputeId}` — Reason, timeline, correction requests, reminders, escalation to alternate authorized officer.
- `shifts/{shiftId}` — Plant, line, machine, trade, start/end ISO (supports cross-midnight), `requiredCount`, `assignedUids[]`, `confirmedUids[]`, `checkedInUids[]`, `onLeaveUids[]`, `gateId`.
- `attendance_events/{eventId}` — Append-only gate QR / smart-card / approved terminal events (NO raw biometric data).
- `jobs/{jobId}` — Full transparency fields (`status`: `draft|published|paused|closed|archived`, `siteId`, `gateId`, `reportingTime`, `wageMinPaise`, `wageMaxPaise`, `wagePeriod`, `deductionsNote`, `contractType`, `vacancies`, `closingDate`, `transportIncluded`, `benefits[]`).
- `applications/{applicationId}` — Separate from membership requests! Stages: `applied|shortlisted|assessment|interview|offer|accepted|declined|withdrawn|joined`.
- `join_requests/{requestId}` — Membership verification requests only (legacy records with `jobId` migrated to `applications`).
- `payslips/{payslipId}` — Employer-issued monthly payroll records (base, OT, incentives, deductions, PF, take-home in integer paise). Clearly separated from personal estimates in `users/{uid}`.
- `ledger_entries/{entryId}` — Immutable double-entry-style ledger for fares, subsidies, platform fees, refunds, canteen top-ups/debits, payroll adjustments, and payouts.
- `vehicles/{vehicleId}` — Shared catalogue class (`auto|mini|sedan|suv|van|minibus|company_bus|moto`), ownership (`owned|rented|fleet|employer`), docs (licence, RC, insurance, permit + expiries), `reviewStatus`.
- `quotes/{quoteId}` — Server-priced expiring quotes in integer paise with routing source (`provider|estimate`).
- `rides/{rideId}` — Separate document per journey (NOT keyed by `user.uid`!). Full state machine: `quoted|searching|assigned|approaching|arrived|pickup_verified|in_trip|completed|cancelled|timeout|reassigned|no_show|disputed`.
- `dispatch_offers/{offerId}` — Timed driver dispatch offers preventing overlapping/duplicate accepts.
- `shuttle_routes/{routeId}` & `shuttle_departures/{departureId}` & `seat_reservations/{departureId_uid}` — Ordered stops, capacity, waitlists, one seat per passenger per departure, guest pass validation.
- `verification_jobs/{jobId}` — Consent-gated Gemini + Grok document verification records with PII-scrubbed query logs, citations, per-claim labels, partial failure state.
- `safety_alerts/{alertId}` — Honest delivery state (`pending|dialer_opened|acknowledged|failed`), `testMode` flag, explicit GPS availability.
- `audit_events/{eventId}` — Append-only audit log for every command.
- `notification_outbox/{outboxId}` & `notifications/{notifId}` — Committed atomically with state changes; delivered after commit with dedupe keys.
- `idempotency_keys/{key}` — Deduplicates retried mutations.

## 4. Command Authorization Matrix
| Command | Allowed Caller | Key Preconditions | Atomic Updates | Idempotency |
| --- | --- | --- | --- | --- |
| `company.create` | Signed-in user | Valid name/site; sets `verificationStatus: 'pending'` | Company + owner staff grant + audit | Yes |
| `company.verify` | Platform reviewer only | Cannot self-verify | Company status + audit | Yes |
| `employment.requestExit` | Worker (self) or current HR | Active employment, matching version | Status `exit_requested`, keeps badge active until effective date | Yes |
| `employment.markLeft` | Current company HR | Effective exit reached | Status `left_release_pending`, revoke badge & passes, close pointer, reconcile future shuttles | Yes |
| `employment.approveRelease` | Previous company HR only | Closed employment | One-use release receipt + outbox + audit | Yes |
| `employment.confirmHire` | Verified new HR | Worker acceptance + valid unconsumed release (if prior unresolved/active) | Consume release, reserve unique `TC-W-XXXX-XXXX`, activate pointer, invalidate conflicting invites | Yes |
| `badge.issuePass` | Active worker (self) | Active non-revoked employment | Short-lived opaque token (120s TTL) | No (fresh) |
| `badge.verifyScan` | Authorized gate officer / HR | Token unexpired, unused, matching purpose, employment active | Mark used + attendance event | Yes |
| `transport.acceptDispatch` | Eligible verified driver | Online, active vehicle approved, no overlapping trip | Assign ride atomically, expire competing offers | Yes |
| `transport.verifyBoardingCode` | Assigned driver | `< 5` failed attempts, unexpired hash | Transition `arrived → pickup_verified` | Yes |
| `transport.reserveShuttleSeat` | Employee or valid guest pass | Seat available (or waitlist), 1 seat/departure | Decrement count + reservation | Yes |
| `ledger.recordPaymentEvent` | Verified webhook / server | Signature valid, unconsumed event ID | Ledger entry + payment state | Yes |
| `sos.createAlert` | Signed-in user | Explicit location or `unavailable` | Safety alert (`testMode` safe) + honest status | Yes |

## 5. Legacy Migration & Rollback (`scripts/migrate-v1-to-v2.mjs`)
- Run `--dry-run` first to inspect anomalies and quarantine counts without writing.
- Back up Firestore before any approved live run (`gcloud firestore export`).
- Repeated `--apply` runs are 100% idempotent (deterministic target IDs + `migratedFrom` tags).
- Colliding 4-digit `TMR-` IDs are **never** merged automatically; both are quarantined in `migration_quarantine` with historical aliases preserved.
- Missing memberships **never** synthesize an approved release.
- Rollback reads the generated migration manifest and removes only documents stamped by that exact `runId` without touching legacy collections.
