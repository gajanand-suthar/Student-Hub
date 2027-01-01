// ═══════════════════════════════════════════════════════════════
//  STUDENT HUB — Shared Frontend Logic
// ═══════════════════════════════════════════════════════════════

import { CONFIG } from './config.js';
import { api } from './api.js';
import { getCurrentRoute, navigate } from './router.js';

// ── Theme Management ──
export function initTheme() {
  try {
    const current = document.documentElement.getAttribute('data-theme');
    const saved = localStorage.getItem(CONFIG.THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = current || saved || (prefersDark ? 'dark' : 'light');
    applyTheme(theme);
  } catch (e) {}
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  const moon = document.getElementById('icon-moon');
  const sun = document.getElementById('icon-sun');
  if (moon && sun) {
    if (theme === 'dark') {
      moon.style.display = 'none';
      sun.style.display = 'block';
    } else {
      moon.style.display = 'block';
      sun.style.display = 'none';
    }
  }
}

export function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  try {
    localStorage.setItem(CONFIG.THEME_KEY, current);
  } catch (e) {}
  applyTheme(current);
}

// ── Branch & USN Parsing ──
export const BRANCH_MAP = {
  EE: { name: 'Electrical & Electronics', slug: 'electrical-electronics' },
  EC: { name: 'Electronics & Communication', slug: 'electronics-communication' },
  IS: { name: 'Information Science', slug: 'information-science' },
  CS: { name: 'Computer Science', slug: 'computer-science' },
  CI: { name: 'CSE (AI & ML)', slug: 'cse-ai-ml' },
  ME: { name: 'Mechanical', slug: 'mechanical' },
  CV: { name: 'Civil', slug: 'civil' }
};

export function parseUsn(usn) {
  if (!usn || typeof usn !== 'string') return null;
  const upper = usn.trim().toUpperCase();
  if (!upper) return null;

  let branch = '';
  let entryYear = null;
  let isLateral = false;
  let batch = '';

  const stdMatch = upper.match(/^[0-9][A-Z]{2}(\d{2})([A-Z]{2})(?:(\d{3}))?$/);
  if (stdMatch) {
    const yy = parseInt(stdMatch[1], 10);
    branch = stdMatch[2];
    const rollNum = stdMatch[3] ? parseInt(stdMatch[3], 10) : 0;
    isLateral = rollNum >= 400 && rollNum <= 499;
    entryYear = 2000 + yy;
    batch = '20' + stdMatch[1];
  } else {
    const tempMatch = upper.match(/^(20\d{2})(L?)([A-Z]{2,4})\d{2,4}$/);
    if (tempMatch) {
      entryYear = parseInt(tempMatch[1], 10);
      isLateral = tempMatch[2] === 'L';
      branch = tempMatch[3];
      batch = String(isLateral ? entryYear - 1 : entryYear);
    }
  }

  if (!branch && !entryYear) return null;

  let semNum = null;
  let oddSemRoman = null;
  if (entryYear) {
    const now = new Date();
    const yearDiff = now.getFullYear() - entryYear;
    const isOddSem = now.getMonth() >= 7 || now.getMonth() === 0;
    const baseSem = isLateral ? 3 : 1;
    semNum = Math.max(1, Math.min(8, baseSem + yearDiff * 2 + (isOddSem ? 0 : 1)));
    if (semNum <= 1) oddSemRoman = 'I';
    else if (semNum <= 3) oddSemRoman = 'III';
    else if (semNum <= 5) oddSemRoman = 'V';
    else oddSemRoman = 'VII';
  }

  return {
    usn: upper,
    branch,
    branchName: BRANCH_MAP[branch]?.name || branch,
    deptSlug: BRANCH_MAP[branch]?.slug || null,
    entryYear,
    batch,
    isLateral,
    semNum,
    oddSemRoman
  };
}

// ── Credentials & Profile Management ──
export function loadCreds() {
  try {
    return JSON.parse(localStorage.getItem(CONFIG.CRED_KEY));
  } catch (e) {
    return null;
  }
}

