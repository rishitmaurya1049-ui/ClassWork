// Firebase can be configured from Vercel's public environment variables at build time.
const FIREBASE_CONFIG = window.CLASSWORK_FIREBASE_CONFIG || null;
const FIREBASE_SDK_VERSION = '11.6.0';
const COLLECTION = 'deadlines';
const NOTICE_COLLECTION = 'notices';
const STORAGE_KEY = 'classwork.deadlines.v1';
const ARCHIVE_KEY = 'classwork.archive.v1';
const NOTICE_KEY = 'classwork.notices.v1';
const ROLL_KEY = 'classwork.rollNumber.v1';
const NAME_KEY = 'classwork.name.v1';
const PROFILE_KEY = 'classwork.profile.v1';
const API_ORIGIN = window.Capacitor?.isNativePlatform?.() ? 'https://classwork-blue.vercel.app' : '';
function apiUrl(path) { return `${API_ORIGIN}${path}`; }
const REMINDER_KEY = 'classwork.reminders.enabled.v1';
const REMINDER_IDS_KEY = 'classwork.reminders.ids.v1';
const REMINDER_TIME_KEY = 'classwork.reminders.time.v1';
const HISTORY_MS = 30 * 24 * 60 * 60 * 1000;
const sampleItems = [
  { id: 'sample-1', title: 'Chapter 4 problem set', subject: 'Mathematics', date: nextDate(1), type: 'submission', sample: true },
  { id: 'sample-2', title: 'Tutorial 3', subject: 'Physics', date: nextDate(2), type: 'tutorial', sample: true },
  { id: 'sample-3', title: 'ISE 1', subject: 'Biology', date: nextDate(4), type: 'ise', sample: true }
];
function nextDate(days) { const d = new Date(); d.setDate(d.getDate() + days); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); }
const state = { items: [], notices: [], filter: 'all', board: 'deadlines', descending: false, editingId: null, editingNoticeId: null, db: null, firebaseFns: null, auth: null, authUser: null, messaging: null, messagingFns: null, remindersDataReady: false, profile: JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null'), rollNumber: localStorage.getItem(ROLL_KEY) || '', name: localStorage.getItem(NAME_KEY) || '' };
state.rollNumber = state.profile?.rollNumber || state.rollNumber;
state.name = state.profile?.name || state.name;
state.batch = state.profile?.batch || '';
const BATCHES = ['A', 'B', 'C'];
// Normal board views are always scoped to the selected batch, including for admins.
// Whole-class posts (and older untagged posts) remain visible to everyone.
function isVisible(entry) { return !entry.batch || entry.batch === 'all' || entry.batch === state.batch; }
function visibleNotices() { return state.notices.filter(isVisible); }
function fillBatchSelect(select, current) {
  const own = state.isAdmin ? BATCHES : BATCHES.filter((batch) => batch === state.batch || batch === current);
  select.innerHTML = '<option value="all">Whole class</option>' + own.map((batch) => `<option value="${batch}">Batch ${batch}</option>`).join('');
  select.value = current || 'all';
}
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
  return [BATCHES.includes(item.batch) ? `Batch ${item.batch}` : 'Whole class', item.subject, item.name || item.rollNumber, timing].filter(Boolean).join(' · ');
}
function deadlineTypeLabel(type) {
  return ({ submission: 'Submission', tutorial: 'Tutorial', ise: 'ISE', exam: 'Exam' })[type] || 'Deadline';
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
}
function upcomingItems() { return state.items.filter((item) => item.date >= localDate() && isVisible(item)); }
function nativeNotifications() { return window.Capacitor?.isNativePlatform?.() ? window.ClassworkNativePlugins?.LocalNotifications : null; }
function reminderTime() { return state.profile?.reminderTime || localStorage.getItem(REMINDER_TIME_KEY) || '09:00'; }
function reminderNotificationId(value) {
  let hash = 0;
  for (const char of value) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return (Math.abs(hash) % 2147483646) + 1;
}
async function ensureNativeReminderChannel(plugin) {
  await plugin.createChannel({
    id: 'classwork-reminders',
    name: 'Classwork deadline reminders',
    description: 'One day before scheduled deadlines',
    importance: 4
  });
}
async function syncNativeReminders() {
  const plugin = nativeNotifications();
  if (!plugin || localStorage.getItem(REMINDER_KEY) !== '1') return { scheduled: 0 };
  // Keep existing Android alarms until Firestore has confirmed the current
  // batch's first server snapshot. A temporary empty/cache result is not a
  // valid reason to cancel reminders.
  if (!state.remindersDataReady) return { scheduled: 0, awaitingData: true };
  const permission = await plugin.checkPermissions();
  if (permission.display !== 'granted') return { scheduled: 0, permissionRequired: true };
  // Android can restore the enabled preference without restoring notification
  // channels, so make sure the channel exists before every scheduling pass.
  await ensureNativeReminderChannel(plugin);
  const exactSetting = await plugin.checkExactNotificationSetting().catch(() => ({ exact_alarm: 'denied' }));
  const exact = exactSetting.exact_alarm === 'granted';
  let oldIds = [];
  try { oldIds = JSON.parse(localStorage.getItem(REMINDER_IDS_KEY) || '[]'); } catch {}
  if (oldIds.length) await plugin.cancel({ notifications: oldIds.map((id) => ({ id })) }).catch(() => {});
  const [hour, minute] = reminderTime().split(':').map(Number);
  const reminders = upcomingItems().flatMap((item) => {
    const due = parseDate(item.date);
    due.setDate(due.getDate() - 1);
    due.setHours(hour, minute, 0, 0);
    if (due.getTime() <= Date.now()) return [];
    const id = reminderNotificationId(item.id);
    return [{ id, title: `${deadlineTypeLabel(item.type)} due tomorrow: ${item.title || 'Assignment'}`, body: [item.subject, BATCHES.includes(item.batch) ? `Batch ${item.batch}` : 'Whole class'].filter(Boolean).join(' · '), schedule: { at: due, allowWhileIdle: true }, extra: { deadlineId: item.id } }];
  });
  const result = reminders.length ? await plugin.schedule({ notifications: reminders.map((notification) => ({ ...notification, channelId: 'classwork-reminders', isExactNotification: exact })) }) : { notifications: [] };
  localStorage.setItem(REMINDER_IDS_KEY, JSON.stringify(reminders.map((item) => item.id)));
  return { scheduled: result.notifications?.length || reminders.length, exact, warning: result.warning };
}
let reminderSyncTimer;
function queueNativeReminderSync() {
  if (!nativeNotifications() || !state.remindersDataReady || localStorage.getItem(REMINDER_KEY) !== '1') return;
  clearTimeout(reminderSyncTimer);
  reminderSyncTimer = setTimeout(() => syncNativeReminders().catch((error) => console.warn('Could not refresh reminders', error)), 250);
}
function refreshReminderStatus() {
  const enabled = localStorage.getItem(REMINDER_KEY) === '1';
  const plugin = nativeNotifications();
  $('#reminderTimeInput').value = reminderTime();
  $('.reminder-time-label').classList.toggle('hidden', !plugin);
  $('.reminder-time-row').classList.toggle('hidden', !plugin);
  $('#exactReminderAccess').classList.toggle('hidden', !plugin || !enabled);
  $('#reminderStatus').textContent = plugin
    ? (enabled ? `One day before reminders are enabled for ${reminderTime()} in this app.` : 'Reminders are off. Get a notification one day before scheduled deadlines.')
    : (enabled ? 'Web reminders are enabled and arrive around 09:00 IST.' : 'Web reminders arrive around 09:00 IST. Enable notifications to get a reminder one day before scheduled deadlines.');
  $('#enableReminders').textContent = enabled ? 'Turn off reminders' : 'Enable reminders ↗';
  if (enabled && plugin) plugin.checkPermissions().then(async (permission) => {
    if (permission.display !== 'granted') {
      $('#reminderStatus').textContent = 'Android notification permission is off. Tap “Enable reminders” to restore it.';
      return;
    }
    const channelResult = await plugin.listChannels().catch(() => ({ channels: [] }));
    const reminderChannel = channelResult.channels?.find((channel) => channel.id === 'classwork-reminders');
    if (reminderChannel && Number(reminderChannel.importance) === 0) {
      $('#reminderStatus').textContent = 'Android has blocked the reminder channel. Open Android Settings → Apps → Classwork → Notifications and turn it back on.';
      return;
    }
    const pending = await plugin.getPending().catch(() => ({ notifications: [] }));
    const exactSetting = await plugin.checkExactNotificationSetting().catch(() => ({ exact_alarm: 'denied' }));
    const count = pending.notifications?.length || 0;
    if (exactSetting.exact_alarm === 'granted') {
      $('#reminderStatus').textContent = `${count} Android reminders are scheduled for ${reminderTime()} with precise timing.`;
      $('#exactReminderAccess').classList.add('hidden');
    } else {
      $('#reminderStatus').textContent = `${count} Android reminders are scheduled for ${reminderTime()}, but Android may delay them while the app is in the background.`;
      $('#exactReminderAccess').classList.remove('hidden');
    }
  }).catch(() => {});
  else if (enabled && 'Notification' in window && Notification.permission !== 'granted') $('#reminderStatus').textContent = 'Browser notification permission is off. Allow it in site settings to receive reminders.';
}
async function registerWebReminderToken(time = reminderTime()) {
  if (!FIREBASE_CONFIG?.webPushVapidKey) throw new Error('Add FIREBASE_WEB_PUSH_VAPID_KEY to Vercel before enabling web notifications.');
  if (!state.messaging || !state.messagingFns) throw new Error('This browser does not support Firebase push notifications.');
  const serviceWorker = await navigator.serviceWorker.getRegistration('/') || await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  const token = await state.messagingFns.getToken(state.messaging, { vapidKey: FIREBASE_CONFIG.webPushVapidKey, serviceWorkerRegistration: serviceWorker });
  if (!token) throw new Error('Could not register this browser for notifications.');
  const response = await fetch(apiUrl('/api/reminders'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await state.authUser.getIdToken()}` }, body: JSON.stringify({ token, reminderTime: time }) });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Could not save web reminders.');
}
function updateSummary() {
  const upcoming = upcomingItems();
  const today = parseDate(localDate());
  const weekEnd = new Date(today); weekEnd.setDate(today.getDate() + 7);
  const dueThisWeek = upcoming.filter((item) => { const d = parseDate(item.date); return d >= today && d < weekEnd; }).length;
  $('#weekCount').innerHTML = `${dueThisWeek} <span>deadline${dueThisWeek === 1 ? '' : 's'}</span>`;
  $('#weekSub').textContent = dueThisWeek ? 'On your radar this week' : 'You’re all caught up';
  $('#itemCount').textContent = state.board === 'deadlines' ? upcoming.length : visibleNotices().length;
  $('#allTabCount').textContent = upcoming.length;
  $('#noticeCount').textContent = visibleNotices().length;
  document.querySelectorAll('.tab[data-filter]').forEach((tab) => {
    const filter = tab.dataset.filter;
    const count = filter === 'all' ? upcoming.length : upcoming.filter((item) => item.type === filter).length;
    if (filter !== 'all') tab.querySelector('.tab-count').textContent = count;
  });
}
function render() {
  updateSummary();
  queueNativeReminderSync();
  if (state.board === 'notices') return renderNotices();
  $('#deadlinePanel').classList.remove('hidden');
  $('#noticePanel').classList.add('hidden');
  const items = upcomingItems().filter((item) => state.filter === 'all' || item.type === state.filter).slice().sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  if (!items.length) {
    const copy = state.db && !state.authUser ? 'Sign in with Google (top right) to see your class board.' : state.filter === 'all' ? 'Add a deadline and your class will see what’s coming up.' : 'There’s nothing here yet. Add one when it comes up.';
    listEl.innerHTML = `<div class="empty-state"><div class="empty-icon">＋</div><div class="empty-title">Nothing on the board yet.</div><div class="empty-copy">${copy}</div></div>`;
    return;
  }
  const groups = new Map();
  for (const item of items) { if (!groups.has(item.date)) groups.set(item.date, []); groups.get(item.date).push(item); }
  listEl.innerHTML = [...groups].map(([date, group]) => `<section class="date-group"><div class="date-heading"><span>${escapeHtml(dateHeading(date))}</span><span class="date-line"></span></div>${group.map((item) => {
    const kind = ['submission', 'tutorial', 'ise', 'exam'].includes(item.type) ? item.type : 'submission';
    const label = kind === 'submission' ? 'Submission' : kind === 'tutorial' ? 'Tutorial' : kind === 'ise' ? 'ISE' : 'Exam';
    const d = parseDate(date);
    const month = new Intl.DateTimeFormat('en', { month: 'short' }).format(d);
    return `<article class="deadline ${kind}" data-id="${escapeHtml(item.id)}" tabindex="0" aria-label="Edit ${escapeHtml(item.title)}"><div class="calendar-chip"><span class="month">${month}</span><span class="day">${d.getDate()}</span></div><div class="deadline-main"><div class="deadline-title">${escapeHtml(item.title)}</div><div class="deadline-meta">${escapeHtml(formatMeta(item))}</div></div>${label ? `<span class="deadline-type">${label}</span>` : '<span></span>'}<span class="edit-arrow">↗</span></article>`;
  }).join('')}</section>`).join('');
  listEl.querySelectorAll('.deadline').forEach((el) => {
    const open = () => {
      const item = state.items.find((entry) => entry.id === el.dataset.id);
      if (state.db && (!state.authUser || (!state.isAdmin && item?.userId !== state.authUser.uid))) { showToast('Only the person who added this deadline can edit or delete it'); return; }
      openDialog(el.dataset.id);
    };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
  });
}
function renderNotices() {
  $('#deadlinePanel').classList.add('hidden');
  $('#noticePanel').classList.remove('hidden');
  const items = visibleNotices().sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  $('#noticeList').innerHTML = items.length ? items.map((notice) => `<article class="notice-card" data-notice-id="${escapeHtml(notice.id)}" tabindex="0"><div class="notice-card-top"><span class="notice-label">${BATCHES.includes(notice.batch) ? `BATCH ${notice.batch}` : 'WHOLE CLASS'}</span><span class="notice-date">${escapeHtml(new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(new Date(notice.updatedAt || Date.now())))}</span></div><h3>${escapeHtml(notice.title)}</h3><p>${escapeHtml(notice.body)}</p><div class="notice-by">Posted by ${escapeHtml(notice.rollNumber || 'classmate')} <span>↗</span></div></article>`).join('') : '<div class="empty-state"><div class="empty-icon">＋</div><div class="empty-title">No notices yet.</div><div class="empty-copy">Add a class notice for everyone to see.</div></div>';
  $('#noticeList').querySelectorAll('.notice-card').forEach((el) => {
    const open = () => {
      const notice = state.notices.find((entry) => entry.id === el.dataset.noticeId);
      if (state.db && (!state.authUser || (!state.isAdmin && notice?.userId !== state.authUser.uid))) { showToast('Only the person who posted this notice can edit or delete it'); return; }
      openNoticeDialog(el.dataset.noticeId);
    };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
  });
}
function showToast(message) {
  const toast = $('#toast'); (document.querySelector('dialog[open]') || document.body).appendChild(toast); toast.textContent = message; toast.classList.add('visible');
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
  fillBatchSelect($('#itemBatchInput'), existing?.batch);
  $('#dateInput').min = localDate();
  dialog.showModal();
  setTimeout(() => $('#titleInput').focus(), 50);
}
function closeDialog() { dialog.close(); state.editingId = null; }
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = form.querySelector('[type="submit"]'); submit.disabled = true;
  const id = state.editingId || crypto.randomUUID();
  const item = { id, title: $('#titleInput').value.trim(), subject: $('#subjectInput').value.trim(), date: $('#dateInput').value, type: form.elements.type.value, batch: $('#itemBatchInput').value, rollNumber: state.rollNumber, name: state.name, userId: state.authUser?.uid || null, updatedAt: Date.now() };
  const original = state.items.find((entry) => entry.id === id);
  if (original) Object.assign(item, { userId: original.userId ?? null, rollNumber: original.rollNumber || '', name: original.name || '' });
  try {
    await persist(item);
    const index = state.items.findIndex((entry) => entry.id === id);
    if (index === -1) state.items.push(item); else state.items[index] = item;
    if (!state.db) saveLocal();
    render(); closeDialog(); showToast(state.db ? 'Saved for your class' : 'Saved on this device');
  } catch (error) { console.error(error); showToast(`Couldn’t save (${error.code || error.message})`); }
  finally { submit.disabled = false; }
});
$('#deleteBtn').addEventListener('click', async () => {
  if (!state.editingId) return;
  try {
    const id = state.editingId;
    const item = state.items.find((entry) => entry.id === id);
    let archiveFailed = false;
    if (item) {
      const archived = { ...item, archivedAt: Date.now(), deleteAfter: Date.now() + HISTORY_MS };
      if (state.db) await state.firebaseFns.setDoc(state.firebaseFns.doc(state.db, 'deadlineHistory', id), archived).catch((error) => { console.warn(error); archiveFailed = true; });
      else {
        const history = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]').filter((entry) => entry.deleteAfter > Date.now());
        history.push(archived);
        localStorage.setItem(ARCHIVE_KEY, JSON.stringify(history));
      }
    }
    await removePersisted(id);
    state.items = state.items.filter((entry) => entry.id !== id);
    if (!state.db) saveLocal();
    render(); closeDialog(); showToast(archiveFailed ? 'Deleted, but no history copy was saved' : 'Moved to history for 30 days');
  }
  catch (error) { console.error(error); showToast(`Couldn’t delete (${error.code || error.message})`); }
});
$('#closeDialog').addEventListener('click', closeDialog);
$('#cancelBtn').addEventListener('click', closeDialog);
dialog.addEventListener('click', (event) => { if (event.target === dialog) closeDialog(); });
document.querySelectorAll('.tab[data-filter]').forEach((tab) => tab.addEventListener('click', () => {
  state.filter = tab.dataset.filter;
  document.querySelectorAll('.tab[data-filter]').forEach((button) => { const active = button === tab; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); });
  render();
}));
function showAdminState() {
  $('#hostControls').classList.toggle('hidden', !state.isAdmin);
  $('#adminKeyField').classList.toggle('hidden', Boolean(state.isAdmin));
  updateProfileFooter();
}
// Account dialog tabs: profile, settings, admin.
function showProfileTab(name) {
  state.profileTab = name;
  document.querySelectorAll('[data-profile-tab]').forEach((button) => { const active = button.dataset.profileTab === name; button.classList.toggle('active', active); button.setAttribute('aria-selected', String(active)); });
  document.querySelectorAll('[data-profile-pane]').forEach((pane) => pane.classList.toggle('hidden', pane.dataset.profilePane !== name));
  updateProfileFooter();
  if (name === 'admin') loadAdmins();
}
function updateProfileFooter() {
  const tab = state.profileTab || 'profile';
  const showSubmit = tab === 'profile' || (tab === 'admin' && !state.isAdmin);
  $('#profileSubmit').classList.toggle('hidden', !showSubmit);
  $('#profileSubmitLabel').textContent = tab === 'admin' ? 'Unlock admin' : 'Save profile';
  $('#cancelLogin').textContent = showSubmit ? 'Cancel' : 'Close';
}
document.querySelectorAll('[data-profile-tab]').forEach((button) => button.addEventListener('click', () => showProfileTab(button.dataset.profileTab)));
// If a required profile field is empty while another tab is showing, bring the profile tab back so the browser can point at it.
$('#loginForm').addEventListener('invalid', () => { if (state.profileTab !== 'profile') showProfileTab('profile'); }, true);
// Everyone signed in can see the names of the class admins (names only).
async function loadAdmins() {
  const list = $('#adminList');
  const message = (text) => { list.replaceChildren(); const li = document.createElement('li'); li.className = 'admin-empty'; li.textContent = text; list.append(li); };
  if (!FIREBASE_CONFIG) { message('Admins appear here when Firebase is connected'); return; }
  if (!state.db || !state.authUser) { message('Sign in to see admins'); return; }
  message('Loading…');
  try {
    const snapshot = await state.firebaseFns.getDocs(state.firebaseFns.collection(state.db, 'admins'));
    const admins = snapshot.docs.map((entry) => ({ mine: entry.id === state.authUser?.uid, name: String(entry.data().name || '').trim() }))
      .sort((x, y) => (x.name ? 0 : 1) - (y.name ? 0 : 1) || x.name.localeCompare(y.name));
    if (!admins.length) { message('No admins yet'); return; }
    list.replaceChildren(...admins.map((admin) => {
      const li = document.createElement('li');
      const label = document.createElement('span');
      label.textContent = admin.name || 'Unnamed admin';
      if (!admin.name) label.className = 'admin-unnamed';
      li.append(label);
      if (admin.mine) { const you = document.createElement('span'); you.className = 'admin-you'; you.textContent = 'YOU'; li.append(you); }
      return li;
    }));
  } catch (error) { console.warn('Could not load admins', error); message('Couldn’t load admins. Publish the latest Firestore rules.'); }
}
// Keep the admin's public display name in step with their saved profile name.
async function syncAdminName() {
  if (!state.isAdmin || !state.db || !state.authUser || !state.name || state.adminDocName === state.name) return;
  try {
    await state.firebaseFns.setDoc(state.firebaseFns.doc(state.db, 'admins', state.authUser.uid), { name: state.name }, { merge: true });
    state.adminDocName = state.name;
  } catch (error) { console.warn('Could not update admin name', error); }
}
function syncThemeChoice() {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  document.querySelectorAll('[data-theme-choice]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === current)));
}
document.querySelectorAll('[data-theme-choice]').forEach((button) => button.addEventListener('click', () => {
  try { localStorage.setItem('classwork.theme', button.dataset.themeChoice); } catch {}
  applyTheme(button.dataset.themeChoice);
}));
$('#saveReminderTime').addEventListener('click', async () => {
  const time = $('#reminderTimeInput').value;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { showToast('Choose a valid notification time'); return; }
  if (!state.authUser || !state.profile?.batch) { showToast('Sign in and save your class batch first'); return; }
  try {
    const updatedProfile = { ...state.profile, reminderTime: time, updatedAt: Date.now() };
    if (state.db) await state.firebaseFns.setDoc(state.firebaseFns.doc(state.db, 'users', state.authUser.uid), { reminderTime: time, updatedAt: updatedProfile.updatedAt }, { merge: true });
    state.profile = updatedProfile;
    localStorage.setItem(PROFILE_KEY, JSON.stringify(updatedProfile));
    localStorage.setItem(REMINDER_TIME_KEY, time);
    if (localStorage.getItem(REMINDER_KEY) === '1') {
      if (nativeNotifications()) await syncNativeReminders();
      else await registerWebReminderToken('09:00');
    }
    refreshReminderStatus();
    showToast(`Reminder time saved: ${time}`);
  } catch (error) { console.error(error); showToast(error.message || 'Could not save the reminder time'); }
});
$('#enableReminders').addEventListener('click', async () => {
  const plugin = nativeNotifications();
  if (!state.authUser || !state.profile?.batch) { showToast('Sign in and save your class batch first'); return; }
  if (!plugin) {
    try {
      if (localStorage.getItem(REMINDER_KEY) === '1') {
        const response = await fetch(apiUrl('/api/reminders'), { method: 'DELETE', headers: { Authorization: `Bearer ${await state.authUser.getIdToken()}` } });
        if (!response.ok) throw new Error('Could not turn off web reminders.');
        if (state.messagingFns?.deleteToken) await state.messagingFns.deleteToken(state.messaging).catch(() => {});
        localStorage.removeItem(REMINDER_KEY);
        refreshReminderStatus();
        showToast('Web deadline reminders turned off');
        return;
      }
      if (!('Notification' in window) || !('serviceWorker' in navigator)) throw new Error('This browser does not support web notifications.');
      if (!state.messaging || !state.messagingFns) throw new Error('Firebase push is unavailable. Check the VAPID key and browser support.');
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow notifications in your browser settings.');
      await registerWebReminderToken('09:00');
      localStorage.setItem(REMINDER_KEY, '1');
      refreshReminderStatus();
      showToast('Web reminders enabled for around 09:00 IST');
    } catch (error) { console.error(error); showToast(error.message || 'Could not enable web reminders'); }
    return;
  }
  try {
    if (localStorage.getItem(REMINDER_KEY) === '1') {
      const permission = await plugin.checkPermissions();
      if (permission.display !== 'granted') {
        const restored = await plugin.requestPermissions();
        if (restored.display !== 'granted') { showToast('Allow notifications in Android settings to receive reminders'); return; }
        const result = await syncNativeReminders();
        refreshReminderStatus();
        showToast(result.scheduled ? `${result.scheduled} deadline reminders restored` : result.awaitingData ? 'Waiting for your class data; reminders will schedule when it loads' : 'No upcoming deadlines to remind you about');
        return;
      }
      const oldIds = JSON.parse(localStorage.getItem(REMINDER_IDS_KEY) || '[]');
      if (oldIds.length) await plugin.cancel({ notifications: oldIds.map((id) => ({ id })) });
      localStorage.removeItem(REMINDER_IDS_KEY);
      localStorage.removeItem(REMINDER_KEY);
      refreshReminderStatus();
      showToast('Deadline reminders turned off');
      return;
    }
    let permission = await plugin.checkPermissions();
    if (permission.display !== 'granted') permission = await plugin.requestPermissions();
    if (permission.display !== 'granted') { showToast('Allow notifications in your device settings'); return; }
    localStorage.setItem(REMINDER_KEY, '1');
    const result = await syncNativeReminders();
    refreshReminderStatus();
    showToast(result?.scheduled ? `${result.scheduled} deadline reminders scheduled` : result?.permissionRequired ? 'Allow Android notifications and try again' : result?.awaitingData ? 'Waiting for your class data; reminders will schedule when it loads' : 'No upcoming deadlines to remind you about');
  } catch (error) { console.error(error); showToast(error.message || 'Could not update reminders'); }
});
$('#exactReminderAccess').addEventListener('click', async () => {
  const plugin = nativeNotifications();
  if (!plugin) return;
  try {
    await plugin.changeExactNotificationSetting();
    const setting = await plugin.checkExactNotificationSetting();
    if (setting.exact_alarm === 'granted' && localStorage.getItem(REMINDER_KEY) === '1') {
      const result = await syncNativeReminders();
      showToast(result.scheduled ? 'Precise background reminders enabled' : 'Precise reminder timing enabled');
    } else showToast('Allow “Alarms & reminders” for Classwork to enable precise timing');
    refreshReminderStatus();
  } catch (error) {
    console.error(error);
    showToast(error.message || 'Could not open Android alarm settings');
  }
});
function openProfile(tab) {
  showProfileTab(typeof tab === 'string' ? tab : 'profile');
  showAdminState();
  $('#nameInput').value = state.name;
  $('#rollInput').value = state.rollNumber;
  $('#batchInput').value = state.batch;
  $('#batchInput').disabled = Boolean(state.db && state.profile?.batch && !state.isAdmin);
  $('#signedAccount').textContent = state.authUser?.email || (FIREBASE_CONFIG ? 'Sign in with Google to link this profile' : 'Local preview (Firebase is not configured)');
  $('#googleLabel').textContent = state.authUser ? 'Signed in with Google' : 'Continue with Google';
  $('#currentRoll').textContent = state.profile ? `${state.profile.name} · ${state.profile.rollNumber}` : 'Profile not saved';
  refreshReminderStatus();
  syncThemeChoice();
  if (!$('#loginDialog').open) $('#loginDialog').showModal();
}
$('#profileBtn').addEventListener('click', () => openProfile('profile'));
$('#settingsBtn').addEventListener('click', () => openProfile('settings'));
$('#googleSignIn').addEventListener('click', async () => {
  if (!FIREBASE_CONFIG || !state.auth) { showToast('Firebase is not configured for this deployment'); return; }
  try {
    const { GoogleAuthProvider, signInWithPopup } = state.firebaseFns;
    let result;
    if (window.Capacitor?.isNativePlatform?.()) {
      const nativeAuth = window.ClassworkNativePlugins?.FirebaseAuthentication;
      if (!nativeAuth) throw new Error('Native Google sign-in is not available in this app build');
      const nativeResult = await nativeAuth.signInWithGoogle({ skipNativeAuth: true });
      const credential = GoogleAuthProvider.credential(nativeResult.credential?.idToken);
      result = await state.firebaseFns.signInWithCredential(state.auth, credential);
    } else result = await signInWithPopup(state.auth, new GoogleAuthProvider());
    state.authUser = result.user;
    state.profile = null;
    state.name = result.user.displayName || '';
    state.rollNumber = '';
    state.batch = '';
    $('#batchInput').value = '';
    $('#nameInput').value = state.name;
    $('#rollInput').value = '';
    $('#signedAccount').textContent = result.user.email || 'Google account connected';
    $('#googleLabel').textContent = 'Signed in with Google';
    const saved = await state.firebaseFns.getDoc(state.firebaseFns.doc(state.db, 'users', result.user.uid));
    if (saved.exists()) {
      state.profile = saved.data();
      state.name = state.profile.name;
      state.rollNumber = state.profile.rollNumber;
      $('#nameInput').value = state.name;
      $('#rollInput').value = state.rollNumber;
      state.batch = state.profile.batch || '';
      $('#batchInput').value = state.batch;
      $('#currentRoll').textContent = `${state.name} · ${state.rollNumber}`;
    }
    showToast(saved.exists() ? 'Your class profile is connected' : 'Now add your name and roll number');
  } catch (error) { console.error(error); showToast(error.code === 'auth/unauthorized-domain' ? 'Add this site’s domain to Firebase Auth authorized domains' : 'Google sign-in failed. Check Firebase Auth settings.'); }
});
$('#rollInput').addEventListener('input', (event) => { event.target.value = event.target.value.replace(/\D/g, ''); });
$('#loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  if (state.profileTab === 'admin' && !$('#hostKeyInput').value) { showToast('Enter the admin key first'); return; }
  if (FIREBASE_CONFIG && !state.authUser) { showToast('Continue with Google before saving your profile'); return; }
  state.name = $('#nameInput').value.trim();
  state.rollNumber = $('#rollInput').value.trim();
  if (!/^\d+$/.test(state.rollNumber)) { showToast('Roll number must contain digits only'); $('#rollInput').focus(); return; }
  const profile = { uid: state.authUser?.uid || null, name: state.name, rollNumber: state.rollNumber, batch: $('#batchInput').value, email: state.authUser?.email || '', reminderTime: reminderTime(), updatedAt: Date.now() };
  try {
    if (state.db && state.authUser) await state.firebaseFns.setDoc(state.firebaseFns.doc(state.db, 'users', state.authUser.uid), profile, { merge: true });
    state.profile = profile;
    state.batch = profile.batch;
    state.restartSync?.();
    render();
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
    localStorage.setItem(NAME_KEY, state.name);
    localStorage.setItem(ROLL_KEY, state.rollNumber);
  } catch (error) { console.error(error); showToast('Couldn’t save profile. Check Firestore rules.'); return; }
  localStorage.setItem(ROLL_KEY, state.rollNumber);
  $('#avatarInitial').textContent = state.name.slice(0, 1).toUpperCase() || 'C';
  $('#currentRoll').textContent = `${state.name} · ${state.rollNumber}`;
  syncAdminName();
  const key = $('#hostKeyInput').value;
  if (key) {
    try {
      if (!state.authUser) throw new Error('Sign in with Google first');
      const response = await fetch(apiUrl('/api/host'), { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await state.authUser.getIdToken()}` }, body: JSON.stringify({ key }) });
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || `Admin request failed (${response.status})`);
      state.isAdmin = true;
      state.restartSync?.();
      $('#hostKeyInput').value = '';
      showAdminState();
      syncAdminName();
      render();
    } catch (error) { showToast(error.message); return; }
  }
  $('#loginDialog').close();
  showToast(key ? 'You are now an admin' : 'Name and roll number saved to your account');
});
$('#closeLogin').addEventListener('click', () => $('#loginDialog').close());
$('#cancelLogin').addEventListener('click', () => $('#loginDialog').close());
$('#managePeopleBtn').addEventListener('click', async () => {
  const rollNumber = prompt('Enter the roll number to remove from the class board:');
  if (!rollNumber) return;
  try {
    const response = await fetch(apiUrl('/api/host'), { method: 'DELETE', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await state.authUser.getIdToken()}` }, body: JSON.stringify({ rollNumber: rollNumber.trim().toUpperCase() }) });
    if (!response.ok) throw new Error('Could not remove classmate');
    showToast('Classmate removed from the board');
  } catch (error) { showToast('Could not remove classmate'); }
});
$('#restoreLegacyBtn').addEventListener('click', async () => {
  if (!state.isAdmin || !state.authUser) { showToast('Admin access is required'); return; }
  const button = $('#restoreLegacyBtn');
  button.disabled = true;
  try {
    const response = await fetch(apiUrl('/api/host'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await state.authUser.getIdToken()}` },
      body: JSON.stringify({ action: 'restore-legacy-whole-class' })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not restore older class posts');
    showToast(result.restored ? `Restored ${result.restored} older whole-class posts` : 'No older whole-class posts need restoring');
  } catch (error) {
    console.error(error);
    showToast(error.message || 'Could not restore older class posts');
  } finally { button.disabled = false; }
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
  fillBatchSelect($('#noticeBatchInput'), item?.batch);
  $('#deleteNoticeBtn').classList.toggle('hidden', !item);
  $('#noticeDialog').showModal();
  setTimeout(() => $('#noticeTitleInput').focus(), 50);
}
function addNew() {
  if (state.db && !state.authUser) { openProfile(); showToast('Sign in with Google first'); return; }
  if (state.board === 'notices') openNoticeDialog(); else openDialog();
}
$('#addBtn').addEventListener('click', addNew);
$('#closeNoticeDialog').addEventListener('click', () => $('#noticeDialog').close());
$('#cancelNoticeBtn').addEventListener('click', () => $('#noticeDialog').close());
$('#noticeForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const id = state.editingNoticeId || crypto.randomUUID();
  const notice = { id, title: $('#noticeTitleInput').value.trim(), body: $('#noticeBodyInput').value.trim(), batch: $('#noticeBatchInput').value, rollNumber: state.rollNumber, name: state.name, userId: state.authUser?.uid || null, updatedAt: Date.now() };
  const original = state.notices.find((entry) => entry.id === id);
  if (original) Object.assign(notice, { userId: original.userId ?? null, rollNumber: original.rollNumber || '', name: original.name || '' });
  try {
    if (state.db) await state.firebaseFns.setDoc(state.firebaseFns.doc(state.db, NOTICE_COLLECTION, id), notice);
    const i = state.notices.findIndex((entry) => entry.id === id);
    if (i < 0) state.notices.push(notice); else state.notices[i] = notice;
    if (!state.db) localStorage.setItem(NOTICE_KEY, JSON.stringify(state.notices));
    $('#noticeDialog').close(); render(); showToast('Notice saved');
  } catch (error) { console.error(error); showToast(`Couldn’t save the notice (${error.code || error.message})`); }
});
$('#deleteNoticeBtn').addEventListener('click', async () => {
  const id = state.editingNoticeId;
  try {
    if (state.db) await state.firebaseFns.deleteDoc(state.firebaseFns.doc(state.db, NOTICE_COLLECTION, id));
    state.notices = state.notices.filter((entry) => entry.id !== id);
    if (!state.db) localStorage.setItem(NOTICE_KEY, JSON.stringify(state.notices));
    $('#noticeDialog').close(); render(); showToast('Notice deleted');
  } catch (error) { console.error(error); showToast(`Couldn’t delete the notice (${error.code || error.message})`); }
});
document.addEventListener('keydown', (event) => { if (event.key.toLowerCase() === 'n' && !event.ctrlKey && !event.metaKey && !event.altKey && !document.querySelector('dialog[open]') && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) { event.preventDefault(); addNew(); } });

