import { useState } from 'react';
import { ShieldCheck, Upload, X, AlertCircle, CheckCircle2, HelpCircle, ExternalLink } from 'lucide-react';
import { auth } from '../../firebase';
import { getCanonicalOrigin } from '../../domain/runtimeConfig.ts';
import {
  buildSafePublicSearchQuery,
  isValidUploadFile,
  sanitizeUntrustedText,
  type ClaimVerificationSummary,
} from '../../domain/verification.ts';

interface Props {
  open: boolean;
  onClose: () => void;
  demoClaims?: ClaimVerificationSummary[];
  candidateName?: string;
}

const VERIFICATION_SCALE = [
  { code: 'GREEN', label: 'Verified by issuer', cls: 'badge-green', desc: 'Confirmed via authorized issuer registry or signed record' },
  { code: 'BLUE', label: 'Public information supported', cls: 'badge-blue', desc: 'Supported by Gemini/Grok public web sources (not issuer confirmation)' },
  { code: 'YELLOW', label: 'Needs clarification', cls: 'badge-warning', desc: 'Conflicting dates, naming, or partial public evidence' },
  { code: 'GREY', label: 'Unverified', cls: 'badge-gray', desc: 'No public match or provider unavailable' },
  { code: 'RED', label: 'Issuer-confirmed mismatch', cls: 'badge-red', desc: 'Confirmed mismatch directly reported by the issuer' },
] as const;

