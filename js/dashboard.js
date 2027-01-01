// ═══════════════════════════════════════════════════════════════
//  STUDENT HUB — Dashboard & Home Page Logic
// ═══════════════════════════════════════════════════════════════

import { CONFIG } from './config.js';
import { api } from './api.js';
import { loadCreds, loadUser, saveUserProfile, saveRegisteredCourses, savePortalCookies, parseUsn, escHtml, ensureHumanSession, getSessionToken, getIdentityToken, setIdentityToken, showAppNoticeToast } from './shared.js';

function getTodayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

let obStep = 0;
let isVerifying = false;
let isTouchDevice = false;
let listenersAttached = false;
let obListenersAttached = false;

// ── Academic Events Database (Client-Side Static) ──
const ACADEMIC_EVENTS = [
  // Sem III, V, VII Events (Odd Sem 2026-27)
  { startDate: '2026-08-10', endDate: '2026-08-11', title: 'Course Registration (Physical)', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-08-10', endDate: '2026-08-14', title: 'Placement Activity for V semester students', sems: ['V'], isExam: false },
  { startDate: '2026-08-10', endDate: '2026-08-10', title: 'Commencement of classes for III & VII semester students', sems: ['III', 'VII'], isExam: false },
  { startDate: '2026-08-10', endDate: '2026-08-14', title: 'Proctorship 1', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-08-12', endDate: '2026-08-13', title: 'Course registration with late fee', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-08-17', endDate: '2026-08-17', title: 'Commencement of classes for V semester students', sems: ['V'], isExam: false },
  { startDate: '2026-08-21', endDate: '2026-08-22', title: 'Add/Dropping of Courses', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-09-16', endDate: '2026-09-18', title: 'Minor & Major Project – Review 1 – Evaluation 1', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-10-01', endDate: '2026-10-03', title: 'Proctorship 2', sems: ['III', 'V', 'VII'], isExam: false },
  // Rescheduled dates as per Circular No: NIE/Dean (AA)-102/2026-27/Odd/21 dated 04.09.2026
  { startDate: '2026-10-07', endDate: '2026-10-09', title: 'Test 1', sems: ['III', 'V', 'VII'], isExam: true },
  { startDate: '2026-10-12', endDate: '2026-10-14', title: 'Review of Activity Points', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-10-14', endDate: '2026-10-16', title: 'Minor & Major Project – Review 2 – Evaluation 2', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-10-16', endDate: '2026-10-16', title: 'Announcement of marks of Test 1 and CIE Review', sems: ['III', 'V', 'VII'], isExam: false },
  // Rescheduled dates as per Circular No: NIE/Dean (AA)-102/2026-27/Odd/26 dated 04.11.2026
  { startDate: '2026-11-30', endDate: '2026-12-02', title: 'Test 2', sems: ['III', 'V', 'VII'], isExam: true },
  { startDate: '2026-12-03', endDate: '2026-12-03', title: 'Withdrawal from a course', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-12-03', endDate: '2026-12-09', title: 'Test for Laboratory courses (as applicable)', sems: ['III', 'V', 'VII'], isExam: true },
  { startDate: '2026-12-08', endDate: '2026-12-11', title: 'Quiz', sems: ['III', 'V', 'VII'], isExam: true },
  { startDate: '2026-12-11', endDate: '2026-12-11', title: 'Announcement of marks of Test 2 and CIE Review', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-12-11', endDate: '2026-12-12', title: 'Proctorship 3', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-12-12', endDate: '2026-12-12', title: 'Announcement of CIE', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-12-12', endDate: '2026-12-12', title: 'Last working day', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2026-12-14', endDate: '2026-12-19', title: 'Semester End Test for laboratories', sems: ['III', 'V', 'VII'], isExam: true },
  { startDate: '2026-12-21', endDate: '2026-12-21', title: 'Commencement of Semester End Exam (SEE)', sems: ['III', 'V', 'VII'], isExam: true },
  { startDate: '2026-12-31', endDate: '2027-01-02', title: 'Major Project Final Evaluation and Viva-Voce (VII sem)', sems: ['VII'], isExam: false },
  { startDate: '2026-12-31', endDate: '2027-01-02', title: 'Course Registration for VIII semester (VII sem students)', sems: ['VII'], isExam: false },
  { startDate: '2027-01-04', endDate: '2027-01-04', title: 'Commencement of VIII semester 2026–27 (Tentative)', sems: ['VII'], isExam: false },
  { startDate: '2027-01-11', endDate: '2027-01-11', title: 'Announcement of SEE Result and Paper seeing (Tentative)', sems: ['III', 'V', 'VII'], isExam: false },
  { startDate: '2027-01-11', endDate: '2027-01-11', title: 'Commencement of IV & VI semesters 2026–27 & Registration (Tentative)', sems: ['III', 'V'], isExam: false },

  // Sem I Events (AY 2026-27 Odd Semester admitted batch)
  { startDate: '2026-09-06', endDate: '2026-09-15', title: 'Student Induction Programme', sems: ['I'], isExam: false },
  { startDate: '2026-09-15', endDate: '2026-09-17', title: 'Course Registration (Physical)', sems: ['I'], isExam: false },
  { startDate: '2026-09-15', endDate: '2026-09-15', title: 'Commencement of classes', sems: ['I'], isExam: false },
  { startDate: '2026-09-15', endDate: '2026-09-17', title: 'Proctorship 1', sems: ['I'], isExam: false },
  { startDate: '2026-09-30', endDate: '2026-09-30', title: 'Dropping of courses', sems: ['I'], isExam: false },
  { startDate: '2026-11-04', endDate: '2026-11-06', title: 'Test 1', sems: ['I'], isExam: true },
  { startDate: '2026-11-13', endDate: '2026-11-13', title: 'Announcement of marks of Test 1', sems: ['I'], isExam: false },
  { startDate: '2026-11-13', endDate: '2026-11-16', title: 'Proctorship 2', sems: ['I'], isExam: false },
  { startDate: '2026-11-16', endDate: '2026-11-21', title: 'Review of Activity Points', sems: ['I'], isExam: false },
  { startDate: '2026-12-28', endDate: '2026-12-30', title: 'Test 2', sems: ['I'], isExam: true },
  { startDate: '2026-12-31', endDate: '2027-01-01', title: 'Quiz', sems: ['I'], isExam: true },
  { startDate: '2027-01-02', endDate: '2027-01-04', title: 'Proctorship 3', sems: ['I'], isExam: false },
  { startDate: '2027-01-04', endDate: '2027-01-08', title: 'Test for laboratory courses', sems: ['I'], isExam: true },
  { startDate: '2027-01-07', endDate: '2027-01-07', title: 'Announcement of marks of Test 2', sems: ['I'], isExam: false },
  { startDate: '2027-01-08', endDate: '2027-01-08', title: 'Announcement of CIE', sems: ['I'], isExam: false },
  { startDate: '2027-01-09', endDate: '2027-01-09', title: 'Last working day', sems: ['I'], isExam: false },
  { startDate: '2027-01-11', endDate: '2027-01-16', title: 'Semester End Test for Laboratory (SET)', sems: ['I'], isExam: true },
  { startDate: '2027-01-19', endDate: '2027-01-19', title: 'Commencement of Semester End Exam (SEE)', sems: ['I'], isExam: true },
  { startDate: '2027-02-08', endDate: '2027-02-08', title: 'Commencement of Even Semester 2026–27', sems: ['I'], isExam: false },

  // Shared Even Sem 2026-27 Event (VI & VIII)
  { startDate: '2027-04-05', endDate: '2027-04-06', title: 'TechNIEks (Tentative)', sems: ['VI', 'VIII'], isExam: false },

  // Sem VI Events (Even Semester 2026-27 Tentative)
  { startDate: '2027-01-18', endDate: '2027-01-19', title: 'Course Registration (Physical)', sems: ['VI'], isExam: false },
  { startDate: '2027-01-18', endDate: '2027-01-18', title: 'Commencement of Term', sems: ['VI'], isExam: false },
  { startDate: '2027-01-18', endDate: '2027-01-19', title: 'Proctorship 1', sems: ['VI'], isExam: false },
  { startDate: '2027-01-20', endDate: '2027-01-21', title: 'Course registration with late fee', sems: ['VI'], isExam: false },
  { startDate: '2027-01-30', endDate: '2027-01-30', title: 'Last date to add/drop courses', sems: ['VI'], isExam: false },
  { startDate: '2027-03-15', endDate: '2027-03-17', title: 'Test 1', sems: ['VI'], isExam: true },
  { startDate: '2027-03-24', endDate: '2027-03-24', title: 'Announcement of marks of Test 1', sems: ['VI'], isExam: false },
  { startDate: '2027-03-24', endDate: '2027-03-25', title: 'Proctorship 2', sems: ['VI'], isExam: false },
  { startDate: '2027-03-24', endDate: '2027-03-26', title: 'Review of Activity Points', sems: ['VI'], isExam: false },
  { startDate: '2027-03-29', endDate: '2027-03-31', title: 'Class Committee Meeting', sems: ['VI'], isExam: false },
  { startDate: '2027-04-26', endDate: '2027-04-28', title: 'Test 2', sems: ['VI'], isExam: true },
  { startDate: '2027-04-29', endDate: '2027-05-03', title: 'Quiz', sems: ['VI'], isExam: true },
  { startDate: '2027-05-04', endDate: '2027-05-07', title: 'Test for Laboratory courses (as applicable)', sems: ['VI'], isExam: true },
  { startDate: '2027-05-07', endDate: '2027-05-07', title: 'Announcement of marks of Test 2', sems: ['VI'], isExam: false },
  { startDate: '2027-05-07', endDate: '2027-05-08', title: 'Proctorship 3', sems: ['VI'], isExam: false },
  { startDate: '2027-05-08', endDate: '2027-05-08', title: 'Announcement of CIE', sems: ['VI'], isExam: false },
  { startDate: '2027-05-08', endDate: '2027-05-08', title: 'Last working day', sems: ['VI'], isExam: false },
  { startDate: '2027-05-10', endDate: '2027-05-14', title: 'Semester End Test for laboratories', sems: ['VI'], isExam: true },
  { startDate: '2027-05-18', endDate: '2027-05-18', title: 'Commencement of Semester End Exam (SEE)', sems: ['VI'], isExam: true },
  { startDate: '2027-06-09', endDate: '2027-06-09', title: 'Announcement of SEE Result and Paper seeing', sems: ['VI'], isExam: false },
  { startDate: '2027-06-10', endDate: '2027-06-14', title: 'Registration for Summer Semester / Makeup Examination', sems: ['VI'], isExam: false },
  { startDate: '2027-06-10', endDate: '2027-07-14', title: 'Summer Semester Classes', sems: ['VI'], isExam: false },
  { startDate: '2027-07-19', endDate: '2027-07-19', title: 'Summer Semester / Makeup Examination', sems: ['VI'], isExam: true },
  { startDate: '2027-08-02', endDate: '2027-08-02', title: 'Announcement of SEE Result of Summer Semester / Makeup Examination', sems: ['VI'], isExam: false },

  // Sem VIII Events (Revised Even Semester 2026-27 Tentative)
  { startDate: '2026-12-31', endDate: '2027-01-04', title: 'Course Registration (Physical)', sems: ['VIII'], isExam: false },
  { startDate: '2026-12-31', endDate: '2026-12-31', title: 'Commencement of Term', sems: ['VIII'], isExam: false },
  { startDate: '2026-12-31', endDate: '2027-01-04', title: 'Proctorship 1', sems: ['VIII'], isExam: false },
  { startDate: '2027-01-05', endDate: '2027-01-06', title: 'Course registration with late fee', sems: ['VIII'], isExam: false },
  { startDate: '2027-02-15', endDate: '2027-02-17', title: 'Test 1 (Even Semester Backlog courses)', sems: ['VIII'], isExam: true },
  { startDate: '2027-02-18', endDate: '2027-02-20', title: 'Activity Points – Review 1', sems: ['VIII'], isExam: false },
  { startDate: '2027-02-24', endDate: '2027-02-24', title: 'Announcement of marks of Test 1 (Even Semester Backlog courses)', sems: ['VIII'], isExam: false },
  { startDate: '2027-02-24', endDate: '2027-02-25', title: 'Proctorship 2', sems: ['VIII'], isExam: false },
  { startDate: '2027-03-04', endDate: '2027-03-06', title: 'Internship Review – Evaluation 1', sems: ['VIII'], isExam: false },
  { startDate: '2027-03-31', endDate: '2027-04-02', title: 'Test 2 (Even Semester Backlog courses)', sems: ['VIII'], isExam: true },
  { startDate: '2027-04-08', endDate: '2027-04-10', title: 'Internship Review – Evaluation 2', sems: ['VIII'], isExam: false },
  { startDate: '2027-04-12', endDate: '2027-04-14', title: 'Finalization of Activity Points', sems: ['VIII'], isExam: false },
  { startDate: '2027-04-12', endDate: '2027-04-16', title: 'Test for Laboratory courses (Even Semester Backlog courses)', sems: ['VIII'], isExam: true },
  { startDate: '2027-04-13', endDate: '2027-04-13', title: 'Announcement of marks of Test 2 (Even Semester Backlog courses)', sems: ['VIII'], isExam: false },
  { startDate: '2027-04-16', endDate: '2027-04-16', title: 'Announcement of CIE for Even Semester Backlog courses', sems: ['VIII'], isExam: false },
  { startDate: '2027-04-16', endDate: '2027-04-17', title: 'Proctorship 3', sems: ['VIII'], isExam: false },
  { startDate: '2027-04-17', endDate: '2027-04-17', title: 'Last working day', sems: ['VIII'], isExam: false },
  { startDate: '2027-04-19', endDate: '2027-04-23', title: 'Internship Final Evaluation / Semester End Test for laboratories (Even Semester Backlog courses)', sems: ['VIII'], isExam: true },
  { startDate: '2027-04-26', endDate: '2027-04-26', title: 'Semester End Examination (Even semester Backlog courses)', sems: ['VIII'], isExam: true },
  { startDate: '2027-04-29', endDate: '2027-04-29', title: 'Announcement of SEE Result of VIII semester', sems: ['VIII'], isExam: false },
  { startDate: '2027-05-12', endDate: '2027-05-12', title: 'Announcement of SEE Result (Even semester backlog courses)', sems: ['VIII'], isExam: false },
  { startDate: '2027-05-21', endDate: '2027-05-24', title: 'Course Registration of Makeup / Supplementary Examination / Summer Term / Semester', sems: ['VIII'], isExam: false },
  { startDate: '2027-05-21', endDate: '2027-07-14', title: 'Makeup / Supplementary / Summer Term / Semester Classes', sems: ['VIII'], isExam: false },
  { startDate: '2027-07-19', endDate: '2027-07-19', title: 'Makeup / Supplementary / Summer Term / Semester Examination', sems: ['VIII'], isExam: true },
  { startDate: '2027-08-02', endDate: '2027-08-02', title: 'Announcement of SEE Result of Makeup / Supplementary Examination / Summer Term / Semester', sems: ['VIII'], isExam: false }
];

ACADEMIC_EVENTS.sort((a, b) => a.startDate.localeCompare(b.startDate));

const HOLIDAYS_LIST = [
  { date: '2026-08-15', title: 'Independence Day', day: 'Saturday', sems: ['III', 'V', 'VII'] },
  { date: '2026-08-26', title: 'Id-e-Melad', day: 'Wednesday', sems: ['III', 'V', 'VII'] },
  { date: '2026-09-14', title: 'Ganesh Chaturthi', day: 'Monday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-10-02', title: 'Gandhi Jayanti', day: 'Friday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-10-10', title: 'Mahalaya Amavasya', day: 'Saturday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-10-20', title: 'Maha Navami / Ayudha Pooja', day: 'Tuesday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-10-21', title: 'Vijaya Dashami', day: 'Wednesday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-10-25', title: 'Valmiki Jayanthi', day: 'Sunday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-11-01', title: 'Rajyotsava Day', day: 'Sunday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-11-08', title: 'Naraka Chaturdashi', day: 'Sunday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-11-10', title: 'Balipadyami', day: 'Tuesday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-11-27', title: 'Kanakadasa Jayanthi', day: 'Friday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2026-12-25', title: 'Christmas', day: 'Friday', sems: ['I', 'III', 'V', 'VII'] },
  { date: '2027-01-15', title: 'Makara Sankranti', day: 'Friday', sems: ['I', 'III', 'V', 'VI', 'VII', 'VIII'] },
  { date: '2027-01-26', title: 'Republic Day', day: 'Tuesday', sems: ['I', 'III', 'V', 'VI', 'VII', 'VIII'] },
  { date: '2027-03-06', title: 'Maha Shivratri', day: 'Saturday', sems: ['VI', 'VIII'] },
  { date: '2027-03-10', title: 'Ramzan', day: 'Wednesday', sems: ['VI', 'VIII'] },
  { date: '2027-03-26', title: 'Good Friday', day: 'Friday', sems: ['VI', 'VIII'] },
  { date: '2027-04-07', title: 'Chandramana Ugadi', day: 'Wednesday', sems: ['VI', 'VIII'] },
  { date: '2027-04-14', title: 'Dr. Ambedkar Jayanti', day: 'Wednesday', sems: ['VI', 'VIII'] },
  { date: '2027-04-18', title: 'Mahaveer Jayanti', day: 'Sunday', sems: ['VI', 'VIII'] },
  { date: '2027-05-01', title: 'May Day', day: 'Saturday', sems: ['VI', 'VIII'] },
  { date: '2027-05-09', title: 'Basava Jayanti', day: 'Sunday', sems: ['VI', 'VIII'] },
  { date: '2027-05-17', title: 'Bakrid', day: 'Monday', sems: ['VI', 'VIII'] },
  { date: '2027-06-16', title: 'Muharram', day: 'Wednesday', sems: ['VI', 'VIII'] }
];

HOLIDAYS_LIST.sort((a, b) => a.date.localeCompare(b.date));

const CAL_MONTHS = [
  { year: 2026, month: 7, label: 'Aug 26' },
  { year: 2026, month: 8, label: 'Sep 26' },
  { year: 2026, month: 9, label: 'Oct 26' },
  { year: 2026, month: 10, label: 'Nov 26' },
  { year: 2026, month: 11, label: 'Dec 26' },
  { year: 2027, month: 0, label: 'Jan 27' },
  { year: 2027, month: 1, label: 'Feb 27' },
  { year: 2027, month: 2, label: 'Mar 27' },
  { year: 2027, month: 3, label: 'Apr 27' },
  { year: 2027, month: 4, label: 'May 27' },
  { year: 2027, month: 5, label: 'Jun 27' },
  { year: 2027, month: 6, label: 'Jul 27' },
  { year: 2027, month: 7, label: 'Aug 27' }
];

let currentCalMonthIdx = 0;
let selectedCalSem = 'III';
let lastPostLwdState = null;

function resolveStudentCalSem() {
  const user = loadUser() || {};
  const mapSemNum = num => {
    if (num <= 1) return 'I';
    if (num === 6) return 'VI';
    if (num === 8) return 'VIII';
    if (num <= 3) return 'III';
    if (num <= 5) return 'V';
    return 'VII';
  };

  if (user.semNum) {
    const num = parseInt(user.semNum, 10) || 0;
    if (num > 0) return mapSemNum(num);
  }
  if (user.semester) {
    const num = parseInt(user.semester, 10) || 0;
    if (num > 0) return mapSemNum(num);
  }
  if (user.sem) {
    const romanMap = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
    const num = romanMap[String(user.sem).trim().toUpperCase()] || parseInt(user.sem, 10) || 0;
    if (num > 0) return mapSemNum(num);
  }

  const creds = loadCreds();
  const usn = user.usn || creds?.usn || '';
  if (usn) {
    const inferred = parseUsn(usn)?.oddSemRoman;
    if (inferred) return inferred;
  }
  return null;
}

function getLastWorkingDayForSem(semRoman) {
  if (!semRoman) return null;
  const lwdEvents = ACADEMIC_EVENTS.filter(
    ev => ev.sems.includes(semRoman) && /last working day/i.test(ev.title)
  );
  if (!lwdEvents.length) return null;
  return lwdEvents.reduce((latest, ev) => (ev.endDate > latest ? ev.endDate : latest), lwdEvents[0].endDate);
}

export function isPostLastWorkingDay() {
  const semRoman = resolveStudentCalSem();
  if (!semRoman) return false;
  const lwdDate = getLastWorkingDayForSem(semRoman);
  if (!lwdDate) return false;
  return getTodayISO() > lwdDate;
}

export function getDefaultHomeSection() {
  return isPostLastWorkingDay() ? 'notices' : 'timetable';
}

function syncTimetableVisibility(postLwd) {
  const panelTimetable = document.getElementById('panel-timetable');
  if (!panelTimetable) return;
  panelTimetable.hidden = postLwd;
  panelTimetable.style.display = postLwd ? 'none' : '';
  if (postLwd) {
    panelTimetable.classList.remove('active');
  }
}

function initHomePanelsForTerm() {
  const postLwd = isPostLastWorkingDay();
  const modeChanged = lastPostLwdState !== null && lastPostLwdState !== postLwd;
  lastPostLwdState = postLwd;

  syncTimetableVisibility(postLwd);

  if (postLwd) {
    if (modeChanged || currentHomeSection === 'timetable') {
      toggleHomeSection('notices', false);
    } else if (currentHomeSection === 'notices') {
      document.getElementById('panel-notices')?.classList.add('active');
      const noticesBtn = document.getElementById('btn-toggle-notices');
      noticesBtn?.classList.add('active');
      noticesBtn?.setAttribute('aria-selected', 'true');
      if (!noticesLoaded) fetchNotices(false);
    }
  } else {
    if (modeChanged) {
      toggleHomeSection('timetable', false);
    }
    initTimetable();
  }

  if (document.getElementById('panel-calendar')?.classList.contains('active')) {
    initAcademicCalendar();
  }
}

// ── Boot & Init ──
export function initDashboard() {
  if (!listenersAttached) {
    listenersAttached = true;
    window.addEventListener('touchstart', () => (isTouchDevice = true), { capture: true, passive: true });
    window.addEventListener('mousemove', e => {
      if (e.movementX !== 0 || e.movementY !== 0) isTouchDevice = false;
    }, { capture: true, passive: true });
  }

  const consent = localStorage.getItem(CONFIG.CONSENT_KEY);
  if (!consent) {
    initHomePanelsForTerm();
    const cm = document.getElementById('consent-modal');
    if (cm) {
      cm.classList.add('active');
      setTimeout(() => cm.classList.add('show'), 10);
    }
    return;
  }
  continueBoot();
}

function continueBoot() {
  initHomePanelsForTerm();

  const creds = loadCreds();
  if (!creds || !creds.usn) {
    const ob = document.getElementById('onboarding');
    if (ob) {
      ob.classList.add('active');
      setTimeout(() => document.getElementById('ob-usn')?.focus(), 150);
    }
  }

  if (obListenersAttached) return;
  obListenersAttached = true;

  const obUsn = document.getElementById('ob-usn');
  if (obUsn) {
    obUsn.addEventListener('input', function () {
      this.value = this.value.toUpperCase();
    });
  }

  const obDob = document.getElementById('ob-dob');
  if (obDob) {
    let prevDobValue = obDob.value || '';
    obDob.addEventListener('input', function (e) {
      const isDeleting = e.inputType
        ? e.inputType.startsWith('delete')
        : this.value.length < prevDobValue.length;
      const v = this.value.replace(/\D/g, '').slice(0, 8);
      if (v.length > 4) {
        this.value = v.slice(0, 2) + '/' + v.slice(2, 4) + '/' + v.slice(4);
      } else if (v.length === 4) {
        this.value = isDeleting
          ? v.slice(0, 2) + '/' + v.slice(2, 4)
          : v.slice(0, 2) + '/' + v.slice(2, 4) + '/';
      } else if (v.length > 2) {
        this.value = v.slice(0, 2) + '/' + v.slice(2);
      } else if (v.length === 2) {
        this.value = isDeleting ? v : v + '/';
      } else {
        this.value = v;
      }
      prevDobValue = this.value;
    });
  }

  // Prevent keyboard from scrolling the page during onboarding
  document.querySelectorAll('#onboarding input').forEach(inp => {
    inp.addEventListener('focus', () => {
      setTimeout(() => window.scrollTo(0, 0), 50);
    });
  });

  // Enter key navigation on desktop
  const obCard = document.querySelector('.ob-card');
  if (obCard) {
    obCard.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        if (isVerifying) {
          e.preventDefault();
          return;
        }
        const activeId = document.activeElement ? document.activeElement.id : '';
        if (obStep === 0 && activeId === 'ob-usn') {
          e.preventDefault();
          obNext();
        } else if (obStep === 1 && activeId === 'ob-dob') {
          e.preventDefault();
          obNext();
        } else if (obStep === 2 && activeId === 'ob-code') {
          e.preventDefault();
          obNext();
        } else if (obStep === 3 && (activeId === 'ob-moodle-email' || activeId === 'ob-moodle-pass')) {
          e.preventDefault();
          obFinish(true);
        }
      }
    });
  }
}

