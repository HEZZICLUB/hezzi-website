/**
 * HEZZI CLUB Member Dashboard — Application Controller
 */

(() => {
  const VALID_VIEWS = ['home', 'wellness', 'events', 'archives', 'about', 'contact'];
  const REGISTRATIONS_KEY = 'hezzi_event_registrations_v1';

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

  // ---- Clerk Auth UI Handling ----
  const authScreen = document.getElementById('authScreen');
  const appShell = document.getElementById('appShell');
  const authErrorBox = document.getElementById('authErrorBox');
  const authErrorText = document.getElementById('authErrorText');
  const tabSignIn = document.getElementById('tabSignIn');
  const tabSignUp = document.getElementById('tabSignUp');
  const clerkLoadingState = document.getElementById('clerkLoadingState');
  const clerkSignInMount = document.getElementById('clerkSignInMount');
  const clerkSignUpMount = document.getElementById('clerkSignUpMount');
  const clerkUserButton = document.getElementById('clerkUserButton');
  const mobileClerkUserButton = document.getElementById('mobileClerkUserButton');

  let desiredAuthTab = 'signin';

  function showAuthError(msg) {
    authErrorText.textContent = msg;
    authErrorBox.classList.remove('hidden');
    clerkLoadingState.classList.add('hidden');
  }

  function clearAuthError() {
    authErrorBox.classList.add('hidden');
    authErrorText.textContent = '';
  }

  function setAuthTab(mode) {
    desiredAuthTab = mode === 'signup' ? 'signup' : 'signin';
    const isSignUp = desiredAuthTab === 'signup';
    tabSignIn.classList.toggle('is-active', !isSignUp);
    tabSignUp.classList.toggle('is-active', isSignUp);
    tabSignIn.setAttribute('aria-selected', String(!isSignUp));
    tabSignUp.setAttribute('aria-selected', String(isSignUp));

    if (HezziAuth.isLive()) {
      HezziAuth.mountAuthView(desiredAuthTab, clerkSignInMount, clerkSignUpMount);
    }
  }

  function syncSessionProfile(session) {
    currentSession = session;
    document.getElementById('mobileUserEmail').textContent = session.email || session.name;
    document.getElementById('homeWelcomeName').textContent = session.name;

    const contactEmail = document.getElementById('contactEmail');
    const contactName = document.getElementById('contactName');
    const newsletterEmail = document.getElementById('newsletterEmail');
    if (contactEmail && !contactEmail.value) contactEmail.value = session.email;
    if (contactName && !contactName.value) contactName.value = session.name;
    if (newsletterEmail && !newsletterEmail.value && session.email) newsletterEmail.value = session.email;
    renderWellnessBirthday(session);
  }

  function enterDashboard(session) {
    // Background Clerk token refreshes and tab-focus polls re-emit the active user.
    // Update profile fields in place without closing open stories or resetting scroll.
    const isSameUser = Boolean(currentSession && session && currentSession.id === session.id);
    if (isSameUser) {
      syncSessionProfile(session);
      return;
    }

    syncSessionProfile(session);
    HezziAuth.unmountAuthViews(clerkSignInMount, clerkSignUpMount);
    authScreen.classList.add('hidden');
    appShell.classList.remove('hidden');
    closeAllModals();

    HezziAuth.mountUserButtons(clerkUserButton, mobileClerkUserButton);

    updateMetrics();
    renderEvents();

    const hashView = window.location.hash.replace('#', '').toLowerCase();
    navigateTo(VALID_VIEWS.includes(hashView) ? hashView : 'home', false);

    if (!session.birthday && !hasSkippedBirthday(session.id)) {
      openBirthdayModal(true);
    }
  }

  function showSignInGate() {
    currentSession = null;
    wellnessDapsData = [];
    wellnessDapsLoaded = false;
    wellnessDapsLastError = '';
    wellnessDapsNeedsScriptUpdate = false;
    appShell.classList.add('hidden');
    authScreen.classList.remove('hidden');
    closeAllModals();
    setAuthTab(desiredAuthTab);
  }

  async function bootstrapClerk() {
    clearAuthError();
    clerkLoadingState.classList.remove('hidden');
    clerkSignInMount.classList.add('hidden');
    clerkSignUpMount.classList.add('hidden');

    try {
      const initialSession = await HezziAuth.init((nextSession) => {
        if (nextSession) {
          enterDashboard(nextSession);
        } else {
          showSignInGate();
        }
      });

      clerkLoadingState.classList.add('hidden');
      if (initialSession) {
        enterDashboard(initialSession);
      } else {
        showSignInGate();
      }
    } catch (err) {
      console.error('Clerk initialization failed:', err);
      showAuthError(
        'Could not load Clerk sign-in right now. Check your connection or ad-blocker, then retry.'
      );
    }
  }

  tabSignIn.addEventListener('click', () => setAuthTab('signin'));
  tabSignUp.addEventListener('click', () => setAuthTab('signup'));
  document.getElementById('retryClerkBtn').addEventListener('click', () => bootstrapClerk());

  document.getElementById('signOutBtn').addEventListener('click', async () => {
    try {
      await HezziAuth.signOut();
      showToast('Signed out of HEZZI CLUB.');
    } catch {
      showToast('Could not sign out. Please refresh and try again.');
    }
  });

  document.getElementById('mobileSignOutBtn').addEventListener('click', async () => {
    closeMobileDrawer();
    try {
      await HezziAuth.signOut();
      showToast('Signed out of HEZZI CLUB.');
    } catch {
      showToast('Could not sign out. Please refresh and try again.');
    }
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

  function pauseEventHighlightVideos() {
    document.querySelectorAll('#view-events .event-highlights-embed iframe').forEach((frame) => {
      try {
        frame.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'pauseVideo', args: '' }),
          'https://www.youtube.com'
        );
      } catch {
        // Ignore cross-origin postMessage errors before iframe finishes loading
      }
    });
  }

  function navigateTo(view, updateHash = true) {
    const target = VALID_VIEWS.includes(view) ? view : 'home';
    if (target !== 'events') {
      pauseEventHighlightVideos();
    }
    document.querySelectorAll('.page-view').forEach((el) => el.classList.add('hidden'));
    const viewEl = document.getElementById(`view-${target}`);
    if (viewEl) viewEl.classList.remove('hidden');

    document.querySelectorAll('.nav-tab, .mobile-nav-tab').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.nav === target);
    });

    if (updateHash && window.location.hash !== `#${target}`) {
      history.pushState(null, '', `#${target}`);
    }

    if (target === 'wellness') {
      loadWellnessDaps();
    }

    closeMobileDrawer();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  let backdropMouseDownTarget = null;
  document.addEventListener('mousedown', (e) => {
    backdropMouseDownTarget = e.target.classList.contains('modal-backdrop') ? e.target : null;
  });

  document.addEventListener('click', (e) => {
    const navTrigger = e.target.closest('[data-nav]');
    if (navTrigger) {
      e.preventDefault();
      closeAllModals();
      navigateTo(navTrigger.dataset.nav);
      return;
    }

    const storyTrigger = e.target.closest('[data-open-story]');
    if (storyTrigger) {
      openStoryModal(storyTrigger.dataset.openStory);
      return;
    }

    const submitStoryTrigger = e.target.closest('[data-open-submit-story]');
    if (submitStoryTrigger) {
      openSubmitStoryModal(submitStoryTrigger.dataset.openSubmitStory || '');
      return;
    }

    const archiveTrigger = e.target.closest('[data-open-archive]');
    if (archiveTrigger) {
      openArchiveModal(archiveTrigger.dataset.openArchive);
      return;
    }

    const registerTrigger = e.target.closest('[data-register-event]');
    if (registerTrigger) {
      openRegisterModal(registerTrigger.dataset.registerEvent, registerTrigger.dataset.registerDate || '');
      return;
    }

    const unregisterTrigger = e.target.closest('[data-unregister-event]');
    if (unregisterTrigger) {
      const regKey = unregisterTrigger.dataset.unregisterEvent;
      const regs = getRegistrations();
      delete regs[regKey];
      saveRegistrations(regs);
      updateMetrics();
      renderEvents();
      showToast('Drop-in request removed.');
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

    if (e.target.classList.contains('modal-backdrop') && backdropMouseDownTarget === e.target) {
      closeModal(e.target.id);
    }
    backdropMouseDownTarget = null;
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
      const flagModal = document.getElementById('flagModal');
      if (flagModal && !flagModal.classList.contains('hidden')) {
        closeModal('flagModal');
        return;
      }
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

  function findArticle(id) {
    return (
      window.HEZZI_DATA.stories.find((s) => s.id === id) ||
      (window.HEZZI_DATA.guides || []).find((g) => g.id === id) ||
      null
    );
  }

  function renderGuideCard(guide) {
    const isStory = (window.HEZZI_DATA.stories || []).some((s) => s.id === guide.id);
    const ctaText = isStory ? 'Read Story →' : 'Read Guide →';
    return `
      <button type="button" class="guide-card" data-open-story="${escapeHtml(guide.id)}">
        <div class="guide-media">
          <img src="${escapeHtml(guide.image)}" alt="${escapeHtml(guide.alt)}" style="object-position: ${escapeHtml(guide.imagePosition || 'center center')};">
          <span class="tag tag-yellow guide-media-tag">${escapeHtml(guide.tag)}</span>
        </div>
        <div class="guide-body">
          <div class="guide-meta">
            <span class="guide-meta-primary">${escapeHtml(guide.date)}</span>
            <span class="read-time-line">${escapeHtml(guide.readTime || '3 min read')}</span>
          </div>
          <h3 class="guide-title">${escapeHtml(guide.title)}</h3>
          <p class="guide-excerpt">${escapeHtml(guide.excerpt)}</p>
          <span class="guide-cta">${escapeHtml(ctaText)}</span>
        </div>
      </button>`;
  }

  function isStravaUrl(url) {
    if (!url) return false;
    try {
      const host = new URL(url).hostname.toLowerCase();
      return host === 'strava.com' || host.endsWith('.strava.com') || host === 'strava.app.link';
    } catch {
      return /strava\.(com|app\.link)/i.test(url);
    }
  }

  function renderActionLink(link) {
    if (link.soon) {
      return `<span class="mag-cta-btn mag-cta-btn--soon">${escapeHtml(link.label)}</span>`;
    }
    const baseCls = link.primary ? 'mag-cta-btn mag-cta-btn--primary' : 'mag-cta-btn';
    if (link.storyId) {
      return `<button type="button" class="${baseCls}" data-open-story="${escapeHtml(link.storyId)}">${escapeHtml(link.label)}</button>`;
    }
    if (link.nav) {
      return `<button type="button" class="${baseCls}" data-nav="${escapeHtml(link.nav)}">${escapeHtml(link.label)}</button>`;
    }
    if (link.url) {
      const cls = isStravaUrl(link.url) ? `${baseCls} strava-link` : baseCls;
      return `<a href="${escapeHtml(link.url)}" target="_blank" rel="noopener noreferrer" class="${cls}">${escapeHtml(link.label)}</a>`;
    }
    return '';
  }

  function renderMagazineSections(article) {
    if (Array.isArray(article.sections) && article.sections.length) {
      return article.sections
        .map((sec) => {
          if (sec.hidden) return '';
          if (sec.type === 'disclosure') {
            return `<div class="mag-disclosure"><strong>${escapeHtml(sec.label || 'Disclosure')}</strong>${escapeHtml(sec.text)}</div>`;
          }
          if (sec.type === 'heading') {
            return `<h3 class="mag-subhead">${escapeHtml(sec.text)}</h3>`;
          }
          if (sec.type === 'prose') {
            const cls = sec.dropCap ? 'mag-prose mag-prose--dropcap' : 'mag-prose';
            return `<div class="${cls}">${sec.paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>`;
          }
          if (sec.type === 'quote') {
            return `
              <figure class="mag-pullquote">
                <blockquote>“${escapeHtml(sec.text)}”</blockquote>
                ${sec.caption ? `<figcaption>${escapeHtml(sec.caption)}</figcaption>` : ''}
              </figure>`;
          }
          if (sec.type === 'callout') {
            const actions = (sec.links || [])
              .map((l) => {
                if (l.storyId) {
                  return `<button type="button" class="btn btn-outline btn-sm" data-open-story="${escapeHtml(l.storyId)}">${escapeHtml(l.label)}</button>`;
                }
                if (l.nav) {
                  return `<button type="button" class="btn btn-outline btn-sm" data-nav="${escapeHtml(l.nav)}">${escapeHtml(l.label)}</button>`;
                }
                if (l.url) {
                  const cls = isStravaUrl(l.url) ? 'btn btn-outline btn-sm strava-link' : 'btn btn-outline btn-sm';
                  return `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="${cls}">${escapeHtml(l.label)}</a>`;
                }
                return '';
              })
              .join('');
            return `
              <div class="mag-callout">
                ${sec.text ? `<div class="mag-callout-text">${escapeHtml(sec.text)}</div>` : ''}
                ${actions ? `<div class="mag-callout-actions">${actions}</div>` : ''}
              </div>`;
          }
          if (sec.type === 'gearList') {
            return `
              <div class="mag-gear-list">
                ${(sec.items || [])
                  .map(
                    (g) => `
                  <div class="mag-gear-item">
                    <div class="mag-gear-head">
                      <span class="mag-gear-cat">${escapeHtml(g.category)}</span>
                      ${g.retailer ? `<span class="mag-gear-retailer">${escapeHtml(g.retailer)}</span>` : ''}
                    </div>
                    <div class="mag-gear-title">${escapeHtml(g.name)}</div>
                    <p class="mag-gear-desc">${escapeHtml(g.description)}</p>
                  </div>`
                  )
                  .join('')}
              </div>`;
          }
          if (sec.type === 'ctaLinks') {
            return `
              <div class="mag-cta-block">
                ${sec.heading ? `<div class="mag-cta-heading">${escapeHtml(sec.heading)}</div>` : ''}
                ${sec.copy ? `<p class="mag-cta-copy">${escapeHtml(sec.copy)}</p>` : ''}
                <div class="mag-cta-links">${(sec.links || []).map(renderActionLink).join('')}</div>
              </div>`;
          }
          if (sec.type === 'figure') {
            return `
              <figure class="mag-figure">
                <img src="${escapeHtml(sec.src)}" alt="${escapeHtml(sec.alt)}" style="object-position: ${escapeHtml(sec.position || 'center center')};">
                ${sec.caption ? `<figcaption>${escapeHtml(sec.caption)}</figcaption>` : ''}
              </figure>`;
          }
          if (sec.type === 'diptych') {
            return `
              <div class="mag-diptych">
                ${sec.items
                  .map(
                    (it) => `
                  <figure>
                    <img src="${escapeHtml(it.src)}" alt="${escapeHtml(it.alt)}" style="object-position: ${escapeHtml(it.position || 'center center')};">
                    ${it.caption ? `<figcaption>${escapeHtml(it.caption)}</figcaption>` : ''}
                  </figure>`
                  )
                  .join('')}
              </div>`;
          }
          return '';
        })
        .join('');
    }
    // Fallback for concise stories using plain body paragraphs
    return `<div class="mag-prose mag-prose--dropcap">${(article.body || []).map((p) => `<p>${escapeHtml(p)}</p>`).join('')}</div>`;
  }

  function updateReadingProgress() {
    const scroller = document.getElementById('storyModalScroll');
    const bar = document.getElementById('magProgressFill');
    if (!scroller || !bar) return;
    const maxScroll = scroller.scrollHeight - scroller.clientHeight;
    const pct = maxScroll > 0 ? Math.min(100, Math.max(0, (scroller.scrollTop / maxScroll) * 100)) : 0;
    bar.style.width = `${pct.toFixed(1)}%`;
  }

  document.getElementById('storyModalScroll')?.addEventListener('scroll', updateReadingProgress);

  function openStoryModal(storyId) {
    const article = findArticle(storyId);
    if (!article) return;

    const storyImg = document.getElementById('storyModalImg');
    storyImg.src = article.image;
    storyImg.alt = article.alt;
    storyImg.style.objectPosition = article.heroPosition || article.imagePosition || 'center center';

    document.getElementById('storyModalTag').textContent = article.tag || 'Field Story';
    document.getElementById('storyModalTitle').textContent = article.title;
    document.getElementById('storyModalDeck').textContent = article.deck || article.excerpt || '';
    document.getElementById('storyModalByline').textContent = article.byline || 'HEZZI Field Journal';
    const metaParts = [article.location, article.date].filter(Boolean).join(' · ');
    const readTimeHtml = article.readTime
      ? `<span class="read-time-line">${escapeHtml(article.readTime)}</span>`
      : '';
    document.getElementById('storyModalMeta').innerHTML = `${
      metaParts ? `<span class="mag-meta-primary">${escapeHtml(metaParts)}</span>` : ''
    }${readTimeHtml}`;

    const backBtn = document.getElementById('storyModalBackBtn');
    if (article.parentStoryId) {
      backBtn.classList.remove('hidden');
      backBtn.onclick = () => openStoryModal(article.parentStoryId);
    } else {
      backBtn.classList.add('hidden');
      backBtn.onclick = null;
    }

    const statsRow = document.getElementById('storyModalStats');
    const statsList = article.stats || [];
    statsRow.classList.toggle('modal-stats-row--4', statsList.length === 4);
    statsRow.innerHTML = statsList
      .map(
        (st) => `
        <div>
          <div class="modal-stat-val">${escapeHtml(st.value)}</div>
          <div class="modal-stat-lbl">${escapeHtml(st.label)}</div>
        </div>`
      )
      .join('');

    document.getElementById('storyModalBody').innerHTML = renderMagazineSections(article);

    document.getElementById('storyModalHighlights').innerHTML = (article.highlights || [])
      .map((h) => `<li>${escapeHtml(h)}</li>`)
      .join('');

    const stravaLink = document.getElementById('storyModalStravaLink');
    if (article.stravaUrl) {
      stravaLink.href = article.stravaUrl;
      stravaLink.textContent = article.stravaLabel || 'View on Strava';
      stravaLink.classList.remove('hidden');
    } else {
      stravaLink.classList.add('hidden');
    }

    const relatedWrap = document.getElementById('storyModalRelated');
    const relatedGrid = document.getElementById('storyModalRelatedGrid');
    const relatedTitle = document.getElementById('storyModalRelatedTitle');
    if (relatedTitle) {
      relatedTitle.textContent = article.relatedHeading || 'Keep Reading — Field Guides';
    }
    let relatedIds = [];
    if (Array.isArray(article.relatedGuides) && article.relatedGuides.length) {
      relatedIds = article.relatedGuides;
    } else if (article.parentStoryId) {
      relatedIds = (window.HEZZI_DATA.guides || []).filter((g) => g.id !== article.id).map((g) => g.id);
    }
    const relatedGuides = relatedIds.map((id) => findArticle(id)).filter(Boolean);
    if (relatedGuides.length) {
      relatedGrid.innerHTML = relatedGuides.map(renderGuideCard).join('');
      relatedWrap.classList.remove('hidden');
    } else {
      relatedGrid.innerHTML = '';
      relatedWrap.classList.add('hidden');
    }

    closeModal('archiveModal');
    document.getElementById('storyModal').classList.remove('hidden');
    const scroller = document.getElementById('storyModalScroll');
    if (scroller) scroller.scrollTop = 0;
    updateReadingProgress();
    loadStoryCommunity(article.id, article.title, article.authorName || article.byline || 'HEZZI CLUB');
  }

  function openArchiveModal(archiveId) {
    const item = window.HEZZI_DATA.archives.find((a) => a.id === archiveId);
    if (!item) return;

    const archiveImg = document.getElementById('archiveModalImg');
    if (item.image) {
      archiveImg.src = item.image;
      archiveImg.alt = item.alt || item.title;
      archiveImg.style.objectPosition = item.imagePosition || 'center center';
      archiveImg.classList.remove('hidden');
    } else {
      archiveImg.src = '';
      archiveImg.alt = '';
      archiveImg.classList.add('hidden');
    }
    document.getElementById('archiveModalCategory').textContent = item.category;
    document.getElementById('archiveModalYear').textContent = item.year;
    document.getElementById('archiveModalTitle').textContent = item.title;
    document.getElementById('archiveModalDetails').textContent = item.details;
    document.getElementById('archiveModalHighlights').innerHTML = (item.highlights || [])
      .map((h) => `<li>${escapeHtml(h)}</li>`)
      .join('');

    const storyBtn = document.getElementById('archiveModalStoryBtn');
    if (storyBtn) {
      if (item.storyId) {
        storyBtn.dataset.openStory = item.storyId;
        storyBtn.classList.remove('hidden');
      } else {
        storyBtn.dataset.openStory = '';
        storyBtn.classList.add('hidden');
      }
    }

    const submitBtn = document.getElementById('archiveModalSubmitBtn');
    if (submitBtn) {
      submitBtn.dataset.openSubmitStory = item.title;
    }

    document.getElementById('archiveModal').classList.remove('hidden');
  }

  let lastDropInCopyText = '';

  function getTodayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseIsoDate(iso) {
    const [y, m, d] = String(iso || '').split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
  }

  function formatLongDate(iso) {
    return parseIsoDate(iso).toLocaleDateString('en-CA', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  function formatShortDate(iso) {
    return parseIsoDate(iso).toLocaleDateString('en-CA', {
      month: 'short',
      day: 'numeric',
    });
  }

  function formatMonthLabel(ym) {
    const [y, m] = ym.split('-').map(Number);
    return new Date(y, (m || 1) - 1, 1).toLocaleDateString('en-CA', {
      month: 'long',
      year: 'numeric',
    });
  }

  function getUpcomingDates(ev) {
    const today = getTodayIso();
    return (ev.schedule || []).filter((d) => d >= today);
  }

  function getEventRequests(regs, eventId) {
    return Object.entries(regs || {})
      .filter(([key, val]) => val && (val.eventId === eventId || key.startsWith(`${eventId}__`)))
      .map(([key, val]) => ({ key, ...val }))
      .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  }

  function openRegisterModal(eventId, preselectedDate = '') {
    const ev = window.HEZZI_DATA.events.find((e) => e.id === eventId);
    if (!ev || !currentSession) return;

    const upcoming = getUpcomingDates(ev);
    const selectableDates = upcoming.length ? upcoming : ev.schedule || [];

    document.getElementById('regEventId').value = ev.id;
    document.getElementById('registerModalTitle').textContent = ev.title;
    const modalMetaEl = document.getElementById('registerModalMeta');
    if (ev.mapsUrl) {
      modalMetaEl.innerHTML = `${escapeHtml(ev.time)} · <a class="event-map-link" href="${escapeHtml(ev.mapsUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ev.address)} ↗</a>`;
    } else {
      modalMetaEl.textContent = `${ev.time} · ${ev.address}`;
    }
    document.getElementById('regName').value = currentSession.name || '';
    document.getElementById('regEmail').value = currentSession.email || '';
    document.getElementById('regPhone').value = '';
    document.getElementById('regNotes').value = '';

    const selectEl = document.getElementById('regDivision');
    if (selectableDates.length) {
      selectEl.innerHTML = selectableDates
        .map((iso) => {
          const selected = iso === preselectedDate ? ' selected' : '';
          return `<option value="${escapeHtml(iso)}"${selected}>${escapeHtml(formatLongDate(iso))} · ${escapeHtml(ev.time.split('·')[1]?.trim() || '8:15 PM – 10:15 PM')}</option>`;
        })
        .join('');
    } else {
      selectEl.innerHTML = '<option value="">Next available date (confirm by email)</option>';
    }

    document.getElementById('eventRegisterForm').classList.remove('hidden');
    document.getElementById('dropInSuccessBox').classList.add('hidden');
    document.getElementById('dropInErrorBox')?.classList.add('hidden');
    document.getElementById('registerModal').classList.remove('hidden');
  }

  // ---- Direct Email Delivery (/api/send -> Resend -> info@hezziclub.com) ----
  const EMAIL_API_ENDPOINT = '/api/send';
  const MAX_STORY_PHOTO_BYTES = 3 * 1024 * 1024; // 3 MB raw (safe under Vercel 4.5 MB limit)

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Could not read the selected image file.'));
      reader.readAsDataURL(file);
    });
  }

  async function sendViaEmailApi({ type, subject, replyTo, fields }, file = null) {
    const payload = {
      type,
      subject,
      replyTo,
      fields,
      _honey: '',
    };

    if (file) {
      const contentBase64 = await readFileAsBase64(file);
      payload.attachment = {
        filename: file.name,
        contentBase64,
        contentType: file.type || 'application/octet-stream',
      };
    }

    const res = await fetch(EMAIL_API_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok || !data?.ok) {
      const err = new Error(data?.error || `Email service returned status ${res.status}.`);
      err.code = data?.code || '';
      throw err;
    }
    return data;
  }

  document.getElementById('eventRegisterForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const eventId = document.getElementById('regEventId').value;
    const ev = window.HEZZI_DATA.events.find((item) => item.id === eventId);
    if (!ev) return;

    const selectedDate = document.getElementById('regDivision').value;
    const dateLabel = selectedDate ? formatLongDate(selectedDate) : 'TBD (confirm by email)';
    const name = document.getElementById('regName').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const phone = document.getElementById('regPhone').value.trim();
    const notes = document.getElementById('regNotes').value.trim();

    const subjectText = `[HEZZI Drop-In] ${dateLabel} — ${ev.venue} ($${ev.fee || 13}) — ${name}`;
    const bodyLines = [
      'Hi HEZZI CLUB,',
      '',
      `I would like to request a $${ev.fee || 13} drop-in spot for the following basketball run:`,
      '',
      `Run: ${ev.title}`,
      `Date: ${dateLabel}`,
      `Time: ${ev.time} (${ev.duration || '2 hours'})`,
      `Gym: ${ev.venue} — ${ev.gymSpace}`,
      `Address: ${ev.address}`,
      `Drop-In Fee: $${ev.fee || 13}`,
      '',
      `Name: ${name}`,
      `Email: ${email}`,
      phone ? `Phone: ${phone}` : null,
      notes ? `Notes: ${notes}` : null,
      '',
      'Please confirm spot availability and e-transfer/payment details. Thanks!',
    ].filter((line) => line !== null);
    const bodyText = bodyLines.join('\n');

    lastDropInCopyText = `To: info@hezziclub.com\nSubject: ${subjectText}\n\n${bodyText}`;
    const mailtoFallback = `mailto:info@hezziclub.com?subject=${encodeURIComponent(subjectText)}&body=${encodeURIComponent(bodyText)}`;
    document.getElementById('dropInMailFallback').href = mailtoFallback;

    const errBox = document.getElementById('dropInErrorBox');
    const errText = document.getElementById('dropInErrorText');
    const submitBtn = document.getElementById('dropInSubmitBtn');
    errBox.classList.add('hidden');
    const origText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
      await sendViaEmailApi({
        type: 'dropin',
        subject: subjectText,
        replyTo: email,
        fields: {
          Run: ev.title,
          Date: dateLabel,
          Time: `${ev.time} (${ev.duration || '2 hours'})`,
          Gym: `${ev.venue} — ${ev.gymSpace}`,
          Address: ev.address,
          Fee: `$${ev.fee || 13}`,
          Name: name,
          Email: email,
          Phone: phone || 'Not provided',
          Notes: notes || 'None',
        },
      });

      const regKey = `${eventId}__${selectedDate || 'tbd'}`;
      const regs = getRegistrations();
      regs[regKey] = {
        eventId,
        date: selectedDate,
        dateLabel,
        name,
        email,
        phone,
        fee: `$${ev.fee || 13}`,
        division: `${dateLabel} ($${ev.fee || 13} Drop-In)`,
        notes,
        registeredAt: new Date().toISOString(),
      };
      saveRegistrations(regs);

      document.getElementById('dropInSuccessText').innerHTML =
        `<strong>Drop-in request sent!</strong> Your request for <strong>${escapeHtml(dateLabel)}</strong> went straight to <code>info@hezziclub.com</code>. We’ll reply to <strong>${escapeHtml(email)}</strong> with confirmation and $${escapeHtml(ev.fee || 13)} payment details.`;
      document.getElementById('eventRegisterForm').classList.add('hidden');
      document.getElementById('dropInSuccessBox').classList.remove('hidden');

      updateMetrics();
      renderEvents();
      showToast(`Drop-in request sent for ${dateLabel}!`);
    } catch (err) {
      console.error('Drop-in email failed:', err);
      errText.textContent = err?.message || 'Could not send your drop-in request right now. Please try again or use the email app link below.';
      errBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  document.getElementById('dropInCopyBtn')?.addEventListener('click', async () => {
    if (!lastDropInCopyText) return;
    try {
      await navigator.clipboard.writeText(lastDropInCopyText);
      showToast('Drop-in request details copied.');
    } catch {
      showToast('Could not copy automatically.');
    }
  });

  document.getElementById('dropInResetBtn')?.addEventListener('click', () => {
    document.getElementById('dropInSuccessBox').classList.add('hidden');
    document.getElementById('dropInErrorBox')?.classList.add('hidden');
    document.getElementById('eventRegisterForm').classList.remove('hidden');
  });

  // ---- Submit Your Story Modal ----
  const STORY_SUBMISSIONS_KEY = 'hezzi_story_submissions_v1';
  let storyPhotoPreviewUrl = null;
  let selectedStoryPhotoName = '';
  let selectedStoryPhotoFile = null;

  function clearStoryPhotoPreview() {
    if (storyPhotoPreviewUrl) {
      URL.revokeObjectURL(storyPhotoPreviewUrl);
      storyPhotoPreviewUrl = null;
    }
    selectedStoryPhotoName = '';
    selectedStoryPhotoFile = null;
    const input = document.getElementById('storySubmitPhoto');
    if (input) input.value = '';
    document.getElementById('storyPhotoPreviewWrap')?.classList.add('hidden');
    const previewImg = document.getElementById('storyPhotoPreviewImg');
    if (previewImg) previewImg.src = '';
    const labelText = document.getElementById('storyPhotoLabelText');
    if (labelText) labelText.textContent = 'Choose a photo from your device';
  }

  function openSubmitStoryModal(prefillTitle = '') {
    closeModal('archiveModal');
    const nameInput = document.getElementById('storySubmitName');
    const emailInput = document.getElementById('storySubmitEmail');
    const titleInput = document.getElementById('storySubmitTitle');
    if (currentSession) {
      nameInput.value = currentSession.name || '';
      emailInput.value = currentSession.email || '';
    }
    if (titleInput && prefillTitle) {
      titleInput.value = prefillTitle;
    }
    document.getElementById('submitStoryForm')?.classList.remove('hidden');
    document.getElementById('storySubmitSuccessBox').classList.add('hidden');
    document.getElementById('storySubmitErrorBox')?.classList.add('hidden');
    document.getElementById('submitStoryModal').classList.remove('hidden');
  }

  document.getElementById('storySubmitPhoto')?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) {
      clearStoryPhotoPreview();
      return;
    }
    if (file.size > MAX_STORY_PHOTO_BYTES) {
      clearStoryPhotoPreview();
      const errBox = document.getElementById('storySubmitErrorBox');
      const errText = document.getElementById('storySubmitErrorText');
      if (errText) errText.textContent = 'Please choose a photo smaller than 3 MB.';
      if (errBox) errBox.classList.remove('hidden');
      return;
    }
    document.getElementById('storySubmitErrorBox')?.classList.add('hidden');
    if (storyPhotoPreviewUrl) {
      URL.revokeObjectURL(storyPhotoPreviewUrl);
    }
    storyPhotoPreviewUrl = URL.createObjectURL(file);
    selectedStoryPhotoName = file.name;
    selectedStoryPhotoFile = file;
    document.getElementById('storyPhotoPreviewImg').src = storyPhotoPreviewUrl;
    document.getElementById('storyPhotoPreviewName').textContent = file.name;
    document.getElementById('storyPhotoPreviewWrap').classList.remove('hidden');
    document.getElementById('storyPhotoLabelText').textContent = 'Change selected photo';
  });

  document.getElementById('storyPhotoClearBtn')?.addEventListener('click', clearStoryPhotoPreview);

  document.getElementById('storySubmitResetBtn')?.addEventListener('click', () => {
    document.getElementById('storySubmitSuccessBox')?.classList.add('hidden');
    document.getElementById('storySubmitErrorBox')?.classList.add('hidden');
    document.getElementById('submitStoryForm')?.classList.remove('hidden');
  });

  document.getElementById('submitStoryForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('storySubmitName').value.trim();
    const email = document.getElementById('storySubmitEmail').value.trim();
    const title = document.getElementById('storySubmitTitle').value.trim();
    const story = document.getElementById('storySubmitBody').value.trim();
    const photoNote = selectedStoryPhotoName ? `\nPhoto to attach: ${selectedStoryPhotoName}` : '';

    const subjectText = `[HEZZI Story] ${title} — ${name}`;
    const bodyText = `Name: ${name}\nEmail: ${email}\nTitle / Activity: ${title}${photoNote}\n\n${story}`;
    document.getElementById('storySubmitMailFallback').href =
      `mailto:info@hezziclub.com?subject=${encodeURIComponent(subjectText)}&body=${encodeURIComponent(bodyText)}`;

    const errBox = document.getElementById('storySubmitErrorBox');
    const errText = document.getElementById('storySubmitErrorText');
    const submitBtn = document.getElementById('storySubmitBtn');
    errBox.classList.add('hidden');
    const origText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
      await sendViaEmailApi(
        {
          type: 'story',
          subject: subjectText,
          replyTo: email,
          fields: {
            Name: name,
            Email: email,
            Title: title,
            Story: story,
          },
        },
        selectedStoryPhotoFile
      );

      try {
        const existing = JSON.parse(localStorage.getItem(STORY_SUBMISSIONS_KEY) || '[]');
        existing.unshift({
          name,
          email,
          title,
          story,
          photoName: selectedStoryPhotoName || null,
          submittedAt: new Date().toISOString(),
        });
        localStorage.setItem(STORY_SUBMISSIONS_KEY, JSON.stringify(existing.slice(0, 20)));
      } catch {
        // Non-blocking local backup
      }

      const attachedMsg = selectedStoryPhotoName
        ? ` (including <strong>${escapeHtml(selectedStoryPhotoName)}</strong>)`
        : '';
      document.getElementById('storySubmitSuccessText').innerHTML =
        `<strong>Story sent!</strong> Thank you for sharing — your story${attachedMsg} was delivered directly to <code>info@hezziclub.com</code>.`;
      document.getElementById('storySubmitTitle').value = '';
      document.getElementById('storySubmitBody').value = '';
      clearStoryPhotoPreview();
      document.getElementById('submitStoryForm').classList.add('hidden');
      document.getElementById('storySubmitSuccessBox').classList.remove('hidden');
      showToast('Story sent to info@hezziclub.com!');
    } catch (err) {
      console.error('Story submission failed:', err);
      errText.textContent = err?.message || 'Could not send your story right now. Please try again or use the email app link below.';
      errBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  // ---- Renderers ----
  function updateMetrics() {
    const regs = getRegistrations();
    const validIds = new Set(window.HEZZI_DATA.events.map((e) => e.id));
    const regCount = Object.entries(regs).filter(
      ([key, val]) => val && (validIds.has(val.eventId) || validIds.has(key.split('__')[0]))
    ).length;
    document.getElementById('homeUpcomingCount').textContent = String(window.HEZZI_DATA.events.length);
    document.getElementById('homeRegisteredCount').textContent = String(regCount);
  }

  function renderHomeStories() {
    const grid = document.getElementById('homeStoriesGrid');
    grid.innerHTML = window.HEZZI_DATA.stories
      .map(
        (story) => `
      <article class="story-card">
        <div class="story-media">
          <img src="${escapeHtml(story.image)}" alt="${escapeHtml(story.alt)}" style="object-position: ${escapeHtml(story.imagePosition || 'center center')};">
          <span class="tag tag-dark story-media-tag">${escapeHtml(story.tag)}</span>
        </div>
        <div class="story-body">
          <div class="story-meta-row">
            <div class="story-meta-primary">
              <span>${escapeHtml(story.location)}</span>
              <span>${escapeHtml(story.date)}</span>
            </div>
            ${story.readTime ? `<span class="read-time-line">${escapeHtml(story.readTime)}</span>` : ''}
          </div>
          <h3 class="story-title">${escapeHtml(story.title)}</h3>
          <p class="story-excerpt">${escapeHtml(story.excerpt)}</p>
          <div class="story-specs${story.stats.length === 4 ? ' story-specs--4' : ''}">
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
            Read Story
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>
          </button>
        </div>
      </article>`
      )
      .join('');
  }

  function buildScheduleHtml(ev, reqDates) {
    const today = getTodayIso();
    const blackoutMap = {};
    const combined = [];

    (ev.schedule || []).forEach((date) => {
      combined.push({ date, isBlackout: false, reason: '' });
    });
    (ev.blackouts || []).forEach((b) => {
      if (b.date >= '2027-01-01') {
        blackoutMap[b.date] = b.reason || 'No run';
        combined.push({ date: b.date, isBlackout: true, reason: b.reason || 'No run' });
      }
    });

    combined.sort((a, b) => a.date.localeCompare(b.date));

    const byMonth = {};
    combined.forEach((item) => {
      const ym = item.date.slice(0, 7);
      if (!byMonth[ym]) byMonth[ym] = [];
      byMonth[ym].push(item);
    });

    return Object.entries(byMonth)
      .map(([ym, items]) => {
        const chips = items
          .map((item) => {
            const label = formatShortDate(item.date);
            if (item.isBlackout) {
              return `<span class="event-date-chip is-blackout" title="${escapeHtml(item.reason)}">${escapeHtml(label)}</span>`;
            }
            const isPast = item.date < today;
            const isReq = reqDates.has(item.date);
            if (isPast) {
              return `<span class="event-date-chip is-past" title="Past date">${escapeHtml(label)}</span>`;
            }
            return `<button type="button" class="event-date-chip${isReq ? ' is-requested' : ''}" data-register-event="${escapeHtml(ev.id)}" data-register-date="${escapeHtml(item.date)}" title="${isReq ? 'Already requested — click to update' : 'Click to request a $13 drop-in spot'}">${escapeHtml(label)}${isReq ? ' ✓' : ''}</button>`;
          })
          .join('');
        return `
          <div class="event-month-block">
            <div class="event-month-label">${escapeHtml(formatMonthLabel(ym))}</div>
            <div class="event-date-pills">${chips}</div>
          </div>`;
      })
      .join('');
  }

  function buildHighlightsHtml(ev) {
    const h = ev.highlights;
    if (!h || !h.videoId) return '';
    const watchUrl = h.watchUrl || `https://www.youtube.com/watch?v=${encodeURIComponent(h.videoId)}`;
    const embedSrc = `https://www.youtube.com/embed/${encodeURIComponent(h.videoId)}?rel=0&enablejsapi=1`;
    return `
      <div class="event-highlights">
        <div class="event-highlights-header">
          <div class="event-highlights-heading">
            <span class="event-highlights-kicker">
              <span class="event-highlights-play-dot" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>
              </span>
              ${escapeHtml(h.label || 'Latest Run Highlights')}
            </span>
            <div class="event-highlights-title">${escapeHtml(h.title || `${ev.dayOfWeek || ''} Run Highlights`)}</div>
          </div>
          <a class="event-highlights-link" href="${escapeHtml(watchUrl)}" target="_blank" rel="noopener noreferrer">Watch on YouTube ↗</a>
        </div>
        <div class="event-highlights-embed">
          <iframe
            src="${escapeHtml(embedSrc)}"
            title="${escapeHtml(h.title || `${ev.title} Highlights`)}"
            loading="lazy"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            referrerpolicy="strict-origin-when-cross-origin"
            allowfullscreen
          ></iframe>
        </div>
      </div>`;
  }

  function renderEvents() {
    const container = document.getElementById('eventsList');
    const regs = getRegistrations();
    const query = activeEventSearch.trim().toLowerCase();

    const filtered = window.HEZZI_DATA.events.filter((ev) => {
      const runReqs = getEventRequests(regs, ev.id);
      const isReg = runReqs.length > 0;
      const matchFilter =
        activeEventFilter === 'All' ||
        (activeEventFilter === 'Registered' ? isReg : ev.category === activeEventFilter);
      const matchSearch =
        !query ||
        ev.title.toLowerCase().includes(query) ||
        ev.location.toLowerCase().includes(query) ||
        (ev.address || '').toLowerCase().includes(query) ||
        ev.category.toLowerCase().includes(query) ||
        ev.description.toLowerCase().includes(query) ||
        (ev.highlights?.title || '').toLowerCase().includes(query) ||
        (ev.schedule || []).some((d) => d.includes(query) || formatShortDate(d).toLowerCase().includes(query));
      return matchFilter && matchSearch;
    });

    if (!filtered.length) {
      container.innerHTML = `
        <div class="empty-state">
          <h3>No matching runs</h3>
          <p>${
            activeEventFilter === 'Registered'
              ? 'You have not requested any drop-in spots yet. Switch to All Runs to pick a date.'
              : 'Try clearing your search or selecting another run.'
          }</p>
        </div>`;
      return;
    }

    container.innerHTML = filtered
      .map((ev) => {
        const runReqs = getEventRequests(regs, ev.id);
        const reqDates = new Set(runReqs.map((r) => r.date));
        const upcoming = getUpcomingDates(ev);
        const nextIso = upcoming[0] || (ev.schedule || [])[0];
        const nextDateObj = nextIso ? parseIsoDate(nextIso) : null;
        const badgeMonth = nextDateObj
          ? nextDateObj.toLocaleDateString('en-CA', { month: 'short' }).toUpperCase()
          : ev.month;
        const badgeDay = nextDateObj ? String(nextDateObj.getDate()).padStart(2, '0') : ev.day;
        const blackoutCount2027 = (ev.blackouts || []).filter((b) => b.date >= '2027-01-01').length;

        const reqListHtml = runReqs.length
          ? `<div class="event-request-list">
              ${runReqs
                .map(
                  (r) => `
                <div class="event-request-item">
                  <span><strong>Requested:</strong> ${escapeHtml(r.dateLabel || r.division)} (${escapeHtml(r.fee || '$13')})</span>
                  <button type="button" class="event-request-cancel" data-unregister-event="${escapeHtml(r.key)}">Remove</button>
                </div>`
                )
                .join('')}
            </div>`
          : '';

        return `
      <article class="event-card ${runReqs.length ? 'is-registered' : ''}">
        <div class="event-card-top">
          <div class="event-date-box" title="Next scheduled run date">
            <span class="event-date-month">${escapeHtml(badgeMonth)}</span>
            <span class="event-date-day">${escapeHtml(badgeDay)}</span>
          </div>
          <div class="event-info">
            <div class="event-tags">
              <span class="tag tag-forest">${escapeHtml(ev.sportTag || 'Basketball')}</span>
              <span class="tag tag-yellow">${escapeHtml(ev.feeLabel || '$13 Drop-In')}</span>
              ${runReqs.length ? `<span class="tag tag-dark">${runReqs.length} Requested</span>` : ''}
            </div>
            <h3 class="event-title">${escapeHtml(ev.title)}</h3>
            <div class="event-meta">${escapeHtml(ev.time)} · ${escapeHtml(ev.duration || '2 hours')}</div>
            <div class="event-address">${escapeHtml(ev.gymSpace)} · ${
              ev.mapsUrl
                ? `<a class="event-map-link" href="${escapeHtml(ev.mapsUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(ev.address)} (Maps ↗)</a>`
                : escapeHtml(ev.address)
            }</div>
          </div>
        </div>
        <p class="event-desc">${escapeHtml(ev.description)}</p>
        ${buildHighlightsHtml(ev)}
        ${reqListHtml}
        <details class="event-schedule-details">
          <summary class="event-schedule-summary">
            <span>View Full 2027 Schedule (${(ev.schedule || []).length} open dates${blackoutCount2027 ? ` · ${blackoutCount2027} off` : ''})</span>
          </summary>
          <div class="event-schedule-body">
            ${buildScheduleHtml(ev, reqDates)}
            <p style="font-size: 11.5px; color: var(--text-muted); margin-top: 2px;">
              Click any open date to request a $13 drop-in spot. Crossed-out dates are holidays or gym blackouts (no run).
            </p>
          </div>
        </details>
        <div class="event-footer">
          <span class="event-spots">${upcoming.length} upcoming · $${ev.fee || 13} drop-in</span>
          <div style="display: flex; gap: 8px; flex-wrap: wrap;">
            <button type="button" class="btn btn-primary btn-sm" data-register-event="${escapeHtml(ev.id)}" data-register-date="${escapeHtml(nextIso || '')}">Request Drop-In ($${ev.fee || 13})</button>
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
      .map((item) => {
        if (!item.image) {
          return `
      <button type="button" class="archive-card archive-card--title-only" data-open-submit-story="${escapeHtml(item.title)}">
        <div class="archive-body">
          <div class="archive-text-meta">
            <span>${escapeHtml(item.category)}</span>
            <span>${escapeHtml(item.year)}</span>
          </div>
          <h3 class="archive-title">${escapeHtml(item.title)}</h3>
          <div class="archive-foot">
            <span>Submit Your Story</span>
            <span>→</span>
          </div>
        </div>
      </button>`;
        }

        const primaryAction = item.storyId
          ? `data-open-story="${escapeHtml(item.storyId)}"`
          : `data-open-archive="${escapeHtml(item.id)}"`;
        const primaryLabel = item.storyId ? 'Read Full Story' : 'View Recap';

        return `
      <article class="archive-card">
        <button type="button" class="archive-media" ${primaryAction} aria-label="${escapeHtml(primaryLabel)}: ${escapeHtml(item.title)}" style="display:block; width:100%; padding:0; border:0; text-align:left;">
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.alt)}" style="object-position: ${escapeHtml(item.imagePosition || 'center center')};">
          <div class="archive-media-scrim"></div>
          <span class="tag tag-yellow archive-media-badge">${escapeHtml(item.category)}</span>
          <span class="archive-media-year">${escapeHtml(item.year)}</span>
        </button>
        <div class="archive-body">
          <h3 class="archive-title">${escapeHtml(item.title)}</h3>
          <p class="archive-desc">${escapeHtml(item.summary || '')}</p>
          <div class="archive-foot">
            <button type="button" ${primaryAction} style="font:inherit; font-weight:700; color:var(--forest-800); padding:0;">${escapeHtml(primaryLabel)} →</button>
            <button type="button" data-open-submit-story="${escapeHtml(item.title)}" style="font:inherit; font-weight:600; color:var(--text-muted); padding:0; text-decoration:underline; text-underline-offset:2px;">Submit Your Story</button>
          </div>
        </div>
      </article>`;
      })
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
  document.getElementById('contactForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('contactName').value.trim();
    const email = document.getElementById('contactEmail').value.trim();
    const topic = document.getElementById('contactTopic').value;
    const message = document.getElementById('contactMessage').value.trim();

    const subjectText = `[HEZZI Portal] ${topic} — ${name}`;
    const bodyText = `From: ${name} (${email})\nTopic: ${topic}\n\n${message}`;
    const mailtoUrl = `mailto:info@hezziclub.com?subject=${encodeURIComponent(subjectText)}&body=${encodeURIComponent(bodyText)}`;
    document.getElementById('contactMailtoFallback').href = mailtoUrl;

    const successBox = document.getElementById('contactSuccessBox');
    const errorBox = document.getElementById('contactErrorBox');
    const errorText = document.getElementById('contactErrorText');
    const submitBtn = document.getElementById('contactSubmitBtn');

    successBox.classList.add('hidden');
    errorBox.classList.add('hidden');
    const origText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
      await sendViaEmailApi({
        type: 'contact',
        subject: subjectText,
        replyTo: email,
        fields: {
          Topic: topic,
          Name: name,
          Email: email,
          Message: message,
        },
      });

      document.getElementById('contactSuccessText').innerHTML =
        `<strong>Message sent!</strong> Your inquiry was delivered directly to <code>info@hezziclub.com</code>. We’ll reply to <strong>${escapeHtml(email)}</strong> soon.`;
      document.getElementById('contactMessage').value = '';
      successBox.classList.remove('hidden');
      showToast('Message sent to info@hezziclub.com!');
    } catch (err) {
      console.error('Contact form failed:', err);
      errorText.textContent = err?.message || 'Could not send your message right now. Please try again or use the email app link below.';
      errorBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  function renderHomeGuides() {
    const grid = document.getElementById('homeGuidesGrid');
    if (!grid) return;
    grid.innerHTML = (window.HEZZI_DATA.guides || []).map(renderGuideCard).join('');
  }

  // ---- Newsletter Signup ----
  const NEWSLETTER_KEY = 'hezzi_newsletter_v1';

  function buildNewsletterMailto(email) {
    const name = currentSession?.name || '';
    const subject = encodeURIComponent(`[HEZZI Newsletter] Subscribe — ${email}`);
    const body = encodeURIComponent(
      `Hi HEZZI CLUB,\n\nPlease add my email to the HEZZI Newsletter for the latest featured stories, climbs, races, and club updates.\n\nEmail: ${email}${name ? `\nName: ${name}` : ''}\n\nThanks!`
    );
    return `mailto:info@hezziclub.com?subject=${subject}&body=${body}`;
  }

  function hydrateNewsletterState() {
    const form = document.getElementById('newsletterForm');
    const confirmBox = document.getElementById('newsletterConfirmBox');
    const confirmEmail = document.getElementById('newsletterConfirmEmail');
    const mailLink = document.getElementById('newsletterMailLink');
    const emailInput = document.getElementById('newsletterEmail');
    if (!form || !confirmBox) return;

    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(NEWSLETTER_KEY) || 'null');
    } catch {
      saved = null;
    }

    if (saved && saved.email) {
      form.classList.add('hidden');
      confirmEmail.textContent = saved.email;
      mailLink.href = buildNewsletterMailto(saved.email);
      emailInput.value = saved.email;
      confirmBox.classList.remove('hidden');
    } else {
      form.classList.remove('hidden');
      confirmBox.classList.add('hidden');
    }
  }

  document.getElementById('newsletterForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const emailInput = document.getElementById('newsletterEmail');
    const email = (emailInput?.value || '').trim();
    if (!email) return;

    try {
      localStorage.setItem(NEWSLETTER_KEY, JSON.stringify({ email, subscribedAt: new Date().toISOString() }));
    } catch {
      // Non-blocking storage fallback
    }
    hydrateNewsletterState();
    showToast('Newsletter signup saved. Confirm via email to join the list.');
  });

  document.getElementById('newsletterChangeBtn')?.addEventListener('click', () => {
    document.getElementById('newsletterConfirmBox')?.classList.add('hidden');
    document.getElementById('newsletterForm')?.classList.remove('hidden');
    document.getElementById('newsletterEmail')?.focus();
  });

  document.getElementById('newsletterUnsubBtn')?.addEventListener('click', () => {
    try {
      localStorage.removeItem(NEWSLETTER_KEY);
    } catch {
      // Safe cleanup
    }
    hydrateNewsletterState();
    showToast('Removed from local newsletter signup.');
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-scroll-newsletter]')) {
      navigateTo('home');
      setTimeout(() => {
        document.getElementById('newsletterSection')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  });

  // ---- Birthday Onboarding & Wellness Month Tag ----
  const MONTH_NAMES = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  let birthdayIsOnboarding = false;

  function getBirthdaySkipKey(userId) {
    return `hezzi_bday_skip_${userId || 'guest'}`;
  }

  function hasSkippedBirthday(userId) {
    try {
      return sessionStorage.getItem(getBirthdaySkipKey(userId)) === '1';
    } catch {
      return false;
    }
  }

  function markBirthdaySkipped(userId) {
    try {
      sessionStorage.setItem(getBirthdaySkipKey(userId), '1');
    } catch {
      // Non-blocking fallback
    }
  }

  function clearBirthdayError() {
    document.getElementById('birthdayErrorBox')?.classList.add('hidden');
  }

  function showBirthdayError(message) {
    const box = document.getElementById('birthdayErrorBox');
    const text = document.getElementById('birthdayErrorText');
    if (text) text.textContent = message;
    if (box) box.classList.remove('hidden');
  }

  function updateBirthdayDayOptions() {
    const monthEl = document.getElementById('bdayMonth');
    const yearEl = document.getElementById('bdayYear');
    const dayEl = document.getElementById('bdayDay');
    if (!monthEl || !yearEl || !dayEl) return;

    const prevDay = dayEl.value;
    const month = Number(monthEl.value);
    const year = Number(yearEl.value) || 2000; // Default to leap year until year chosen so Feb 29 stays selectable
    const maxDays = month >= 1 && month <= 12 ? new Date(year, month, 0).getDate() : 31;

    dayEl.innerHTML = '<option value="">Day</option>';
    for (let d = 1; d <= maxDays; d += 1) {
      const opt = document.createElement('option');
      opt.value = String(d);
      opt.textContent = String(d);
      dayEl.appendChild(opt);
    }
    if (prevDay && Number(prevDay) <= maxDays) {
      dayEl.value = prevDay;
    }
  }

  function populateBirthdaySelects() {
    const monthEl = document.getElementById('bdayMonth');
    const yearEl = document.getElementById('bdayYear');
    if (!monthEl || !yearEl) return;

    monthEl.innerHTML = '<option value="">Month</option>';
    MONTH_NAMES.forEach((name, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx + 1);
      opt.textContent = name;
      monthEl.appendChild(opt);
    });

    const currentYear = new Date().getFullYear();
    yearEl.innerHTML = '<option value="">Year</option>';
    for (let y = currentYear; y >= 1920; y -= 1) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      yearEl.appendChild(opt);
    }

    updateBirthdayDayOptions();
  }

  function renderWellnessBirthday(session) {
    const textEl = document.getElementById('wellnessBirthdayText');
    const editBtn = document.getElementById('wellnessBirthdayEditBtn');
    if (!textEl || !editBtn) return;

    const monthName =
      session?.birthMonthName ||
      (session?.birthMonth >= 1 && session?.birthMonth <= 12 ? MONTH_NAMES[session.birthMonth - 1] : '');

    if (monthName) {
      textEl.textContent = `${monthName} Birthday`;
      editBtn.textContent = 'Edit';
    } else {
      textEl.textContent = 'Add your birthday month';
      editBtn.textContent = 'Add Birthday';
    }
  }

  function openBirthdayModal(isOnboarding = false) {
    birthdayIsOnboarding = Boolean(isOnboarding);
    clearBirthdayError();

    const monthEl = document.getElementById('bdayMonth');
    const dayEl = document.getElementById('bdayDay');
    const yearEl = document.getElementById('bdayYear');
    const skipBtn = document.getElementById('birthdaySkipBtn');
    const titleEl = document.getElementById('birthdayModalTitle');

    if (titleEl) {
      titleEl.textContent = isOnboarding ? 'When’s your birthday?' : 'Update your birthday';
    }
    if (skipBtn) {
      skipBtn.textContent = isOnboarding ? 'Skip for now' : 'Cancel';
    }

    if (yearEl) yearEl.value = currentSession?.birthYear ? String(currentSession.birthYear) : '';
    if (monthEl) monthEl.value = currentSession?.birthMonth ? String(currentSession.birthMonth) : '';
    updateBirthdayDayOptions();
    if (dayEl) dayEl.value = currentSession?.birthDay ? String(currentSession.birthDay) : '';

    document.getElementById('birthdayModal')?.classList.remove('hidden');
  }

  document.getElementById('bdayMonth')?.addEventListener('change', () => {
    clearBirthdayError();
    updateBirthdayDayOptions();
  });

  document.getElementById('bdayYear')?.addEventListener('change', () => {
    clearBirthdayError();
    updateBirthdayDayOptions();
  });

  document.getElementById('bdayDay')?.addEventListener('change', clearBirthdayError);

  document.getElementById('birthdaySkipBtn')?.addEventListener('click', () => {
    if (birthdayIsOnboarding && currentSession?.id) {
      markBirthdaySkipped(currentSession.id);
    }
    closeModal('birthdayModal');
  });

  document.getElementById('birthdayCloseBtn')?.addEventListener('click', () => {
    if (birthdayIsOnboarding && currentSession?.id) {
      markBirthdaySkipped(currentSession.id);
    }
  });

  document.getElementById('wellnessBirthdayEditBtn')?.addEventListener('click', () => {
    openBirthdayModal(false);
  });

  document.getElementById('birthdayForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearBirthdayError();

    const month = Number(document.getElementById('bdayMonth')?.value);
    const day = Number(document.getElementById('bdayDay')?.value);
    const year = Number(document.getElementById('bdayYear')?.value);

    if (!month || !day || !year) {
      showBirthdayError('Please select your birth month, day, and year.');
      return;
    }

    const candidate = new Date(year, month - 1, day);
    if (
      candidate.getFullYear() !== year ||
      candidate.getMonth() !== month - 1 ||
      candidate.getDate() !== day ||
      candidate > new Date()
    ) {
      showBirthdayError('Please choose a valid past date for your birthday.');
      return;
    }

    const saveBtn = document.getElementById('birthdaySaveBtn');
    const origText = saveBtn ? saveBtn.textContent : 'Save & Continue';
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
    }

    try {
      const updatedSession = await HezziAuth.saveBirthday({ month, day, year });
      if (updatedSession) {
        currentSession = updatedSession;
        renderWellnessBirthday(updatedSession);
      }
      const monthName = updatedSession?.birthMonthName || MONTH_NAMES[month - 1];
      closeModal('birthdayModal');
      showToast(`Birthday saved — ${monthName} tagged for your Wellness Dashboard!`);
    } catch (err) {
      console.error('Failed to save birthday:', err);
      showBirthdayError(err?.message || 'Could not save your birthday right now. Please try again.');
    } finally {
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.textContent = origText;
      }
    }
  });

  // ---- Community: Private Dap, Shared Words of Encouragement & Flagging ----
  const LOCAL_DAPS_KEY = 'hezzi_daps_v1';
  let activeStoryId = '';
  let activeStoryTitle = '';
  let activeStoryRecipient = 'HEZZI CLUB';
  let activeComments = [];
  let communityLoadSeq = 0;
  let flagTarget = null;

  function getLocalDaps() {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_DAPS_KEY) || '{}');
    } catch {
      return {};
    }
  }

  function setLocalDap(userId, postId) {
    if (!userId || !postId) return;
    try {
      const map = getLocalDaps();
      map[`${userId}__${postId}`] = true;
      localStorage.setItem(LOCAL_DAPS_KEY, JSON.stringify(map));
    } catch {
      // Non-blocking storage hint
    }
  }

  function hasLocalDap(userId, postId) {
    if (!userId || !postId) return false;
    return Boolean(getLocalDaps()[`${userId}__${postId}`]);
  }

  function formatCommentDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-CA', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }

  function renderDapState(hasDapped) {
    const btn = document.getElementById('storyDapBtn');
    const label = document.getElementById('storyDapLabel');
    const note = document.getElementById('storyDapNote');
    if (!btn || !label || !note) return;

    btn.classList.toggle('is-dapped', Boolean(hasDapped));
    btn.setAttribute('aria-pressed', String(Boolean(hasDapped)));
    btn.disabled = Boolean(hasDapped);
    label.textContent = hasDapped ? 'Dap Sent ✓' : 'Give Dap';
    note.textContent = hasDapped
      ? 'Your respect is logged privately for the author’s dashboard'
      : 'Logged privately for the author’s dashboard';
  }

  function renderEncouragementList(comments, statusMessage = '') {
    const statusEl = document.getElementById('encouragementStatus');
    const listEl = document.getElementById('encouragementList');
    if (!statusEl || !listEl) return;

    if (statusMessage) {
      statusEl.textContent = statusMessage;
      statusEl.classList.remove('hidden');
    } else {
      statusEl.textContent = '';
      statusEl.classList.add('hidden');
    }

    if (!comments || !comments.length) {
      listEl.innerHTML = '';
      return;
    }

    listEl.innerHTML = comments
      .map(
        (c) => `
        <article class="enc-item">
          <div class="enc-item-head">
            <div class="enc-item-meta">
              <span class="enc-item-author">${escapeHtml(c.name || 'HEZZI Member')}</span>
              ${c.createdAt ? `<span class="enc-item-date">${escapeHtml(formatCommentDate(c.createdAt))}</span>` : ''}
            </div>
            <button type="button" class="enc-item-flag" data-flag-comment="${escapeHtml(c.id || '')}" data-flag-author="${escapeHtml(c.name || 'HEZZI Member')}" data-flag-excerpt="${escapeHtml(String(c.message || '').slice(0, 120))}">Flag</button>
          </div>
          <p class="enc-item-body">${escapeHtml(c.message)}</p>
        </article>`
      )
      .join('');
  }

  async function loadStoryCommunity(postId, postTitle, postRecipient) {
    activeStoryId = postId;
    activeStoryTitle = postTitle || postId;
    activeStoryRecipient = postRecipient || 'HEZZI CLUB';
    activeComments = [];
    const seq = ++communityLoadSeq;

    const encInput = document.getElementById('encouragementInput');
    const encCount = document.getElementById('encouragementCharCount');
    const encErr = document.getElementById('encouragementErrorBox');
    if (encInput) encInput.value = '';
    if (encCount) encCount.textContent = '0 / 600';
    if (encErr) encErr.classList.add('hidden');

    const userId = currentSession?.id || '';
    renderDapState(hasLocalDap(userId, postId));
    renderEncouragementList([], 'Loading words of encouragement…');

    try {
      const qs = new URLSearchParams({ postId, userId });
      const res = await fetch(`/api/community?${qs.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(() => null);
      if (seq !== communityLoadSeq) return; // User switched stories

      if (!res.ok || !data?.ok) {
        renderEncouragementList([], 'Be the first to leave some words of encouragement.');
        return;
      }

      if (data.hasDapped) {
        setLocalDap(userId, postId);
        renderDapState(true);
      }

      activeComments = Array.isArray(data.comments) ? data.comments : [];
      if (!activeComments.length) {
        renderEncouragementList([], 'Be the first to leave some words of encouragement.');
      } else {
        renderEncouragementList(activeComments, '');
      }
    } catch {
      if (seq !== communityLoadSeq) return;
      renderEncouragementList([], 'Be the first to leave some words of encouragement.');
    }
  }

  document.getElementById('encouragementInput')?.addEventListener('input', (e) => {
    const countEl = document.getElementById('encouragementCharCount');
    if (countEl) countEl.textContent = `${e.target.value.length} / 600`;
  });

  document.getElementById('storyDapBtn')?.addEventListener('click', async () => {
    if (!currentSession || !activeStoryId) return;
    const btn = document.getElementById('storyDapBtn');
    const label = document.getElementById('storyDapLabel');
    if (btn.disabled) return;

    btn.disabled = true;
    label.textContent = 'Sending…';

    try {
      const res = await fetch('/api/community', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          action: 'dap',
          postId: activeStoryId,
          postTitle: activeStoryTitle,
          recipientName: activeStoryRecipient,
          notifyRecipient: false,
          userId: currentSession.id,
          authorName: currentSession.name,
          authorEmail: currentSession.email,
          _honey: '',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Could not send Dap right now.');
      }
      setLocalDap(currentSession.id, activeStoryId);
      renderDapState(true);
      showToast('Dap logged privately for the author.');
    } catch (err) {
      btn.disabled = false;
      label.textContent = 'Give Dap';
      showToast(err?.message || 'Could not send Dap right now.');
    }
  });

  document.getElementById('encouragementForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentSession || !activeStoryId) return;

    const input = document.getElementById('encouragementInput');
    const message = (input?.value || '').trim();
    const errBox = document.getElementById('encouragementErrorBox');
    const errText = document.getElementById('encouragementErrorText');
    const submitBtn = document.getElementById('encouragementSubmitBtn');
    if (!message) return;

    errBox.classList.add('hidden');
    const origText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Posting…';

    try {
      const res = await fetch('/api/community', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          action: 'comment',
          postId: activeStoryId,
          postTitle: activeStoryTitle,
          userId: currentSession.id,
          authorName: currentSession.name,
          authorEmail: currentSession.email,
          message,
          _honey: '',
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'Could not post words of encouragement right now.');
      }

      const newComment = data.comment || {
        id: `enc_${Date.now()}`,
        name: currentSession.name,
        message,
        createdAt: new Date().toISOString(),
      };
      activeComments = [newComment, ...activeComments];
      renderEncouragementList(activeComments, '');
      input.value = '';
      const countEl = document.getElementById('encouragementCharCount');
      if (countEl) countEl.textContent = '0 / 600';
      showToast('Words of encouragement posted!');
    } catch (err) {
      errText.textContent = err?.message || 'Could not post right now. Please try again.';
      errBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  function openFlagModal(target) {
    flagTarget = target;
    const labelEl = document.getElementById('flagTargetLabel');
    if (labelEl) {
      labelEl.textContent = target.kind === 'comment'
        ? `Flagging comment by ${target.author} on “${target.postTitle}”`
        : `Flagging wellness post: “${target.postTitle}”`;
    }
    document.getElementById('flagReason').value = 'Inappropriate or disrespectful';
    document.getElementById('flagDetails').value = '';
    document.getElementById('flagErrorBox')?.classList.add('hidden');
    document.getElementById('flagSuccessBox')?.classList.add('hidden');
    document.getElementById('flagForm')?.classList.remove('hidden');
    document.getElementById('flagModal')?.classList.remove('hidden');
  }

  document.getElementById('storyFlagBtn')?.addEventListener('click', () => {
    if (!activeStoryId) return;
    openFlagModal({
      kind: 'post',
      postId: activeStoryId,
      postTitle: activeStoryTitle,
    });
  });

  document.addEventListener('click', (e) => {
    const commentFlagBtn = e.target.closest('[data-flag-comment]');
    if (!commentFlagBtn) return;
    openFlagModal({
      kind: 'comment',
      postId: activeStoryId,
      postTitle: activeStoryTitle,
      commentId: commentFlagBtn.dataset.flagComment || '',
      author: commentFlagBtn.dataset.flagAuthor || 'HEZZI Member',
      excerpt: commentFlagBtn.dataset.flagExcerpt || '',
    });
  });

  document.getElementById('flagForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentSession || !flagTarget) return;

    const reason = document.getElementById('flagReason').value;
    const details = document.getElementById('flagDetails').value.trim();
    const errBox = document.getElementById('flagErrorBox');
    const errText = document.getElementById('flagErrorText');
    const submitBtn = document.getElementById('flagSubmitBtn');

    errBox.classList.add('hidden');
    const origText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending…';

    try {
      const targetSummary = flagTarget.kind === 'comment'
        ? `Comment (${flagTarget.commentId || 'n/a'}) by ${flagTarget.author}`
        : `Post (${flagTarget.postId})`;
      await sendViaEmailApi({
        type: 'flag',
        subject: `[HEZZI Flag] ${flagTarget.kind === 'comment' ? 'Comment' : 'Post'} — ${flagTarget.postTitle}`,
        replyTo: currentSession.email,
        fields: {
          ItemType: flagTarget.kind === 'comment' ? 'Encouragement Comment' : 'Wellness Post',
          PostId: flagTarget.postId,
          PostTitle: flagTarget.postTitle,
          Target: targetSummary,
          Excerpt: flagTarget.excerpt || 'N/A',
          Reason: reason,
          Details: details || 'None provided',
          FlaggedBy: currentSession.name,
          FlaggedByEmail: currentSession.email,
        },
      });

      document.getElementById('flagForm').classList.add('hidden');
      document.getElementById('flagSuccessBox').classList.remove('hidden');
      showToast('Flag sent privately to info@hezziclub.com.');
    } catch (err) {
      errText.textContent = err?.message || 'Could not submit flag right now. Please try again.';
      errBox.classList.remove('hidden');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });

  // ---- Bootstrap ----
  function init() {
    populateBirthdaySelects();
    renderHomeStories();
    renderHomeGuides();
    renderEvents();
    renderArchives();
    renderFaqs();
    hydrateNewsletterState();
    bootstrapClerk();
  }

  init();
})();
