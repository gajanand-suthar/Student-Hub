// Student-shared study links, rendered inside the selected Moodle course.
import { api } from './api.js';

function safeHttpUrl(value) {
  try {
    const url = new URL(String(value || '').trim());
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) return null;
    return url;
  } catch (_) {
    return null;
  }
}

function getPreviewUrl(value) {
  const url = safeHttpUrl(value);
  if (!url) return null;
  const host = url.hostname.toLowerCase();

  // Google Drive files that are shared with viewers can be embedded.
  if (host === 'drive.google.com') {
    const pathMatch = url.pathname.match(/^\/file\/d\/([^/]+)/);
    const fileId = pathMatch ? pathMatch[1] : url.searchParams.get('id');
    if (fileId) return 'https://drive.google.com/file/d/' + encodeURIComponent(fileId) + '/preview';
  }

  // Convert GitHub blob pages to their raw file URL for preview.
  if (host === 'github.com') {
    const match = url.pathname.match(/^\/([^/]+)\/([^/]+)\/blob\/(.+)$/);
    if (match) return 'https://raw.githubusercontent.com/' + match[1] + '/' + match[2] + '/' + match[3];
  }
  if (host === 'raw.githubusercontent.com') return url.href;

  // Browser-renderable documents and images can be previewed directly.
  if (/\.(pdf|txt|md|png|jpe?g|gif|webp|svg)$/i.test(url.pathname)) return url.href;
  return null;
}

