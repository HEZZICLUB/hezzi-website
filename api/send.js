/**
 * HEZZI CLUB — Vercel Serverless Endpoint (/api/send)
 * --------------------------------------------------------------------------
 * Forwards Contact messages, $13 Basketball Drop-In requests, and Member Story
 * submissions (with optional photo attachment) to a Google Apps Script Web App
 * owned by info@hezziclub.com, which logs every submission into Google Sheets
 * and sends a direct notification email with Reply-To set to the member.
 *
 * Required Vercel Environment Variable:
 *   GOOGLE_SCRIPT_URL  (Web App /exec URL from script.google.com)
 *
 * Optional Vercel Environment Variable:
 *   GOOGLE_SCRIPT_SECRET (Shared token checked by doPost if you set one)
 */

const ALLOWED_TYPES = new Set(['contact', 'dropin', 'story']);
const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024; // 3 MB raw (~4 MB base64, safely under Vercel 4.5 MB limit)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isAllowedOrigin(origin) {
  if (!origin) return true;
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

  const scriptUrl = process.env.GOOGLE_SCRIPT_URL;
  if (!scriptUrl) {
    return res.status(503).json({
      code: 'MISSING_SCRIPT_URL',
      error: 'Google Sheet email relay is not configured yet. Add GOOGLE_SCRIPT_URL in Vercel Environment Variables.',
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

  const fields = {};
  Object.entries(rawFields)
    .filter(([k, v]) => k && v !== undefined && v !== null && String(v).trim() !== '')
    .slice(0, 20)
    .forEach(([k, v]) => {
      fields[String(k).slice(0, 60)] = String(v).trim().slice(0, 8000);
    });

  if (!Object.keys(fields).length) {
    return res.status(400).json({ error: 'Submission fields cannot be empty.' });
  }

  const payload = {
    type,
    subject,
    replyTo,
    fields,
  };

  if (process.env.GOOGLE_SCRIPT_SECRET) {
    payload.secret = process.env.GOOGLE_SCRIPT_SECRET;
  }

  if (body.attachment && typeof body.attachment === 'object') {
    const filename = String(body.attachment.filename || '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120);
    const contentBase64 = String(body.attachment.contentBase64 || '').replace(/^data:[^;]+;base64,/, '');
    const contentType = String(body.attachment.contentType || 'application/octet-stream').slice(0, 80);
    if (filename && contentBase64) {
      const approxBytes = Math.floor((contentBase64.length * 3) / 4);
      if (approxBytes > MAX_ATTACHMENT_BYTES) {
        return res.status(413).json({ error: 'Attachment must be smaller than 3 MB.' });
      }
      payload.attachment = {
        filename,
        contentType,
        contentBase64,
      };
    }
  }

  try {
    const scriptRes = await fetch(scriptUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      redirect: 'follow',
      body: JSON.stringify(payload),
    });

    const text = await scriptRes.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }

    if (!scriptRes.ok || (data && data.ok === false)) {
      console.error('Apps Script error:', scriptRes.status, text.slice(0, 300));
      return res.status(502).json({
        error: data?.error || 'Could not deliver submission via Google Sheets.',
      });
    }

    // Apps Script sometimes returns HTML on misconfigured permissions ("Who has access: Anyone")
    if (!data || data.ok !== true) {
      console.error('Unexpected Apps Script response:', scriptRes.status, text.slice(0, 300));
      return res.status(502).json({
        error: 'Google Apps Script did not confirm delivery. Make sure Web App access is set to "Anyone".',
      });
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Failed to call Google Apps Script:', err);
    return res.status(502).json({ error: 'Could not reach Google Sheets email service.' });
  }
};