export function loadUser() {
  try {
    return JSON.parse(localStorage.getItem(CONFIG.USER_KEY)) || {};
  } catch (e) {
    return {};
  }
}

export function saveUserProfile(student, fallbackUsn = '') {
  if (!student) return null;
  try {
    const existing = loadUser() || {};
    const usn = (student.usn || fallbackUsn || existing.usn || '').trim().toUpperCase();
    const parsed = parseUsn(usn);
    const semNum = student.semNum || student.semester || existing.semNum || existing.semester || '';
    if (student.photoUri && student.photoUri.startsWith('data:')) {
      saveCachedPhoto(usn, student.photoUri);
    }
    const profile = {
      ...existing,
      name: student.name || existing.name || '',
      usn,
      program: student.program || existing.program || '',
      semNum,
      semester: semNum,
      section: student.section || existing.section || '',
      batch: student.batch || existing.batch || parsed?.batch || '',
      sem: student.sem || existing.sem || '',
      primarySem: existing.primarySem || student.sem || '',
      photoUri: student.photoUri || existing.photoUri || null,
      hallticketParams: student.hallticketParams || existing.hallticketParams || null,
      savedAt: Date.now()
    };
    localStorage.setItem(CONFIG.USER_KEY, JSON.stringify(profile));
    return profile;
  } catch (e) {
    return null;
  }
}

// ── Student Photo Caching (LocalStorage + R2) ──
export function getCachedPhoto(usn) {
  if (!usn) return null;
  try {
    const key = `${CONFIG.PHOTO_CACHE_PREFIX || 'nie_photo_'}${usn.trim().toUpperCase()}`;
    return localStorage.getItem(key) || null;
  } catch (e) {
    return null;
  }
}

export function saveCachedPhoto(usn, photoData) {
  if (!usn || !photoData) return;
  try {
    const key = `${CONFIG.PHOTO_CACHE_PREFIX || 'nie_photo_'}${usn.trim().toUpperCase()}`;
    localStorage.setItem(key, photoData);
  } catch (e) {}
}

export async function fetchAndCachePhotoFromR2(usn, photoUri) {
  if (!usn) return null;
  const cleanUsn = usn.trim().toUpperCase();

  // If photo already available in local storage, strictly use it
  const existing = getCachedPhoto(cleanUsn);
  if (existing) return existing;

  // Determine R2 endpoint
  let uri = photoUri;
  if (!uri) {
    const it = getIdentityToken();
    if (it) {
      uri = `/api/photo?it=${encodeURIComponent(it)}`;
    } else {
      uri = `/api/photo/${cleanUsn}.jpg`;
    }
  }

  if (uri.startsWith('data:')) {
    saveCachedPhoto(cleanUsn, uri);
    return uri;
  }

  const fullUrl = uri.startsWith('http') ? uri : api.getApiUrl(uri);
  try {
    const res = await fetch(fullUrl);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('image/jpeg') && !contentType.includes('image/png') && !contentType.includes('image/webp')) {
      return null;
    }
    const blob = await res.blob();
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64data = reader.result;
        if (typeof base64data === 'string' && base64data.startsWith('data:image')) {
          saveCachedPhoto(cleanUsn, base64data);
          resolve(base64data);
        } else {
          resolve(null);
        }
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch (e) {
    return null;
  }
}

// ── Persistent Attendance Caching ──
export function saveAttendanceCache(studentData) {
  if (!studentData || !studentData.usn || !studentData.attendance) return;
  try {
    const usn = studentData.usn.trim().toUpperCase();
    const key = `${CONFIG.ATT_CACHE_KEY || 'nie_att_cache_v1'}_${usn}`;
    const payload = {
      usn,
      student: studentData,
      cachedAt: Date.now()
    };
    localStorage.setItem(key, JSON.stringify(payload));
  } catch (e) {}
}