export function checkCmScroll() {
  const content = document.getElementById('cm-content');
  const btn = document.getElementById('cm-accept-btn');
  if (!content || !btn) return;
  if (content.scrollTop + content.clientHeight >= content.scrollHeight - 5) {
    btn.disabled = false;
    btn.textContent = 'I Understand and Agree';
  }
}

export function acceptConsent() {
  let photoConsent = 'yes';
  const r = document.querySelector('input[name="photo_consent"]:checked');
  if (r) photoConsent = r.value;
  localStorage.setItem(CONFIG.PHOTO_CONSENT_KEY, photoConsent);
  localStorage.setItem(CONFIG.CONSENT_KEY, 'true');

  const cm = document.getElementById('consent-modal');
  if (cm) {
    cm.classList.remove('show');
    setTimeout(() => {
      cm.classList.remove('active');
      continueBoot();
    }, 300);
  }
}

// ── Onboarding Multi-Step ──
export function obShow(idx) {
  document.querySelectorAll('.ob-step').forEach((el, i) => {
    el.classList.toggle('active', i === idx);
  });
  document.getElementById('ob-back')?.classList.toggle('hide', idx === 0);
  obStep = idx;

  // Clear all step errors on navigation
  document.querySelectorAll('.ob-err').forEach(el => el.style.display = 'none');

  for (let i = 0; i < 4; i++) {
    const dot = document.getElementById('od-' + i);
    if (!dot) continue;
    dot.classList.remove('active', 'done');
    if (i === idx) dot.classList.add('active');
    else if (i < idx) dot.classList.add('done');
  }

  const fields = ['ob-usn', 'ob-dob', 'ob-code', 'ob-moodle-email'];
  setTimeout(() => document.getElementById(fields[idx])?.focus(), 100);
}

