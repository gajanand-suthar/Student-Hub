// Community-shared study notes inside each course view.
import { api } from './api.js';
import { loadUser, toTitleCase } from './shared.js';

const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tiff', 'tif', 'avif', 'heic']);
const DOC_EXTS = new Set(['pdf', 'docx', 'doc', 'pptx', 'ppt', 'odp', 'odt', 'ods', 'rtf', 'xls', 'xlsx', 'csv', 'txt']);
const MEDIA_EXTS = new Set(['mp4', 'webm', 'ogg', 'mkv', 'mov', 'm4v', 'mp3', 'wav', 'aac', 'm4a', 'flac']);

const SHARE_BTN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>';
const VIEW_BTN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const PLAY_BTN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
const OPEN_BTN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
const TRASH_BTN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
const FLAG_BTN_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>';

const EMPTY_BOOK_ICON = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>';

let activeShareContext = null;
let shareModalBound = false;

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) {
      return null;
    }
    return url;
  } catch (_) {
    return null;
  }
}

function getResolvedFileUrl(url) {
  const host = url.hostname.toLowerCase();
  if (host === 'github.com') {
    const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
    if (match) {
      return `https://raw.githubusercontent.com/${match[1]}/${match[2]}/${match[3]}`;
    }
  }
  return url.href;
}

function getExtFromPath(pathname) {
  const clean = String(pathname || '').split('?')[0].split('#')[0];
  const lastSegment = clean.split('/').pop() || '';
  const dot = lastSegment.lastIndexOf('.');
  if (dot <= 0) return '';
  return lastSegment.slice(dot + 1).toLowerCase();
}

function getBadgeForExt(ext) {
  if (ext === 'pdf') return { badge: 'PDF', badgeClass: 'pdf' };
  if (ext === 'ppt' || ext === 'pptx' || ext === 'odp') return { badge: 'PPT', badgeClass: 'ppt' };
  if (ext === 'doc' || ext === 'docx' || ext === 'odt' || ext === 'rtf') return { badge: 'DOC', badgeClass: 'doc' };
  if (ext === 'xls' || ext === 'xlsx' || ext === 'ods' || ext === 'csv') return { badge: 'XLS', badgeClass: 'xls' };
  if (ext === 'txt') return { badge: 'TXT', badgeClass: 'txt' };
  if (IMAGE_EXTS.has(ext)) return { badge: 'IMG', badgeClass: 'img' };
  if (['mp4', 'webm', 'mkv', 'mov', 'm4v', 'ogv'].includes(ext)) return { badge: 'VIDEO', badgeClass: 'video' };
  if (['mp3', 'wav', 'aac', 'm4a', 'ogg', 'flac'].includes(ext)) return { badge: 'AUDIO', badgeClass: 'audio' };
  return null;
}

function getSourceInfo(value) {
  const url = safeHttpUrl(value);
  if (!url) return { badge: 'LINK', badgeClass: 'link', viewerKind: 'external', resolvedUrl: '' };

  const resolvedUrl = getResolvedFileUrl(url);
  const ext = getExtFromPath(url.pathname);

  if (IMAGE_EXTS.has(ext)) {
    return { badge: 'IMG', badgeClass: 'img', viewerKind: 'image', resolvedUrl, ext };
  }
  if (DOC_EXTS.has(ext)) {
    const b = getBadgeForExt(ext) || { badge: 'DOC', badgeClass: 'doc' };
    return { ...b, viewerKind: 'doc', resolvedUrl, ext };
  }
  if (MEDIA_EXTS.has(ext)) {
    const b = getBadgeForExt(ext) || { badge: 'VIDEO', badgeClass: 'video' };
    return { ...b, viewerKind: 'media', resolvedUrl, ext };
  }

  const host = url.hostname.toLowerCase();
  if (host === 'drive.google.com') return { badge: 'DRIVE', badgeClass: 'doc', viewerKind: 'external', resolvedUrl: url.href };
  if (host === 'docs.google.com') return { badge: 'DOCS', badgeClass: 'doc', viewerKind: 'external', resolvedUrl: url.href };
  if (host === 'youtube.com' || host === 'www.youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    return { badge: 'VIDEO', badgeClass: 'video', viewerKind: 'external', resolvedUrl: url.href };
  }
  if (host === 'github.com' || host === 'raw.githubusercontent.com' || host === 'gist.github.com') {
    return { badge: 'GIT', badgeClass: 'code', viewerKind: 'external', resolvedUrl: url.href };
  }

  return { badge: 'LINK', badgeClass: 'link', viewerKind: 'external', resolvedUrl: url.href };
}

