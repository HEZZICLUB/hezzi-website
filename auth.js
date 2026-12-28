/**
 * HEZZI Club — Authentication Module (Google Sign-In + Email & Password)
 * --------------------------------------------------------------------------
 * LIVE GOOGLE OAUTH SETUP:
 *   1. Create an OAuth 2.0 Web Client ID in Google Cloud Console.
 *   2. Add Authorized JavaScript origins:
 *        - https://hezziclub.com
 *        - https://www.hezziclub.com
 *        - https://*.vercel.app (preview deployments if testing GIS)
 *   3. Paste the public Client ID into GOOGLE_CLIENT_ID below.
 *
 * NOTE ON PREVIEW MODE:
 *   When GOOGLE_CLIENT_ID is empty and no backend database is connected,
 *   Email & Password accounts and Preview Google Sign-In run locally in the
 *   browser (localStorage with salted SHA-256 password hashing). Before storing
 *   real member health data in production, connect a server-verified auth
 *   provider such as Clerk, Better Auth + Neon Postgres, or Auth0.
 */

window.HEZZI_AUTH_CONFIG = {
  GOOGLE_CLIENT_ID: '', // e.g. '123456789-abcdef.apps.googleusercontent.com'
  ALLOWED_GOOGLE_DOMAINS: ['gmail.com', 'googlemail.com', 'hezziclub.com'],
  SESSION_KEY: 'hezzi_member_session_v2',
  USERS_KEY: 'hezzi_preview_users_v1',
};

