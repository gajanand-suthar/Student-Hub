// ═══════════════════════════════════════════════════════════════
//  STUDENT HUB — Attendance & CIE Client Logic
// ═══════════════════════════════════════════════════════════════

import { CONFIG } from './config.js';
import { api } from './api.js';
import {
  loadCreds,
  loadUser,
  escHtml,
  getSessionToken,
  ensureHumanSession,
  setIdentityToken,
  savePortalCookies,
  saveUserProfile,
  saveRegisteredCourses,
  getCachedPhoto,
  fetchAndCachePhotoFromR2,
  saveAttendanceCache,
  loadAttendanceCache,
  showAppNoticeToast
} from './shared.js';
import { navigate } from './router.js';

let sgpaLoaded = false;
let currentStudentData = null;
let currentSgpaData = null;
let currentExplicitSem = null;
let activeAttendancePromise = null;
let currentAttGoalMode = 'current';
let sessionAutoLoginAttempted = false;
let isCurrentDataLive = false;

export function setAttGoalMode(mode) {
  if (mode !== 'current' && mode !== 'final' && mode !== 'sem') return;
  currentAttGoalMode = mode;
  const container = document.getElementById('att-goals-container');
  if (container) container.dataset.mode = mode;
  document.querySelectorAll('.att-mode-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function initAttendance() {
  sgpaLoaded = false;
  currentExplicitSem = null;

  const creds = loadCreds();
  if (!creds || !creds.usn) {
    navigate('/');
    return;
  }

  // 1. In-memory check: if already loaded in this active session
  if (currentStudentData && currentStudentData.usn === creds.usn && currentStudentData.attendance) {
    renderStudentView(currentStudentData, { isStale: !isCurrentDataLive });
    return;
  }

  // 2. Session cache check (persists for tab)
  let sessionAtt = null;
  try {
    sessionAtt = JSON.parse(sessionStorage.getItem(CONFIG.ATT_SESSION_KEY));
  } catch (e) {}

  if (sessionAtt && sessionAtt.usn === creds.usn && sessionAtt.attendance) {
    currentStudentData = sessionAtt;
    isCurrentDataLive = true;
    renderStudentView(sessionAtt, { isStale: false });
    return;
  }

  // Check if auto-login was already initiated in this session
  let alreadyAttemptedInSession = sessionAutoLoginAttempted;
  try {
    if (sessionStorage.getItem('nie_att_session_autologin') === '1') {
      alreadyAttemptedInSession = true;
    }
  } catch (e) {}

  // 3. Persistent LocalStorage cache check (for SWR / offline / night shutdown support)
  const cached = loadAttendanceCache(creds.usn);
  if (cached && cached.student && cached.student.attendance) {
    // Show the cached semi-grey data immediately
    currentStudentData = cached.student;
    isCurrentDataLive = false;
    renderStudentView(cached.student, { isStale: true });

    // STRICT RULE: Only ONE auto-login per session! Avoid duplicate auto-logins when switching tabs
    if (alreadyAttemptedInSession) {
      return;
    }

    sessionAutoLoginAttempted = true;
    try { sessionStorage.setItem('nie_att_session_autologin', '1'); } catch (e) {}
    fetchAttendanceData();
    return;
  }

  // 4. First time visit without any cache: perform login & fetch fresh live data once
  if (alreadyAttemptedInSession) {
    return;
  }

  sessionAutoLoginAttempted = true;
  try { sessionStorage.setItem('nie_att_session_autologin', '1'); } catch (e) {}
  fetchAttendanceData();
}

export async function fetchAttendanceData(explicitSem = null) {
  if (activeAttendancePromise) {
    return activeAttendancePromise;
  }

  closeAttModal();
  const creds = loadCreds();
  if (!creds || !creds.usn) return;

  if (explicitSem) currentExplicitSem = explicitSem;

  activeAttendancePromise = (async () => {
    try {
      const payload = {
        usn: creds.usn,
        dob: creds.dob,
        idType: creds.idType,
        code: creds.code
      };
      if (currentExplicitSem) payload.sem = currentExplicitSem;

      // Try resume with stored cookies first, fall back to fresh login
      if (creds.cookies) {
        payload.action = 'resume';
        payload.cookies = creds.cookies;
      } else {
        payload.action = 'login';
        await ensureHumanSession();
        payload.sessionToken = getSessionToken();
      }

      const res = await api.login(payload);

      if (res && res.student) {
        currentStudentData = res.student;
        isCurrentDataLive = true;
        const token = res.identityToken || res.student?.identityToken;
        if (token) setIdentityToken(token);

        const existing = loadUser() || {};
        const primarySem = (existing.primarySem || existing.sem || '').toLowerCase();
        const targetSem = (currentExplicitSem || explicitSem || '').toLowerCase();
        const isAlternateSem = Boolean(targetSem && primarySem && targetSem !== primarySem);

        if (!isAlternateSem) {
          savePortalCookies(res.student.cookies);
          try {
            sessionStorage.setItem(CONFIG.ATT_SESSION_KEY, JSON.stringify(res.student));
          } catch (e) {}
          saveRegisteredCourses(res.student);
          saveUserProfile(res.student, creds.usn);
          // Persist to local storage for offline / night-time shutdown support
          saveAttendanceCache(res.student);
        }

        // Render with animations and bring back the vibrant colours!
        renderStudentView(res.student, { isStale: false });
      }
    } catch (err) {
      isCurrentDataLive = false;
      const isPortalDown = /522|524|502|503|504|down|unreachable|Cannot reach portal|unexpected_status|fetch failed/i.test(err.message);

      // Check if we have cached attendance data (either in memory or in local storage)
      let cachedFallback = currentStudentData?.attendance ? currentStudentData : null;
      if (!cachedFallback) {
        const cachedRecord = loadAttendanceCache(creds.usn);
        if (cachedRecord && cachedRecord.student) {
          cachedFallback = cachedRecord.student;
          currentStudentData = cachedRecord.student;
        }
      }

      if (cachedFallback && cachedFallback.attendance && cachedFallback.attendance.length) {
        renderStudentView(cachedFallback, { isStale: true });
      }

      if (isPortalDown) {
        showAppNoticeToast(
          'Parents Portal Down',
          'Portal is offline. Showing cached data.',
          6000
        );
      } else if (err.message.includes('Invalid USN') || err.message.includes('Authentication failed') || err.message.includes('401') || err.message === 'SESSION_EXPIRED') {
        showAppNoticeToast(
          'Authentication Failed',
          'Your login details or session may be expired. Please check your credentials.',
          6500
        );
      } else {
        showAppNoticeToast(
          'Network Issue',
          'Could not fetch latest attendance. ' + (cachedFallback ? 'Showing cached data.' : err.message),
          5500
        );
      }
    } finally {
      activeAttendancePromise = null;
    }
  })();

  return activeAttendancePromise;
}

export function renderStudentView(data, options = {}) {
  if (!data) return;
  const isStale = Boolean(options.isStale);

  const pageContent = document.getElementById('att-page-content');
  if (pageContent) {
    pageContent.style.display = '';
    if (isStale) {
      pageContent.classList.add('att-stale');
    } else {
      const wasStale = pageContent.classList.contains('att-stale');
      pageContent.classList.remove('att-stale');
      if (wasStale) {
        pageContent.classList.add('att-just-updated');
        setTimeout(() => pageContent.classList.remove('att-just-updated'), 1400);
      }
    }
  }

  const name = data.name || 'Student';
  const usn = data.usn || '';
  const program = data.program || '';
  const attendance = data.attendance || [];
  const cie = data.cie || [];
  const cieLinks = data.cieLinks || {};

  // Student Info Face
  const nameEl = document.getElementById('stu-name-el');
  const usnEl = document.getElementById('stu-usn-el');
  const progEl = document.getElementById('stu-prog-el');
  if (nameEl) nameEl.textContent = name;
  if (usnEl) usnEl.textContent = usn;
  if (progEl) progEl.textContent = program;

  // Sync drawer semester UI dynamically to match semester returned from backend
  if (data.sem) {
    const attSemInput = document.getElementById('att-sem');
    if (attSemInput) attSemInput.value = data.sem;
    const btnEven = document.getElementById('m-sem-even');
    const btnOdd = document.getElementById('m-sem-odd');
    if (btnEven && btnOdd) {
      btnEven.classList.toggle('active', data.sem === 'even');
      btnOdd.classList.toggle('active', data.sem === 'odd');
    }
  }

  // Photo
  const photoSlot = document.getElementById('photo-slot') || document.getElementById('stu-photo-wrap');
  const initials = name.split(' ').slice(0, 2).map(w => w[0] || '').join('');
  const photoConsent = localStorage.getItem(CONFIG.PHOTO_CONSENT_KEY);

  if (photoSlot) {
    if (photoConsent === 'no') {
      photoSlot.innerHTML = `<div class="student-photo-ph">${escHtml(initials)}</div>`;
    } else {
      const creds = loadCreds();
      const studentUsn = (data.usn || creds?.usn || '').toUpperCase();
      const cachedPhoto = getCachedPhoto(studentUsn);

      if (cachedPhoto) {
        // STRICTLY use local storage photo! 0 network requests
        photoSlot.innerHTML = `
          <div class="photo-wrap">
            <div class="photo-skel">${escHtml(initials)}</div>
            <img src="${cachedPhoto}" class="student-photo loaded" alt="${escHtml(name)}" onerror="this.style.display='none'"/>
          </div>`;
      } else {
        // Not in local storage: show placeholder skeleton and fetch ONLY from R2
        photoSlot.innerHTML = `
          <div class="photo-wrap">
            <div class="photo-skel" id="stu-photo-skel-${escHtml(studentUsn)}">${escHtml(initials)}</div>
            <img id="stu-photo-img-${escHtml(studentUsn)}" class="student-photo" alt="${escHtml(name)}" onload="this.classList.add('loaded')" onerror="this.style.display='none'"/>
          </div>`;

        const uriToFetch = data.photoUri || loadUser()?.photoUri;
        fetchAndCachePhotoFromR2(studentUsn, uriToFetch).then(base64Uri => {
          if (base64Uri) {
            const imgEl = document.getElementById(`stu-photo-img-${studentUsn}`);
            if (imgEl) imgEl.src = base64Uri;
          }
        });
      }
    }
  }

  // Attendance Rows
  const sortedAtt = [...attendance].sort((a, b) => a.pct - b.pct);
  let attHtml = '';
  if (!sortedAtt.length) {
    attHtml = '<p class="empty-panel">No attendance records found.</p>';
  } else {
    attHtml = sortedAtt
      .map(s => {
        let barColor = '#3b82f6', textColor = '#1d4ed8';
        if (s.pct < 75) { barColor = '#ef4444'; textColor = '#dc2626'; }
        else if (s.pct < 85) { barColor = '#f59e0b'; textColor = '#b45309'; }

        const safeName = escHtml(s.name);
        const safeCode = escHtml(s.code);
        const params = cieLinks[s.code] || {};
        return `
          <div class="cr" data-code="${safeCode}" data-name="${safeName}" data-pct="${s.pct}" data-courseid="${escHtml(params.courseId || '')}" data-secid="${escHtml(params.secId || '')}" data-semid="${escHtml(params.semId || '')}" onclick="showAttendanceDetail('${safeCode}')">
            <div class="cr-label"><span class="cr-name">${safeName}</span></div>
            <div class="cr-track">
              <div class="cr-fill" style="width:${Math.max(s.pct, 2)}%; background:${barColor}"></div>
              <div class="cr-mark" style="left:75%"></div>
              <div class="cr-mark" style="left:85%"></div>
            </div>
            <div class="cr-pill" style="background:${barColor}1a; color:${textColor}; border-color:${barColor}55">
              ${s.pct}%<span class="cr-pill-arrow">›</span>
            </div>
          </div>`;
      })
      .join('');
  }

  const attContainer = document.getElementById('att-rows-container');
  if (attContainer) attContainer.innerHTML = attHtml;

  // CIE Breakdown
  let cieHtml = '';
  if (!cie.length) {
    cieHtml = '<div class="empty-panel">No CIE data found.</div>';
  } else {
    cieHtml = cie
      .map(subject => {
        const params = cieLinks[subject.code] || {};
        const scoreLabel = subject.marks > 0 ? String(subject.marks) : '—';
        return `
          <details class="bd-item" data-code="${escHtml(subject.code)}" data-courseid="${escHtml(params.courseId || '')}" data-secid="${escHtml(params.secId || '')}" data-semid="${escHtml(params.semId || '')}" ontoggle="onCieItemToggle(this)">
            <summary>
              <div class="bd-left"><span class="bd-name">${escHtml(subject.name)}</span></div>
              <div class="bd-right">
                <span class="bd-pill bd-pill-main">${escHtml(scoreLabel)}</span>
                <span class="bd-chevron">›</span>
              </div>
            </summary>
            <div class="bd-body"></div>
          </details>`;
      })
      .join('');
  }

  const cieContainer = document.getElementById('cie-accordion-container');
  if (cieContainer) cieContainer.innerHTML = cieHtml;

  initGpaSimulator(cie);

  // Restore cached SGPA data if present in session storage
  if (!currentSgpaData) {
    try {
      const cached = JSON.parse(sessionStorage.getItem('student_sgpa_cache'));
      if (cached && cached.semesters && cached.semesters.length) {
        currentSgpaData = cached;
      }
    } catch (e) {}
  }

  if (currentSgpaData) {
    renderSgpaChip(currentSgpaData);
  } else {
    sgpaLoaded = false;
    const sgpaSlot = document.getElementById('sgpa-slot');
    if (sgpaSlot) {
      sgpaSlot.innerHTML = `
        <button class="sgpa-fetch-btn" id="sgpa-fetch-btn" onclick="event.stopPropagation(); fetchSgpa(event);">
          <span class="sgpa-fetch-label">CGPA</span>
          <span class="sgpa-fetch-sub">Tap to view</span>
        </button>`;
    }
  }
}

export function switchTab(id, btn, push = true) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
  if (btn) btn.classList.add('active');
  const panel = document.getElementById('tab-' + id);
  if (panel) panel.classList.add('active');

  if (id === 'cie' && push && history.state?.modal !== 'cie-tab') {
    history.pushState({ modal: 'cie-tab', route: 'attendance' }, '', window.location.href);
  } else if (id === 'att' && push && history.state?.modal === 'cie-tab') {
    history.back();
  }
}

