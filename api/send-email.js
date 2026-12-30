/**
 * Hardened server-side email handler (Vercel Serverless Function).
 * - Strict CORS allowlist
 * - Requires authenticated Firebase Bearer token OR INTERNAL_API_TOKEN
 * - Server-side templates only (rejects raw arbitrary HTML from clients!)
 * - Escapes all interpolated fields
 * - Reports 503 setup_required honestly when SMTP credentials are absent
 */
import nodemailer from 'nodemailer';
import { applyCors, escapeHtml, getCanonicalOrigin, parseJsonBody, checkRateLimit, verifyBearerUser } from './_lib/http.js';

function renderTemplate(templateId, data, canonicalOrigin) {
  const safeName = escapeHtml(data.name || 'User');
  const safeEmail = escapeHtml(data.email || '');
  const safeTime = escapeHtml(new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }));

  const templates = {
    signin: {
      subject: 'Security Notice: New Sign-In to Tumkur Connect',
      heading: 'New sign-in detected',
      body: `We detected a sign-in to your Tumkur Connect account (${safeEmail}) at ${safeTime} IST.`,
    },
    signout: {
      subject: 'Security Notice: Sign-Out from Tumkur Connect',
      heading: 'Signed out',
      body: `Your Tumkur Connect account (${safeEmail}) signed out at ${safeTime} IST.`,
    },
    welcome: {
      subject: 'Welcome to Tumkur Connect',
      heading: `Welcome, ${safeName}`,
      body: `Your Tumkur Connect account is ready. Visit your dashboard to complete setup.`,
    },
    delete: {
      subject: 'Security Notice: Account Deletion Request',
      heading: 'Account deletion recorded',
      body: `A deletion request was recorded for ${safeEmail} at ${safeTime} IST.`,
    },
  };

  const tpl = templates[templateId];
  if (!tpl) return null;

  const html = `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:16px;color:#10243E;">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;">
        <img src="${escapeHtml(canonicalOrigin)}/icon-192.png" alt="Tumkur Connect" width="44" height="44" style="border-radius:10px;" />
        <strong style="font-size:18px;color:#10243E;">Tumkur Connect</strong>
      </div>
      <h2 style="margin:0 0 12px;font-size:20px;color:#10243E;">${tpl.heading}</h2>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#334155;">${tpl.body}</p>
      <a href="${escapeHtml(canonicalOrigin)}" style="display:inline-block;padding:10px 18px;background:#00796B;color:#fff;text-decoration:none;border-radius:10px;font-weight:600;font-size:14px;">Open Tumkur Connect</a>
      <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
      <p style="margin:0;font-size:12px;color:#64748b;">Tumakuru Workforce &amp; Commute Platform · If you did not perform this action, change your password immediately.</p>
    </div>
  `.trim();

  return { subject: tpl.subject, text: tpl.body, html };
}

export default async function handler(req, res) {
  applyCors(req, res);
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });

  const internalHeader = req.headers?.['x-internal-token'];
  const isInternal = Boolean(process.env.INTERNAL_API_TOKEN && internalHeader === process.env.INTERNAL_API_TOKEN);

  let callerEmail = '';
  let callerKey = req.headers?.['x-forwarded-for'] || 'anon';
  if (!isInternal) {
    const authResult = await verifyBearerUser(req);
    if (!authResult.ok) {
      return res.status(authResult.status).json({ error: authResult.error });
    }
    callerEmail = authResult.user.email;
    callerKey = authResult.user.uid;
  }

  const rate = checkRateLimit(`email:${callerKey}`, 8, 60_000);
  if (!rate.allowed) return res.status(429).json({ error: 'rate_limited' });

  const body = parseJsonBody(req);
  const templateId = String(body.templateId || '').trim();
  const recipient = isInternal ? String(body.to || '').trim() : callerEmail;
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    return res.status(400).json({ error: 'valid_recipient_required' });
  }

  const rendered = renderTemplate(templateId, { name: body.name, email: recipient }, getCanonicalOrigin());
  if (!rendered) {
    return res.status(400).json({ error: 'invalid_template_id', allowed: ['signin', 'signout', 'welcome', 'delete'] });
  }

  if (!process.env.SMTP_USER || !process.env.EMAIL_PASSWORD) {
    return res.status(503).json({ error: 'email_service_not_configured', configured: false });
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.EMAIL_PASSWORD,
    },
  });

  try {
    const fromName = (process.env.SMTP_FROM_NAME || 'Tumkur Connect').replace(/["<>]/g, '');
    const info = await transporter.sendMail({
      from: `"${fromName}" <${process.env.SMTP_USER}>`,
      to: recipient,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
    });
    return res.status(200).json({ ok: true, messageId: info.messageId });
  } catch {
    return res.status(502).json({ error: 'email_delivery_failed' });
  }
}
