/**
 * HEZZI Club Member Dashboard — Application Controller
 */

(() => {
  const VALID_VIEWS = ['home', 'wellness', 'events', 'archives', 'about', 'contact'];
  const REGISTRATIONS_KEY = 'hezzi_event_registrations_v1';
  const WAITLIST_KEY = 'hezzi_wellness_waitlist_v1';

  let currentSession = null;
  let activeEventFilter = 'All';
  let activeEventSearch = '';
  let activeArchiveFilter = 'All';

  // ---- Storage Helpers ----
  function getRegistrations() {
    try {
      return JSON.parse(localStorage.getItem(REGISTRATIONS_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function saveRegistrations(map) {
    localStorage.setItem(REGISTRATIONS_KEY, JSON.stringify(map));
  }

  function getWaitlist() {
    try {
      return JSON.parse(localStorage.getItem(WAITLIST_KEY) || 'null');
    } catch {
      return null;
    }
  }

  function saveWaitlist(entry) {
    localStorage.setItem(WAITLIST_KEY, JSON.stringify(entry));
  }

  // ---- Utilities ----
  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function showToast(message) {
    const container = document.getElementById('toastContainer');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 220ms ease';
      setTimeout(() => toast.remove(), 240);
    }, 3400);
  }

  // ---- Auth UI Handling ----
  const authScreen = document.getElementById('authScreen');
  const appShell = document.getElementById('appShell');
  const authErrorBox = document.getElementById('authErrorBox');
  const authErrorText = document.getElementById('authErrorText');
  const tabSignIn = document.getElementById('tabSignIn');
  const tabSignUp = document.getElementById('tabSignUp');
  const signInForm = document.getElementById('signInForm');
  const signUpForm = document.getElementById('signUpForm');
  const signUpPassword = document.getElementById('signUpPassword');
  const strengthLabel = document.getElementById('strengthLabel');
  const modeRibbon = document.getElementById('modeRibbon');

  function showAuthError(msg) {
    authErrorText.textContent = msg;
    authErrorBox.classList.remove('hidden');
  }

  function clearAuthError() {
    authErrorBox.classList.add('hidden');
    authErrorText.textContent = '';
  }

  function setAuthTab(mode) {
    clearAuthError();
    const isSignUp = mode === 'signup';
    tabSignIn.classList.toggle('is-active', !isSignUp);
    tabSignUp.classList.toggle('is-active', isSignUp);
    tabSignIn.setAttribute('aria-selected', String(!isSignUp));
    tabSignUp.setAttribute('aria-selected', String(isSignUp));
    signInForm.classList.toggle('hidden', isSignUp);
    signUpForm.classList.toggle('hidden', !isSignUp);
  }

  function updateStrengthMeter(password) {
    const { score, label } = HezziAuth.scorePassword(password);
    const tierClass = ['', 'is-weak', 'is-fair', 'is-good', 'is-strong'][score] || '';
    document.querySelectorAll('[data-sbar]').forEach((bar) => {
      const idx = Number(bar.dataset.sbar);
      bar.className = 'strength-bar';
      if (password && idx <= score && tierClass) {
        bar.classList.add(tierClass);
      }
    });
    strengthLabel.textContent = password ? label : 'Min 8 chars';
  }

  function enterDashboard(session) {
    currentSession = session;
    authScreen.classList.add('hidden');
    appShell.classList.remove('hidden');
    closeAllModals();

    const initial = (session.name || session.email || 'H').charAt(0).toUpperCase();
    document.getElementById('navUserAvatar').textContent = initial;
    document.getElementById('navUserEmail').textContent = session.email;
    document.getElementById('mobileUserAvatar').textContent = initial;
    document.getElementById('mobileUserEmail').textContent = session.email;
    document.getElementById('homeWelcomeName').textContent = session.name;
    document.getElementById('homeWelcomeEmail').textContent = session.email;
    const providerEl = document.getElementById('homeWelcomeProvider');
    if (providerEl) providerEl.textContent = session.provider || 'Member Account';

    // Pre-fill contact form email/name
    const contactEmail = document.getElementById('contactEmail');
    const contactName = document.getElementById('contactName');
    if (contactEmail) contactEmail.value = session.email;
    if (contactName && !contactName.value) contactName.value = session.name;

    if (session.mode && session.mode.startsWith('preview_')) {
      modeRibbon.classList.remove('hidden');
    } else {
      modeRibbon.classList.add('hidden');
    }

    updateMetrics();
    hydrateWaitlistState();
    renderEvents();

    const hashView = window.location.hash.replace('#', '').toLowerCase();
    navigateTo(VALID_VIEWS.includes(hashView) ? hashView : 'home', false);
  }

  function showSignInGate() {
    currentSession = null;
    appShell.classList.add('hidden');
    authScreen.classList.remove('hidden');
    setAuthTab('signin');
    clearAuthError();
    closeAllModals();
  }

  function setupGoogleSignIn() {
    const mount = document.getElementById('gisButtonMount');
    const fallbackBtn = document.getElementById('googleSignInBtn');
    const previewNote = document.getElementById('previewAuthNote');

    if (HezziAuth.isLiveGoogleConfigured()) {
      const tryMount = () => {
        const mounted = HezziAuth.initGoogleButton(
          mount,
          (session) => {
            showToast(`Signed in with Google as ${session.email}`);
            enterDashboard(session);
          },
          (err) => showAuthError(err)
        );
        if (mounted) {
          mount.classList.remove('hidden');
          fallbackBtn.classList.add('hidden');
          previewNote.classList.add('hidden');
        }
      };
      tryMount();
      setTimeout(tryMount, 800);
    }

    fallbackBtn.addEventListener('click', () => {
      clearAuthError();
      const errEl = document.getElementById('googlePreviewError');
      if (errEl) errEl.classList.add('hidden');
      document.getElementById('googlePreviewModal').classList.remove('hidden');
      setTimeout(() => document.getElementById('googlePreviewEmail')?.focus(), 80);
    });
  }

  // Auth Tab Switchers
  tabSignIn.addEventListener('click', () => setAuthTab('signin'));
  tabSignUp.addEventListener('click', () => setAuthTab('signup'));
  document.getElementById('switchToSignUpLink').addEventListener('click', () => {
    setAuthTab('signup');
    document.getElementById('signUpName').focus();
  });
  document.getElementById('switchToSignInLink').addEventListener('click', () => {
    setAuthTab('signin');
    document.getElementById('signInEmail').focus();
  });

  // Password Visibility Toggles
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      btn.innerHTML = showing
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
    });
  });

  signUpPassword.addEventListener('input', (e) => updateStrengthMeter(e.target.value));

  // Sign In with Email & Password
  signInForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthError();
    const res = await HezziAuth.signInWithPassword({
      email: document.getElementById('signInEmail').value,
      password: document.getElementById('signInPassword').value,
    });
    if (!res.ok) {
      showAuthError(res.error);
      return;
    }
    showToast(`Welcome back, ${res.session.name}.`);
    enterDashboard(res.session);
  });

  // Sign Up with Email & Password
  signUpForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearAuthError();
    const res = await HezziAuth.signUpWithPassword({
      name: document.getElementById('signUpName').value,
      email: document.getElementById('signUpEmail').value,
      password: document.getElementById('signUpPassword').value,
      confirmPassword: document.getElementById('signUpConfirm').value,
    });
    if (!res.ok) {
      showAuthError(res.error);
      return;
    }
    signUpForm.reset();
    updateStrengthMeter('');
    showToast(`Account created! Welcome to HEZZI Club, ${res.session.name}.`);
    enterDashboard(res.session);
  });

  // Preview Google Account Picker
  document.querySelectorAll('[data-google-quick]').forEach((item) => {
    item.addEventListener('click', () => {
      const res = HezziAuth.signInWithPreviewGoogle(item.dataset.email, item.dataset.name);
      if (res.ok) {
        closeModal('googlePreviewModal');
        showToast(`Signed in with Google (Preview) as ${res.session.email}`);
        enterDashboard(res.session);
      }
    });
  });

  document.getElementById('googlePreviewForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const errEl = document.getElementById('googlePreviewError');
    const errText = document.getElementById('googlePreviewErrorText');
    errEl.classList.add('hidden');
    const res = HezziAuth.signInWithPreviewGoogle(
      document.getElementById('googlePreviewEmail').value,
      document.getElementById('googlePreviewName').value
    );
    if (!res.ok) {
      errText.textContent = res.error;
      errEl.classList.remove('hidden');
      return;
    }
    closeModal('googlePreviewModal');
    showToast(`Signed in with Google (Preview) as ${res.session.email}`);
    enterDashboard(res.session);
  });

  document.getElementById('signOutBtn').addEventListener('click', () => {
    HezziAuth.signOut();
    showSignInGate();
    showToast('Signed out of HEZZI Club.');
  });

  document.getElementById('mobileSignOutBtn').addEventListener('click', () => {
    HezziAuth.signOut();
    closeMobileDrawer();
    showSignInGate();
    showToast('Signed out of HEZZI Club.');
  });

  document.getElementById('dismissRibbonBtn').addEventListener('click', () => {
    modeRibbon.classList.add('hidden');
  });

  // ---- Navigation & Mobile Drawer ----
  const mobileDrawer = document.getElementById('mobileDrawer');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');

  function closeMobileDrawer() {
    mobileDrawer.classList.remove('is-open');
    mobileMenuBtn.setAttribute('aria-expanded', 'false');
  }

  mobileMenuBtn.addEventListener('click', () => {
    const open = mobileDrawer.classList.toggle('is-open');
    mobileMenuBtn.setAttribute('aria-expanded', String(open));
  });

  function navigateTo(view, updateHash = true) {
    const target = VALID_VIEWS.includes(view) ? view : 'home';
    document.querySelectorAll('.page-view').forEach((el) => el.classList.add('hidden'));
    const viewEl = document.getElementById(`view-${target}`);
    if (viewEl) viewEl.classList.remove('hidden');

    document.querySelectorAll('.nav-tab, .mobile-nav-tab').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.nav === target);
    });

    if (updateHash && window.location.hash !== `#${target}`) {
      history.pushState(null, '', `#${target}`);
    }

    closeMobileDrawer();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.addEventListener('click', (e) => {
    const navTrigger = e.target.closest('[data-nav]');
    if (navTrigger) {
      e.preventDefault();
      navigateTo(navTrigger.dataset.nav);
      return;
    }

    const storyTrigger = e.target.closest('[data-open-story]');
    if (storyTrigger) {
      openStoryModal(storyTrigger.dataset.openStory);
      return;
    }

    const archiveTrigger = e.target.closest('[data-open-archive]');
    if (archiveTrigger) {
      openArchiveModal(archiveTrigger.dataset.openArchive);
      return;
    }

    const registerTrigger = e.target.closest('[data-register-event]');
    if (registerTrigger) {
      openRegisterModal(registerTrigger.dataset.registerEvent);
      return;
    }

    const unregisterTrigger = e.target.closest('[data-unregister-event]');
    if (unregisterTrigger) {
      const eventId = unregisterTrigger.dataset.unregisterEvent;
      const regs = getRegistrations();
      delete regs[eventId];
      saveRegistrations(regs);
      updateMetrics();
      renderEvents();
      showToast('Registration canceled.');
      return;
    }

    const closeBtn = e.target.closest('[data-close-modal]');
    if (closeBtn) {
      closeModal(closeBtn.dataset.closeModal);
      return;
    }

    if (e.target.closest('[data-modal-to-events]')) {
      closeAllModals();
      navigateTo('events');
      return;
    }

    if (e.target.closest('[data-modal-to-contact]')) {
      closeAllModals();
      navigateTo('contact');
      return;
    }

    if (e.target.classList.contains('modal-backdrop')) {
      closeAllModals();
    }
  });

  window.addEventListener('hashchange', () => {
    if (!currentSession) return;
    const hash = window.location.hash.replace('#', '').toLowerCase();
    if (VALID_VIEWS.includes(hash)) {
      navigateTo(hash, false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
      closeMobileDrawer();
    }
  });

  // ---- Modals ----
  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('hidden');
  }

  function closeAllModals() {
    document.querySelectorAll('.modal-backdrop').forEach((el) => el.classList.add('hidden'));
  }

  function openStoryModal(storyId) {
    const story = window.HEZZI_DATA.stories.find((s) => s.id === storyId);
    if (!story) return;

    document.getElementById('storyModalImg').src = story.image;
    document.getElementById('storyModalImg').alt = story.alt;
    document.getElementById('storyModalEyebrow').textContent = `${story.chapter} · ${story.location} · ${story.date}`;
    document.getElementById('storyModalTitle').textContent = story.title;

    document.getElementById('storyModalStats').innerHTML = story.stats
      .map(
        (st) => `
        <div>
          <div class="modal-stat-val">${escapeHtml(st.value)}</div>
          <div class="modal-stat-lbl">${escapeHtml(st.label)}</div>
        </div>`
      )
      .join('');

    document.getElementById('storyModalBody').innerHTML = story.body
      .map((p) => `<p>${escapeHtml(p)}</p>`)
      .join('');

    document.getElementById('storyModalHighlights').innerHTML = story.highlights
      .map((h) => `<li>${escapeHtml(h)}</li>`)
      .join('');

    document.getElementById('storyModal').classList.remove('hidden');
  }

  function openArchiveModal(archiveId) {
    const item = window.HEZZI_DATA.archives.find((a) => a.id === archiveId);
    if (!item) return;

    document.getElementById('archiveModalImg').src = item.image;
    document.getElementById('archiveModalImg').alt = item.alt;
    document.getElementById('archiveModalCategory').textContent = item.category;
    document.getElementById('archiveModalYear').textContent = item.year;
    document.getElementById('archiveModalTitle').textContent = item.title;
    document.getElementById('archiveModalDetails').textContent = item.details;
    document.getElementById('archiveModalHighlights').innerHTML = item.highlights
      .map((h) => `<li>${escapeHtml(h)}</li>`)
      .join('');

    document.getElementById('archiveModal').classList.remove('hidden');
  }

  function openRegisterModal(eventId) {
    const ev = window.HEZZI_DATA.events.find((e) => e.id === eventId);
    if (!ev || !currentSession) return;

    document.getElementById('regEventId').value = ev.id;
    document.getElementById('registerModalTitle').textContent = ev.title;
    document.getElementById('registerModalMeta').textContent = `${ev.month} ${ev.day}, ${ev.year} · ${ev.time} · ${ev.location}`;
    document.getElementById('regName').value = currentSession.name;
    document.getElementById('regEmail').value = currentSession.email;
    document.getElementById('regNotes').value = '';
    document.getElementById('regDivision').innerHTML = ev.divisions
      .map((div) => `<option value="${escapeHtml(div)}">${escapeHtml(div)}</option>`)
      .join('');

    document.getElementById('registerModal').classList.remove('hidden');
  }

  document.getElementById('eventRegisterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const eventId = document.getElementById('regEventId').value;
    const division = document.getElementById('regDivision').value;
    const name = document.getElementById('regName').value.trim();
    const notes = document.getElementById('regNotes').value.trim();

    const regs = getRegistrations();
    regs[eventId] = {
      name,
      email: currentSession.email,
      division,
      notes,
      registeredAt: new Date().toISOString(),
    };
    saveRegistrations(regs);
    closeModal('registerModal');
    updateMetrics();
    renderEvents();
    showToast(`Confirmed spot (${division}). Saved to your dashboard.`);
  });

  // ---- Renderers ----
  function updateMetrics() {
    const regs = getRegistrations();
    const regCount = Object.keys(regs).length;
    document.getElementById('homeUpcomingCount').textContent = String(window.HEZZI_DATA.events.length);
    document.getElementById('homeRegisteredCount').textContent = String(regCount);
    document.getElementById('eventsRegisteredBadge').textContent = `${regCount} Registered`;
  }

  function renderHomeStories() {
    const grid = document.getElementById('homeStoriesGrid');
    grid.innerHTML = window.HEZZI_DATA.stories
      .map(
        (story) => `
      <article class="story-card">
        <div class="story-media">
          <img src="${escapeHtml(story.image)}" alt="${escapeHtml(story.alt)}">
          <span class="tag tag-dark story-media-tag">${escapeHtml(story.tag)}</span>
        </div>
        <div class="story-body">
          <div class="story-meta-row">
            <span>${escapeHtml(story.chapter)} · ${escapeHtml(story.location)}</span>
            <span>${escapeHtml(story.date)}</span>
          </div>
          <h3 class="story-title">${escapeHtml(story.title)}</h3>
          <p class="story-excerpt">${escapeHtml(story.excerpt)}</p>
          <div class="story-specs">
            ${story.stats
              .map(
                (st) => `
              <div>
                <div class="story-spec-val">${escapeHtml(st.value)}</div>
                <div class="story-spec-lbl">${escapeHtml(st.label)}</div>
              </div>`
              )
              .join('')}
          </div>
          <button type="button" class="btn btn-primary" data-open-story="${escapeHtml(story.id)}">
            Read Story Feature
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
          </button>
        </div>
      </article>`
      )
      .join('');
  }

  function renderWellnessPortal() {
    const roadmapList = document.getElementById('roadmapList');
    roadmapList.innerHTML = window.HEZZI_DATA.roadmap
      .map((step, i) => {
        const cls = step.status === 'done' ? 'is-done' : step.status === 'current' ? 'is-current' : '';
        const tagCls = step.status === 'done' ? 'tag-forest' : step.status === 'current' ? 'tag-yellow' : 'tag-gray';
        const marker = step.status === 'done' ? '✓' : `0${i + 1}`;
        return `
        <div class="roadmap-item ${cls}">
          <div class="roadmap-marker">${marker}</div>
          <div>
            <div class="roadmap-title">${escapeHtml(step.phase)} — ${escapeHtml(step.title)}</div>
            <div class="roadmap-desc">${escapeHtml(step.desc)}</div>
          </div>
          <span class="tag ${tagCls}">${escapeHtml(step.badge)}</span>
        </div>`;
      })
      .join('');

    const integrationsGrid = document.getElementById('integrationsGrid');
    integrationsGrid.innerHTML = window.HEZZI_DATA.integrations
      .map(
        (intg) => `
      <div class="integration-card">
        <div>
          <div class="integration-name">${escapeHtml(intg.name)}</div>
          <div class="integration-note">${escapeHtml(intg.note)}</div>
        </div>
        <span class="tag tag-gray">${escapeHtml(intg.status)}</span>
      </div>`
      )
      .join('');
  }

  function hydrateWaitlistState() {
    const saved = getWaitlist();
    const confirmBox = document.getElementById('waitlistConfirmation');
    const confirmText = document.getElementById('waitlistConfirmText');
    const btn = document.getElementById('waitlistSubmitBtn');

    if (saved && currentSession && saved.email === currentSession.email) {
      document.querySelectorAll('#wellnessWaitlistForm input[name="feature"]').forEach((cb) => {
        cb.checked = saved.features.includes(cb.value);
      });
      confirmText.textContent = `You're on the beta list with ${saved.email} (${saved.features.length} feature${saved.features.length === 1 ? '' : 's'} prioritized).`;
      confirmBox.classList.remove('hidden');
      btn.textContent = 'Update Preferences';
    } else {
      confirmBox.classList.add('hidden');
      btn.textContent = 'Request Early Access';
    }
  }

  document.getElementById('wellnessWaitlistForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if (!currentSession) return;
    const features = Array.from(document.querySelectorAll('#wellnessWaitlistForm input[name="feature"]:checked')).map(
      (cb) => cb.value
    );
    saveWaitlist({
      email: currentSession.email,
      features,
      updatedAt: new Date().toISOString(),
    });
    hydrateWaitlistState();
    showToast('Wellness Portal waitlist preferences saved.');
  });

  function renderEvents() {
    const container = document.getElementById('eventsList');
    const regs = getRegistrations();
    const query = activeEventSearch.trim().toLowerCase();

    const filtered = window.HEZZI_DATA.events.filter((ev) => {
      const isReg = Boolean(regs[ev.id]);
      const matchFilter =
        activeEventFilter === 'All' ||
        (activeEventFilter === 'Registered' ? isReg : ev.category === activeEventFilter);
      const matchSearch =
        !query ||
        ev.title.toLowerCase().includes(query) ||
        ev.location.toLowerCase().includes(query) ||
        ev.category.toLowerCase().includes(query) ||
        ev.description.toLowerCase().includes(query);
      return matchFilter && matchSearch;
    });

    if (!filtered.length) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>No matching events</h3>
          <p>${
            activeEventFilter === 'Registered'
              ? 'You have not registered for any events yet. Switch to All Events to reserve a spot.'
              : 'Try clearing your search or selecting another event category.'
          }</p>
        </div>`;
      return;
    }

    container.innerHTML = filtered
      .map((ev) => {
        const reg = regs[ev.id];
        return `
      <article class="event-card ${reg ? 'is-registered' : ''}">
        <div class="event-card-top">
          <div class="event-date-box">
            <span class="event-date-month">${escapeHtml(ev.month)}</span>
            <span class="event-date-day">${escapeHtml(ev.day)}</span>
          </div>
          <div class="event-info">
            <div class="event-tags">
              <span class="tag ${reg ? 'tag-forest' : 'tag-gray'}">${escapeHtml(ev.category)}</span>
              ${reg ? '<span class="tag tag-yellow">Registered</span>' : ''}
            </div>
            <h3 class="event-title">${escapeHtml(ev.title)}</h3>
            <div class="event-meta">${escapeHtml(ev.location)} · ${escapeHtml(ev.time)}</div>
          </div>
        </div>
        <p class="event-desc">${escapeHtml(ev.description)}</p>
        <div class="event-footer">
          <span class="event-spots">${reg ? `Division: ${escapeHtml(reg.division)}` : escapeHtml(ev.spotsLabel)}</span>
          <div style="display: flex; gap: 8px;">
            ${
              reg
                ? `<button type="button" class="btn btn-outline btn-sm" data-unregister-event="${escapeHtml(ev.id)}">Cancel RSVP</button>`
                : `<button type="button" class="btn btn-primary btn-sm" data-register-event="${escapeHtml(ev.id)}">Register Spot</button>`
            }
          </div>
        </div>
      </article>`;
      })
      .join('');
  }

  document.getElementById('eventFilterPills').addEventListener('click', (e) => {
    const pill = e.target.closest('[data-event-filter]');
    if (!pill) return;
    activeEventFilter = pill.dataset.eventFilter;
    document.querySelectorAll('#eventFilterPills .filter-pill').forEach((p) => p.classList.toggle('is-active', p === pill));
    renderEvents();
  });

  document.getElementById('eventSearchInput').addEventListener('input', (e) => {
    activeEventSearch = e.target.value;
    renderEvents();
  });

  function renderArchives() {
    const grid = document.getElementById('archivesGrid');
    const filtered = window.HEZZI_DATA.archives.filter(
      (item) => activeArchiveFilter === 'All' || item.category === activeArchiveFilter
    );

    grid.innerHTML = filtered
      .map(
        (item) => `
      <button type="button" class="archive-card" data-open-archive="${escapeHtml(item.id)}">
        <div class="archive-media">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.alt)}">
          <div class="archive-media-scrim"></div>
          <span class="tag tag-yellow archive-media-badge">${escapeHtml(item.category)}</span>
          <span class="archive-media-year">${escapeHtml(item.year)}</span>
        </div>
        <div class="archive-body">
          <h3 class="archive-title">${escapeHtml(item.title)}</h3>
          <p class="archive-desc">${escapeHtml(item.summary)}</p>
          <div class="archive-foot">
            <span>View Recap</span>
            <span>→</span>
          </div>
        </div>
      </button>`
      )
      .join('');
  }

  document.getElementById('archiveFilterPills').addEventListener('click', (e) => {
    const pill = e.target.closest('[data-archive-filter]');
    if (!pill) return;
    activeArchiveFilter = pill.dataset.archiveFilter;
    document.querySelectorAll('#archiveFilterPills .filter-pill').forEach((p) => p.classList.toggle('is-active', p === pill));
    renderArchives();
  });

  function renderFaqs() {
    const list = document.getElementById('faqList');
    list.innerHTML = window.HEZZI_DATA.faqs
      .map(
        (faq, idx) => `
      <div class="faq-item ${idx === 0 ? 'is-open' : ''}">
        <button type="button" class="faq-trigger" aria-expanded="${idx === 0 ? 'true' : 'false'}">
          <span>${escapeHtml(faq.q)}</span>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <div class="faq-body">${escapeHtml(faq.a)}</div>
      </div>`
      )
      .join('');

    list.addEventListener('click', (e) => {
      const trigger = e.target.closest('.faq-trigger');
      if (!trigger) return;
      const item = trigger.closest('.faq-item');
      const isOpen = item.classList.toggle('is-open');
      trigger.setAttribute('aria-expanded', String(isOpen));
    });
  }

  // Contact Form Handler
  document.getElementById('contactForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('contactName').value.trim();
    const email = document.getElementById('contactEmail').value.trim();
    const topic = document.getElementById('contactTopic').value;
    const message = document.getElementById('contactMessage').value.trim();

    const subject = encodeURIComponent(`[HEZZI Portal] ${topic} — ${name}`);
    const body = encodeURIComponent(`From: ${name} (${email})\nTopic: ${topic}\n\n${message}`);
    const mailtoUrl = `mailto:info@hezziclub.com?subject=${subject}&body=${body}`;

    document.getElementById('contactDirectMailLink').href = mailtoUrl;
    document.getElementById('contactMailtoFallback').href = mailtoUrl;
    document.getElementById('contactSuccessBox').classList.remove('hidden');
    showToast('Inquiry prepared for info@hezziclub.com');
  });

  // ---- Bootstrap ----
  function init() {
    renderHomeStories();
    renderWellnessPortal();
    renderEvents();
    renderArchives();
    renderFaqs();
    setupGoogleSignIn();

    const existing = HezziAuth.getSession();
    if (existing) {
      enterDashboard(existing);
    } else {
      showSignInGate();
    }
  }

  init();
})();
