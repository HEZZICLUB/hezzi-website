/**
 * HEZZI CLUB — Clerk Signup Webhook (/api/clerk-webhook)
 * --------------------------------------------------------------------------
 * Receives Svix-signed `user.created` webhooks from Clerk Production and
 * forwards each new member to the existing Google Apps Script Web App
 * (`GOOGLE_SCRIPT_URL`) so every sign-up is logged in Google Sheets with a
 * clean copy-pasteable list of personal `@gmail.com` addresses for the
 * `hezzi-club-health` OAuth Test Users list.
 *
 * Required Vercel Environment Variables:
 *   CLERK_WEBHOOK_SIGNING_SECRET  (whsec_... from Clerk Dashboard → Webhooks)
 *   GOOGLE_SCRIPT_URL             (existing /exec Web App URL)
 *
 * Optional Vercel Environment Variable:
 *   GOOGLE_SCRIPT_SECRET          (shared token checked by doPost if set)
 *
 * Zero external dependencies — verifies Svix HMAC-SHA256 signatures using
 * Node's built-in `crypto` module.
 */

const crypto = require('crypto');

const MAX_TOLERANCE_SECONDS = 300; // 5-minute replay protection window
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readRawBody(req) {
  if (typeof req.rawBody === 'string') return Promise.resolve(req.rawBody);
  if (Buffer.isBuffer(req.rawBody)) return Promise.resolve(req.rawBody.toString('utf8'));
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function verifySvixSignature(rawBody, headers, signingSecret) {
  const svixId = String(headers['svix-id'] || '').trim();
  const svixTimestamp = String(headers['svix-timestamp'] || '').trim();
  const svixSignature = String(headers['svix-signature'] || '').trim();

  if (!svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: 'Missing Svix signature headers.' };
  }

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum)) {
    return { ok: false, reason: 'Invalid Svix timestamp.' };
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > MAX_TOLERANCE_SECONDS) {
    return { ok: false, reason: 'Svix timestamp outside tolerance window.' };
  }

  const cleanSecret = String(signingSecret || '').trim();
  const secretPart = cleanSecret.startsWith('whsec_') ? cleanSecret.slice(6) : cleanSecret;
  if (!secretPart) {
    return { ok: false, reason: 'Empty signing secret.' };
  }

  const key = Buffer.from(secretPart, 'base64');
  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedSig = crypto.createHmac('sha256', key).update(signedPayload, 'utf8').digest('base64');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  const candidates = svixSignature.split(/\s+/).filter(Boolean);
  for (const candidate of candidates) {
    const commaIdx = candidate.indexOf(',');
    if (commaIdx === -1) continue;
    const version = candidate.slice(0, commaIdx);
    const sig = candidate.slice(commaIdx + 1);
    if (version !== 'v1' || !sig) continue;
    const sigBuf = Buffer.from(sig, 'utf8');
    if (sigBuf.length === expectedBuf.length && crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: 'Invalid Svix signature.' };
}

function validateScriptUrl(raw) {
  const scriptUrl = String(raw || '').trim();
  if (!scriptUrl) return { error: 'GOOGLE_SCRIPT_URL is not configured.' };
  let parsed;
  try {
    parsed = new URL(scriptUrl);
  } catch {
    return { error: 'GOOGLE_SCRIPT_URL is not a valid URL.' };
  }
  if (
    parsed.protocol !== 'https:' ||
    parsed.hostname !== 'script.google.com' ||
    !parsed.pathname.endsWith('/exec')
  ) {
    return { error: 'GOOGLE_SCRIPT_URL must end with /exec on script.google.com.' };
  }
  return { scriptUrl };
}

async function fetchAppsScript(url, options) {
  let res = await fetch(url, { ...options, redirect: 'manual' });
  let hops = 0;
  while ([301, 302, 303, 307, 308].includes(res.status) && hops < 4) {
    const loc = res.headers?.get?.('location');
    if (!loc) break;
    const nextUrl = new URL(loc, url).toString();
    res = await fetch(nextUrl, { method: 'GET', redirect: 'manual' });
    hops += 1;
  }
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { res, text, data };
}

