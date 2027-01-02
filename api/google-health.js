/**
 * HEZZI CLUB — Google Health API v4 OAuth Endpoint (/api/google-health)
 * --------------------------------------------------------------------------
 * Connects a signed-in HEZZI member's Google Health account using official
 * Google OAuth 2.0 to pull read-only wellness summaries into their private
 * Wellness Dashboard:
 *   - Resting Heart Rate (daily-resting-heart-rate)
 *   - Average Sleep (sleep — recent 7 nights)
 *   - Body Weight (weight — latest reading in kg)
 *   - Latest Workout / Activity (exercise — basketball, runs, hikes, etc.)
 *
 * Required Vercel Environment Variables:
 *   - GOOGLE_HEALTH_CLIENT_ID
 *   - GOOGLE_HEALTH_CLIENT_SECRET
 *
 * Google Cloud Console setup:
 *   - Enable "Google Health API" in your HEZZI CLUB project
 *   - Authorized redirect URI: https://hezziclub.com/api/google-health?action=callback
 *   - Scopes (read-only):
 *       https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly
 *       https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly
 *       https://www.googleapis.com/auth/googlehealth.sleep.readonly
 *
 * Security:
 *   - Never exposes client secrets or OAuth tokens to the browser.
 *   - Uses a short-lived HttpOnly CSRF state cookie.
 *   - Discards access tokens immediately after reading the latest summaries.
 */

const crypto = require('crypto');

const HEALTH_API_BASE = 'https://health.googleapis.com/v4/users/me/dataTypes';
const SCOPES = [
  'https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly',
  'https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly',
  'https://www.googleapis.com/auth/googlehealth.sleep.readonly',
];

function getSafeBaseUrl(req) {
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'hezziclub.com').split(',')[0].trim();
  const hostOnly = host.split(':')[0].toLowerCase();
  const allowed =
    hostOnly === 'hezziclub.com' ||
    hostOnly === 'www.hezziclub.com' ||
    hostOnly.endsWith('.vercel.app') ||
    hostOnly === 'localhost' ||
    hostOnly === '127.0.0.1';
  if (!allowed) return 'https://hezziclub.com';
  return `${proto === 'http' ? 'http' : 'https'}://${host}`;
}

