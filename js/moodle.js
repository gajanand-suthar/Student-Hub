// ═══════════════════════════════════════════════════════════════
//  STUDENT HUB — Moodle Client Logic
// ═══════════════════════════════════════════════════════════════

import { CONFIG } from './config.js';
import { api } from './api.js';
import { loadCreds, escHtml, toTitleCase, loadUser } from './shared.js';

// ── State Management ──────────────────────────────────────────
let token = '';
let currentUserId = null;
let currentSem = 0;
let allCourses = [];       // all enrolled courses across all semesters
let cachedCourses = [];    // courses for the currently selected semester
let displayedCourses = []; // currently rendered courses (filtered or searched)
let userName = 'Anonymous';

// ── File Extension Classification Sets & Badge Map ────────────
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tiff', 'tif', 'avif', 'heic']);
const SUPERDOC_EXTS = new Set(['docx']);
const MS_DOC_EXTS = new Set(['xls', 'xlsx', 'csv']);
const GOOGLE_DOC_EXTS = new Set(['doc', 'ppt', 'pptx', 'odp', 'odt', 'ods', 'rtf']);
const OFFICE_DOC_EXTS = new Set([...SUPERDOC_EXTS, ...MS_DOC_EXTS, ...GOOGLE_DOC_EXTS, 'txt']);
const VIDEO_EXTS = new Set(['mp4', 'webm', 'ogg', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'm4v', '3gp', 'ogv', 'ts', 'm2ts', 'vob', 'mpg', 'mpeg']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'aac', 'ogg', 'm4a', 'flac', 'wma', 'opus', 'aiff', 'alac', 'mid', 'midi']);

const MOD_BADGE_MAP = {
  assign: 'TASK', quiz: 'QUIZ', resource: 'PDF', folder: 'FLDR',
  url: 'LINK', forum: 'DISC', page: 'PAGE', label: 'INFO'
};

const EXT_BADGE_MAP = {
  // PDF & HTML
  pdf: 'PDF', html: 'HTML', htm: 'HTML', xhtml: 'HTML',
  // Images
  png: 'IMG', jpg: 'IMG', jpeg: 'IMG', gif: 'IMG', webp: 'IMG', svg: 'IMG', bmp: 'IMG', ico: 'IMG', tiff: 'IMG', tif: 'IMG', avif: 'IMG', heic: 'IMG',
  // Presentations
  ppt: 'PPT', pptx: 'PPT', odp: 'PPT',
  // Documents
  doc: 'DOC', docx: 'DOC', odt: 'DOC', rtf: 'DOC', txt: 'TXT',
  // Spreadsheets
  xls: 'XLS', xlsx: 'XLS', ods: 'XLS', csv: 'XLS',
  // Archives
  zip: 'ZIP', rar: 'ZIP', '7z': 'ZIP', tar: 'ZIP', gz: 'ZIP',
  // Videos
  mp4: 'VIDEO', webm: 'VIDEO', mkv: 'VIDEO', avi: 'VIDEO', mov: 'VIDEO', wmv: 'VIDEO', flv: 'VIDEO', m4v: 'VIDEO', '3gp': 'VIDEO', ogv: 'VIDEO', ts: 'VIDEO', m2ts: 'VIDEO', vob: 'VIDEO', mpg: 'VIDEO', mpeg: 'VIDEO',
  // Audios
  mp3: 'AUDIO', wav: 'AUDIO', aac: 'AUDIO', ogg: 'AUDIO', m4a: 'AUDIO', flac: 'AUDIO', wma: 'AUDIO', opus: 'AUDIO', aiff: 'AUDIO', alac: 'AUDIO', mid: 'AUDIO', midi: 'AUDIO',
  // Code & Data
  py: 'CODE', java: 'CODE', c: 'CODE', cpp: 'CODE', cs: 'CODE', js: 'CODE', css: 'CODE', php: 'CODE', json: 'CODE', xml: 'CODE', sql: 'CODE', sh: 'CODE', ipynb: 'NOTE', md: 'DOC'
};