export function flipCard() {
  if (sgpaLoaded) {
    document.getElementById('flip-inner')?.classList.toggle('flipped');
  }
}

export async function fetchSgpa(e) {
  if (e) e.stopPropagation();

  // Check session storage first
  try {
    const cached = JSON.parse(sessionStorage.getItem('student_sgpa_cache'));
    if (cached && cached.semesters && cached.semesters.length) {
      renderSgpaChip(cached);
      return;
    }
  } catch (e) {}

  const btn = document.getElementById('sgpa-fetch-btn');
  if (!btn || btn.disabled) return;

  btn.disabled = true;
  btn.innerHTML = '<div style="width:16px;height:16px;border:2px solid var(--border);border-top-color:var(--accent);border-radius:50%;animation:spin .6s linear infinite;margin:4px auto"></div>';

  const cookies = currentStudentData?.cookies || (await api.ensurePortalCookies());
  const sem = currentExplicitSem || currentStudentData?.sem;

  try {
    const json = await api.getExamHistory({ cookies, sem });
    renderSgpaChip(json);
  } catch (err) {
    btn.disabled = false;
    btn.innerHTML = '<span class="sgpa-fetch-label">CGPA</span><span class="sgpa-fetch-sub" style="color:var(--danger)">Retry</span>';
  }
}