function formatPersonName(raw) {
  return String(raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (word.toUpperCase() === 'HEZZI' || word.toUpperCase() === 'CLUB') return word.toUpperCase();
      const isUniform = word === word.toLowerCase() || word === word.toUpperCase();
      const base = isUniform ? word.toLowerCase() : word;
      return base.replace(/(^|[-'])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase());
    })
    .join(' ');
}

function extractMember(data) {
  const user = data && typeof data === 'object' ? data : {};
  const emails = Array.isArray(user.email_addresses) ? user.email_addresses : [];
  const primaryObj =
    emails.find((e) => e && e.id === user.primary_email_address_id) ||
    emails[0] ||
    null;
  const email = String(primaryObj?.email_address || '').trim().toLowerCase();

  const externals = Array.isArray(user.external_accounts) ? user.external_accounts : [];
  const extFirst = externals.find((acc) => acc && String(acc.first_name || '').trim())?.first_name || '';
  const extLast = externals.find((acc) => acc && String(acc.last_name || '').trim())?.last_name || '';

  const first = formatPersonName(user.first_name || extFirst);
  const last = formatPersonName(user.last_name || extLast);
  const name = [first, last].filter(Boolean).join(' ') || formatPersonName(user.username) || 'HEZZI Member';

  const rawProvider = String(externals[0]?.provider || 'email').trim();
  const provider = rawProvider.replace(/^oauth_/, '') || 'email';

  const createdMs = Number(user.created_at);
  const createdAt = Number.isFinite(createdMs) && createdMs > 0
    ? new Date(createdMs).toISOString()
    : new Date().toISOString();

  const isPersonalGmail = /@(gmail|googlemail)\.com$/i.test(email);
  return {
    userId: String(user.id || '').trim().slice(0, 120),
    name: name.slice(0, 80),
    email: email.slice(0, 160),
    provider: provider.slice(0, 40),
    createdAt,
    isPersonalGmail,
  };
}

async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const signingSecret = String(process.env.CLERK_WEBHOOK_SIGNING_SECRET || '').trim();
  if (!signingSecret) {
    return res.status(503).json({
      ok: false,
      code: 'MISSING_WEBHOOK_SECRET',
      error: 'CLERK_WEBHOOK_SIGNING_SECRET is not configured in Vercel Environment Variables.',
    });
  }

  const scriptCheck = validateScriptUrl(process.env.GOOGLE_SCRIPT_URL);
  if (scriptCheck.error) {
    return res.status(503).json({
      ok: false,
      code: 'MISSING_SCRIPT_URL',
      error: scriptCheck.error,
    });
  }

  let rawBody;
  try {
    rawBody = await readRawBody(req);
  } catch {
    return res.status(400).json({ error: 'Could not read webhook body.' });
  }

  const verification = verifySvixSignature(rawBody, req.headers || {}, signingSecret);
  if (!verification.ok) {
    return res.status(401).json({ ok: false, error: verification.reason });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return res.status(400).json({ error: 'Invalid JSON webhook payload.' });
  }

  if (event?.type !== 'user.created') {
    return res.status(200).json({ ok: true, ignored: true, type: String(event?.type || 'unknown') });
  }

  const member = extractMember(event.data);
  if (!EMAIL_RE.test(member.email)) {
    return res.status(200).json({ ok: true, ignored: true, reason: 'No valid email address on user record.' });
  }

  const payload = {
    type: 'new_member',
    // Email info@hezziclub.com for personal Gmail sign-ups (eligible for Google Health test users);
    // log non-Gmail accounts quietly to Google Sheets without inbox noise.
    skipEmail: !member.isPersonalGmail,
    notifyEmail: member.isPersonalGmail,
    subject: `[HEZZI New Member] ${member.name} (${member.email})${member.isPersonalGmail ? ' — Add to Google Health' : ''}`,
    replyTo: member.email,
    fields: {
      UserId: member.userId,
      Name: member.name,
      Email: member.email,
      AuthProvider: member.provider,
      GoogleHealthEligible: member.isPersonalGmail ? 'Yes (Gmail)' : 'No (needs personal @gmail.com)',
      ActionNeeded: member.isPersonalGmail ? 'Add to hezzi-club-health Test Users' : 'None',
      CreatedAt: member.createdAt,
    },
  };

  if (process.env.GOOGLE_SCRIPT_SECRET) {
    payload.secret = process.env.GOOGLE_SCRIPT_SECRET;
  }

  try {
    const { res: scriptRes, data } = await fetchAppsScript(scriptCheck.scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    });

    if (!scriptRes.ok || !data || data.ok !== true) {
      console.error('Clerk webhook Apps Script error:', scriptRes.status, data?.error);
      return res.status(502).json({
        ok: false,
        error: data?.error || `Google Apps Script returned HTTP ${scriptRes.status}.`,
      });
    }

    return res.status(200).json({
      ok: true,
      logged: true,
      googleHealthEligible: member.isPersonalGmail,
    });
  } catch (err) {
    const detail = err?.cause?.code || err?.code || err?.name || 'NETWORK_ERROR';
    console.error('Clerk webhook delivery error:', detail, err?.message);
    return res.status(502).json({ ok: false, error: `Could not reach Google Sheets relay (${detail}).` });
  }
}

handler.config = {
  api: {
    bodyParser: false,
  },
};

module.exports = handler;
module.exports.verifySvixSignature = verifySvixSignature;
module.exports.extractMember = extractMember;
