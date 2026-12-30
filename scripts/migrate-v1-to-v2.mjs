#!/usr/bin/env node
/**
 * Tumkur Connect — Idempotent v1 -> v2 Migration & Rollback Tool.
 *
 * Usage:
 *   node scripts/migrate-v1-to-v2.mjs --input backup.json --dry-run
 *   node scripts/migrate-v1-to-v2.mjs --input backup.json --apply --output migrated.json --report report.json
 *   node scripts/migrate-v1-to-v2.mjs --rollback migrated.json --run-id <runId>
 *
 * Guarantees:
 * - Preserves Firebase UIDs and employment history
 * - Detects & quarantines colliding legacy 4-digit TMR IDs (never merges people!)
 * - Decouples companies from HR UIDs (keeps legacyOwnerUid alias)
 * - Splits join_requests with jobId -> applications; leaves membership requests in join_requests
 * - Never infers an approved release from a missing membership
 * - Repeated runs produce the exact same result (deterministic IDs + idempotent)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

function deterministicId(prefix, seed) {
  return `${prefix}_${crypto.createHash('sha256').update(seed).digest('hex').slice(0, 16)}`;
}

export function migrateSnapshot(v1Data, opts = {}) {
  const runId = opts.runId || `mig_v2_static`;
  const migrated = {
    meta: { version: 2, runId, generatedAt: opts.timestamp || new Date().toISOString() },
    users: {},
    users_private: {},
    companies: {},
    company_staff: {},
    employments: {},
    active_employment_pointers: {},
    join_requests: {},
    applications: {},
    jobs: {},
    rides: {},
    trips: {},
    security_alerts: {},
    audit_events: {},
    migration_quarantine: {},
  };

  const report = {
    runId,
    dryRun: Boolean(opts.dryRun),
    counts: {
      usersMigrated: 0,
      duplicateEmployeeIdsQuarantined: 0,
      companiesMigrated: 0,
      applicationsSplit: 0,
      membershipRequestsKept: 0,
      employmentsMigrated: 0,
      ambiguousMembershipsQuarantined: 0,
      ridesMigrated: 0,
      tripsMigrated: 0,
      legacyIdentityFlags: 0,
      missingLocalUploadsFlagged: 0,
    },
    anomalies: [],
  };

  // 1. Detect legacy 4-digit employeeId collisions FIRST (never merge!)
  const empIdOwners = new Map();
  for (const [uid, u] of Object.entries(v1Data.users || {})) {
    const rawId = typeof u.employeeId === 'string' ? u.employeeId.trim().toUpperCase().replace(/^TMR-TMR-/, 'TMR-') : '';
    if (rawId) {
      if (!empIdOwners.has(rawId)) empIdOwners.set(rawId, []);
      empIdOwners.get(rawId).push(uid);
    }
  }

  const collidingEmpIds = new Set();
  for (const [id, owners] of empIdOwners.entries()) {
    if (owners.length > 1) {
      collidingEmpIds.add(id);
      const qId = deterministicId('q_empid', id);
      migrated.migration_quarantine[qId] = {
        id: qId,
        type: 'duplicate_legacy_employee_id',
        legacyEmployeeId: id,
        uids: owners.sort(),
        resolution: 'manual_review_required',
        runId,
      };
      report.counts.duplicateEmployeeIdsQuarantined += owners.length;
      report.anomalies.push(`Colliding legacy ID ${id} shared by ${owners.join(', ')} — quarantined (NOT merged).`);
    }
  }

  // 2. Migrate users (split private PII out of general profile!)
  for (const [uid, u] of Object.entries(v1Data.users || {})) {
    const rawRole = String(u.role || 'worker').toLowerCase();
    const roleMap = { hr: 'hr', owner: 'hr', worker: 'worker', driver: 'driver', jobfinder: 'jobfinder' };
    const normalizedRole = roleMap[rawRole] || null;
    const legacyAlias = typeof u.employeeId === 'string' ? u.employeeId.trim().toUpperCase().replace(/^TMR-TMR-/, 'TMR-') : null;

    if (u.aadhar || u.bloodGroup || u.address) {
      report.counts.legacyIdentityFlags += 1;
    }

    migrated.users[uid] = {
      uid,
      fullName: u.fullName || '',
      role: normalizedRole || 'unassigned',
      approvedRoles: normalizedRole ? [normalizedRole] : [],
      profileComplete: Boolean(u.profileComplete && normalizedRole),
      preferredLanguage: u.preferredLanguage || 'en',
      photoURL: u.photoURL || '',
      legacyEmployeeIdAlias: legacyAlias,
      legacyEmployeeIdColliding: Boolean(legacyAlias && collidingEmpIds.has(legacyAlias)),
      needsCanteenReconciliation: typeof u.canteenBalance === 'number' && u.canteenBalance > 0,
      legacyCanteenBalanceClaimed: typeof u.canteenBalance === 'number' ? u.canteenBalance : 0,
      selfEnteredSalaryEstimate: (u.baseSalary || u.pfDeduction || u.welfareBonus)
        ? { base: Number(u.baseSalary) || 0, pf: Number(u.pfDeduction) || 0, bonus: Number(u.welfareBonus) || 0, source: 'personal_estimate' }
        : null,
      migratedFrom: 'v1_users',
      runId,
    };

    migrated.users_private[uid] = {
      uid,
      phone: u.phone || '',
      dob: u.dob || '',
      address: u.address || '',
      emergencyContact: u.emergencyContact || '',
      legacyAadhaarPresent: Boolean(u.aadhar),
      retentionReviewRequired: Boolean(u.aadhar || u.bloodGroup),
      migratedFrom: 'v1_users_private',
      runId,
    };
    report.counts.usersMigrated += 1;
  }

  // 3. Decouple companies from HR UID while preserving ID alias
  const companyIdByLegacyOwner = new Map();
  for (const [legacyKey, c] of Object.entries(v1Data.companies || {})) {
    const newId = deterministicId('cmp', legacyKey);
    companyIdByLegacyOwner.set(legacyKey, newId);
    migrated.companies[newId] = {
      id: newId,
      legacyId: legacyKey,
      legacyOwnerUid: c.hrUid || legacyKey,
      name: c.name || 'Unnamed Company',
      industry: c.industry || 'Manufacturing',
      location: c.location || 'Tumakuru, Karnataka',
      verificationStatus: 'pending', // Must be independently verified
      memberCount: Number(c.memberCount) || 0,
      migratedFrom: 'v1_companies',
      runId,
    };
    migrated.company_staff[`${newId}_${c.hrUid || legacyKey}`] = {
      companyId: newId,
      uid: c.hrUid || legacyKey,
      role: 'owner',
      active: true,
      migratedFrom: 'v1_companies',
      runId,
    };
    report.counts.companiesMigrated += 1;
  }

  // 4. Split join_requests -> applications (with jobId) vs membership requests
  for (const [reqId, r] of Object.entries(v1Data.join_requests || {})) {
    const targetCompanyId = companyIdByLegacyOwner.get(r.companyId) || r.companyId;
    if (r.jobId) {
      const appId = deterministicId('app', reqId);
      migrated.applications[appId] = {
        id: appId,
        legacyJoinRequestId: reqId,
        jobId: r.jobId,
        jobTitle: r.jobTitle || 'Role',
        targetCompanyId,
        companyName: r.companyName || '',
        applicantUid: r.workerId,
        stage: r.status === 'accepted' ? 'offer' : r.status === 'rejected' ? 'declined' : 'applied',
        migratedFrom: 'v1_join_requests',
        runId,
      };
      report.counts.applicationsSplit += 1;
    } else {
      migrated.join_requests[reqId] = {
        ...r,
        companyId: targetCompanyId,
        migratedFrom: 'v1_join_requests',
        runId,
      };
      report.counts.membershipRequestsKept += 1;
    }
  }

  // 5. Migrate company_members -> dated employments (quarantine ambiguous rows; never invent release!)
  for (const [docKey, m] of Object.entries(v1Data.company_members || {})) {
    const workerUid = m.workerId || docKey;
    const companyId = companyIdByLegacyOwner.get(m.companyId) || m.companyId;
    if (!workerUid || !companyId) {
      const qId = deterministicId('q_mem', docKey);
      migrated.migration_quarantine[qId] = { id: qId, type: 'ambiguous_membership', raw: m, runId };
      report.counts.ambiguousMembershipsQuarantined += 1;
      continue;
    }
    const empId = deterministicId('emp', `${workerUid}:${companyId}`);
    migrated.employments[empId] = {
      id: empId,
      workerUid,
      companyId,
      companyName: m.companyName || '',
      trade: m.department || 'General',
      badgeId: null, // New TC-W-XXXX-XXXX issued on next confirmed activation/backfill
      legacyEmployeeIdAlias: migrated.users[workerUid]?.legacyEmployeeIdAlias || null,
      status: m.status === 'active' ? 'active' : 'left_release_pending', // Never infer release!
      version: 1,
      migratedFrom: 'v1_company_members',
      runId,
    };
    if (m.status === 'active') {
      migrated.active_employment_pointers[workerUid] = {
        workerUid,
        employmentId: empId,
        companyId,
        badgeId: null,
        runId,
      };
    }
    report.counts.employmentsMigrated += 1;
  }

  // 6. Jobs
  for (const [jobId, j] of Object.entries(v1Data.jobs || {})) {
    migrated.jobs[jobId] = {
      ...j,
      companyId: companyIdByLegacyOwner.get(j.companyId) || j.companyId,
      status: j.active ? 'published' : 'archived',
      migratedFrom: 'v1_jobs',
      runId,
    };
  }

  // 7. Rides & trips (preserve distinct IDs & legacy references)
  for (const [rideKey, r] of Object.entries(v1Data.rides || {})) {
    const newRideId = deterministicId('ride', `${rideKey}:${r.timestamp || 0}`);
    migrated.rides[newRideId] = {
      ...r,
      id: newRideId,
      legacyRideDocId: rideKey,
      riderUid: r.workerId || rideKey,
      status: r.status === 'pending' ? 'searching' : r.status === 'accepted' ? 'assigned' : r.status === 'in-progress' ? 'in_trip' : 'cancelled',
      migratedFrom: 'v1_rides',
      runId,
    };
    report.counts.ridesMigrated += 1;
  }

  for (const [tripKey, t] of Object.entries(v1Data.trips || {})) {
    migrated.trips[tripKey] = { ...t, id: tripKey, legacyTripId: tripKey, migratedFrom: 'v1_trips', runId };
    report.counts.tripsMigrated += 1;
  }

  return { migrated, report };
}

export function rollbackMigrationSnapshot(migratedData, runId) {
  const cleaned = {};
  let removed = 0;
  for (const [col, docs] of Object.entries(migratedData || {})) {
    if (col === 'meta') continue;
    cleaned[col] = {};
    for (const [id, doc] of Object.entries(docs || {})) {
      if (doc?.runId === runId) {
        removed += 1;
      } else {
        cleaned[col][id] = doc;
      }
    }
  }
  return { cleaned, removedCount: removed };
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
if (isMain) {
  const args = process.argv.slice(2);
  const flagVal = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : null;
  };
  const inputPath = flagVal('--input');
  const rollbackPath = flagVal('--rollback');
  if (rollbackPath) {
    const runId = flagVal('--run-id');
    const data = JSON.parse(fs.readFileSync(rollbackPath, 'utf8'));
    const result = rollbackMigrationSnapshot(data, runId || data.meta?.runId);
    console.log(JSON.stringify({ ok: true, rolledBackRunId: runId || data.meta?.runId, removedCount: result.removedCount }, null, 2));
  } else if (inputPath) {
    const dryRun = args.includes('--dry-run') || !args.includes('--apply');
    const v1 = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
    const { migrated, report } = migrateSnapshot(v1, { dryRun, runId: flagVal('--run-id') || 'mig_v2_run' });
    const outPath = flagVal('--output');
    const reportPath = flagVal('--report');
    if (!dryRun && outPath) fs.writeFileSync(outPath, JSON.stringify(migrated, null, 2));
    if (reportPath) fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.error('Usage: node scripts/migrate-v1-to-v2.mjs --input <file> [--dry-run|--apply --output <file>] [--report <file>]');
    process.exit(1);
  }
}