// ── HTML & String Utilities ───────────────────────────────────
export function decodeHtml(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

export function loadingHtml() {
  return '<div class="loader-wrap"><div class="spinner"></div>Loading course materials...</div>';
}

export function stateHtml(msg) {
  return '<div class="state-msg">' + escHtml(msg) + '</div>';
}

function handleInvalidToken() {
  token = '';
  currentUserId = null;
  localStorage.removeItem(CONFIG.TOKEN_KEY);
  localStorage.removeItem('nie_moodle_userid');
  showView('auth');
}

export function showView(v) {
  document.querySelectorAll('.view').forEach(el => el.classList.remove('active'));
  const el = document.getElementById('view-' + v);
  if (el) el.classList.add('active');

  const semDd = document.getElementById('sem-dropdown');
  if (semDd) {
    if (v === 'courses') semDd.classList.add('visible');
    else semDd.classList.remove('visible');
  }

  if (v === 'content') {
    const contentList = document.getElementById('content-list');
    if (contentList) {
      contentList.scrollTop = 0;
      initStickyHeaders();
    }
  }
}

// ── Course Name Cleaner ──────────────────────────────────────
export function parseCourseInfo(fullname) {
  const raw = decodeHtml(fullname || '').trim();

  // 1. Replace underscores, parentheses, and brackets with spaces
  let str = raw.replace(/[_()[\]{}]/g, ' ');

  // 2. Loop to trim metadata from EXTREME LEFT (^) and EXTREME RIGHT ($) only
  let prev = '';
  while (str !== prev) {
    prev = str;

    // Trim EXTREME LEFT (anchored to ^)
    str = str.replace(/^(?:20\d{2}(?:-\d{2})?|\d{2}-\d{2}|20\d{2}|\d+(?:st|nd|rd|th)?|EEE|ECE|CSE|MECH|CIV|ISE|SEM|SEMESTER|EVEN|ODD|SEC|SECTION|DIV|[A-D])\b[\s:\-\|,()]*/gi, '');

    // Trim EXTREME RIGHT (anchored to $)
    str = str.replace(/[\s:\-\|,()]*\b(?:20\d{2}(?:-\d{2})?|\d{2}-\d{2}|20\d{2}|\d+(?:st|nd|rd|th)?|EEE|ECE|CSE|MECH|CIV|ISE|SEM|SEMESTER|EVEN|ODD|SEC|SECTION|DIV|[A-D])\s*$/gi, '');

    // Trim standalone numbers at EXTREME RIGHT (anchored to $)
    str = str.replace(/[\s:\-\|,()]+\d+\s*$/gi, '');
  }

  // 3. Clean up leading/trailing punctuation and multiple spaces
  const result = str.replace(/^[\s:\-\|,()]+/, '').replace(/[\s:\-\|,()]+$/, '').replace(/\s+/g, ' ');

  return { name: result || raw };
}

// ── Boot / Initialization ─────────────────────────────────────
export async function initMoodle() {
  token = localStorage.getItem(CONFIG.TOKEN_KEY) || '';
  currentUserId = Number(localStorage.getItem('nie_moodle_userid')) || currentUserId || null;

  try {
    const u = loadUser();
    if (u.name) {
      userName = toTitleCase(u.name);
    }
  } catch (e) {}

  // Prefill Moodle credentials if saved
  const c = loadCreds();
  if (c && c.moodleEmail) {
    const inpEmail = document.getElementById('inp-email');
    const inpPass = document.getElementById('inp-pass');
    if (inpEmail) inpEmail.value = c.moodleEmail.split('@')[0];
    if (inpPass) inpPass.value = c.moodlePass || '';
  }

  // If already loaded in memory for this session, display instantly
  if (allCourses && allCourses.length > 0) {
    showView('courses');
    return;
  }

  // Check course Cache
  let cache = null;
  try {
    cache = JSON.parse(localStorage.getItem(CONFIG.COURSES_KEY));
  } catch (e) {}

  if (cache && cache.allCourses && cache.allCourses.length > 0) {
    allCourses = cache.allCourses;
    const semesters = assignSemesters(allCourses);
    currentSem = cache.sem || semesters[0] || 0;
    const active = currentSem > 0 ? allCourses.filter(crs => crs._sem === currentSem) : allCourses;
    cachedCourses = active;
    buildSemDropdown(semesters, currentSem);
    renderCourseList(cachedCourses);
    showView('courses');
  } else if (cache && cache.courses && cache.courses.length > 0) {
    // Legacy cache format
    cachedCourses = cache.courses;
    renderCourseList(cachedCourses);
    showView('courses');
  } else if (token) {
    showView('courses');
    fetchCoursesFromApi(true);
  } else {
    showView('auth');
    if (c && c.moodleEmail && c.moodlePass) {
      showAuthOverlay();
      doLoginWithCreds(c.moodleEmail, c.moodlePass);
    }
  }
}

// ── Auth Handling ─────────────────────────────────────────────
export function showAuthOverlay() {
  const overlay = document.getElementById('auth-overlay');
  if (overlay) overlay.classList.add('show');
}

export function hideAuthOverlay() {
  const overlay = document.getElementById('auth-overlay');
  if (overlay) overlay.classList.remove('show');
}

export function showAuthErr(msg) {
  const e = document.getElementById('auth-err');
  if (e) {
    e.textContent = msg;
    e.style.display = 'block';
  }
  hideAuthOverlay();
}

// ── Login ─────────────────────────────────────────────────────
export async function doLogin() {
  const email = (document.getElementById('inp-email')?.value || '').trim();
  const pass = document.getElementById('inp-pass')?.value || '';
  if (!email || !pass) {
    showAuthErr('Please enter both email prefix and password.');
    return;
  }

  const fullEmail = email.split('@')[0] + '@nie.ac.in';
  showAuthOverlay();
  const authErr = document.getElementById('auth-err');
  if (authErr) authErr.style.display = 'none';

  // Save credentials to settings storage
  const c = loadCreds() || {};
  c.moodleEmail = fullEmail;
  c.moodlePass = pass;
  localStorage.setItem(CONFIG.CRED_KEY, JSON.stringify(c));

  doLoginWithCreds(fullEmail, pass);
}

export async function doLoginWithCreds(email, pass) {
  try {
    const data = await api.moodleLogin(email, pass, userName);
    if (!data.token) throw new Error('No token received');
    token = data.token;
    currentUserId = null;
    localStorage.removeItem('nie_moodle_userid');
    localStorage.setItem(CONFIG.TOKEN_KEY, token);
    hideAuthOverlay();
    showView('courses');
    fetchCoursesFromApi(true);
  } catch (err) {
    showAuthErr('Login failed: ' + (err.message || 'Please check your credentials.'));
  }
}

// ── Courses Dashboard Logic ──────────────────────────────────
export function renderCourseList(courses, isSearch = false) {
  displayedCourses = courses || [];
  const list = document.getElementById('courses-list');
  if (!list) return;

  if (!courses || courses.length === 0) {
    list.innerHTML = stateHtml('No enrolled courses found.');
    return;
  }

  // Only update --num-courses when rendering semester view, NOT during search,
  // so search results maintain exact same card height as current semester view.
  if (!isSearch) {
    list.style.setProperty('--num-courses', courses.length || 1);
  } else if (!list.style.getPropertyValue('--num-courses')) {
    list.style.setProperty('--num-courses', (cachedCourses && cachedCourses.length) ? cachedCourses.length : 7);
  }

  let html = '';
  courses.forEach((c, i) => {
    const info = parseCourseInfo(c.fullname);

    html += `
      <div class="course-card" onclick="openCourse(${i})">
        <div class="cc-info">
          <div class="cc-title">${escHtml(info.name)}</div>
        </div>
        <div class="cc-arrow-right">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
      </div>`;
  });
  list.innerHTML = html;
}

export function filterCourses() {
  const query = (document.getElementById('course-search')?.value || '').toLowerCase().trim();
  if (!query) {
    // Empty search -> restore current semester course list
    renderCourseList(cachedCourses, false);
    return;
  }

  // Search globally across ALL enrolled courses
  const matches = allCourses.filter(c => {
    const info = parseCourseInfo(c.fullname);
    const text = `${c.fullname || ''} ${info.name || ''} ${c.shortname || ''}`.toLowerCase();
    return text.includes(query);
  });

  renderCourseList(matches, true);
}

export async function fetchCoursesFromApi(forceRefresh = false) {
  const btn = document.getElementById('refresh-btn');
  if (btn && forceRefresh) btn.classList.add('spinning');
  if (!cachedCourses.length) {
    const list = document.getElementById('courses-list');
    if (list) list.innerHTML = loadingHtml();
  }

  try {
    if (!currentUserId) {
      currentUserId = Number(localStorage.getItem('nie_moodle_userid')) || null;
    }
    if (!currentUserId) {
      const info = await api.moodleCall(token, 'core_webservice_get_site_info');
      if (!info || !info.userid) throw new Error('no userid');
      currentUserId = info.userid;
      try { localStorage.setItem('nie_moodle_userid', String(currentUserId)); } catch (e) {}
    }

    let all;
    try {
      all = await api.moodleCall(token, 'core_enrol_get_users_courses', { userid: currentUserId });
    } catch (courseErr) {
      if (courseErr.message === 'invalidtoken') throw courseErr;
      const info = await api.moodleCall(token, 'core_webservice_get_site_info');
      if (!info || !info.userid) throw new Error('no userid');
      currentUserId = info.userid;
      try { localStorage.setItem('nie_moodle_userid', String(currentUserId)); } catch (e) {}
      all = await api.moodleCall(token, 'core_enrol_get_users_courses', { userid: currentUserId });
    }

    if (btn) btn.classList.remove('spinning');

    if (!Array.isArray(all) || !all.length) {
      const list = document.getElementById('courses-list');
      if (list) list.innerHTML = stateHtml('No courses found.');
      return;
    }

    // Store all courses and detect all available semesters with clustering
    allCourses = all;
    const semesters = assignSemesters(allCourses);
    currentSem = semesters[0] || 1;

    // Cache all courses for semester switching
    localStorage.setItem(
      CONFIG.COURSES_KEY,
      JSON.stringify({ allCourses, sem: currentSem })
    );

    // Build dropdown and show courses for current sem
    buildSemDropdown(semesters, currentSem);
    switchSem(currentSem);
  } catch (e) {
    if (e.message === 'invalidtoken') {
      handleInvalidToken();
      return;
    }
    if (btn) btn.classList.remove('spinning');
    if (!cachedCourses.length) {
      const list = document.getElementById('courses-list');
      if (list) list.innerHTML = stateHtml('Could not load courses. Tap refresh.');
    }
  }
}

// ── Semester Categorization Algorithm (Category ID & Timestamp) ──
export function assignSemesters(courses) {
  if (!Array.isArray(courses) || !courses.length) return [];

  // Step 1: Group courses by category ID and compute average timestamp per category
  const catMap = {};

  courses.forEach(c => {
    const catId = c.category || 0;
    if (!catMap[catId]) {
      catMap[catId] = { courses: [], totalTimestamp: 0, count: 0 };
    }
    catMap[catId].courses.push(c);
    const ts = c.startdate || c.lastaccess || 0;
    if (ts > 0) {
      catMap[catId].totalTimestamp += ts;
      catMap[catId].count++;
    }
  });

  // Calculate average timestamp for each category
  const categories = Object.values(catMap).map(item => {
    item.avgTimestamp = item.count > 0 ? item.totalTimestamp / item.count : 0;
    return item;
  });

  // Sort categories by avgTimestamp descending (newest semester first)
  categories.sort((a, b) => b.avgTimestamp - a.avgTimestamp);

  // Step 2: Cluster categories into Semesters
  // Categories whose timestamps are within 90 days (7,776,000 seconds) belong to SAME semester
  const CLUSTER_WINDOW = 90 * 24 * 3600;
  const clusters = [];

  categories.forEach(cat => {
    // Newest categories come first, so only the last cluster can be in range.
    const lastCluster = clusters[clusters.length - 1];
    if (lastCluster && cat.avgTimestamp > 0 && lastCluster.avgTimestamp - cat.avgTimestamp <= CLUSTER_WINDOW) {
      lastCluster.categories.push(cat);
    } else {
      clusters.push({ categories: [cat], avgTimestamp: cat.avgTimestamp });
    }
  });

  return clusters.map((cluster, index) => {
    const semester = clusters.length - index;
    for (const category of cluster.categories) {
      for (const course of category.courses) course._sem = semester;
    }
    return semester;
  });
}

export function semNum(course) {
  return course ? (course._sem || 0) : 0;
}

// ── Semester Dropdown Logic ─────────────────────────────────
function buildSemDropdown(semesters, activeSem) {
  const dropdown = document.getElementById('sem-dropdown');
  const menu = document.getElementById('sem-menu');
  const label = document.getElementById('sem-trigger-label');
  if (!dropdown || !menu || !label) return;

  if (semesters.length <= 1) {
    dropdown.classList.remove('visible');
    return;
  }

  dropdown.classList.add('visible');
  label.textContent = 'Sem ' + activeSem;

  let html = '';
  semesters.forEach(sem => {
    const isActive = sem === activeSem;
    html += `<button class="sem-option${isActive ? ' active' : ''}" data-sem="${sem}" onclick="selectSem(${sem})">Sem ${sem}</button>`;
  });
  menu.innerHTML = html;
}

export function toggleSemDropdown() {
  document.getElementById('sem-dropdown')?.classList.toggle('open');
}

export function closeSemDropdown() {
  document.getElementById('sem-dropdown')?.classList.remove('open');
}

export function selectSem(sem) {
  closeSemDropdown();
  if (sem === currentSem) return;
  currentSem = sem;
  switchSem(sem);
}

export function switchSem(sem) {
  const label = document.getElementById('sem-trigger-label');
  if (label) label.textContent = sem > 0 ? 'Sem ' + sem : 'Others';

  // Reset search query on semester change
  const searchInput = document.getElementById('course-search');
  if (searchInput) searchInput.value = '';

  // Update active state in menu options
  const options = document.querySelectorAll('.sem-option');
  options.forEach(opt => {
    opt.classList.toggle('active', parseInt(opt.getAttribute('data-sem'), 10) === sem);
  });

  // Filter courses to selected semester
  const filtered = sem > 0
    ? allCourses.filter(c => semNum(c) === sem)
    : allCourses.filter(c => semNum(c) === 0);

  cachedCourses = filtered;
  renderCourseList(filtered);
}

export function refreshCourses() {
  if (!token) {
    showView('auth');
    return;
  }
  fetchCoursesFromApi(true);
}

export function showCourses(fromPopState = false) {
  if (!fromPopState && history.state?.subview === 'content') {
    history.back();
    return;
  }
  showView('courses');
}

// ── Course Content Accordion View ────────────────────────────
export async function openCourse(idx) {
  const course = displayedCourses[idx] || cachedCourses[idx];
  if (!course) return;

  if (!token) {
    const c = loadCreds();
    if (c && c.moodleEmail && c.moodlePass) {
      showView('auth');
      showAuthOverlay();
      doLoginWithCreds(c.moodleEmail, c.moodlePass);
    } else {
      showView('auth');
    }
    return;
  }

  const info = parseCourseInfo(course.fullname);
  const titleEl = document.getElementById('content-title');
  const listEl = document.getElementById('content-list');
  if (titleEl) titleEl.textContent = info.name;
  if (listEl) listEl.innerHTML = loadingHtml();
  showView('content');
  if (history.state?.subview !== 'content') {
    history.pushState({ route: 'moodle', subview: 'content' }, '', window.location.pathname + window.location.search);
  }

  try {
    const sections = await api.moodleCall(token, 'core_course_get_contents', { courseid: course.id });
    if (!Array.isArray(sections) || !sections.length) {
      if (listEl) listEl.innerHTML = stateHtml('No content in this course.');
      return;
    }

    let html = '';
    let hasAny = false;
    let hasDocx = false;
    sections.forEach((sec, si) => {
      if (!sec.modules || !sec.modules.length) return;
      // Skip simple layout labels, quizzes, and Announcements
      const real = sec.modules.filter(m => {
        if (m.modname === 'label') return false;
        if (m.modname === 'quiz') return false;
        if (m.modname === 'forum' && m.name && m.name.toLowerCase() === 'announcements') return false;
        return true;
      });
      if (!real.length) return;
      hasAny = true;

      const secName = sec.name || 'Section ' + (si + 1);

      html += `
        <div class="section-card" id="sc-${si}">
          <div class="section-header">
            <span class="section-title">${escHtml(secName)}</span>
          </div>
          <div class="section-body">
            <div class="section-body-inner">`;

      real.forEach(mod => {
        if (mod.contents && mod.contents.length) {
          mod.contents.forEach(f => {
            if (!f.fileurl) return;
            const ext = (f.filename || '').split('.').pop().toLowerCase();
            if (SUPERDOC_EXTS.has(ext)) hasDocx = true;
            const size = f.filesize ? (f.filesize > 1048576 ? (f.filesize / 1048576).toFixed(1) + ' MB' : Math.ceil(f.filesize / 1024) + ' KB') : '';
            const isImage = IMAGE_EXTS.has(ext);
            const isPdf = ext === 'pdf';
            const isOfficeDoc = OFFICE_DOC_EXTS.has(ext);
            const isVideo = VIDEO_EXTS.has(ext);
            const isAudio = AUDIO_EXTS.has(ext);

            // Determine file badge
            const badge = getFileBadge(f.filename, mod.modname);

            // Resource display name
            let displayName = f.filename;
            if (mod.modname === 'resource') {
              displayName = mod.name;
            } else if (mod.modname === 'folder' && mod.contents.length === 1) {
              displayName = mod.name;
            }
            displayName = decodeHtml(displayName);

            // Proxy URL routes to backend proxy
            const proxyUrl = api.getMoodleFileProxyUrl(f.fileurl, token, userName, false);
            const downloadProxyUrl = api.getMoodleFileProxyUrl(f.fileurl, token, userName, true);

            if (isImage) {
              const onclickAction = `openImageLightbox(${escHtml(JSON.stringify(proxyUrl))},${escHtml(JSON.stringify(displayName))})`;
              html += `
                <div class="res-item">
                  <span class="res-badge ${badge.toLowerCase()}">${badge}</span>
                  <span class="res-name">${escHtml(displayName)}</span>
                  ${size ? `<span class="res-size">${size}</span>` : ''}
                  <div class="res-actions">
                    <button class="res-btn btn-view" onclick="${onclickAction}">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg><span>View</span>
                    </button>
                    <a href="${escHtml(downloadProxyUrl)}" class="res-btn btn-download" download>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Download</span>
                    </a>
                  </div>
                </div>`;
            } else if (isPdf || isOfficeDoc || isVideo || isAudio) {
              const onclickAction = `openDocLightbox(${escHtml(JSON.stringify(proxyUrl))},${escHtml(JSON.stringify(displayName))},${escHtml(JSON.stringify(ext))})`;
              const warmAttr = SUPERDOC_EXTS.has(ext) ? ' onpointerenter="warmSuperDoc()"' : '';
              const isMedia = isVideo || isAudio;
              const btnIcon = isMedia
                ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>'
                : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
              const btnLabel = isMedia ? 'Play' : 'View';

              html += `
                <div class="res-item">
                  <span class="res-badge ${badge.toLowerCase()}">${badge}</span>
                  <span class="res-name">${escHtml(displayName)}</span>
                  ${size ? `<span class="res-size">${size}</span>` : ''}
                  <div class="res-actions">
                    <button class="res-btn btn-view"${warmAttr} onclick="${onclickAction}">
                      ${btnIcon}<span>${btnLabel}</span>
                    </button>
                    <a href="${escHtml(downloadProxyUrl)}" class="res-btn btn-download" download>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Download</span>
                    </a>
                  </div>
                </div>`;
            } else {
              // HTML files, web links, and other external resources open directly in a new tab
              html += `
                <div class="res-item">
                  <span class="res-badge ${badge.toLowerCase()}">${badge}</span>
                  <span class="res-name">${escHtml(displayName)}</span>
                  ${size ? `<span class="res-size">${size}</span>` : ''}
                  <div class="res-actions">
                    <a href="${escHtml(proxyUrl)}" class="res-btn btn-view" target="_blank" rel="noopener">
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg><span>Open</span>
                    </a>
                    <a href="${escHtml(downloadProxyUrl)}" class="res-btn btn-download" download>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg><span>Download</span>
                    </a>
                  </div>
                </div>`;
            }
          });
        } else {
          // Fallback if there is a web link but no contents files
          const modUrl = mod.url || '';
          const badge = getFileBadge('', mod.modname);
          if (modUrl) {
            const decodedName = decodeHtml(mod.name);
            html += `
              <div class="res-item">
                <span class="res-badge ${badge.toLowerCase()}">${badge}</span>
                <span class="res-name">${escHtml(decodedName)}</span>
                <div class="res-actions">
                  <a href="${escHtml(modUrl)}" class="res-btn btn-view" target="_blank">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg><span>Open</span>
                  </a>
                </div>
              </div>`;
          } else {
            const decodedName = decodeHtml(mod.name);
            html += `
              <div class="res-item no-link">
                <span class="res-badge ${badge.toLowerCase()}">${badge}</span>
                <span class="res-name">${escHtml(decodedName)}</span>
              </div>`;
          }
        }
      });
      html += '</div></div></div>';
    });

    if (!hasAny) html = stateHtml('No downloadable content in this course.');
    if (listEl) {
      listEl.innerHTML = html;
      initStickyHeaders();
    }
    if (hasDocx) scheduleWarmSuperDoc();
  } catch (e) {
    if (e.message === 'invalidtoken') {
      handleInvalidToken();
      return;
    }
    if (listEl) listEl.innerHTML = stateHtml('Could not load course contents. Please try again.');
  }
}

export function initStickyHeaders() {
  const contentList = document.getElementById('content-list');
  if (!contentList) return;

  if (contentList._stickyHandler) {
    contentList.removeEventListener('scroll', contentList._stickyHandler);
  }

  const update = () => {
    const listRect = contentList.getBoundingClientRect();
    const cards = contentList.querySelectorAll('.section-card');
    cards.forEach(card => {
      const header = card.querySelector('.section-header');
      if (!header) return;
      const cardRect = card.getBoundingClientRect();
      const isStuck = cardRect.top < listRect.top - 1 && cardRect.bottom > listRect.top;
      header.classList.toggle('is-stuck', isStuck);
      card.classList.toggle('has-stuck-header', isStuck);
    });
  };

  contentList._stickyHandler = () => {
    requestAnimationFrame(update);
  };

  contentList.addEventListener('scroll', contentList._stickyHandler, { passive: true });
  update();
}

// ── Badge Helpers ────────────────────────────────────────────
export function getFileBadge(filename, modname) {
  if (!filename) {
    return MOD_BADGE_MAP[modname] || (modname || 'FILE').toUpperCase().slice(0, 4);
  }
  const ext = filename.split('.').pop().toLowerCase();
  return EXT_BADGE_MAP[ext] || (ext.length <= 4 ? ext.toUpperCase() : 'FILE');
}

// ── Image Lightbox Handlers ──────────────────────────────────
export function openImageLightbox(url, name, push = true) {
  const lb = document.getElementById('image-lightbox');
  const img = document.getElementById('lightbox-img');
  const cap = document.getElementById('lightbox-caption');
  if (!lb || !img || !cap) return;

  img.src = url;
  cap.textContent = name;
  lb.style.display = 'flex';

  setTimeout(() => {
    lb.classList.add('show');
  }, 12);
  if (push && history.state?.modal !== 'moodle-lightbox') {
    history.pushState({ modal: 'moodle-lightbox', route: 'moodle' }, '', window.location.href);
  }
}

export function closeImageLightbox(fromUi = true) {
  const lb = document.getElementById('image-lightbox');
  if (!lb) return;
  lb.classList.remove('show');

  setTimeout(() => {
    lb.style.display = 'none';
    const img = document.getElementById('lightbox-img');
    if (img) img.src = '';
  }, 300);
  if (fromUi && history.state?.modal === 'moodle-lightbox') {
    history.back();
  }
}

// Load the media player when a video or audio file is opened.
let plyrPromise = null;
function loadPlyr() {
  if (window.Plyr) return Promise.resolve(window.Plyr);
  if (plyrPromise) return plyrPromise;

  plyrPromise = new Promise((resolve, reject) => {
    // 1. Inject Plyr CSS if not already present
    if (!document.querySelector('link[href*="plyr"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://cdn.plyr.io/3.7.8/plyr.css';
      document.head.appendChild(link);
    }

    // 2. Inject Plyr JS
    const s = document.createElement('script');
    s.src = 'https://cdn.plyr.io/3.7.8/plyr.polyfilled.js';
    s.onload = () => {
      if (window.Plyr) {
        resolve(window.Plyr);
      } else {
        reject(new Error('Plyr failed to initialize'));
      }
    };
    s.onerror = () => {
      plyrPromise = null;
      reject(new Error('Failed to load media player script'));
    };
    document.head.appendChild(s);
  });
  return plyrPromise;
}

// Load SuperDoc + its DOCX engine in parallel on demand when a DOCX file is opened.
const SUPERDOC_CDN = 'https://cdn.jsdelivr.net/npm/superdoc@2.37.0/dist-cdn';
const DOCX_ENGINE_CDN = 'https://cdn.jsdelivr.net/npm/@superdoc/docx-engine@0.36.0/dist-cdn';
let superDocPromise = null;
let currentSuperDoc = null;
let docLightboxSessionId = 0;

function ensureStylesheet(href) {
  if (document.querySelector(`link[href="${href}"]`)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  document.head.appendChild(link);
}

function loadSuperDoc() {
  if (window.SuperDoc) return Promise.resolve(window.SuperDoc);
  if (superDocPromise) return superDocPromise;

  ensureStylesheet(`${SUPERDOC_CDN}/superdoc.min.css`);
  ensureStylesheet(`${DOCX_ENGINE_CDN}/style.css`);

  // Pre-import the large DOCX engine module in parallel with superdoc.min.js
  // so browser module cache already holds it when SuperDoc mounts.
  const enginePreload = import(`${DOCX_ENGINE_CDN}/docx-engine.es.js`).catch(() => null);

  const scriptLoad = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${SUPERDOC_CDN}/superdoc.min.js`;
    s.onload = () => {
      if (window.SuperDoc) {
        resolve(window.SuperDoc);
      } else {
        reject(new Error('SuperDoc failed to initialize'));
      }
    };
    s.onerror = () => reject(new Error('Failed to load SuperDoc script'));
    document.head.appendChild(s);
  });

  superDocPromise = Promise.all([scriptLoad, enginePreload])
    .then(([SuperDocCtor]) => SuperDocCtor)
    .catch((err) => {
      superDocPromise = null;
      throw err;
    });
  return superDocPromise;
}

export function warmSuperDoc() {
  const conn = navigator.connection;
  if (conn && (conn.saveData || conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g')) {
    return;
  }
  loadSuperDoc().catch(() => {});
}

function scheduleWarmSuperDoc() {
  if (window.SuperDoc || superDocPromise) return;
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(() => warmSuperDoc(), { timeout: 2500 });
  } else {
    setTimeout(() => warmSuperDoc(), 800);
  }
}

function applySuperDocEmbedPdfTheme(SuperDocCtor, isDark) {
  const root = document.documentElement;
  root.classList.remove('sd-theme-epdf-light', 'sd-theme-epdf-dark');
  if (!SuperDocCtor || typeof SuperDocCtor.createTheme !== 'function') return;

  const font = 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const themeClass = SuperDocCtor.createTheme(isDark ? {
    name: 'epdf-dark',
    font,
    radius: '6px',
    colors: {
      action: '#60a5fa',
      actionHover: '#3b82f6',
      actionText: '#0f172a',
      bg: '#1f2937',
      hoverBg: '#374151',
      activeBg: '#4b5563',
      disabledBg: '#111827',
      text: '#f9fafb',
      textMuted: '#9ca3af',
      textDisabled: '#6b7280',
      border: '#4b5563',
    },
    vars: {
      '--sd-layout-page-bg': '#ffffff',
      '--sd-ui-toolbar-bg': '#1f2937',
      '--sd-ui-toolbar-button-text': '#f9fafb',
      '--sd-ui-toolbar-button-hover-bg': '#374151',
      '--sd-ui-toolbar-button-active-bg': '#4b5563',
      '--sd-ui-toolbar-height': '32px',
      '--sd-ui-dropdown-bg': '#1f2937',
      '--sd-ui-dropdown-border': '#374151',
      '--sd-ui-dropdown-text': '#f9fafb',
      '--sd-ui-dropdown-hover-bg': '#374151',
      '--sd-ui-dropdown-hover-text': '#f9fafb',
      '--sd-ui-dropdown-active-bg': '#4b5563',
      '--sd-ui-dropdown-selected-text': '#60a5fa',
      '--sd-ui-menu-bg': '#1f2937',
      '--sd-ui-menu-border': '#374151',
      '--sd-ui-menu-text': '#f9fafb',
      '--sd-ui-menu-text-muted': '#9ca3af',
      '--sd-ui-menu-item-hover-bg': '#374151',
      '--sd-ui-menu-item-active-bg': '#4b5563',
      '--sd-ui-menu-item-active-text': '#60a5fa',
      '--sd-ui-surface-bg': '#1f2937',
      '--sd-ui-surface-border': '#374151',
      '--sd-ui-find-replace-input-bg': '#111827',
      '--sd-ui-find-replace-input-border': '#4b5563',
      '--sd-ui-find-replace-input-focus-border': '#60a5fa',
      '--sd-ui-find-replace-btn-color': '#f9fafb',
      '--sd-ui-find-replace-btn-hover-bg': '#374151',
      '--sd-ui-find-replace-count-color': '#9ca3af',
      '--sd-ui-find-replace-search-icon-color': '#9ca3af',
      '--sd-ui-find-replace-toggle-active-bg': 'rgba(96, 165, 250, 0.2)',
      '--sd-ui-find-replace-toggle-active-border': '#60a5fa',
      '--sd-ui-find-replace-toggle-active-color': '#60a5fa',
      '--sd-ui-tooltip-bg': '#f9fafb',
      '--sd-ui-tooltip-text': '#111827',
    },
  } : {
    name: 'epdf-light',
    font,
    radius: '6px',
    colors: {
      action: '#3b82f6',
      actionHover: '#2563eb',
      actionText: '#ffffff',
      bg: '#ffffff',
      hoverBg: '#f3f4f6',
      activeBg: '#e5e7eb',
      disabledBg: '#f9fafb',
      text: '#111827',
      textMuted: '#6b7280',
      textDisabled: '#9ca3af',
      border: '#d1d5db',
    },
    vars: {
      '--sd-layout-page-bg': '#ffffff',
      '--sd-ui-toolbar-bg': '#ffffff',
      '--sd-ui-toolbar-button-text': '#111827',
      '--sd-ui-toolbar-button-hover-bg': '#f3f4f6',
      '--sd-ui-toolbar-button-active-bg': '#e5e7eb',
      '--sd-ui-toolbar-height': '32px',
    },
  });
  root.classList.add(themeClass);
}

function destroyCurrentSuperDoc() {
  if (currentSuperDoc) {
    try {
      currentSuperDoc.destroy();
    } catch (e) {}
    currentSuperDoc = null;
  }
  const docxToolbar = document.getElementById('docx-toolbar-sd');
  const docxRuler = document.getElementById('docx-ruler');
  const docxEditor = document.getElementById('docx-editor');
  if (docxToolbar) docxToolbar.innerHTML = '';
  if (docxRuler) docxRuler.innerHTML = '';
  if (docxEditor) docxEditor.innerHTML = '';
  document.documentElement.classList.remove('sd-theme-epdf-light', 'sd-theme-epdf-dark');
}

function ensureEmbedPdfCloseRightmost(viewer) {
  if (!viewer) return;
  const inject = () => {
    try {
      const root = viewer.shadowRoot;
      if (!root) return false;
      if (!root.getElementById('epdf-close-rightmost-style')) {
        const style = document.createElement('style');
        style.id = 'epdf-close-rightmost-style';
        style.textContent = `
          button[aria-label="Close"],
          button[title="Close"],
          :has(> button[aria-label="Close"]),
          :has(> button[title="Close"]) {
            order: 99999 !important;
          }
        `;
        root.appendChild(style);
      }
      return true;
    } catch (e) {
      return false;
    }
  };

  // Immediate check, microtask (after DOM attachment), and on epdf:ready
  if (!inject()) {
    queueMicrotask(inject);
    viewer.addEventListener('epdf:ready', inject, { once: true });
  }
}

// ── Document Lightbox Handlers ───────────────────────────────
export function openDocLightbox(url, name, ext, push = true) {
  const lb = document.getElementById('doc-lightbox');
  const ifr = document.getElementById('doc-iframe');
  const pdfC = document.getElementById('pdf-container');
  const docxC = document.getElementById('docx-container');
  const mediaC = document.getElementById('media-container');
  const loader = document.getElementById('doc-loader');
  const title = document.getElementById('doc-title');
  const videoEl = document.getElementById('plyr-video');
  const audioEl = document.getElementById('plyr-audio');
  if (!lb || !title) return;

  const sessionId = ++docLightboxSessionId;
  title.textContent = name || 'Document';
  lb.classList.remove('no-header');

  if (!ext && url) {
    const cleanUrl = url.split('?')[0].split('#')[0];
    ext = cleanUrl.split('.').pop().toLowerCase();
  }

  const isDocx = SUPERDOC_EXTS.has(ext) || /\.docx(\?|#|$)/i.test(url);
  const isMsDoc = MS_DOC_EXTS.has(ext);
  const isGoogleDoc = GOOGLE_DOC_EXTS.has(ext);
  const isPdf = ext === 'pdf' || /\.pdf(\?|#|$)/i.test(url);
  const isVideo = VIDEO_EXTS.has(ext);
  const isAudio = AUDIO_EXTS.has(ext);
  const absoluteUrl = url.startsWith('http') ? url : window.location.origin + url;

  if (ifr) ifr.style.display = 'none';
  if (pdfC) {
    pdfC.style.display = 'none';
    pdfC.classList.remove('active');
    pdfC.innerHTML = '';
  }
  if (docxC) {
    docxC.style.display = 'none';
    docxC.classList.remove('active');
  }
  destroyCurrentSuperDoc();
  if (mediaC) {
    mediaC.style.display = 'none';
    mediaC.classList.remove('active');
  }
  if (loader) {
    loader.style.display = 'none';
    loader.classList.remove('overlay-top');
  }
  if (videoEl) {
    videoEl.style.display = 'none';
    videoEl.src = '';
  }
  if (audioEl) {
    audioEl.style.display = 'none';
    audioEl.src = '';
  }

  // Clean up any existing Plyr instance
  if (window.currentPlyr) {
    try {
      window.currentPlyr.destroy();
    } catch(e) {}
    window.currentPlyr = null;
  }

  if (isVideo || isAudio) {
    if (mediaC) {
      mediaC.style.display = 'flex';
      mediaC.classList.add('active');
    }
    const targetEl = isVideo ? videoEl : audioEl;
    if (targetEl) {
      targetEl.style.display = 'block';
      targetEl.src = url;

      loadPlyr().then(Plyr => {
        if (targetEl.src && !window.currentPlyr) {
          try {
            window.currentPlyr = new Plyr(targetEl, {
              title: name,
              controls: ['play-large', 'play', 'progress', 'current-time', 'mute', 'volume', 'fullscreen'],
              autoplay: false
            });
          } catch(e) {}
        }
      }).catch(() => {});
    }
  } else if (isDocx && docxC) {
    lb.classList.add('no-header');
    docxC.style.display = 'flex';
    docxC.classList.add('active');
    if (loader) {
      loader.classList.add('overlay-top');
      loader.innerHTML = '<div class="spinner" style="margin-bottom: 16px;"></div>Loading Word viewer...';
      loader.style.display = 'flex';
    }

    let docSrc = absoluteUrl;
    if (!docSrc.includes(CONFIG.API_BASE)) {
      docSrc = api.getFileProxyUrl(absoluteUrl, { name });
    }
    let downloadUrl = absoluteUrl;
    if (docSrc.includes('/api/moodle/file')) {
      try {
        const u = new URL(docSrc);
        u.searchParams.set('download', '1');
        downloadUrl = u.toString();
      } catch (e) {}
    }

    const showDocxError = () => {
      hideDocLoader();
      lb.classList.remove('no-header');
      destroyCurrentSuperDoc();
      const editorEl = document.getElementById('docx-editor');
      if (editorEl) {
        editorEl.innerHTML = `
          <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;color:var(--text);">
            <div style="font-weight:700;font-size:0.95rem;">Unable to preview this Word document.</div>
            <a href="${escHtml(downloadUrl)}" class="res-btn btn-view" style="padding:10px 16px;font-size:0.85rem;text-decoration:none;" download>Download Document</a>
          </div>`;
      }
    };

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const safeName = (name && /\.docx$/i.test(name)) ? name : `${name || 'document'}.docx`;
    const docFilePromise = fetch(docSrc)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.blob();
      })
      .then((blob) => new File([blob], safeName, {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }));

    Promise.all([loadSuperDoc(), docFilePromise]).then(([SuperDocCtor, docFile]) => {
      if (sessionId !== docLightboxSessionId) return;
      applySuperDocEmbedPdfTheme(SuperDocCtor, isDark);

      currentSuperDoc = new SuperDocCtor({
        selector: '#docx-editor',
        document: docFile,
        title: (name || 'Document').replace(/\.docx$/i, ''),
        role: 'viewer',
        documentMode: 'viewing',
        allowSelectionInViewMode: true,
        contained: true,
        rulers: false,
        rulerContainer: '#docx-ruler',
        zoom: { initial: 100, mode: 'fit-width' },
        telemetry: { enabled: false },
        uiDisplayFallbackFont: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        ui: {
          comments: false,
          search: { replaceControls: false },
          toolbar: {
            container: '#docx-toolbar-sd',
            responsiveTo: 'container',
            excludeItems: [
              'undo', 'redo',
              'font-family', 'font-size',
              'bold', 'italic', 'underline', 'strikethrough',
              'text-color', 'highlight-color', 'clear-formatting', 'copy-format',
              'text-align', 'bullet-list', 'numbered-list',
              'indent-decrease', 'indent-increase', 'line-height', 'linked-style',
              'link', 'image', 'table', 'table-actions',
              'watermark', 'page-number',
              'comments-layout', 'document-mode',
              'track-changes-accept-selection', 'track-changes-reject-selection',
            ],
          },
        },
        onReady: () => {
          if (sessionId !== docLightboxSessionId) return;
          hideDocLoader();
        },
        onContentError: ({ error }) => {
          if (sessionId !== docLightboxSessionId) return;
          console.error('SuperDoc failed to open DOCX:', error);
          showDocxError();
        },
      });
    }).catch((err) => {
      if (sessionId !== docLightboxSessionId) return;
      console.error('SuperDoc load failed:', err);
      showDocxError();
    });
  } else if (isMsDoc || isGoogleDoc || (!isPdf && !isVideo && !isAudio)) {
    if (loader) loader.style.display = 'flex';
    if (ifr) {
      ifr.style.display = 'block';
      ifr.onload = () => hideDocLoader();
      if (isMsDoc) {
        ifr.src = 'https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(absoluteUrl);
      } else if (isGoogleDoc) {
        ifr.src = 'https://docs.google.com/gview?url=' + encodeURIComponent(absoluteUrl) + '&embedded=true';
      } else {
        ifr.src = url;
      }
    }
  } else if (isPdf) {
    if (pdfC) {
      lb.classList.add('no-header');
      pdfC.innerHTML = '';

      // Route external PDFs through our backend proxy to supply CORS headers.
      // Proxy URL embeds auth tokens as query params — no fetch hook needed.
      let pdfSrc = absoluteUrl;
      if (!pdfSrc.includes(CONFIG.API_BASE)) {
        pdfSrc = api.getFileProxyUrl(absoluteUrl, { name });
      }

      const viewer = document.createElement('embedpdf-viewer');
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark' ||
        (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      viewer.setAttribute('theme', isDark ? 'dark' : 'light');
      viewer.config = {
        theme: isDark ? 'dark' : 'light',
        commands: [
          {
            id: 'app:close',
            label: 'Close',
            icon: 'x',
            run: () => {
              if (typeof window.closeDocLightbox === 'function') {
                window.closeDocLightbox(true);
              }
            },
          },
        ],
        layout: (layout) => {
          try {
            return layout.add({ command: 'app:close', importance: 10 }, { to: 'main', section: 'end' });
          } catch (e) {
            try {
              return layout.add('app:close', { to: 'main', section: 'end' });
            } catch (err) {
              return layout;
            }
          }
        },
        onReady: () => {
          ensureEmbedPdfCloseRightmost(viewer);
        },
      };
      viewer.setAttribute('src', pdfSrc);
      viewer.style.width = '100%';
      viewer.style.height = '100%';
      pdfC.appendChild(viewer);
      ensureEmbedPdfCloseRightmost(viewer);
      pdfC.style.display = 'block';
      pdfC.classList.add('active');
      if (loader) loader.style.display = 'none';
    }
  }

  lb.style.display = 'flex';
  setTimeout(() => {
    lb.classList.add('show');
  }, 12);
  if (push && history.state?.modal !== 'moodle-lightbox' && history.state?.modal !== 'doc-lightbox') {
    const currentRoute = history.state?.route || 'dashboard';
    history.pushState({ modal: 'doc-lightbox', route: currentRoute }, '', window.location.href);
  }
}

export function hideDocLoader() {
  const loader = document.getElementById('doc-loader');
  if (loader) {
    loader.style.display = 'none';
    loader.classList.remove('overlay-top');
    loader.innerHTML = '<div class="spinner" style="margin-bottom: 16px;"></div>Loading document...';
  }
}

export function closeDocLightbox(fromUi = true) {
  const lb = document.getElementById('doc-lightbox');
  if (!lb) return;
  docLightboxSessionId++;
  lb.classList.remove('show');

  if (window.currentPlyr) {
    try {
      window.currentPlyr.stop();
    } catch(e) {}
  }

  setTimeout(() => {
    lb.style.display = 'none';
    lb.classList.remove('no-header');
    const ifr = document.getElementById('doc-iframe');
    const pdfC = document.getElementById('pdf-container');
    const docxC = document.getElementById('docx-container');
    const mediaC = document.getElementById('media-container');
    const loader = document.getElementById('doc-loader');
    const videoEl = document.getElementById('plyr-video');
    const audioEl = document.getElementById('plyr-audio');
    if (ifr) ifr.src = '';
    if (pdfC) { pdfC.innerHTML = ''; pdfC.classList.remove('active'); }
    if (docxC) { docxC.style.display = 'none'; docxC.classList.remove('active'); }
    destroyCurrentSuperDoc();
    if (loader) {
      loader.style.display = 'none';
      loader.classList.remove('overlay-top');
      loader.innerHTML = '<div class="spinner" style="margin-bottom: 16px;"></div>Loading document...';
    }
    if (videoEl) {
      videoEl.pause?.();
      videoEl.src = '';
    }
    if (audioEl) {
      audioEl.pause?.();
      audioEl.src = '';
    }
    if (mediaC) mediaC.classList.remove('active');

    if (window.currentPlyr) {
      try {
        window.currentPlyr.destroy();
      } catch(e) {}
      window.currentPlyr = null;
    }
  }, 300);

  if (fromUi && (history.state?.modal === 'moodle-lightbox' || history.state?.modal === 'doc-lightbox')) {
    history.back();
  }
}

// Global escape key handler to close lightboxes
if (typeof window !== 'undefined' && !window._lightboxKeydownBound) {
  window._lightboxKeydownBound = true;
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      const docLb = document.getElementById('doc-lightbox');
      if (docLb && (docLb.classList.contains('show') || docLb.style.display === 'flex')) {
        closeDocLightbox(true);
        return;
      }
      const imgLb = document.getElementById('image-lightbox');
      if (imgLb && (imgLb.classList.contains('show') || imgLb.style.display === 'flex')) {
        closeImageLightbox(true);
        return;
      }
    }
  });
}

// ── Bind Window Global Handlers ──────────────────────────────
if (typeof window !== 'undefined') {
  window.doLogin = doLogin;
  window.refreshCourses = refreshCourses;
  window.showCourses = showCourses;
  window.filterCourses = filterCourses;
  window.toggleSemDropdown = toggleSemDropdown;
  window.closeSemDropdown = closeSemDropdown;
  window.selectSem = selectSem;
  window.switchSem = switchSem;
  window.openCourse = openCourse;
  window.openImageLightbox = openImageLightbox;
  window.closeImageLightbox = closeImageLightbox;
  window.openDocLightbox = openDocLightbox;
  window.closeDocLightbox = closeDocLightbox;
  window.hideDocLoader = hideDocLoader;
  window.warmSuperDoc = warmSuperDoc;
}