function resolveAuthorName(explicitName) {
  const clean = String(explicitName || '').trim();
  if (clean && clean !== 'Anonymous') return clean;
  try {
    const u = loadUser();
    if (u && u.name) return toTitleCase(u.name);
  } catch (_) {}
  return '';
}

function bindShareModal() {
  if (shareModalBound) return;
  const modal = document.getElementById('share-notes-modal');
  const form = document.getElementById('share-notes-form');
  if (!modal || !form) return;
  shareModalBound = true;

  const titleInput = document.getElementById('sn-modal-title');
  const urlInput = document.getElementById('sn-modal-url');
  const descInput = document.getElementById('sn-modal-desc');
  const errorEl = document.getElementById('sn-modal-error');
  const submitBtn = document.getElementById('sn-modal-submit');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!activeShareContext) return;

    const title = (titleInput?.value || '').trim();
    const description = (descInput?.value || '').trim();
    const url = safeHttpUrl(urlInput?.value || '');

    if (!title || title.length > 120 || description.length > 500 || !url || url.href.length > 2048) {
      if (errorEl) {
        errorEl.textContent = 'Enter a valid title and HTTP(S) link.';
        errorEl.hidden = false;
      }
      return;
    }

    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Sharing…';
    }
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }

    try {
      await api.shareStudyMaterial({
        courseId: activeShareContext.courseId,
        courseName: activeShareContext.courseName,
        title,
        description,
        url: url.href,
        authorName: resolveAuthorName(activeShareContext.authorName)
      });
      form.reset();
      const onSuccess = activeShareContext.onSuccess;
      closeShareNotesModal(true);
      if (typeof onSuccess === 'function') await onSuccess();
    } catch (error) {
      if (errorEl) {
        errorEl.textContent = (error && error.message) || 'Could not share this link.';
        errorEl.hidden = false;
      }
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Share';
      }
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) {
      closeShareNotesModal(true);
    }
  });
}

export function openShareNotesModal(push = true) {
  bindShareModal();
  const modal = document.getElementById('share-notes-modal');
  if (!modal) return;

  const titleInput = document.getElementById('sn-modal-title');
  const urlInput = document.getElementById('sn-modal-url');
  const descInput = document.getElementById('sn-modal-desc');
  const errorEl = document.getElementById('sn-modal-error');
  const submitBtn = document.getElementById('sn-modal-submit');

  if (titleInput) titleInput.value = '';
  if (urlInput) urlInput.value = '';
  if (descInput) descInput.value = '';
  if (errorEl) { errorEl.hidden = true; errorEl.textContent = ''; }
  if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Share'; }

  window._shareModalClosing = false;
  modal.classList.add('active');
  if (push && history.state?.modal !== 'share-notes-modal') {
    history.pushState(
      { modal: 'share-notes-modal', route: 'moodle', subview: 'content' },
      '',
      window.location.href
    );
  }
  setTimeout(() => titleInput?.focus(), 120);
}

export function closeShareNotesModal(fromUi = true) {
  const modal = document.getElementById('share-notes-modal');
  if (modal) modal.classList.remove('active');
  if (fromUi && history.state?.modal === 'share-notes-modal') {
    window._shareModalClosing = true;
    setTimeout(() => { window._shareModalClosing = false; }, 250);
    history.back();
  }
}

if (typeof window !== 'undefined') {
  window.openShareNotesModal = openShareNotesModal;
  window.closeShareNotesModal = closeShareNotesModal;
}