export function obBack() {
  if (isVerifying) return;
  if (obStep > 0) obShow(obStep - 1);
}

export async function obNext() {
  if (isVerifying) return;

  if (obStep === 0) {
    const usn = (document.getElementById('ob-usn')?.value || '').trim();
    const e = document.getElementById('ob-err-0');
    if (!usn) {
      if (e) {
        e.textContent = 'Please enter your USN';
        e.style.display = 'block';
      }
      return;
    }
    if (e) e.style.display = 'none';
    obShow(1);
  } else if (obStep === 1) {
    const d = (document.getElementById('ob-dob')?.value || '').trim();
    const e = document.getElementById('ob-err-1');
    if (d.length !== 10 || !d.includes('/') || d.split('/').length !== 3) {
      if (e) {
        e.textContent = 'Enter DD/MM/YYYY';
        e.style.display = 'block';
      }
      return;
    }
    const [dd, mm, yyyy] = d.split('/').map(Number);
    if (!dd || !mm || !yyyy || dd < 1 || dd > 31 || mm < 1 || mm > 12 || yyyy < 1970 || yyyy > 2030) {
      if (e) {
        e.textContent = 'Enter a valid date (DD/MM/YYYY)';
        e.style.display = 'block';
      }
      return;
    }
    if (e) e.style.display = 'none';
    obShow(2);
  } else if (obStep === 2) {
    const usn = (document.getElementById('ob-usn')?.value || '').trim().toUpperCase();
    const dob = (document.getElementById('ob-dob')?.value || '').trim();
    const idType = (document.getElementById('ob-idtype')?.value || '1').trim();
    const code = (document.getElementById('ob-code')?.value || '').trim();
    const e = document.getElementById('ob-err-2');

    if (!/^[0-9]{4}$/.test(code)) {
      if (e) {
        e.textContent = 'Enter exactly 4 digits';
        e.style.display = 'block';
      }
      return;
    }

    if (!usn) {
      obShow(0);
      return;
    }
    if (dob.length !== 10) {
      obShow(1);
      return;
    }

    const btn = document.getElementById('ob-btn-verify') || document.querySelector('#ob-2 .ob-btn');
    const backBtn = document.getElementById('ob-back');
    const codeInp = document.getElementById('ob-code');
    const originalBtnHtml = btn ? btn.innerHTML : 'Verify & Continue';

    isVerifying = true;
    if (e) e.style.display = 'none';
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<span class="ob-spinner"></span> Verifying...';
    }
    if (codeInp) codeInp.disabled = true;
    if (backBtn) backBtn.style.pointerEvents = 'none';

    try {
      // Ensure bot protection session token
      await ensureHumanSession();
      const sessionToken = getSessionToken();

      const res = await api.login({
        action: 'login',
        usn,
        dob,
        idType,
        code,
        sessionToken
      });

      if (!res || !res.student) {
        throw new Error(res?.error || 'Verification failed. Please check your details.');
      }

      // Store 7-day cryptographic identity token
      const token = res.identityToken || res.student?.identityToken;
      if (token) setIdentityToken(token);

      saveUserProfile(res.student, usn);

      try {
        sessionStorage.setItem(CONFIG.ATT_SESSION_KEY, JSON.stringify(res.student));
      } catch (err) {}
      saveRegisteredCourses(res.student);

      // Store verified credentials + portal cookies for session resume
      const creds = { usn, dob, idType, code };
      const existingCreds = loadCreds();
      if (existingCreds && existingCreds.moodleEmail && existingCreds.moodlePass) {
        creds.moodleEmail = existingCreds.moodleEmail;
        creds.moodlePass = existingCreds.moodlePass;
      }
      localStorage.setItem(CONFIG.CRED_KEY, JSON.stringify(creds));
      if (res.student.cookies) {
        savePortalCookies(res.student.cookies);
      }

      // If Moodle credentials already exist, finish onboarding; otherwise proceed to Step 3
      if (existingCreds && existingCreds.moodleEmail && existingCreds.moodlePass) {
        obFinish(false);
      } else {
        obShow(3);
      }
    } catch (err) {
      let errMsg = err.message || 'Verification failed. Please check your details.';
      if (errMsg.includes('Invalid USN') || errMsg.includes('Authentication failed') || errMsg.includes('401')) {
        errMsg = 'Invalid USN, Date of Birth, or Verification Code.';
      } else if (errMsg.includes('Verification failed. Please refresh') || errMsg.includes('403')) {
        errMsg = 'Security check failed. Please refresh the page and try again.';
      } else if (errMsg.includes('Cannot reach') || errMsg.includes('502') || errMsg.includes('503') || errMsg.includes('522') || errMsg.includes('524') || errMsg.includes('down') || errMsg.includes('unexpected_status')) {
        errMsg = 'Parents portal is currently down or unreachable. Please try again later.';
      } else if (errMsg.includes('Failed to fetch') || errMsg.includes('NetworkError') || errMsg.includes('Load failed')) {
        errMsg = 'Network error. Please check your connection and try again.';
      }
      if (e) {
        e.textContent = errMsg;
        e.style.display = 'block';
      }
    } finally {
      isVerifying = false;
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = originalBtnHtml;
      }
      if (codeInp) {
        codeInp.disabled = false;
        codeInp.focus();
      }
      if (backBtn) backBtn.style.pointerEvents = '';
    }
  }
}

export function toggleObDd() {
  const dd = document.getElementById('ob-idtype-dd');
  if (dd) dd.classList.toggle('open');
}

export function pickObIdType(val, label, el) {
  const inp = document.getElementById('ob-idtype');
  const lbl = document.getElementById('ob-idtype-label');
  if (inp) inp.value = val;
  if (lbl) lbl.textContent = label;
  document.querySelectorAll('.ob-dd-opt').forEach(opt => opt.classList.remove('selected'));
  if (el) el.classList.add('selected');
  const dd = document.getElementById('ob-idtype-dd');
  if (dd) dd.classList.remove('open');
}

export function obFinish(saveMoodle) {
  const creds = loadCreds() || {};

  if (saveMoodle) {
    const pfxRaw = (document.getElementById('ob-moodle-email')?.value || '').trim();
    const pfx = pfxRaw.split('@')[0];
    const pw = document.getElementById('ob-moodle-pass')?.value || '';
    if (pfx && pw) {
      creds.moodleEmail = pfx + '@nie.ac.in';
      creds.moodlePass = pw;
      localStorage.setItem(CONFIG.CRED_KEY, JSON.stringify(creds));
    }
  }

  document.getElementById('onboarding')?.classList.remove('active');
  initHomePanelsForTerm();
}

// ── Calendar Carousel ──
export function initAcademicCalendar() {
  const resolvedSem = resolveStudentCalSem();
  if (resolvedSem) selectedCalSem = resolvedSem;

  const ddEl = document.getElementById('cal-sem-dropdown');
  if (ddEl) ddEl.style.display = 'block';

  syncCalSemDropdownUI();

  const now = new Date();
  const yr = now.getFullYear();
  const mo = now.getMonth();
  for (let i = 0; i < CAL_MONTHS.length; i++) {
    if (CAL_MONTHS[i].year === yr && CAL_MONTHS[i].month === mo) {
      currentCalMonthIdx = i;
      break;
    }
  }

  renderCalMonth();
  renderCalHolidays();
  renderCalEvents();
  updateCalendarLayout();
}

export function updateCalendarLayout() {
  const carousel = document.getElementById('calendar-carousel');
  const actionBar = document.querySelector('.dash-action-bar');
  if (!carousel || !actionBar) return;

  const btnWidth = actionBar.clientWidth;
  if (!btnWidth) return;

  // When the 3 calendar cards have greater cumulative width than the three buttons
  // (requires ~930px for 3-column layout without clipping/overflow),
  // show the mobile view styled calendar to eliminate horizontal overflow.
  if (btnWidth < 930) {
    carousel.classList.add('force-mobile-cal');
  } else {
    carousel.classList.remove('force-mobile-cal');
    if (carousel.scrollWidth > btnWidth + 4) {
      carousel.classList.add('force-mobile-cal');
    }
  }
}

export function syncCalSemDropdownUI() {
  const lblEl = document.getElementById('cal-sem-trigger-label');
  if (lblEl) lblEl.textContent = 'Sem ' + selectedCalSem;
  document.querySelectorAll('#cal-sem-menu .sem-option').forEach(opt => {
    opt.classList.toggle('active', opt.textContent.trim() === 'Sem ' + selectedCalSem);
  });
}

export function toggleCalSemDropdown() {
  const dd = document.getElementById('cal-sem-dropdown');
  if (dd) dd.classList.toggle('open');
}

export function closeCalSemDropdown() {
  const dd = document.getElementById('cal-sem-dropdown');
  if (dd) dd.classList.remove('open');
}

export function pickCalSem(sem) {
  hideCalPopover();
  selectedCalSem = sem;
  syncCalSemDropdownUI();
  closeCalSemDropdown();
  renderCalMonth();
  renderCalHolidays();
  renderCalEvents();
}

export function prevCalMonth() {
  if (currentCalMonthIdx > 0) {
    hideCalPopover();
    currentCalMonthIdx--;
    renderCalMonth();
  }
}