async function initialize() {
  $('#avatarInitial').textContent = state.rollNumber ? state.rollNumber.slice(-1) : 'C';
  $('#currentRoll').textContent = state.rollNumber || 'Not signed in';
  if (!FIREBASE_CONFIG) {
    state.remindersDataReady = true;
    $('.footer-note').textContent = 'Not connected to Firebase. Posts are saved in this browser only.';
    try { state.items = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || sampleItems; state.notices = JSON.parse(localStorage.getItem(NOTICE_KEY) || '[]'); } catch { state.items = sampleItems; state.notices = []; }
    const archive = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || '[]').filter((entry) => entry.deleteAfter > Date.now());
    localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive));
    render(); return;
  }
  try {
    const version = FIREBASE_SDK_VERSION;
    const [{ initializeApp }, { getAuth, GoogleAuthProvider, signInWithPopup, signInWithCredential, onAuthStateChanged }, { getFirestore, collection, onSnapshot, doc, setDoc, deleteDoc, getDoc, getDocs, query, where }] = await Promise.all([import(`https://www.gstatic.com/firebasejs/${version}/firebase-app.js`), import(`https://www.gstatic.com/firebasejs/${version}/firebase-auth.js`), import(`https://www.gstatic.com/firebasejs/${version}/firebase-firestore.js`)]);
    const app = initializeApp(FIREBASE_CONFIG);
    state.db = getFirestore(app);
    state.auth = getAuth(app);
    state.firebaseFns = { collection, onSnapshot, doc, setDoc, deleteDoc, getDoc, getDocs, query, where, GoogleAuthProvider, signInWithPopup, signInWithCredential };
    try {
      const messagingSdk = await import(`https://www.gstatic.com/firebasejs/${version}/firebase-messaging.js`);
      if (await messagingSdk.isSupported()) {
        state.messaging = messagingSdk.getMessaging(app);
        state.messagingFns = { getToken: messagingSdk.getToken, deleteToken: messagingSdk.deleteToken };
        messagingSdk.onMessage(state.messaging, (payload) => {
          if (!('Notification' in window) || Notification.permission !== 'granted') return;
          new Notification(payload.notification?.title || 'Classwork reminder', { body: payload.notification?.body || 'A deadline is due tomorrow.' });
        });
      }
    } catch (error) { console.warn('Firebase web push is unavailable in this browser.', error); }
    let stopSync = [];
    const syncTargets = [[COLLECTION, 'items', 'Couldn’t sync the class board'], [NOTICE_COLLECTION, 'notices', 'Couldn’t sync class notices']];
    // Every normal board view asks Firestore only for whole-class posts plus the selected batch.
    // This keeps admins' regular board view scoped too; Firestore still permits admins to manage records.
    state.restartSync = () => {
      stopSync.forEach((stop) => stop());
      stopSync = [];
      state.remindersDataReady = false;
      state.deadlineBatchesLoaded = new Set();
      state.items = []; state.notices = [];
      if (!state.authUser) return;
      const batches = state.batch ? ['all', state.batch] : ['all'];
      for (const [name, key, failMessage] of syncTargets) {
        const results = new Map();
        for (const batch of batches) {
          const source = batch ? query(collection(state.db, name), where('batch', '==', batch)) : collection(state.db, name);
          stopSync.push(onSnapshot(source, { includeMetadataChanges: true }, (snapshot) => {
            results.set(batch, snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })));
            state[key] = [...results.values()].flat();
            if (key === 'items' && !snapshot.metadata.fromCache) {
              state.deadlineBatchesLoaded.add(batch);
              if (state.deadlineBatchesLoaded.size === batches.length) state.remindersDataReady = true;
            }
            render();
          }, (error) => { console.error(error); showToast(`${failMessage} (${error.code})`); }));
        }
      }
    };
    const cleanHistory = async (user) => {
      try {
        const expired = await getDocs(query(collection(state.db, 'deadlineHistory'), where('userId', '==', user.uid)));
        await Promise.all(expired.docs.filter((entry) => entry.data().deleteAfter <= Date.now()).map((entry) => deleteDoc(entry.ref)));
      } catch (error) { console.warn('History cleanup will retry later.', error); }
    };
    onAuthStateChanged(state.auth, async (user) => {
      state.authUser = user;
      state.isAdmin = false;
      if (!user && !document.querySelector('dialog[open]')) { openProfile(); showToast('Please sign in first'); }
      state.restartSync();
      render();
      if (!user) return;
      try { const adminSnap = await getDoc(doc(state.db, 'admins', user.uid)); state.isAdmin = adminSnap.exists(); state.adminDocName = adminSnap.data()?.name || ''; showAdminState(); } catch (error) { console.warn('Admin check failed', error); }
      try {
        const profileDoc = await getDoc(doc(state.db, 'users', user.uid));
        if (profileDoc.exists()) {
          state.profile = profileDoc.data();
          state.name = state.profile.name || user.displayName || '';
          state.rollNumber = state.profile.rollNumber || '';
          state.batch = state.profile.batch || '';
          localStorage.setItem(REMINDER_TIME_KEY, state.profile.reminderTime || '09:00');
          if ($('#reminderTimeInput')) $('#reminderTimeInput').value = state.profile.reminderTime || '09:00';
          localStorage.setItem(REMINDER_TIME_KEY, state.profile.reminderTime || '09:00');
          if ($('#reminderTimeInput')) $('#reminderTimeInput').value = state.profile.reminderTime || '09:00';
          localStorage.setItem(REMINDER_TIME_KEY, state.profile.reminderTime || '09:00');
          if ($('#reminderTimeInput')) $('#reminderTimeInput').value = state.profile.reminderTime || '09:00';
          if (!state.batch) { if (!$('#loginDialog').open) openProfile(); $('#batchInput').value = ''; showToast('Choose your batch'); }
          localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
          localStorage.setItem(NAME_KEY, state.name);
          localStorage.setItem(ROLL_KEY, state.rollNumber);
          $('#avatarInitial').textContent = state.name.slice(0, 1).toUpperCase() || 'C';
          $('#currentRoll').textContent = `${state.name} · ${state.rollNumber}`;
          syncAdminName();
        } else {
          state.profile = null;
          state.name = user.displayName || '';
          state.rollNumber = '';
          state.batch = '';
          if (!$('#loginDialog').open) openProfile();
          $('#batchInput').value = '';
          $('#nameInput').value = state.name;
          $('#rollInput').value = '';
          $('#currentRoll').textContent = 'Profile not saved';
        }
      } catch (error) { console.error('Could not load account profile', error); }
      // Start the board only now that we know who is an admin and which batch they belong to.
      state.restartSync();
      render();
      cleanHistory(user);
    });
  } catch (error) {
    console.error(error);
    try { state.items = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') || sampleItems; } catch { state.items = sampleItems; }
    render(); showToast('Firebase couldn’t connect; showing saved deadlines');
  }
}
let shownDay = localDate();
setInterval(() => { if (localDate() !== shownDay) { shownDay = localDate(); render(); } }, 60000);
function refreshNativeRemindersOnResume() {
  if (document.visibilityState !== 'visible' || !nativeNotifications() || localStorage.getItem(REMINDER_KEY) !== '1') return;
  refreshReminderStatus();
  queueNativeReminderSync();
}
document.addEventListener('visibilitychange', refreshNativeRemindersOnResume);
window.addEventListener('focus', refreshNativeRemindersOnResume);
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  $('#themeBtn').textContent = theme === 'dark' ? '☀ Light' : '☾ Dark';
  syncThemeChoice();
  $('meta[name="theme-color"]').content = theme === 'dark' ? '#12130f' : '#fafaf9';
}
$('#themeBtn').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('classwork.theme', theme);
  applyTheme(theme);
});
applyTheme(document.documentElement.dataset.theme || 'light');
initialize();