function setStatus(statusEl, message, kind) {
  statusEl.textContent = message;
  statusEl.className = 'materials-status' + (kind ? ' ' + kind : '');
  statusEl.hidden = !message;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function renderMaterials(listEl, statusEl, items) {
  listEl.replaceChildren();
  const validItems = (Array.isArray(items) ? items : []).filter((item) => item && safeHttpUrl(item.url));

  if (!validItems.length) {
    setStatus(statusEl, 'No materials have been shared for this course yet.', 'empty');
    return;
  }

  setStatus(statusEl, '', '');
  const fragment = document.createDocumentFragment();

  validItems.forEach((item) => {
    const url = safeHttpUrl(item.url);
    const card = document.createElement('article');
    card.className = 'shared-material-card';

    const title = document.createElement('h3');
    title.className = 'shared-material-title';
    title.textContent = String(item.title || 'Untitled resource');

    const description = document.createElement('p');
    description.className = 'shared-material-description';
    description.textContent = String(item.description || '');

    const meta = document.createElement('p');
    meta.className = 'shared-material-meta';
    const author = String(item.authorName || 'A classmate');
    const date = item.createdAt ? formatDate(item.createdAt) : '';
    meta.textContent = 'Shared by ' + author + (date ? ' · ' + date : '');

    const actions = document.createElement('div');
    actions.className = 'shared-material-actions';

    const previewButton = document.createElement('button');
    previewButton.type = 'button';
    previewButton.className = 'materials-action materials-preview-button';
    previewButton.textContent = 'Preview';

    const openLink = document.createElement('a');
    openLink.className = 'materials-action materials-open-link';
    openLink.textContent = 'Open link ↗';
    openLink.href = url.href;
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';

    const previewArea = document.createElement('div');
    previewArea.className = 'shared-material-preview';
    previewArea.hidden = true;

    previewButton.addEventListener('click', () => {
      if (!previewArea.hidden) {
        previewArea.hidden = true;
        previewArea.replaceChildren();
        previewButton.textContent = 'Preview';
        previewButton.setAttribute('aria-expanded', 'false');
        return;
      }

      previewArea.replaceChildren();
      const source = getPreviewUrl(url.href);
      if (source) {
        const frame = document.createElement('iframe');
        frame.className = 'shared-material-frame';
        frame.src = source;
        frame.title = title.textContent + ' preview';
        frame.loading = 'lazy';
        frame.referrerPolicy = 'no-referrer';
        frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups');
        previewArea.append(frame);
      } else {
        const note = document.createElement('p');
        note.className = 'shared-material-preview-note';
        note.textContent = 'This provider does not allow an in-app preview. Use “Open link” to view the original resource.';
        previewArea.append(note);
      }
      previewArea.hidden = false;
      previewButton.textContent = 'Hide preview';
      previewButton.setAttribute('aria-expanded', 'true');
    });

    actions.append(previewButton, openLink);
    card.append(title, description, meta, actions, previewArea);
    fragment.append(card);
  });

  listEl.append(fragment);
}

export async function mountCourseMaterials(course, target) {
  if (!course || !target) return;
  const courseId = String(course.id || '').trim();
  if (!/^[1-9]\d*$/.test(courseId) || !Number.isSafeInteger(Number(courseId))) return;

  const panel = document.createElement('section');
  panel.className = 'section-card course-materials-card';
  panel.setAttribute('aria-label', 'Student-shared study materials for this course');
  panel.innerHTML =
    '<div class="section-header">' +
      '<div class="materials-title-wrap">' +
        '<span class="section-title">Shared study materials</span>' +
        '<span class="materials-course-caption">Links shared by classmates for this Moodle course</span>' +
      '</div>' +
      '<button type="button" class="materials-share-toggle" aria-expanded="false">Share link</button>' +
    '</div>' +
    '<div class="section-body"><div class="section-body-inner">' +
      '<p class="materials-note">Share a Google Drive, GitHub, or other HTTP(S) link. The file stays with its original provider.</p>' +
      '<form class="materials-form" hidden>' +
        '<div class="materials-field">' +
          '<label class="materials-label" for="course-material-title">Title</label>' +
          '<input class="materials-input materials-title-input" id="course-material-title" name="title" maxlength="120" required placeholder="e.g. Unit 2 class notes">' +
        '</div>' +
        '<div class="materials-field">' +
          '<label class="materials-label" for="course-material-url">Resource link</label>' +
          '<input class="materials-input materials-url-input" id="course-material-url" name="url" type="url" inputmode="url" maxlength="2048" required placeholder="https://..." autocapitalize="none">' +
        '</div>' +
        '<div class="materials-field materials-field-wide">' +
          '<label class="materials-label" for="course-material-description">Description / directions</label>' +
          '<textarea class="materials-textarea materials-description-input" id="course-material-description" name="description" maxlength="1000" rows="3" required placeholder="What the resource covers and any useful directions"></textarea>' +
        '</div>' +
        '<p class="materials-form-error" role="alert" hidden></p>' +
        '<div class="materials-form-actions">' +
          '<button type="button" class="materials-cancel-button">Cancel</button>' +
          '<button type="submit" class="materials-submit-button">Share material</button>' +
        '</div>' +
      '</form>' +
      '<p class="materials-status" role="status" aria-live="polite">Loading shared materials…</p>' +
      '<div class="shared-materials-list" aria-live="polite"></div>' +
    '</div></div>';

  // IDs are scoped to the single course detail panel currently displayed.
  const titleInput = panel.querySelector('.materials-title-input');
  const urlInput = panel.querySelector('.materials-url-input');
  const descriptionInput = panel.querySelector('.materials-description-input');
  const form = panel.querySelector('.materials-form');
  const toggle = panel.querySelector('.materials-share-toggle');
  const cancel = panel.querySelector('.materials-cancel-button');
  const submit = panel.querySelector('.materials-submit-button');
  const formError = panel.querySelector('.materials-form-error');
  const status = panel.querySelector('.materials-status');
  const list = panel.querySelector('.shared-materials-list');

  titleInput.id = 'course-material-title-' + courseId;
  panel.querySelector('label[for="course-material-title"]').htmlFor = titleInput.id;
  urlInput.id = 'course-material-url-' + courseId;
  panel.querySelector('label[for="course-material-url"]').htmlFor = urlInput.id;
  descriptionInput.id = 'course-material-description-' + courseId;
  panel.querySelector('label[for="course-material-description"]').htmlFor = descriptionInput.id;

  const closeForm = () => {
    form.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    formError.hidden = true;
    formError.textContent = '';
  };

  toggle.addEventListener('click', () => {
    const shouldOpen = form.hidden;
    form.hidden = !shouldOpen;
    toggle.setAttribute('aria-expanded', String(shouldOpen));
    if (shouldOpen) titleInput.focus();
  });
  cancel.addEventListener('click', closeForm);

  async function loadMaterials() {
    setStatus(status, 'Loading shared materials…', '');
    try {
      const data = await api.getStudyMaterials(courseId);
      renderMaterials(list, status, data && data.materials);
    } catch (error) {
      list.replaceChildren();
      const message = error && error.status === 404
        ? 'Course material sharing is not enabled on the backend yet.'
        : 'Could not load shared materials. Please try again.';
      setStatus(status, message, 'error');
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const title = titleInput.value.trim();
    const description = descriptionInput.value.trim();
    const url = safeHttpUrl(urlInput.value);

    if (!title || title.length > 120 || !description || description.length > 1000 || !url || url.href.length > 2048) {
      formError.textContent = 'Enter a title (1–120 characters), description (1–1000 characters), and a valid HTTP(S) link.';
      formError.hidden = false;
      return;
    }

    submit.disabled = true;
    submit.textContent = 'Sharing…';
    formError.hidden = true;
    formError.textContent = '';
    try {
      await api.shareStudyMaterial({
        courseId: courseId,
        title: title,
        description: description,
        url: url.href
      });
      form.reset();
      closeForm();
      await loadMaterials();
    } catch (error) {
      formError.textContent = error && error.message
        ? error.message
        : 'Could not share this link. Please try again.';
      formError.hidden = false;
    } finally {
      submit.disabled = false;
      submit.textContent = 'Share material';
    }
  });

  target.append(panel);
  await loadMaterials();
}


// ── Official / Non-Official course resource switcher ───────────
// The Official panel receives the existing Moodle-rendered HTML unchanged.
// Student-shared links are kept in their own Non-Official panel.
export async function mountCourseResourceTabs(course, target, officialContentHtml) {
  if (!target) return;

  const layout = document.createElement('div');
  layout.className = 'course-resource-layout';

  const tabList = document.createElement('div');
  tabList.className = 'course-resource-tabs';
  tabList.setAttribute('role', 'tablist');
  tabList.setAttribute('aria-label', 'Course resource type');

  const officialTab = document.createElement('button');
  officialTab.type = 'button';
  officialTab.className = 'course-resource-tab is-active';
  officialTab.id = 'course-official-tab';
  officialTab.setAttribute('role', 'tab');
  officialTab.setAttribute('aria-selected', 'true');
  officialTab.setAttribute('aria-controls', 'course-official-panel');
  officialTab.tabIndex = 0;
  officialTab.textContent = 'Official';

  const nonOfficialTab = document.createElement('button');
  nonOfficialTab.type = 'button';
  nonOfficialTab.className = 'course-resource-tab';
  nonOfficialTab.id = 'course-nonofficial-tab';
  nonOfficialTab.setAttribute('role', 'tab');
  nonOfficialTab.setAttribute('aria-selected', 'false');
  nonOfficialTab.setAttribute('aria-controls', 'course-nonofficial-panel');
  nonOfficialTab.tabIndex = -1;
  nonOfficialTab.textContent = 'Non-Official';

  const officialPanel = document.createElement('section');
  officialPanel.className = 'course-resource-panel course-official-panel';
  officialPanel.id = 'course-official-panel';
  officialPanel.setAttribute('role', 'tabpanel');
  officialPanel.setAttribute('aria-labelledby', officialTab.id);
  officialPanel.tabIndex = 0;
  officialPanel.innerHTML = String(officialContentHtml || '');

  const nonOfficialPanel = document.createElement('section');
  nonOfficialPanel.className = 'course-resource-panel course-nonofficial-panel';
  nonOfficialPanel.id = 'course-nonofficial-panel';
  nonOfficialPanel.setAttribute('role', 'tabpanel');
  nonOfficialPanel.setAttribute('aria-labelledby', nonOfficialTab.id);
  nonOfficialPanel.tabIndex = 0;
  nonOfficialPanel.hidden = true;

  const selectTab = (selected) => {
    const showOfficial = selected === 'official';
    officialTab.classList.toggle('is-active', showOfficial);
    nonOfficialTab.classList.toggle('is-active', !showOfficial);
    officialTab.setAttribute('aria-selected', String(showOfficial));
    nonOfficialTab.setAttribute('aria-selected', String(!showOfficial));
    officialTab.tabIndex = showOfficial ? 0 : -1;
    nonOfficialTab.tabIndex = showOfficial ? -1 : 0;
    officialPanel.hidden = !showOfficial;
    nonOfficialPanel.hidden = showOfficial;
  };

  officialTab.addEventListener('click', () => selectTab('official'));
  nonOfficialTab.addEventListener('click', () => selectTab('nonofficial'));

  const handleTabKeydown = (event) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft' ||
        event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      const nextTab = event.key === 'Home' || event.key === 'ArrowLeft'
        ? officialTab
        : nonOfficialTab;
      selectTab(nextTab === officialTab ? 'official' : 'nonofficial');
      nextTab.focus();
    }
  };
  officialTab.addEventListener('keydown', handleTabKeydown);
  nonOfficialTab.addEventListener('keydown', handleTabKeydown);

  tabList.append(officialTab, nonOfficialTab);
  layout.append(tabList, officialPanel, nonOfficialPanel);
  target.replaceChildren(layout);

  await mountCourseMaterials(course, nonOfficialPanel);
}