export function nextCalMonth() {
  if (currentCalMonthIdx < CAL_MONTHS.length - 1) {
    hideCalPopover();
    currentCalMonthIdx++;
    renderCalMonth();
  }
}

function getEventsForDate(dateStr) {
  const results = [];
  ACADEMIC_EVENTS.forEach(ev => {
    if (ev.sems.includes(selectedCalSem) && dateStr >= ev.startDate && dateStr <= ev.endDate) {
      results.push(ev);
    }
  });
  HOLIDAYS_LIST.forEach(hol => {
    if ((!hol.sems || hol.sems.includes(selectedCalSem)) && hol.date === dateStr) {
      results.push({ title: hol.title + ' (Holiday)', isExam: false, isHoliday: true });
    }
  });
  return results;
}

export function renderCalMonth() {
  const mObj = CAL_MONTHS[currentCalMonthIdx];
  const labelEl = document.getElementById('cal-month-label');
  const prevBtn = document.getElementById('cal-prev-btn');
  const nextBtn = document.getElementById('cal-next-btn');

  if (labelEl) labelEl.textContent = mObj.label;
  if (prevBtn) prevBtn.disabled = currentCalMonthIdx === 0;
  if (nextBtn) nextBtn.disabled = currentCalMonthIdx === CAL_MONTHS.length - 1;

  const grid = document.getElementById('cal-grid-body');
  if (!grid) return;
  grid.innerHTML = '';

  const firstDayIndex = new Date(mObj.year, mObj.month, 1).getDay();
  const daysInMonth = new Date(mObj.year, mObj.month + 1, 0).getDate();
  const prevMonthDays = new Date(mObj.year, mObj.month, 0).getDate();

  const todayISO = getTodayISO();
  const frag = document.createDocumentFragment();

  for (let p = 0; p < firstDayIndex; p++) {
    const prevDayNum = prevMonthDays - firstDayIndex + 1 + p;
    const pCell = document.createElement('div');
    pCell.className = 'cal-day-cell other-month past';
    pCell.textContent = prevDayNum;
    frag.appendChild(pCell);
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dayStr = String(d).padStart(2, '0');
    const monthStr = String(mObj.month + 1).padStart(2, '0');
    const dateStr = `${mObj.year}-${monthStr}-${dayStr}`;

    const cell = document.createElement('div');
    cell.className = 'cal-day-cell';
    cell.textContent = d;

    if (dateStr < todayISO) cell.classList.add('past');
    if (dateStr === todayISO) cell.classList.add('today');

    const evs = getEventsForDate(dateStr);
    if (evs.length > 0) {
      cell.classList.add('has-event');
      if (evs.some(e => e.isExam)) cell.classList.add('has-exam');
      else if (evs.some(e => e.isHoliday)) cell.classList.add('has-holiday');

      const dot = document.createElement('div');
      dot.className = 'cal-day-dot';
      cell.appendChild(dot);
    }

    cell.onmouseenter = () => {
      if (isTouchDevice) return;
      document.querySelectorAll('.cal-day-cell').forEach(c => c.classList.remove('selected'));
      cell.classList.add('selected');
      if (evs.length > 0) showCalPopover(cell, dateStr, evs);
    };
    cell.onmouseleave = () => {
      if (isTouchDevice) return;
      cell.classList.remove('selected');
      hideCalPopover();
    };
    cell.onclick = e => {
      e.stopPropagation();
      const wasSelected = cell.classList.contains('selected');
      const popEl = document.getElementById('cal-popover');
      const isPopShowing = popEl && popEl.classList.contains('show');
      document.querySelectorAll('.cal-day-cell').forEach(c => c.classList.remove('selected'));
      if (wasSelected && isPopShowing) {
        hideCalPopover();
      } else {
        cell.classList.add('selected');
        if (evs.length > 0) showCalPopover(cell, dateStr, evs);
        else hideCalPopover();
      }
    };

    frag.appendChild(cell);
  }

  const totalDaysSoFar = firstDayIndex + daysInMonth;
  const rowCount = Math.ceil(totalDaysSoFar / 7);
  const trailingCells = rowCount * 7 - totalDaysSoFar;
  for (let n = 1; n <= trailingCells; n++) {
    const nCell = document.createElement('div');
    nCell.className = 'cal-day-cell other-month';
    nCell.textContent = n;
    frag.appendChild(nCell);
  }

  grid.appendChild(frag);
}

function showCalPopover(targetEl, dateStr, eventList) {
  const pop = document.getElementById('cal-popover');
  const dateEl = document.getElementById('cal-popover-date');
  const bodyEl = document.getElementById('cal-popover-body');
  if (!pop || !dateEl || !bodyEl) return;

  const parts = dateStr.split('-');
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  dateEl.textContent = d.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short' });

  bodyEl.innerHTML = '';
  eventList.forEach(ev => {
    const item = document.createElement('div');
    item.className = 'cal-popover-item';
    if (ev.isExam) item.classList.add('exam');
    else if (ev.isHoliday) item.classList.add('holiday');
    item.textContent = '• ' + ev.title;
    bodyEl.appendChild(item);
  });

  const rect = targetEl.getBoundingClientRect();
  const popWidth = 220;
  let left = rect.left + rect.width / 2 - popWidth / 2;
  const top = rect.top - 10;

  if (left < 10) left = 10;
  if (left + popWidth > window.innerWidth - 10) left = window.innerWidth - popWidth - 10;

  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  pop.classList.remove('show');
  void pop.offsetWidth;
  pop.classList.add('show');
}

export function hideCalPopover() {
  const pop = document.getElementById('cal-popover');
  if (pop) pop.classList.remove('show');
  document.querySelectorAll('.cal-day-cell.selected').forEach(c => c.classList.remove('selected'));
}

function renderCalHolidays() {
  const list = document.getElementById('cal-holidays-list');
  if (!list) return;
  list.innerHTML = '';

  const todayISO = getTodayISO();
  let firstUpcomingEl = null;

  const semHolidays = HOLIDAYS_LIST.filter(h => !h.sems || h.sems.includes(selectedCalSem));
  const frag = document.createDocumentFragment();

  semHolidays.forEach(h => {
    const item = document.createElement('div');
    item.className = 'cal-item';
    const isPast = h.date < todayISO;
    if (isPast) {
      item.classList.add('past');
    } else if (!firstUpcomingEl) {
      firstUpcomingEl = item;
    }

    const parts = h.date.split('-');
    const d = new Date(parts[0], parts[1] - 1, parts[2]);
    const monthName = d.toLocaleString('en-US', { month: 'short' });
    const shortDay = h.day.slice(0, 3);
    const dateLabel = `${parseInt(parts[2], 10)} ${monthName} (${shortDay})`;

    item.innerHTML = `
      <div class="cal-item-title">${h.title}</div>
      <div class="cal-item-date-right">${dateLabel}</div>`;
    frag.appendChild(item);
  });

  list.appendChild(frag);

  if (firstUpcomingEl) {
    setTimeout(() => {
      const offset = firstUpcomingEl.offsetTop || (firstUpcomingEl.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop);
      list.scrollTop = Math.max(0, offset);
    }, 50);
  }
}

function formatDateRange(start, end) {
  if (start === end) {
    const p = start.split('-');
    const d = new Date(p[0], p[1] - 1, p[2]);
    return `${parseInt(p[2], 10)} ${d.toLocaleString('en-US', { month: 'short' })}`;
  }
  const p1 = start.split('-');
  const p2 = end.split('-');
  const d1 = new Date(p1[0], p1[1] - 1, p1[2]);
  const d2 = new Date(p2[0], p2[1] - 1, p2[2]);
  if (p1[1] === p2[1]) {
    return `${parseInt(p1[2], 10)}–${parseInt(p2[2], 10)} ${d1.toLocaleString('en-US', { month: 'short' })}`;
  }
  return `${parseInt(p1[2], 10)} ${d1.toLocaleString('en-US', { month: 'short' })} – ${parseInt(p2[2], 10)} ${d2.toLocaleString('en-US', { month: 'short' })}`;
}

function renderCalEvents() {
  const list = document.getElementById('cal-events-list');
  if (!list) return;
  list.innerHTML = '';

  const todayISO = getTodayISO();
  const semEvents = ACADEMIC_EVENTS.filter(ev => ev.sems.includes(selectedCalSem));
  let firstUpcomingEl = null;
  const frag = document.createDocumentFragment();

  semEvents.forEach(ev => {
    const item = document.createElement('div');
    item.className = 'cal-item';
    if (ev.isExam) item.classList.add('is-exam');
    const isPast = ev.endDate < todayISO;
    if (isPast) {
      item.classList.add('past');
    } else if (!firstUpcomingEl) {
      firstUpcomingEl = item;
    }

    item.innerHTML = `
      <div class="cal-item-title">${ev.title}</div>
      <div class="cal-item-date-right">${formatDateRange(ev.startDate, ev.endDate)}</div>`;
    frag.appendChild(item);
  });

  list.appendChild(frag);

  if (firstUpcomingEl) {
    setTimeout(() => {
      const offset = firstUpcomingEl.offsetTop || (firstUpcomingEl.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop);
      list.scrollTop = Math.max(0, offset);
    }, 50);
  }
}

// ═══════════════════════════════════════════════════════════════
//  DYNAMIC HOME SECTIONS & TIMETABLE
// ═══════════════════════════════════════════════════════════════

let currentHomeSection = 'timetable';
let currentTtDay = 'monday';
let currentTimetableData = null;
let currentTimetableIsPending = false;
let selectedTtFile = null;

const DAYS_OF_WEEK = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];


export function toggleHomeSection(section, push = true) {
  hideCalPopover();
  const sections = ['calendar', 'notices', 'syllabus'];
  const panelTimetable = document.getElementById('panel-timetable');
  const postLwd = isPostLastWorkingDay();
  const defaultSection = postLwd ? 'notices' : 'timetable';

  syncTimetableVisibility(postLwd);

  // Never allow switching to timetable once past last working day
  const targetSection = (!section || section === 'default' || (postLwd && section === 'timetable'))
    ? defaultSection
    : section;

  // If already active or explicitly returning to default section, toggle back to default
  if (currentHomeSection === targetSection || targetSection === defaultSection) {
    const wasOther = currentHomeSection !== defaultSection;
    currentHomeSection = defaultSection;

    if (postLwd) {
      panelTimetable?.classList.remove('active');
      sections.forEach(s => {
        const isActive = s === 'notices';
        const btn = document.getElementById(`btn-toggle-${s}`);
        if (btn) {
          btn.classList.toggle('active', isActive);
          btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
          if (!isActive) btn.blur();
        }
        document.getElementById(`panel-${s}`)?.classList.toggle('active', isActive);
      });
      if (!noticesLoaded) fetchNotices(false);
    } else {
      sections.forEach(s => {
        const btn = document.getElementById(`btn-toggle-${s}`);
        if (btn) { btn.classList.remove('active'); btn.setAttribute('aria-selected', 'false'); btn.blur(); }
        document.getElementById(`panel-${s}`)?.classList.remove('active');
      });
      panelTimetable?.classList.add('active');
      resetTtToToday();
    }

    if (push && wasOther && history.state?.modal === 'home-section') {
      history.back();
    }
    return;
  }

  // Activate selected section
  currentHomeSection = targetSection;
  if (push && history.state?.modal !== 'home-section') {
    history.pushState({ modal: 'home-section', section: targetSection, route: 'dashboard' }, '', window.location.href);
  }
  panelTimetable?.classList.remove('active');
  sections.forEach(s => {
    const btn = document.getElementById(`btn-toggle-${s}`);
    const isActive = s === targetSection;
    btn?.classList.toggle('active', isActive);
    btn?.setAttribute('aria-selected', isActive ? 'true' : 'false');
    document.getElementById(`panel-${s}`)?.classList.toggle('active', isActive);
  });

  if (targetSection === 'calendar') {
    initAcademicCalendar();
    requestAnimationFrame(() => updateCalendarLayout());
  } else if (targetSection === 'notices') {
    if (!noticesLoaded) fetchNotices(false);
  } else if (targetSection === 'syllabus') {
    fetchDepartmentData(false);
  }
}