function renderSgpaChip(data) {
  const frontChipSlot = document.getElementById('sgpa-fetch-btn');
  const sgpaSlot = document.getElementById('sgpa-slot');
  const backSlot = document.getElementById('sgpa-back-slot');

  if (!data || !data.semesters || !data.semesters.length) {
    const fallbackHtml = `
      <div class="sgpa-chip" style="color:var(--muted);background:var(--bg);border-color:var(--border);margin-left:auto">
        <span class="sgpa-fetch-label">CGPA</span>
        <span class="sgpa-chip-val" style="font-size:1rem">—</span>
        <span class="sgpa-chip-hint">not available</span>
      </div>`;
    if (frontChipSlot) frontChipSlot.outerHTML = fallbackHtml;
    else if (sgpaSlot) sgpaSlot.innerHTML = fallbackHtml;
    return;
  }

  const { semesters, cgpa } = data;
  const hasCgpa = cgpa !== null && cgpa !== undefined && !isNaN(cgpa);
  const displayVal = hasCgpa ? cgpa.toFixed(2) : '—';

  let chipColor = '#16a34a', chipBg = '#f0fdf4', chipBorder = '#bbf7d0', chipDark = 'green';
  if (!hasCgpa) {
    chipColor = 'var(--muted)'; chipBg = 'var(--bg)'; chipBorder = 'var(--border)'; chipDark = 'gray';
  } else if (cgpa < 6) {
    chipColor = '#dc2626'; chipBg = '#fff1f2'; chipBorder = '#fecdd3'; chipDark = 'red';
  } else if (cgpa < 7.5) {
    chipColor = '#b45309'; chipBg = '#fffbeb'; chipBorder = '#fde68a'; chipDark = 'amber';
  }

  const chipHtml = `
    <div class="sgpa-chip" data-color="${chipDark}" style="color:${chipColor};background:${chipBg};border-color:${chipBorder};margin-left:auto">
      <span class="sgpa-fetch-label">CGPA</span>
      <span class="sgpa-chip-val">${displayVal}</span>
      <span class="sgpa-chip-hint">tap to flip</span>
    </div>`;

  if (frontChipSlot) frontChipSlot.outerHTML = chipHtml;
  else if (sgpaSlot) sgpaSlot.innerHTML = chipHtml;

  const semMap = {};
  semesters.forEach(s => (semMap[s.sem] = s.sgpa));
  const yearDefs = [
    { label: '1st Yr', sems: [1, 2] },
    { label: '2nd Yr', sems: [3, 4] },
    { label: '3rd Yr', sems: [5, 6] },
    { label: '4th Yr', sems: [7, 8] }
  ];

  function makeSemBox(sem) {
    const val = semMap[sem];
    const lbl = sem % 2 === 1 ? 'Odd' : 'Even';
    if (val === undefined) {
      return `<div class="sgpa-sem-box empty"><span class="sgpa-sem-row">${lbl}</span><span class="sgpa-sem-val">—</span></div>`;
    }
    let col = '#2563eb', bg = '#eff6ff', bdr = '#bfdbfe', dk = 'blue';
    if (val < 6) { col = '#dc2626'; bg = '#fff1f2'; bdr = '#fecdd3'; dk = 'red'; }
    else if (val < 7.5) { col = '#b45309'; bg = '#fffbeb'; bdr = '#fde68a'; dk = 'amber'; }
    else if (val >= 9) { col = '#16a34a'; bg = '#f0fdf4'; bdr = '#bbf7d0'; dk = 'green'; }
    return `<div class="sgpa-sem-box" data-color="${dk}" style="color:${col};background:${bg};border-color:${bdr}"><span class="sgpa-sem-row">${lbl}</span><span class="sgpa-sem-val">${val.toFixed(2)}</span></div>`;
  }

  let gridHtml = '<div class="sgpa-grid">';
  yearDefs.forEach(yr => {
    gridHtml += `<div class="sgpa-year-col"><div class="sgpa-yr-label">${yr.label}</div><div class="sgpa-year-boxes">${makeSemBox(yr.sems[0])}${makeSemBox(yr.sems[1])}</div></div>`;
  });
  gridHtml += '</div>';

  if (backSlot) backSlot.innerHTML = gridHtml;
  sgpaLoaded = true;
  currentSgpaData = data;
  try {
    sessionStorage.setItem('student_sgpa_cache', JSON.stringify(data));
  } catch (e) {}
}

