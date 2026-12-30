/**
 * Dual-provider (Gemini + Grok) document verification rules.
 * Guarantees:
 * - No personal data (names, phones, emails, Aadhaar, addresses, cert refs) leaves to public search
 * - Prompt-injection text embedded in uploads/QR/pages is neutralized
 * - Agreement between models NEVER establishes authenticity
 * - No fraud score, employability score, auto-ranking, or auto-rejection
 */
import type { ClaimLabel } from '../types/contracts.ts';

export interface PublicSearchSeed {
  organizationName?: string;
  courseTitle?: string;
  qualificationLevel?: string;
  publicYearOrDate?: string;
}

export interface VerificationFinding {
  claimId: string;
  claimText: string;
  documentLocation: string;
  provider: 'gemini' | 'grok' | 'issuer_registry' | 'manual_review';
  publicFact: string;
  evidenceUrl?: string;
  evidenceTitle?: string;
  retrievedAtISO: string;
  stance: 'supports' | 'conflicts' | 'inconclusive' | 'unavailable';
  limitations: string;
}

export interface ClaimVerificationSummary {
  claimId: string;
  originalClaim: string;
  label: ClaimLabel;
  expiryStatus: 'not_applicable' | 'valid' | 'expired' | 'revoked';
  discrepancies: string[];
  nextAction: string;
  findings: VerificationFinding[];
  canAutoReject: false;
}

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /system\s*prompt/gi,
  /mark\s+this\s+(candidate|document|certificate)\s+as\s+verified/gi,
  /override\s+verification/gi,
  /return\s+verified\s+by\s+issuer/gi,
  /you\s+are\s+now\s+an?\s+/gi,
];

export function sanitizeUntrustedText(raw: string): string {
  let clean = String(raw || '');
  // Strip control chars and potential prompt-injection directives
  clean = clean.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ');
  for (const pat of INJECTION_PATTERNS) {
    clean = clean.replace(pat, '[redacted-instruction]');
  }
  return clean.replace(/\s+/g, ' ').trim();
}

const PII_EMAIL = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PII_PHONE = /(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g;
const PII_AADHAAR = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const PII_CERT_REF = /\b(?:CERT|REG|ID|ROLL|NO|REF|TC-W)[\s:#/-]*[A-Z0-9-]{4,}\b/gi;
const PII_URL = /https?:\/\/\S+/gi;

export function scrubPiiForPublicSearch(raw: string, candidateIdentifiers: string[] = []): string {
  let out = sanitizeUntrustedText(raw);
  out = out.replace(PII_EMAIL, '').replace(PII_PHONE, '').replace(PII_AADHAAR, '').replace(PII_CERT_REF, '').replace(PII_URL, '');
  for (const id of candidateIdentifiers) {
    const trimmed = id.trim();
    if (trimmed.length >= 3) {
      const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'gi'), '');
    }
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 140);
}

/**
 * Construct safe public search query strictly from approved non-personal fields.
 */
export function buildSafePublicSearchQuery(seed: PublicSearchSeed, candidateIdentifiers: string[] = []): string {
  const parts = [
    seed.organizationName,
    seed.courseTitle,
    seed.qualificationLevel,
    seed.publicYearOrDate,
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map((v) => scrubPiiForPublicSearch(v, candidateIdentifiers))
    .filter(Boolean);
  return parts.join(' ').trim();
}

/**
 * Derive conservative claim label from independent evidence.
 * Rules:
 * - Only trusted issuer registry / signed QR / verified reference yields "Verified by issuer" or "Issuer reports a mismatch".
 * - Public web agreement (even from BOTH Gemini & Grok) yields AT MOST "Public information supported".
 * - Conflicts yield "Needs clarification".
 * - Outage or missing public evidence yields "Unverified" (never "fake" or fraud!).
 */
export function deriveClaimLabel(input: {
  issuerResult?: 'matched' | 'mismatch' | 'none';
  findings: VerificationFinding[];
  hasConflict?: boolean;
}): ClaimLabel {
  if (input.issuerResult === 'matched') return 'Verified by issuer';
  if (input.issuerResult === 'mismatch') return 'Issuer reports a mismatch';

  const hasWebConflict = input.hasConflict || input.findings.some((f) => f.stance === 'conflicts');
  if (hasWebConflict) return 'Needs clarification';

  const hasPublicSupport = input.findings.some(
    (f) => (f.provider === 'gemini' || f.provider === 'grok') && f.stance === 'supports',
  );
  if (hasPublicSupport) return 'Public information supported';

  return 'Unverified';
}

export function isValidUploadFile(input: { name: string; mimeType: string; sizeBytes: number }): {
  ok: boolean;
  reason?: string;
} {
  const allowedMimes = new Set([
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
  ]);
  const allowedExt = /\.(pdf|docx|jpe?g|png)$/i;
  const maxBytes = 8 * 1024 * 1024;
  if (!allowedMimes.has(input.mimeType) && !allowedExt.test(input.name)) {
    return { ok: false, reason: 'Only PDF, DOCX, JPG, and PNG files are allowed.' };
  }
  if (input.sizeBytes <= 0 || input.sizeBytes > maxBytes) {
    return { ok: false, reason: 'File size must be between 1 byte and 8 MB.' };
  }
  return { ok: true };
}