export function loadAttendanceCache(usn) {
  if (!usn) return null;
  try {
    const cleanUsn = usn.trim().toUpperCase();
    const key = `${CONFIG.ATT_CACHE_KEY || 'nie_att_cache_v1'}_${cleanUsn}`;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.student && Array.isArray(parsed.student.attendance)) {
      return parsed;
    }
  } catch (e) {}
  return null;
}

export function saveRegisteredCourses(student) {
  if (!student) return [];
  try {
    const map = new Map();
    for (const list of [student.attendance, student.cie]) {
      if (Array.isArray(list)) {
        for (const item of list) {
          const code = (item?.code || '').toUpperCase().trim();
          if (!code) continue;
          const name = (item?.name || '').trim();
          if (!map.has(code) || (!map.get(code).name && name)) {
            map.set(code, { code, name: name || code });
          }
        }
      }
    }
    const courses = Array.from(map.values());
    if (courses.length > 0) {
      localStorage.setItem('nie_registered_courses', JSON.stringify(courses));
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('nie_courses_updated', { detail: courses }));
      }
    }
    return courses;
  } catch (e) {
    return [];
  }
}

const COOKIE_TTL = 15 * 60 * 1000; // 15 minutes

export function getStoredCookies() {
  const creds = loadCreds();
  if (!creds || !creds.cookies || !creds.cookiesAt) return null;
  if (Date.now() - creds.cookiesAt > COOKIE_TTL) return null;
  return creds.cookies;
}

export function savePortalCookies(cookies) {
  if (!cookies) return;
  const creds = loadCreds();
  if (!creds) return;
  creds.cookies = cookies;
  creds.cookiesAt = Date.now();
  try { localStorage.setItem(CONFIG.CRED_KEY, JSON.stringify(creds)); } catch (e) {}
}

// ── Identity Token Management ──
export function getIdentityToken() {
  try {
    const token = localStorage.getItem(CONFIG.IDENTITY_TOKEN_KEY);
    if (!token) return '';
    const parts = token.split('.');
    if (parts.length !== 4) return '';
    const expiry = parseInt(parts[0], 10);
    if (isNaN(expiry) || Date.now() > expiry) {
      localStorage.removeItem(CONFIG.IDENTITY_TOKEN_KEY);
      return '';
    }
    return token;
  } catch (e) {
    return '';
  }
}

export function setIdentityToken(token) {
  if (token && typeof token === 'string') {
    try {
      localStorage.setItem(CONFIG.IDENTITY_TOKEN_KEY, token);
    } catch (e) {}
  }
}

// ── Drawer Menu ──
export function toggleDrawer(open, push = true) {
  const overlay = document.getElementById('drawer-overlay');
  if (overlay) {
    const isCurrentlyActive = overlay.classList.contains('active');
    if (open && !isCurrentlyActive) {
      overlay.classList.add('active');
      const theme = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(theme);
      if (push && history.state?.modal !== 'drawer') {
        history.pushState({ modal: 'drawer', route: getCurrentRoute() || 'dashboard' }, '', window.location.href);
      }
    } else if (!open && isCurrentlyActive) {
      overlay.classList.remove('active');
      if (push && history.state?.modal === 'drawer') {
        history.back();
      }
    }
  }
}

// ── Logout ──
export function confirmLogout(push = true) {
  toggleDrawer(false, false);
  const modal = document.getElementById('logout-confirm-modal');
  if (modal) {
    modal.classList.add('active');
    if (push && history.state?.modal !== 'logout-modal') {
      history.pushState({ modal: 'logout-modal', route: getCurrentRoute() || 'dashboard' }, '', window.location.href);
    }
  }
}

export function closeLogoutConfirm(fromUi = true) {
  const modal = document.getElementById('logout-confirm-modal');
  if (modal) modal.classList.remove('active');
  if (fromUi && history.state?.modal === 'logout-modal') {
    history.back();
  }
}