export async function onCieItemToggle(detailEl) {
  if (!detailEl || !detailEl.open || detailEl.dataset.loaded === '1' || detailEl.dataset.loading === '1') return;
  const courseId = detailEl.dataset.courseid;
  const secId = detailEl.dataset.secid;
  const semId = detailEl.dataset.semid;
  const cookies = currentStudentData?.cookies || (await api.ensurePortalCookies());
  const body = detailEl.querySelector('.bd-body');
  if (!courseId || !semId || !body) return;

  const cacheKey = `cie_detail_${courseId}_${semId}`;

  // Check session cache for CIE split
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey));
    if (cached && cached.components) {
      body.innerHTML = renderCieBreakdownBody(cached);
      detailEl.dataset.loaded = '1';
      return;
    }
  } catch (e) {}

  detailEl.dataset.loading = '1';
  body.innerHTML = '<div style="text-align:center;padding:8px 0"><div class="big-spinner" style="margin:0 auto;width:20px;height:20px;border-width:2px"></div></div>';

  const sem = currentExplicitSem || currentStudentData?.sem;

  try {
    const json = await api.getCieDetail({ cookies, courseId, secId, semId, sem });
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify(json));
    } catch (e) {}
    body.innerHTML = renderCieBreakdownBody(json);
    detailEl.dataset.loaded = '1';
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      body.innerHTML =
        '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:12px 8px;text-align:center">'
        + '<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;color:var(--accent)"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div>'
        + '<div style="font-weight:800;font-size:.85rem;color:var(--text)">Session expired</div>'
        + '<button onclick="refreshData()" style="background:var(--accent);color:#fff;border:none;border-radius:8px;padding:8px 16px;font-weight:700;font-size:.8rem;cursor:pointer">Refresh</button>'
        + '</div>';
      return;
    }
    body.innerHTML = `<div class="cie-detail-placeholder">Failed to load split: ${escHtml(err.message)}</div>`;
  } finally {
    detailEl.dataset.loading = '0';
  }
}

function renderCieBreakdownBody(detail) {
  if (!detail || !detail.components || !detail.components.length) {
    return '<div class="cie-detail-placeholder">No split uploaded yet.</div>';
  }
  return detail.components
    .map(comp => {
      const obtPct = comp.max > 0 ? Math.round((comp.obtained / comp.max) * 100) : 0;
      const avgPct = comp.max > 0 ? Math.round((comp.classAvg / comp.max) * 100) : 0;
      let fillColor = '#3b82f6';
      if (obtPct === 0) fillColor = '#e2e8f0';
      else if (obtPct < 40) fillColor = '#ef4444';
      else if (obtPct < 60) fillColor = '#f59e0b';

      const compLabel = comp.max > 0 ? `${comp.obtained}/${comp.max}` : '—';
      const labelColor = obtPct === 0 ? '#94a3b8' : fillColor;
      const avgBadge = avgPct > 0 ? `<div class="comp-avg-badge" style="left:${avgPct}%">${escHtml(String(comp.classAvg))}</div>` : '';

      return `
        <div class="comp-row">
          <div class="comp-meta"><span class="comp-name">${escHtml(comp.name)}</span><span class="comp-val" style="color:${labelColor}">${escHtml(compLabel)}</span></div>
          <div class="comp-track"><div class="comp-fill" style="width:${obtPct}%;background:${fillColor}"></div>${avgBadge}</div>
        </div>`;
    })
    .join('');
}

