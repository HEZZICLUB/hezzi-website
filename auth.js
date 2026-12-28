/**
 * HEZZI Club — Gmail Authentication & Verification Module
 * --------------------------------------------------------------------------
 * To enable LIVE Google OAuth / Sign in with Google on hezziclub.com:
 *   1. Create an OAuth 2.0 Web Client ID in Google Cloud Console.
 *   2. Add Authorized JavaScript origins:
 *        - https://hezziclub.com
 *        - https://www.hezziclub.com
 *        - http://localhost:4173 (for local testing)
 *   3. Paste the Client ID below into GOOGLE_CLIENT_ID.
 *
 * NOTE: Client-side JWT decoding verifies formatting and email_verified claims
 * for immediate UX. For high-security private member data (e.g., wearable API
 * tokens), also verify the Google ID token server-side via a Vercel Function,
 * Clerk, or Better Auth.
 */

window.HEZZI_AUTH_CONFIG = {
  GOOGLE_CLIENT_ID: '', // e.g. '123456789-abcdef.apps.googleusercontent.com'
  ALLOWED_DOMAINS: ['gmail.com', 'googlemail.com', 'hezziclub.com'],
  SESSION_KEY: 'hezzi_member_session_v1',
};

const HezziAuth = (() => {
  let pendingVerification = null;

  function isValidAllowedEmail(raw) {
    if (!raw || typeof raw !== 'string') return false;
    const email = raw.trim().toLowerCase();
    const parts = email.split('@');
    if (parts.length !== 2 || !parts[0] || parts[0].length < 2) return false;
    const domain = parts[1];
    return window.HEZZI_AUTH_CONFIG.ALLOWED_DOMAINS.includes(domain);
  }

  function normalizeEmail(raw) {
    return (raw || '').trim().toLowerCase();
  }

  function deriveDisplayName(email) {
    const local = email.split('@')[0] || 'Member';
    return local
      .replace(/[._-]+/g, ' ')
      .split(' ')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  function parseJwtPayload(token) {
    const parts = token.split('.');
    if (parts.length !== 3) throw new Error('Invalid credential format');
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const json = atob(padded);
    return JSON.parse(json);
  }

  function getSession() {
    try {
      const raw = localStorage.getItem(window.HEZZI_AUTH_CONFIG.SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.email || !isValidAllowedEmail(parsed.email)) {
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
    pendingVerification = null;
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
        onError('This Google account email is not verified. Please use a verified Gmail address.');
        return;
      }
      if (!isValidAllowedEmail(email)) {
        onError('Access requires a verified @gmail.com or @hezziclub.com address.');
        return;
      }

      const session = {
        email,
        name: payload.name || deriveDisplayName(email),
        picture: payload.picture || '',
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

  function beginEmailVerification(rawEmail) {
    const email = normalizeEmail(rawEmail);
    if (!isValidAllowedEmail(email)) {
      return {
        ok: false,
        error: 'Please enter a valid @gmail.com (or @hezziclub.com) address to verify access.',
      };
    }

    // Generate a 6-digit preview confirmation code
    const code = String(Math.floor(100000 + Math.random() * 900000));
    pendingVerification = {
      email,
      code,
      expiresAt: Date.now() + 10 * 60 * 1000,
    };

    return {
      ok: true,
      email,
      previewCode: code,
    };
  }

  function confirmEmailVerification(enteredCode) {
    if (!pendingVerification) {
      return { ok: false, error: 'Verification session expired. Please re-enter your Gmail address.' };
    }
    if (Date.now() > pendingVerification.expiresAt) {
      pendingVerification = null;
      return { ok: false, error: 'Verification code expired. Please request a new code.' };
    }
    const clean = String(enteredCode || '').replace(/\s+/g, '');
    if (clean !== pendingVerification.code) {
      return { ok: false, error: 'That code does not match. Please double-check the 6-digit code shown above.' };
    }

    const session = {
      email: pendingVerification.email,
      name: deriveDisplayName(pendingVerification.email),
      picture: '',
      verifiedAt: new Date().toISOString(),
      mode: 'preview_gmail_otp',
    };
    saveSession(session);
    pendingVerification = null;
    return { ok: true, session };
  }

  function clearPending() {
    pendingVerification = null;
  }

  return {
    getSession,
    signOut,
    isLiveGoogleConfigured,
    initGoogleButton,
    beginEmailVerification,
    confirmEmailVerification,
    clearPending,
    isValidAllowedEmail,
    deriveDisplayName,
  };
})();
