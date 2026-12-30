/**
 * Employment lifecycle, resignation, badge revocation & release-before-rehire rules.
 * Mirrors the server command engine invariants so UI and backend share one contract.
 */
import type { EmploymentStatus } from '../types/contracts.ts';

export interface EmploymentRecord {
  id: string;
  workerUid: string;
  companyId: string;
  companyName: string;
  siteId: string;
  trade: string;
  badgeId: string | null;
  status: EmploymentStatus;
  version: number;
  startDate: string;
  exitRequestedDate: string | null;
  exitEffectiveDate: string | null;
  releaseId: string | null;
  badgeRevokedAtMs: number | null;
  updatedAtMs: number;
}

export interface ReleaseRecord {
  id: string;
  employmentId: string;
  workerUid: string;
  fromCompanyId: string;
  approvedByUid: string;
  approvedAtMs: number;
  consumedByEmploymentId: string | null;
  consumedAtMs: number | null;
  status: 'issued' | 'consumed' | 'revoked';
}

export interface HiringGateCheck {
  allowed: boolean;
  blocker:
    | null
    | 'active_employment_exists'
    | 'waiting_for_previous_hr_approval'
    | 'release_already_consumed'
    | 'release_wrong_employment'
    | 'release_wrong_worker'
    | 'release_not_issued'
    | 'release_disputed';
  /** Safe message visible to NEW HR — never exposes private dispute reasons */
  newHrMessage: string;
}

/**
 * Evaluate whether a worker may be activated at a new company (or rehired).
 * Enforced on EVERY hire path: first hire, transfer, rehire, temporary staff,
 * imports, role switching, and retries.
 * Never auto-approves on timeout!
 */
export function evaluateHiringReleaseGate(input: {
  workerUid: string;
  priorEmployments: EmploymentRecord[];
  releasesById: ReadonlyMap<string, ReleaseRecord>;
  providedReleaseId?: string | null;
}): HiringGateCheck {
  const unresolved = input.priorEmployments.filter(
    (e) =>
      e.workerUid === input.workerUid &&
      (e.status === 'active' ||
        e.status === 'exit_requested' ||
        e.status === 'left_release_pending' ||
        e.status === 'disputed'),
  );

  if (unresolved.length === 0) {
    return { allowed: true, blocker: null, newHrMessage: 'Eligible for activation.' };
  }

  // Sort newest first
  const latest = [...unresolved].sort((a, b) => b.updatedAtMs - a.updatedAtMs)[0];

  if (latest.status === 'active' || latest.status === 'exit_requested') {
    return {
      allowed: false,
      blocker: 'active_employment_exists',
      newHrMessage: 'Waiting for previous HR approval',
    };
  }

  if (latest.status === 'disputed') {
    return {
      allowed: false,
      blocker: 'release_disputed',
      newHrMessage: 'Waiting for previous HR approval',
    };
  }

  // Status is left_release_pending: requires exact dated, one-use release tied to this employment
  const releaseId = input.providedReleaseId ?? latest.releaseId;
  if (!releaseId) {
    return {
      allowed: false,
      blocker: 'waiting_for_previous_hr_approval',
      newHrMessage: 'Waiting for previous HR approval',
    };
  }

  const release = input.releasesById.get(releaseId);
  if (!release || release.status !== 'issued') {
    return {
      allowed: false,
      blocker: release?.status === 'consumed' ? 'release_already_consumed' : 'release_not_issued',
      newHrMessage: 'Waiting for previous HR approval',
    };
  }

  if (release.workerUid !== input.workerUid) {
    return {
      allowed: false,
      blocker: 'release_wrong_worker',
      newHrMessage: 'Waiting for previous HR approval',
    };
  }

  if (release.employmentId !== latest.id) {
    return {
      allowed: false,
      blocker: 'release_wrong_employment',
      newHrMessage: 'Waiting for previous HR approval',
    };
  }

  if (release.consumedByEmploymentId != null) {
    return {
      allowed: false,
      blocker: 'release_already_consumed',
      newHrMessage: 'Waiting for previous HR approval',
    };
  }

  return { allowed: true, blocker: null, newHrMessage: 'Release verified — ready to activate.' };
}

/**
 * Determine which badge/pass privileges are active for a given employment status.
 * Note: Personal documents, payslips, skill records, independent travel, and job
 * applications remain accessible regardless of employment status.
 */
export function getBadgePrivileges(status: EmploymentStatus) {
  const isEmployed = status === 'active' || status === 'exit_requested';
  return {
    gateEntry: isEmployed,
    attendance: isEmployed,
    canteenCompanySubsidy: isEmployed,
    companyShuttle: isEmployed,
    personalDocsAndPayslips: true,
    skillPassport: true,
    independentTravel: true,
    privateJobApplications: true,
  };
}