export async function showAttendanceDetail(code, push = true) {
  const row = document.querySelector(`.cr[data-code="${code}"]`);
  if (!row) return;
  const courseId = row.dataset.courseid;
  const secId = row.dataset.secid;
  const semId = row.dataset.semid;
  const cookies = currentStudentData?.cookies || (await api.ensurePortalCookies());
  const subjectName = row.dataset.name || code;

  const modal = document.getElementById('att-modal');
  const title = document.getElementById('att-modal-title');
  const body = document.getElementById('att-modal-body');
  if (!modal || !title || !body) return;

  currentAttGoalMode = 'current';
  title.textContent = subjectName;

  const cacheKey = `att_detail_${code}_${courseId}`;

  // Check session cache first (must have stillToGo property to avoid using stale pre-update cache)
  try {
    const cached = JSON.parse(sessionStorage.getItem(cacheKey));
    if (cached && (cached.present || cached.absent || cached.counts) && cached.counts?.stillToGo !== undefined) {
      renderAttendanceModal(cached);
      modal.style.display = 'flex';
      if (push && history.state?.modal !== 'att-modal') {
        history.pushState({ modal: 'att-modal', route: 'attendance' }, '', window.location.href);
      }
      return;
    }
  } catch (e) {}

  body.innerHTML = '<div style="text-align:center;padding:32px 0"><div class="big-spinner" style="margin:0 auto"></div></div>';
  modal.style.display = 'flex';
  if (push && history.state?.modal !== 'att-modal') {
    history.pushState({ modal: 'att-modal', route: 'attendance' }, '', window.location.href);
  }

  const sem = currentExplicitSem || currentStudentData?.sem;

  try {
    const json = await api.getAttendanceDetail({ cookies, courseId, secId, semId, sem });
    try {
      sessionStorage.setItem(cacheKey, JSON.stringify(json));
    } catch (e) {}
    renderAttendanceModal(json);
  } catch (err) {
    if (err.message === 'SESSION_EXPIRED') {
      body.innerHTML =
        '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:36px 20px;text-align:center">'
        + '<div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;color:var(--accent)"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></div>'
        + '<div style="font-weight:800;font-size:.95rem;color:var(--text)">Session expired</div>'
        + '<div style="font-size:.82rem;color:var(--muted);max-width:260px;line-height:1.5">Someone logged in on another device. Refresh to restore your session.</div>'
        + '<button onclick="refreshData()" style="margin-top:4px;background:var(--accent);color:#fff;border:none;border-radius:10px;padding:10px 24px;font-weight:700;font-size:.88rem;cursor:pointer">Refresh</button>'
        + '</div>';
      return;
    }
    body.innerHTML = `<div style="padding:28px;text-align:center;color:var(--muted);font-size:.85rem">Failed to load details.<br><span style="font-size:.75rem">${escHtml(err.message)}</span></div>`;
  }
}

function renderAttendanceModal(data) {
  const { present = [], absent = [], counts = {} } = data;
  const body = document.getElementById('att-modal-body');
  if (!body) return;

  const p = Number(counts.present ?? present.length);
  const a = Number(counts.absent ?? absent.length);
  const s = counts.stillToGo !== undefined && counts.stillToGo !== null ? Number(counts.stillToGo) : 0;
  const conducted = p + a;
  const total = conducted + s;
  const hasStill = counts.stillToGo !== undefined && counts.stillToGo !== null;

  function semGoalCard(label, goal, headClass) {
    if (total <= 0) {
      return `
        <div class="att-goal-card">
          <div class="att-goal-card-head ${headClass}">${label}</div>
          <div class="att-goal-boxes">
            <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:var(--muted)">0<span class="att-goal-denom">/${s}</span></div><div class="att-goal-box-lbl">Must Attend</div></div>
            <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:var(--muted)">0<span class="att-goal-denom">/${s}</span></div><div class="att-goal-box-lbl">Can Bunk</div></div>
          </div>
        </div>`;
    }

    const reqTotal = Math.ceil((goal * total) / 100);
    const mustAttend = Math.max(0, reqTotal - p);
    const maxAttended = p + s;
    const maxPct = (100 * maxAttended) / total;
    const possible = mustAttend <= s;
    const achieved = p >= reqTotal;
    const canBunk = possible ? s - mustAttend : 0;

    if (!possible) {
      return `
        <div class="att-goal-card">
          <div class="att-goal-card-head danger">${label}</div>
          <div class="att-goal-boxes">
            <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:#dc2626;font-size:1.15rem">${maxPct.toFixed(0)}%</div><div class="att-goal-box-lbl">Max Possible</div></div>
            <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:var(--muted)">0<span class="att-goal-denom">/${s}</span></div><div class="att-goal-box-lbl">Can Bunk</div></div>
          </div>
        </div>`;
    }

    const attendColor = mustAttend === 0 ? '#16a34a' : '#dc2626';
    const bunkColor = canBunk > 0 ? '#16a34a' : 'var(--muted)';
    const head = `<div class="att-goal-card-head ${achieved ? 'done' : headClass}">${label}</div>`;

    return `
      <div class="att-goal-card">
        ${head}
        <div class="att-goal-boxes">
          <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:${attendColor}">${mustAttend}<span class="att-goal-denom">/${s}</span></div><div class="att-goal-box-lbl">Must Attend</div></div>
          <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:${bunkColor}">${canBunk}<span class="att-goal-denom">/${s}</span></div><div class="att-goal-box-lbl">Can Bunk</div></div>
        </div>
      </div>`;
  }

  function currentGoalCard(label, goal, headClass) {
    const currentPct = conducted > 0 ? (100 * p) / conducted : 0;
    const achieved = currentPct >= goal;
    const head = `<div class="att-goal-card-head ${achieved ? 'done' : headClass}">${label}</div>`;

    if (achieved) {
      const bunk = conducted > 0 ? Math.max(0, Math.floor((100 * p - goal * conducted) / goal)) : 0;
      return `
        <div class="att-goal-card">
          ${head}
          <div class="att-goal-boxes">
            <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:#16a34a">✓</div><div class="att-goal-box-lbl">Achieved</div></div>
            <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:${bunk > 0 ? '#16a34a' : 'var(--muted)'}">${bunk}</div><div class="att-goal-box-lbl">Can Bunk</div></div>
          </div>
        </div>`;
    }

    const attend = conducted > 0 ? Math.max(0, Math.ceil((goal * conducted - 100 * p) / (100 - goal))) : 0;
    return `
      <div class="att-goal-card">
        ${head}
        <div class="att-goal-boxes">
          <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:#dc2626">${attend}</div><div class="att-goal-box-lbl">Must Attend</div></div>
          <div class="att-goal-box-cell"><div class="att-goal-box-val" style="color:var(--muted)">0</div><div class="att-goal-box-lbl">Can Bunk</div></div>
        </div>
      </div>`;
  }

  function fmtDate(s) {
    const m = String(s).match(/([0-9]{1,2})[-/.]([0-9]{1,2})[-/.]([0-9]{2,4})/);
    if (!m) return s;
    const mon = MONTHS[parseInt(m[2], 10) - 1] || m[2];
    return `${parseInt(m[1], 10)} ${mon}`;
  }

  function fmtTime(s) {
    return String(s)
      .replace(/ *(AM|PM) */gi, '')
      .replace(/\s*(?:TO|-|\u2013|\u2014)\s*/gi, '-')
      .split('-')
      .map(part => part.trim())
      .join('-');
  }

  function rows(list) {
    if (!list.length) return '<tr><td colspan="2" style="text-align:center;color:var(--muted);padding:12px">No records</td></tr>';
    return list.map(r => `<tr><td class="mono">${escHtml(fmtDate(r.date))}</td><td class="mono">${escHtml(fmtTime(r.time))}</td></tr>`).join('');
  }

  const showToggle = hasStill && s > 0;
  const activeMode = showToggle ? (currentAttGoalMode === 'final' || currentAttGoalMode === 'sem' ? 'final' : 'current') : 'current';

  const toggleHtml = showToggle ? `
    <div class="att-mode-toggle" id="att-mode-toggle">
      <button type="button" class="att-mode-btn ${activeMode === 'current' ? 'active' : ''}" data-mode="current" onclick="setAttGoalMode('current')">
        <span>Current</span>
      </button>
      <button type="button" class="att-mode-btn ${activeMode === 'final' ? 'active' : ''}" data-mode="final" onclick="setAttGoalMode('final')">
        <span>Final <span class="att-mode-sub">(${s} to go)</span></span>
      </button>
    </div>` : '';

  const goalsHtml = showToggle ? `
    <div class="att-goals-container" id="att-goals-container" data-mode="${activeMode}">
      <div class="att-goal-grid att-goal-grid-current">
        ${currentGoalCard('75% Goal', 75, 'g75')}
        ${currentGoalCard('85% Goal', 85, 'g85')}
      </div>
      <div class="att-goal-grid att-goal-grid-final">
        ${semGoalCard('75% Goal', 75, 'g75')}
        ${semGoalCard('85% Goal', 85, 'g85')}
      </div>
    </div>` : `
    <div class="att-goals-container" id="att-goals-container" data-mode="current">
      <div class="att-goal-grid att-goal-grid-current">
        ${currentGoalCard('75% Goal', 75, 'g75')}
        ${currentGoalCard('85% Goal', 85, 'g85')}
      </div>
    </div>`;

  body.innerHTML = `
    ${toggleHtml}
    ${goalsHtml}
    <div class="att-tables-wrap">
      <div class="att-tbl-section">
        <div class="att-tbl-head att-tbl-head-present">
          <span>Present</span>
          <span class="att-count-pill present">${p}</span>
        </div>
        <table class="att-tbl"><thead><tr><th>Date</th><th>Time</th></tr></thead><tbody>${rows(present)}</tbody></table>
      </div>
      <div class="att-tbl-section">
        <div class="att-tbl-head att-tbl-head-absent">
          <span>Absent</span>
          <span class="att-count-pill absent">${a}</span>
        </div>
        <table class="att-tbl"><thead><tr><th>Date</th><th>Time</th></tr></thead><tbody>${rows(absent)}</tbody></table>
      </div>
    </div>`;
}

