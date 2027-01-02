/**
 * HEZZI CLUB — Profile Photo Moderation Endpoint (/api/avatar-moderation)
 * --------------------------------------------------------------------------
 * Screens cropped profile photos for explicit / unsafe content BEFORE they
 * are uploaded to Clerk. If explicit content is detected:
 *   1. Blocks the upload (HTTP 422, { ok: false, blocked: true, flagged: true })
 *   2. Privately flags info@hezziclub.com via GOOGLE_SCRIPT_URL (type: 'flag')
 *      WITHOUT attaching or storing the explicit image itself.
 *
 * Supported Moderation Providers (first configured key is used):
 *   1. OPENAI_API_KEY
 *      Uses OpenAI `omni-moderation-latest` (supports image URLs / data URLs)
 *   2. GOOGLE_VISION_API_KEY
 *      Uses Google Cloud Vision SafeSearch Detection
 *   3. SIGHTENGINE_API_USER + SIGHTENGINE_API_SECRET
 *      Uses Sightengine nudity-2.1 + gore models
 *
 * Fails CLOSED (HTTP 503) if no moderation key is configured so explicit
 * images are never allowed through unscreened.
 */

const MAX_IMAGE_BYTES = 750 * 1024; // 750 KB raw (256x256 cropped avatar is typically 15-60 KB)
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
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

function parseImageDataUrl(raw) {
  const str = String(raw || '').trim();
  const match = str.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!match) return { error: 'Invalid image format. Please upload a JPG, PNG, or WebP photo.' };

  const mimeType = match[1];
  const base64 = match[2];
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return { error: 'Only JPG, PNG, and WebP profile photos are allowed.' };
  }

  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length || buffer.length > MAX_IMAGE_BYTES) {
    return { error: 'Cropped profile photo must be smaller than 750 KB.' };
  }

  // Verify magic bytes match claimed MIME type
  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 &&
    buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
    buffer.slice(8, 12).toString('ascii') === 'WEBP';

  if (
    (mimeType === 'image/jpeg' && !isJpeg) ||
    (mimeType === 'image/png' && !isPng) ||
    (mimeType === 'image/webp' && !isWebp)
  ) {
    return { error: 'Image file contents do not match its file type.' };
  }

  return { mimeType, base64, dataUrl: `data:${mimeType};base64,${base64}`, buffer };
}

async function screenWithOpenAI(dataUrl, apiKey) {
  const res = await fetch('https://api.openai.com/v1/moderations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'omni-moderation-latest',
      input: [{ type: 'image_url', image_url: { url: dataUrl } }],
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.results) || !data.results[0]) {
    throw new Error(`OpenAI moderation HTTP ${res.status}`);
  }
  const result = data.results[0];
  const categories = Object.entries(result.categories || {})
    .filter(([, flagged]) => Boolean(flagged))
    .map(([key]) => key);

  return {
    provider: 'openai',
    flagged: Boolean(result.flagged) || categories.length > 0,
    categories,
  };
}