function createMaterialCard(item, { onDelete }) {
  const url = safeHttpUrl(item.url);
  const source = getSourceInfo(item.url);

  const card = document.createElement('article');
  card.className = 'sn-card';

  const badge = document.createElement('span');
  badge.className = 'res-badge ' + source.badgeClass;
  badge.textContent = source.badge;

  const info = document.createElement('div');
  info.className = 'sn-card-info';

  const titleText = String(item.title || 'Untitled note');
  const title = document.createElement('h3');
  title.className = 'sn-card-title';
  title.textContent = titleText;

  const meta = document.createElement('p');
  meta.className = 'sn-card-meta';
  const author = String(item.authorName || 'Classmate');
  meta.textContent = 'Shared by : ' + author;

  info.append(title, meta);

  const descText = String(item.description || '').trim();
  if (descText) {
    const desc = document.createElement('p');
    desc.className = 'sn-card-desc';
    desc.textContent = 'Description : ' + descText;
    info.append(desc);
  }

  const actions = document.createElement('div');
  actions.className = 'sn-card-actions';

  if (source.viewerKind === 'image') {
    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'res-btn btn-view';
    viewBtn.innerHTML = VIEW_BTN_ICON + '<span>View</span>';
    viewBtn.addEventListener('click', () => {
      if (typeof window.openImageLightbox === 'function') {
        window.openImageLightbox(source.resolvedUrl, titleText);
      } else {
        window.open(url.href, '_blank', 'noopener,noreferrer');
      }
    });
    actions.append(viewBtn);
  } else if (source.viewerKind === 'doc' || source.viewerKind === 'media') {
    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'res-btn btn-view';
    const isMedia = source.viewerKind === 'media';
    viewBtn.innerHTML = (isMedia ? PLAY_BTN_ICON : VIEW_BTN_ICON) + `<span>${isMedia ? 'Play' : 'View'}</span>`;
    viewBtn.addEventListener('click', () => {
      if (typeof window.openDocLightbox === 'function') {
        window.openDocLightbox(source.resolvedUrl, titleText, source.ext);
      } else {
        window.open(url.href, '_blank', 'noopener,noreferrer');
      }
    });
    actions.append(viewBtn);
  } else {
    const openLink = document.createElement('a');
    openLink.className = 'res-btn btn-view sn-open-btn';
    openLink.innerHTML = OPEN_BTN_ICON + '<span>Open</span>';
    openLink.href = url.href;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    actions.append(openLink);
  }

  if (item.canDelete) {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'sn-icon-btn sn-delete-btn';
    delBtn.title = 'Delete';
    delBtn.setAttribute('aria-label', 'Delete');
    delBtn.innerHTML = TRASH_BTN_ICON;
    let armed = false;
    let timer = null;

    delBtn.addEventListener('click', async () => {
      if (!armed) {
        armed = true;
        delBtn.textContent = 'Confirm?';
        delBtn.classList.add('is-armed');
        timer = setTimeout(() => {
          armed = false;
          delBtn.innerHTML = TRASH_BTN_ICON;
          delBtn.classList.remove('is-armed');
        }, 3000);
        return;
      }
      clearTimeout(timer);
      delBtn.disabled = true;
      delBtn.textContent = '…';
      try {
        await api.deleteStudyMaterial(item.id);
        onDelete();
      } catch (_) {
        delBtn.disabled = false;
        delBtn.innerHTML = TRASH_BTN_ICON;
        delBtn.classList.remove('is-armed');
      }
    });
    actions.append(delBtn);
  } else {
    const reportBtn = document.createElement('button');
    reportBtn.type = 'button';
    reportBtn.className = 'sn-icon-btn sn-report-btn';
    reportBtn.title = 'Report';
    reportBtn.setAttribute('aria-label', 'Report');
    reportBtn.innerHTML = FLAG_BTN_ICON;
    reportBtn.addEventListener('click', async () => {
      reportBtn.disabled = true;
      reportBtn.title = 'Reporting…';
      try {
        await api.reportStudyMaterial(item.id);
        reportBtn.textContent = 'Reported';
        reportBtn.classList.add('is-reported');
      } catch (_) {
        reportBtn.disabled = false;
        reportBtn.title = 'Report';
      }
    });
    actions.append(reportBtn);
  }

  card.append(badge, info, actions);
  return card;
}

