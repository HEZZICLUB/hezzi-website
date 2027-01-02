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
    document.getElementById('mobileUserEmail').textContent = session.name || 'HEZZI Member';
    document.getElementById('homeWelcomeName').textContent = session.name;

    const contactEmail = document.getElementById('contactEmail');
    const contactName = document.getElementById('contactName');
    const newsletterEmail = document.getElementById('newsletterEmail');
    if (contactEmail && !contactEmail.value) contactEmail.value = session.email;
    if (contactName && !contactName.value) contactName.value = session.name;
    if (newsletterEmail && !newsletterEmail.value && session.email) newsletterEmail.value = session.email;
    renderWellnessBirthday(session);
    renderWellnessSnapshot(session);
    renderGoogleHealthCard(session);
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

    const rawHash = window.location.hash.replace('#', '');
    const lowerHash = rawHash.toLowerCase();
    if (lowerHash.startsWith('wellness/')) {
      const slug = lowerHash.slice('wellness/'.length).split(/[/?#]/)[0];
      navigateTo('wellness', false, slug || null);
    } else {
      navigateTo(VALID_VIEWS.includes(lowerHash) ? lowerHash : 'home', false, null);
    }

    handleGoogleHealthCallbackParams();
    checkGoogleHealthStatus();
    loadMemberDirectory();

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
    activeMemberSlug = null;
    memberDirectory = [];
    memberDirectoryLoaded = false;
    ghNeedsReconnect = false;
    ghAutoSyncInFlight = false;
    ghAutoSyncAttemptedFor = '';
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

  function navigateTo(view, updateHash = true, memberSlug = null) {
    const target = VALID_VIEWS.includes(view) ? view : 'home';
    if (target !== 'events') {
      pauseEventHighlightVideos();
    }

    if (target === 'wellness') {
      const normalized = memberSlug ? slugifyMemberName(memberSlug) : null;
      const selfSlug = currentSession ? slugifyMemberName(currentSession.name) : '';
      activeMemberSlug = normalized && normalized !== selfSlug ? normalized : null;
    } else {
      activeMemberSlug = null;
    }

    document.querySelectorAll('.page-view').forEach((el) => el.classList.add('hidden'));
    const viewEl = document.getElementById(`view-${target}`);
    if (viewEl) viewEl.classList.remove('hidden');

    document.querySelectorAll('.nav-tab, .mobile-nav-tab').forEach((tab) => {
      tab.classList.toggle('is-active', tab.dataset.nav === target);
    });

    const desiredHash = target === 'wellness' && activeMemberSlug
      ? `#wellness/${activeMemberSlug}`
      : `#${target}`;
    if (updateHash && window.location.hash !== desiredHash) {
      history.pushState(null, '', desiredHash);
    }

    if (target === 'wellness') {
      renderWellnessProfileView();
      if (!activeMemberSlug) {
        loadWellnessDaps();
        maybeAutoSyncGoogleHealth(currentSession);
      }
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

    const friendToggle = e.target.closest('[data-toggle-friend]');
    if (friendToggle) {
      e.preventDefault();
      e.stopPropagation();
      const targetKey = friendToggle.dataset.toggleFriend || '';
      const targetName = friendToggle.dataset.friendName || '';
      if (targetKey) {
        toggleFriend(targetKey, targetName, friendToggle);
      }
      return;
    }

    const memberTrigger = e.target.closest('[data-open-member]');
    if (memberTrigger) {
      e.preventDefault();
      e.stopPropagation();
      const targetMember = memberTrigger.dataset.openMember || '';
      if (targetMember) {
        openMemberProfile(targetMember);
      }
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
    if (hash.startsWith('wellness/')) {
      const slug = hash.slice('wellness/'.length).split(/[/?#]/)[0];
      navigateTo('wellness', false, slug || null);
      return;
    }
    if (VALID_VIEWS.includes(hash)) {
      navigateTo(hash, false, null);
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
    const authorNameForLink = article.authorName || 'HEZZI CLUB';
    document.getElementById('storyModalByline').innerHTML = `<button type="button" class="mag-byline-link" data-open-member="${escapeHtml(authorNameForLink)}">${escapeHtml(article.byline || 'HEZZI Field Journal')}</button>`;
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
          ${story.authorName ? `<div class="story-author-row"><span>By</span><button type="button" class="story-author-link" data-open-member="${escapeHtml(story.authorName)}">${escapeHtml(story.authorName)}</button></div>` : ''}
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
              <button type="button" class="enc-item-author enc-item-author-btn" data-open-member="${escapeHtml(c.name || 'HEZZI Member')}">${escapeHtml(c.name || 'HEZZI Member')}</button>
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

  // ---- Wellness Dashboard: Daps Received by Activity ----
  const CLUB_ADMIN_EMAILS = new Set(['info@hezziclub.com', 'hezziclub@gmail.com']);
  let wellnessDapsSort = 'count';
  let wellnessDapsData = [];
  let wellnessDapsLoaded = false;
  let wellnessDapsLoadSeq = 0;
  let wellnessDapsLastError = '';
  let wellnessDapsNeedsScriptUpdate = false;

  function getInitials(name) {
    const clean = String(name || '').trim();
    if (!clean) return 'H';
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function formatShortDapDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });
  }

  function getAuthoredArticles(session) {
    if (!session) return [];
    const nameLower = String(session.name || '').trim().toLowerCase();
    const emailLower = String(session.email || '').trim().toLowerCase();
    const isClubAdmin = CLUB_ADMIN_EMAILS.has(emailLower) || nameLower === 'hezzi club';
    const all = [
      ...(window.HEZZI_DATA.stories || []),
      ...(window.HEZZI_DATA.guides || []),
    ];

    return all.filter((item) => {
      const authorLower = String(item.authorName || '').trim().toLowerCase();
      if (!authorLower) return false;
      if (nameLower && authorLower === nameLower) return true;
      if (isClubAdmin && (authorLower === 'hezzi club' || authorLower === 'winston huang')) return true;
      return false;
    });
  }

  function buildMiniDapSvg(maskId) {
    const safeMask = escapeHtml(maskId);
    return `<svg viewBox="0 0 28 24" fill="currentColor" aria-hidden="true">
      <defs>
        <mask id="${safeMask}">
          <rect width="28" height="24" fill="white"/>
          <line x1="12.8" y1="7.0" x2="20.0" y2="5.4" stroke="black" stroke-width="1.25" stroke-linecap="round"/>
          <line x1="13.2" y1="9.6" x2="20.4" y2="8.0" stroke="black" stroke-width="1.25" stroke-linecap="round"/>
          <line x1="13.7" y1="12.2" x2="20.2" y2="10.7" stroke="black" stroke-width="1.25" stroke-linecap="round"/>
          <line x1="8.9" y1="11.4" x2="11.1" y2="15.1" stroke="black" stroke-width="1.15" stroke-linecap="round"/>
        </mask>
      </defs>
      <path d="M1.4 22.8 L8.7 11.4 L11.7 15.2 L6.8 22.8 Z" opacity="0.62"/>
      <path mask="url(#${safeMask})" d="M16.0 22.8 L9.1 10.7 C7.9 8.5 8.3 5.5 10.4 4.1 C12.0 3.0 14.0 3.1 15.3 4.3 C15.9 4.7 16.4 4.8 17.0 4.8 C18.6 4.9 19.8 6.1 19.8 7.6 C20.1 8.1 20.3 8.8 20.1 9.5 C20.0 9.8 19.9 10.1 19.7 10.3 C19.9 10.8 19.9 11.5 19.6 12.1 C19.4 12.5 19.1 12.8 18.8 13.0 L24.5 22.8 Z"/>
    </svg>`;
  }

  function renderWellnessDaps(isLoading = false) {
    const totalEl = document.getElementById('wellnessTotalDaps');
    const dappedEl = document.getElementById('wellnessDappedCount');
    const giversEl = document.getElementById('wellnessUniqueGivers');
    const statusEl = document.getElementById('wellnessDapsStatus');
    const listEl = document.getElementById('wellnessDapsList');
    if (!listEl || !totalEl || !dappedEl || !giversEl || !statusEl) return;

    const authored = getAuthoredArticles(currentSession);
    const byPost = new Map();

    authored.forEach((article) => {
      byPost.set(article.id, {
        id: article.id,
        title: String(article.title || article.id).replace(/\n/g, ' '),
        meta: [article.location, article.date].filter(Boolean).join(' · '),
        image: article.image || '',
        imagePosition: article.imagePosition || 'center center',
        daps: [],
        latestMs: 0,
      });
    });

    const uniqueGivers = new Set();
    wellnessDapsData.forEach((dap) => {
      const key = dap.postId;
      if (!byPost.has(key)) {
        const matched = findArticle(key);
        byPost.set(key, {
          id: key,
          title: matched ? String(matched.title).replace(/\n/g, ' ') : (dap.postTitle || key),
          meta: matched ? [matched.location, matched.date].filter(Boolean).join(' · ') : 'Community Story',
          image: matched?.image || '',
          imagePosition: matched?.imagePosition || 'center center',
          daps: [],
          latestMs: 0,
        });
      }
      const entry = byPost.get(key);
      entry.daps.push(dap);
      const t = dap.createdAt ? new Date(dap.createdAt).getTime() : 0;
      if (!Number.isNaN(t) && t > entry.latestMs) entry.latestMs = t;
      if (dap.giverName) uniqueGivers.add(dap.giverName.toLowerCase());
    });

    const groups = Array.from(byPost.values());
    const totalDaps = groups.reduce((acc, g) => acc + g.daps.length, 0);
    const activitiesDapped = groups.filter((g) => g.daps.length > 0).length;

    if (isLoading && !wellnessDapsLoaded) {
      totalEl.textContent = '…';
      dappedEl.textContent = '…';
      giversEl.textContent = '…';
      statusEl.textContent = 'Loading Daps received across your activities…';
      statusEl.classList.remove('hidden', 'is-warning');
      listEl.innerHTML = '';
      return;
    }

    totalEl.textContent = String(totalDaps);
    dappedEl.textContent = String(activitiesDapped);
    giversEl.textContent = String(uniqueGivers.size);

    if (wellnessDapsLastError) {
      statusEl.textContent = wellnessDapsLastError;
      statusEl.classList.remove('hidden');
      statusEl.classList.toggle('is-warning', wellnessDapsNeedsScriptUpdate);
    } else {
      statusEl.classList.add('hidden');
      statusEl.classList.remove('is-warning');
    }

    if (!groups.length) {
      listEl.innerHTML = `
        <div class="wellness-daps-empty">
          <h3>No authored stories yet</h3>
          <p>Once you publish a story or activity recap and members give you Dap, your breakdown of who dapped each activity will appear right here.</p>
          <button type="button" class="btn btn-primary btn-sm" data-open-submit-story="">Submit Your Story</button>
        </div>`;
      return;
    }

    groups.sort((a, b) => {
      if (wellnessDapsSort === 'recent') {
        if (b.latestMs !== a.latestMs) return b.latestMs - a.latestMs;
        return b.daps.length - a.daps.length;
      }
      if (wellnessDapsSort === 'title') {
        return a.title.localeCompare(b.title);
      }
      if (b.daps.length !== a.daps.length) return b.daps.length - a.daps.length;
      return b.latestMs - a.latestMs;
    });

    const maxCount = Math.max(1, ...groups.map((g) => g.daps.length));

    listEl.innerHTML = groups
      .map((g, idx) => {
        const count = g.daps.length;
        const pct = count > 0 ? Math.max(10, Math.round((count / maxCount) * 100)) : 0;
        const sortedGivers = [...g.daps].sort((a, b) => {
          const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return (Number.isNaN(tb) ? 0 : tb) - (Number.isNaN(ta) ? 0 : ta);
        });

        const giversHtml = sortedGivers.length
          ? `<span class="dap-givers-label">Dapped by</span>` +
            sortedGivers
              .map((d) => {
                const shortDate = formatShortDapDate(d.createdAt);
                const fullTitle = shortDate ? `View ${d.giverName}’s profile · ${shortDate}` : `View ${d.giverName}’s profile`;
                return `<button type="button" class="dap-giver-chip dap-giver-chip--link" data-open-member="${escapeHtml(d.giverName)}" title="${escapeHtml(fullTitle)}">
                  <span class="dap-giver-avatar" aria-hidden="true">${escapeHtml(getInitials(d.giverName))}</span>
                  <span>${escapeHtml(d.giverName)}</span>
                  ${shortDate ? `<span class="dap-giver-date">${escapeHtml(shortDate)}</span>` : ''}
                </button>`;
              })
              .join('')
          : `<span class="dap-givers-empty">${
              wellnessDapsNeedsScriptUpdate
                ? 'Sync pending — once Apps Script is updated, Daps for this activity will appear here.'
                : 'No Daps yet on this activity — share it with your crew.'
            }</span>`;

        const thumbHtml = g.image
          ? `<img src="${escapeHtml(g.image)}" alt="" class="dap-activity-thumb" style="object-position: ${escapeHtml(g.imagePosition)};">`
          : '';

        return `
          <article class="dap-activity-card">
            <div class="dap-activity-top">
              <button type="button" class="dap-activity-story-btn" data-open-story="${escapeHtml(g.id)}">
                ${thumbHtml}
                <div class="dap-activity-meta">
                  ${g.meta ? `<span class="dap-activity-kicker">${escapeHtml(g.meta)}</span>` : ''}
                  <span class="dap-activity-title">${escapeHtml(g.title)}</span>
                </div>
              </button>
              <span class="dap-activity-count ${count === 0 ? 'is-zero' : ''}">
                ${buildMiniDapSvg(`dapMaskCard_${idx}`)}
                <span>${count} ${count === 1 ? 'Dap' : 'Daps'}</span>
              </span>
            </div>
            <div class="dap-activity-bar-track" aria-hidden="true">
              <div class="dap-activity-bar-fill" style="width: ${pct}%;"></div>
            </div>
            <div class="dap-givers-row">${giversHtml}</div>
          </article>`;
      })
      .join('');
  }

  async function loadWellnessDaps(force = false) {
    if (!currentSession) return;
    if (wellnessDapsLoaded && !force) {
      renderWellnessDaps(false);
      return;
    }

    const seq = ++wellnessDapsLoadSeq;
    const authored = getAuthoredArticles(currentSession);
    const postIds = authored.map((a) => a.id).join(',');
    const recipientName = currentSession.name || '';
    const refreshBtn = document.getElementById('wellnessDapsRefreshBtn');

    wellnessDapsLastError = '';
    wellnessDapsNeedsScriptUpdate = false;
    if (refreshBtn) refreshBtn.disabled = true;
    renderWellnessDaps(true);

    try {
      const qs = new URLSearchParams({
        action: 'receivedDaps',
        postIds,
        recipientName,
      });
      const res = await fetch(`/api/community?${qs.toString()}`, {
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(() => null);
      if (seq !== wellnessDapsLoadSeq) return;

      if (!res.ok || !data?.ok) {
        wellnessDapsData = [];
        wellnessDapsNeedsScriptUpdate = data?.code === 'SCRIPT_NEEDS_UPDATE';
        wellnessDapsLastError =
          data?.error || 'Could not load Daps received right now. Please try Refresh in a moment.';
        wellnessDapsLoaded = false;
        renderWellnessDaps(false);
        return;
      }

      wellnessDapsData = Array.isArray(data.daps) ? data.daps : [];
      wellnessDapsLoaded = true;
      renderWellnessDaps(false);
      renderCircleFeed();
    } catch {
      if (seq !== wellnessDapsLoadSeq) return;
      wellnessDapsLastError = 'Could not reach the community service right now. Please try Refresh.';
      wellnessDapsLoaded = false;
      renderWellnessDaps(false);
    } finally {
      if (refreshBtn && seq === wellnessDapsLoadSeq) refreshBtn.disabled = false;
    }
  }

  document.getElementById('wellnessDapsSortPills')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-dap-sort]');
    if (!pill) return;
    wellnessDapsSort = pill.dataset.dapSort || 'count';
    document.querySelectorAll('#wellnessDapsSortPills .filter-pill').forEach((p) => {
      p.classList.toggle('is-active', p === pill);
    });
    renderWellnessDaps(false);
  });

  document.getElementById('wellnessDapsRefreshBtn')?.addEventListener('click', () => {
    loadWellnessDaps(true);
  });

  // ---- Wellness Dashboard: Google Health & Health Snapshot ----
  const GH_AUTO_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
  let googleHealthConfigured = false;
  let ghNeedsReconnect = false;
  let ghAutoSyncInFlight = false;
  let ghAutoSyncAttemptedFor = '';
  let preferredWeightUnit = 'lbs';

  function buildGoogleHealthPatch(parsed) {
    const syncedAt = parsed?.connectedAt || new Date().toISOString();
    const patch = {
      services: { google_health: true },
      googleHealthSyncedAt: syncedAt,
    };
    if (Number(parsed?.restingHr) > 0) {
      patch.restingHr = Number(parsed.restingHr);
      patch.vitalsUpdatedAt = parsed.vitalsUpdatedAt || syncedAt;
    }
    if (Number(parsed?.avgSleepHrs) > 0) {
      patch.avgSleepHrs = Number(parsed.avgSleepHrs);
      if (Number(parsed.sleepNights) > 0) patch.sleepNights = Number(parsed.sleepNights);
      patch.vitalsUpdatedAt = parsed.vitalsUpdatedAt || syncedAt;
    }
    if (Number(parsed?.weightKg) > 0) {
      patch.weightKg = Number(parsed.weightKg);
      patch.weightUpdatedAt = parsed.weightUpdatedAt || syncedAt;
    }
    if (parsed?.latestActivity && parsed.latestActivity.name) {
      patch.latestActivity = parsed.latestActivity;
    }
    return patch;
  }

  function getWeightDisplay(wellness, unit) {
    const kg = Number(wellness?.weightKg);
    if (!Number.isFinite(kg) || kg <= 0) return null;
    if (unit === 'kg') return kg.toFixed(1);
    return (kg * 2.20462262).toFixed(1);
  }

  function renderWellnessSnapshot(session) {
    const w = session?.wellness && typeof session.wellness === 'object' ? session.wellness : {};
    if (w.weightUnit === 'kg' || w.weightUnit === 'lbs') {
      preferredWeightUnit = w.weightUnit;
    }

    document.querySelectorAll('#weightUnitToggle .weight-unit-btn').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.weightUnit === preferredWeightUnit);
    });

    const vitalsDate = formatShortDapDate(w.vitalsUpdatedAt || w.updatedAt);

    const rhrEl = document.getElementById('kpiRhrVal');
    const rhrMetaEl = document.getElementById('kpiRhrMeta');
    if (rhrEl && rhrMetaEl) {
      const rhr = Number(w.restingHr);
      rhrEl.textContent = Number.isFinite(rhr) && rhr > 0 ? String(Math.round(rhr)) : '—';
      rhrMetaEl.textContent = Number.isFinite(rhr) && rhr > 0
        ? (vitalsDate ? `Updated ${vitalsDate}` : 'Saved to your profile')
        : 'Not synced yet';
    }

    const sleepEl = document.getElementById('kpiSleepVal');
    const sleepMetaEl = document.getElementById('kpiSleepMeta');
    if (sleepEl && sleepMetaEl) {
      const sleep = Number(w.avgSleepHrs);
      sleepEl.textContent = Number.isFinite(sleep) && sleep > 0 ? sleep.toFixed(1) : '—';
      if (Number.isFinite(sleep) && sleep > 0) {
        const nightsNote = Number(w.sleepNights) > 0 ? `${w.sleepNights}-night avg` : '';
        sleepMetaEl.textContent = [nightsNote, vitalsDate ? `Updated ${vitalsDate}` : ''].filter(Boolean).join(' · ') || 'Saved to your profile';
      } else {
        sleepMetaEl.textContent = 'Not synced yet';
      }
    }

    const weightEl = document.getElementById('kpiWeightVal');
    const weightUnitEl = document.getElementById('kpiWeightUnit');
    const weightMetaEl = document.getElementById('kpiWeightMeta');
    if (weightEl && weightUnitEl && weightMetaEl) {
      const val = getWeightDisplay(w, preferredWeightUnit);
      weightEl.textContent = val || '—';
      weightUnitEl.textContent = preferredWeightUnit;
      const wDate = formatShortDapDate(w.weightUpdatedAt || w.updatedAt);
      weightMetaEl.textContent = val
        ? (wDate ? `Updated ${wDate}` : 'Saved to your profile')
        : 'Not synced yet';
    }

    const actTitleEl = document.getElementById('kpiActivityTitle');
    const actStatsEl = document.getElementById('kpiActivityStats');
    const actLinkEl = document.getElementById('kpiActivityLink');
    if (actTitleEl && actStatsEl && actLinkEl) {
      const act = w.latestActivity;
      if (act && act.name) {
        actTitleEl.textContent = act.name;
        const parts = [];
        if (Number(act.distanceKm) > 0) parts.push(`${Number(act.distanceKm).toFixed(2)} km`);
        if (act.duration) parts.push(act.duration);
        if (Number(act.elevationM) > 0) parts.push(`+${Math.round(act.elevationM)} m`);
        if (act.date) parts.push(formatShortDapDate(act.date) || act.date);
        actStatsEl.textContent = parts.length ? parts.join(' · ') : 'Workout saved privately';
        if (act.url && /^https?:\/\//i.test(act.url)) {
          actLinkEl.href = act.url;
          actLinkEl.textContent = isStravaUrl(act.url) ? 'View on Strava ↗' : 'View Activity ↗';
          actLinkEl.classList.remove('hidden');
        } else {
          actLinkEl.classList.add('hidden');
        }
      } else {
        actTitleEl.textContent = 'No workout synced yet';
        actStatsEl.textContent = 'Sync with Google Health or log your session';
        actLinkEl.classList.add('hidden');
      }
    }
  }

  function renderGoogleHealthCard(session) {
    const pill = document.getElementById('ghStatusPill');
    const primaryBtn = document.getElementById('ghPrimaryActionBtn');
    const inlineBar = document.getElementById('ghInlineConnectBar');
    const inlineTitle = document.getElementById('ghInlineTitle');
    const inlineSub = document.getElementById('ghInlineSub');
    const bannerBtn = document.getElementById('ghConnectBannerBtn');
    const footer = document.getElementById('ghSyncFooter');
    const footerDot = document.getElementById('ghSyncFooterDot');
    const footerText = document.getElementById('ghSyncFooterText');
    if (!pill || !primaryBtn) return;

    const w = session?.wellness && typeof session.wellness === 'object' ? session.wellness : {};
    const connected = Boolean(w.services?.google_health);
    const hasAnyData =
      Number(w.restingHr) > 0 ||
      Number(w.avgSleepHrs) > 0 ||
      Number(w.weightKg) > 0 ||
      Boolean(w.latestActivity?.name);

    const showInlineBanner = !connected || !hasAnyData;
    inlineBar?.classList.toggle('hidden', !showInlineBanner);
    primaryBtn.classList.toggle('hidden', showInlineBanner);
    footer?.classList.toggle('hidden', !connected);

    if (connected && ghNeedsReconnect) {
      pill.textContent = 'Reconnect Needed';
      pill.className = 'service-status-pill is-warn';
      primaryBtn.textContent = 'Reconnect Google Health';
      if (bannerBtn) bannerBtn.textContent = 'Reconnect Google Health';
      if (inlineTitle) inlineTitle.textContent = 'Reconnect Google Health';
      if (inlineSub) inlineSub.textContent = 'Your Google Health session expired. Reconnect once to resume daily auto-sync.';
      if (footerDot) footerDot.className = 'gh-sync-dot is-warn';
      if (footerText) footerText.textContent = 'Google Health session expired — click Reconnect to resume daily auto-sync.';
    } else if (connected) {
      const syncDate = formatShortDapDate(w.googleHealthSyncedAt || w.updatedAt);
      pill.textContent = syncDate ? `Synced ${syncDate} · Daily Auto-Sync` : 'Connected · Daily Auto-Sync';
      pill.className = 'service-status-pill is-connected';
      primaryBtn.textContent = googleHealthConfigured ? 'Sync Now' : 'Manage';
      if (bannerBtn) bannerBtn.textContent = googleHealthConfigured ? 'Sync with Google Health' : 'Log Manually';
      if (inlineTitle) inlineTitle.textContent = 'Connected — no metrics found yet';
      if (inlineSub) inlineSub.textContent = 'Make sure your Google Health app has recent data, then sync again or log your numbers manually.';
      if (footerDot) footerDot.className = 'gh-sync-dot';
      if (footerText) footerText.textContent = 'Auto-syncs daily from Google Health via an encrypted HttpOnly cookie.';
    } else {
      pill.textContent = googleHealthConfigured ? 'Google Health Ready' : 'OAuth v4 Ready';
      pill.className = 'service-status-pill is-gh';
      primaryBtn.textContent = 'Sync with Google Health';
      if (bannerBtn) bannerBtn.textContent = 'Sync with Google Health';
      if (inlineTitle) {
        inlineTitle.textContent = hasAnyData
          ? 'Keep these metrics synced automatically'
          : 'No health data synced yet';
      }
      if (inlineSub) {
        inlineSub.textContent = 'Pull your resting heart rate, 7-night average sleep, body weight, and latest workout — auto-syncing daily when you visit.';
      }
    }
  }

  function openWellnessMetricsModal(showGhNotice = false) {
    if (!currentSession) return;
    const w = currentSession.wellness && typeof currentSession.wellness === 'object' ? currentSession.wellness : {};
    const isConnected = Boolean(w.services?.google_health);

    const titleEl = document.getElementById('connectServiceTitle');
    const badgeEl = document.getElementById('serviceModalBadge');
    const dotEl = document.getElementById('serviceModalDot');
    const statusBox = document.getElementById('serviceModalStatusBox');
    const oauthBox = document.getElementById('serviceModalGhOAuth');
    const disconnectBtn = document.getElementById('ghDisconnectBtn');
    const launchBtn = document.getElementById('ghOAuthLaunchBtn');
    const errBox = document.getElementById('wmErrorBox');

    errBox?.classList.add('hidden');
    if (dotEl) dotEl.style.background = '#34A853';
    if (badgeEl) badgeEl.textContent = 'Google Health';
    if (launchBtn) {
      launchBtn.textContent = isConnected
        ? (ghNeedsReconnect ? 'Reconnect with Google Health ↗' : 'Re-sync with Google Health ↗')
        : 'Connect with Google Health ↗';
    }
    if (disconnectBtn) {
      disconnectBtn.classList.toggle('hidden', !isConnected);
    }

    if (showGhNotice) {
      titleEl.textContent = 'Connect Google Health';
      if (googleHealthConfigured) {
        statusBox.textContent = 'Authorize read-only Google Health access to pull your resting HR, 7-night average sleep, weight, and latest workout. Once connected, metrics auto-sync daily when you visit.';
      } else {
        statusBox.textContent = 'Live Google Health OAuth v4 is wired up and ready to turn on. Once GOOGLE_HEALTH_CLIENT_ID and GOOGLE_HEALTH_CLIENT_SECRET are added in Vercel (free up to 100 test users), 1-click syncing activates automatically. In the meantime, you can log your metrics manually below.';
      }
      statusBox.classList.remove('hidden');
      oauthBox.classList.toggle('hidden', !googleHealthConfigured);
    } else {
      titleEl.textContent = 'Update Wellness Snapshot';
      statusBox.classList.add('hidden');
      oauthBox.classList.toggle('hidden', !googleHealthConfigured);
    }

    document.getElementById('metricGroupVitals')?.classList.remove('hidden');
    document.getElementById('metricGroupWeight')?.classList.remove('hidden');
    document.getElementById('metricGroupActivity')?.classList.remove('hidden');

    document.getElementById('wmRhr').value = Number(w.restingHr) > 0 ? String(Math.round(Number(w.restingHr))) : '';
    document.getElementById('wmSleep').value = Number(w.avgSleepHrs) > 0 ? String(Number(w.avgSleepHrs)) : '';
    const weightUnit = w.weightUnit === 'kg' ? 'kg' : preferredWeightUnit;
    document.getElementById('wmWeightUnit').value = weightUnit;
    document.getElementById('wmWeight').value = getWeightDisplay(w, weightUnit) || '';

    const act = w.latestActivity || {};
    document.getElementById('wmActName').value = act.name || '';
    document.getElementById('wmActDist').value = Number(act.distanceKm) > 0 ? String(act.distanceKm) : '';
    document.getElementById('wmActDur').value = act.duration || '';
    document.getElementById('wmActUrl').value = act.url || '';

    document.getElementById('connectServiceModal')?.classList.remove('hidden');
  }

  async function maybeAutoSyncGoogleHealth(session) {
    if (!session || !googleHealthConfigured || ghAutoSyncInFlight || ghNeedsReconnect) return;
    if (window.location.search.includes('gh_sync=') || window.location.search.includes('gh_error=')) return;
    if (ghAutoSyncAttemptedFor === session.id) return;

    const w = session.wellness && typeof session.wellness === 'object' ? session.wellness : {};
    if (!w.services?.google_health) return;

    const lastSyncMs = Date.parse(w.googleHealthSyncedAt || '') || 0;
    if (lastSyncMs > 0 && Date.now() - lastSyncMs < GH_AUTO_SYNC_INTERVAL_MS) return;

    ghAutoSyncInFlight = true;
    ghAutoSyncAttemptedFor = session.id;

    try {
      const res = await fetch('/api/google-health?action=autosync', {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      const data = await res.json().catch(() => null);

      if (res.status === 401 || data?.needsReconnect) {
        ghNeedsReconnect = true;
        renderGoogleHealthCard(currentSession);
        return;
      }

      if (res.ok && data?.ok && data.summary) {
        const patch = buildGoogleHealthPatch(data.summary);
        const updated = await HezziAuth.saveWellness(patch);
        currentSession = updated;
        ghNeedsReconnect = false;
        renderWellnessSnapshot(updated);
        renderGoogleHealthCard(updated);
        showToast('Google Health auto-synced for today.');
      }
    } catch {
      // Non-blocking background sync — leave existing snapshot untouched
    } finally {
      ghAutoSyncInFlight = false;
    }
  }

  async function checkGoogleHealthStatus() {
    try {
      const res = await fetch('/api/google-health?action=status', { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        googleHealthConfigured = Boolean(data.configured);
        renderGoogleHealthCard(currentSession);
        if (googleHealthConfigured) {
          maybeAutoSyncGoogleHealth(currentSession);
        }
      }
    } catch {
      // Static preview or offline
    }
  }

  async function handleGoogleHealthCallbackParams() {
    const params = new URLSearchParams(window.location.search);
    const err = params.get('gh_error');
    const syncRaw = params.get('gh_sync');
    if (!err && !syncRaw) return;

    ghAutoSyncAttemptedFor = currentSession?.id || '__callback__';
    ghNeedsReconnect = false;

    const cleanUrl = `${window.location.pathname}${window.location.hash || '#wellness'}`;
    history.replaceState(null, '', cleanUrl);

    if (err) {
      showToast('Could not connect Google Health. Make sure your account is added as a test user and try again.');
      return;
    }

    try {
      const b64 = syncRaw.replace(/-/g, '+').replace(/_/g, '/');
      const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
      const parsed = JSON.parse(atob(padded));
      const patch = buildGoogleHealthPatch(parsed);

      const updated = await HezziAuth.saveWellness(patch);
      currentSession = updated;
      ghAutoSyncAttemptedFor = updated?.id || ghAutoSyncAttemptedFor;
      renderWellnessSnapshot(updated);
      renderGoogleHealthCard(updated);
      showToast('Google Health metrics synced privately!');
    } catch {
      showToast('Google Health connected, but could not save the synced summary.');
    }
  }

  function launchGoogleHealthSync() {
    if (googleHealthConfigured) {
      window.location.href = '/api/google-health?action=connect';
    } else {
      openWellnessMetricsModal(true);
    }
  }

  document.getElementById('wellnessUpdateMetricsBtn')?.addEventListener('click', () => openWellnessMetricsModal(false));
  document.getElementById('ghManageSyncLink')?.addEventListener('click', () => openWellnessMetricsModal(true));
  document.getElementById('ghPrimaryActionBtn')?.addEventListener('click', launchGoogleHealthSync);
  document.getElementById('ghConnectBannerBtn')?.addEventListener('click', launchGoogleHealthSync);

  document.getElementById('ghOAuthLaunchBtn')?.addEventListener('click', () => {
    window.location.href = '/api/google-health?action=connect';
  });

  document.getElementById('ghDisconnectBtn')?.addEventListener('click', async () => {
    if (!currentSession) return;
    try {
      await fetch('/api/google-health?action=disconnect', { credentials: 'same-origin' });
    } catch {
      // Best-effort cookie clear
    }
    try {
      const updated = await HezziAuth.saveWellness({ services: { google_health: false } });
      currentSession = updated;
      ghNeedsReconnect = false;
      ghAutoSyncAttemptedFor = '';
      renderGoogleHealthCard(updated);
      closeModal('connectServiceModal');
      showToast('Google Health disconnected.');
    } catch {
      showToast('Could not update connection status right now.');
    }
  });

  document.getElementById('weightUnitToggle')?.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-weight-unit]');
    if (!btn) return;
    const unit = btn.dataset.weightUnit === 'kg' ? 'kg' : 'lbs';
    if (unit === preferredWeightUnit) return;
    preferredWeightUnit = unit;
    renderWellnessSnapshot(currentSession);
    if (currentSession?.wellness?.weightKg) {
      try {
        const updated = await HezziAuth.saveWellness({ weightUnit: unit });
        currentSession = updated;
      } catch {
        // Non-blocking preference sync
      }
    }
  });

  document.getElementById('wellnessMetricsForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentSession) return;

    const saveBtn = document.getElementById('wmSaveBtn');
    const errBox = document.getElementById('wmErrorBox');
    const errText = document.getElementById('wmErrorText');
    errBox?.classList.add('hidden');

    const patch = {};
    const nowIso = new Date().toISOString();

    const rhrRaw = document.getElementById('wmRhr').value.trim();
    const sleepRaw = document.getElementById('wmSleep').value.trim();
    if (rhrRaw !== '') {
      const rhr = Number(rhrRaw);
      if (!Number.isFinite(rhr) || rhr < 30 || rhr > 140) {
        errText.textContent = 'Enter a resting heart rate between 30 and 140 bpm.';
        errBox?.classList.remove('hidden');
        return;
      }
      patch.restingHr = Math.round(rhr);
    }
    if (sleepRaw !== '') {
      const sleep = Number(sleepRaw);
      if (!Number.isFinite(sleep) || sleep < 1 || sleep > 16) {
        errText.textContent = 'Enter average sleep between 1 and 16 hours.';
        errBox?.classList.remove('hidden');
        return;
      }
      patch.avgSleepHrs = Number(sleep.toFixed(1));
    }
    if (rhrRaw !== '' || sleepRaw !== '') patch.vitalsUpdatedAt = nowIso;

    const wRaw = document.getElementById('wmWeight').value.trim();
    const wUnit = document.getElementById('wmWeightUnit').value === 'kg' ? 'kg' : 'lbs';
    patch.weightUnit = wUnit;
    preferredWeightUnit = wUnit;
    if (wRaw !== '') {
      const wNum = Number(wRaw);
      if (!Number.isFinite(wNum) || wNum < 20 || wNum > 500) {
        errText.textContent = 'Enter a valid weight reading.';
        errBox?.classList.remove('hidden');
        return;
      }
      patch.weightKg = Number((wUnit === 'kg' ? wNum : wNum / 2.20462262).toFixed(2));
      patch.weightUpdatedAt = nowIso;
    }

    const actName = document.getElementById('wmActName').value.trim();
    const actDist = document.getElementById('wmActDist').value.trim();
    const actDur = document.getElementById('wmActDur').value.trim();
    const actUrl = document.getElementById('wmActUrl').value.trim();

    if (actUrl && !/^https?:\/\//i.test(actUrl)) {
      errText.textContent = 'Activity link must start with https:// or http://';
      errBox?.classList.remove('hidden');
      return;
    }
    if (actName || actDist || actDur || actUrl) {
      patch.latestActivity = {
        name: actName || 'Latest Workout',
        distanceKm: actDist ? Number(Number(actDist).toFixed(2)) : 0,
        duration: actDur,
        url: actUrl,
        date: nowIso.slice(0, 10),
      };
    }

    const origLabel = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    try {
      const updated = await HezziAuth.saveWellness(patch);
      currentSession = updated;
      renderWellnessSnapshot(updated);
      renderGoogleHealthCard(updated);
      closeModal('connectServiceModal');
      showToast('Wellness snapshot saved privately.');
    } catch (err) {
      errText.textContent = err?.message || 'Could not save your metrics right now.';
      errBox?.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = origLabel;
    }
  });

  // ---- Member Directory, Public Wellness Profiles & Member Search ----
  let activeMemberSlug = null;
  let memberDirectory = [];
  let memberDirectoryLoaded = false;
  let memberDirectoryLoading = false;

  function slugifyMemberName(name) {
    return String(name || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
  }

  function titleCaseSlug(slug) {
    return String(slug || '')
      .split('-')
      .filter(Boolean)
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(' ');
  }

  function getPublicArticlesForName(name) {
    const target = String(name || '').trim().toLowerCase();
    if (!target) return { stories: [], guides: [], all: [] };
    const stories = (window.HEZZI_DATA.stories || []).filter(
      (s) => String(s.authorName || '').trim().toLowerCase() === target
    );
    const guides = (window.HEZZI_DATA.guides || []).filter(
      (g) => String(g.authorName || '').trim().toLowerCase() === target
    );
    return { stories, guides, all: [...stories, ...guides] };
  }

  function formatMemberCounts(counts) {
    const parts = [];
    if (counts.stories.length > 0) {
      parts.push(`${counts.stories.length} ${counts.stories.length === 1 ? 'story' : 'stories'}`);
    }
    if (counts.guides.length > 0) {
      parts.push(`${counts.guides.length} ${counts.guides.length === 1 ? 'guide' : 'guides'}`);
    }
    return parts.length ? parts.join(' · ') : 'Member';
  }

  function getAllDirectoryMembers() {
    const byKey = new Map();

    const upsert = (entry) => {
      if (!entry || !entry.name) return;
      const rawName = String(entry.name).trim();
      const cleanName = HezziAuth.formatPersonName ? HezziAuth.formatPersonName(rawName) : rawName;
      const key = cleanName.toLowerCase();
      if (!key) return;
      const existing = byKey.get(key) || {
        slug: slugifyMemberName(cleanName),
        name: cleanName,
        imageUrl: '',
        role: 'Member',
        isSelf: false,
      };
      if (entry.imageUrl && !existing.imageUrl) existing.imageUrl = entry.imageUrl;
      if (entry.role && (existing.role === 'Member' || entry.role !== 'Member')) existing.role = entry.role;
      if (entry.isSelf) existing.isSelf = true;
      byKey.set(key, existing);
    };

    // Always include editorial authors from data.js
    const allContent = [
      ...(window.HEZZI_DATA.stories || []),
      ...(window.HEZZI_DATA.guides || []),
    ];
    allContent.forEach((item) => {
      const aName = String(item.authorName || '').trim();
      if (!aName) return;
      const lower = aName.toLowerCase();
      upsert({
        name: aName,
        imageUrl: lower === 'hezzi club' ? 'HEZZI_LOGO_2023.png' : '',
        role:
          lower === 'hezzi club'
            ? 'Official Club Journal'
            : lower === 'winston huang'
              ? 'Founder · HEZZI CLUB'
              : 'Contributor',
      });
    });

    // Include real signed-up Clerk members (public fields only from /api/members)
    memberDirectory.forEach((m) => {
      upsert({
        name: m.name,
        imageUrl: m.imageUrl || '',
        role: m.name.toLowerCase() === 'winston huang' ? 'Founder · HEZZI CLUB' : 'Member',
      });
    });

    // Ensure the signed-in member is always present with their live avatar
    if (currentSession?.name) {
      upsert({
        name: currentSession.name,
        imageUrl: currentSession.picture || '',
        role: currentSession.name.toLowerCase() === 'winston huang' ? 'Founder · HEZZI CLUB' : 'Member',
        isSelf: true,
      });
    }

    const list = Array.from(byKey.values()).map((m) => ({
      ...m,
      counts: getPublicArticlesForName(m.name),
    }));

    // Sort: club authors with published stories first, then alphabetical
    list.sort((a, b) => {
      const diff = b.counts.all.length - a.counts.all.length;
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });

    return list;
  }

  function findMemberBySlugOrName(key) {
    const slug = slugifyMemberName(key);
    if (!slug) return null;
    const all = getAllDirectoryMembers();
    const match = all.find((m) => m.slug === slug || m.name.toLowerCase() === String(key || '').trim().toLowerCase());
    if (match) return match;

    const fallbackName = String(key || '').includes('-') && !String(key || '').includes(' ')
      ? titleCaseSlug(key)
      : String(key || '').trim();
    const counts = getPublicArticlesForName(fallbackName);
    return {
      slug,
      name: fallbackName || 'HEZZI Member',
      imageUrl: '',
      role: 'Member',
      isSelf: Boolean(currentSession && slugifyMemberName(currentSession.name) === slug),
      counts,
    };
  }

  function renderAvatarHtml(member, className) {
    if (member.imageUrl) {
      return `<img src="${escapeHtml(member.imageUrl)}" alt="${escapeHtml(member.name)}">`;
    }
    return escapeHtml(getInitials(member.name));
  }

  async function loadMemberDirectory(force = false) {
    if (memberDirectoryLoading) return;
    if (memberDirectoryLoaded && !force) return;
    memberDirectoryLoading = true;
    try {
      const res = await fetch('/api/members', { headers: { Accept: 'application/json' } });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok && Array.isArray(data.members)) {
        memberDirectory = data.members;
        memberDirectoryLoaded = true;
      }
    } catch {
      // Graceful fallback to editorial authors + current session
    } finally {
      memberDirectoryLoading = false;
      const modal = document.getElementById('memberSearchModal');
      if (modal && !modal.classList.contains('hidden')) {
        renderMemberSearchResults();
      }
      if (activeMemberSlug) {
        renderWellnessProfileView();
      }
    }
  }

  function renderMemberStoriesCards(container, member, isSelf) {
    if (!container) return;
    const articles = member.counts?.all || [];
    if (!articles.length) {
      const firstName = member.name.split(/\s+/)[0] || member.name;
      container.innerHTML = `
        <div class="member-stories-empty">
          <h3>${isSelf ? 'You haven’t published a story yet' : `${escapeHtml(firstName)} hasn’t published a story yet`}</h3>
          <p>${
            isSelf
              ? 'Share a run, hike, or wellness story with the HEZZI crew to feature it on your profile.'
              : 'When they share stories or field guides with HEZZI, they will appear right here.'
          }</p>
          ${
            isSelf
              ? `<button type="button" class="btn btn-primary btn-sm" data-nav="home">Browse Club Stories</button>`
              : `<button type="button" class="btn btn-outline btn-sm" id="memberEmptyBackBtn">← Back to My Wellness</button>`
          }
        </div>`;
      document.getElementById('memberEmptyBackBtn')?.addEventListener('click', () => navigateTo('wellness', true, null));
      return;
    }

    container.innerHTML = articles
      .map((item) => {
        const metaLine = [item.location, item.date].filter(Boolean).join(' · ');
        const mediaHtml = item.image
          ? `<div class="member-story-media">
              <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.alt || item.title)}" style="object-position: ${escapeHtml(item.imagePosition || 'center center')};">
              ${item.tag ? `<span class="tag tag-dark member-story-tag">${escapeHtml(item.tag)}</span>` : ''}
            </div>`
          : '';
        const excerpt = item.excerpt || item.deck || '';
        return `
          <article class="member-story-card">
            ${mediaHtml}
            <div class="member-story-body">
              <div class="member-story-meta">
                <span>${escapeHtml(metaLine || (item.tag || 'Field Guide'))}</span>
                ${item.readTime ? `<span>${escapeHtml(item.readTime)}</span>` : ''}
              </div>
              <h3 class="member-story-title">${escapeHtml(item.title)}</h3>
              ${excerpt ? `<p class="member-story-excerpt">${escapeHtml(excerpt)}</p>` : ''}
              <button type="button" class="btn btn-primary btn-sm" data-open-story="${escapeHtml(item.id)}">Read Story →</button>
            </div>
          </article>`;
      })
      .join('');
  }

  function renderWellnessProfileView() {
    const bannerTag = document.getElementById('wellnessBannerTag');
    const bannerTitle = document.getElementById('wellnessBannerTitle');
    const bannerDesc = document.getElementById('wellnessBannerDesc');
    const memberHeader = document.getElementById('wellnessMemberHeader');
    const snapshotSection = document.getElementById('wellnessSnapshotSection');
    const dapsSection = document.getElementById('wellnessDapsSection');
    const introPanel = document.getElementById('wellnessIntroPanel');
    const storiesEyebrow = document.getElementById('memberStoriesEyebrow');
    const storiesHeading = document.getElementById('memberStoriesHeading');
    const storiesSub = document.getElementById('memberStoriesSub');
    const storiesGrid = document.getElementById('wellnessMemberStoriesGrid');

    const editProfileBtn = document.getElementById('wellnessEditProfileBtn');
    const circleFeedSection = document.getElementById('circleFeedSection');
    const friendToggleBtn = document.getElementById('memberFriendToggleBtn');
    if (activeMemberSlug) {
      const member = findMemberBySlugOrName(activeMemberSlug);
      const firstName = member.name.split(/\s+/)[0] || member.name;

      // STRICT PRIVACY: hide ALL private sections when viewing another individual
      snapshotSection?.classList.add('hidden');
      circleFeedSection?.classList.add('hidden');
      dapsSection?.classList.add('hidden');
      introPanel?.classList.add('hidden');
      editProfileBtn?.classList.add('hidden');
      memberHeader?.classList.remove('hidden');

      if (friendToggleBtn) {
        const added = isFriendSlug(member.slug);
        friendToggleBtn.dataset.toggleFriend = member.slug;
        friendToggleBtn.dataset.friendName = member.name;
        friendToggleBtn.classList.toggle('is-friend', added);
        friendToggleBtn.textContent = added ? '✓ Friends' : '+ Add Friend';
      }

      if (bannerTag) {
        bannerTag.textContent = 'Member Profile';
        bannerTag.className = 'tag tag-green';
      }
      if (bannerTitle) bannerTitle.textContent = member.name;
      if (bannerDesc) {
        bannerDesc.textContent = `Public stories and field guides from ${member.name}. Private Snapshots stay private per individual.`;
      }

      const avatarEl = document.getElementById('memberProfileAvatar');
      if (avatarEl) {
        avatarEl.classList.toggle('is-logo', member.slug === 'hezzi-club');
        avatarEl.innerHTML = renderAvatarHtml(member);
      }
      const nameEl = document.getElementById('memberProfileName');
      if (nameEl) nameEl.textContent = member.name;
      const badgeEl = document.getElementById('memberProfileBadge');
      if (badgeEl) badgeEl.textContent = member.role || 'Member';
      const countsEl = document.getElementById('memberProfileCounts');
      if (countsEl) countsEl.textContent = formatMemberCounts(member.counts);
      const privacyEl = document.getElementById('memberPrivacyNote');
      if (privacyEl) {
        privacyEl.textContent = `Private Snapshot hidden — only visible to ${firstName}.`;
      }

      if (storiesEyebrow) storiesEyebrow.textContent = 'Published Work';
      if (storiesHeading) storiesHeading.textContent = `${firstName}’s Stories & Field Guides`;
      if (storiesSub) storiesSub.textContent = `Click any story below to read, leave encouragement, or send a private Dap.`;

      renderMemberStoriesCards(storiesGrid, member, false);
    } else {
      // Viewing own Wellness Dashboard — show private snapshot, Circle Feed & Daps log
      memberHeader?.classList.add('hidden');
      snapshotSection?.classList.remove('hidden');
      circleFeedSection?.classList.remove('hidden');
      dapsSection?.classList.remove('hidden');
      introPanel?.classList.remove('hidden');
      editProfileBtn?.classList.remove('hidden');
      renderCircleFeed();

      if (bannerTag) {
        bannerTag.textContent = 'Personal Hub';
        bannerTag.className = 'tag tag-yellow';
      }
      if (bannerTitle) bannerTitle.textContent = 'Wellness';
      if (bannerDesc) {
        bannerDesc.textContent =
          'Connect Google Health to sync your key wellness metrics, view Daps received on your stories, and explore other members’ dashboards.';
      }

      const selfMember = currentSession
        ? {
            name: currentSession.name,
            counts: {
              stories: (window.HEZZI_DATA.stories || []).filter((s) =>
                getAuthoredArticles(currentSession).some((a) => a.id === s.id)
              ),
              guides: (window.HEZZI_DATA.guides || []).filter((g) =>
                getAuthoredArticles(currentSession).some((a) => a.id === g.id)
              ),
              all: getAuthoredArticles(currentSession),
            },
          }
        : { name: 'Member', counts: { stories: [], guides: [], all: [] } };

      if (storiesEyebrow) storiesEyebrow.textContent = 'Your Published Work';
      if (storiesHeading) storiesHeading.textContent = 'Your Stories & Field Guides';
      if (storiesSub) storiesSub.textContent = 'Public stories visible when other members visit your Wellness dashboard.';
      renderMemberStoriesCards(storiesGrid, selfMember, true);
    }
  }

  function openMemberProfile(nameOrSlug) {
    const slug = slugifyMemberName(nameOrSlug);
    if (!slug) return;
    closeAllModals();
    navigateTo('wellness', true, slug);
  }

  function renderMemberSearchResults() {
    const input = document.getElementById('memberSearchInput');
    const clearBtn = document.getElementById('memberSearchClearBtn');
    const statusEl = document.getElementById('memberSearchStatus');
    const resultsEl = document.getElementById('memberSearchResults');
    if (!resultsEl || !statusEl) return;

    const query = String(input?.value || '').trim().toLowerCase();
    clearBtn?.classList.toggle('hidden', !query);

    const interactions = getInteractionScoreMap();
    const all = getAllDirectoryMembers();
    const filtered = (query
      ? all.filter(
          (m) =>
            m.name.toLowerCase().includes(query) ||
            String(m.role || '').toLowerCase().includes(query)
        )
      : [...all]
    ).sort((a, b) => {
      const af = isFriendSlug(a.slug) ? 1 : 0;
      const bf = isFriendSlug(b.slug) ? 1 : 0;
      if (af !== bf) return bf - af;
      const ai = interactions.get(a.slug) || 0;
      const bi = interactions.get(b.slug) || 0;
      if (ai !== bi) return bi - ai;
      const diff = b.counts.all.length - a.counts.all.length;
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    });

    if (memberDirectoryLoading && !memberDirectoryLoaded) {
      statusEl.textContent = 'Loading members…';
    } else {
      statusEl.textContent = query
        ? `${filtered.length} ${filtered.length === 1 ? 'member' : 'members'} matching “${query}”`
        : `${filtered.length} ${filtered.length === 1 ? 'profile' : 'profiles'} in the community`;
    }

    if (!filtered.length) {
      resultsEl.innerHTML = `<div class="member-search-empty">No members found matching “${escapeHtml(query)}”. Try another first or last name.</div>`;
      return;
    }

    resultsEl.innerHTML = filtered
      .map((m) => {
        const added = isFriendSlug(m.slug);
        const dapScore = interactions.get(m.slug) || 0;
        const metaParts = [m.isSelf ? 'You' : m.role];
        if (m.counts.all.length > 0) metaParts.push(formatMemberCounts(m.counts));
        if (!m.isSelf && dapScore > 0) metaParts.push(`${dapScore} Dap${dapScore === 1 ? '' : 's'} exchanged`);
        const logoCls = m.slug === 'hezzi-club' ? ' is-logo' : '';
        const actionHtml = m.isSelf
          ? `<span class="member-result-arrow">View →</span>`
          : `<button type="button" class="btn-friend btn-friend--compact${added ? ' is-friend' : ''}" data-toggle-friend="${escapeHtml(m.slug)}" data-friend-name="${escapeHtml(m.name)}">${added ? '✓ Friend' : '+ Add'}</button>`;
        return `
          <div class="member-result-row" role="listitem">
            <button type="button" class="member-result-card" data-open-member="${escapeHtml(m.slug)}">
              <span class="member-result-avatar${logoCls}" aria-hidden="true">${renderAvatarHtml(m)}</span>
              <span class="member-result-info">
                <span class="member-result-name">${escapeHtml(m.name)}</span>
                <span class="member-result-meta">${escapeHtml(metaParts.join(' · '))}</span>
              </span>
            </button>
            ${actionHtml}
          </div>`;
      })
      .join('');
  }

  function openMemberSearchModal() {
    closeMobileDrawer();
    const modal = document.getElementById('memberSearchModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    loadMemberDirectory();
    renderMemberSearchResults();
    const input = document.getElementById('memberSearchInput');
    if (input) {
      setTimeout(() => input.focus(), 40);
    }
  }

  document.getElementById('openMemberSearchBtn')?.addEventListener('click', openMemberSearchModal);
  document.getElementById('mobileOpenMemberSearchBtn')?.addEventListener('click', openMemberSearchModal);
  document.getElementById('wellnessFindMembersBtn')?.addEventListener('click', openMemberSearchModal);
  document.getElementById('memberBackToSelfBtn')?.addEventListener('click', () => navigateTo('wellness', true, null));

  document.getElementById('memberSearchInput')?.addEventListener('input', renderMemberSearchResults);
  document.getElementById('memberSearchClearBtn')?.addEventListener('click', () => {
    const input = document.getElementById('memberSearchInput');
    if (input) {
      input.value = '';
      input.focus();
    }
    renderMemberSearchResults();
  });

  // ---- Close Circle (Friends), Interactions & Local Story Feed ----
  let circleFeedFilter = 'circle';

  function getFriendsList(session = currentSession) {
    const raw = session?.social?.friends;
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const out = [];
    raw.forEach((f) => {
      if (!f) return;
      const name = String(f.name || f.slug || '').trim();
      const slug = slugifyMemberName(f.slug || name);
      if (!slug || seen.has(slug)) return;
      seen.add(slug);
      out.push({
        slug,
        name: HezziAuth.formatPersonName ? HezziAuth.formatPersonName(name || titleCaseSlug(slug)) : name,
        addedAt: f.addedAt || '',
      });
    });
    return out;
  }

  function isFriendSlug(slug, session = currentSession) {
    const target = slugifyMemberName(slug);
    if (!target) return false;
    return getFriendsList(session).some((f) => f.slug === target);
  }

  function getInteractionScoreMap() {
    const scores = new Map();
    if (!Array.isArray(wellnessDapsData)) return scores;
    wellnessDapsData.forEach((dap) => {
      const slug = slugifyMemberName(dap?.giverName || '');
      if (!slug) return;
      scores.set(slug, (scores.get(slug) || 0) + 1);
    });
    return scores;
  }

  function getMemberLocationLabel(session = currentSession) {
    return String(session?.social?.location?.label || session?.social?.location || '').trim();
  }

  function isStoryLocal(article, locationLabel) {
    const locStr = String(locationLabel || '').trim().toLowerCase();
    const storyLoc = String(article?.location || '').trim().toLowerCase();
    if (!locStr || !storyLoc) return false;
    const userTokens = locStr
      .split(/[\s,/-]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3 && !['the', 'and', 'area', 'city'].includes(t));
    if (!userTokens.length) return false;
    return userTokens.some((tok) => storyLoc.includes(tok));
  }

  async function toggleFriend(slugOrName, displayName, btnEl) {
    if (!currentSession) return;
    const slug = slugifyMemberName(slugOrName);
    if (!slug) return;
    const selfSlug = slugifyMemberName(currentSession.name);
    if (slug === selfSlug) return;

    const current = getFriendsList(currentSession);
    const exists = current.some((f) => f.slug === slug);
    const resolvedMember = findMemberBySlugOrName(slugOrName);
    const cleanName = HezziAuth.formatPersonName
      ? HezziAuth.formatPersonName(displayName || resolvedMember?.name || titleCaseSlug(slug))
      : displayName || resolvedMember?.name || titleCaseSlug(slug);

    const nextFriends = exists
      ? current.filter((f) => f.slug !== slug)
      : [{ slug, name: cleanName, addedAt: new Date().toISOString() }, ...current];

    if (btnEl) btnEl.disabled = true;
    try {
      const updated = await HezziAuth.saveSocial({ friends: nextFriends });
      currentSession = updated;
      showToast(exists ? `Removed ${cleanName} from your circle.` : `Added ${cleanName} to your circle!`);

      // Update profile header toggle button if viewing this member
      const profileBtn = document.getElementById('memberFriendToggleBtn');
      if (profileBtn && slugifyMemberName(profileBtn.dataset.toggleFriend || '') === slug) {
        const added = !exists;
        profileBtn.classList.toggle('is-friend', added);
        profileBtn.textContent = added ? '✓ Friends' : '+ Add Friend';
      }

      const modal = document.getElementById('memberSearchModal');
      if (modal && !modal.classList.contains('hidden')) {
        renderMemberSearchResults();
      }
      if (!activeMemberSlug) {
        renderCircleFeed();
      }
    } catch (err) {
      showToast(err?.message || 'Could not update your circle right now.');
    } finally {
      if (btnEl) btnEl.disabled = false;
    }
  }

  function renderCircleFeed() {
    const stripEl = document.getElementById('circleFriendsStrip');
    const locBarEl = document.getElementById('circleLocationBar');
    const gridEl = document.getElementById('circleFeedGrid');
    const subEl = document.getElementById('circleFeedSub');
    if (!stripEl || !gridEl || !locBarEl || !currentSession) return;

    const friends = getFriendsList(currentSession);
    const friendSlugs = new Set(friends.map((f) => f.slug));
    const interactions = getInteractionScoreMap();
    const locationLabel = getMemberLocationLabel(currentSession);
    const directory = getAllDirectoryMembers();
    const dirBySlug = new Map(directory.map((m) => [m.slug, m]));

    if (subEl) {
      if (friends.length) {
        subEl.textContent = `Stay up to date on stories from your ${friends.length} ${friends.length === 1 ? 'friend' : 'friends'} and the people you interact with most.`;
      } else {
        subEl.textContent = 'Add friends to build a personal feed of stories from your close circle.';
      }
    }

    // Location bar (future geo-targeting foundation)
    if (locationLabel) {
      locBarEl.innerHTML = `
        <span class="circle-location-pill">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
          ${escapeHtml(locationLabel)}
        </span>
        <button type="button" id="circleSetLocationLink" class="circle-location-link">Change</button>`;
    } else {
      locBarEl.innerHTML = `
        <span>Add your city/region to highlight local wellness stories.</span>
        <button type="button" id="circleSetLocationLink" class="circle-location-link">Set location</button>`;
    }
    document.getElementById('circleSetLocationLink')?.addEventListener('click', openProfileEditModal);

    // Friends horizontal chip strip
    const friendChips = friends.map((f) => {
      const m = dirBySlug.get(f.slug) || { slug: f.slug, name: f.name, imageUrl: '' };
      const logoCls = m.slug === 'hezzi-club' ? ' is-logo' : '';
      return `
        <button type="button" class="circle-friend-chip" data-open-member="${escapeHtml(m.slug)}">
          <span class="circle-friend-avatar${logoCls}" aria-hidden="true">${renderAvatarHtml(m)}</span>
          <span>${escapeHtml(m.name)}</span>
        </button>`;
    });
    friendChips.push(
      `<button type="button" class="circle-add-chip" id="circleAddFriendsChip">+ Find Members</button>`
    );
    stripEl.innerHTML = friendChips.join('');
    document.getElementById('circleAddFriendsChip')?.addEventListener('click', openMemberSearchModal);

    // Collect stories & guides for Circle / Local feed
    const allArticles = [
      ...(window.HEZZI_DATA.stories || []),
      ...(window.HEZZI_DATA.guides || []),
    ];

    let feedItems = [];
    if (circleFeedFilter === 'local') {
      feedItems = locationLabel
        ? allArticles.filter((a) => isStoryLocal(a, locationLabel))
        : [];
    } else {
      const circleSet = new Set(friendSlugs);
      // Include authors the user has actively interacted with via Daps too
      interactions.forEach((count, slug) => {
        if (count > 0) circleSet.add(slug);
      });
      feedItems = allArticles.filter((a) => circleSet.has(slugifyMemberName(a.authorName || '')));
    }

    if (feedItems.length) {
      gridEl.innerHTML = feedItems
        .map((item) => {
          const authorName = item.authorName || 'HEZZI CLUB';
          const authorSlug = slugifyMemberName(authorName);
          const authorInfo = dirBySlug.get(authorSlug) || { slug: authorSlug, name: authorName, imageUrl: '' };
          const logoCls = authorSlug === 'hezzi-club' ? ' is-logo' : '';
          const localMatch = isStoryLocal(item, locationLabel);
          const mediaHtml = item.image
            ? `<div class="member-story-media">
                <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.alt || item.title)}" style="object-position: ${escapeHtml(item.imagePosition || 'center center')};">
                ${item.tag ? `<span class="tag tag-dark member-story-tag">${escapeHtml(item.tag)}</span>` : ''}
              </div>`
            : '';
          const excerpt = item.excerpt || item.deck || '';
          return `
            <article class="member-story-card">
              ${mediaHtml}
              <div class="member-story-body">
                <div class="member-story-meta">
                  <button type="button" class="circle-author-inline" data-open-member="${escapeHtml(authorSlug)}">
                    <span class="circle-friend-avatar${logoCls}" aria-hidden="true">${renderAvatarHtml(authorInfo)}</span>
                    <span>${escapeHtml(authorName)}</span>
                  </button>
                  ${localMatch ? `<span class="local-match-pill">Local</span>` : (item.date ? `<span>${escapeHtml(item.date)}</span>` : '')}
                </div>
                <h3 class="member-story-title">${escapeHtml(item.title)}</h3>
                ${excerpt ? `<p class="member-story-excerpt">${escapeHtml(excerpt)}</p>` : ''}
                <button type="button" class="btn btn-primary btn-sm" data-open-story="${escapeHtml(item.id)}">Read Story →</button>
              </div>
            </article>`;
        })
        .join('');
      return;
    }

    // Empty state — show helpful suggestions (ranked by interaction score + authors)
    if (circleFeedFilter === 'local' && !locationLabel) {
      gridEl.innerHTML = `
        <div class="circle-suggestions-box">
          <div class="circle-suggestions-title">Set your city or region to unlock local stories</div>
          <p class="circle-suggestions-sub">Add a private city/region (like “Toronto, Ontario” or “Markham, Ontario”) in Edit Profile so nearby runs, hikes, and future local friend suggestions show up here.</p>
          <div><button type="button" class="btn btn-primary btn-sm" id="circleEmptyLocationBtn">Set City / Region</button></div>
        </div>`;
      document.getElementById('circleEmptyLocationBtn')?.addEventListener('click', openProfileEditModal);
      return;
    }

    if (circleFeedFilter === 'local' && locationLabel) {
      gridEl.innerHTML = `
        <div class="circle-suggestions-box">
          <div class="circle-suggestions-title">No local stories matching “${escapeHtml(locationLabel)}” yet</div>
          <p class="circle-suggestions-sub">As members publish runs, hikes, and wellness recaps near ${escapeHtml(locationLabel)}, they will appear right here automatically.</p>
        </div>`;
      return;
    }

    const suggestions = directory
      .filter((m) => !m.isSelf && !friendSlugs.has(m.slug))
      .sort((a, b) => {
        const ai = interactions.get(a.slug) || 0;
        const bi = interactions.get(b.slug) || 0;
        if (ai !== bi) return bi - ai;
        return b.counts.all.length - a.counts.all.length;
      })
      .slice(0, 4);

    const suggCards = suggestions
      .map((m) => {
        const logoCls = m.slug === 'hezzi-club' ? ' is-logo' : '';
        const metaParts = [m.counts.all.length ? formatMemberCounts(m.counts) : m.role];
        const dapScore = interactions.get(m.slug) || 0;
        if (dapScore > 0) metaParts.unshift(`${dapScore} Dap${dapScore === 1 ? '' : 's'}`);
        return `
          <div class="member-result-row">
            <button type="button" class="member-result-card" data-open-member="${escapeHtml(m.slug)}">
              <span class="member-result-avatar${logoCls}" aria-hidden="true">${renderAvatarHtml(m)}</span>
              <span class="member-result-info">
                <span class="member-result-name">${escapeHtml(m.name)}</span>
                <span class="member-result-meta">${escapeHtml(metaParts.join(' · '))}</span>
              </span>
            </button>
            <button type="button" class="btn-friend btn-friend--compact" data-toggle-friend="${escapeHtml(m.slug)}" data-friend-name="${escapeHtml(m.name)}">+ Add</button>
          </div>`;
      })
      .join('');

    gridEl.innerHTML = `
      <div class="circle-suggestions-box">
        <div class="circle-suggestions-title">${friends.length ? 'No stories from your circle yet' : 'Build your close circle'}</div>
        <p class="circle-suggestions-sub">${
          friends.length
            ? 'Add storytellers or check back as your friends publish runs, hikes, and wellness recaps.'
            : 'Add friends or authors below to pull their stories right into your personal Wellness feed.'
        }</p>
        ${suggCards ? `<div class="circle-suggestions-grid">${suggCards}</div>` : ''}
      </div>`;
  }

  document.getElementById('circleFeedFilterPills')?.addEventListener('click', (e) => {
    const pill = e.target.closest('[data-circle-filter]');
    if (!pill) return;
    circleFeedFilter = pill.dataset.circleFilter === 'local' ? 'local' : 'circle';
    document.querySelectorAll('#circleFeedFilterPills .filter-pill').forEach((p) => {
      p.classList.toggle('is-active', p === pill);
    });
    renderCircleFeed();
  });

  // ---- Edit Profile Modal & Interactive Avatar Cropper ----
  const CROP_VIEW_SIZE = 240;
  const CROP_OUTPUT_SIZE = 256;
  const cropState = {
    img: null,
    zoom: 1,
    offsetX: 0,
    offsetY: 0,
    dragging: false,
    startX: 0,
    startY: 0,
    startOffsetX: 0,
    startOffsetY: 0,
  };

  function getCropDrawMetrics(size) {
    if (!cropState.img) return null;
    const iw = cropState.img.naturalWidth || cropState.img.width;
    const ih = cropState.img.naturalHeight || cropState.img.height;
    if (!iw || !ih) return null;
    const baseScale = Math.max(size / iw, size / ih);
    const scale = baseScale * cropState.zoom;
    const drawW = iw * scale;
    const drawH = ih * scale;
    const maxShiftX = Math.max(0, (drawW - size) / 2);
    const maxShiftY = Math.max(0, (drawH - size) / 2);
    cropState.offsetX = Math.max(-maxShiftX, Math.min(maxShiftX, cropState.offsetX));
    cropState.offsetY = Math.max(-maxShiftY, Math.min(maxShiftY, cropState.offsetY));
    const dx = (size - drawW) / 2 + cropState.offsetX;
    const dy = (size - drawH) / 2 + cropState.offsetY;
    return { dx, dy, drawW, drawH };
  }

  function renderAvatarCropCanvas() {
    const canvas = document.getElementById('avatarCropCanvas');
    if (!canvas || !cropState.img) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = Math.round(CROP_VIEW_SIZE * dpr);
    if (canvas.width !== px || canvas.height !== px) {
      canvas.width = px;
      canvas.height = px;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, CROP_VIEW_SIZE, CROP_VIEW_SIZE);
    const m = getCropDrawMetrics(CROP_VIEW_SIZE);
    if (!m) return;
    ctx.drawImage(cropState.img, m.dx, m.dy, m.drawW, m.drawH);
  }

  function exportCroppedAvatarDataUrl() {
    if (!cropState.img) return null;
    const out = document.createElement('canvas');
    out.width = CROP_OUTPUT_SIZE;
    out.height = CROP_OUTPUT_SIZE;
    const ctx = out.getContext('2d');
    const ratio = CROP_OUTPUT_SIZE / CROP_VIEW_SIZE;
    const m = getCropDrawMetrics(CROP_VIEW_SIZE);
    if (!m) return null;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, CROP_OUTPUT_SIZE, CROP_OUTPUT_SIZE);
    ctx.drawImage(
      cropState.img,
      m.dx * ratio,
      m.dy * ratio,
      m.drawW * ratio,
      m.drawH * ratio
    );
    return out.toDataURL('image/jpeg', 0.88);
  }

  function dataUrlToFile(dataUrl, filename) {
    const parts = dataUrl.split(',');
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8 = new Uint8Array(n);
    while (n--) u8[n] = bstr.charCodeAt(n);
    return new File([u8], filename, { type: mime });
  }

  function resetCropperSelection() {
    cropState.img = null;
    cropState.zoom = 1;
    cropState.offsetX = 0;
    cropState.offsetY = 0;
    cropState.dragging = false;
    const input = document.getElementById('profilePhotoInput');
    if (input) input.value = '';
    const zoom = document.getElementById('avatarCropZoom');
    if (zoom) zoom.value = '1';
    document.getElementById('avatarCropperWrap')?.classList.add('hidden');
    document.getElementById('profilePhotoClearBtn')?.classList.add('hidden');
  }

  function openProfileEditModal() {
    if (!currentSession) return;
    closeMobileDrawer();
    resetCropperSelection();

    const errBox = document.getElementById('profileErrorBox');
    errBox?.classList.add('hidden');

    const avatarEl = document.getElementById('profileCurrentAvatar');
    if (avatarEl) {
      avatarEl.innerHTML = currentSession.picture
        ? `<img src="${escapeHtml(currentSession.picture)}" alt="${escapeHtml(currentSession.name)}">`
        : escapeHtml(getInitials(currentSession.name));
    }

    const parts = String(currentSession.name || '').trim().split(/\s+/).filter(Boolean);
    const firstInput = document.getElementById('profileFirstName');
    const lastInput = document.getElementById('profileLastName');
    const locInput = document.getElementById('profileLocation');
    if (firstInput) firstInput.value = currentSession.firstName || parts[0] || '';
    if (lastInput) lastInput.value = currentSession.lastName || parts.slice(1).join(' ') || '';
    if (locInput) locInput.value = getMemberLocationLabel(currentSession);

    document.getElementById('profileEditModal')?.classList.remove('hidden');
  }

  document.getElementById('wellnessEditProfileBtn')?.addEventListener('click', openProfileEditModal);
  document.getElementById('mobileEditProfileNavBtn')?.addEventListener('click', openProfileEditModal);
  document.getElementById('mobileUserEmail')?.addEventListener('click', openProfileEditModal);

  document.getElementById('profileFirstName')?.addEventListener('blur', (e) => {
    if (HezziAuth.formatPersonName) e.target.value = HezziAuth.formatPersonName(e.target.value);
  });
  document.getElementById('profileLastName')?.addEventListener('blur', (e) => {
    if (HezziAuth.formatPersonName) e.target.value = HezziAuth.formatPersonName(e.target.value);
  });

  document.getElementById('profilePhotoInput')?.addEventListener('change', (e) => {
    const errBox = document.getElementById('profileErrorBox');
    const errText = document.getElementById('profileErrorText');
    errBox?.classList.add('hidden');

    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      errText.textContent = 'Please choose a JPG, PNG, or WebP photo.';
      errBox?.classList.remove('hidden');
      resetCropperSelection();
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      errText.textContent = 'Please choose a photo smaller than 10 MB.';
      errBox?.classList.remove('hidden');
      resetCropperSelection();
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        cropState.img = img;
        cropState.zoom = 1;
        cropState.offsetX = 0;
        cropState.offsetY = 0;
        const zoom = document.getElementById('avatarCropZoom');
        if (zoom) zoom.value = '1';
        document.getElementById('avatarCropperWrap')?.classList.remove('hidden');
        document.getElementById('profilePhotoClearBtn')?.classList.remove('hidden');
        renderAvatarCropCanvas();
      };
      img.onerror = () => {
        errText.textContent = 'Could not load that image file. Please try another photo.';
        errBox?.classList.remove('hidden');
        resetCropperSelection();
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });

  document.getElementById('profilePhotoClearBtn')?.addEventListener('click', resetCropperSelection);

  document.getElementById('avatarCropZoom')?.addEventListener('input', (e) => {
    cropState.zoom = Number(e.target.value) || 1;
    renderAvatarCropCanvas();
  });

  document.getElementById('avatarCropResetBtn')?.addEventListener('click', () => {
    cropState.zoom = 1;
    cropState.offsetX = 0;
    cropState.offsetY = 0;
    const zoom = document.getElementById('avatarCropZoom');
    if (zoom) zoom.value = '1';
    renderAvatarCropCanvas();
  });

  const cropStage = document.getElementById('avatarCropStage');
  if (cropStage) {
    cropStage.addEventListener('pointerdown', (e) => {
      if (!cropState.img) return;
      cropState.dragging = true;
      cropState.startX = e.clientX;
      cropState.startY = e.clientY;
      cropState.startOffsetX = cropState.offsetX;
      cropState.startOffsetY = cropState.offsetY;
      cropStage.setPointerCapture?.(e.pointerId);
    });
    cropStage.addEventListener('pointermove', (e) => {
      if (!cropState.dragging || !cropState.img) return;
      cropState.offsetX = cropState.startOffsetX + (e.clientX - cropState.startX);
      cropState.offsetY = cropState.startOffsetY + (e.clientY - cropState.startY);
      renderAvatarCropCanvas();
    });
    const endDrag = () => { cropState.dragging = false; };
    cropStage.addEventListener('pointerup', endDrag);
    cropStage.addEventListener('pointercancel', endDrag);
    cropStage.addEventListener('pointerleave', endDrag);
  }

  document.getElementById('profileEditForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!currentSession) return;

    const errBox = document.getElementById('profileErrorBox');
    const errText = document.getElementById('profileErrorText');
    const saveBtn = document.getElementById('profileSaveBtn');
    errBox?.classList.add('hidden');

    const rawFirst = document.getElementById('profileFirstName').value.trim();
    const rawLast = document.getElementById('profileLastName').value.trim();
    const firstName = HezziAuth.formatPersonName ? HezziAuth.formatPersonName(rawFirst) : rawFirst;
    const lastName = HezziAuth.formatPersonName ? HezziAuth.formatPersonName(rawLast) : rawLast;

    if (!firstName) {
      errText.textContent = 'Please enter your first name.';
      errBox?.classList.remove('hidden');
      return;
    }

    const origLabel = saveBtn.textContent;
    saveBtn.disabled = true;

    try {
      let updatedSession = currentSession;
      let photoUpdated = false;

      if (cropState.img) {
        saveBtn.textContent = 'Screening photo…';
        const dataUrl = exportCroppedAvatarDataUrl();
        const modRes = await fetch('/api/avatar-moderation', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            imageDataUrl: dataUrl,
            memberName: `${firstName} ${lastName}`.trim(),
            memberEmail: currentSession.email || '',
            memberId: currentSession.id || '',
          }),
        });
        const modData = await modRes.json().catch(() => null);

        if (!modRes.ok || !modData?.allowed) {
          errText.textContent =
            modData?.error || 'Photo could not pass safety screening and was blocked from uploading.';
          errBox?.classList.remove('hidden');
          return;
        }

        saveBtn.textContent = 'Uploading photo…';
        const file = dataUrlToFile(dataUrl, 'avatar.jpg');
        updatedSession = await HezziAuth.updateProfileImage(file);
        photoUpdated = true;
      }

      const nameChanged =
        firstName !== (currentSession.firstName || '') ||
        lastName !== (currentSession.lastName || '');
      if (nameChanged) {
        saveBtn.textContent = 'Saving name…';
        updatedSession = await HezziAuth.updateProfileName({ firstName, lastName });
      }

      const rawLoc = String(document.getElementById('profileLocation')?.value || '').trim().slice(0, 60);
      const prevLoc = getMemberLocationLabel(currentSession);
      if (rawLoc !== prevLoc) {
        saveBtn.textContent = 'Saving location…';
        updatedSession = await HezziAuth.saveSocial({
          location: rawLoc ? { label: rawLoc } : null,
        });
      }

      syncSessionProfile(updatedSession);
      loadMemberDirectory(true);
      if (document.getElementById('view-wellness') && !document.getElementById('view-wellness').classList.contains('hidden')) {
        renderWellnessProfileView();
      }
      resetCropperSelection();
      closeModal('profileEditModal');
      showToast(photoUpdated ? 'Profile photo & details updated!' : 'Profile updated!');
    } catch (err) {
      errText.textContent = err?.message || 'Could not update your profile right now.';
      errBox?.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = origLabel;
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