export function menuSwitchSem(newSem) {
  if (typeof window.toggleDrawer === 'function') window.toggleDrawer(false);
  const currentSem = (document.getElementById('att-sem') && document.getElementById('att-sem').value) || '';
  if (currentSem === newSem) return;
  try {
    currentExplicitSem = newSem;
    const attSemInput = document.getElementById('att-sem');
    if (attSemInput) attSemInput.value = newSem;
    const btnEven = document.getElementById('m-sem-even');
    const btnOdd = document.getElementById('m-sem-odd');
    if (btnEven && btnOdd) {
      btnEven.classList.toggle('active', newSem === 'even');
      btnOdd.classList.toggle('active', newSem === 'odd');
    }
    sessionStorage.removeItem(CONFIG.ATT_SESSION_KEY);
    sessionStorage.removeItem('student_sgpa_cache');
    Object.keys(sessionStorage).forEach(k => {
      if (k.startsWith('att_detail_') || k.startsWith('cie_detail_')) {
        sessionStorage.removeItem(k);
      }
    });
    currentStudentData = null;
    currentSgpaData = null;
    fetchAttendanceData(true, newSem);
  } catch (e) {
    alert('Error switching semester: ' + e.message);
  }
}

export function closeAttModal(fromUi = true) {
  const modal = document.getElementById('att-modal');
  if (modal) modal.style.display = 'none';
  if (fromUi && history.state?.modal === 'att-modal') {
    history.back();
  }
}

// Click backdrop to close modal
if (typeof document !== 'undefined') {
  document.addEventListener('click', function(e) {
    const modal = document.getElementById('att-modal');
    if (e.target === modal) closeAttModal(true);
  });
}