function mountSharedNotes(course, target, { courseName = '', authorName = '' } = {}) {
  const courseId = String(course?.id || '').trim();
  if (!/^[1-9]\d*$/.test(courseId) || !Number.isSafeInteger(Number(courseId))) return null;

  const wrap = document.createElement('div');
  wrap.className = 'sn-wrap is-empty';
  wrap.innerHTML =
    '<div class="sn-toolbar" hidden>' +
      '<span class="sn-count"></span>' +
      '<button type="button" class="sn-add-btn">' + SHARE_BTN_ICON + '<span>Share Notes</span></button>' +
    '</div>' +
    '<div class="sn-state" role="status" aria-live="polite"></div>' +
    '<div class="sn-list" aria-live="polite" hidden></div>';

  const toolbar = wrap.querySelector('.sn-toolbar');
  const countEl = wrap.querySelector('.sn-count');
  const addBtn = wrap.querySelector('.sn-add-btn');
  const stateEl = wrap.querySelector('.sn-state');
  const listEl = wrap.querySelector('.sn-list');

  let loaded = false;
  let loading = false;

  const setActiveContext = () => {
    activeShareContext = {
      courseId,
      courseName,
      authorName,
      onSuccess: () => loadMaterials(true)
    };
  };

  const openModalForCourse = () => {
    setActiveContext();
    openShareNotesModal(true);
  };

  const showCenteredState = (kind, text, actionLabel = '', actionHandler = null) => {
    stateEl.hidden = false;
    stateEl.className = 'sn-state ' + kind;
    stateEl.replaceChildren();

    if (kind === 'loading') {
      const spinner = document.createElement('div');
      spinner.className = 'spinner';
      const label = document.createElement('p');
      label.className = 'sn-state-text';
      label.textContent = text;
      stateEl.append(spinner, label);
      return;
    }

    if (kind === 'empty') {
      const iconWrap = document.createElement('div');
      iconWrap.className = 'sn-state-icon';
      iconWrap.innerHTML = EMPTY_BOOK_ICON;
      stateEl.append(iconWrap);
    }

    const label = document.createElement('p');
    label.className = 'sn-state-text';
    label.textContent = text;
    stateEl.append(label);

    if (actionLabel && actionHandler) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn sn-btn-primary';
      if (kind === 'empty') {
        btn.innerHTML = SHARE_BTN_ICON + `<span>${actionLabel}</span>`;
      } else {
        btn.textContent = actionLabel;
      }
      btn.addEventListener('click', actionHandler);
      stateEl.append(btn);
    }
  };

  const renderList = (items) => {
    const valid = (Array.isArray(items) ? items : []).filter((item) => item && safeHttpUrl(item.url));
    listEl.replaceChildren();

    if (!valid.length) {
      wrap.classList.add('is-empty');
      listEl.hidden = true;
      toolbar.hidden = true;
      showCenteredState('empty', 'No shared notes yet', 'Share Notes', openModalForCourse);
      return;
    }

    wrap.classList.remove('is-empty');
    listEl.hidden = false;
    stateEl.hidden = true;
    toolbar.hidden = false;
    countEl.textContent = valid.length === 1 ? '1 Shared Note' : `${valid.length} Shared Notes`;

    const fragment = document.createDocumentFragment();
    valid.forEach((item) => {
      fragment.append(createMaterialCard(item, { onDelete: () => loadMaterials(true) }));
    });
    listEl.append(fragment);
  };

  async function loadMaterials(force = false) {
    if (loading || (loaded && !force)) return;
    loading = true;
    if (!listEl.children.length) {
      wrap.classList.add('is-empty');
      listEl.hidden = true;
      toolbar.hidden = true;
      showCenteredState('loading', 'Loading shared notes…');
    }
    try {
      const data = await api.getStudyMaterials(courseId);
      loaded = true;
      renderList(data && data.materials);
    } catch (error) {
      loaded = false;
      listEl.replaceChildren();
      listEl.hidden = true;
      wrap.classList.add('is-empty');
      toolbar.hidden = true;
      const msg = error && error.status === 404
        ? 'Shared notes are not enabled yet.'
        : 'Could not load shared notes.';
      showCenteredState('error', msg, 'Try again', () => loadMaterials(true));
    } finally {
      loading = false;
    }
  }

  addBtn.addEventListener('click', openModalForCourse);
  target.append(wrap);
  return {
    loadIfNeeded: () => {
      setActiveContext();
      return loadMaterials(false);
    }
  };
}