export function getRegisteredCourseCodes() {
  try {
    const cached = JSON.parse(localStorage.getItem('nie_registered_courses') || '[]');
    if (Array.isArray(cached) && cached.length) {
      return cached.map(c => {
        if (typeof c === 'string') return c.toUpperCase().trim();
        return (c?.code || '').toUpperCase().trim();
      }).filter(Boolean);
    }
  } catch (e) {}

  try {
    const session = JSON.parse(sessionStorage.getItem('nie_att_session') || '{}');
    const courses = saveRegisteredCourses(session);
    if (courses.length) {
      return courses.map(c => c.code);
    }
  } catch (e) {}

  return [];
}

// Standard NIE period slots with fixed Break timings
const SCHEDULE_PAIRS = [
  {
    pA: { startMin: 540, endMin: 600, labelStart: '09:00', labelEnd: '10:00' },
    pB: { startMin: 600, endMin: 660, labelStart: '10:00', labelEnd: '11:00' }
  },
  { break: true },
  {
    pA: { startMin: 690, endMin: 750, labelStart: '11:30', labelEnd: '12:30' },
    pB: { startMin: 750, endMin: 810, labelStart: '12:30', labelEnd: '01:30' }
  },
  { break: true },
  {
    pA: { startMin: 870, endMin: 930, labelStart: '02:30', labelEnd: '03:30' },
    pB: { startMin: 930, endMin: 990, labelStart: '03:30', labelEnd: '04:30' }
  }
];

function parseTimeToMinutes(t) {
  if (!t) return -1;
  const parts = String(t).trim().split(':');
  let h = parseInt(parts[0], 10);
  let m = parts[1] ? parseInt(parts[1], 10) : 0;
  if (isNaN(h)) return -1;
  if (isNaN(m)) m = 0;
  // Convert 12h PM times (01:00 to 05:00) to 24h
  if (h >= 1 && h <= 5) h += 12;
  return h * 60 + m;
}

function cleanCourseCode(str) {
  return String(str || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function courseCodesMatch(codeA, codeB) {
  if (!codeA || !codeB) return false;
  const a = cleanCourseCode(codeA);
  const b = cleanCourseCode(codeB);
  if (!a || !b) return false;

  // Direct exact match
  if (a === b) return true;

  // Exact length required: no prefix/suffix variations allowed
  if (a.length !== b.length) return false;

  // Exact character match, where 'X' terms can be anything, other terms must match exactly
  for (let i = 0; i < a.length; i++) {
    const charA = a[i];
    const charB = b[i];
    if (charA === 'X' || charB === 'X') {
      continue; // X term can be anything
    }
    if (charA !== charB) {
      return false; // other terms must match exactly
    }
  }

  return true;
}

function matchesRegisteredCourse(candidateStr, regCodes) {
  if (!candidateStr) return false;
  if (!regCodes || !regCodes.length) return true; // allow fallback if no reg codes loaded yet
  const candNorm = cleanCourseCode(candidateStr);
  if (!candNorm) return false;
  return regCodes.some(rc => courseCodesMatch(candNorm, rc));
}

function getStudentTimetableParams() {
  const creds = loadCreds() || {};
  const user = loadUser() || {};
  const usn = creds.usn || user.usn || '';
  const parsedUsn = parseUsn(usn);

  let branch = user.branch || '';
  if (!branch && user.program) {
    const prog = user.program.toUpperCase();
    const pm = prog.match(/B\.E-([A-Z]{2,4})/);
    if (pm) branch = pm[1];
    else if (prog.includes('ELECTRICAL')) branch = 'EE';
    else if (prog.includes('ELECTRONICS') && prog.includes('COMMUNICATION')) branch = 'EC';
    else if (prog.includes('COMPUTER')) branch = 'CS';
    else if (prog.includes('INFORMATION')) branch = 'IS';
    else if (prog.includes('AI') || prog.includes('MACHINE LEARNING')) branch = 'CI';
    else if (prog.includes('MECHANICAL')) branch = 'ME';
    else if (prog.includes('CIVIL')) branch = 'CV';
  }
  if (!branch && parsedUsn?.branch) {
    branch = parsedUsn.branch;
  }

  let semester = user.semNum || user.semester || '';
  if (!semester && user.sem) {
    const roman = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8 };
    semester = roman[user.sem.toUpperCase()] || '';
  }
  if (!semester && parsedUsn?.oddSemRoman) {
    const roman = { I: 1, III: 3, V: 5, VII: 7 };
    semester = roman[parsedUsn.oddSemRoman] || 5;
  }

  let section = user.section || 'A';
  if ((!semester || !user.section) && user.program) {
    const semSecMatch = user.program.match(/SEM\s*0*(\d+),?\s*[A-Z]+\s+([A-Z])/i);
    if (semSecMatch) {
      if (!semester) semester = String(parseInt(semSecMatch[1], 10));
      if (!user.section) section = semSecMatch[2].toUpperCase();
    }
  }
  const batch = user.batch || parsedUsn?.batch || '';
  const finalBranch = (branch || 'CS').toUpperCase();

  return {
    branch: finalBranch,
    semester: parseInt(semester, 10) || 5,
    section: (section || 'A').toUpperCase(),
    batch: batch || ''
  };
}

export function cleanBatch(b) {
  if (!b) return '';
  return String(b).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function getBatchesFromString(str) {
  if (!str) return [];
  const found = [];
  const matches = String(str).matchAll(/(?:^|[^A-Z0-9])([A-Z][0-9])(?:[^A-Z0-9]|$)/gi);
  for (const m of matches) {
    if (m[1]) found.push(m[1].toUpperCase());
  }
  if (found.length === 0) {
    const clean = cleanBatch(str);
    if (clean && clean !== 'ALL' && clean !== 'ALLBATCHES') found.push(clean);
  }
  return found;
}

export function batchMatches(slotBatchStr, targetBatch) {
  if (!slotBatchStr || !targetBatch) return false;
  const cleanTarget = cleanBatch(targetBatch);
  if (cleanTarget === 'ALL' || cleanTarget === 'ALLBATCHES') return true;
  const batches = getBatchesFromString(slotBatchStr);
  return batches.includes(cleanTarget);
}

function findBatchSetIndex(batchValue, batchSets) {
  if (!batchValue || !Array.isArray(batchSets)) return -1;
  const clean = cleanBatch(batchValue);
  if (!clean) return -1;
  for (let i = 0; i < batchSets.length; i++) {
    if (batchSets[i].some(b => cleanBatch(b) === clean)) return i;
  }
  return -1;
}

function getBatchSelections(timetable) {
  const batchSets = timetable?.batchSets || [];
  const selections = {};
  batchSets.forEach((set, idx) => {
    const saved = localStorage.getItem('nie_batch_' + idx);
    if (saved) {
      const clean = cleanBatch(saved);
      if (set.some(b => cleanBatch(b) === clean)) {
        selections[idx] = clean;
      }
    }
  });
  return selections;
}

export function toggleSlotBatchDropdown(triggerEl, event) {
  if (event) event.stopPropagation();
  const dropdown = triggerEl.closest('.sem-dropdown');
  if (!dropdown) return;
  const wasOpen = dropdown.classList.contains('open');
  // Close any other open slot batch dropdowns first
  document.querySelectorAll('.tt-slot-batch-dropdown.open').forEach(d => d.classList.remove('open'));
  if (!wasOpen) {
    dropdown.classList.add('open');
  }
}

export function closeSlotBatchDropdown(backdropEl, event) {
  if (event) event.stopPropagation();
  const dropdown = backdropEl ? backdropEl.closest('.sem-dropdown') : null;
  if (dropdown) dropdown.classList.remove('open');
  else document.querySelectorAll('.tt-slot-batch-dropdown.open').forEach(d => d.classList.remove('open'));
}

export function pickSlotBatch(batchSetIdx, value, event) {
  if (event) event.stopPropagation();
  const clean = cleanBatch(value);
  if (clean) localStorage.setItem('nie_batch_' + batchSetIdx, clean);
  closeSlotBatchDropdown();
  if (currentTimetableData) {
    renderTodaySchedule(currentTimetableData, currentTtDay);
  }
}


export function resetTtToToday() {
  const days = DAYS_OF_WEEK;
  const now = new Date();
  const todayIdx = now.getDay();
  currentTtDay = todayIdx === 0 ? 'monday' : days[todayIdx];
  updateTtDayNavUI();
  if (currentTimetableData) {
    renderTodaySchedule(currentTimetableData, currentTtDay);
  }
}

const TIMETABLE_CACHE_TTL = 7 * 24 * 60 * 60 * 1000; // 7 days in ms

function getCachedTimetable(cacheKey, { allowStale = false } = {}) {
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed) return null;

    // Envelope format with cachedAt timestamp
    if (parsed.data && parsed.cachedAt) {
      const isFresh = (Date.now() - parsed.cachedAt) < TIMETABLE_CACHE_TTL;
      return (isFresh || allowStale) ? parsed.data : null;
    }

    // Legacy format: raw timetable object stored directly
    if (parsed.schedule) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify({ data: parsed, cachedAt: Date.now() }));
      } catch (e) {}
      return parsed;
    }
  } catch (e) {}
  return null;
}

async function fetchAndApplyTimetable(params, { forceRefresh = false } = {}) {
  const cacheKey = `nie_tt_cache_${params.branch}_${params.semester}_${params.section}`;
  try {
    const fetchParams = forceRefresh ? { ...params, forceRefresh } : params;
    const data = await api.getTimetable(fetchParams);
    if (data && data.schedule) {
      currentTimetableData = data;
      currentTimetableIsPending = false;
      try {
        localStorage.setItem(cacheKey, JSON.stringify({
          data,
          cachedAt: Date.now()
        }));
      } catch (e) {}
      renderTodaySchedule(currentTimetableData, currentTtDay);
    } else if (data && data.pending) {
      currentTimetableIsPending = true;
      currentTimetableData = null;
      try { localStorage.removeItem(cacheKey); } catch (e) {}
      showPendingTimetable();
    } else {
      currentTimetableIsPending = false;
      try { localStorage.removeItem(cacheKey); } catch (e) {}
      currentTimetableData = null;
      showEmptyTimetable();
    }
  } catch (err) {
    // On auth errors (expired token), fall back to any cached data (even stale)
    const isAuthError = /40[13]/.test(err.message);
    const staleData = isAuthError ? getCachedTimetable(cacheKey, { allowStale: true }) : null;
    if (staleData && staleData.schedule) {
      currentTimetableData = staleData;
      currentTimetableIsPending = false;
      renderTodaySchedule(currentTimetableData, currentTtDay);
    } else if (!currentTimetableData) {
      showEmptyTimetable();
    }
  }
}

export async function initTimetable() {
  if (isPostLastWorkingDay()) {
    syncTimetableVisibility(true);
    return;
  }

  const heading = document.getElementById('tt-day-heading');
  if (heading) heading.textContent = "Schedule";

  const days = DAYS_OF_WEEK;
  const now = new Date();
  const todayIdx = now.getDay();
  currentTtDay = todayIdx === 0 ? 'monday' : days[todayIdx];

  updateTtDayNavUI();

  getRegisteredCourseCodes();

  const params = getStudentTimetableParams();

  // 1. Check localstorage cache (7-day TTL)
  const cacheKey = `nie_tt_cache_${params.branch}_${params.semester}_${params.section}`;
  const cachedData = getCachedTimetable(cacheKey);

  if (cachedData && cachedData.schedule) {
    currentTimetableData = cachedData;
    currentTimetableIsPending = false;
    renderTodaySchedule(currentTimetableData, currentTtDay);
    // Fresh cache exists (< 7 days) — do NOT refetch from server on page visit!
    return;
  }

  // 2. Only fetch from server when no valid cache or cache expired (> 7 days)
  await fetchAndApplyTimetable(params);
}

