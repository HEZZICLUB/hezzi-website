/**
 * HEZZI CLUB — Strava OAuth Starter Endpoint (/api/strava)
 * --------------------------------------------------------------------------
 * Enables real read-only Strava OAuth 2.0 to pull a signed-in member's
 * latest activity into their personal Wellness Dashboard.
 *
 * Required Vercel Environment Variables to enable live OAuth:
 *   - STRAVA_CLIENT_ID
 *   - STRAVA_CLIENT_SECRET
 *
 * Security:
 *   - Never exposes STRAVA_CLIENT_SECRET or Strava access tokens to the client.
 *   - Uses a short-lived HttpOnly CSRF state cookie during the OAuth handshake.
 *   - Exchanges the code server-side, fetches only the latest 1 activity summary,
 *     and passes non-sensitive display fields back to `/#wellness` via fragment
 *     so the browser saves them privately to the member's Clerk metadata.
 */

const crypto = require('crypto');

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
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const action = String(req.query?.action || 'status').trim();
  const clientId = String(process.env.STRAVA_CLIENT_ID || '').trim();
  const clientSecret = String(process.env.STRAVA_CLIENT_SECRET || '').trim();
  const configured = Boolean(clientId && clientSecret);

  if (action === 'status') {
    return res.status(200).json({ ok: true, configured });
  }

  const baseUrl = getSafeBaseUrl(req);
  const redirectUri = `${baseUrl}/api/strava?action=callback`;
  const isSecure = baseUrl.startsWith('https://');

  if (action === 'connect') {
    if (!configured) {
      return res.status(503).json({
        ok: false,
        configured: false,
        code: 'STRAVA_NOT_CONFIGURED',
        error: 'Strava OAuth is not configured yet. Add STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET in Vercel Environment Variables.',
      });
    }

    const state = crypto.randomBytes(16).toString('hex');
    const cookieParts = [
      `hezzi_strava_state=${encodeURIComponent(state)}`,
      'Path=/api/strava',
      'HttpOnly',
      'SameSite=Lax',
      'Max-Age=600',
    ];
    if (isSecure) cookieParts.push('Secure');
    res.setHeader('Set-Cookie', cookieParts.join('; '));

    const authUrl = new URL('https://www.strava.com/oauth/authorize');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('approval_prompt', 'auto');
    authUrl.searchParams.set('scope', 'read,activity:read');
    authUrl.searchParams.set('state', state);

    res.statusCode = 302;
    res.setHeader('Location', authUrl.toString());
    return res.end();
  }

  if (action === 'callback') {
    const clearCookie = `hezzi_strava_state=; Path=/api/strava; HttpOnly; SameSite=Lax; Max-Age=0${isSecure ? '; Secure' : ''}`;
    res.setHeader('Set-Cookie', clearCookie);

    const errParam = String(req.query?.error || '').trim();
    if (errParam) {
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?strava_error=${encodeURIComponent(errParam)}#wellness`);
      return res.end();
    }

    if (!configured) {
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?strava_error=not_configured#wellness`);
      return res.end();
    }

    const cookies = parseCookies(req.headers.cookie);
    const state = String(req.query?.state || '').trim();
    const expected = String(cookies.hezzi_strava_state || '').trim();
    const code = String(req.query?.code || '').trim();

    if (!state || !expected || state !== expected || !code) {
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?strava_error=invalid_state#wellness`);
      return res.end();
    }

    try {
      const tokenRes = await fetch('https://www.strava.com/oauth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: clientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
        }).toString(),
      });

      const tokenData = await tokenRes.json().catch(() => null);
      if (!tokenRes.ok || !tokenData?.access_token) {
        res.statusCode = 302;
        res.setHeader('Location', `${baseUrl}/?strava_error=token_exchange_failed#wellness`);
        return res.end();
      }

      const accessToken = tokenData.access_token;
      const athleteName = [tokenData.athlete?.firstname, tokenData.athlete?.lastname].filter(Boolean).join(' ').trim().slice(0, 60);

      const actRes = await fetch('https://www.strava.com/api/v3/athlete/activities?per_page=1', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const activities = await actRes.json().catch(() => []);
      const latest = Array.isArray(activities) && activities[0] ? activities[0] : null;

      // Build sanitized non-sensitive summary for client storage in Clerk metadata
      const summary = {
        athleteName: athleteName || 'Strava Athlete',
        connectedAt: new Date().toISOString(),
      };
      if (latest && latest.id) {
        summary.activity = {
          name: String(latest.name || 'Latest Activity').slice(0, 100),
          type: String(latest.sport_type || latest.type || 'Activity').slice(0, 40),
          distanceKm: Number(((Number(latest.distance) || 0) / 1000).toFixed(2)),
          duration: formatDuration(latest.moving_time || latest.elapsed_time || 0),
          elevationM: Math.round(Number(latest.total_elevation_gain) || 0),
          date: String(latest.start_date_local || latest.start_date || '').slice(0, 10),
          url: `https://www.strava.com/activities/${encodeURIComponent(String(latest.id))}`,
        };
      }

      const encoded = Buffer.from(JSON.stringify(summary), 'utf8').toString('base64url');
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?strava_sync=${encoded}#wellness`);
      return res.end();
    } catch (err) {
      console.error('Strava OAuth callback error:', err?.message);
      res.statusCode = 302;
      res.setHeader('Location', `${baseUrl}/?strava_error=network_error#wellness`);
      return res.end();
    }
  }

  return res.status(400).json({ error: 'Unknown action.' });
};
