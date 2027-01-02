/**
 * HEZZI CLUB — Public Member Directory API (/api/members)
 * --------------------------------------------------------------------------
 * Returns a privacy-safe list of club members (display name, avatar URL, and
 * URL slug ONLY) for member search and Wellness profile navigation.
 *
 * STRICT PRIVACY GUARANTEES:
 *   - NEVER returns email addresses, phone numbers, birthdays, external
 *     accounts, private metadata, or private health/wellness snapshots.
 *   - Falls back gracefully (`configured: false, members: []`) if
 *     `CLERK_SECRET_KEY` is not set in Vercel Environment Variables.
 *
 * Optional Vercel Environment Variable:
 *   CLERK_SECRET_KEY  (sk_live_... or sk_test_... — kept strictly server-side)
 */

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

function slugifyName(name) {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function sanitizeImageUrl(raw) {
  const url = String(raw || '').trim();
  if (!url) return '';
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:') return parsed.toString();
  } catch {
    // Ignore invalid URLs
  }
  return '';
}

function capitalizeWord(word) {
  const s = String(word || '').trim();
  if (!s) return '';
  if (s.toUpperCase() === 'HEZZI' || s.toUpperCase() === 'CLUB') return s.toUpperCase();
  const isUniformCase = s === s.toLowerCase() || s === s.toUpperCase();
  const base = isUniformCase ? s.toLowerCase() : s;
  return base.replace(/(^|[-'])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

function formatPersonName(raw) {
  return String(raw || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(capitalizeWord)
    .join(' ');
}

function toPublicMember(user) {
  if (!user || typeof user !== 'object') return null;
  const externals = Array.isArray(user.external_accounts) ? user.external_accounts : [];
  const extWithFirst = externals.find((acc) => acc && String(acc.first_name || '').trim());
  const extWithLast = externals.find((acc) => acc && String(acc.last_name || '').trim());

  const rawFirst = String(user.first_name || extWithFirst?.first_name || '').trim();
  const rawLast = String(user.last_name || extWithLast?.last_name || '').trim();
  const rawUsername = String(user.username || '').trim();

  let firstName = formatPersonName(rawFirst).slice(0, 40);
  let lastName = formatPersonName(rawLast).slice(0, 40);

  // If first_name holds a full "First Last" string and last_name is empty, split cleanly
  if (!lastName && firstName.includes(' ')) {
    const parts = firstName.split(/\s+/);
    firstName = parts[0].slice(0, 40);
    lastName = parts.slice(1).join(' ').slice(0, 40);
  }

  // Never fall back to email address — protect member privacy
  const name = [firstName, lastName].filter(Boolean).join(' ') || formatPersonName(rawUsername) || 'HEZZI Member';
  if (name === 'HEZZI Member') return null;

  const slug = slugifyName(name);
  if (!slug) return null;

  return {
    slug,
    name: name.slice(0, 80),
    firstName: firstName || name.split(/\s+/)[0] || 'Member',
    lastName,
    imageUrl: sanitizeImageUrl(user.image_url || user.profile_image_url),
  };
}

module.exports = async function handler(req, res) {
  const origin = req.headers?.origin || '';
  if (!isAllowedOrigin(origin)) {
    return res.status(403).json({ error: 'Origin not allowed.' });
  }

  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const secretKey = String(process.env.CLERK_SECRET_KEY || '').trim();
  if (!secretKey) {
    return res.status(200).json({ ok: true, configured: false, members: [] });
  }

  const rawQuery = String(req.query?.q || '').trim().slice(0, 80);

  try {
    const clerkUrl = new URL('https://api.clerk.com/v1/users');
    clerkUrl.searchParams.set('limit', '100');
    clerkUrl.searchParams.set('order_by', '-last_active_at');
    if (rawQuery) {
      clerkUrl.searchParams.set('query', rawQuery);
    }

    const clerkRes = await fetch(clerkUrl.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: 'application/json',
      },
    });

    if (!clerkRes.ok) {
      console.error('Clerk members API error:', clerkRes.status);
      return res.status(502).json({
        ok: false,
        configured: true,
        error: 'Could not load member directory right now.',
      });
    }

    const users = await clerkRes.json().catch(() => []);
    if (!Array.isArray(users)) {
      return res.status(200).json({ ok: true, configured: true, members: [] });
    }

    const seen = new Set();
    const members = [];
    for (const user of users) {
      const m = toPublicMember(user);
      if (!m) continue;
      const key = m.name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      if (rawQuery && !m.name.toLowerCase().includes(rawQuery.toLowerCase())) continue;
      members.push(m);
    }

    res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300');
    return res.status(200).json({ ok: true, configured: true, members });
  } catch (err) {
    console.error('Members directory fetch failed:', err?.message);
    return res.status(502).json({
      ok: false,
      configured: true,
      error: 'Member directory is temporarily unavailable.',
    });
  }
};

module.exports.toPublicMember = toPublicMember;
module.exports.slugifyName = slugifyName;