export async function refreshTimetable(force = true) {
  if (isPostLastWorkingDay()) {
    syncTimetableVisibility(true);
    return;
  }

  const icon = document.getElementById('tt-refresh-icon');
  const btn = document.getElementById('btn-tt-refresh');
  if (icon) icon.classList.add('spin');
  if (btn) btn.disabled = true;

  getRegisteredCourseCodes();
  const params = getStudentTimetableParams();

  try {
    await fetchAndApplyTimetable(params, { forceRefresh: force });
  } finally {
    if (icon) icon.classList.remove('spin');
    if (btn) btn.disabled = false;
  }
}

export function selectTtDay(dayName) {
  currentTtDay = dayName;
  updateTtDayNavUI();
  if (currentTimetableData) {
    renderTodaySchedule(currentTimetableData, currentTtDay);
  }
}

function updateTtDayNavUI() {
  const days = DAYS_OF_WEEK;
  const todayDayName = days[new Date().getDay()];

  document.querySelectorAll('.tt-day-chip').forEach(btn => {
    const day = btn.getAttribute('data-day');
    btn.classList.toggle('active', day === currentTtDay);
    btn.classList.toggle('is-today', day === todayDayName);
  });
}

function resolveClassForPeriod(slotDef, rawDaySchedule, regCodes, batchSelections, timetable) {
  let matchedClass = null;
  const batchSets = timetable?.batchSets || [];

  for (const s of rawDaySchedule) {
    if (!s || s.type === 'break' || s.isBreak || s.type === 'free') continue;
    const codeClean = (s.code || '').trim().toLowerCase();
    const nameClean = (s.name || s.title || '').trim().toLowerCase();
    if (codeClean === 'free' || codeClean === 'nil' || codeClean === '-' || codeClean === 'na' || codeClean === 'no class') continue;
    if (nameClean === 'free' || nameClean === 'free period' || nameClean === 'no class' || nameClean === 'nil') continue;
    if (!codeClean && !nameClean && (!s.options || s.options.length === 0)) continue;

    const sStart = parseTimeToMinutes(s.start);
    const sEnd = parseTimeToMinutes(s.end);
    if (sStart < 0 || sEnd < 0) continue;
    if (sStart >= 990) continue;

    if (sStart < slotDef.endMin && sEnd > slotDef.startMin) {

      // 1. Structured options
      if (s.options && Array.isArray(s.options) && s.options.length > 0) {
        const batchOpts = s.options.filter(opt => opt.batch);
        const nonBatchOpts = s.options.filter(opt => !opt.batch);

        if (batchOpts.length > 0) {
          const bsIdx = findBatchSetIndex(batchOpts[0].batch, batchSets);
          const selectedForSet = bsIdx >= 0 ? (batchSelections[bsIdx] || '') : '';
          const dropdownBatches = bsIdx >= 0 ? batchSets[bsIdx].map(b => cleanBatch(b)) : [];

          if (selectedForSet) {
            const matched = batchOpts.find(opt => batchMatches(opt.batch, selectedForSet));
            if (matched) {
              matchedClass = {
                code: matched.code || '',
                name: matched.name || s.name || '',
                isLab: s.type === 'lab' || matched.type === 'lab',
                rawSlot: s,
                batchSetIdx: bsIdx,
                batchOptions: dropdownBatches,
                selectedBatchValue: selectedForSet
              };
              break;
            } else if (nonBatchOpts.length > 0 && regCodes.length > 0) {
              const electiveMatch = nonBatchOpts.find(opt => matchesRegisteredCourse(opt.code, regCodes));
              if (electiveMatch) {
                matchedClass = {
                  code: electiveMatch.code,
                  name: electiveMatch.name || s.name || '',
                  isLab: s.type === 'lab' || electiveMatch.type === 'lab',
                  rawSlot: s,
                  batchSetIdx: bsIdx,
                  batchOptions: dropdownBatches,
                  selectedBatchValue: selectedForSet
                };
                break;
              }
            }
            continue;
          }

          matchedClass = {
            code: s.options.map(o => o.code).filter(Boolean).join(' / '),
            name: s.name || 'Lab',
            isLab: true,
            rawSlot: s,
            batchSetIdx: bsIdx,
            batchOptions: dropdownBatches,
            selectedBatchValue: ''
          };
          break;
        }

        // Pure elective options (no batch)
        if (regCodes.length > 0) {
          const matchedOpt = s.options.find(opt => matchesRegisteredCourse(opt.code, regCodes));
          if (matchedOpt) {
            matchedClass = {
              code: matchedOpt.code,
              batch: s.batch || '',
              isLab: s.type === 'lab' || matchedOpt.type === 'lab',
              name: matchedOpt.name || s.name || '',
              rawSlot: s
            };
            break;
          }
          continue;
        }

        matchedClass = {
          code: s.options.map(o => o.code).filter(Boolean).join(' / '),
          batch: s.batch || '',
          isLab: s.type === 'lab',
          name: s.name || '',
          rawSlot: s
        };
        break;
      }

      // 2. Code with multiple parts (/ or newline)
      const rawCode = s.code || '';
      const parts = rawCode.includes('\n') ? rawCode.split('\n') : (rawCode.includes('/') ? rawCode.split('/') : null);
      if (parts && parts.length > 1) {
        if (regCodes.length > 0) {
          const matchedPart = parts.find(p => matchesRegisteredCourse(p, regCodes));
          if (matchedPart) {
            const m = matchedPart.match(/^([A-Z0-9]+)\s*(?:\(([^)]+)\))?/i);
            matchedClass = {
              code: m ? m[1] : matchedPart.trim(),
              batch: s.batch || '',
              isLab: s.type === 'lab',
              name: s.name || '',
              rawSlot: s
            };
            break;
          }
          continue;
        }
        matchedClass = {
          code: s.code,
          batch: s.batch || '',
          isLab: s.type === 'lab',
          name: s.name || '',
          rawSlot: s
        };
        break;
      }

      // 3. Single course slot
      if (s.batch) {
        const bsIdx = findBatchSetIndex(s.batch, batchSets);
        const selectedForSet = bsIdx >= 0 ? (batchSelections[bsIdx] || '') : '';
        if (selectedForSet && !batchMatches(s.batch, selectedForSet)) {
          continue;
        }
      }

      if (regCodes.length === 0 || matchesRegisteredCourse(s.code, regCodes)) {
        matchedClass = {
          code: s.code,
          batch: s.batch || '',
          isLab: s.type === 'lab' || (s.code || '').toLowerCase().includes('lab'),
          name: s.name || '',
          rawSlot: s
        };
        break;
      }
    }
  }

  // Resolve subject name
  if (matchedClass && !matchedClass.name && timetable?.subjects && Array.isArray(timetable.subjects)) {
    const code = (matchedClass.code || '').trim();
    if (code && !code.includes('/')) {
      const sub = timetable.subjects.find(item => courseCodesMatch(item.code, code));
      if (sub) {
        matchedClass.name = sub.name || sub.title || '';
      }
    }
  }

  return matchedClass;
}

function resolveSubjectName(matchedClass, timetable) {
  let name = matchedClass.name || '';
  if (!name && timetable?.subjects && Array.isArray(timetable.subjects)) {
    if (matchedClass.code && matchedClass.code.includes('/')) {
      name = matchedClass.isLab ? 'Lab' : 'Elective Options';
    } else {
      const primaryCode = (matchedClass.code || '').trim();
      const sub = timetable.subjects.find(item => courseCodesMatch(item.code, primaryCode));
      if (sub) name = sub.name || sub.title || '';
    }
  }
  return name || (matchedClass.isLab ? 'Lab' : (matchedClass.code || 'Class'));
}