// ── Moodle / Shared Notes switcher ─────────────────────────────
export function mountCourseResourceTabs(course, target, moodleContentHtml, options = {}) {
  if (!target) return;

  const layout = document.createElement('div');
  layout.className = 'course-resource-layout';

  const tabList = document.createElement('div');
  tabList.className = 'course-resource-tabs';
  tabList.setAttribute('role', 'tablist');
  tabList.setAttribute('aria-label', 'Course resource source');

  const moodleTab = document.createElement('button');
  moodleTab.type = 'button';
  moodleTab.className = 'course-resource-tab is-active';
  moodleTab.id = 'course-moodle-tab';
  moodleTab.setAttribute('role', 'tab');
  moodleTab.setAttribute('aria-selected', 'true');
  moodleTab.setAttribute('aria-controls', 'course-moodle-panel');
  moodleTab.tabIndex = 0;
  moodleTab.textContent = 'Moodle';

  const sharedTab = document.createElement('button');
  sharedTab.type = 'button';
  sharedTab.className = 'course-resource-tab';
  sharedTab.id = 'course-shared-tab';
  sharedTab.setAttribute('role', 'tab');
  sharedTab.setAttribute('aria-selected', 'false');
  sharedTab.setAttribute('aria-controls', 'course-shared-panel');
  sharedTab.tabIndex = -1;
  sharedTab.textContent = 'Shared Notes';

  const moodlePanel = document.createElement('section');
  moodlePanel.className = 'course-resource-panel course-moodle-panel';
  moodlePanel.id = 'course-moodle-panel';
  moodlePanel.setAttribute('role', 'tabpanel');
  moodlePanel.setAttribute('aria-labelledby', moodleTab.id);
  moodlePanel.tabIndex = 0;
  moodlePanel.innerHTML = String(moodleContentHtml || '');

  const sharedPanel = document.createElement('section');
  sharedPanel.className = 'course-resource-panel course-shared-panel';
  sharedPanel.id = 'course-shared-panel';
  sharedPanel.setAttribute('role', 'tabpanel');
  sharedPanel.setAttribute('aria-labelledby', sharedTab.id);
  sharedPanel.tabIndex = 0;
  sharedPanel.hidden = true;

  const controller = mountSharedNotes(course, sharedPanel, options);

  const selectTab = (selected) => {
    const showMoodle = selected === 'moodle';
    moodleTab.classList.toggle('is-active', showMoodle);
    sharedTab.classList.toggle('is-active', !showMoodle);
    moodleTab.setAttribute('aria-selected', String(showMoodle));
    sharedTab.setAttribute('aria-selected', String(!showMoodle));
    moodleTab.tabIndex = showMoodle ? 0 : -1;
    sharedTab.tabIndex = showMoodle ? -1 : 0;
    moodlePanel.hidden = !showMoodle;
    sharedPanel.hidden = showMoodle;

    if (!showMoodle && controller) {
      controller.loadIfNeeded();
    }
  };

  moodleTab.addEventListener('click', () => selectTab('moodle'));
  sharedTab.addEventListener('click', () => selectTab('shared'));

  const handleTabKeydown = (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft' ||
        event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const nextTab = event.key === 'Home' || event.key === 'ArrowLeft'
        ? moodleTab
        : sharedTab;
      selectTab(nextTab === moodleTab ? 'moodle' : 'shared');
      nextTab.focus();
    }
  };
  moodleTab.addEventListener('keydown', handleTabKeydown);
  sharedTab.addEventListener('keydown', handleTabKeydown);

  tabList.append(moodleTab, sharedTab);
  layout.append(tabList, moodlePanel, sharedPanel);
  target.replaceChildren(layout);
}