async function screenWithGoogleVision(base64, apiKey) {
  const res = await fetch(
    `https://vision.googleapis.com/v1/images:annotate?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        requests: [
          {
            image: { content: base64 },
            features: [{ type: 'SAFE_SEARCH_DETECTION' }],
          },
        ],
      }),
    }
  );
  const data = await res.json().catch(() => null);
  const safe = data?.responses?.[0]?.safeSearchAnnotation;
  if (!res.ok || !safe) {
    throw new Error(`Google Vision SafeSearch HTTP ${res.status}`);
  }
  const categories = [];
  if (safe.adult === 'LIKELY' || safe.adult === 'VERY_LIKELY') categories.push(`adult:${safe.adult}`);
  if (safe.violence === 'LIKELY' || safe.violence === 'VERY_LIKELY') categories.push(`violence:${safe.violence}`);
  if (safe.racy === 'VERY_LIKELY') categories.push(`racy:${safe.racy}`);

  return {
    provider: 'google-vision',
    flagged: categories.length > 0,
    categories,
  };
}

async function screenWithSightengine(buffer, mimeType, apiUser, apiSecret) {
  const form = new FormData();
  const ext = mimeType === 'image/png' ? 'png' : mimeType === 'image/webp' ? 'webp' : 'jpg';
  form.append('media', new Blob([buffer], { type: mimeType }), `avatar.${ext}`);
  form.append('models', 'nudity-2.1,gore');
  form.append('api_user', apiUser);
  form.append('api_secret', apiSecret);

  const res = await fetch('https://api.sightengine.com/1.0/check.json', {
    method: 'POST',
    body: form,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.status !== 'success') {
    throw new Error(`Sightengine HTTP ${res.status}`);
  }
  const nudity = data.nudity || {};
  const goreProb = Number(data.gore?.prob || 0);
  const categories = [];
  if (Number(nudity.sexual_activity || 0) >= 0.45) categories.push('sexual_activity');
  if (Number(nudity.sexual_display || 0) >= 0.45) categories.push('sexual_display');
  if (Number(nudity.erotica || 0) >= 0.5) categories.push('erotica');
  if (goreProb >= 0.6) categories.push('gore');

  return {
    provider: 'sightengine',
    flagged: categories.length > 0,
    categories,
  };
}

async function sendFlagToClubInbox({ memberName, memberEmail, memberId, provider, categories }) {
  const scriptUrl = String(process.env.GOOGLE_SCRIPT_URL || '').trim();
  if (!scriptUrl) return false;
  try {
    const parsed = new URL(scriptUrl);
    if (
      parsed.protocol !== 'https:' ||
      parsed.hostname !== 'script.google.com' ||
      !parsed.pathname.endsWith('/exec')
    ) {
      return false;
    }
  } catch {
    return false;
  }

  const replyTo = EMAIL_RE.test(memberEmail) ? memberEmail : 'info@hezziclub.com';
  const payload = {
    type: 'flag',
    subject: `[HEZZI Flag] Blocked explicit profile photo — ${memberName}`,
    replyTo,
    fields: {
      TargetType: 'Profile Photo Upload (Blocked)',
      MemberName: memberName,
      MemberEmail: memberEmail || 'unknown',
      MemberId: memberId || 'n/a',
      ModerationProvider: provider,
      FlaggedCategories: categories.join(', ') || 'explicit_content',
      ImageStored: 'No (blocked before upload)',
      CreatedAt: new Date().toISOString(),
    },
  };
  if (process.env.GOOGLE_SCRIPT_SECRET) {
    payload.secret = process.env.GOOGLE_SCRIPT_SECRET;
  }

  try {
    let res = await fetch(scriptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      redirect: 'manual',
      body: JSON.stringify(payload),
    });
    let hops = 0;
    while ([301, 302, 303, 307, 308].includes(res.status) && hops < 4) {
      const loc = res.headers?.get?.('location');
      if (!loc) break;
      res = await fetch(new URL(loc, scriptUrl).toString(), { method: 'GET', redirect: 'manual' });
      hops += 1;
    }
    return res.ok;
  } catch {
    return false;
  }
}

async function handler(req, res) {
  const origin = req.headers?.origin || '';
  if (!isAllowedOrigin(origin)) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const openAiKey = String(process.env.OPENAI_API_KEY || '').trim();
  const visionKey = String(process.env.GOOGLE_VISION_API_KEY || '').trim();
  const seUser = String(process.env.SIGHTENGINE_API_USER || '').trim();
  const seSecret = String(process.env.SIGHTENGINE_API_SECRET || '').trim();
  const activeProvider = openAiKey
    ? 'openai'
    : visionKey
      ? 'google-vision'
      : seUser && seSecret
        ? 'sightengine'
        : '';

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      configured: Boolean(activeProvider),
      provider: activeProvider || null,
    });
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  if (!activeProvider) {
    return res.status(503).json({
      ok: false,
      code: 'MODERATION_NOT_CONFIGURED',
      error:
        'Automated explicit-image screening is not configured yet. Add OPENAI_API_KEY or GOOGLE_VISION_API_KEY in Vercel Environment Variables to enable profile photo uploads.',
    });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ ok: false, error: 'Invalid JSON request body.' });
    }
  }
  if (!body || typeof body !== 'object') {
    return res.status(400).json({ ok: false, error: 'Missing image payload.' });
  }

  const parsed = parseImageDataUrl(body.imageDataUrl);
  if (parsed.error) {
    return res.status(400).json({ ok: false, error: parsed.error });
  }

  const memberName = String(body.memberName || 'HEZZI Member').trim().slice(0, 80);
  const memberEmail = String(body.memberEmail || '').trim().slice(0, 120);
  const memberId = String(body.memberId || '').trim().slice(0, 120);

  try {
    let verdict;
    if (activeProvider === 'openai') {
      verdict = await screenWithOpenAI(parsed.dataUrl, openAiKey);
    } else if (activeProvider === 'google-vision') {
      verdict = await screenWithGoogleVision(parsed.base64, visionKey);
    } else {
      verdict = await screenWithSightengine(parsed.buffer, parsed.mimeType, seUser, seSecret);
    }

    if (verdict.flagged) {
      await sendFlagToClubInbox({
        memberName,
        memberEmail,
        memberId,
        provider: verdict.provider,
        categories: verdict.categories,
      });
      return res.status(422).json({
        ok: false,
        blocked: true,
        flagged: true,
        categories: verdict.categories,
        error:
          'This photo was flagged as potentially explicit or inappropriate and cannot be uploaded. A private review flag has been logged to HEZZI CLUB.',
      });
    }

    return res.status(200).json({
      ok: true,
      allowed: true,
      provider: verdict.provider,
    });
  } catch (err) {
    console.error('Avatar moderation error:', err?.message);
    return res.status(502).json({
      ok: false,
      error: 'Could not verify photo safety right now. Upload blocked — please try again shortly.',
    });
  }
}

module.exports = handler;
module.exports.parseImageDataUrl = parseImageDataUrl;