function renderSlotHtml({ startLabel, endLabel, startMin, endMin, matchedClass, isViewingToday, nowMinutes, timetable, is2hr }) {
  const isNow = isViewingToday && (nowMinutes >= startMin && nowMinutes < endMin);

  if (!matchedClass || (!matchedClass.code && !matchedClass.name)) {
    return `
      <div class="tt-slot is-empty ${isNow ? 'is-now' : ''}">
        <div class="tt-slot-time">
          <div class="tt-time-start">${startLabel}</div>
          <div class="tt-time-end">${endLabel}</div>
        </div>
        <div class="tt-slot-divider">${isNow ? '<span class="tt-now-dot"></span>' : ''}</div>
        <div class="tt-slot-content">
          <div class="tt-slot-empty-label">No class scheduled</div>
        </div>
      </div>
    `;
  }

  const subjectName = resolveSubjectName(matchedClass, timetable);
  const cleanName = subjectName.replace(/\s*\([A-Z0-9\s-]{2,10}\)\s*$/i, '').trim();

  let batchDropdownHtml = '';
  if (matchedClass.batchOptions && matchedClass.batchOptions.length > 0 && matchedClass.batchSetIdx >= 0) {
    const currentVal = matchedClass.selectedBatchValue;
    const triggerLabel = currentVal ? (currentVal.toLowerCase().startsWith('batch') ? currentVal : 'Batch ' + currentVal) : 'Batch';
    
    batchDropdownHtml = `
      <div class="sem-dropdown tt-slot-batch-dropdown">
        <div class="sem-backdrop" onclick="closeSlotBatchDropdown(this, event)"></div>
        <div class="sem-trigger" onclick="toggleSlotBatchDropdown(this, event)">
          <span class="sem-trigger-label">${escHtml(triggerLabel)}</span>
          <span class="sem-trigger-chevron">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
          </span>
        </div>
        <div class="sem-menu">
          ${matchedClass.batchOptions.map(b => {
            const isSelected = cleanBatch(b) === cleanBatch(currentVal);
            const optLabel = b.toLowerCase().startsWith('batch') ? b : 'Batch ' + b;
            return `<button type="button" class="sem-option ${isSelected ? 'active' : ''}" onclick="pickSlotBatch(${matchedClass.batchSetIdx}, '${escHtml(b)}', event)">${escHtml(optLabel)}</button>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  return `
    <div class="tt-slot ${is2hr ? 'is-2hr' : ''} ${isNow ? 'is-now' : ''}">
      <div class="tt-slot-time">
        <div class="tt-time-start">${startLabel}</div>
        <div class="tt-time-end">${endLabel}</div>
      </div>
      <div class="tt-slot-divider">${isNow ? '<span class="tt-now-dot"></span>' : ''}</div>
      <div class="tt-slot-content">
        <div class="tt-slot-title-row">
          <div class="tt-slot-title" title="${escHtml(subjectName)}">${escHtml(cleanName)}</div>
        </div>
        <div class="tt-slot-meta">
          ${matchedClass.code ? `<span class="tt-code-pill">${escHtml(matchedClass.code)}</span>` : ''}
        </div>
      </div>
      ${batchDropdownHtml ? `<div class="tt-slot-actions">${batchDropdownHtml}</div>` : ''}
    </div>
  `;
}

export function renderTodaySchedule(timetable, dayName = currentTtDay) {
  const container = document.getElementById('tt-schedule-body');
  const heading = document.getElementById('tt-day-heading');
  const editBtn = document.getElementById('btn-tt-edit');
  if (editBtn) editBtn.style.display = 'inline-flex';

  if (!container) return;

  if (heading) {
    heading.textContent = "Schedule";
  }

  const now = new Date();
  const isViewingToday = (dayName === DAYS_OF_WEEK[now.getDay()]);

  // Sunday holiday check
  if (dayName === 'sunday') {
    container.innerHTML = `
      <div class="tt-empty">
        <div style="font-size: 1.6rem; line-height: 1;">🎉</div>
        <div class="tt-empty-title">Sunday • Holiday</div>
        <div class="tt-empty-desc">No classes scheduled on Sundays. Tap Mon–Sat above to view your schedule.</div>
      </div>
    `;
    return;
  }

  const batchSelections = getBatchSelections(timetable);
  const rawDaySchedule = timetable?.schedule?.[dayName] || [];
  const regCodes = getRegisteredCourseCodes();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  let html = '';

  SCHEDULE_PAIRS.forEach(item => {
    if (item.break) {
      html += `
        <div class="tt-break-divider" role="separator" aria-label="Break">
          <span class="tt-break-line"></span>
          <span class="tt-break-text">Break</span>
          <span class="tt-break-line"></span>
        </div>
      `;
      return;
    }

    const classA = resolveClassForPeriod(item.pA, rawDaySchedule, regCodes, batchSelections, timetable);
    const classB = resolveClassForPeriod(item.pB, rawDaySchedule, regCodes, batchSelections, timetable);

    const hasClassA = Boolean(classA && (classA.code || classA.name));
    const hasClassB = Boolean(classB && (classB.code || classB.name));

    const canMerge = hasClassA && hasClassB && (
      (classA.rawSlot && classB.rawSlot && classA.rawSlot === classB.rawSlot) ||
      (
        Boolean(cleanCourseCode(classA.code)) &&
        courseCodesMatch(classA.code, classB.code) &&
        cleanBatch(classA.batch) === cleanBatch(classB.batch)
      ) ||
      (
        !classA.code && !classB.code &&
        classA.name && classB.name &&
        classA.name.trim().toLowerCase() === classB.name.trim().toLowerCase() &&
        cleanBatch(classA.batch) === cleanBatch(classB.batch)
      )
    );

    html += `<div class="tt-period-pair">`;
    if (canMerge) {
      html += renderSlotHtml({ startLabel: item.pA.labelStart, endLabel: item.pB.labelEnd, startMin: item.pA.startMin, endMin: item.pB.endMin, matchedClass: classA, isViewingToday, nowMinutes, timetable, is2hr: true });
    } else {
      html += renderSlotHtml({ startLabel: item.pA.labelStart, endLabel: item.pA.labelEnd, startMin: item.pA.startMin, endMin: item.pA.endMin, matchedClass: classA, isViewingToday, nowMinutes, timetable });
      html += renderSlotHtml({ startLabel: item.pB.labelStart, endLabel: item.pB.labelEnd, startMin: item.pB.startMin, endMin: item.pB.endMin, matchedClass: classB, isViewingToday, nowMinutes, timetable });
    }
    html += `</div>`;
  });

  container.innerHTML = html;
}

function showPendingTimetable() {
  const container = document.getElementById('tt-schedule-body');
  const editBtn = document.getElementById('btn-tt-edit');
  const heading = document.getElementById('tt-day-heading');
  if (editBtn) editBtn.style.display = 'none';

  if (heading) heading.textContent = "Schedule";
  if (!container) return;

  container.innerHTML = `
    <div class="tt-empty">
      <div class="tt-empty-title" style="color:var(--accent);display:inline-flex;align-items:center;gap:8px;">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="12" cy="12" r="10"/>
          <polyline points="12 6 12 12 16 14"/>
        </svg>
        <span>Timetable Under Review</span>
      </div>
      <div class="tt-empty-desc">
        A timetable for your section has already been submitted and is currently being verified and parsed by an administrator. Check back soon!
      </div>
      <div style="display:inline-flex;align-items:center;gap:6px;font-size:0.75rem;font-weight:700;color:var(--accent);background:rgba(37,99,235,0.08);padding:6px 14px;border-radius:20px;border:1px solid rgba(37,99,235,0.2);">
        <span>Status: Verification In Progress</span>
      </div>
    </div>
  `;
}

function showEmptyTimetable() {
  const container = document.getElementById('tt-schedule-body');
  const editBtn = document.getElementById('btn-tt-edit');
  const heading = document.getElementById('tt-day-heading');
  if (editBtn) editBtn.style.display = 'none';

  if (heading) heading.textContent = "Schedule";

  if (!container) return;

  container.innerHTML = `
    <div class="tt-empty">
      <div class="tt-empty-title">Timetable Not Available Yet</div>
      <div class="tt-empty-desc">
        We don't have the timetable for your section yet. Help your classmates out by uploading a copy!
      </div>
      <button type="button" class="tt-empty-btn" onclick="openTtUploadModal('upload')">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
          <polyline points="17 8 12 3 7 8"/>
          <line x1="12" y1="3" x2="12" y2="15"/>
        </svg>
        <span>Upload Timetable</span>
      </button>
    </div>
  `;
}

export function openTtUploadModal(mode = 'upload', push = true) {
  if (isPostLastWorkingDay()) return;

  if (currentTimetableIsPending) {
    showAppNoticeToast(
      'Submission Already Pending',
      'A timetable for your class has already been submitted and is currently being reviewed in the admin panel.'
    );
    return;
  }

  const modal = document.getElementById('tt-upload-modal');
  if (modal) {
    const isEdit = (mode === 'edit');
    const titleEl = document.getElementById('tt-upload-modal-title');
    const btnEl = document.getElementById('tt-upload-btn');
    if (titleEl) {
      titleEl.textContent = isEdit ? 'Edit Timetable' : 'Upload Timetable';
    }
    if (btnEl) {
      btnEl.textContent = isEdit ? 'Submit' : 'Upload';
      btnEl.setAttribute('data-mode', mode);
      btnEl.disabled = false;
      btnEl.style.background = '';
      btnEl.style.borderColor = '';
      btnEl.style.color = '';
    }
    selectedTtFile = null;
    const fileInput = document.getElementById('tt-file-input');
    if (fileInput) fileInput.value = '';

    const dropzone = document.getElementById('tt-dropzone');
    const editFileRow = document.getElementById('tt-edit-file-row');
    const dropLabel = document.getElementById('tt-dropzone-label');
    const editFileLabel = document.getElementById('tt-edit-file-label');

    if (dropLabel) dropLabel.textContent = 'File';
    if (editFileLabel) editFileLabel.textContent = 'File (optional)';

    if (isEdit) {
      if (dropzone) dropzone.style.display = 'none';
      if (editFileRow) editFileRow.style.display = 'flex';
    } else {
      if (dropzone) dropzone.style.display = 'flex';
      if (editFileRow) editFileRow.style.display = 'none';
    }

    const descGroup = document.getElementById('tt-edit-desc-group');
    const descInput = document.getElementById('tt-edit-desc');
    if (descGroup) descGroup.style.display = isEdit ? 'block' : 'none';
    if (descInput) {
      descInput.value = '';
      if (isEdit) setTimeout(() => descInput.focus(), 150);
    }

    const status = document.getElementById('tt-upload-status');
    if (status) { status.style.display = 'none'; status.textContent = ''; }

    modal.classList.add('active');
    if (push && history.state?.modal !== 'tt-upload-modal') {
      history.pushState({ modal: 'tt-upload-modal', route: 'dashboard' }, '', window.location.href);
    }

    for (const el of [dropzone, editFileRow]) {
      if (el && !el._dragInit) {
        el._dragInit = true;
        el.addEventListener('dragover', e => { e.preventDefault(); el.style.borderColor = 'var(--accent)'; });
        el.addEventListener('dragleave', () => { el.style.borderColor = ''; });
        el.addEventListener('drop', e => {
          e.preventDefault();
          el.style.borderColor = '';
          if (e.dataTransfer?.files?.[0]) {
            handleTtFileChange({ files: e.dataTransfer.files });
          }
        });
      }
    }
  }
}

export function closeTtUploadModal(fromUi = true) {
  const modal = document.getElementById('tt-upload-modal');
  if (modal) modal.classList.remove('active');
  if (fromUi && history.state?.modal === 'tt-upload-modal') {
    history.back();
  }
}

export function handleTtFileChange(input) {
  const file = input.files?.[0];
  const label = document.getElementById('tt-dropzone-label');
  const editLabel = document.getElementById('tt-edit-file-label');
  if (file) {
    selectedTtFile = file;
    const text = `Selected: ${file.name} (${(file.size / 1024).toFixed(0)} KB)`;
    if (label) label.textContent = text;
    if (editLabel) editLabel.textContent = text;
  }
}

export async function submitTimetableUpload(e) {
  if (e) e.preventDefault();
  if (currentTimetableIsPending) {
    closeTtUploadModal();
    showAppNoticeToast(
      'Submission Already Pending',
      'A timetable for your class has already been submitted and is currently being reviewed in the admin panel.'
    );
    return;
  }

  const fileInput = document.getElementById('tt-file-input');
  const file = selectedTtFile || fileInput?.files?.[0];
  const descInput = document.getElementById('tt-edit-desc');
  const descText = descInput ? descInput.value.trim() : '';

  const statusEl = document.getElementById('tt-upload-status');
  const btn = document.getElementById('tt-upload-btn');
  const isEdit = btn?.getAttribute('data-mode') === 'edit';

  if (isEdit) {
    if (!descText) {
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.color = 'var(--danger)';
        statusEl.textContent = 'Please describe the required correction.';
      }
      descInput?.focus();
      return;
    }
  } else {
    if (!file) {
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.color = 'var(--danger)';
        statusEl.textContent = 'Please choose a timetable file (PDF or image).';
      }
      return;
    }
  }

  // Get student params automatically from local storage
  const { branch, semester, section, batch } = getStudentTimetableParams();

  if (btn) {
    btn.disabled = true;
    btn.textContent = isEdit ? 'Submitting...' : 'Uploading...';
  }
  if (statusEl) {
    statusEl.style.display = 'none';
    statusEl.textContent = '';
  }

  try {
    await api.uploadTimetable(file, { branch, semester, section, batch, editDescription: descText });
    if (statusEl) {
      statusEl.style.display = 'none';
      statusEl.textContent = '';
    }
    if (btn) {
      btn.textContent = 'Submitted';
      btn.style.background = '#10b981';
      btn.style.borderColor = '#10b981';
      btn.style.color = '#ffffff';
    }
    setTimeout(() => {
      closeTtUploadModal();
      refreshTimetable(true);
      resetUploadBtn(btn, isEdit);
    }, 1000);
  } catch (err) {
    if (err.alreadyPending || err.alreadyApproved || err.alreadyExists || err.duplicateFile || err.status === 409) {
      closeTtUploadModal();
      currentTimetableIsPending = !err.alreadyApproved;
      showAppNoticeToast(
        err.alreadyApproved ? 'Timetable Already Live' : 'Submission Already Pending',
        err.message || 'A timetable submission for this class is already pending review in the admin panel.'
      );
    } else {
      if (statusEl) {
        statusEl.style.display = 'block';
        statusEl.style.color = 'var(--danger)';
        statusEl.textContent = err.message || 'Upload failed. Please try again.';
      }
    }
    resetUploadBtn(btn, isEdit);
  }
}

function resetUploadBtn(btn, isEdit) {
  if (!btn) return;
  btn.disabled = false;
  btn.textContent = isEdit ? 'Submit' : 'Upload';
  btn.style.background = '';
  btn.style.borderColor = '';
  btn.style.color = '';
}

// ── Department & Notices Sections ──
let noticesLoaded = false;
let cachedDeptData = null;

function getNoticeIconSvg(link) {
  const linkLower = (link || '').toLowerCase();
  if (linkLower.endsWith('.pdf')) {
    return `<svg viewBox="0 0 1024 1024" width="34" height="34" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="PDF file icon">
      <path d="M360 170 Q360 130 400 130 H728 L880 282 V860 Q880 894 846 894 H400 Q360 894 360 854 Z" fill="#f8fafc" stroke="#e2e8f0" stroke-width="18"/>
      <path d="M728 130 L880 282 H760 Q728 282 728 250 Z" fill="#e2e8f0"/>
      <rect x="145" y="540" width="534" height="230" rx="28" ry="28" fill="#ef4444"/>
      <text x="412" y="706" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="140" font-weight="700" letter-spacing="2" fill="#ffffff">PDF</text>
    </svg>`;
  } else if (linkLower.endsWith('.doc') || linkLower.endsWith('.docx')) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3b82f6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>';
  } else if (linkLower.match(/\.(jpeg|jpg|gif|png|webp)$/)) {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>';
  } else {
    return '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"></path><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"></path></svg>';
  }
}