const HezziAuth = (() => {
  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function normalizeEmail(raw) {
    return (raw || '').trim().toLowerCase();
  }

  function isValidEmail(raw) {
    return EMAIL_REGEX.test(normalizeEmail(raw));
  }

  function isValidGoogleEmail(raw) {
    const email = normalizeEmail(raw);
    if (!isValidEmail(email)) return false;
    const domain = email.split('@')[1];
    return window.HEZZI_AUTH_CONFIG.ALLOWED_GOOGLE_DOMAINS.includes(domain);
  }

  function deriveDisplayName(email) {
    const local = normalizeEmail(email).split('@')[0] || 'Member';
    return local
      .replace(/[._-]+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  function getUsers() {
    try {
      const parsed = JSON.parse(localStorage.getItem(window.HEZZI_AUTH_CONFIG.USERS_KEY) || '{}');
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveUsers(users) {
    localStorage.setItem(window.HEZZI_AUTH_CONFIG.USERS_KEY, JSON.stringify(users));
  }

  function randomSalt() {
    if (window.crypto?.getRandomValues) {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }
    return String(Date.now()) + Math.random().toString(16).slice(2);
  }

  async function hashPassword(password, salt) {
    const input = `${salt}:${password}`;
    if (window.crypto?.subtle) {
      const data = new TextEncoder().encode(input);
      const digest = await window.crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    }
    // Lightweight fallback only if Web Crypto is unavailable
    let h = 2166136261;
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return `fnv_${(h >>> 0).toString(16)}`;
  }

  function scorePassword(password) {
    const pw = String(password || '');
    if (!pw) return { score: 0, label: '' };
    let score = 0;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/\d/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score++;
    const labels = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'];
    return { score, label: labels[score] || 'Weak' };
  }

  function parseJwtPayload(token) {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Invalid credential format');
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    return JSON.parse(atob(padded));
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(window.HEZZI_AUTH_CONFIG.SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.email || !isValidEmail(parsed.email)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function saveSession(session) {
    localStorage.setItem(window.HEZZI_AUTH_CONFIG.SESSION_KEY, JSON.stringify(session));
  }

  function signOut() {
    localStorage.removeItem(window.HEZZI_AUTH_CONFIG.SESSION_KEY);
    if (window.google?.accounts?.id) {
      try {
        window.google.accounts.id.disableAutoSelect();
      } catch {
        // Ignore GIS cleanup issues
      }
    }
  }

  function isLiveGoogleConfigured() {
    return Boolean(
      window.HEZZI_AUTH_CONFIG.GOOGLE_CLIENT_ID &&
      window.HEZZI_AUTH_CONFIG.GOOGLE_CLIENT_ID.trim().length > 10
    );
  }

  function handleGoogleCredential(response, onSuccess, onError) {
    try {
      const payload = parseJwtPayload(response.credential);
      const email = normalizeEmail(payload.email);

      if (!payload.email_verified) {
        onError('This Google account email is not verified. Please use a verified Google account.');
        return;
      }
      if (!isValidEmail(email)) {
        onError('Could not read a valid email address from Google Sign-In.');
        return;
      }

      const session = {
        email,
        name: payload.name || deriveDisplayName(email),
        picture: payload.picture || '',
        provider: 'Google',
        verifiedAt: new Date().toISOString(),
        mode: 'google_oauth',
      };
      saveSession(session);
      onSuccess(session);
    } catch {
      onError('Could not verify your Google sign-in token. Please try again.');
    }
  }

  function initGoogleButton(mountEl, onSuccess, onError) {
    if (!isLiveGoogleConfigured() || !mountEl) return false;
    if (!window.google?.accounts?.id) return false;

    window.google.accounts.id.initialize({
      client_id: window.HEZZI_AUTH_CONFIG.GOOGLE_CLIENT_ID,
      callback: (res) => handleGoogleCredential(res, onSuccess, onError),
      auto_select: false,
      cancel_on_tap_outside: true,
    });

    window.google.accounts.id.renderButton(mountEl, {
      theme: 'outline',
      size: 'large',
      width: 360,
      text: 'signin_with',
      shape: 'rectangular',
    });
    return true;
  }

  function signInWithPreviewGoogle(rawEmail, rawName) {
    const email = normalizeEmail(rawEmail);
    if (!isValidGoogleEmail(email)) {
      return {
        ok: false,
        error: 'Please enter a @gmail.com or @hezziclub.com address for Google preview sign-in.',
      };
    }
    const name = (rawName || '').trim() || deriveDisplayName(email);
    const session = {
      email,
      name,
      picture: '',
      provider: 'Google (Preview)',
      verifiedAt: new Date().toISOString(),
      mode: 'preview_google',
    };
    saveSession(session);
    return { ok: true, session };
  }

  async function signUpWithPassword({ name, email, password, confirmPassword }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = normalizeEmail(email);
    const pw = String(password || '');
    const confirm = String(confirmPassword || '');

    if (cleanName.length < 2) {
      return { ok: false, error: 'Please enter your full name.' };
    }
    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (pw.length < 8) {
      return { ok: false, error: 'Password must be at least 8 characters long.' };
    }
    if (pw !== confirm) {
      return { ok: false, error: 'Passwords do not match. Please re-enter them.' };
    }

    const users = getUsers();
    if (users[cleanEmail]) {
      return {
        ok: false,
        error: 'An account with this email already exists. Switch to Sign In instead.',
      };
    }

    const salt = randomSalt();
    const passwordHash = await hashPassword(pw, salt);

    users[cleanEmail] = {
      name: cleanName,
      email: cleanEmail,
      salt,
      passwordHash,
      createdAt: new Date().toISOString(),
    };
    saveUsers(users);

    const session = {
      email: cleanEmail,
      name: cleanName,
      picture: '',
      provider: 'Email & Password',
      verifiedAt: new Date().toISOString(),
      mode: 'preview_password',
    };
    saveSession(session);
    return { ok: true, session };
  }

  async function signInWithPassword({ email, password }) {
    const cleanEmail = normalizeEmail(email);
    const pw = String(password || '');

    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Please enter a valid email address.' };
    }
    if (!pw) {
      return { ok: false, error: 'Please enter your password.' };
    }

    const users = getUsers();
    const record = users[cleanEmail];
    if (!record) {
      return {
        ok: false,
        error: 'No account found for that email. Switch to Sign Up to create one.',
      };
    }

    const hash = await hashPassword(pw, record.salt);
    if (hash !== record.passwordHash) {
      return { ok: false, error: 'Incorrect password. Please try again.' };
    }

    const session = {
      email: record.email,
      name: record.name || deriveDisplayName(record.email),
      picture: '',
      provider: 'Email & Password',
      verifiedAt: new Date().toISOString(),
      mode: 'preview_password',
    };
    saveSession(session);
    return { ok: true, session };
  }

  return {
    getSession,
    signOut,
    isLiveGoogleConfigured,
    initGoogleButton,
    signInWithPreviewGoogle,
    signUpWithPassword,
    signInWithPassword,
    scorePassword,
    isValidEmail,
    isValidGoogleEmail,
    deriveDisplayName,
  };
})();
