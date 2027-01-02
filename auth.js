/**
 * HEZZI CLUB — Clerk Authentication Module (Core 3 / ClerkJS v6)
 * --------------------------------------------------------------------------
 * Uses the PUBLIC Clerk Publishable Key (never place CLERK_SECRET_KEY in any
 * frontend file). Production (`hezziclub.com` / `www.hezziclub.com`) loads
 * `pk_live_...` from `clerk.hezziclub.com`; previews and local hosts stay on
 * Development (`pk_test_...`).
 */

window.HEZZI_CLERK_CONFIG = window.HEZZI_CLERK_CONFIG || (() => {
  const host = window.location.hostname.toLowerCase();
  const isProd = host === 'hezziclub.com' || host === 'www.hezziclub.com';
  return {
    PUBLISHABLE_KEY: isProd
      ? 'pk_live_Y2xlcmsuaGV6emljbHViLmNvbSQ'
      : 'pk_test_cmVsYXhlZC1tb3RoLTE5MTIuY2xlcmsuYWNjb3VudHMuZGV2JA',
    DOMAIN: isProd
      ? 'clerk.hezziclub.com'
      : 'relaxed-moth-1912.clerk.accounts.dev',
    IS_PRODUCTION: isProd,
  };
})();

const HezziAuth = (() => {
  let clerkInstance = null;
  let uiLoadedPromise = null;
  let signInMounted = false;
  let signUpMounted = false;
  let activeAuthView = 'signin';
  let userButtonsMounted = false;

  const CLERK_APPEARANCE = {
    variables: {
      colorPrimary: '#1B4332',
      colorPrimaryForeground: '#FFFFFF',
      colorBackground: '#FFFFFF',
      colorText: '#101412',
      colorTextSecondary: '#48514C',
      colorInputBackground: '#FFFFFF',
      colorInputText: '#101412',
      colorNeutral: '#101412',
      borderRadius: '6px',
      spacingUnit: '0.85rem',
      fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
      fontFamilyButtons: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif",
    },
    elements: {
      rootBox: { width: '100%' },
      cardBox: {
        width: '100%',
        maxWidth: '100%',
        boxShadow: 'none',
        border: '1px solid #D5DBD7',
        borderRadius: '10px',
      },
      card: {
        boxShadow: 'none',
        padding: '16px 20px 14px',
        gap: '12px',
      },
      header: {
        gap: '0',
      },
      logoBox: {
        marginBottom: '8px',
        height: 'auto',
        '@media (max-width: 960px)': {
          display: 'none',
        },
      },
      logoImage: {
        maxHeight: '28px',
        width: 'auto',
      },
      headerTitle: {
        fontFamily: "'Space Grotesk', -apple-system, BlinkMacSystemFont, sans-serif",
        fontSize: '19px',
        fontWeight: '700',
        letterSpacing: '-0.025em',
      },
      headerSubtitle: {
        display: 'none',
      },
      main: {
        gap: '12px',
      },
      dividerRow: {
        margin: '0',
      },
      form: {
        gap: '10px',
      },
      formFieldRow: {
        gap: '6px',
      },
      formFieldLabel: {
        fontSize: '12.5px',
        fontWeight: '600',
      },
      formFieldInput: {
        fontSize: '16px', // prevents iOS Safari auto-zoom on focus
        padding: '8px 12px',
        minHeight: '40px',
      },
      formButtonPrimary: {
        backgroundColor: '#1B4332',
        color: '#FFFFFF',
        fontWeight: '600',
        fontSize: '14px',
        minHeight: '40px',
        '&:hover': {
          backgroundColor: '#23533E',
        },
      },
      socialButtonsBlockButton: {
        border: '1px solid #B7C0BB',
        fontWeight: '600',
        fontSize: '13.5px',
        minHeight: '40px',
        '&:hover': {
          backgroundColor: '#F4F5F3',
        },
      },
      formFieldAction: {
        color: '#1B4332',
        fontWeight: '600',
        fontSize: '12.5px',
        textDecoration: 'underline',
        textUnderlineOffset: '2px',
      },
      alternativeMethodsBlockButton: {
        border: '1px solid #B7C0BB',
        fontWeight: '600',
        fontSize: '13.5px',
        minHeight: '40px',
      },
      footer: {
        background: '#F4F5F3',
      },
      footerAction: {
        padding: '10px 16px',
      },
      footerActionLink: {
        color: '#1B4332',
        fontWeight: '700',
      },
      userButtonAvatarBox: {
        width: '32px',
        height: '32px',
        border: '2px solid #FFD000',
      },
    },
  };

  function deriveClerkDomain(publishableKey) {
    const parts = String(publishableKey || '').split('_');
    if (parts.length < 3) {
      throw new Error('Invalid Clerk publishable key format.');
    }
    const decoded = atob(parts.slice(2).join('_'));
    return decoded.replace(/\$+$/, '');
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === 'true') {
          resolve();
          return;
        }
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.onload = () => {
        script.dataset.loaded = 'true';
        resolve();
      };
      script.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(script);
    });
  }

  async function waitForWindowClerk(timeoutMs = 20000) {
    const start = Date.now();
    while (!window.Clerk) {
      if (Date.now() - start > timeoutMs) {
        throw new Error('Timed out loading Clerk authentication script.');
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    return window.Clerk;
  }

  async function ensureUiBundle(domain) {
    if (window.__internal_ClerkUICtor) return window.__internal_ClerkUICtor;
    if (!uiLoadedPromise) {
      uiLoadedPromise = loadScript(`https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js`);
    }
    await uiLoadedPromise;
    return window.__internal_ClerkUICtor;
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

  function toSession(user) {
    if (!user) return null;
    const primaryEmail =
      user.primaryEmailAddress?.emailAddress ||
      user.emailAddresses?.[0]?.emailAddress ||
      '';
    const externals = Array.isArray(user.externalAccounts) ? user.externalAccounts : [];
    const extFirst = externals.find((acc) => acc && String(acc.firstName || '').trim())?.firstName || '';
    const extLast = externals.find((acc) => acc && String(acc.lastName || '').trim())?.lastName || '';

    let firstName = formatPersonName(user.firstName || extFirst);
    let lastName = formatPersonName(user.lastName || extLast);

    if (!lastName && firstName.includes(' ')) {
      const parts = firstName.split(/\s+/);
      firstName = parts[0];
      lastName = parts.slice(1).join(' ');
    }
    if (!firstName && !lastName && user.fullName) {
      const fullParts = formatPersonName(user.fullName).split(/\s+/);
      firstName = fullParts[0] || '';
      lastName = fullParts.slice(1).join(' ');
    }

    const fullName =
      [firstName, lastName].filter(Boolean).join(' ') ||
      formatPersonName(user.fullName) ||
      (primaryEmail ? formatPersonName(primaryEmail.split('@')[0].replace(/[._-]+/g, ' ')) : 'HEZZI Member');
    const hasGoogle = externals.some((acc) => String(acc.provider || '').includes('google'));

    const meta = user.unsafeMetadata && typeof user.unsafeMetadata === 'object' ? user.unsafeMetadata : {};

    return {
      id: user.id,
      email: primaryEmail,
      firstName,
      lastName,
      name: fullName,
      picture: user.imageUrl || '',
      provider: hasGoogle ? 'Google (Clerk)' : 'Clerk Account',
      birthday: typeof meta.birthday === 'string' ? meta.birthday : '',
      birthMonth: meta.birthMonth ? Number(meta.birthMonth) : null,
      birthMonthName: typeof meta.birthMonthName === 'string' ? meta.birthMonthName : '',
      birthDay: meta.birthDay ? Number(meta.birthDay) : null,
      birthYear: meta.birthYear ? Number(meta.birthYear) : null,
      wellness: meta.wellness && typeof meta.wellness === 'object' ? meta.wellness : {},
      social: meta.social && typeof meta.social === 'object' ? meta.social : {},
    };
  }

  async function init(onSessionChange) {
    const key = window.HEZZI_CLERK_CONFIG.PUBLISHABLE_KEY;
    if (!key) {
      throw new Error('Missing Clerk publishable key.');
    }
    const domain = deriveClerkDomain(key);

    // Load Core 3 UI constructor alongside ClerkJS browser bundle
    const [, clerk] = await Promise.all([
      ensureUiBundle(domain),
      waitForWindowClerk(),
    ]);

    const loadOptions = {
      appearance: CLERK_APPEARANCE,
      localization: {
        signIn: {
          start: {
            title: 'Welcome back to HEZZI CLUB',
            subtitle: '',
          },
        },
        signUp: {
          start: {
            title: 'Join HEZZI CLUB',
            subtitle: '',
          },
        },
      },
    };
    if (window.__internal_ClerkUICtor) {
      loadOptions.ui = { ClerkUI: window.__internal_ClerkUICtor };
    }

    await clerk.load(loadOptions);
    clerkInstance = clerk;

    const initial = toSession(clerk.user);
    const makeKey = (s) =>
      s
        ? `${s.id}:${s.email}:${s.name}:${s.picture || ''}:${s.birthday}:${s.wellness?.updatedAt || ''}:${s.social?.updatedAt || ''}`
        : null;
    let lastSessionKey = makeKey(initial);

    clerk.addListener((resources) => {
      const user = resources ? resources.user : undefined;
      const session = resources ? resources.session : undefined;
      // Ignore transient hydration emissions while Clerk refreshes tokens
      if (user === undefined) return;
      if (!user && session) return;
      const next = toSession(user);
      const nextKey = makeKey(next);
      if (nextKey === lastSessionKey) return;
      lastSessionKey = nextKey;
      onSessionChange(next);
    }, { skipInitialEmit: true });

    return initial;
  }

  function mountAuthView(mode, signInEl, signUpEl) {
    if (!clerkInstance) return;
    activeAuthView = mode === 'signup' ? 'signup' : 'signin';

    const redirectUrl = window.location.origin + window.location.pathname;

    if (activeAuthView === 'signup') {
      if (signInEl) signInEl.classList.add('hidden');
      if (signUpEl) {
        signUpEl.classList.remove('hidden');
        if (!signUpMounted) {
          clerkInstance.mountSignUp(signUpEl, {
            routing: 'hash',
            oauthFlow: 'popup',
            fallbackRedirectUrl: redirectUrl,
            signInFallbackRedirectUrl: redirectUrl,
            appearance: CLERK_APPEARANCE,
          });
          signUpMounted = true;
        }
      }
    } else {
      if (signUpEl) signUpEl.classList.add('hidden');
      if (signInEl) {
        signInEl.classList.remove('hidden');
        if (!signInMounted) {
          clerkInstance.mountSignIn(signInEl, {
            routing: 'hash',
            oauthFlow: 'popup',
            transferable: true,
            fallbackRedirectUrl: redirectUrl,
            signUpFallbackRedirectUrl: redirectUrl,
            appearance: CLERK_APPEARANCE,
          });
          signInMounted = true;
        }
      }
    }
  }

  function unmountAuthViews(signInEl, signUpEl) {
    if (!clerkInstance) return;
    if (signInMounted && signInEl) {
      try {
        clerkInstance.unmountSignIn(signInEl);
      } catch {
        // Safe cleanup
      }
      signInMounted = false;
    }
    if (signUpMounted && signUpEl) {
      try {
        clerkInstance.unmountSignUp(signUpEl);
      } catch {
        // Safe cleanup
      }
      signUpMounted = false;
    }
  }

  const CLERK_USER_BUTTON_APPEARANCE = {
    variables: CLERK_APPEARANCE.variables,
    elements: {
      rootBox: { width: 'auto' },
      userButtonBox: { width: 'auto' },
    },
  };

  function mountUserButtons(desktopEl, mobileEl) {
    if (!clerkInstance || userButtonsMounted) return;
    if (desktopEl) {
      clerkInstance.mountUserButton(desktopEl, {
        afterSignOutUrl: window.location.pathname,
        appearance: CLERK_USER_BUTTON_APPEARANCE,
      });
    }
    if (mobileEl) {
      clerkInstance.mountUserButton(mobileEl, {
        afterSignOutUrl: window.location.pathname,
        appearance: CLERK_USER_BUTTON_APPEARANCE,
      });
    }
    userButtonsMounted = true;
  }

  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];

  async function saveBirthday({ month, day, year }) {
    if (!clerkInstance || !clerkInstance.user) {
      throw new Error('You must be signed in to save your birthday.');
    }

    const m = Number(month);
    const d = Number(day);
    const y = Number(year);
    const now = new Date();
    const maxYear = now.getFullYear();

    if (
      !Number.isInteger(m) || m < 1 || m > 12 ||
      !Number.isInteger(d) || d < 1 || d > 31 ||
      !Number.isInteger(y) || y < 1900 || y > maxYear
    ) {
      throw new Error('Please choose a valid month, day, and year.');
    }

    const candidate = new Date(y, m - 1, d);
    if (
      candidate.getFullYear() !== y ||
      candidate.getMonth() !== m - 1 ||
      candidate.getDate() !== d ||
      candidate > now
    ) {
      throw new Error('Please choose a valid past date for your birthday.');
    }

    const payload = {
      birthday: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`,
      birthMonth: m,
      birthMonthName: MONTH_NAMES[m - 1],
      birthDay: d,
      birthYear: y,
    };

    const user = clerkInstance.user;
    if (typeof user.updateMetadata === 'function') {
      await user.updateMetadata({ unsafeMetadata: payload });
    } else {
      const existing = user.unsafeMetadata && typeof user.unsafeMetadata === 'object' ? user.unsafeMetadata : {};
      await user.update({ unsafeMetadata: { ...existing, ...payload } });
    }

    return toSession(clerkInstance.user);
  }

  async function saveWellness(patch) {
    if (!clerkInstance || !clerkInstance.user) {
      throw new Error('You must be signed in to update your wellness dashboard.');
    }

    const user = clerkInstance.user;
    const existingMeta = user.unsafeMetadata && typeof user.unsafeMetadata === 'object' ? user.unsafeMetadata : {};
    const existingWellness =
      existingMeta.wellness && typeof existingMeta.wellness === 'object' ? existingMeta.wellness : {};

    const merged = {
      ...existingWellness,
      ...(patch && typeof patch === 'object' ? patch : {}),
      services: {
        ...(existingWellness.services && typeof existingWellness.services === 'object' ? existingWellness.services : {}),
        ...(patch?.services && typeof patch.services === 'object' ? patch.services : {}),
      },
      updatedAt: new Date().toISOString(),
    };

    const payload = { wellness: merged };
    if (typeof user.updateMetadata === 'function') {
      await user.updateMetadata({ unsafeMetadata: payload });
    } else {
      await user.update({ unsafeMetadata: { ...existingMeta, ...payload } });
    }

    return toSession(clerkInstance.user);
  }

  async function saveSocial(patch) {
    if (!clerkInstance || !clerkInstance.user) {
      throw new Error('You must be signed in to update your circle.');
    }

    const user = clerkInstance.user;
    const existingMeta = user.unsafeMetadata && typeof user.unsafeMetadata === 'object' ? user.unsafeMetadata : {};
    const existingSocial =
      existingMeta.social && typeof existingMeta.social === 'object' ? existingMeta.social : {};

    const merged = {
      ...existingSocial,
      ...(patch && typeof patch === 'object' ? patch : {}),
      updatedAt: new Date().toISOString(),
    };

    const payload = { social: merged };
    if (typeof user.updateMetadata === 'function') {
      await user.updateMetadata({ unsafeMetadata: payload });
    } else {
      await user.update({ unsafeMetadata: { ...existingMeta, ...payload } });
    }

    return toSession(clerkInstance.user);
  }

  async function updateProfileName({ firstName, lastName }) {
    if (!clerkInstance || !clerkInstance.user) {
      throw new Error('You must be signed in to update your profile.');
    }
    const cleanFirst = formatPersonName(firstName).slice(0, 40);
    const cleanLast = formatPersonName(lastName).slice(0, 40);
    if (!cleanFirst) {
      throw new Error('Please enter your first name.');
    }
    await clerkInstance.user.update({
      firstName: cleanFirst,
      lastName: cleanLast,
    });
    if (typeof clerkInstance.user.reload === 'function') {
      await clerkInstance.user.reload();
    }
    return toSession(clerkInstance.user);
  }

  async function updateProfileImage(fileOrBlob) {
    if (!clerkInstance || !clerkInstance.user) {
      throw new Error('You must be signed in to update your profile photo.');
    }
    if (!fileOrBlob) {
      throw new Error('Please choose a photo first.');
    }
    await clerkInstance.user.setProfileImage({ file: fileOrBlob });
    if (typeof clerkInstance.user.reload === 'function') {
      await clerkInstance.user.reload();
    }
    return toSession(clerkInstance.user);
  }

  async function signOut() {
    if (!clerkInstance) return;
    await clerkInstance.signOut();
  }

  function isLive() {
    return Boolean(clerkInstance);
  }

  return {
    init,
    mountAuthView,
    unmountAuthViews,
    mountUserButtons,
    saveBirthday,
    saveWellness,
    saveSocial,
    updateProfileName,
    updateProfileImage,
    formatPersonName,
    signOut,
    isLive,
  };
})();