export function executeLogout() {
  [
    CONFIG.CRED_KEY,
    CONFIG.USER_KEY,
    CONFIG.TOKEN_KEY,
    CONFIG.COURSES_KEY,
    CONFIG.IDENTITY_TOKEN_KEY,
    CONFIG.PHOTO_CONSENT_KEY,
    'nie_session_token',
    'nie_registered_courses',
    'nie_moodle_userid'
  ].forEach(k => localStorage.removeItem(k));

  Object.keys(localStorage).forEach(k => {
    if (k.startsWith('nie_tt_cache_') || k.startsWith('nie_batch_') || k.startsWith('nie_photo_') || k.startsWith('nie_att_cache_')) {
      localStorage.removeItem(k);
    }
  });

  [
    CONFIG.ATT_SESSION_KEY,
    'nie_att_session_autologin',
    'student_sgpa_cache',
    'sug_unread_checked',
    'nie_results_cache'
  ].forEach(k => sessionStorage.removeItem(k));

  Object.keys(sessionStorage).forEach(k => {
    if (k.startsWith('att_detail_') || k.startsWith('cie_detail_')) {
      sessionStorage.removeItem(k);
    }
  });

  sessionStorage.setItem(CONFIG.SKIP_AUTOLOGIN_KEY, '1');

  if ('caches' in window) {
    caches.keys().then(keys => {
      Promise.all(keys.map(x => caches.delete(x))).then(() => {
        navigate('/');
        window.location.reload();
      });
    });
  } else {
    navigate('/');
    window.location.reload();
  }
}

// ── Suggestions & Feedback ──
export function openSugModal(tab = 'send', push = true) {
  const textEl = document.getElementById('sug-modal-text');
  if (textEl) textEl.value = '';
  const formEl = document.getElementById('sug-modal-form');
  if (formEl) formEl.style.display = 'block';
  const successEl = document.getElementById('sug-modal-success');
  if (successEl) successEl.style.display = 'none';

  const m = document.getElementById('sug-modal');
  if (m) {
    m.style.display = 'flex';
    setTimeout(() => m.classList.add('active'), 10);
    if (push && history.state?.modal !== 'sug-modal') {
      history.pushState({ modal: 'sug-modal', route: getCurrentRoute() || 'dashboard' }, '', window.location.href);
    }
  }
  switchSugTab(tab);
}

export function closeSugModal(fromUi = true) {
  const m = document.getElementById('sug-modal');
  if (m) {
    m.classList.remove('active');
    setTimeout(() => (m.style.display = 'none'), 200);
  }
  if (fromUi && history.state?.modal === 'sug-modal') {
    history.back();
  }
}

export function switchSugTab(tab) {
  document.querySelectorAll('.sug-tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  const sendTab = document.getElementById('sug-tab-send');
  const historyTab = document.getElementById('sug-tab-history');
  if (sendTab) sendTab.style.display = tab === 'send' ? 'block' : 'none';
  if (historyTab) historyTab.style.display = tab === 'history' ? 'block' : 'none';
  if (tab === 'history') loadSugHistory();
}

export async function submitSugModal() {
  const text = (document.getElementById('sug-modal-text')?.value || '').trim();
  if (!text) return;
  const btn = document.getElementById('sug-modal-submit');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Sending...';
  }

  const u = loadUser();
  const name = u.name || 'Anonymous';

  try {
    await api.submitSuggestion({ name, suggestion: text });
    const formEl = document.getElementById('sug-modal-form');
    const successEl = document.getElementById('sug-modal-success');
    if (formEl) formEl.style.display = 'none';
    if (successEl) successEl.style.display = 'block';
  } catch (e) {
    alert('Failed to send feedback.');
  }

  if (btn) {
    btn.disabled = false;
    btn.textContent = 'Submit';
  }
}

