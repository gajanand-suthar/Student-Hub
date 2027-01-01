// ═══════════════════════════════════════════════════════════════
//  STUDENT HUB — Moodle Client Logic
// ═══════════════════════════════════════════════════════════════

import { CONFIG } from './config.js';
import { api } from './api.js';
import { loadCreds, escHtml, toTitleCase, loadUser } from './shared.js';
import { mountCourseResourceTabs } from './materials.js';

// ── State Management ──────────────────────────────────────────
let token = '';
let currentUserId = null;
let currentSem = 0;
let allCourses = [];       // all enrolled courses across all semesters
let cachedCourses = [];    // courses for the currently selected semester
let displayedCourses = []; // currently rendered courses (filtered or searched)
let userName = 'Anonymous';
let openCourseReqId = 0;

// ── File Extension Classification Sets & Badge Map ────────────
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'tiff', 'tif', 'avif', 'heic']);
const DOCX_EXTS = new Set(['docx']);
const PPTX_EXTS = new Set(['pptx']);
const MS_DOC_EXTS = new Set(['xls', 'xlsx', 'csv']);
const GOOGLE_DOC_EXTS = new Set(['doc', 'ppt', 'odp', 'odt', 'ods', 'rtf']);
const OFFICE_DOC_EXTS = new Set([...DOCX_EXTS, ...PPTX_EXTS, ...MS_DOC_EXTS, ...GOOGLE_DOC_EXTS, 'txt']);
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

  const reqId = ++openCourseReqId;
  try {
    const sections = await api.moodleCall(token, 'core_course_get_contents', { courseid: course.id });
    if (reqId !== openCourseReqId) return;
    if (!Array.isArray(sections) || !sections.length) {
      if (listEl) {
        mountCourseResourceTabs(course, listEl, stateHtml('No content in this course.'), {
          courseName: info.name,
          authorName: userName
        });
        initStickyHeaders();
      }
      return;
    }

    let html = '';
    let hasAny = false;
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
                    <button class="res-btn btn-view" onclick="${onclickAction}">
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
    if (reqId !== openCourseReqId) return;
    if (listEl) {
      mountCourseResourceTabs(course, listEl, html, {
        courseName: info.name,
        authorName: userName
      });
      initStickyHeaders();
    }
  } catch (e) {
    if (reqId !== openCourseReqId) return;
    if (e.message === 'invalidtoken') {
      handleInvalidToken();
      return;
    }
    if (listEl) {
      mountCourseResourceTabs(
        course,
        listEl,
        stateHtml('Could not load course contents. Please try again.'),
        { courseName: info.name, authorName: userName }
      );
      initStickyHeaders();
    }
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
      const headerRect = header.getBoundingClientRect();
      const isStuck = cardRect.top < listRect.top - 0.25 && cardRect.bottom > listRect.top;
      header.classList.toggle('is-stuck', isStuck);
      card.classList.toggle('has-stuck-header', isStuck);
      if (isStuck) {
        // Account for .section-card's 1.5px bottom border so remaining hits 0 when flush
        const remaining = (cardRect.bottom - 1.5) - headerRect.bottom;
        const bottomRadius = Math.max(0, Math.min(20, 20 - remaining));
        header.style.setProperty('--hdr-br', `${bottomRadius.toFixed(1)}px`);
        header.classList.toggle('is-at-bottom', remaining <= 1);
      } else {
        header.style.removeProperty('--hdr-br');
        header.classList.remove('is-at-bottom');
      }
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

// Self-hosted DOCX (~173 KB: JSZip + docx-preview) and PPTX (~358 KB: PPTXjs v2) viewers precached by sw.js.
let docxPreviewPromise = null;
let pptxJsPromise = null;
let docxViewerCleanup = null;
let docLightboxSessionId = 0;

function loadScriptSequential(src) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[data-vendor-src="${src}"]`);
    if (existing && existing.dataset.loaded === '1') {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.dataset.vendorSrc = src;
    s.onload = () => {
      s.dataset.loaded = '1';
      resolve();
    };
    s.onerror = () => {
      s.remove();
      reject(new Error(`Failed to load ${src}`));
    };
    document.head.appendChild(s);
  });
}

function loadDocxPreview() {
  if (window.docx && typeof window.docx.renderAsync === 'function' && window.JSZip) {
    return Promise.resolve(window.docx);
  }
  if (docxPreviewPromise) return docxPreviewPromise;

  const jszipUrl = new URL('../vendor/jszip.min.js', import.meta.url).href;
  const docxUrl = new URL('../vendor/docx-preview.min.js', import.meta.url).href;

  docxPreviewPromise = (window.JSZip ? Promise.resolve() : loadScriptSequential(jszipUrl))
    .then(() => loadScriptSequential(docxUrl))
    .then(() => {
      if (window.docx && typeof window.docx.renderAsync === 'function') {
        return window.docx;
      }
      throw new Error('docx-preview failed to initialize');
    })
    .catch((err) => {
      docxPreviewPromise = null;
      throw err;
    });
  return docxPreviewPromise;
}

function loadPptxJs() {
  if (window.PPTXjs && typeof window.PPTXjs.PptxViewer === 'function') {
    return Promise.resolve(window.PPTXjs);
  }
  if (pptxJsPromise) return pptxJsPromise;

  const pptxUrl = new URL('../vendor/pptxjs.umd.js', import.meta.url).href;
  pptxJsPromise = loadScriptSequential(pptxUrl)
    .then(() => {
      if (window.PPTXjs && typeof window.PPTXjs.PptxViewer === 'function') {
        return window.PPTXjs;
      }
      throw new Error('PPTXjs failed to initialize');
    })
    .catch((err) => {
      pptxJsPromise = null;
      throw err;
    });
  return pptxJsPromise;
}

function destroyCurrentDocxViewer() {
  if (docxViewerCleanup) {
    try {
      docxViewerCleanup();
    } catch (e) {}
    docxViewerCleanup = null;
  }
  const editorEl = document.getElementById('docx-editor');
  const searchBar = document.getElementById('docx-search-bar');
  const searchInput = document.getElementById('docx-search-input');
  const searchCount = document.getElementById('docx-search-count');
  const searchToggle = document.getElementById('docx-search-toggle');
  const pagerEl = document.getElementById('docx-pager');
  const titleEl = document.getElementById('docx-tb-title');
  if (editorEl) {
    editorEl.innerHTML = '';
    editorEl.scrollTop = 0;
    editorEl.scrollLeft = 0;
  }
  if (searchBar) searchBar.hidden = true;
  if (searchInput) searchInput.value = '';
  if (searchCount) searchCount.textContent = '';
  if (searchToggle) searchToggle.classList.remove('active');
  if (pagerEl) pagerEl.hidden = true;
  if (titleEl) titleEl.textContent = '';
}

function mountPagedViewer({
  editorEl,
  wrapper,
  pageEntries,
  defaultWidth = 794,
  syncSizesFn = () => false,
  applyScaleFn,
  name,
  downloadUrl,
  sessionId,
  extraCleanup = null,
}) {
  const zoomOutBtn = document.getElementById('docx-zoom-out');
  const zoomInBtn = document.getElementById('docx-zoom-in');
  const searchToggle = document.getElementById('docx-search-toggle');
  const searchBar = document.getElementById('docx-search-bar');
  const searchInput = document.getElementById('docx-search-input');
  const searchCount = document.getElementById('docx-search-count');
  const searchPrev = document.getElementById('docx-search-prev');
  const searchNext = document.getElementById('docx-search-next');
  const searchClose = document.getElementById('docx-search-close');
  const downloadBtn = document.getElementById('docx-download-btn');
  const pagerEl = document.getElementById('docx-pager');
  const prevPageBtn = document.getElementById('docx-prev-page');
  const nextPageBtn = document.getElementById('docx-next-page');
  const pageLabel = document.getElementById('docx-page-label');

  const ac = new AbortController();
  const { signal } = ac;
  const MIN_SCALE = 0.2;
  const MAX_SCALE = 3;
  let zoomMode = 'fit';
  let currentScale = 1;
  let hits = [];
  let activeHitIdx = -1;

  if (pageEntries.length > 1) {
    wrapper.classList.add('has-pager');
  }

  const getFitScale = () => {
    if (!pageEntries.length) return 1;
    const cs = getComputedStyle(wrapper);
    const padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
    const viewportW = editorEl.clientWidth || window.innerWidth || 360;
    const avail = Math.max(200, viewportW - padX);
    const maxW = pageEntries.reduce((m, entry) => Math.max(m, entry.natW), defaultWidth);
    return Math.min(1, Math.max(MIN_SCALE, Math.floor((avail / maxW) * 1000) / 1000));
  };

  const getCurrentPageIdx = () => {
    if (!pageEntries.length) return 0;
    const viewMid = editorEl.getBoundingClientRect().top + editorEl.clientHeight * 0.35;
    let bestIdx = 0;
    let bestDist = Infinity;
    pageEntries.forEach((entry, idx) => {
      const r = entry.slot.getBoundingClientRect();
      const dist = viewMid < r.top ? r.top - viewMid : viewMid > r.bottom ? viewMid - r.bottom : 0;
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = idx;
      }
    });
    return bestIdx;
  };

  const updatePager = () => {
    if (!pagerEl || !pageLabel) return;
    if (pageEntries.length <= 1) {
      pagerEl.hidden = true;
      return;
    }
    pagerEl.hidden = false;
    const idx = getCurrentPageIdx();
    pageLabel.textContent = `${idx + 1} / ${pageEntries.length}`;
    if (prevPageBtn) prevPageBtn.disabled = idx <= 0;
    if (nextPageBtn) nextPageBtn.disabled = idx >= pageEntries.length - 1;
  };

  const applyZoom = (modeOrVal, anchor = null) => {
    const prevScale = currentScale;
    if (modeOrVal === 'fit') {
      zoomMode = 'fit';
      currentScale = getFitScale();
    } else {
      zoomMode = 'manual';
      const num = Number(modeOrVal);
      currentScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Number.isFinite(num) ? num : 1));
    }

    for (const entry of pageEntries) {
      applyScaleFn(entry, currentScale);
    }

    if (anchor && prevScale > 0) {
      const baseScale = anchor.baseScale ?? prevScale;
      const ratio = currentScale / baseScale;
      const baseLeft = anchor.baseScrollLeft ?? editorEl.scrollLeft;
      const baseTop = anchor.baseScrollTop ?? editorEl.scrollTop;
      editorEl.scrollLeft = Math.max(0, (baseLeft + anchor.focalX) * ratio - anchor.focalX);
      editorEl.scrollTop = Math.max(0, (baseTop + anchor.focalY) * ratio - anchor.focalY);
    }

    if (zoomOutBtn) zoomOutBtn.disabled = currentScale <= MIN_SCALE + 0.01;
    if (zoomInBtn) zoomInBtn.disabled = currentScale >= MAX_SCALE - 0.01;
    updatePager();
  };

  const jumpToPage = (idx) => {
    const clamped = Math.max(0, Math.min(pageEntries.length - 1, idx));
    pageEntries[clamped]?.slot.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const clearHighlights = () => {
    editorEl.querySelectorAll('mark.docx-search-hit').forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent), mark);
      parent.normalize();
    });
    hits = [];
    activeHitIdx = -1;
  };

  const activateHit = (idx) => {
    if (!hits.length) {
      if (searchCount) searchCount.textContent = searchInput?.value.trim() ? '0 / 0' : '';
      return;
    }
    hits.forEach(h => h.classList.remove('active'));
    activeHitIdx = ((idx % hits.length) + hits.length) % hits.length;
    const el = hits[activeHitIdx];
    el.classList.add('active');
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (searchCount) searchCount.textContent = `${activeHitIdx + 1} / ${hits.length}`;
  };

  const runSearch = (query) => {
    clearHighlights();
    const q = (query || '').trim();
    if (!q) {
      if (searchCount) searchCount.textContent = '';
      return;
    }
    const walker = document.createTreeWalker(wrapper, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.parentElement) return NodeFilter.FILTER_REJECT;
        const tag = node.parentElement.tagName;
        if (tag === 'STYLE' || tag === 'SCRIPT') return NodeFilter.FILTER_REJECT;
        if (node.parentElement.closest('.pptxjs-toolbar, .pptxjs-progress')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const textNodes = [];
    let n;
    while ((n = walker.nextNode())) textNodes.push(n);

    const qLower = q.toLowerCase();
    for (const node of textNodes) {
      const text = node.nodeValue;
      const lower = text.toLowerCase();
      let pos = lower.indexOf(qLower);
      if (pos === -1) continue;

      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      while (pos !== -1) {
        if (pos > lastIdx) frag.appendChild(document.createTextNode(text.slice(lastIdx, pos)));
        const mark = document.createElement('mark');
        mark.className = 'docx-search-hit';
        mark.textContent = text.slice(pos, pos + q.length);
        frag.appendChild(mark);
        hits.push(mark);
        lastIdx = pos + q.length;
        pos = lower.indexOf(qLower, lastIdx);
      }
      if (lastIdx < text.length) frag.appendChild(document.createTextNode(text.slice(lastIdx)));
      node.parentNode.replaceChild(frag, node);
    }
    activateHit(0);
  };

  const toggleSearch = (open) => {
    if (!searchBar) return;
    const shouldOpen = open !== undefined ? open : searchBar.hidden;
    searchBar.hidden = !shouldOpen;
    if (searchToggle) searchToggle.classList.toggle('active', shouldOpen);
    if (shouldOpen) {
      searchInput?.focus();
      searchInput?.select();
    } else {
      clearHighlights();
      if (searchInput) searchInput.value = '';
      if (searchCount) searchCount.textContent = '';
    }
  };

  const zoomFromCenter = (nextScale) => {
    applyZoom(nextScale, {
      focalX: editorEl.clientWidth / 2,
      focalY: editorEl.clientHeight / 2,
    });
  };

  zoomOutBtn?.addEventListener('click', () => zoomFromCenter(currentScale / 1.2), { signal });
  zoomInBtn?.addEventListener('click', () => zoomFromCenter(currentScale * 1.2), { signal });

  // Trackpad pinch-to-zoom (wheel with ctrlKey / metaKey), coalesced per frame
  let wheelRafId = 0;
  let pendingWheelDelta = 0;
  let pendingWheelFocalX = 0;
  let pendingWheelFocalY = 0;
  editorEl.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const rect = editorEl.getBoundingClientRect();
    pendingWheelDelta += e.deltaY;
    pendingWheelFocalX = e.clientX - rect.left;
    pendingWheelFocalY = e.clientY - rect.top;
    if (!wheelRafId) {
      wheelRafId = requestAnimationFrame(() => {
        wheelRafId = 0;
        if (sessionId !== docLightboxSessionId || !pendingWheelDelta) return;
        const delta = pendingWheelDelta;
        pendingWheelDelta = 0;
        const factor = Math.exp(-delta * 0.008);
        applyZoom(currentScale * factor, {
          focalX: pendingWheelFocalX,
          focalY: pendingWheelFocalY,
        });
      });
    }
  }, { passive: false, signal });

  // Touchscreen 2-finger pinch-to-zoom with GPU transform preview
  let pinch = null;
  let pinchRafId = 0;
  const resetPinchVisual = () => {
    if (pinchRafId) {
      cancelAnimationFrame(pinchRafId);
      pinchRafId = 0;
    }
    wrapper.style.transform = '';
    wrapper.style.transformOrigin = '';
  };
  const commitPinch = () => {
    if (!pinch) return;
    const activePinch = pinch;
    pinch = null;
    resetPinchVisual();
    if (Math.abs(activePinch.ratio - 1) > 0.01) {
      applyZoom(activePinch.startScale * activePinch.ratio, {
        focalX: activePinch.lastMidX,
        focalY: activePinch.lastMidY,
        baseScrollLeft: activePinch.startScrollLeft,
        baseScrollTop: activePinch.startScrollTop,
        baseScale: activePinch.startScale,
      });
    }
  };

  editorEl.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) {
      if (pinch) commitPinch();
      return;
    }
    const [t1, t2] = e.touches;
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    if (dist < 8) return;
    const rect = editorEl.getBoundingClientRect();
    const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
    const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
    pinch = {
      startDist: dist,
      startScale: currentScale,
      startMidX: midX,
      startMidY: midY,
      lastMidX: midX,
      lastMidY: midY,
      startScrollLeft: editorEl.scrollLeft,
      startScrollTop: editorEl.scrollTop,
      ratio: 1,
    };
  }, { passive: true, signal });

  editorEl.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const [t1, t2] = e.touches;
    const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
    const rect = editorEl.getBoundingClientRect();
    const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
    const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
    const clampedTarget = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pinch.startScale * (dist / pinch.startDist)));
    pinch.ratio = clampedTarget / pinch.startScale;
    pinch.lastMidX = midX;
    pinch.lastMidY = midY;
    if (!pinchRafId) {
      pinchRafId = requestAnimationFrame(() => {
        pinchRafId = 0;
        if (!pinch) return;
        const panX = pinch.lastMidX - pinch.startMidX;
        const panY = pinch.lastMidY - pinch.startMidY;
        wrapper.style.transformOrigin = `${pinch.startScrollLeft + pinch.startMidX}px ${pinch.startScrollTop + pinch.startMidY}px`;
        wrapper.style.transform = `translate3d(${panX}px, ${panY}px, 0) scale(${pinch.ratio})`;
      });
    }
  }, { passive: false, signal });

  editorEl.addEventListener('touchend', (e) => {
    if (pinch && e.touches.length < 2) commitPinch();
  }, { passive: true, signal });

  editorEl.addEventListener('touchcancel', () => {
    if (pinch) {
      pinch = null;
      resetPinchVisual();
    }
  }, { passive: true, signal });

  prevPageBtn?.addEventListener('click', () => jumpToPage(getCurrentPageIdx() - 1), { signal });
  nextPageBtn?.addEventListener('click', () => jumpToPage(getCurrentPageIdx() + 1), { signal });
  editorEl.addEventListener('scroll', updatePager, { passive: true, signal });

  searchToggle?.addEventListener('click', () => toggleSearch(), { signal });
  searchClose?.addEventListener('click', () => toggleSearch(false), { signal });
  searchInput?.addEventListener('input', (e) => runSearch(e.target.value), { signal });
  searchInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      activateHit(e.shiftKey ? activeHitIdx - 1 : activeHitIdx + 1);
    }
  }, { signal });
  searchPrev?.addEventListener('click', () => activateHit(activeHitIdx - 1), { signal });
  searchNext?.addEventListener('click', () => activateHit(activeHitIdx + 1), { signal });

  downloadBtn?.addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = downloadUrl;
    if (name) a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }, { signal });

  let resizeObserver = null;
  if (typeof ResizeObserver === 'function') {
    let lastEditorWidth = editorEl.clientWidth;
    resizeObserver = new ResizeObserver((entries) => {
      if (sessionId !== docLightboxSessionId) return;
      let needsRefit = false;
      let needsSizeResync = false;
      for (const entry of entries) {
        if (entry.target === editorEl) {
          const w = editorEl.clientWidth;
          if (w > 0 && Math.abs(w - lastEditorWidth) >= 1) {
            lastEditorWidth = w;
            needsRefit = true;
          }
        } else {
          needsSizeResync = true;
        }
      }
      if (needsSizeResync && syncSizesFn()) {
        applyZoom(zoomMode === 'fit' ? 'fit' : currentScale);
      } else if (needsRefit && zoomMode === 'fit') {
        applyZoom('fit');
      }
    });
    resizeObserver.observe(editorEl);
    pageEntries.forEach((entry) => resizeObserver.observe(entry.page));
  } else {
    window.addEventListener('resize', () => {
      if (zoomMode === 'fit') applyZoom('fit');
    }, { signal });
  }

  docxViewerCleanup = () => {
    if (wheelRafId) {
      cancelAnimationFrame(wheelRafId);
      wheelRafId = 0;
    }
    pinch = null;
    resetPinchVisual();
    resizeObserver?.disconnect();
    resizeObserver = null;
    ac.abort();
    clearHighlights();
    if (extraCleanup) {
      try {
        extraCleanup();
      } catch (e) {}
    }
  };

  applyZoom('fit');
  editorEl.scrollTop = 0;
  editorEl.scrollLeft = 0;

  requestAnimationFrame(() => {
    if (sessionId !== docLightboxSessionId) return;
    syncSizesFn();
    if (zoomMode === 'fit') {
      applyZoom('fit');
      editorEl.scrollTop = 0;
      editorEl.scrollLeft = 0;
    }
  });
}

async function mountDocxViewer({ docxLib, blob, name, downloadUrl, sessionId }) {
  const editorEl = document.getElementById('docx-editor');
  const titleEl = document.getElementById('docx-tb-title');
  if (!editorEl) return;

  if (titleEl) titleEl.textContent = name || 'Document';
  editorEl.innerHTML = '';
  editorEl.scrollTop = 0;
  editorEl.scrollLeft = 0;

  await docxLib.renderAsync(blob, editorEl, null, {
    className: 'docx',
    inWrapper: true,
    breakPages: true,
    ignoreLastRenderedPageBreak: false,
    experimental: true,
    useBase64URL: true,
  });

  if (sessionId !== docLightboxSessionId) return;

  const wrapper = editorEl.querySelector('.docx-wrapper') || editorEl;
  const pages = Array.from(editorEl.querySelectorAll('section.docx'));
  const pageEntries = pages.map((page) => {
    const slot = document.createElement('div');
    slot.className = 'docx-page-slot';
    page.parentNode?.insertBefore(slot, page);
    slot.appendChild(page);
    return {
      page,
      slot,
      natW: Math.max(page.offsetWidth, page.scrollWidth) || 794,
      natH: Math.max(page.offsetHeight, page.scrollHeight) || 1123,
    };
  });

  const syncSizesFn = () => {
    let changed = false;
    for (const entry of pageEntries) {
      const w = Math.max(entry.page.offsetWidth, entry.page.scrollWidth);
      const h = Math.max(entry.page.offsetHeight, entry.page.scrollHeight);
      if (w > 0 && Math.abs(w - entry.natW) >= 1) {
        entry.natW = w;
        changed = true;
      }
      if (h > 0 && Math.abs(h - entry.natH) >= 1) {
        entry.natH = h;
        changed = true;
      }
    }
    return changed;
  };

  mountPagedViewer({
    editorEl,
    wrapper,
    pageEntries,
    defaultWidth: 794,
    syncSizesFn,
    applyScaleFn: (entry, scale) => {
      entry.slot.style.width = `${Math.round(entry.natW * scale)}px`;
      entry.slot.style.height = `${Math.round(entry.natH * scale)}px`;
      entry.page.style.transform = `scale(${scale})`;
    },
    name,
    downloadUrl,
    sessionId,
  });
}

async function mountPptxViewer({ pptxLib, blob, name, downloadUrl, sessionId }) {
  const editorEl = document.getElementById('docx-editor');
  const titleEl = document.getElementById('docx-tb-title');
  if (!editorEl) return;

  if (titleEl) titleEl.textContent = name || 'Presentation';
  editorEl.innerHTML = '';
  editorEl.scrollTop = 0;
  editorEl.scrollLeft = 0;

  const viewer = new pptxLib.PptxViewer(editorEl, {
    mode: 'list',
    scale: 1,
    keyboard: false,
    themeProcess: true,
    mediaProcess: true,
    slideshow: { nav: false },
  });

  try {
    await viewer.load(blob);
  } catch (err) {
    try { viewer.destroy(); } catch (e) {}
    throw err;
  }

  if (sessionId !== docLightboxSessionId) {
    try { viewer.destroy(); } catch (e) {}
    return;
  }

  // Hand resize/scale control over to mountPagedViewer so PptxViewer won't reset zoom on resize.
  viewer.resizeObserver?.disconnect();

  const wrapper = editorEl.querySelector('.pptxjs-viewer') || editorEl;
  const fallbackW = viewer.presentation?.width || 960;
  const fallbackH = viewer.presentation?.height || 540;
  const wraps = Array.from(editorEl.querySelectorAll('.pptxjs-slide-wrap'));
  const pageEntries = wraps.map((slot) => ({
    slot,
    page: slot.querySelector('.slide') || slot,
    natW: parseFloat(slot.style.getPropertyValue('--pptx-w')) || fallbackW,
    natH: parseFloat(slot.style.getPropertyValue('--pptx-h')) || fallbackH,
  }));

  mountPagedViewer({
    editorEl,
    wrapper,
    pageEntries,
    defaultWidth: fallbackW,
    applyScaleFn: (entry, scale) => {
      entry.slot.style.setProperty('--pptx-scale', String(scale));
    },
    name,
    downloadUrl,
    sessionId,
    extraCleanup: () => viewer.destroy(),
  });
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

  const isDocx = DOCX_EXTS.has(ext) || /\.docx(\?|#|$)/i.test(url);
  const isPptx = PPTX_EXTS.has(ext) || /\.pptx(\?|#|$)/i.test(url);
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
  destroyCurrentDocxViewer();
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
  } else if ((isDocx || isPptx) && docxC) {
    lb.classList.add('no-header');
    docxC.style.display = 'flex';
    docxC.classList.add('active');
    if (loader) {
      loader.classList.add('overlay-top');
      loader.innerHTML = `<div class="spinner" style="margin-bottom: 16px;"></div>Loading ${isPptx ? 'presentation' : 'document'}...`;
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

    const showDocError = () => {
      hideDocLoader();
      lb.classList.remove('no-header');
      destroyCurrentDocxViewer();
      const editorEl = document.getElementById('docx-editor');
      if (editorEl) {
        const label = isPptx ? 'presentation' : 'Word document';
        editorEl.innerHTML = `
          <div style="height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;color:var(--text);">
            <div style="font-weight:700;font-size:0.95rem;">Unable to preview this ${label}.</div>
            <a href="${escHtml(downloadUrl)}" class="res-btn btn-view" style="padding:10px 16px;font-size:0.85rem;text-decoration:none;" download>Download ${isPptx ? 'Presentation' : 'Document'}</a>
          </div>`;
      }
    };

    const docBlobPromise = fetch(docSrc).then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.blob();
    });

    const libPromise = isPptx ? loadPptxJs() : loadDocxPreview();
    Promise.all([libPromise, docBlobPromise])
      .then(async ([lib, blob]) => {
        if (sessionId !== docLightboxSessionId) return;
        if (isPptx) {
          await mountPptxViewer({ pptxLib: lib, blob, name, downloadUrl, sessionId });
        } else {
          await mountDocxViewer({ docxLib: lib, blob, name, downloadUrl, sessionId });
        }
        if (sessionId !== docLightboxSessionId) return;
        hideDocLoader();
      })
      .catch((err) => {
        if (sessionId !== docLightboxSessionId) return;
        console.error(`${isPptx ? 'PPTX' : 'DOCX'} preview failed:`, err);
        showDocError();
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
    destroyCurrentDocxViewer();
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

// Global escape / find key handler for lightboxes
if (typeof window !== 'undefined' && !window._lightboxKeydownBound) {
  window._lightboxKeydownBound = true;
  window.addEventListener('keydown', (e) => {
    const docLb = document.getElementById('doc-lightbox');
    const isDocOpen = Boolean(docLb && (docLb.classList.contains('show') || docLb.style.display === 'flex'));

    if (isDocOpen && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      const docxC = document.getElementById('docx-container');
      if (docxC && docxC.classList.contains('active')) {
        e.preventDefault();
        const searchBar = document.getElementById('docx-search-bar');
        const searchToggle = document.getElementById('docx-search-toggle');
        const searchInput = document.getElementById('docx-search-input');
        if (searchBar?.hidden && searchToggle) {
          searchToggle.click();
        } else if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
        return;
      }
    }

    if (e.key === 'Escape') {
      if (isDocOpen) {
        const docxC = document.getElementById('docx-container');
        const searchBar = document.getElementById('docx-search-bar');
        if (docxC && docxC.classList.contains('active') && searchBar && !searchBar.hidden) {
          document.getElementById('docx-search-close')?.click();
          return;
        }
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
}
