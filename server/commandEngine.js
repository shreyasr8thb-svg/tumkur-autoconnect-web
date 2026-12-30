/**
 * Tumkur Connect — Single Authoritative Command Engine (server-side only).
 *
 * Every privileged mutation executes here with:
 * - Caller authentication & role/company scope verification
 * - Precondition & version checking (optimistic concurrency)
 * - Atomic transaction semantics via an injected `store` adapter
 *   (in-memory transactional store for unit/contract tests; Firestore Admin adapter in prod)
 * - Idempotency key deduplication
 * - Immutable audit_events + notification_outbox entries written atomically
 */
import crypto from 'node:crypto';

const SAFE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

function makeBadgeId() {
  const bytes = crypto.randomBytes(8);
  let p1 = '';
  let p2 = '';
  for (let i = 0; i < 4; i += 1) p1 += SAFE_ALPHABET[bytes[i] % SAFE_ALPHABET.length];
  for (let i = 4; i < 8; i += 1) p2 += SAFE_ALPHABET[bytes[i] % SAFE_ALPHABET.length];
  return `TC-W-${p1}-${p2}`;
}

function hashSecret(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}`;
}

function makeOpaqueToken() {
  return `TCP_${crypto.randomBytes(20).toString('hex')}`;
}

function makeBoardingCode() {
  const num = crypto.randomBytes(4).readUInt32BE(0);
  return String(100000 + (num % 900000));
}

export class CommandError extends Error {
  constructor(code, message, status = 400, meta = {}) {
    super(message);
    this.name = 'CommandError';
    this.code = code;
    this.status = status;
    this.meta = meta;
  }
}

/**
 * Simple serializable in-memory transactional store matching Firestore transaction semantics.
 * Used for automated unit/concurrency tests and isolated local simulation.
 */
export function createInMemoryStore(seed = {}) {
  const collections = new Map();
  for (const [col, docs] of Object.entries(seed)) {
    const map = new Map();
    for (const [id, data] of Object.entries(docs || {})) {
      map.set(id, structuredClone(data));
    }
    collections.set(col, map);
  }

  function ensureCol(col) {
    if (!collections.has(col)) collections.set(col, new Map());
    return collections.get(col);
  }

  let chain = Promise.resolve();

  return {
    snapshot() {
      const out = {};
      for (const [col, map] of collections.entries()) {
        out[col] = {};
        for (const [id, val] of map.entries()) out[col][id] = structuredClone(val);
      }
      return out;
    },
    async runTransaction(fn) {
      let release;
      const prev = chain;
      chain = new Promise((res) => { release = res; });
      await prev;
      const stagedWrites = [];
      const stagedDeletes = [];
      const tx = {
        async get(col, id) {
          const val = ensureCol(col).get(id);
          return val ? structuredClone(val) : null;
        },
        async query(col, predicate) {
          const out = [];
          for (const [id, val] of ensureCol(col).entries()) {
            const copy = structuredClone(val);
            if (predicate(copy, id)) out.push({ id, ...copy });
          }
          return out;
        },
        set(col, id, data) {
          stagedWrites.push({ col, id, data: structuredClone(data), merge: false });
        },
        merge(col, id, data) {
          stagedWrites.push({ col, id, data: structuredClone(data), merge: true });
        },
        delete(col, id) {
          stagedDeletes.push({ col, id });
        },
      };
      try {
        const result = await fn(tx);
        for (const w of stagedWrites) {
          const m = ensureCol(w.col);
          if (w.merge && m.has(w.id)) {
            m.set(w.id, { ...m.get(w.id), ...w.data });
          } else {
            m.set(w.id, w.data);
          }
        }
        for (const d of stagedDeletes) {
          ensureCol(d.col).delete(d.id);
        }
        return result;
      } finally {
        release();
      }
    },
  };
}

function appendAuditAndOutbox(tx, { actorUid, action, entityType, entityId, companyId = null, summary, notifications = [], nowMs }) {
  const auditId = makeId('aud');
  tx.set('audit_events', auditId, {
    id: auditId,
    actorUid,
    action,
    entityType,
    entityId,
    companyId,
    summary,
    createdAtMs: nowMs,
  });
  for (const n of notifications) {
    const outboxId = makeId('out');
    tx.set('notification_outbox', outboxId, {
      id: outboxId,
      userId: n.userId,
      type: n.type || 'info',
      title: n.title,
      body: n.body,
      dedupeKey: n.dedupeKey || `${action}:${entityId}:${n.userId}`,
      status: 'pending',
      createdAtMs: nowMs,
    });
    // Also project to notifications collection for immediate post-commit display
    tx.set('notifications', n.id || makeId('ntf'), {
      userId: n.userId,
      type: n.type || 'info',
      title: n.title,
      body: n.body,
      read: false,
      timestamp: nowMs,
    });
  }
}

async function assertCompanyStaff(tx, companyId, actor, allowedRoles = null) {
  if (!actor?.uid) throw new CommandError('unauthenticated', 'Sign in required.', 401);
  if (actor.platformReviewer) return { role: 'platform_reviewer' };
  const staff = await tx.get('company_staff', `${companyId}_${actor.uid}`);
  if (!staff || staff.active === false) {
    throw new CommandError('forbidden', 'Not authorized for this company.', 403);
  }
  if (allowedRoles && !allowedRoles.includes(staff.role)) {
    throw new CommandError('forbidden_role', `Requires role: ${allowedRoles.join(' / ')}`, 403);
  }
  return staff;
}

const VEHICLE_PRICING = {
  auto: { base: 3000, perKm: 1400, perMin: 150, min: 4000, seats: 3, auth: false },
  mini: { base: 4500, perKm: 1800, perMin: 200, min: 6000, seats: 4, auth: false },
  sedan: { base: 6000, perKm: 2200, perMin: 220, min: 8500, seats: 4, auth: false },
  suv: { base: 8500, perKm: 2800, perMin: 260, min: 12000, seats: 6, auth: false },
  van: { base: 14000, perKm: 3200, perMin: 300, min: 22000, seats: 12, auth: false },
  minibus: { base: 25000, perKm: 4200, perMin: 350, min: 40000, seats: 24, auth: false },
  company_bus: { base: 0, perKm: 0, perMin: 0, min: 0, seats: 40, auth: false },
  moto: { base: 2000, perKm: 900, perMin: 100, min: 2500, seats: 1, auth: true },
};

const VALID_TRIP_TRANSITIONS = {
  quoted: ['searching', 'cancelled', 'timeout'],
  searching: ['assigned', 'cancelled', 'timeout'],
  assigned: ['approaching', 'cancelled', 'reassigned', 'no_show'],
  approaching: ['arrived', 'cancelled', 'reassigned', 'no_show'],
  arrived: ['pickup_verified', 'cancelled', 'reassigned', 'no_show'],
  pickup_verified: ['in_trip', 'cancelled', 'disputed'],
  in_trip: ['completed', 'disputed'],
  completed: ['disputed'],
  cancelled: [],
  timeout: ['searching'],
  reassigned: ['searching', 'assigned', 'cancelled'],
  no_show: ['disputed'],
  disputed: ['completed', 'cancelled'],
};

async function reserveUniqueBadgeId(tx, employmentId, companyId, workerUid, nowMs) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const candidate = makeBadgeId();
    const existing = await tx.get('badge_reservations', candidate);
    if (!existing) {
      tx.set('badge_reservations', candidate, {
        badgeId: candidate,
        employmentId,
        companyId,
        workerUid,
        reservedAtMs: nowMs,
        retiredAtMs: null,
      });
      return candidate;
    }
  }
  throw new CommandError('badge_collision', 'Could not reserve a unique Worker ID after retries.', 503);
}

export async function executeCommand({ store, action, actor, payload = {}, idempotencyKey = null, nowMs = Date.now(), env = process.env }) {
  if (!actor?.uid) {
    throw new CommandError('unauthenticated', 'Authenticated user required.', 401);
  }
  if (!action || typeof action !== 'string') {
    throw new CommandError('invalid_action', 'Command action is required.', 400);
  }

  return store.runTransaction(async (tx) => {
    // Idempotency replay protection
    if (idempotencyKey) {
      const idemDocId = `${actor.uid}_${action}_${hashSecret(idempotencyKey).slice(0, 24)}`;
      const seen = await tx.get('idempotency_keys', idemDocId);
      if (seen) {
        return { ...seen.response, replayed: true };
      }
      tx._idemDocId = idemDocId;
    }

    const finalize = (response) => {
      if (tx._idemDocId) {
        tx.set('idempotency_keys', tx._idemDocId, {
          action,
          actorUid: actor.uid,
          response,
          createdAtMs: nowMs,
        });
      }
      return response;
    };

    switch (action) {
      case 'company.create': {
        const name = String(payload.name || '').trim();
        if (name.length < 2) throw new CommandError('invalid_name', 'Company name is required.');
        const companyId = makeId('cmp');
        const company = {
          id: companyId,
          name,
          industry: String(payload.industry || 'Auto-Components').trim(),
          location: String(payload.location || 'Tumakuru, Karnataka').trim(),
          workContact: String(payload.workContact || actor.email || '').trim(),
          sites: Array.isArray(payload.sites) ? payload.sites : [],
          verificationStatus: 'pending', // NEVER self-verified!
          memberCount: 0,
          createdByUid: actor.uid,
          createdAtMs: nowMs,
        };
        tx.set('companies', companyId, company);
        tx.set('company_staff', `${companyId}_${actor.uid}`, {
          companyId,
          uid: actor.uid,
          role: 'owner',
          active: true,
          grantedAtMs: nowMs,
        });
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'company', entityId: companyId, companyId, summary: `Created company ${name} (pending verification)`, nowMs });
        return finalize({ ok: true, company });
      }

      case 'company.verify': {
        if (!actor.platformReviewer) {
          throw new CommandError('forbidden', 'Only an independently granted platform reviewer may verify companies.', 403);
        }
        const comp = await tx.get('companies', payload.companyId);
        if (!comp) throw new CommandError('not_found', 'Company not found.', 404);
        const status = payload.status === 'verified' ? 'verified' : 'needs_changes';
        tx.merge('companies', payload.companyId, {
          verificationStatus: status,
          verifiedBy: actor.uid,
          verifiedAtMs: nowMs,
        });
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'company', entityId: payload.companyId, companyId: payload.companyId, summary: `Company review set to ${status}`, nowMs });
        return finalize({ ok: true, companyId: payload.companyId, verificationStatus: status });
      }

      case 'company.addStaff': {
        const { companyId, targetUid, role } = payload;
        const allowedStaffRoles = ['recruiter', 'payroll_reviewer', 'shift_manager', 'transport_coordinator'];
        await assertCompanyStaff(tx, companyId, actor, ['owner']);
        if (!targetUid || !allowedStaffRoles.includes(role)) {
          throw new CommandError('invalid_staff_grant', 'Valid targetUid and scoped role required.');
        }
        tx.set('company_staff', `${companyId}_${targetUid}`, {
          companyId,
          uid: targetUid,
          role,
          active: true,
          grantedBy: actor.uid,
          grantedAtMs: nowMs,
        });
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'company_staff', entityId: `${companyId}_${targetUid}`, companyId, summary: `Granted ${role}`, nowMs });
        return finalize({ ok: true, companyId, targetUid, role });
      }

      case 'employment.invite': {
        const { companyId, workerUid, siteId, trade, startDate, contractType = 'permanent' } = payload;
        await assertCompanyStaff(tx, companyId, actor, ['owner', 'recruiter', 'shift_manager']);
        const comp = await tx.get('companies', companyId);
        if (!comp || comp.verificationStatus !== 'verified') {
          throw new CommandError('company_unverified', 'Company must be verified before inviting workers.', 403);
        }
        const empId = makeId('emp');
        const emp = {
          id: empId,
          workerUid,
          companyId,
          companyName: comp.name,
          siteId: siteId || 'main',
          trade: trade || 'General',
          contractType,
          badgeId: null,
          status: 'invited',
          version: 1,
          startDate: startDate || new Date(nowMs).toISOString().slice(0, 10),
          exitRequestedDate: null,
          exitEffectiveDate: null,
          releaseId: null,
          badgeRevokedAtMs: null,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        tx.set('employments', empId, emp);
        appendAuditAndOutbox(tx, {
          actorUid: actor.uid, action, entityType: 'employment', entityId: empId, companyId, summary: `Invited ${workerUid}`, nowMs,
          notifications: [{ userId: workerUid, type: 'join_accepted', title: 'New employment offer', body: `${comp.name} sent a joining invitation for ${emp.trade}.` }],
        });
        return finalize({ ok: true, employment: emp });
      }

      case 'employment.acceptInvite': {
        const emp = await tx.get('employments', payload.employmentId);
        if (!emp) throw new CommandError('not_found', 'Invitation not found.', 404);
        if (emp.workerUid !== actor.uid) throw new CommandError('forbidden', 'Only the invited worker can accept.', 403);
        if (emp.status !== 'invited') throw new CommandError('invalid_state', `Cannot accept from status ${emp.status}.`, 409);
        const updated = { ...emp, status: 'accepted', version: emp.version + 1, acceptedAtMs: nowMs, updatedAtMs: nowMs };
        tx.set('employments', emp.id, updated);
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'employment', entityId: emp.id, companyId: emp.companyId, summary: 'Worker accepted invitation', nowMs });
        return finalize({ ok: true, employment: updated });
      }

      case 'employment.requestExit': {
        const emp = await tx.get('employments', payload.employmentId);
        if (!emp) throw new CommandError('not_found', 'Employment not found.', 404);
        const isWorker = emp.workerUid === actor.uid;
        if (!isWorker) {
          await assertCompanyStaff(tx, emp.companyId, actor, ['owner', 'recruiter', 'shift_manager']);
        }
        if (emp.status !== 'active') throw new CommandError('invalid_state', 'Exit can only be requested on active employment.', 409);
        const requestedLastDay = String(payload.requestedLastDay || new Date(nowMs).toISOString().slice(0, 10));
        const updated = {
          ...emp,
          status: 'exit_requested', // Badge stays active until effective exit!
          exitRequestedDate: requestedLastDay,
          exitRequestedByUid: actor.uid,
          version: emp.version + 1,
          updatedAtMs: nowMs,
        };
        tx.set('employments', emp.id, updated);
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'employment', entityId: emp.id, companyId: emp.companyId, summary: `Exit requested for ${requestedLastDay}`, nowMs });
        return finalize({ ok: true, employment: updated });
      }

      case 'employment.markLeft': {
        const emp = await tx.get('employments', payload.employmentId);
        if (!emp) throw new CommandError('not_found', 'Employment not found.', 404);
        await assertCompanyStaff(tx, emp.companyId, actor, ['owner', 'recruiter']);
        if (emp.status !== 'active' && emp.status !== 'exit_requested') {
          throw new CommandError('invalid_state', `Cannot mark left from ${emp.status}.`, 409);
        }
        if (payload.expectedVersion != null && emp.version !== payload.expectedVersion) {
          throw new CommandError('version_conflict', 'Employment record changed concurrently.', 409);
        }
        // Immediately revoke old badge & retire reservation permanently
        if (emp.badgeId) {
          tx.merge('badge_reservations', emp.badgeId, { retiredAtMs: nowMs, revokedReason: 'employment_exit' });
        }
        const activeTokens = await tx.query('pass_tokens', (t) => t.employmentId === emp.id && t.revokedAtMs == null);
        for (const tok of activeTokens) {
          tx.merge('pass_tokens', tok.id, { revokedAtMs: nowMs });
        }
        // Close active pointer
        const ptr = await tx.get('active_employment_pointers', emp.workerUid);
        if (ptr && ptr.employmentId === emp.id) {
          tx.delete('active_employment_pointers', emp.workerUid);
        }
        // Reconcile future company-shuttle reservations so worker gets honest notice
        const futureSeats = await tx.query(
          'seat_reservations',
          (r) => r.passengerUid === emp.workerUid && r.companyId === emp.companyId && r.status === 'confirmed' && r.departureMs > nowMs,
        );
        for (const seat of futureSeats) {
          tx.merge('seat_reservations', seat.id, { status: 'subsidy_ended_review', updatedAtMs: nowMs });
        }
        const updated = {
          ...emp,
          status: 'left_release_pending',
          exitEffectiveDate: new Date(nowMs).toISOString().slice(0, 10),
          badgeRevokedAtMs: nowMs,
          version: emp.version + 1,
          updatedAtMs: nowMs,
        };
        tx.set('employments', emp.id, updated);
        appendAuditAndOutbox(tx, {
          actorUid: actor.uid, action, entityType: 'employment', entityId: emp.id, companyId: emp.companyId,
          summary: `Marked left; badge ${emp.badgeId || 'none'} revoked permanently`, nowMs,
          notifications: [{ userId: emp.workerUid, type: 'info', title: 'Left · Release pending', body: `Your badge at ${emp.companyName} was revoked. Your personal documents, payslips, skill passport, and applications remain active.` }],
        });
        return finalize({ ok: true, employment: updated, reconciledShuttleSeats: futureSeats.length });
      }

      case 'employment.approveRelease': {
        const emp = await tx.get('employments', payload.employmentId);
        if (!emp) throw new CommandError('not_found', 'Employment not found.', 404);
        // ONLY previous company HR may approve release!
        await assertCompanyStaff(tx, emp.companyId, actor, ['owner', 'recruiter']);
        if (emp.status !== 'left_release_pending' && emp.status !== 'disputed') {
          throw new CommandError('invalid_state', 'Release requires a closed (left) employment.', 409);
        }
        const releaseId = makeId('rel');
        const release = {
          id: releaseId,
          employmentId: emp.id,
          workerUid: emp.workerUid,
          fromCompanyId: emp.companyId,
          approvedByUid: actor.uid,
          approvedAtMs: nowMs,
          consumedByEmploymentId: null,
          consumedAtMs: null,
          status: 'issued',
        };
        tx.set('releases', releaseId, release);
        tx.set('employments', emp.id, {
          ...emp,
          releaseId,
          version: emp.version + 1,
          updatedAtMs: nowMs,
        });
        appendAuditAndOutbox(tx, {
          actorUid: actor.uid, action, entityType: 'release', entityId: releaseId, companyId: emp.companyId,
          summary: `One-use release issued for ${emp.id}`, nowMs,
          notifications: [{ userId: emp.workerUid, type: 'join_accepted', title: 'Release approved', body: `One-use release receipt ${releaseId} issued by ${emp.companyName}.` }],
        });
        return finalize({ ok: true, release });
      }

      case 'employment.disputeRelease': {
        const emp = await tx.get('employments', payload.employmentId);
        if (!emp) throw new CommandError('not_found', 'Employment not found.', 404);
        const isWorker = emp.workerUid === actor.uid;
        if (!isWorker) await assertCompanyStaff(tx, emp.companyId, actor, ['owner', 'recruiter']);
        const disputeId = makeId('dsp');
        const dispute = {
          id: disputeId,
          employmentId: emp.id,
          workerUid: emp.workerUid,
          fromCompanyId: emp.companyId,
          reason: String(payload.reason || 'Correction requested').trim(),
          status: 'open',
          escalated: Boolean(payload.escalate),
          createdByUid: actor.uid,
          createdAtMs: nowMs,
        };
        tx.set('release_disputes', disputeId, dispute);
        tx.merge('employments', emp.id, { status: 'disputed', version: emp.version + 1, updatedAtMs: nowMs });
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'release_dispute', entityId: disputeId, companyId: emp.companyId, summary: 'Release dispute logged (no auto-approval)', nowMs });
        return finalize({ ok: true, dispute });
      }

      case 'employment.confirmHire': {
        const emp = await tx.get('employments', payload.employmentId);
        if (!emp) throw new CommandError('not_found', 'Employment record not found.', 404);
        await assertCompanyStaff(tx, emp.companyId, actor, ['owner', 'recruiter']);
        const comp = await tx.get('companies', emp.companyId);
        if (!comp || comp.verificationStatus !== 'verified') {
          throw new CommandError('company_unverified', 'Only verified employers may confirm hiring.', 403);
        }
        if (emp.status !== 'accepted') {
          throw new CommandError('worker_acceptance_required', `Cannot activate from status ${emp.status}. Worker must accept first.`, 409);
        }

        // Enforce single active assignment pointer atomically!
        const existingPtr = await tx.get('active_employment_pointers', emp.workerUid);
        if (existingPtr && existingPtr.employmentId !== emp.id) {
          throw new CommandError('waiting_for_previous_hr_approval', 'Waiting for previous HR approval', 409);
        }

        // Check ALL prior employments for unresolved/active/disputed states (including rehire, temp, imports)
        const priors = await tx.query('employments', (e) => e.workerUid === emp.workerUid && e.id !== emp.id);
        const unresolved = priors
          .filter((e) => ['active', 'exit_requested', 'left_release_pending', 'disputed'].includes(e.status))
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

        let releaseToConsume = null;
        if (unresolved.length > 0) {
          const latest = unresolved[0];
          if (latest.status !== 'left_release_pending') {
            throw new CommandError('waiting_for_previous_hr_approval', 'Waiting for previous HR approval', 409);
          }
          const relId = payload.releaseId || latest.releaseId;
          if (!relId) {
            throw new CommandError('waiting_for_previous_hr_approval', 'Waiting for previous HR approval', 409);
          }
          const rel = await tx.get('releases', relId);
          if (!rel || rel.status !== 'issued' || rel.consumedByEmploymentId != null || rel.employmentId !== latest.id || rel.workerUid !== emp.workerUid) {
            throw new CommandError('waiting_for_previous_hr_approval', 'Waiting for previous HR approval', 409);
          }
          releaseToConsume = { rel, prevEmp: latest };
        }

        // Atomically consume old release & close previous employment
        if (releaseToConsume) {
          tx.merge('releases', releaseToConsume.rel.id, {
            status: 'consumed',
            consumedByEmploymentId: emp.id,
            consumedAtMs: nowMs,
          });
          tx.merge('employments', releaseToConsume.prevEmp.id, {
            status: 'released',
            version: releaseToConsume.prevEmp.version + 1,
            updatedAtMs: nowMs,
          });
        }

        // Reserve brand-new globally unique badge ID (never reuses retired badge!)
        const badgeId = await reserveUniqueBadgeId(tx, emp.id, emp.companyId, emp.workerUid, nowMs);
        const activated = {
          ...emp,
          badgeId,
          status: 'active',
          version: emp.version + 1,
          activatedAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        tx.set('employments', emp.id, activated);
        tx.set('active_employment_pointers', emp.workerUid, {
          workerUid: emp.workerUid,
          employmentId: emp.id,
          companyId: emp.companyId,
          badgeId,
          updatedAtMs: nowMs,
        });
        tx.merge('companies', emp.companyId, { memberCount: (comp.memberCount || 0) + 1 });

        // Invalidate competing invitations for this worker
        const otherInvites = priors.filter((e) => e.status === 'invited' || e.status === 'accepted');
        for (const inv of otherInvites) {
          tx.merge('employments', inv.id, { status: 'withdrawn', invalidatedByEmploymentId: emp.id, updatedAtMs: nowMs });
        }

        appendAuditAndOutbox(tx, {
          actorUid: actor.uid, action, entityType: 'employment', entityId: emp.id, companyId: emp.companyId,
          summary: `Activated employment with badge ${badgeId}`, nowMs,
          notifications: [{ userId: emp.workerUid, type: 'join_accepted', title: 'Joining confirmed', body: `Welcome to ${comp.name}! Your Worker ID is ${badgeId}.` }],
        });
        return finalize({ ok: true, employment: activated, badgeId, invalidatedInvites: otherInvites.length });
      }

      case 'badge.issuePass': {
        const ptr = await tx.get('active_employment_pointers', actor.uid);
        if (!ptr) throw new CommandError('no_active_employment', 'No active employment found.', 403);
        const emp = await tx.get('employments', ptr.employmentId);
        if (!emp || (emp.status !== 'active' && emp.status !== 'exit_requested')) {
          throw new CommandError('badge_revoked', 'Badge is inactive or revoked.', 403);
        }
        const purpose = ['gate_checkin', 'shuttle_boarding', 'canteen'].includes(payload.purpose)
          ? payload.purpose
          : 'gate_checkin';
        const token = makeOpaqueToken();
        const pass = {
          token,
          employmentId: emp.id,
          workerUid: actor.uid,
          companyId: emp.companyId,
          badgeId: emp.badgeId,
          purpose,
          issuedAtMs: nowMs,
          expiresAtMs: nowMs + 120_000,
          revokedAtMs: null,
          usedAtMs: null,
        };
        tx.set('pass_tokens', token, pass);
        return finalize({ ok: true, pass });
      }

      case 'badge.verifyScan': {
        const { token, expectedPurpose = 'gate_checkin', companyId, shiftId } = payload;
        await assertCompanyStaff(tx, companyId, actor, ['owner', 'shift_manager', 'recruiter']);
        const pass = await tx.get('pass_tokens', token);
        if (!pass) throw new CommandError('invalid_pass', 'Pass token not found.', 404);
        if (pass.companyId !== companyId) throw new CommandError('wrong_company', 'Pass belongs to a different company.', 403);
        if (pass.revokedAtMs != null) throw new CommandError('revoked_pass', 'Pass has been revoked.', 403);
        if (pass.purpose !== expectedPurpose) throw new CommandError('purpose_mismatch', 'Pass is not valid for this scan point.', 400);
        if (pass.usedAtMs != null) throw new CommandError('replayed_pass', 'Pass was already scanned.', 409);
        if (nowMs > pass.expiresAtMs) throw new CommandError('expired_pass', 'Pass screenshot expired. Refresh the QR.', 400);
        const emp = await tx.get('employments', pass.employmentId);
        if (!emp || (emp.status !== 'active' && emp.status !== 'exit_requested') || emp.badgeId !== pass.badgeId) {
          throw new CommandError('employment_inactive', 'Badge is retired or employment is closed.', 403);
        }
        tx.merge('pass_tokens', token, { usedAtMs: nowMs, scannedByUid: actor.uid });
        const eventId = makeId('att');
        tx.set('attendance_events', eventId, {
          id: eventId,
          workerUid: pass.workerUid,
          companyId,
          employmentId: emp.id,
          badgeId: pass.badgeId,
          shiftId: shiftId || null,
          eventType: expectedPurpose,
          source: 'qr_pass',
          createdAtMs: nowMs,
        });
        if (shiftId && expectedPurpose === 'gate_checkin') {
          const shift = await tx.get('shifts', shiftId);
          if (shift && shift.companyId === companyId) {
            const checkedIn = Array.from(new Set([...(shift.checkedInUids || []), pass.workerUid]));
            tx.merge('shifts', shiftId, { checkedInUids: checkedIn });
          }
        }
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'attendance', entityId: eventId, companyId, summary: `Gate scan accepted for ${pass.badgeId}`, nowMs });
        return finalize({ ok: true, valid: true, eventId, badgeId: pass.badgeId, workerUid: pass.workerUid });
      }

      case 'recruitment.apply': {
        const { jobId, withoutResume = false, practicalAssessmentOptIn = false, note = '' } = payload;
        const job = await tx.get('jobs', jobId);
        if (!job || (job.status !== 'published' && job.active !== true)) {
          throw new CommandError('job_unavailable', 'Job listing is not accepting applications.', 404);
        }
        const existing = await tx.query(
          'applications',
          (a) => a.jobId === jobId && a.applicantUid === actor.uid && a.stage !== 'withdrawn',
        );
        if (existing.length > 0) {
          return finalize({ ok: true, application: existing[0], duplicatePrevented: true });
        }
        const appId = makeId('app');
        const application = {
          id: appId,
          jobId,
          jobTitle: job.title,
          targetCompanyId: job.companyId, // Private! Never exposed to current employer.
          companyName: job.companyName,
          applicantUid: actor.uid,
          withoutResume: Boolean(withoutResume),
          practicalAssessmentOptIn: Boolean(practicalAssessmentOptIn),
          note: String(note).slice(0, 600),
          stage: 'applied',
          history: [{ stage: 'applied', atMs: nowMs, actorUid: actor.uid }],
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        tx.set('applications', appId, application);
        appendAuditAndOutbox(tx, {
          actorUid: actor.uid, action, entityType: 'application', entityId: appId, companyId: job.companyId,
          summary: `Application submitted for ${job.title} (private from current employer)`, nowMs,
        });
        return finalize({ ok: true, application });
      }

      case 'transport.quote': {
        const { vehicleClass, distanceKm, durationMinutes, routeSource = 'estimate', employerSubsidyPaise = 0 } = payload;
        const spec = VEHICLE_PRICING[vehicleClass];
        if (!spec) throw new CommandError('unknown_vehicle', 'Unsupported vehicle class.');
        if (spec.auth && env.ALLOW_MOTO !== 'true') {
          throw new CommandError('moto_disabled', 'Moto service is not authorized in this operating area.');
        }
        const dKm = Math.max(0.1, Number(distanceKm));
        const dMin = Math.max(1, Number(durationMinutes));
        const totalFarePaise = vehicleClass === 'company_bus'
          ? 0
          : Math.max(spec.min, spec.base + Math.round(dKm * spec.perKm) + Math.round(dMin * spec.perMin));
        const subsidy = Math.min(totalFarePaise, Math.max(0, Math.round(employerSubsidyPaise)));
        const fee = Math.round(totalFarePaise * 0.05);
        const quoteId = makeId('qt');
        const quote = {
          quoteId,
          riderUid: actor.uid,
          vehicleClass,
          routeSource: routeSource === 'provider' ? 'provider' : 'estimate',
          distanceKm: Math.round(dKm * 100) / 100,
          durationMinutes: Math.round(dMin),
          totalFarePaise,
          employerSubsidyPaise: subsidy,
          passengerPayablePaise: totalFarePaise - subsidy,
          platformFeePaise: fee,
          estimatedDriverNetPaise: Math.max(0, totalFarePaise - fee),
          expiresAtMs: nowMs + 5 * 60_000,
          createdAtMs: nowMs,
        };
        tx.set('quotes', quoteId, quote);
        return finalize({ ok: true, quote });
      }

      case 'transport.createBooking': {
        const quote = await tx.get('quotes', payload.quoteId);
        if (!quote || quote.riderUid !== actor.uid) throw new CommandError('invalid_quote', 'Quote not found.', 404);
        if (nowMs > quote.expiresAtMs) throw new CommandError('quote_expired', 'Quote expired. Request a fresh fare.', 409);
        const rideId = makeId('ride');
        const boardingCode = makeBoardingCode();
        const ride = {
          id: rideId,
          riderUid: actor.uid,
          quoteId: quote.quoteId,
          vehicleClass: quote.vehicleClass,
          pickupLabel: String(payload.pickupLabel || '').trim(),
          pickupPos: payload.pickupPos || null,
          dropoffLabel: String(payload.dropoffLabel || '').trim(),
          dropoffPos: payload.dropoffPos || null,
          scheduledAtMs: payload.scheduledAtMs || null,
          farePaise: quote.totalFarePaise,
          employerSubsidyPaise: quote.employerSubsidyPaise,
          passengerPayablePaise: quote.passengerPayablePaise,
          driverNetPaise: quote.estimatedDriverNetPaise,
          platformFeePaise: quote.platformFeePaise,
          routeSource: quote.routeSource,
          status: 'searching',
          driverId: null,
          boardingCodeHash: hashSecret(boardingCode),
          boardingCodeExpiresAtMs: nowMs + 6 * 3_600_000,
          boardingAttempts: 0,
          paymentStatus: 'unpaid',
          paymentMethod: payload.paymentMethod || 'cash',
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        tx.set('rides', rideId, ride);
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'ride', entityId: rideId, summary: `Booking created (${quote.vehicleClass})`, nowMs });
        // Return boardingCode ONCE to the rider only!
        return finalize({ ok: true, ride: { ...ride, boardingCodeHash: undefined }, boardingCode });
      }

      case 'transport.acceptDispatch': {
        const ride = await tx.get('rides', payload.rideId);
        if (!ride) throw new CommandError('not_found', 'Ride not found.', 404);
        if (ride.status !== 'searching' || ride.driverId != null) {
          throw new CommandError('already_assigned', 'Another driver already accepted this booking.', 409);
        }
        const vehicle = await tx.get('vehicles', payload.vehicleId);
        if (!vehicle || vehicle.driverUid !== actor.uid || vehicle.reviewStatus !== 'approved') {
          throw new CommandError('vehicle_ineligible', 'Active approved vehicle required to accept rides.', 403);
        }
        // Prevent overlapping active trip for driver
        const driverActive = await tx.query(
          'rides',
          (r) => r.driverId === actor.uid && ['assigned', 'approaching', 'arrived', 'pickup_verified', 'in_trip'].includes(r.status),
        );
        if (driverActive.length > 0) {
          throw new CommandError('driver_busy', 'Complete or release your active trip first.', 409);
        }
        const updated = {
          ...ride,
          status: 'assigned',
          driverId: actor.uid,
          vehicleId: vehicle.id,
          vehicleNumber: vehicle.registration,
          assignedAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        tx.set('rides', ride.id, updated);
        appendAuditAndOutbox(tx, {
          actorUid: actor.uid, action, entityType: 'ride', entityId: ride.id, summary: 'Driver assigned atomically', nowMs,
          notifications: [{ userId: ride.riderUid, type: 'ride', title: 'Driver assigned', body: `Vehicle ${vehicle.registration} is assigned to your pickup.` }],
        });
        return finalize({ ok: true, ride: { ...updated, boardingCodeHash: undefined } });
      }

      case 'transport.verifyBoardingCode': {
        const ride = await tx.get('rides', payload.rideId);
        if (!ride) throw new CommandError('not_found', 'Ride not found.', 404);
        if (ride.driverId !== actor.uid) throw new CommandError('forbidden', 'Only the assigned driver may verify boarding.', 403);
        if (ride.boardingAttempts >= 5) throw new CommandError('otp_locked', 'Too many failed boarding code attempts.', 429);
        if (nowMs > ride.boardingCodeExpiresAtMs) throw new CommandError('otp_expired', 'Boarding code expired.', 409);
        if (hashSecret(String(payload.code || '').trim()) !== ride.boardingCodeHash) {
          tx.merge('rides', ride.id, { boardingAttempts: ride.boardingAttempts + 1, updatedAtMs: nowMs });
          throw new CommandError('otp_mismatch', 'Incorrect boarding code.', 400, { attemptsRemaining: 4 - ride.boardingAttempts });
        }
        const updated = { ...ride, status: 'pickup_verified', boardingAttempts: ride.boardingAttempts + 1, pickupVerifiedAtMs: nowMs, updatedAtMs: nowMs };
        tx.set('rides', ride.id, updated);
        return finalize({ ok: true, ride: { ...updated, boardingCodeHash: undefined } });
      }

      case 'transport.transitionTrip': {
        const ride = await tx.get('rides', payload.rideId);
        if (!ride) throw new CommandError('not_found', 'Ride not found.', 404);
        const nextStatus = payload.nextStatus;
        if (!VALID_TRIP_TRANSITIONS[ride.status]?.includes(nextStatus)) {
          throw new CommandError('invalid_transition', `Cannot move trip from ${ride.status} to ${nextStatus}.`, 409);
        }
        const isDriver = ride.driverId === actor.uid;
        const isRider = ride.riderUid === actor.uid;
        if (!isDriver && !isRider) throw new CommandError('forbidden', 'Not a participant on this trip.', 403);
        if (['approaching', 'arrived', 'in_trip', 'completed'].includes(nextStatus) && !isDriver) {
          throw new CommandError('forbidden', 'Driver permission required for trip progression.', 403);
        }
        const updated = { ...ride, status: nextStatus, updatedAtMs: nowMs };
        tx.set('rides', ride.id, updated);
        // Keep completed history separately (NEVER delete active trip by age!)
        if (nextStatus === 'completed') {
          tx.set('trips', ride.id, { ...updated, boardingCodeHash: undefined, completedAtMs: nowMs });
        }
        return finalize({ ok: true, ride: { ...updated, boardingCodeHash: undefined } });
      }

      case 'transport.reserveShuttleSeat': {
        const dep = await tx.get('shuttle_departures', payload.departureId);
        if (!dep) throw new CommandError('not_found', 'Shuttle departure not found.', 404);
        // Check company eligibility or guest pass
        const ptr = await tx.get('active_employment_pointers', actor.uid);
        const isEligibleEmployee = ptr && Array.isArray(dep.companyIds) && dep.companyIds.includes(ptr.companyId);
        const hasGuestPass = Boolean(payload.guestPassId && dep.guestPassAllowed);
        if (!isEligibleEmployee && !hasGuestPass) {
          throw new CommandError('route_restricted', 'Active company assignment or valid guest pass required.', 403);
        }
        const resId = `${dep.id}_${actor.uid}`;
        const existing = await tx.get('seat_reservations', resId);
        if (existing && (existing.status === 'confirmed' || existing.status === 'waitlisted')) {
          return finalize({ ok: true, reservation: existing, duplicatePrevented: true });
        }
        const confirmed = dep.reservedSeats < dep.capacity;
        const reservation = {
          id: resId,
          departureId: dep.id,
          passengerUid: actor.uid,
          companyId: ptr?.companyId || null,
          isGuest: !isEligibleEmployee,
          status: confirmed ? 'confirmed' : 'waitlisted',
          departureMs: dep.departureMs || nowMs + 3_600_000,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        tx.set('seat_reservations', resId, reservation);
        if (confirmed) {
          tx.merge('shuttle_departures', dep.id, { reservedSeats: dep.reservedSeats + 1 });
        } else {
          tx.merge('shuttle_departures', dep.id, { waitlistCount: (dep.waitlistCount || 0) + 1 });
        }
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'seat_reservation', entityId: resId, summary: `Seat ${reservation.status}`, nowMs });
        return finalize({ ok: true, reservation });
      }

      case 'ledger.recordPaymentEvent': {
        const { eventId, accountId, category, direction, amountPaise, method = 'upi', status = 'confirmed', note = '' } = payload;
        if (!eventId || !accountId || !Number.isInteger(amountPaise) || amountPaise <= 0) {
          throw new CommandError('invalid_ledger_entry', 'eventId, accountId, and positive integer amountPaise required.');
        }
        const entryId = `ldg_${hashSecret(`${eventId}:${accountId}:${category}:${direction}`).slice(0, 20)}`;
        const existing = await tx.get('ledger_entries', entryId);
        if (existing) {
          return finalize({ ok: true, entry: existing, duplicatePrevented: true });
        }
        const entry = {
          id: entryId,
          eventId,
          accountId,
          category,
          direction,
          amountPaise,
          method,
          status,
          note: String(note).slice(0, 200),
          createdAtMs: nowMs,
        };
        tx.set('ledger_entries', entryId, entry);
        return finalize({ ok: true, entry });
      }

      case 'sos.createAlert': {
        const testMode = env.SOS_TEST_MODE !== 'false' || Boolean(payload.testMode);
        const location = payload.location && payload.location.isRealFix === true ? payload.location : null;
        const alertId = makeId('sos');
        const configuredProvider = env.SOS_PROVIDER && env.SOS_PROVIDER !== 'disabled';
        const status = testMode
          ? 'test_mode_recorded'
          : configuredProvider
            ? 'pending'
            : 'failed';
        const alert = {
          id: alertId,
          userUid: actor.uid,
          status,
          testMode,
          location, // null if GPS denied/unavailable — NEVER Tumakuru center fallback!
          locationNote: location ? 'Verified GPS fix' : 'Location unavailable',
          rideId: payload.rideId || null,
          createdAtMs: nowMs,
        };
        tx.set('safety_alerts', alertId, alert);
        appendAuditAndOutbox(tx, { actorUid: actor.uid, action, entityType: 'safety_alert', entityId: alertId, summary: `SOS status=${status} testMode=${testMode}`, nowMs });
        return finalize({ ok: true, alert });
      }

      default:
        throw new CommandError('unknown_action', `Unknown command: ${action}`, 404);
    }
  });
}
