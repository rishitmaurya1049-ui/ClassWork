// Firebase can be configured from Vercel's public environment variables at build time.
const FIREBASE_CONFIG = window.CLASSWORK_FIREBASE_CONFIG || null;
const FIREBASE_SDK_VERSION = '11.6.0';
const COLLECTION = 'deadlines';
const NOTICE_COLLECTION = 'notices';
const STORAGE_KEY = 'classwork.deadlines.v1';
const ARCHIVE_KEY = 'classwork.archive.v1';
const NOTICE_KEY = 'classwork.notices.v1';
const ROLL_KEY = 'classwork.rollNumber.v1';
const HISTORY_MS = 30 * 24 * 60 * 60 * 1000;
const sampleItems = [
  { id: 'sample-1', title: 'Chapter 4 problem set', subject: 'Mathematics', date: nextDate(1), type: 'submission', sample: true },
  { id: 'sample-2', title: 'Tutorial 3', subject: 'Physics', date: nextDate(2), type: 'tutorial', sample: true },
  { id: 'sample-3', title: 'ISE 1', subject: 'Biology', date: nextDate(4), type: 'ise', sample: true }
];
function nextDate(days) { const d = new Date(); d.setDate(d.getDate() + days); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
const state = { items: [], notices: [], filter: 'all', board: 'deadlines', descending: false, editingId: null, editingNoticeId: null, db: null, firebaseFns: null, rollNumber: localStorage.getItem(ROLL_KEY) || '' };
const $ = (selector) => document.querySelector(selector);
const listEl = $('#deadlineList');
const dialog = $('#deadlineDialog');
const form = $('#deadlineForm');

function localDate(date = new Date()) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 10);
}
function parseDate(value) { return new Date(`${value}T12:00:00`); }
function dateHeading(value) {
  const day = parseDate(value);
  const today = parseDate(localDate());
  const tomorrow = new Date(today); tomorrow.setDate(today.getDate() + 1);
  if (day.getTime() === today.getTime()) return 'Today';
  if (day.getTime() === tomorrow.getTime()) return 'Tomorrow';
  return new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(day);
}
function formatMeta(item) {
  const due = parseDate(item.date), today = parseDate(localDate());
  const days = Math.round((due - today) / 86400000);
  const timing = days < 0 ? `${Math.abs(days)} day${days === -1 ? '' : 's'} overdue` : days === 0 ? 'Due today' : days === 1 ? 'Due tomorrow' : `In ${days} days`;
  return [item.subject, timing].filter(Boolean).join(' · ');
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}
function updateSummary() {
  const today = parseDate(localDate());
  const weekEnd = new Date(today); weekEnd.setDate(today.getDate() + 7);
  const dueThisWeek = state.items.filter((item) => { const d = parseDate(item.date); return d >= today && d < weekEnd; }).length;
  $('#weekCount').innerHTML = `${dueThisWeek} <span>deadline${dueThisWeek === 1 ? '' : 's'}</span>`;
  $('#weekSub').textContent = dueThisWeek ? 'On your radar this week' : 'You’re all caught up';
  $('#itemCount').textContent = state.board === 'deadlines' ? state.items.length : state.notices.length;
  $('#allTabCount').textContent = state.items.length;
  $('#noticeCount').textContent = state.notices.length;
  document.querySelectorAll('.tab[data-filter]').forEach((tab) => {
    const filter = tab.dataset.filter;
    const count = filter === 'all' ? state.items.length : state.items.filter((item) => item.type === filter).length;
    if (filter !== 'all') tab.querySelector('.tab-count').textContent = count;
  });
}
function render() {
  updateSummary();
  if (state.board === 'notices') return renderNotices();
  $('#deadlinePanel').classList.remove('hidden');
  $('#noticePanel').classList.add('hidden');
  const items = state.items.filter((item) => state.filter === 'all' || item.type === state.filter).slice().sort((a, b) => (a.date.localeCompare(b.date) || a.title.localeCompare(b.title)) * (state.descending ? -1 : 1));
  if (!items.length) {
    const copy = state.filter === 'all' ? 'Add a deadline and your class will see what’s coming up.' : 'There’s nothing here yet. Add one when it comes up.';
    listEl.innerHTML = `<div class="empty-state"><div class="empty-icon">＋</div><div class="empty-title">Nothing on the board yet.</div><div class="empty-copy">${copy}</div></div>`;
    return;
  }
  const groups = new Map();
  for (const item of items) { if (!groups.has(item.date)) groups.set(item.date, []); groups.get(item.date).push(item); }
  listEl.innerHTML = [...groups].map(([date, group]) => `<section class="date-group"><div class="date-heading"><span>${escapeHtml(dateHeading(date))}</span><span class="date-line"></span></div>${group.map((item) => {
    const kind = ['submission', 'tutorial', 'ise'].includes(item.type) ? item.type : 'submission';
    const label = kind === 'submission' ? 'Submission' : kind === 'tutorial' ? 'Tutorial' : 'ISE';
    const d = parseDate(date);
    const month = new Intl.DateTimeFormat('en', { month: 'short' }).format(d);
    return `<article class="deadline ${kind}" data-id="${escapeHtml(item.id)}" tabindex="0" aria-label="Edit ${escapeHtml(item.title)}"><div class="calendar-chip"><span class="month">${month}</span><span class="day">${d.getDate()}</span></div><div class="deadline-main"><div class="deadline-title">${escapeHtml(item.title)}</div><div class="deadline-meta">${escapeHtml(formatMeta(item))}</div></div>${label ? `<span class="deadline-type">${label}</span>` : '<span></span>'}<span class="edit-arrow">↗</span></article>`;
  }).join('')}</section>`).join('');
  listEl.querySelectorAll('.deadline').forEach((el) => {
    const open = () => openDialog(el.dataset.id);
    el.addEventListener('click', open);
    el.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
  });
}
function renderNotices() {
  $('#deadlinePanel').classList.add('hidden');
  $('#noticePanel').classList.remove('hidden');
  const items = state.notices.slice().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  $('#noticeList').innerHTML = items.length ? items.map((notice) => `<article class="notice-card" data-notice-id="${escapeHtml(notice.id)}" tabindex="0"><div class="notice-card-top"><span class="notice-label">CLASS NOTICE</span><span class="notice-date">${escapeHtml(new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(notice.updatedAt || Date.now())))}</span></div><h3>${escapeHtml(notice.title)}</h3><p>${escapeHtml(notice.body)}</p><div class="notice-by">Posted by ${escapeHtml(notice.rollNumber || 'classmate')} <span>↗</span></div></article>`).join('') : '<div class="empty-state"><div class="empty-icon">＋</div><div class="empty-title">No notices yet.</div><div class="empty-copy">Add a class notice for everyone to see.</div></div>';
  $('#noticeList').querySelectorAll('.notice-card').forEach((el) => {
    const open = () => openNoticeDialog(el.dataset.noticeId);
    el.addEventListener('click', open);
    el.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
  });
}
function showToast(message) {
  const toast = $('#toast'); toast.textContent = message; toast.classList.add('visible');
  clearTimeout(showToast.timer); showToast.timer = setTimeout(() => toast.classList.remove('visible'), 2200);
}
function saveLocal() { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.items)); }
async function persist(item) {
  if (state.db && state.firebaseFns) {
    const { doc, setDoc } = state.firebaseFns;
    await setDoc(doc(state.db, COLLECTION, item.id), item);
  } else {
    state.items = state.items.filter((entry) => !entry.sample);
  }
}
async function removePersisted(id) {
  if (state.db && state.firebaseFns) {
    const { deleteDoc, doc } = state.firebaseFns;
    await deleteDoc(doc(state.db, COLLECTION, id));
  } else { state.items = state.items.filter((entry) => !entry.sample); }
}
function openDialog(id = null) {
  state.editingId = id;
  form.reset();
  const existing = state.items.find((item) => item.id === id);
  $('#formEyebrow').textContent = existing ? 'EDIT DEADLINE' : 'NEW DEADLINE';
  $('#formTitle').textContent = existing ? 'Update the board' : 'Add to the board';
  $('#submitLabel').textContent = existing ? 'Save changes' : 'Add deadline';
  $('#deleteBtn').classList.toggle('hidden', !existing);
  if (existing) {
    $('#titleInput').value = existing.title;
    $('#subjectInput').value = existing.subject || '';
    $('#dateInput').value = existing.date;
    form.elements.type.value = existing.type;
  } else {
    $('#dateInput').value = localDate();
    form.elements.type.value = 'submission';
  }
  dialog.showModal();
  setTimeout(() => $('#titleInput').focus(), 50);
}
function closeDialog() { dialog.close(); state.editingId = null; }
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
  const id = state.editingId || crypto.randomUUID();
  const item = { id, title: $('#titleInput').value.trim(), subject: $('#subjectInput').value.trim(), date: $('#dateInput').value, type: form.elements.type.value, rollNumber: state.rollNumber, updatedAt: Date.now() };
  try {
    await persist(item);
    const index = state.items.findIndex((entry) => entry.id === id);
    if (index === -1) state.items.push(item); else state.items[index] = item;
    if (!state.db) saveLocal();
    render(); closeDialog(); showToast(state.db ? 'Saved for your class' : 'Saved on this device');
  } catch (error) { console.error(error); showToast('Couldn’t save. Check your Firebase setup.'); }
  finally { submit.disabled = false; }
});
$('#deleteBtn').addEventListener('click', async () => {
  if (!state.editingId) return;
  try {
    const id = state.editingId;
    const item = state.items.find((entry) => entry.id === id);
    if (item) {
      const archived = { ...item, archivedAt: Date.now(), deleteAfter: Date.now() + HISTORY_MS };
      if (state.db) await state.firebaseFns.setDoc(state.firebaseFns.doc(state.db, 'deadlineHistory', id), archived);
      else {
        const history = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]').filter((entry) => entry.deleteAfter > Date.now());
        history.push(archived);
        localStorage.setItem(ARCHIVE_KEY, JSON.stringify(history));
      }
    }
    await removePersisted(id);
    state.items = state.items.filter((entry) => entry.id !== id);
    if (!state.db) saveLocal();
    render(); closeDialog(); showToast('Moved to history for 30 days');
  }
  catch (error) { console.error(error); showToast('Couldn’t delete this deadline'); }
});
$('#addBtn').addEventListener('click', () => openDialog());
$('#closeDialog').addEventListener('click', closeDialog);
$('#cancelBtn').addEventListener('click', closeDialog);
dialog.addEventListener('click', (event) => { if (event.target === dialog) closeDialog(); });
document.querySelectorAll('.tab[data-filter]').forEach((tab) => tab.addEventListener('click', () => {
  state.filter = tab.dataset.filter;
  document.querySelectorAll('.tab[data-filter]').forEach((button) => { const active = button === tab; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); });
  render();
}));
$('#sortBtn').addEventListener('click', () => { state.descending = !state.descending; $('#sortBtn').innerHTML = `${state.descending ? 'Latest first' : 'Soonest first'} <span>↕</span>`; render(); });
$('#profileBtn').addEventListener('click', () => { $('#rollInput').value = state.rollNumber; $('#loginDialog').showModal(); });
$('#settingsBtn').addEventListener('click', () => { $('#rollInput').value = state.rollNumber; $('#loginDialog').showModal(); });
$('#loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  state.rollNumber = $('#rollInput').value.trim().toUpperCase();
  localStorage.setItem(ROLL_KEY, state.rollNumber);
  $('#avatarInitial').textContent = state.rollNumber.slice(-1) || 'C';
  $('#currentRoll').textContent = state.rollNumber;
  const key = $('#hostKeyInput').value;
  if (key) {
    try {
      const response = await fetch('/api/host', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, rollNumber: state.rollNumber }) });
      if (!response.ok) throw new Error('Invalid host key');
      const result = await response.json();
      sessionStorage.setItem('classwork.hostSession', result.token);
      $('#hostControls').classList.remove('hidden');
    } catch (error) { showToast('Admin key was not accepted'); return; }
  }
  $('#loginDialog').close();
  showToast(key ? 'Admin access enabled for this session' : 'Roll number saved on this device');
});
$('#closeLogin').addEventListener('click', () => $('#loginDialog').close());
$('#cancelLogin').addEventListener('click', () => $('#loginDialog').close());
$('#managePeopleBtn').addEventListener('click', async () => {
  const rollNumber = prompt('Enter the roll number to remove from the class board:');
  if (!rollNumber) return;
  try {
    const response = await fetch('/api/host', { method: 'DELETE', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('classwork.hostSession')}` }, body: JSON.stringify({ rollNumber: rollNumber.trim().toUpperCase() }) });
    if (!response.ok) throw new Error('Could not remove classmate');
    showToast('Classmate removed from the board');
  } catch (error) { showToast('Could not remove classmate'); }
});
$('#deadlineTab').addEventListener('click', () => { state.board = 'deadlines'; $('#deadlineTab').classList.add('active'); $('#noticeTab').classList.remove('active'); $('#sectionTitle').textContent = 'Upcoming'; $('#addBtn').innerHTML = '<span class="plus">+</span> Add a deadline <kbd>N</kbd>'; render(); });
$('#noticeTab').addEventListener('click', () => { state.board = 'notices'; $('#deadlineTab').classList.remove('active'); $('#noticeTab').classList.add('active'); $('#sectionTitle').textContent = 'Class notices'; $('#addBtn').innerHTML = '<span class="plus">+</span> Add a notice <kbd>N</kbd>'; render(); });
function openNoticeDialog(id = null) {
  state.editingNoticeId = id;
  $('#noticeForm').reset();
  const item = state.notices.find((notice) => notice.id === id);
  $('#noticeFormTitle').textContent = item ? 'Update the notice' : 'Post a notice';
  $('#noticeTitleInput').value = item?.title || '';
  $('#noticeBodyInput').value = item?.body || '';
  $('#deleteNoticeBtn').classList.toggle('hidden', !item);
  $('#noticeDialog').showModal();
  setTimeout(() => $('#noticeTitleInput').focus(), 50);
}
$('#addBtn').addEventListener('click', () => state.board === 'notices' ? openNoticeDialog() : openDialog());
$('#closeNoticeDialog').addEventListener('click', () => $('#noticeDialog').close());
$('#cancelNoticeBtn').addEventListener('click', () => $('#noticeDialog').close());
$('#noticeForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = state.editingNoticeId || crypto.randomUUID();
  const notice = { id, title: $('#noticeTitleInput').value.trim(), body: $('#noticeBodyInput').value.trim(), rollNumber: state.rollNumber, updatedAt: Date.now() };
  try {
    if (state.db) await state.firebaseFns.setDoc(state.firebaseFns.doc(state.db, NOTICE_COLLECTION, id), notice);
    const i = state.notices.findIndex((entry) => entry.id === id);
    if (i < 0) state.notices.push(notice); else state.notices[i] = notice;
    if (!state.db) localStorage.setItem(NOTICE_KEY, JSON.stringify(state.notices));
    $('#noticeDialog').close(); render(); showToast('Notice saved');
  } catch (error) { console.error(error); showToast('Couldn’t save the notice'); }
});
$('#deleteNoticeBtn').addEventListener('click', async () => {
  const id = state.editingNoticeId;
  try {
    if (state.db) await state.firebaseFns.deleteDoc(state.firebaseFns.doc(state.db, NOTICE_COLLECTION, id));
    state.notices = state.notices.filter((entry) => entry.id !== id);
    if (!state.db) localStorage.setItem(NOTICE_KEY, JSON.stringify(state.notices));
    $('#noticeDialog').close(); render(); showToast('Notice deleted');
  } catch (error) { console.error(error); showToast('Couldn’t delete the notice'); }
});
document.addEventListener('keydown', (event) => { if (event.key.toLowerCase() === 'n' && !dialog.open && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) { event.preventDefault(); openDialog(); } });

async function initialize() {
  $('#avatarInitial').textContent = state.rollNumber ? state.rollNumber.slice(-1) : 'C';
  $('#currentRoll').textContent = state.rollNumber || 'Not signed in';
  if (!FIREBASE_CONFIG) {
    try { state.items = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || sampleItems; state.notices = JSON.parse(localStorage.getItem(NOTICE_KEY) || '[]'); } catch { state.items = sampleItems; state.notices = []; }
    const archive = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]').filter((entry) => entry.deleteAfter > Date.now());
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive));
    render(); return;
  }
  try {
    const version = FIREBASE_SDK_VERSION;
    const [{ initializeApp }, { getFirestore, collection, onSnapshot, doc, setDoc, deleteDoc, getDocs }] = await Promise.all([import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`), import(`https://www.gstatic.com/firebasejs/${version}/firebase-firestore.js`)]);
    const app = initializeApp(FIREBASE_CONFIG);
    state.db = getFirestore(app);
    state.firebaseFns = { collection, onSnapshot, doc, setDoc, deleteDoc };
    const expired = await getDocs(collection(state.db, 'deadlineHistory'));
    await Promise.all(expired.docs.filter((entry) => entry.data().deleteAfter <= Date.now()).map((entry) => deleteDoc(entry.ref)));
    onSnapshot(collection(state.db, COLLECTION), (snapshot) => {
      state.items = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
      render();
    }, (error) => { console.error(error); showToast('Couldn’t sync the class board'); });
    onSnapshot(collection(state.db, NOTICE_COLLECTION), (snapshot) => {
      state.notices = snapshot.docs.map((entry) => ({ id: entry.id, ...entry.data() }));
      render();
    }, (error) => { console.error(error); showToast('Couldn’t sync class notices'); });
  } catch (error) {
    console.error(error);
    try { state.items = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || sampleItems; } catch { state.items = sampleItems; }
    render(); showToast('Firebase couldn’t connect; showing saved deadlines');
  }
}
initialize();