function handleDocumentLinkClick(e, url, title) {
  if (!url || url === '#' || url.startsWith('javascript:')) return;
  // If clicked with middle mouse or modifier keys (Ctrl/Cmd/Shift), allow default browser tab behavior
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;

  const cleanUrl = url.split('?')[0].split('#')[0].toLowerCase();
  const ext = cleanUrl.split('.').pop();

  if (ext === 'pdf' || /\.pdf(\?|#|$)/i.test(url)) {
    e.preventDefault();
    if (typeof window.openDocLightbox === 'function') {
      window.openDocLightbox(url, title || 'Notice PDF', 'pdf');
    }
  } else if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes(ext)) {
    e.preventDefault();
    if (typeof window.openImageLightbox === 'function') {
      window.openImageLightbox(url, title || 'Notice Image');
    }
  } else if (['doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx'].includes(ext)) {
    e.preventDefault();
    if (typeof window.openDocLightbox === 'function') {
      window.openDocLightbox(url, title || 'Document', ext);
    }
  }
}

export async function fetchNotices(forceRefresh = false) {
  const list = document.getElementById('nm-list');
  const loader = document.getElementById('nm-loader');
  const refreshIcon = document.getElementById('nm-refresh-icon');
  if (!list || !loader) return;

  if (forceRefresh && refreshIcon) refreshIcon.classList.add('spin');
  if (!noticesLoaded || forceRefresh) {
    list.innerHTML = '';
    loader.classList.add('show');
  }

  try {
    const notices = await api.getNotices(forceRefresh);
    loader.classList.remove('show');
    list.innerHTML = '';

    if (!notices || !notices.length) {
      list.innerHTML = '<div style="text-align:center; padding: 40px; color: var(--muted); margin: auto 0;">No notices found.</div>';
    } else {
      const frag = document.createDocumentFragment();
      notices.forEach(n => {
        const card = document.createElement('a');
        card.className = 'notice-card';
        card.href = n.link;
        card.target = '_blank';
        card.rel = 'noopener noreferrer';
        card.addEventListener('click', (e) => handleDocumentLinkClick(e, n.link, n.title));

        card.innerHTML = `
          <div class="notice-icon">
            ${getNoticeIconSvg(n.link)}
          </div>
          <div class="notice-content">
            <div class="notice-title" title="${n.title.replace(/"/g, '&quot;')}">${n.title}</div>
            <div class="notice-meta"><span>${n.date}</span></div>
          </div>`;
        frag.appendChild(card);
      });
      list.appendChild(frag);
    }
    noticesLoaded = true;
  } catch (err) {
    loader.classList.remove('show');
    list.innerHTML = '<div style="text-align:center; padding: 40px; color: var(--danger); margin: auto 0;">Failed to load notices.</div>';
  } finally {
    if (forceRefresh && refreshIcon) refreshIcon.classList.remove('spin');
  }
}

function getDepartmentSlug() {
  const creds = loadCreds();
  const user = loadUser();
  return parseUsn(creds?.usn || user?.usn)?.deptSlug || null;
}

export async function fetchDepartmentData(forceRefresh = false) {
  const list = document.getElementById('dept-list');
  const loader = document.getElementById('dept-loader');
  const refreshIcon = document.getElementById('dept-refresh-icon');
  if (!list || !loader) return;

  if (forceRefresh && refreshIcon) refreshIcon.classList.add('spin');

  if (!cachedDeptData || forceRefresh) {
    list.innerHTML = '';
    loader.classList.add('show');

    const slug = getDepartmentSlug();
    if (!slug) {
      loader.classList.remove('show');
      list.innerHTML = '<div style="text-align:center; padding: 40px; color: var(--muted); margin: auto 0;">Unable to detect your department from USN.</div>';
      if (forceRefresh && refreshIcon) refreshIcon.classList.remove('spin');
      return;
    }

    try {
      const data = await api.getDepartment(slug);
      cachedDeptData = data.department;
    } catch (err) {
      loader.classList.remove('show');
      list.innerHTML = '<div style="text-align:center; padding: 40px; color: var(--danger); margin: auto 0;">Failed to load data.</div>';
      if (forceRefresh && refreshIcon) refreshIcon.classList.remove('spin');
      return;
    }
  }

  loader.classList.remove('show');
  list.innerHTML = '';

  const items = cachedDeptData?.syllabus_files;
  if (!items || !items.length) {
    list.innerHTML = `<div style="text-align:center; padding: 40px; color: var(--muted); margin: auto 0;">No syllabus files found.</div>`;
  } else {
    const frag = document.createDocumentFragment();
    items.forEach(item => {
      const card = document.createElement('a');
      card.className = 'notice-card';
      card.href = item.file;
      card.target = '_blank';
      card.rel = 'noopener noreferrer';
      card.addEventListener('click', (e) => handleDocumentLinkClick(e, item.file, item.title));
      const metaText = item.year || item.semester || '';

      card.innerHTML = `
        <div class="notice-icon">
          ${getNoticeIconSvg(item.file)}
        </div>
        <div class="notice-content">
          <div class="notice-title" title="${item.title.replace(/"/g, '&quot;')}">${item.title}</div>
          ${metaText ? `<div class="notice-meta"><span>${metaText}</span></div>` : ''}
        </div>`;
      frag.appendChild(card);
    });
    list.appendChild(frag);
  }

  if (forceRefresh && refreshIcon) refreshIcon.classList.remove('spin');
}

export async function shareApp() {
  const shareData = {
    title: 'Student Hub',
    text: 'Check out Student Hub — the all-in-one academic portal for students! Access timetable, attendance, results, courses and more.',
    url: window.location.origin + window.location.pathname.replace(/\/index\.html$/, '')
  };
  try {
    if (navigator.share) {
      if (typeof window.toggleDrawer === 'function') window.toggleDrawer(false);
      await navigator.share(shareData);
    } else {
      await navigator.clipboard.writeText(shareData.url);
      const headerShareBtn = document.querySelector('.header-share-btn');
      if (headerShareBtn) {
        const headerLabel = document.getElementById('header-share-label');
        const isLabelVisible = headerLabel && window.getComputedStyle(headerLabel).display !== 'none';
        if (isLabelVisible) {
          const origText = headerLabel.textContent;
          headerLabel.textContent = 'Copied!';
          setTimeout(() => (headerLabel.textContent = origText), 1500);
        } else {
          const origHtml = headerShareBtn.innerHTML;
          headerShareBtn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>';
          setTimeout(() => (headerShareBtn.innerHTML = origHtml), 1500);
        }
      }
    }
  } catch (e) {}
}

// ── Hall Ticket Download ──
const SURVEY_PORTAL_URL = 'https://niefeedback.contineo.in/';
let htSurveyRequired = false;

export async function downloadHallTicket() {
  const btn = document.getElementById('download-ht-btn');

  if (htSurveyRequired) {
    resetHtBtn();
    const a = document.createElement('a');
    a.href = SURVEY_PORTAL_URL;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }

  const creds = loadCreds();
  if (!creds || !creds.usn) {
    showAppNoticeToast('Setup Required', 'Please complete setup first to download your hall ticket.');
    return;
  }

  if (btn && !btn.getAttribute('data-original')) {
    btn.setAttribute('data-original', btn.innerHTML);
  }

  if (btn) {
    btn.innerHTML = `<svg class="spin" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10" stroke-dasharray="32" stroke-dashoffset="12"/></svg><span class="btn-lbl">Downloading...</span>`;
    btn.disabled = true;
  }

  const user = loadUser();

  try {
    // Ensure a valid 7-day cryptographic identity token before calling /api/hallticket
    if (!getIdentityToken() && creds.dob && creds.code) {
      await ensureHumanSession();
      const authRes = await api.login({
        action: creds.cookies ? 'resume' : 'login',
        usn: creds.usn,
        dob: creds.dob,
        idType: creds.idType || '1',
        code: creds.code,
        sem: user.sem || '',
        cookies: creds.cookies || '',
        sessionToken: getSessionToken()
      });
      const token = authRes?.identityToken || authRes?.student?.identityToken;
      if (token) setIdentityToken(token);
      if (authRes?.student?.cookies) savePortalCookies(authRes.student.cookies);
      if (authRes?.student?.hallticketParams) {
        saveUserProfile(authRes.student, creds.usn);
      }
    }

    const activeParams = loadUser().hallticketParams || {};
    const res = await api.downloadHallTicket({
      usn: creds.usn,
      dob: creds.dob,
      idType: creds.idType,
      code: creds.code,
      sem: user.sem || '',
      examId: activeParams.examId,
      semId: activeParams.semId,
      secdeptId: activeParams.secdeptId
    });

    if (res.isJson) {
      if (res.data?.survey_required) {
        htSurveyRequired = true;
        if (btn) {
          btn.classList.add('ht-survey-req');
          btn.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span class="btn-lbl">Survey incomplete — Tap to complete</span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`;
        }
        return;
      }
      throw new Error(res.data?.error || 'Hall ticket download failed.');
    }

    const url = window.URL.createObjectURL(res.blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = `HallTicket_${creds.usn}.pdf`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      window.URL.revokeObjectURL(url);
      a.remove();
    }, 1000);
    resetHtBtn();
  } catch (err) {
    showAppNoticeToast('Hall Ticket Download', err.message || 'Download failed.');
    resetHtBtn();
  } finally {
    if (btn) btn.disabled = false;
  }
}

function resetHtBtn() {
  htSurveyRequired = false;
  const btn = document.getElementById('download-ht-btn');
  if (!btn) return;
  const original = btn.getAttribute('data-original');
  if (original) btn.innerHTML = original;
  btn.classList.remove('ht-survey-req');
  btn.disabled = false;
}

// Attach window handlers for dashboard events
if (typeof window !== 'undefined') {
  window.checkCmScroll = checkCmScroll;
  window.acceptConsent = acceptConsent;
  window.obNext = obNext;
  window.obBack = obBack;
  window.obFinish = obFinish;
  window.toggleObDd = toggleObDd;
  window.pickObIdType = pickObIdType;
  window.downloadHallTicket = downloadHallTicket;
  window.fetchNotices = fetchNotices;
  window.fetchDepartmentData = fetchDepartmentData;
  window.shareApp = shareApp;
  window.prevCalMonth = prevCalMonth;
  window.nextCalMonth = nextCalMonth;
  window.hideCalPopover = hideCalPopover;
  window.toggleCalSemDropdown = toggleCalSemDropdown;
  window.closeCalSemDropdown = closeCalSemDropdown;
  window.pickCalSem = pickCalSem;
  window.toggleHomeSection = toggleHomeSection;
  window.getDefaultHomeSection = getDefaultHomeSection;
  window.isPostLastWorkingDay = isPostLastWorkingDay;
  window.selectTtDay = selectTtDay;
  window.initTimetable = initTimetable;
  window.refreshTimetable = refreshTimetable;
  window.openTtUploadModal = openTtUploadModal;
  window.closeTtUploadModal = closeTtUploadModal;
  window.submitTimetableUpload = submitTimetableUpload;
  window.handleTtFileChange = handleTtFileChange;
  window.updateCalendarLayout = updateCalendarLayout;
  window.courseCodesMatch = courseCodesMatch;
  window.pickSlotBatch = pickSlotBatch;
  window.toggleSlotBatchDropdown = toggleSlotBatchDropdown;
  window.closeSlotBatchDropdown = closeSlotBatchDropdown;

  // Listen for course registrations updated by attendance tab
  window.addEventListener('nie_courses_updated', () => {
    if (currentTimetableData && !isPostLastWorkingDay()) {
      renderTodaySchedule(currentTimetableData, currentTtDay);
    }
  });

  document.addEventListener('click', e => {
    const pop = document.getElementById('cal-popover');
    if (!pop || !pop.classList.contains('show')) return;
    if (pop.contains(e.target) || e.target.closest?.('.cal-day-cell')) return;
    hideCalPopover();
  });

  window.addEventListener('resize', () => {
    hideCalPopover();
    updateCalendarLayout();
  });

  const calCarousel = document.getElementById('calendar-carousel');
  if (calCarousel) {
    calCarousel.addEventListener('scroll', hideCalPopover, { passive: true });
  }
  if (typeof ResizeObserver !== 'undefined') {
    const calRo = new ResizeObserver(() => {
      updateCalendarLayout();
    });
    const calSec = document.querySelector('.cal-section');
    if (calSec) calRo.observe(calSec);
    const ab = document.querySelector('.dash-action-bar');
    if (ab) calRo.observe(ab);
  }
}
