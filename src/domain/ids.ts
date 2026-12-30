/**
 * Secure identity helpers for Tumkur Connect.
 * Replaces legacy client-generated 4-digit TMR-XXXX IDs and static QR strings.
 */

const SAFE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // excludes 0/O/1/I
const WORKER_ID_PATTERN = /^TC-W-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{4}$/;

function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(out);
    return out;
  }
  throw new Error('Cryptographically secure random generator is unavailable');
}

function encodeSafe(bytes: Uint8Array): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 1) {
    result += SAFE_ALPHABET[bytes[i] % SAFE_ALPHABET.length];
  }
  return result;
}

export function generateWorkerBadgeId(): string {
  const bytes = randomBytes(8);
  const part1 = encodeSafe(bytes.subarray(0, 4));
  const part2 = encodeSafe(bytes.subarray(4, 8));
  return `TC-W-${part1}-${part2}`;
}

export function isValidWorkerBadgeId(id: unknown): id is string {
  return typeof id === 'string' && WORKER_ID_PATTERN.test(id);
}

/**
 * Strip duplicate legacy prefixes like "TMR-TMR-1234" when rendering historical aliases.
 */
export function formatLegacyAlias(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let cleaned = raw.trim().toUpperCase();
  if (!cleaned) return null;
  while (cleaned.startsWith('TMR-TMR-')) {
    cleaned = cleaned.slice(4);
  }
  return cleaned;
}

export function generateOpaqueToken(byteLength = 24): string {
  const bytes = randomBytes(byteLength);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function generateIdempotencyKey(prefix = 'cmd'): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'cmd';
  return `${cleanPrefix}_${Date.now().toString(36)}_${generateOpaqueToken(8)}`;
}

export interface PassTokenRecord {
  token: string;
  employmentId: string;
  workerUid: string;
  companyId: string;
  badgeId: string;
  purpose: 'gate_checkin' | 'shuttle_boarding' | 'canteen';
  issuedAtMs: number;
  expiresAtMs: number;
  revokedAtMs: number | null;
  usedAtMs: number | null;
}

export interface PassValidationResult {
  valid: boolean;
  reason:
    | 'ok'
    | 'missing_token'
    | 'revoked'
    | 'expired'
    | 'already_used'
    | 'purpose_mismatch'
    | 'employment_inactive'
    | 'badge_retired';
}

export function createPassTokenRecord(input: {
  employmentId: string;
  workerUid: string;
  companyId: string;
  badgeId: string;
  purpose: 'gate_checkin' | 'shuttle_boarding' | 'canteen';
  nowMs?: number;
  ttlMs?: number;
}): PassTokenRecord {
  const nowMs = input.nowMs ?? Date.now();
  const ttlMs = input.ttlMs ?? 120_000; // 2-minute short-lived QR pass
  return {
    token: `TCP_${generateOpaqueToken(20)}`,
    employmentId: input.employmentId,
    workerUid: input.workerUid,
    companyId: input.companyId,
    badgeId: input.badgeId,
    purpose: input.purpose,
    issuedAtMs: nowMs,
    expiresAtMs: nowMs + ttlMs,
    revokedAtMs: null,
    usedAtMs: null,
  };
}

export function validatePassToken(
  record: PassTokenRecord | null | undefined,
  opts: {
    expectedPurpose: 'gate_checkin' | 'shuttle_boarding' | 'canteen';
    employmentStatus: string;
    activeBadgeId: string | null;
    nowMs?: number;
  },
): PassValidationResult {
  if (!record || !record.token) return { valid: false, reason: 'missing_token' };
  const nowMs = opts.nowMs ?? Date.now();
  if (record.revokedAtMs != null) return { valid: false, reason: 'revoked' };
  if (opts.employmentStatus !== 'active' && opts.employmentStatus !== 'exit_requested') {
    return { valid: false, reason: 'employment_inactive' };
  }
  if (!opts.activeBadgeId || opts.activeBadgeId !== record.badgeId) {
    return { valid: false, reason: 'badge_retired' };
  }
  if (record.purpose !== opts.expectedPurpose) return { valid: false, reason: 'purpose_mismatch' };
  if (record.usedAtMs != null) return { valid: false, reason: 'already_used' };
  if (nowMs > record.expiresAtMs) return { valid: false, reason: 'expired' };
  return { valid: true, reason: 'ok' };
}

/**
 * Generate a 6-digit boarding code (client must never verify directly; server stores hash).
 */
export function generateBoardingCode(): string {
  const bytes = randomBytes(4);
  const num = ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0;
  return String(100000 + (num % 900000));
}

export function maskAadhaarForLegacyDisplay(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 4) return null;
  return `XXXX-XXXX-${digits.slice(-4)}`;
}