// CIE expand / collapse with frozen sibling heights (prevents layout jumps)
if (typeof document !== 'undefined') {
  document.addEventListener('click', function (e) {
    var summary = e.target.closest && e.target.closest('details.bd-item > summary');
    if (!summary) return;
    var detail = summary.closest('details.bd-item');
    var panel = detail.closest('#cie-accordion-container');
    if (!panel) return;

    var isOpening = !detail.open;
    var siblings = Array.from(panel.querySelectorAll('details.bd-item'));

    if (isOpening) {
      if (!summary.style.height) {
        var compSum = summary.getBoundingClientRect().height + 'px';
        summary.style.height = compSum;
        summary.style.minHeight = compSum;
        summary.style.maxHeight = compSum;
        summary.style.flex = 'none';
      }
      siblings.forEach(function (d) {
        if (d !== detail) {
          var compBox = d.getBoundingClientRect().height + 'px';
          d.style.flex = 'none';
          d.style.height = compBox;
          d.style.minHeight = compBox;
          d.style.maxHeight = compBox;
        }
      });
      detail.style.flex = 'none';
      detail.style.height = 'auto';
      detail.style.minHeight = '';
      detail.style.maxHeight = '';
      panel.style.flex = 'none';
      panel.style.height = 'auto';
    } else {
      var anyOpen = siblings.some(function (d) { return d !== detail && d.open; });
      if (!anyOpen) {
        siblings.forEach(function (d) {
          d.style.flex = '';
          d.style.height = '';
          d.style.minHeight = '';
          d.style.maxHeight = '';
        });
        detail.style.flex = '';
        detail.style.height = '';
        detail.style.minHeight = '';
        detail.style.maxHeight = '';
        summary.style.height = '';
        summary.style.minHeight = '';
        summary.style.maxHeight = '';
        summary.style.flex = '';
        panel.style.flex = '';
        panel.style.height = '';
      } else {
        detail.style.flex = 'none';
        detail.style.height = summary.style.height;
        detail.style.minHeight = summary.style.height;
        detail.style.maxHeight = summary.style.height;
      }
    }
  }, true);
}

export function refreshData() {
  sessionAutoLoginAttempted = false;
  isCurrentDataLive = false;
  try {
    sessionStorage.removeItem('nie_att_session_autologin');
    sessionStorage.removeItem(CONFIG.ATT_SESSION_KEY);
    sessionStorage.removeItem('student_sgpa_cache');
    Object.keys(sessionStorage).forEach(k => {
      if (k.startsWith('att_detail_') || k.startsWith('cie_detail_')) {
        sessionStorage.removeItem(k);
      }
    });
  } catch (e) {}
  currentSgpaData = null;
  return fetchAttendanceData();
}

// ── GPA Simulator & Required SEE Calculator ──
const GPA_SIM_CREDITS_KEY = 'nie_gpa_sim_credits_v1';
const GRADE_SCALE = [
  { grade: 'O',  gpa: 10, minMarks: 90, color: '#eab308' },
  { grade: 'A+', gpa: 9,  minMarks: 80, color: '#10b981' },
  { grade: 'A',  gpa: 8,  minMarks: 70, color: '#14b8a6' },
  { grade: 'B',  gpa: 7,  minMarks: 60, color: '#3b82f6' },
  { grade: 'C',  gpa: 6,  minMarks: 50, color: '#8b5cf6' },
  { grade: 'P',  gpa: 5,  minMarks: 40, color: '#f59e0b' },
];

let gpaSimCourses = [];
let activeCieView = 'breakdown';

function loadSimCreditsMap() {
  try {
    return JSON.parse(localStorage.getItem(GPA_SIM_CREDITS_KEY) || '{}') || {};
  } catch (e) {
    return {};
  }
}

function saveSimCredit(code, credits) {
  try {
    const map = loadSimCreditsMap();
    map[code] = credits;
    localStorage.setItem(GPA_SIM_CREDITS_KEY, JSON.stringify(map));
  } catch (e) {}
}

function getGradeForMarks(marks) {
  for (const g of GRADE_SCALE) {
    if (marks >= g.minMarks) return g;
  }
  return { grade: 'F', gpa: 0, minMarks: 0, color: '#ef4444' };
}

function calculateRequiredSEE(cieMarks, cieMax, targetGPA) {
  const entry = GRADE_SCALE.find(g => g.gpa === targetGPA);
  if (!entry) return { requiredSEE: 0, status: 'impossible' };

  const cieStd = cieMax > 0 ? (cieMarks / cieMax) * 100 : 0;
  const requiredSEE = Math.ceil((entry.minMarks * 2) - cieStd);

  let status = 'achievable';
  if (requiredSEE <= 0) status = 'guaranteed';
  else if (requiredSEE > 100) status = 'impossible';
  else if (requiredSEE > 85) status = 'difficult';

  return { requiredSEE: Math.max(0, requiredSEE), status };
}

function initGpaSimulator(cieList) {
  const savedCredits = loadSimCreditsMap();
  gpaSimCourses = (cieList || []).map(subject => {
    const code = subject.code || subject.name || '';
    const cieMarks = Number(subject.marks) || 0;
    const cieMax = Number(subject.maxMarks) || 100;
    const credits = savedCredits[code] !== undefined
      ? Number(savedCredits[code])
      : (subject.credits !== undefined ? Number(subject.credits) : 3);
    const cieStd = cieMax > 0 ? (cieMarks / cieMax) * 100 : 0;
    const est = getGradeForMarks(cieStd);
    return {
      code,
      name: subject.name || code,
      cieMarks,
      cieMax,
      credits,
      selectedGPA: est.gpa || 5,
    };
  });
  renderGpaSimulator();
}

export function switchCieView(view) {
  activeCieView = view === 'simulator' ? 'simulator' : 'breakdown';
  const accEl = document.getElementById('cie-accordion-container');
  const simEl = document.getElementById('gpa-simulator-container');
  const titleEl = document.getElementById('cie-panel-title');

  if (accEl) accEl.style.display = activeCieView === 'breakdown' ? '' : 'none';
  if (simEl) simEl.style.display = activeCieView === 'simulator' ? '' : 'none';
  if (titleEl) titleEl.textContent = activeCieView === 'simulator' ? 'GPA Simulator' : 'CIE Breakdown';

  document.querySelectorAll('.cie-sub-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === activeCieView);
  });
}

export function updateSimCredit(code, credits) {
  const val = Math.max(0, Math.min(6, Number(credits) || 0));
  const course = gpaSimCourses.find(c => c.code === code);
  if (!course) return;
  course.credits = val;
  saveSimCredit(code, val);
  renderGpaSimulator();
}

export function updateSimGrade(code, gpa) {
  const course = gpaSimCourses.find(c => c.code === code);
  if (!course) return;
  course.selectedGPA = Number(gpa) || 5;
  renderGpaSimulator();
}

