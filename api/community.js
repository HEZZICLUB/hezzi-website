/**
 * HEZZI CLUB — Community API (/api/community)
 * --------------------------------------------------------------------------
 * Powers shared "Words of Encouragement" comments and private "Dap" respect
 * actions on wellness stories & guides, backed by the same Google Sheet /
 * Apps Script Web App (`GOOGLE_SCRIPT_URL`).
 *
 * Privacy guarantees:
 *   - GET never exposes other members' email addresses or user IDs.
 *   - Private Daps never return a giver list or public count — only whether
 *     the requesting member has already sent a Dap (`hasDapped: boolean`).
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POST_ID_RE = /^[a-z0-9-]+$/i;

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

function validateScriptUrl(raw) {
  const scriptUrl = String(raw || '').trim();
  if (!scriptUrl) {
    return {
      errorStatus: 503,
      code: 'MISSING_SCRIPT_URL',
      error: 'Community backend is not configured yet. Add GOOGLE_SCRIPT_URL in Vercel Environment Variables.',
    };
  }
  let parsed;
  try {
    parsed = new URL(scriptUrl);
  } catch {
    return {
      errorStatus: 500,
      code: 'INVALID_SCRIPT_URL',
      error: 'GOOGLE_SCRIPT_URL is not a valid URL.',
    };
  }
  if (parsed.protocol !== 'https:' || parsed.hostname !== 'script.google.com' || !parsed.pathname.endsWith('/exec')) {
    return {
      errorStatus: 500,
      code: 'INVALID_SCRIPT_URL',
      error: 'GOOGLE_SCRIPT_URL must end with /exec on script.google.com.',
    };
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

module.exports = async function handler(req, res) {
  const origin = req.headers?.origin || '';
  if (!isAllowedOrigin(origin)) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  const check = validateScriptUrl(process.env.GOOGLE_SCRIPT_URL);
  if (check.error) {
    return res.status(check.errorStatus).json({ code: check.code, error: check.error });
  }
  const { scriptUrl } = check;

  if (req.method === 'GET') {
    const reqAction = String(req.query?.action || 'community').trim();

    if (reqAction === 'receivedDaps') {
      const rawPostIds = String(req.query?.postIds || '').trim();
      const recipientName = String(req.query?.recipientName || '').trim().slice(0, 80);
      const postIds = rawPostIds
        .split(',')
        .map((id) => id.trim())
        .filter((id) => POST_ID_RE.test(id))
        .slice(0, 25);

      if (!postIds.length && !recipientName) {
        return res.status(200).json({ ok: true, daps: [] });
      }

      try {
        const qs = new URLSearchParams({
          action: 'receivedDaps',
          postIds: postIds.join(','),
          recipientName,
        });
        const { res: scriptRes, data } = await fetchAppsScript(`${scriptUrl}?${qs.toString()}`, {
          method: 'GET',
        });

        if (!scriptRes.ok || !data || data.ok !== true || !Array.isArray(data.daps)) {
          return res.status(502).json({
            code: 'SCRIPT_NEEDS_UPDATE',
            error:
              data?.error ||
              'Received Daps sync is not enabled in Google Apps Script yet. Add the receivedDaps branch to doGet(e) and deploy a new version.',
          });
        }

        // Strictly strip emails/userIds before returning — only giver display name, story, and date
        const allowedPosts = new Set(postIds.map((p) => p.toLowerCase()));
        const targetRecipient = recipientName.toLowerCase();
        const seen = new Set();
        const daps = [];

        for (const row of data.daps) {
          if (!row || typeof row !== 'object') continue;
          const postId = String(row.postId || row.PostId || '').trim().slice(0, 80);
          if (!POST_ID_RE.test(postId)) continue;

          const rowRecipient = String(row.recipientName || row.RecipientName || '').trim().toLowerCase();
          const matchesPost = allowedPosts.has(postId.toLowerCase());
          const matchesRecipient = targetRecipient && rowRecipient && rowRecipient === targetRecipient;
          if (!matchesPost && !matchesRecipient) continue;

          const giverName = String(row.giverName || row.name || row.Name || 'HEZZI Member').trim().slice(0, 80) || 'HEZZI Member';
          const postTitle = String(row.postTitle || row.PostTitle || postId).trim().slice(0, 160);
          const createdAt = String(row.createdAt || row.CreatedAt || row.timestamp || '').trim().slice(0, 60);

          const dedupeRaw = String(row.dedupeKey || `${postId.toLowerCase()}__${giverName.toLowerCase()}`);
          if (seen.has(dedupeRaw)) continue;
          seen.add(dedupeRaw);

          daps.push({
            postId,
            postTitle,
            giverName,
            createdAt,
          });
        }

        return res.status(200).json({ ok: true, daps });
      } catch (err) {
        const detail = err?.cause?.code || err?.code || err?.name || 'NETWORK_ERROR';
        console.error('Received Daps GET error:', detail, err?.message);
        return res.status(502).json({ error: `Could not reach community service (${detail}).` });
      }
    }

    const postId = String(req.query?.postId || '').trim();
    const userId = String(req.query?.userId || '').trim().slice(0, 120);
    if (!POST_ID_RE.test(postId)) {
      return res.status(400).json({ error: 'Invalid postId.' });
    }

    try {
      const qs = new URLSearchParams({ action: 'community', postId, userId });
      const { res: scriptRes, data } = await fetchAppsScript(`${scriptUrl}?${qs.toString()}`, {
        method: 'GET',
      });

      if (!scriptRes.ok || !data || data.ok !== true) {
        return res.status(502).json({
          code: 'SCRIPT_NEEDS_UPDATE',
          error: data?.error || 'Could not load encouragement notes yet. Make sure the updated Google Apps Script (with doGet) is deployed.',
        });
      }

      // Strictly strip any private fields (emails/userIds) before returning
      const comments = Array.isArray(data.comments)
        ? data.comments
            .filter((c) => c && c.message && String(c.status || 'active').toLowerCase() !== 'hidden')
            .map((c) => ({
              id: String(c.id || '').slice(0, 80),
              name: String(c.name || 'HEZZI Member').slice(0, 80),
              message: String(c.message || '').slice(0, 600),
              createdAt: String(c.createdAt || ''),
            }))
        : [];

      return res.status(200).json({
        ok: true,
        comments,
        hasDapped: Boolean(data.hasDapped),
      });
    } catch (err) {
      const detail = err?.cause?.code || err?.code || err?.name || 'NETWORK_ERROR';
      console.error('Community GET error:', detail, err?.message);
      return res.status(502).json({ error: `Could not reach community service (${detail}).` });
    }
  }

  if (req.method === 'POST') {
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
    if (body._honey) {
      return res.status(200).json({ ok: true });
    }

    const action = String(body.action || '').toLowerCase();
    const postId = String(body.postId || '').trim();
    const postTitle = String(body.postTitle || postId).trim().slice(0, 160);
    const authorName = String(body.authorName || 'HEZZI Member').trim().slice(0, 80);
    const authorEmail = String(body.authorEmail || '').trim().slice(0, 120);
    const userId = String(body.userId || authorEmail).trim().slice(0, 120);

    if (!POST_ID_RE.test(postId)) {
      return res.status(400).json({ error: 'Invalid postId.' });
    }
    if (!EMAIL_RE.test(authorEmail)) {
      return res.status(400).json({ error: 'Please sign in with a valid email address.' });
    }

    if (action === 'comment') {
      const message = String(body.message || '').trim().slice(0, 600);
      if (!message) {
        return res.status(400).json({ error: 'Please write some words of encouragement first.' });
      }
      const commentId = `enc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const createdAt = new Date().toISOString();
      const payload = {
        type: 'encouragement',
        subject: `[HEZZI Encouragement] ${postTitle} — ${authorName}`,
        replyTo: authorEmail,
        fields: {
          CommentId: commentId,
          PostId: postId,
          PostTitle: postTitle,
          Name: authorName,
          Email: authorEmail,
          Message: message,
          Status: 'active',
        },
      };
      if (process.env.GOOGLE_SCRIPT_SECRET) payload.secret = process.env.GOOGLE_SCRIPT_SECRET;

      try {
        const { res: scriptRes, data } = await fetchAppsScript(scriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
        });
        if (!scriptRes.ok || !data || data.ok !== true) {
          return res.status(502).json({
            error: data?.error || 'Could not post words of encouragement right now. Make sure the updated Google Apps Script is deployed.',
          });
        }
        return res.status(200).json({
          ok: true,
          comment: {
            id: commentId,
            name: authorName,
            message,
            createdAt,
          },
        });
      } catch (err) {
        const detail = err?.cause?.code || err?.code || err?.name || 'NETWORK_ERROR';
        console.error('Encouragement POST error:', detail, err?.message);
        return res.status(502).json({ error: `Could not reach community service (${detail}).` });
      }
    }

    if (action === 'dap') {
      const recipientName = String(body.recipientName || 'HEZZI CLUB').trim().slice(0, 80);
      const createdAt = new Date().toISOString();
      const payload = {
        type: 'dap',
        skipEmail: true,
        notifyEmail: false,
        subject: `[HEZZI Dap] ${postTitle} — Private respect logged`,
        replyTo: authorEmail,
        fields: {
          PostId: postId,
          PostTitle: postTitle,
          RecipientName: recipientName,
          UserId: userId,
          Name: authorName,
          Email: authorEmail,
          DashboardLogged: true,
          NotifyAuthor: false,
          NotificationStatus: 'disabled_pending_dashboard',
          CreatedAt: createdAt,
        },
      };
      if (process.env.GOOGLE_SCRIPT_SECRET) payload.secret = process.env.GOOGLE_SCRIPT_SECRET;

      try {
        const { res: scriptRes, data } = await fetchAppsScript(scriptUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
        });
        if (!scriptRes.ok || !data || data.ok !== true) {
          return res.status(502).json({
            error: data?.error || 'Could not send Dap right now. Make sure the updated Google Apps Script is deployed.',
          });
        }
        return res.status(200).json({
          ok: true,
          hasDapped: true,
          alreadyDapped: Boolean(data.alreadyDapped),
          loggedForDashboard: true,
          notificationSent: false,
        });
      } catch (err) {
        const detail = err?.cause?.code || err?.code || err?.name || 'NETWORK_ERROR';
        console.error('Dap POST error:', detail, err?.message);
        return res.status(502).json({ error: `Could not reach community service (${detail}).` });
      }
    }

    return res.status(400).json({ error: 'Invalid community action.' });
  }

  res.setHeader('Allow', 'GET, POST');
  return res.status(405).json({ error: 'Method not allowed.' });
};