function parseCookies(header) {
  const out = {};
  if (!header) return out;
  for (const part of String(header).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (!total) return '';
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m`;
}

function parseDurationSeconds(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string') {
    const m = val.match(/^([\d.]+)s$/i);
    if (m) return Number(m[1]);
  }
  return 0;
}

function getIntervalSeconds(obj) {
  if (!obj) return 0;
  const dur = parseDurationSeconds(obj.duration);
  if (dur > 0) return dur;
  const s = obj.startTime ? new Date(obj.startTime).getTime() : NaN;
  const e = obj.endTime ? new Date(obj.endTime).getTime() : NaN;
  if (Number.isFinite(s) && Number.isFinite(e) && e > s) {
    return (e - s) / 1000;
  }
  return 0;
}

function prettyExerciseType(raw) {
  const clean = String(raw || '')
    .replace(/^EXERCISE_TYPE_/i, '')
    .replace(/_/g, ' ')
    .trim()
    .toLowerCase();
  if (!clean) return 'Workout';
  return clean.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

async function fetchDataPoints(accessToken, dataType, pageSize = 10) {
  try {
    const url = `${HEALTH_API_BASE}/${encodeURIComponent(dataType)}/dataPoints?pageSize=${pageSize}`;
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    });
    if (!res.ok) return [];
    const data = await res.json().catch(() => null);
    return Array.isArray(data?.dataPoints) ? data.dataPoints : [];
  } catch {
    return [];
  }
}

function extractPointTimestamp(pt) {
  const candidates = [
    pt?.interval?.endTime,
    pt?.interval?.startTime,
    pt?.sampleTime?.physicalTime,
    pt?.dailyRestingHeartRate?.date,
    pt?.sleep?.interval?.endTime,
    pt?.exercise?.interval?.endTime,
    pt?.weight?.sampleTime?.physicalTime,
    pt?.updateTime,
  ];
  for (const c of candidates) {
    if (!c) continue;
    if (typeof c === 'object' && c.year && c.month && c.day) {
      return `${c.year}-${String(c.month).padStart(2, '0')}-${String(c.day).padStart(2, '0')}`;
    }
    const d = new Date(c);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return '';
}

function sortNewestFirst(points) {
  return [...points].sort((a, b) => {
    const ta = new Date(extractPointTimestamp(a) || 0).getTime() || 0;
    const tb = new Date(extractPointTimestamp(b) || 0).getTime() || 0;
    return tb - ta;
  });
}

const RT_COOKIE_NAME = 'hezzi_gh_rt';
const RT_COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // 30 days (Testing-mode Google tokens expire after 7 days)

function getCookieCipherKey(clientSecret) {
  const seed = String(process.env.TOKEN_ENCRYPTION_KEY || `hezzi-gh-cookie-v1:${clientSecret}`);
  return crypto.createHash('sha256').update(seed, 'utf8').digest();
}

function sealSecret(plainText, clientSecret) {
  const key = getCookieCipherKey(clientSecret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

function unsealSecret(sealed, clientSecret) {
  try {
    const parts = String(sealed || '').split('.');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const key = getCookieCipherKey(clientSecret);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function buildCookieHeader(name, value, maxAge, isSecure) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/api/google-health',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ];
  if (isSecure) parts.push('Secure');
  return parts.join('; ');
}

function appendSetCookie(res, cookieStr) {
  const prev = res.getHeader?.('Set-Cookie');
  if (!prev) {
    res.setHeader('Set-Cookie', cookieStr);
  } else if (Array.isArray(prev)) {
    res.setHeader('Set-Cookie', [...prev, cookieStr]);
  } else {
    res.setHeader('Set-Cookie', [prev, cookieStr]);
  }
}

async function fetchGoogleHealthSummary(accessToken) {
  const [rhrPoints, sleepPoints, weightPoints, exercisePoints] = await Promise.all([
    fetchDataPoints(accessToken, 'daily-resting-heart-rate', 7),
    fetchDataPoints(accessToken, 'sleep', 7),
    fetchDataPoints(accessToken, 'weight', 5),
    fetchDataPoints(accessToken, 'exercise', 5),
  ]);

  const summary = {
    connectedAt: new Date().toISOString(),
    source: 'google_health',
  };

  // Resting Heart Rate (latest bpm)
  const latestRhr = sortNewestFirst(rhrPoints)[0];
  const bpm =
    latestRhr?.dailyRestingHeartRate?.beatsPerMinute ??
    latestRhr?.dailyRestingHeartRate?.bpm ??
    latestRhr?.beatsPerMinute;
  if (Number.isFinite(Number(bpm)) && Number(bpm) >= 30 && Number(bpm) <= 140) {
    summary.restingHr = Math.round(Number(bpm));
    summary.vitalsUpdatedAt = summary.connectedAt;
  }

  // Average Sleep (mean hours across recent up to 7 nights)
  const sleepHours = sleepPoints
    .map((pt) => {
      const s = pt?.sleep || pt;
      const minsAsleep = Number(s?.minutesAsleep || s?.totalMinutesAsleep || 0);
      if (minsAsleep > 0) return minsAsleep / 60;
      const secs = getIntervalSeconds(s?.interval || pt?.interval);
      return secs > 0 ? secs / 3600 : 0;
    })
    .filter((h) => h >= 1 && h <= 16);
  if (sleepHours.length) {
    const avg = sleepHours.reduce((a, b) => a + b, 0) / sleepHours.length;
    summary.avgSleepHrs = Number(avg.toFixed(1));
    summary.sleepNights = sleepHours.length;
    summary.vitalsUpdatedAt = summary.connectedAt;
  }

  // Body Weight (latest reading normalized to kg)
  const latestWeight = sortNewestFirst(weightPoints)[0];
  const wObj = latestWeight?.weight || latestWeight;
  const grams = Number(wObj?.weightGrams ?? wObj?.grams ?? 0);
  const directKg = Number(wObj?.weightKg ?? wObj?.kilograms ?? 0);
  const weightKg = grams > 0 ? grams / 1000 : directKg;
  if (Number.isFinite(weightKg) && weightKg >= 20 && weightKg <= 300) {
    summary.weightKg = Number(weightKg.toFixed(2));
    summary.weightUpdatedAt = summary.connectedAt;
  }

  // Latest Workout / Exercise (basketball, run, hike, etc.)
  const latestEx = sortNewestFirst(exercisePoints)[0];
  if (latestEx) {
    const ex = latestEx?.exercise || latestEx;
    const name = String(ex?.displayName || prettyExerciseType(ex?.exerciseType || ex?.type)).slice(0, 100);
    const secs = getIntervalSeconds(ex?.interval || latestEx?.interval);
    const distMeters = Number(ex?.distanceMeters ?? ex?.metrics?.distanceMeters ?? 0);
    const dateStr = extractPointTimestamp(latestEx).slice(0, 10);
    summary.latestActivity = {
      name,
      distanceKm: distMeters > 0 ? Number((distMeters / 1000).toFixed(2)) : 0,
      duration: formatDuration(secs),
      date: dateStr,
      url: '',
      source: 'Google Health',
    };
  }

  return summary;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const action = String(req.query?.action || 'status').trim();
  const clientId = String(process.env.GOOGLE_HEALTH_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.GOOGLE_HEALTH_CLIENT_SECRET || '').trim();
  const configured = Boolean(clientId && clientSecret);

  if (action === 'status') {
    return res.status(200).json({ ok: true, configured });
  }

  const baseUrl = getSafeBaseUrl(req);
  const redirectUri = `${baseUrl}/api/google-health?action=callback`;
  const isSecure = baseUrl.startsWith('https://');

  if (action === 'disconnect') {
    res.setHeader('Set-Cookie', buildCookieHeader(RT_COOKIE_NAME, '', 0, isSecure));
    return res.status(200).json({ ok: true });
  }

  if (action === 'autosync') {
    if (!configured) {
      return res.status(503).json({ ok: false, configured: false, needsReconnect: false });
    }
    const cookies = parseCookies(req.headers.cookie);
    const sealed = cookies[RT_COOKIE_NAME];
    const refreshToken = sealed ? unsealSecret(sealed, clientSecret) : null;
    if (!refreshToken) {
      res.setHeader('Set-Cookie', buildCookieHeader(RT_COOKIE_NAME, '', 0, isSecure));
      return res.status(401).json({ ok: false, needsReconnect: true });
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }).toString(),
      });

      const tokenData = await tokenRes.json().catch(() => null);
      if (!tokenRes.ok || !tokenData?.access_token) {
        if (tokenData?.error === 'invalid_grant' || tokenRes.status === 400 || tokenRes.status === 401) {
          res.setHeader('Set-Cookie', buildCookieHeader(RT_COOKIE_NAME, '', 0, isSecure));
          return res.status(401).json({ ok: false, needsReconnect: true });
        }
        return res.status(502).json({ ok: false, needsReconnect: false });
      }

      if (tokenData.refresh_token) {
        const nextSealed = sealSecret(tokenData.refresh_token, clientSecret);
        res.setHeader('Set-Cookie', buildCookieHeader(RT_COOKIE_NAME, nextSealed, RT_COOKIE_MAX_AGE, isSecure));
      }

      const summary = await fetchGoogleHealthSummary(tokenData.access_token);
      return res.status(200).json({ ok: true, summary });
    } catch (err) {
      console.error('Google Health autosync error:', err?.message);
      return res.status(502).json({ ok: false, needsReconnect: false });
    }
  }

  if (action === 'connect') {
    if (!configured) {
      return res.status(503).json({
        ok: false,
        configured: false,
        code: 'GOOGLE_HEALTH_NOT_CONFIGURED',
        error: 'Google Health OAuth is not configured yet. Add GOOGLE_HEALTH_CLIENT_ID and GOOGLE_HEALTH_CLIENT_SECRET in Vercel Environment Variables.',
      });
    }

    const state = crypto.randomBytes(16).toString('hex');
    const cookieParts = [
      `hezzi_gh_state=${encodeURIComponent(state)}`,
      'Path=/api/google-health',
      'HttpOnly',
      'SameSite=Lax',
      'Max-Age=600',
    ];
    if (isSecure) cookieParts.push('Secure');
    res.setHeader('Set-Cookie', cookieParts.join('; '));

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', SCOPES.join(' '));
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    authUrl.searchParams.set('state', state);

    res.statusCode = 302;
    res.setHeader('Location', authUrl.toString());
    return res.end();
  }

  if (action === 'callback') {
    appendSetCookie(res, buildCookieHeader('hezzi_gh_state', '', 0, isSecure));

    const errParam = String(req.query?.error || '').trim();
    if (errParam) {
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?gh_error=${encodeURIComponent(errParam)}#wellness`);
      return res.end();
    }

    if (!configured) {
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?gh_error=not_configured#wellness`);
      return res.end();
    }

    const cookies = parseCookies(req.headers.cookie);
    const state = String(req.query?.state || '').trim();
    const expected = String(cookies.hezzi_gh_state || '').trim();
    const code = String(req.query?.code || '').trim();

    if (!state || !expected || state !== expected || !code) {
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?gh_error=invalid_state#wellness`);
      return res.end();
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: redirectUri,
        }).toString(),
      });

      const tokenData = await tokenRes.json().catch(() => null);
      if (!tokenRes.ok || !tokenData?.access_token) {
        res.statusCode = 302;
        res.setHeader('Location', `${baseUrl}/?gh_error=token_exchange_failed#wellness`);
        return res.end();
      }

      if (tokenData.refresh_token) {
        const sealedRt = sealSecret(tokenData.refresh_token, clientSecret);
        appendSetCookie(res, buildCookieHeader(RT_COOKIE_NAME, sealedRt, RT_COOKIE_MAX_AGE, isSecure));
      }

      const summary = await fetchGoogleHealthSummary(tokenData.access_token);
      const encoded = Buffer.from(JSON.stringify(summary), 'utf8').toString('base64url');
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?gh_sync=${encoded}#wellness`);
      return res.end();
    } catch (err) {
      console.error('Google Health OAuth callback error:', err?.message);
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?gh_error=network_error#wellness`);
      return res.end();
    }
  }

  return res.status(400).json({ error: 'Unknown action.' });
};
