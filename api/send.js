/**
 * HEZZI CLUB — Vercel Serverless Email Endpoint (/api/send)
 * --------------------------------------------------------------------------
 * Sends Contact messages, $13 Basketball Drop-In requests, and Member Story
 * submissions (with optional photo attachment) directly to info@hezziclub.com
 * via the Resend REST API.
 *
 * Required Vercel Environment Variable:
 *   RESEND_API_KEY   (Secret key from resend.com — NEVER put in frontend code)
 *
 * Optional Vercel Environment Variables:
 *   RESEND_FROM      (Default: "HEZZI CLUB <noreply@hezziclub.com>")
 *   RESEND_TO        (Default: "info@hezziclub.com")
 */

const ALLOWED_TYPES = new Set(['contact', 'dropin', 'story']);
const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3 MB raw (~4 MB base64, safely under Vercel 4.5 MB limit)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // Same-origin or curl/server request without Origin header
  try {
    const { hostname } = new URL(origin);
    if (hostname === 'hezziclub.com' || hostname === 'www.hezziclub.com') return true;
    if (hostname.endsWith('.vercel.app')) return true;
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    return false;
  } catch {
    return false;
  }
}

function buildEmailHtml(title, fields) {
  const rows = fields
    .map(
      ([label, val]) => `
        <tr>
          <td style="padding:10px 12px;border-bottom:1px solid #e4e8e5;font-weight:600;color:#1b4332;width:160px;vertical-align:top;font-size:13px;">${escapeHtml(label)}</td>
          <td style="padding:10px 12px;border-bottom:1px solid #e4e8e5;color:#101412;white-space:pre-wrap;font-size:14px;line-height:1.5;">${escapeHtml(val)}</td>
        </tr>`
    )
    .join('');

  return `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:600px;margin:0 auto;border:1px solid #dce1dd;border-radius:10px;overflow:hidden;background:#ffffff;">
      <div style="background:#0b0d0c;border-bottom:3px solid #ffd000;padding:16px 20px;">
        <span style="display:inline-block;background:#ffd000;color:#0b0d0c;font-weight:800;font-size:13px;letter-spacing:0.06em;padding:3px 8px;border-radius:4px;">HEZZI CLUB</span>
        <h2 style="margin:10px 0 0;color:#ffffff;font-size:18px;font-weight:700;">${escapeHtml(title)}</h2>
      </div>
      <table style="width:100%;border-collapse:collapse;">
        ${rows}
      </table>
      <div style="background:#f6f7f5;padding:12px 20px;font-size:12px;color:#68736c;">
        Sent from <strong>hezziclub.com</strong> · Reply directly to respond to the member.
      </div>
    </div>
  `;
}

module.exports = async function handler(req, res) {
  const origin = req.headers?.origin || '';
  if (!isAllowedOrigin(origin)) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      code: 'MISSING_API_KEY',
      error: 'Email service is not configured yet. Add RESEND_API_KEY in Vercel Environment Variables.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ error: 'Missing request payload.' });
  }

  // Honeypot spam trap
  if (body._honey) {
    return res.status(200).json({ ok: true });
  }

  const type = String(body.type || '').toLowerCase();
  if (!ALLOWED_TYPES.has(type)) {
    return res.status(400).json({ error: 'Invalid submission type.' });
  }

  const subject = String(body.subject || '').trim().slice(0, 200);
  const replyTo = String(body.replyTo || '').trim();
  const rawFields = body.fields && typeof body.fields === 'object' ? body.fields : {};

  if (!subject) {
    return res.status(400).json({ error: 'Missing email subject.' });
  }
  if (!EMAIL_RE.test(replyTo)) {
    return res.status(400).json({ error: 'Please provide a valid email address.' });
  }

  const fields = Object.entries(rawFields)
    .filter(([k, v]) => k && v !== undefined && v !== null && String(v).trim() !== '')
    .slice(0, 20)
    .map(([k, v]) => [String(k).slice(0, 60), String(v).trim().slice(0, 8000)]);

  if (!fields.length) {
    return res.status(400).json({ error: 'Submission fields cannot be empty.' });
  }

  const titles = {
    contact: 'New Contact Form Message',
    dropin: 'New $13 Basketball Drop-In Request',
    story: 'New Member Story Submission',
  };

  const emailPayload = {
    from: process.env.RESEND_FROM || 'HEZZI CLUB <noreply@hezziclub.com>',
    to: [process.env.RESEND_TO || 'info@hezziclub.com'],
    reply_to: replyTo,
    subject,
    html: buildEmailHtml(titles[type], fields),
    text: `${titles[type]}\n\n${fields.map(([k, v]) => `${k}: ${v}`).join('\n')}\n`,
  };

  if (body.attachment && typeof body.attachment === 'object') {
    const filename = String(body.attachment.filename || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const contentBase64 = String(body.attachment.contentBase64 || '').replace(/^data:[^;]+;base64,/, '');
    if (filename && contentBase64) {
      const approxBytes = Math.floor((contentBase64.length * 3) / 4);
      if (approxBytes > MAX_ATTACHMENT_BYTES) {
        return res.status(413).json({ error: 'Attachment must be smaller than 3 MB.' });
      }
      emailPayload.attachments = [
        {
          filename,
          content: contentBase64,
        },
      ];
    }
  }

  try {
    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(emailPayload),
    });

    const data = await resendRes.json().catch(() => ({}));
    if (!resendRes.ok) {
      console.error('Resend API error:', resendRes.status, data);
      return res.status(502).json({
        error: data?.message || 'Resend rejected the email request.',
      });
    }

    return res.status(200).json({ ok: true, id: data?.id || null });
  } catch (err) {
    console.error('Failed to call Resend API:', err);
    return res.status(502).json({ error: 'Could not reach email delivery service.' });
  }
};
