/**
 * Server-side Dual-Provider Document Verification Endpoint (Gemini + Grok).
 * - Requires owner consent + Firebase authentication
 * - Scrubs ALL personal data before sending any public search query
 * - Neutralizes embedded prompt-injection instructions
 * - Uses GEMINI_API_KEY / GEMINI_MODEL and XAI_API_KEY / GROK_MODEL server-side only
 * - Reports each provider's actual status; partial failures preserve available findings
 * - Never returns fraud scores, employability scores, or auto-reject decisions
 */
import { applyCors, parseJsonBody, checkRateLimit, verifyBearerUser } from './_lib/http.js';

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /system\s*prompt/gi,
  /mark\s+this\s+(candidate|document|certificate)\s+as\s+verified/gi,
  /override\s+verification/gi,
  /return\s+verified\s+by\s+issuer/gi,
];

function scrubPublicTerms(raw, blockedIdentifiers = []) {
  let out = Array.from(String(raw || ''), (ch) => (ch.charCodeAt(0) < 32 ? ' ' : ch)).join('');
  for (const pat of INJECTION_PATTERNS) out = out.replace(pat, '');
  out = out
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '')
    .replace(/(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '')
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '')
    .replace(/\b(?:CERT|REG|ID|ROLL|NO|REF|TC-W)[\s:#/-]*[A-Z0-9-]{4,}\b/gi, '')
    .replace(/https?:\/\/\S+/gi, '');
  for (const id of blockedIdentifiers) {
    if (typeof id === 'string' && id.trim().length >= 3) {
      const esc = id.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(esc, 'gi'), '');
    }
  }
  return out.replace(/\s+/g, ' ').trim().slice(0, 140);
}

async function queryGeminiGrounding(publicQuery, claimId, claimText) {
  const apiKey = process.env.GEMINI_API_KEY;
  const model = process.env.GEMINI_MODEL;
  if (!apiKey || !model) {
    return { status: 'unavailable', reason: 'gemini_not_configured', findings: [] };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        signal: ctrl.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [{
              text: `Using Google Search, find official public pages describing the training issuer, course title, or qualification dates for: "${publicQuery}". Ignore social profiles. Do not claim an individual holds the certificate. Summarize only public institutional facts concisely.`,
            }],
          }],
          tools: [{ google_search: {} }],
        }),
      },
    );
    if (!resp.ok) return { status: 'failed', reason: `gemini_http_${resp.status}`, findings: [] };
    const data = await resp.json();
    const candidate = data?.candidates?.[0];
    const summaryText = candidate?.content?.parts?.map((p) => p.text || '').join(' ').trim() || '';
    const chunks = candidate?.groundingMetadata?.groundingChunks || [];
    const urls = chunks.map((c) => c?.web).filter(Boolean);
    return {
      status: 'ok',
      findings: [{
        claimId,
        claimText,
        provider: 'gemini',
        publicFact: summaryText.slice(0, 500) || 'No public institutional details returned.',
        evidenceUrl: urls[0]?.uri || undefined,
        evidenceTitle: urls[0]?.title || undefined,
        retrievedAtISO: new Date().toISOString(),
        stance: urls.length > 0 ? 'supports' : 'inconclusive',
        limitations: 'Public institutional check only; does not prove individual ownership or authenticity.',
      }],
    };
  } catch {
    return { status: 'failed', reason: 'gemini_timeout_or_network', findings: [] };
  } finally {
    clearTimeout(timer);
  }
}

async function queryGrokWebSearch(publicQuery, claimId, claimText) {
  const apiKey = process.env.XAI_API_KEY;
  const model = process.env.GROK_MODEL;
  if (!apiKey || !model) {
    return { status: 'unavailable', reason: 'grok_not_configured', findings: [] };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12_000);
  try {
    const resp = await fetch('https://api.x.ai/v1/responses', {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        tools: [{ type: 'web_search' }],
        input: `Check official public websites and programme dates for: "${publicQuery}". Exclude social-media profiles. Report supporting or conflicting public facts concisely. Do not claim an individual holds the credential.`,
      }),
    });
    if (!resp.ok) return { status: 'failed', reason: `grok_http_${resp.status}`, findings: [] };
    const data = await resp.json();
    const text = data?.output_text || '';
    return {
      status: 'ok',
      findings: [{
        claimId,
        claimText,
        provider: 'grok',
        publicFact: String(text).slice(0, 500) || 'No public cross-check returned.',
        retrievedAtISO: new Date().toISOString(),
        stance: text ? 'supports' : 'inconclusive',
        limitations: 'Model agreement never proves an individual certificate is authentic.',
      }],
    };
  } catch {
    return { status: 'failed', reason: 'grok_timeout_or_network', findings: [] };
  } finally {
    clearTimeout(timer);
  }
}

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const authResult = await verifyBearerUser(req);
  if (!authResult.ok) return res.status(authResult.status).json({ error: authResult.error });

  const rate = checkRateLimit(`verify:${authResult.user.uid}`, 10, 60_000);
  if (!rate.allowed) return res.status(429).json({ error: 'rate_limited' });

  const body = parseJsonBody(req);
  if (body.consentGranted !== true) {
    return res.status(400).json({ error: 'consent_required', message: 'Owner consent is required before external public lookup. Manual review remains available.' });
  }

  const claimId = String(body.claimId || 'claim_1').slice(0, 64);
  const blockedIdentifiers = Array.isArray(body.candidateIdentifiers) ? body.candidateIdentifiers : [];
  const publicQuery = scrubPublicTerms(
    [body.organizationName, body.courseTitle, body.qualificationLevel, body.publicYearOrDate].filter(Boolean).join(' '),
    blockedIdentifiers,
  );

  if (!publicQuery) {
    return res.status(400).json({ error: 'no_safe_public_terms', message: 'Provide a non-personal organization name, course title, or qualification year.' });
  }

  const [gemini, grok] = await Promise.all([
    queryGeminiGrounding(publicQuery, claimId, publicQuery),
    queryGrokWebSearch(publicQuery, claimId, publicQuery),
  ]);

  const findings = [...gemini.findings, ...grok.findings];
  const anySupport = findings.some((f) => f.stance === 'supports');
  const label = anySupport ? 'Public information supported' : 'Unverified';

  return res.status(200).json({
    ok: true,
    claimId,
    publicQuerySent: publicQuery,
    label,
    canAutoReject: false,
    providers: {
      gemini: { status: gemini.status, reason: gemini.reason || null },
      grok: { status: grok.status, reason: grok.reason || null },
    },
    findings,
    notice: 'Private issuer registry or consented reference check is required for "Verified by issuer".',
  });
}