export default function VerifyDocumentsModal({ open, onClose, demoClaims = [], candidateName = '' }: Props) {
  const [consent, setConsent] = useState(false);
  const [employerContactConsent, setEmployerContactConsent] = useState(false);
  const [organizationName, setOrganizationName] = useState('GTTC Tumakuru');
  const [courseTitle, setCourseTitle] = useState('CNC Turning Level 2');
  const [publicYearOrDate, setPublicYearOrDate] = useState('2025');
  const [ocrDraft, setOcrDraft] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [manualReviewRequested, setManualReviewRequested] = useState(false);
  const [fileError, setFileError] = useState('');
  const [selectedFile, setSelectedFile] = useState<string>('');
  const [checking, setChecking] = useState(false);
  const [resultError, setResultError] = useState('');
  const [apiResponse, setApiResponse] = useState<{
    publicQuerySent: string;
    label: string;
    checkedAtISO?: string;
    providers: Record<string, { status: string; reason: string | null }>;
    findings: Array<{ provider: string; publicFact: string; evidenceUrl?: string; evidenceTitle?: string; limitations: string }>;
  } | null>(null);

  if (!open) return null;

  const previewQuery = buildSafePublicSearchQuery(
    { organizationName, courseTitle, publicYearOrDate },
    candidateName ? [candidateName] : [],
  );

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const check = isValidUploadFile({ name: file.name, mimeType: file.type, sizeBytes: file.size });
    if (!check.ok) {
      setFileError(check.reason || 'Unsupported file.');
      return;
    }
    setFileError('');
    setSelectedFile(`${file.name} (${Math.round(file.size / 1024)} KB)`);
    if (!ocrDraft) {
      setOcrDraft(`Issuer: ${organizationName} | Qualification: ${courseTitle} | Year: ${publicYearOrDate}`);
    }
  };

  const runServerCheck = async () => {
    if (!consent) {
      setResultError('Please confirm consent first, or request human review.');
      return;
    }
    setChecking(true);
    setResultError('');
    setApiResponse(null);
    try {
      const user = auth.currentUser;
      if (!user) {
        setResultError('Sign in required to invoke the live Gemini + Grok verification endpoint. Showing manual review & demo guidance below.');
        return;
      }
      const idToken = await user.getIdToken();
      const resp = await fetch(`${getCanonicalOrigin()}/api/verify-documents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
        body: JSON.stringify({
          consentGranted: true,
          organizationName: sanitizeUntrustedText(organizationName),
          courseTitle: sanitizeUntrustedText(courseTitle),
          publicYearOrDate: sanitizeUntrustedText(publicYearOrDate),
          candidateIdentifiers: candidateName ? [candidateName] : [],
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setResultError(data.message || data.error || 'Verification service unavailable. Manual review remains available.');
        return;
      }
      setApiResponse({ ...data, checkedAtISO: new Date().toISOString() });
    } catch {
      setResultError('Verification service unreachable right now. No candidate was rejected — manual review remains available.');
    } finally {
      setChecking(false);
    }
  };

  const badgeClass = (label: string) => {
    if (label === 'Verified by issuer') return 'badge-green';
    if (label === 'Public information supported') return 'badge-blue';
    if (label === 'Needs clarification') return 'badge-warning';
    if (label.includes('mismatch')) return 'badge-red';
    return 'badge-gray';
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="verify-docs-title">
      <div className="modal-sheet flex-col gap-3">
        <div className="flex justify-between items-center">
          <div className="flex items-center gap-2">
            <ShieldCheck size={22} color="var(--tc-teal-bright)" />
            <h2 id="verify-docs-title" style={{ margin: 0 }}>Verify documents</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="btn-ghost" style={{ minWidth: 44, minHeight: 44, padding: 6, borderRadius: 12 }}>
            <X size={20} />
          </button>
        </div>

        <div className="info-box">
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Privacy first:</strong> No résumé, name, phone, email, Aadhaar, address, or certificate number is sent to Gemini or Grok. Only public institutional terms shown below are searched. AI never auto-rejects candidates or classifies a person as fake.
          </div>
        </div>

        {/* Exact 5-color Verification Scale */}
        <div style={{ background: 'var(--bg-dark)', border: '1px solid var(--border)', borderRadius: 14, padding: 12 }}>
          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-dim)', letterSpacing: '0.05em', marginBottom: 8 }}>
            VERIFICATION STATUS SCALE
          </div>
          <div className="flex-col gap-1">
            {VERIFICATION_SCALE.map((s) => (
              <div key={s.code} className="flex items-center gap-2 flex-wrap" style={{ fontSize: '0.78rem' }}>
                <span className={s.cls}>{s.code}</span>
                <strong style={{ color: 'var(--text-main)' }}>{s.label}</strong>
                <span style={{ color: 'var(--text-dim)' }}>— {s.desc}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Upload */}
        <div className="input-group mb-0">
          <label className="input-label">Upload PDF, DOCX, JPG, or PNG (max 8 MB)</label>
          <label className="btn btn-outline" style={{ width: '100%', justifyContent: 'center' }}>
            <Upload size={16} />
            {selectedFile || 'Select document'}
            <input type="file" accept=".pdf,.docx,.jpg,.jpeg,.png" hidden onChange={handleFileChange} />
          </label>
          {fileError && <span style={{ color: '#f87171', fontSize: '0.82rem' }}>{fileError}</span>}
        </div>

        {/* Editable OCR preview (never mutates original!) */}
        {selectedFile && (
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="verify-ocr-draft">Extracted text preview (correct OCR mistakes without altering the original file)</label>
            <textarea id="verify-ocr-draft" className="input-field" rows={2} value={ocrDraft} onChange={(e) => setOcrDraft(e.target.value)} />
          </div>
        )}

        {/* Public terms preview */}
        <div className="grid-2">
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="verify-org">Issuer / Organization</label>
            <input id="verify-org" className="input-field" value={organizationName} onChange={(e) => setOrganizationName(e.target.value)} />
          </div>
          <div className="input-group mb-0">
            <label className="input-label" htmlFor="verify-year">Public year / date</label>
            <input id="verify-year" className="input-field" value={publicYearOrDate} onChange={(e) => setPublicYearOrDate(e.target.value)} />
          </div>
        </div>
        <div className="input-group mb-0">
          <label className="input-label" htmlFor="verify-course">Course / Qualification title</label>
          <input id="verify-course" className="input-field" value={courseTitle} onChange={(e) => setCourseTitle(e.target.value)} />
        </div>

        <div style={{ background: 'var(--bg-dark)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, fontSize: '0.82rem' }}>
          <div style={{ color: 'var(--text-dim)', fontWeight: 700, marginBottom: 4 }}>EXACT PUBLIC QUERY SENT TO GEMINI &amp; GROK</div>
          <code style={{ color: 'var(--tc-teal-bright)', wordBreak: 'break-word' }}>{previewQuery || '—'}</code>
        </div>

        {/* Consents */}
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: '0.85rem', cursor: 'pointer' }}>
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18 }} />
          <span>I consent to checking only the public institutional terms above via Gemini (Google Search) and Grok (web search).</span>
        </label>
        <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: '0.82rem', color: 'var(--text-muted)', cursor: 'pointer' }}>
          <input type="checkbox" checked={employerContactConsent} onChange={(e) => setEmployerContactConsent(e.target.checked)} style={{ marginTop: 3, width: 18, height: 18 }} />
          <span>Separate permission: contact a verified past employer for reference (never alerts current employer about a private job search).</span>
        </label>

        {/* Correction note */}
        <div className="input-group mb-0">
          <label className="input-label" htmlFor="verify-correction">Correction or clarification note (optional)</label>
          <input id="verify-correction" className="input-field" placeholder="e.g. Course renamed after 2024 revision" value={correctionNote} onChange={(e) => setCorrectionNote(e.target.value)} />
        </div>

        {resultError && <div className="error-box" role="alert">{resultError}</div>}
        {manualReviewRequested && (
          <div className="info-box" role="status">
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>Human review request queued locally{correctionNote ? ` with note: "${correctionNote}"` : ''}. No automated rejection applied.</span>
          </div>
        )}

        <div className="flex gap-2 flex-wrap">
          <button type="button" className="btn btn-primary flex-1" onClick={runServerCheck} disabled={checking}>
            {checking ? 'Checking providers…' : 'Check with Gemini & Grok'}
          </button>
          <button type="button" className="btn btn-outline" onClick={() => setManualReviewRequested(true)}>
            Request human review
          </button>
        </div>

        {/* Live provider result */}
        {apiResponse && (
          <div className="surface-card flex-col gap-2" style={{ background: 'var(--bg-dark)' }}>
            <div className="flex justify-between items-center flex-wrap gap-2">
              <strong>Provider check result</strong>
              <span className={badgeClass(apiResponse.label)}>{apiResponse.label}</span>
            </div>
            <div className="flex gap-2 flex-wrap" style={{ fontSize: '0.78rem' }}>
              <span className="badge-gray">Gemini: {apiResponse.providers.gemini?.status}</span>
              <span className="badge-gray">Grok: {apiResponse.providers.grok?.status}</span>
              {apiResponse.checkedAtISO && (
                <span className="badge-gray">Checked: {new Date(apiResponse.checkedAtISO).toLocaleDateString('en-IN')}</span>
              )}
            </div>
            {apiResponse.findings.map((f, idx) => (
              <div key={idx} style={{ borderTop: '1px solid var(--border)', paddingTop: 8, fontSize: '0.82rem' }}>
                <strong style={{ textTransform: 'uppercase', fontSize: '0.72rem' }}>{f.provider}</strong>
                <p style={{ margin: '4px 0', color: 'var(--text-main)' }}>{f.publicFact}</p>
                {f.evidenceUrl && (
                  <a href={f.evidenceUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--tc-teal-bright)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    {f.evidenceTitle || 'Source'} <ExternalLink size={12} />
                  </a>
                )}
                <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: 4 }}>{f.limitations}</div>
              </div>
            ))}
          </div>
        )}

        {/* Demo / Example Verification Report */}
        {demoClaims.length > 0 && (
          <div className="flex-col gap-2" style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
            <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-dim)', letterSpacing: '0.05em' }}>
              EXAMPLE VERIFICATION REPORT (DEMO FIXTURE)
            </div>
            {demoClaims.map((claim) => (
              <div key={claim.claimId} style={{ background: 'var(--bg-dark)', border: '1px solid var(--border)', borderRadius: 12, padding: 12 }}>
                <div className="flex justify-between items-start gap-2 flex-wrap">
                  <strong style={{ fontSize: '0.9rem' }}>{claim.originalClaim}</strong>
                  <span className={badgeClass(claim.label)}>
                    {claim.label === 'Verified by issuer' ? <CheckCircle2 size={12} /> : <HelpCircle size={12} />}
                    {claim.label}
                  </span>
                </div>
                {claim.discrepancies.map((d, i) => (
                  <div key={i} style={{ fontSize: '0.8rem', color: '#fbbf24', marginTop: 4 }}>{d}</div>
                ))}
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 6 }}>
                  <strong>Next action:</strong> {claim.nextAction}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