export async function loadSugHistory() {
  const token = getIdentityToken();

  const list = document.getElementById('sug-history-list');
  if (!list) return;

  if (!token) {
    list.innerHTML = '<div class="sug-history-empty">Log in to see your past suggestions.</div>';
    return;
  }

  try {
    const data = await api.getMySuggestions();
    const items = data.suggestions || [];
    if (!items.length) {
      list.innerHTML = '<div class="sug-history-empty">No suggestions sent yet.</div>';
      return;
    }

    list.innerHTML = items
      .map(s => {
        let replyHtml = '';
        if (s.admin_reply && s.admin_reply.trim()) {
          replyHtml = `
            <div class="sug-history-reply">
              <div class="sug-history-reply-label">Admin Reply</div>
              <div class="sug-history-reply-text">${escHtml(s.admin_reply)}</div>
            </div>`;
        } else {
          replyHtml = '<div class="sug-history-pending">Awaiting reply...</div>';
        }
        return `
          <div class="sug-history-card">
            <div class="sug-history-text">${escHtml(s.suggestion)}</div>
            <div class="sug-history-date">${fmtDate(s.created_at)}</div>
            ${replyHtml}
          </div>`;
      })
      .join('');

    api.markSuggestionsSeen().catch(() => {});
    const dot = document.getElementById('sug-unread-dot');
    if (dot) dot.style.display = 'none';
  } catch (e) {
    list.innerHTML = '<div class="sug-history-empty">Failed to load suggestions.</div>';
  }
}

export function closeSugToast() {
  const t = document.getElementById('sug-toast');
  if (t) t.classList.remove('show');
}

let appNoticeTimer = null;

export function showAppNoticeToast(title, message, duration = 8500) {
  const toast = document.getElementById('app-notice-toast');
  const titleEl = document.getElementById('app-notice-title');
  const msgEl = document.getElementById('app-notice-msg');
  if (!toast) return;

  if (titleEl) titleEl.textContent = title || 'Submission Already Pending';
  if (msgEl) msgEl.textContent = message || '';

  toast.style.display = 'flex';
  void toast.offsetWidth;

  if (appNoticeTimer) clearTimeout(appNoticeTimer);

  setTimeout(() => toast.classList.add('show'), 20);

  if (duration > 0) {
    appNoticeTimer = setTimeout(() => {
      closeAppNoticeToast();
    }, duration);
  }
}

export function closeAppNoticeToast() {
  const toast = document.getElementById('app-notice-toast');
  if (toast) {
    toast.classList.remove('show');
    setTimeout(() => {
      if (!toast.classList.contains('show')) {
        toast.style.display = 'none';
      }
    }, 400);
  }
  if (appNoticeTimer) {
    clearTimeout(appNoticeTimer);
    appNoticeTimer = null;
  }
}

export function checkSugUnread(force = false) {
  if (!force) {
    try {
      if (sessionStorage.getItem('sug_unread_checked') === '1') return;
    } catch (e) {}
  }

  const token = getIdentityToken();
  if (!token) return;

  try {
    sessionStorage.setItem('sug_unread_checked', '1');
  } catch (e) {}

  api
    .getUnreadSuggestions()
    .then(data => {
      if (data && data.unread && data.unread > 0) {
        const msg = data.unread === 1 ? 'You have a new reply to your feedback!' : `You have ${data.unread} new replies to your feedback!`;
        const msgEl = document.getElementById('sug-toast-msg');
        if (msgEl) msgEl.textContent = msg;
        const toast = document.getElementById('sug-toast');
        if (toast) {
          setTimeout(() => toast.classList.add('show'), 600);
          setTimeout(() => toast && toast.classList.remove('show'), 9500);
        }
        const dot = document.getElementById('sug-unread-dot');
        if (dot) dot.style.display = 'inline-block';
      }
    })
    .catch(() => {});
}

// ── PWA Installation ──
const PWA_SNOOZED_KEY = CONFIG.PWA_SNOOZED_KEY;
const PWA_IOS_SHOWN_KEY = CONFIG.PWA_IOS_SHOWN_KEY;
const SNOOZE_MS = 24 * 60 * 60 * 1000; // 24 hours
let deferredPrompt = null;
let pwaIosAnimTimer = null;
let pwaShowTimer = null;

function isPwaStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
         window.navigator.standalone === true ||
         (typeof document !== 'undefined' && document.referrer.includes('android-app://'));
}