export function applySimPreset(gpa) {
  const target = Number(gpa) || 10;
  gpaSimCourses.forEach(c => {
    if (c.credits > 0) c.selectedGPA = target;
  });
  renderGpaSimulator();
}

function renderGpaSimulator() {
  const container = document.getElementById('gpa-simulator-container');
  if (!container) return;

  if (!gpaSimCourses.length) {
    container.innerHTML = '<div class="empty-panel">No CIE data available for simulation.</div>';
    return;
  }

  const valid = gpaSimCourses.filter(c => c.credits > 0);
  const totalCredits = valid.reduce((sum, c) => sum + c.credits, 0);
  const weightedSum = valid.reduce((sum, c) => sum + c.selectedGPA * c.credits, 0);
  const sgpa = totalCredits > 0 ? weightedSum / totalCredits : 0;

  let sgpaColor = '#ef4444';
  if (sgpa >= 9) sgpaColor = '#10b981';
  else if (sgpa >= 8) sgpaColor = '#14b8a6';
  else if (sgpa >= 7) sgpaColor = '#3b82f6';
  else if (sgpa >= 6) sgpaColor = '#8b5cf6';

  const bestWeightedSum = valid.reduce((sum, c) => {
    const cieStd = c.cieMax > 0 ? (c.cieMarks / c.cieMax) * 100 : 0;
    const maxFinal = (cieStd + 100) / 2;
    return sum + getGradeForMarks(maxFinal).gpa * c.credits;
  }, 0);
  const bestPossible = totalCredits > 0 ? bestWeightedSum / totalCredits : 0;
  const worstPossible = totalCredits > 0 ? 5 : 0;

  const presetsHtml = [
    { label: 'All O', gpa: 10 },
    { label: 'All A+', gpa: 9 },
    { label: 'All A', gpa: 8 },
    { label: 'All B', gpa: 7 },
  ].map(p => `<button type="button" class="sim-preset-btn" onclick="applySimPreset(${p.gpa})">${p.label}</button>`).join('');

  const rowsHtml = gpaSimCourses.map(c => {
    const seeReq = calculateRequiredSEE(c.cieMarks, c.cieMax, c.selectedGPA);
    const gradeObj = GRADE_SCALE.find(g => g.gpa === c.selectedGPA) || GRADE_SCALE[0];
    const safeCode = escHtml(c.code);

    let seeLabel = `${seeReq.requiredSEE}+`;
    if (c.credits === 0) seeLabel = 'No SEE';
    else if (seeReq.status === 'guaranteed') seeLabel = 'Any';
    else if (seeReq.status === 'impossible') seeLabel = 'Impossible';

    const seeClass = c.credits === 0 ? 'neutral' : seeReq.status;

    const creditOptions = [0, 1, 2, 3, 4, 5].map(cr =>
      `<option value="${cr}" ${c.credits === cr ? 'selected' : ''}>${cr} Cr</option>`
    ).join('');

    const gradeOptions = GRADE_SCALE.map(g =>
      `<option value="${g.gpa}" ${c.selectedGPA === g.gpa ? 'selected' : ''}>${g.grade} (${g.gpa})</option>`
    ).join('');

    return `
      <div class="sim-course-row ${c.credits === 0 ? 'is-zero-credit' : ''}">
        <div class="sim-course-head">
          <div class="sim-course-title" title="${escHtml(c.name)}">${escHtml(c.name)}</div>
          <span class="sim-cie-badge">CIE ${c.cieMarks}/${c.cieMax}</span>
        </div>
        <div class="sim-course-controls">
          <select class="sim-select sim-credit-select" data-code="${safeCode}" aria-label="Credits for ${safeCode}" onchange="updateSimCredit(this.dataset.code, this.value)">
            ${creditOptions}
          </select>
          <span class="sim-see-pill sim-see-${seeClass}" title="Minimum SEE marks needed out of 100">
            SEE: ${escHtml(seeLabel)}
          </span>
          <select class="sim-select sim-grade-select" data-code="${safeCode}" aria-label="Target grade for ${safeCode}" style="color:${gradeObj.color};border-color:${gradeObj.color}55" onchange="updateSimGrade(this.dataset.code, this.value)">
            ${gradeOptions}
          </select>
        </div>
      </div>`;
  }).join('');

  const zeroCourses = gpaSimCourses.filter(c => c.credits === 0);
  const zeroNote = zeroCourses.length
    ? `<p class="sim-zero-note">* 0-credit courses (${zeroCourses.map(c => escHtml(c.name)).join(', ')}) are excluded from SGPA.</p>`
    : '';

  container.innerHTML = `
    <div class="sim-summary-card">
      <div class="sim-sgpa-main">
        <span class="sim-sgpa-label">Predicted SGPA</span>
        <span class="sim-sgpa-val" style="color:${sgpaColor}">${sgpa.toFixed(2)}</span>
      </div>
      <div class="sim-sgpa-meta">
        <div><span class="sim-meta-val">${totalCredits}</span><span class="sim-meta-lbl">Credits</span></div>
        <div><span class="sim-meta-val" style="color:#10b981">${bestPossible.toFixed(2)}</span><span class="sim-meta-lbl">Best</span></div>
        <div><span class="sim-meta-val" style="color:#f59e0b">${worstPossible.toFixed(2)}</span><span class="sim-meta-lbl">Pass Min</span></div>
      </div>
    </div>
    <div class="sim-presets-row">${presetsHtml}</div>
    <div class="sim-courses-list">${rowsHtml}</div>
    ${zeroNote}
  `;
}

// Bind window helpers
if (typeof window !== 'undefined') {
  window.switchTab = switchTab;
  window.flipCard = flipCard;
  window.fetchSgpa = fetchSgpa;
  window.onCieItemToggle = onCieItemToggle;
  window.showAttendanceDetail = showAttendanceDetail;
  window.closeAttModal = closeAttModal;
  window.menuSwitchSem = menuSwitchSem;
  window.refreshData = refreshData;
  window.setAttGoalMode = setAttGoalMode;
  window.switchCieView = switchCieView;
  window.updateSimCredit = updateSimCredit;
  window.updateSimGrade = updateSimGrade;
  window.applySimPreset = applySimPreset;
}
