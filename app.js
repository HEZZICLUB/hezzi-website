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
    if (contactEmail && !contactEmail.value) contactEmail.value = session.email;
    if (contactName && !contactName.value) contactName.value = session.name;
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
    hydrateWaitlistState();
    renderEvents();

    const hashView = window.location.hash.replace('#', '').toLowerCase();
    navigateTo(VALID_VIEWS.includes(hashView) ? hashView : 'home', false);
  }

  function showSignInGate() {
    currentSession = null;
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
      showToast('Signed out of HEZZI Club.');
    } catch {
      showToast('Could not sign out. Please refresh and try again.');
    }
  });

  document.getElementById('mobileSignOutBtn').addEventListener('click', async () => {
    closeMobileDrawer();
    try {
      await HezziAuth.signOut();
      showToast('Signed out of HEZZI Club.');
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

    if (e.target.closest('[data-open-submit-story]')) {
      openSubmitStoryModal();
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

    if (e.target.classList.contains('modal-backdrop') && backdropMouseDownTarget === e.target) {
      closeAllModals();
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
          <div class="guide-meta">${escapeHtml(guide.date)} · ${escapeHtml(guide.readTime || '3 min read')}</div>
          <h3 class="guide-title">${escapeHtml(guide.title)}</h3>
          <p class="guide-excerpt">${escapeHtml(guide.excerpt)}</p>
          <span class="guide-cta">${escapeHtml(ctaText)}</span>
        </div>
      </button>`;
  }

  function renderActionLink(link) {
    if (link.soon) {
      return `<span class="mag-cta-btn mag-cta-btn--soon">${escapeHtml(link.label)}</span>`;
    }
    const cls = link.primary ? 'mag-cta-btn mag-cta-btn--primary' : 'mag-cta-btn';
    if (link.storyId) {
      return `<button type="button" class="${cls}" data-open-story="${escapeHtml(link.storyId)}">${escapeHtml(link.label)}</button>`;
    }
    if (link.nav) {
      return `<button type="button" class="${cls}" data-nav="${escapeHtml(link.nav)}">${escapeHtml(link.label)}</button>`;
    }
    if (link.url) {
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
                  return `<a href="${escapeHtml(l.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">${escapeHtml(l.label)}</a>`;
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
    document.getElementById('storyModalByline').textContent = article.byline || 'HEZZI Club Field Journal';
    document.getElementById('storyModalMeta').textContent = [article.location, article.date, article.readTime]
      .filter(Boolean)
      .join(' · ');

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

    document.getElementById('storyModal').classList.remove('hidden');
    const scroller = document.getElementById('storyModalScroll');
    if (scroller) scroller.scrollTop = 0;
    updateReadingProgress();
  }

  function openArchiveModal(archiveId) {
    const item = window.HEZZI_DATA.archives.find((a) => a.id === archiveId);
    if (!item) return;

    const archiveImg = document.getElementById('archiveModalImg');
    archiveImg.src = item.image;
    archiveImg.alt = item.alt;
    archiveImg.style.objectPosition = item.imagePosition || 'center center';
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

  // ---- Submit Your Story Modal ----
  const STORY_SUBMISSIONS_KEY = 'hezzi_story_submissions_v1';
  let storyPhotoPreviewUrl = null;
  let selectedStoryPhotoName = '';

  function clearStoryPhotoPreview() {
    if (storyPhotoPreviewUrl) {
      URL.revokeObjectURL(storyPhotoPreviewUrl);
      storyPhotoPreviewUrl = null;
    }
    selectedStoryPhotoName = '';
    const input = document.getElementById('storySubmitPhoto');
    if (input) input.value = '';
    document.getElementById('storyPhotoPreviewWrap')?.classList.add('hidden');
    const previewImg = document.getElementById('storyPhotoPreviewImg');
    if (previewImg) previewImg.src = '';
    const labelText = document.getElementById('storyPhotoLabelText');
    if (labelText) labelText.textContent = 'Choose a photo from your device';
  }

  function openSubmitStoryModal() {
    const nameInput = document.getElementById('storySubmitName');
    const emailInput = document.getElementById('storySubmitEmail');
    if (currentSession) {
      nameInput.value = currentSession.name || '';
      emailInput.value = currentSession.email || '';
    }
    document.getElementById('storySubmitSuccessBox').classList.add('hidden');
    document.getElementById('submitStoryModal').classList.remove('hidden');
  }

  document.getElementById('storySubmitPhoto')?.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) {
      clearStoryPhotoPreview();
      return;
    }
    if (storyPhotoPreviewUrl) {
      URL.revokeObjectURL(storyPhotoPreviewUrl);
    }
    storyPhotoPreviewUrl = URL.createObjectURL(file);
    selectedStoryPhotoName = file.name;
    document.getElementById('storyPhotoPreviewImg').src = storyPhotoPreviewUrl;
    document.getElementById('storyPhotoPreviewName').textContent = file.name;
    document.getElementById('storyPhotoPreviewWrap').classList.remove('hidden');
    document.getElementById('storyPhotoLabelText').textContent = 'Change selected photo';
  });

  document.getElementById('storyPhotoClearBtn')?.addEventListener('click', clearStoryPhotoPreview);

  document.getElementById('submitStoryForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('storySubmitName').value.trim();
    const email = document.getElementById('storySubmitEmail').value.trim();
    const title = document.getElementById('storySubmitTitle').value.trim();
    const story = document.getElementById('storySubmitBody').value.trim();
    const photoNote = selectedStoryPhotoName ? `\nPhoto to attach: ${selectedStoryPhotoName}` : '';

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

    const subject = encodeURIComponent(`[HEZZI Story] ${title} — ${name}`);
    const body = encodeURIComponent(
      `Name: ${name}\nEmail: ${email}\nTitle / Activity: ${title}${photoNote}\n\n${story}`
    );
    document.getElementById('storySubmitMailLink').href = `mailto:info@hezziclub.com?subject=${subject}&body=${body}`;
    document.getElementById('storySubmitPhotoNote').classList.toggle('hidden', !selectedStoryPhotoName);
    const successBox = document.getElementById('storySubmitSuccessBox');
    successBox.classList.remove('hidden');
    successBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    showToast('Story draft prepared for info@hezziclub.com');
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
          <img src="${escapeHtml(story.image)}" alt="${escapeHtml(story.alt)}" style="object-position: ${escapeHtml(story.imagePosition || 'center center')};">
          <span class="tag tag-dark story-media-tag">${escapeHtml(story.tag)}</span>
        </div>
        <div class="story-body">
          <div class="story-meta-row">
            <span>${escapeHtml(story.location)}</span>
            <span>${escapeHtml([story.date, story.readTime].filter(Boolean).join(' · '))}</span>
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
          <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.alt)}" style="object-position: ${escapeHtml(item.imagePosition || 'center center')};">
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

  function renderHomeGuides() {
    const grid = document.getElementById('homeGuidesGrid');
    if (!grid) return;
    grid.innerHTML = (window.HEZZI_DATA.guides || []).map(renderGuideCard).join('');
  }

  // ---- Bootstrap ----
  function init() {
    renderHomeStories();
    renderHomeGuides();
    renderWellnessPortal();
    renderEvents();
    renderArchives();
    renderFaqs();
    bootstrapClerk();
  }

  init();
})();