function isIosDevice() {
  const ua = (navigator.userAgent || '').toLowerCase();
  return /iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function setPwaInstallButtonsVisible(visible) {
  const el = document.getElementById('pwa-fab');
  if (!el) return;
  el.hidden = !visible;
  el.style.display = visible ? '' : 'none';
}

function stopPwaIosAnim() {
  if (pwaIosAnimTimer) {
    clearInterval(pwaIosAnimTimer);
    pwaIosAnimTimer = null;
  }
}

export function selectPwaIosStep(step, fromUser = true) {
  const cleanStep = String(Math.max(1, Math.min(3, parseInt(step, 10) || 1)));
  const animEl = document.getElementById('pwa-ios-anim');
  if (animEl) animEl.setAttribute('data-step', cleanStep);
  document.querySelectorAll('#pwa-ios-guide .pwa-anim-dot').forEach(dot => {
    dot.classList.toggle('active', dot.getAttribute('data-step') === cleanStep);
  });
  document.querySelectorAll('#pwa-ios-guide .pwa-step-row[data-step]').forEach(row => {
    row.classList.toggle('active', row.getAttribute('data-step') === cleanStep);
  });
  if (fromUser) {
    stopPwaIosAnim();
  }
}

function startPwaIosAnim() {
  stopPwaIosAnim();
  let step = 1;
  selectPwaIosStep(step, false);
  const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (prefersReduced) return;
  pwaIosAnimTimer = setInterval(() => {
    const modal = document.getElementById('pwa-modal');
    if (!modal || !modal.classList.contains('active')) {
      stopPwaIosAnim();
      return;
    }
    step = step >= 3 ? 1 : step + 1;
    selectPwaIosStep(step, false);
  }, 2400);
}

export function closePwaModal() {
  if (pwaShowTimer) {
    clearTimeout(pwaShowTimer);
    pwaShowTimer = null;
  }
  stopPwaIosAnim();
  const modal = document.getElementById('pwa-modal');
  if (modal) modal.classList.remove('active');
}

function configurePwaModalMode(mode) {
  const titleEl = document.getElementById('pwa-title');
  const subEl = document.getElementById('pwa-sub-text');
  const iosGuide = document.getElementById('pwa-ios-guide');
  const androidGuide = document.getElementById('pwa-android-guide');
  const installBtn = document.getElementById('pwa-install-btn');
  const laterBtn = document.getElementById('pwa-later-btn');

  if (iosGuide) iosGuide.style.display = mode === 'ios' ? 'flex' : 'none';
  if (androidGuide) androidGuide.style.display = mode === 'android-manual' ? 'flex' : 'none';
  if (mode !== 'ios') stopPwaIosAnim();

  if (mode === 'ios') {
    if (titleEl) titleEl.textContent = 'Install Student Hub';
    if (subEl) subEl.textContent = 'Install the app on your iPhone/iPad for a full-screen, app-like experience.';
    if (installBtn) {
      installBtn.textContent = 'Got It';
      installBtn.onclick = () => {
        try { localStorage.setItem(PWA_IOS_SHOWN_KEY, '1'); } catch (e) {}
        closePwaModal();
      };
    }
    if (laterBtn) {
      laterBtn.textContent = 'Close';
      laterBtn.onclick = () => {
        try { localStorage.setItem(PWA_IOS_SHOWN_KEY, '1'); } catch (e) {}
        closePwaModal();
      };
    }
    selectPwaIosStep(1, false);
  } else if (mode === 'android-manual') {
    if (titleEl) titleEl.textContent = 'Install Student Hub';
    if (subEl) subEl.textContent = 'Add Student Hub to your home screen from your browser menu.';
    if (installBtn) {
      installBtn.textContent = 'Got It';
      installBtn.onclick = closePwaModal;
    }
    if (laterBtn) {
      laterBtn.textContent = 'Close';
      laterBtn.onclick = closePwaModal;
    }
  } else {
    if (titleEl) titleEl.textContent = 'Install Student Hub';
    if (subEl) subEl.textContent = 'Add to your home screen for instant access.';
    if (installBtn) {
      installBtn.textContent = 'Install';
      installBtn.onclick = () => {
        if (!deferredPrompt) {
          closePwaModal();
          return;
        }
        closePwaModal();
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(result => {
          if (result && result.outcome !== 'accepted') {
            try { localStorage.setItem(PWA_SNOOZED_KEY, Date.now().toString()); } catch (e) {}
          }
          deferredPrompt = null;
        }).catch(() => {});
      };
    }
    if (laterBtn) {
      laterBtn.textContent = 'Maybe later';
      laterBtn.onclick = () => {
        try { localStorage.setItem(PWA_SNOOZED_KEY, Date.now().toString()); } catch (e) {}
        closePwaModal();
      };
    }
  }
}

export function triggerPwaInstall() {
  if (isPwaStandalone()) {
    setPwaInstallButtonsVisible(false);
    return;
  }

  const modal = document.getElementById('pwa-modal');
  if (pwaShowTimer) {
    clearTimeout(pwaShowTimer);
    pwaShowTimer = null;
  }
  if (isIosDevice()) {
    configurePwaModalMode('ios');
    if (modal) modal.classList.add('active');
    startPwaIosAnim();
    return;
  }

  if (deferredPrompt) {
    closePwaModal();
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(result => {
      if (result && result.outcome !== 'accepted') {
        try { localStorage.setItem(PWA_SNOOZED_KEY, Date.now().toString()); } catch (e) {}
      }
      deferredPrompt = null;
    }).catch(() => {});
    return;
  }

  configurePwaModalMode('android-manual');
  if (modal) modal.classList.add('active');
}

// Catch beforeinstallprompt as early as possible
if (typeof window !== 'undefined') {
  window.triggerPwaInstall = triggerPwaInstall;
  window.selectPwaIosStep = selectPwaIosStep;
  window.closePwaModal = closePwaModal;

  window.addEventListener('beforeinstallprompt', e => {
    e.preventDefault();
    deferredPrompt = e;
    if (!isPwaStandalone()) {
      setPwaInstallButtonsVisible(true);
    }
    if (typeof window._triggerPwaPrompt === 'function') {
      window._triggerPwaPrompt();
    }
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    setPwaInstallButtonsVisible(false);
    closePwaModal();
  });
}

export function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

export function initPwa() {
  registerServiceWorker();

  // If already running standalone (installed PWA / home screen), never show popup or install buttons
  if (isPwaStandalone()) {
    // Apply safe-area body class for iOS standalone PWA (status bar overlap fix)
    document.body.classList.add('pwa-standalone');
    setPwaInstallButtonsVisible(false);
    return;
  }

  setPwaInstallButtonsVisible(true);

  const isIos = isIosDevice();

  function isSnoozed() {
    const t = parseInt(localStorage.getItem(PWA_SNOOZED_KEY) || '0', 10);
    return t > 0 && (Date.now() - t < SNOOZE_MS);
  }

  function showModal(onShown) {
    const modal = document.getElementById('pwa-modal');
    if (!modal) return;
    if (pwaShowTimer) clearTimeout(pwaShowTimer);
    pwaShowTimer = setTimeout(() => {
      pwaShowTimer = null;
      modal.classList.add('active');
      if (typeof onShown === 'function') onShown();
    }, 2500);
  }

  // --- iOS Handling ---
  // iOS has no programmatic PWA install; show instructions once at start, and never auto-show again.
  if (isIos) {
    const iosShown = localStorage.getItem(PWA_IOS_SHOWN_KEY);
    if (iosShown === '1') {
      return; // User can still trigger manually from Install App button
    }

    configurePwaModalMode('ios');
    showModal(startPwaIosAnim);
    return;
  }

  // --- Desktop & Android Handling ---
  configurePwaModalMode('native');

  window._triggerPwaPrompt = function() {
    if (deferredPrompt && !isSnoozed()) {
      configurePwaModalMode('native');
      showModal();
    }
  };

  window._triggerPwaPrompt();
}

// ── Helpers ──
export function escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function toTitleCase(str) {
  return (str || '').replace(/\w\S*/g, t => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase());
}

function fmtDate(d) {
  if (!d) return '';
  try {
    return new Date(d + 'Z').toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch (e) {
    return d;
  }
}

// ── Cloudflare Turnstile — Solve Once on Homepage ────────────
// Solves Turnstile once, exchanges for a session token, caches it.
// All subsequent API calls use the cached session token (instant).

var _sessionTokenPromise = null;

export function getSessionToken() {
  try {
    var token = localStorage.getItem('nie_session_token') || '';
    if (!token) return '';
    // Token format: expiry.nonce.signature — check if expired
    var expiry = parseInt(token.split('.')[0], 10);
    if (isNaN(expiry) || Date.now() > expiry) {
      localStorage.removeItem('nie_session_token');
      return '';
    }
    return token;
  } catch (e) {
    return '';
  }
}

export function ensureHumanSession() {
  // Already have a valid token in storage
  if (getSessionToken()) return Promise.resolve();

  // Already in progress (avoid duplicate solves)
  if (_sessionTokenPromise) return _sessionTokenPromise;

  _sessionTokenPromise = new Promise(function(resolve) {
    // Wait for Turnstile script to load (up to 10s)
    var attempts = 0;

    function tryRender() {
      if (window.turnstile) {
        renderWidget();
        return;
      }
      attempts++;
      if (attempts >= 100) {
        console.warn('[TURNSTILE] Script did not load');
        resolve(); // Don't block the app
        return;
      }
      setTimeout(tryRender, 100);
    }

    function renderWidget() {
      var container = document.createElement('div');
      container.style.position = 'fixed';
      container.style.bottom = '0';
      container.style.right = '0';
      container.style.zIndex = '-1';
      container.style.opacity = '0';
      container.style.pointerEvents = 'none';
      document.body.appendChild(container);

      var widgetId = window.turnstile.render(container, {
        sitekey: CONFIG.TURNSTILE_SITEKEY,
        action: 'session',
        callback: function(turnstileToken) {
          cleanup();
          exchangeForSession(turnstileToken).then(resolve);
        },
        'error-callback': function() {
          cleanup();
          console.warn('[TURNSTILE] Challenge failed');
          resolve(); // Don't block the app
        },
        'expired-callback': function() {
          cleanup();
          console.warn('[TURNSTILE] Token expired');
          resolve();
        }
      });

      function cleanup() {
        try { window.turnstile.remove(widgetId); } catch(e) {}
        try { container.remove(); } catch(e) {}
      }
    }

    tryRender();
  });

  _sessionTokenPromise.finally(function() { _sessionTokenPromise = null; });
  return _sessionTokenPromise;
}

async function exchangeForSession(turnstileToken) {
  try {
    var res = await fetch(api.getApiUrl('/api/verify-human'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: turnstileToken })
    });
    if (!res.ok) return;
    var data = await res.json();
    if (data.sessionToken) {
      try { localStorage.setItem('nie_session_token', data.sessionToken); } catch(e) {}
    }
  } catch (e) {
    console.warn('[TURNSTILE] Session exchange failed:', e.message);
  }
}

// Expose on window for easy inline event binding
if (typeof window !== 'undefined') {
  window.toggleTheme = toggleTheme;
  window.toggleDrawer = toggleDrawer;
  window.confirmLogout = confirmLogout;
  window.closeLogoutConfirm = closeLogoutConfirm;
  window.executeLogout = executeLogout;
  window.openSugModal = openSugModal;
  window.closeSugModal = closeSugModal;
  window.switchSugTab = switchSugTab;
  window.submitSugModal = submitSugModal;
  window.closeSugToast = closeSugToast;
  window.checkSugUnread = checkSugUnread;
  window.showAppNoticeToast = showAppNoticeToast;
  window.closeAppNoticeToast = closeAppNoticeToast;
}
