// ============ Состояние ============
const STORAGE_KEY = 'calendar-events';
const CATEGORY_COLORS = {
  default: '#4f46e5', work: '#ea580c', personal: '#16a34a', important: '#dc2626',
};

let current = new Date();
let selectedKey = null;
let events = {};
let searchQuery = '';
let notificationsEnabled = false;
let reminderTimers = [];

// Режим отображения (false = сетка, true = список)
let isListView = false;

let authToken = localStorage.getItem('calendar-token') || null;
let currentUser = localStorage.getItem('calendar-user') || null;

// ============ Элементы DOM ============
const grid = document.getElementById('grid');
const listView = document.getElementById('listView');
const monthLabel = document.getElementById('monthLabel');
const overlay = document.getElementById('overlay');
const eventListEl = document.getElementById('eventList');
const emptyMsg = document.getElementById('emptyMsg');
const formTitle = document.getElementById('formTitle');
const editIndexInput = document.getElementById('editIndex');
const titleInput = document.getElementById('titleInput');
const timeInput = document.getElementById('timeInput');
const categorySelect = document.getElementById('categorySelect');
const repeatSelect = document.getElementById('repeatSelect');
const durationSelect = document.getElementById('durationSelect');
const saveBtn = document.getElementById('saveBtn');
const cancelBtn = document.getElementById('cancelBtn');
const searchInput = document.getElementById('searchInput');
const notifyBtn = document.getElementById('notifyBtn');
const listViewBtn = document.getElementById('listViewBtn');

// ============ Хранилище и API ============
async function loadEvents() {
  try {
    const response = await fetch('/api/events', {
      headers: { 'Authorization': 'Bearer ' + authToken }
    });
    if (!response.ok) throw new Error('Network error');
    return await response.json();
  } catch (e) { return {}; }
}

async function saveEvents() {
  if (!authToken) return;
  try {
    await fetch('/api/events', {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + authToken 
      },
      body: JSON.stringify(events)
    });
  } catch (e) { console.error('Ошибка сохранения', e); }
}

const savedTheme = localStorage.getItem('calendar-theme');
if (savedTheme === 'dark') { document.body.classList.add('dark'); }

// ============ Утилиты дат ============
function pad(n) { return String(n).padStart(2, '0'); }
function toKey(date) { return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`; }
function parseKey(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); }

function matchesRepeat(baseKey, repeat, targetKey, exceptions) {
  if (baseKey === targetKey) return true;
  if (!repeat || repeat === 'none') return false;
  if (exceptions && exceptions.includes(targetKey)) return false;
  const b = parseKey(baseKey); const t = parseKey(targetKey);
  if (t < b) return false;
  switch (repeat) {
    case 'daily': return true;
    case 'weekly': return b.getDay() === t.getDay();
    case 'monthly': return b.getDate() === t.getDate();
    case 'yearly': return b.getDate() === t.getDate() && b.getMonth() === t.getMonth();
  }
  return false;
}

function eventsForDay(key) {
  const result = [];
  for (const [baseKey, list] of Object.entries(events)) {
    for (const ev of list) {
      if (matchesRepeat(baseKey, ev.repeat, key, ev.exceptions)) {
        if (searchQuery && !ev.title.toLowerCase().includes(searchQuery.toLowerCase())) continue;
        result.push({ ...ev, _baseKey: baseKey });
      }
    }
  }
  return result.sort((a, b) => (a.time || '').localeCompare(b.time || ''));
}

// ============ Рендер Сетки ============
const weekdays = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];

function render() {
  const year = current.getFullYear();
  const month = current.getMonth();
  monthLabel.textContent = current.toLocaleString('ru-RU', { month: 'long', year: 'numeric' });
  grid.innerHTML = '';
  weekdays.forEach(w => {
    const el = document.createElement('div'); el.className = 'weekday'; el.textContent = w; grid.appendChild(el);
  });
  const firstDay = new Date(year, month, 1);
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrev = new Date(year, month, 0).getDate();
  for (let i = startOffset - 1; i >= 0; i--) {
    const d = daysInPrev - i; const date = new Date(year, month - 1, d);
    grid.appendChild(makeDay(date.getDate(), 'other-month', toKey(date)));
  }
  const today = new Date();
  for (let d = 1; d <= daysInMonth; d++) {
    const isToday = d === today.getDate() && month === today.getMonth() && year === today.getFullYear();
    const date = new Date(year, month, d);
    grid.appendChild(makeDay(d, isToday ? 'today' : '', toKey(date)));
  }
}

function makeDay(num, cls, key) {
  const el = document.createElement('div');
  el.className = 'day ' + cls; el.dataset.key = key;
  const numEl = document.createElement('div'); numEl.className = 'num'; numEl.textContent = num; el.appendChild(numEl);
  const list = eventsForDay(key);
  list.slice(0, 2).forEach(ev => {
    const eventEl = document.createElement('div');
    eventEl.className = 'event cat-' + (ev.category || 'default');
    if (ev.repeat && ev.repeat !== 'none') eventEl.classList.add('repeat-badge');
    eventEl.textContent = (ev.time ? ev.time + ' ' : '') + ev.title;
    el.appendChild(eventEl);
  });
  if (list.length > 2) {
    const more = document.createElement('div'); more.className = 'event more'; more.style.background = '#bbb';
    more.textContent = '+' + (list.length - 2) + ' ещё'; el.appendChild(more);
  }
  el.addEventListener('click', () => openModal(key));
  return el;
}

// ============ Рендер Списка (НОВОЕ) ============
function renderListView() {
  const year = current.getFullYear();
  const month = current.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  
  listView.innerHTML = '';
  let hasEvents = false;

  for (let d = 1; d <= daysInMonth; d++) {
    const date = new Date(year, month, d);
    const key = toKey(date);
    const dayEvents = eventsForDay(key);
    
    if (dayEvents.length === 0) continue;
    hasEvents = true;

    const dayBlock = document.createElement('div');
    dayBlock.className = 'list-day';

    const header = document.createElement('div');
    header.className = 'list-day-header';
    header.textContent = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' });
    dayBlock.appendChild(header);

    dayEvents.forEach(ev => {
      const eventRow = document.createElement('div');
      eventRow.className = 'list-event';
      
      const dot = document.createElement('div');
      dot.className = 'list-event-dot';
      dot.style.background = CATEGORY_COLORS[ev.category || 'default'];
      eventRow.appendChild(dot);

      const time = document.createElement('div');
      time.className = 'list-event-time';
      time.textContent = ev.time || '';
      eventRow.appendChild(time);

      const title = document.createElement('div');
      title.className = 'list-event-title';
      title.textContent = ev.title;
      eventRow.appendChild(title);

      eventRow.addEventListener('click', () => openModal(key));
      dayBlock.appendChild(eventRow);
    });

    listView.appendChild(dayBlock);
  }

  if (!hasEvents) {
    const empty = document.createElement('div');
    empty.className = 'empty-list-msg';
    empty.textContent = 'В этом месяце нет событий';
    listView.appendChild(empty);
  }
}

// ============ Модальное окно ============
function openModal(key) {
  selectedKey = key;
  const date = parseKey(key);
  document.getElementById('modalTitle').textContent = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
  resetForm(); renderEventList(); overlay.classList.add('active'); titleInput.focus();
}
function closeModal() { overlay.classList.remove('active'); selectedKey = null; }
function resetForm() {
  editIndexInput.value = '-1'; titleInput.value = ''; timeInput.value = '';
  categorySelect.value = 'default'; repeatSelect.value = 'none'; durationSelect.value = '60';
  formTitle.textContent = 'Новое событие'; saveBtn.textContent = 'Добавить';
}

function renderEventList() {
  eventListEl.innerHTML = '';
  const list = selectedKey ? eventsForDay(selectedKey) : [];
  if (list.length === 0) { emptyMsg.style.display = 'block'; return; }
  emptyMsg.style.display = 'none';
  list.forEach(ev => {
    const li = document.createElement('li');
    const left = document.createElement('span');
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.background = CATEGORY_COLORS[ev.category || 'default'];
    left.appendChild(dot); left.appendChild(document.createTextNode((ev.time ? ev.time + ' — ' : '') + ev.title));
    li.appendChild(left);
    const actions = document.createElement('span'); actions.className = 'li-actions';
    const isBase = ev._baseKey === selectedKey;
    if (isBase) {
      const editBtn = document.createElement('button'); editBtn.className = 'edit'; editBtn.textContent = '✎';
      editBtn.addEventListener('click', (event) => { event.stopPropagation(); editEvent(ev); }); actions.appendChild(editBtn);
      const delBtn = document.createElement('button'); delBtn.className = 'del'; delBtn.textContent = '✕';
      delBtn.addEventListener('click', (event) => { event.stopPropagation(); deleteEvent(ev); }); actions.appendChild(delBtn);
    } else {
      const hint = document.createElement('span'); hint.style.fontSize = '11px'; hint.style.color = '#999'; hint.textContent = 'из ' + ev._baseKey;
      actions.appendChild(hint);
      const skipBtn = document.createElement('button'); skipBtn.className = 'del'; skipBtn.textContent = '✕';
      skipBtn.addEventListener('click', (event) => { event.stopPropagation(); skipOccurrence(ev, selectedKey); }); actions.appendChild(skipBtn);
    }
    li.appendChild(actions); eventListEl.appendChild(li);
  });
}

function editEvent(ev) {
  const list = events[ev._baseKey];
  const idx = list.findIndex(x => x.title === ev.title && (x.time || '') === (ev.time || '') && (x.category || 'default') === (ev.category || 'default') && (x.repeat || 'none') === (ev.repeat || 'none'));
  if (idx === -1) return;
  editIndexInput.value = idx; titleInput.value = ev.title; timeInput.value = ev.time || '';
  categorySelect.value = ev.category || 'default'; repeatSelect.value = ev.repeat || 'none'; durationSelect.value = ev.duration || '60';
  formTitle.textContent = 'Редактирование'; saveBtn.textContent = 'Сохранить'; titleInput.focus();
}

function saveEvent() {
  const title = titleInput.value.trim();
  if (!title) { titleInput.focus(); return; }
  const ev = { title, time: timeInput.value, category: categorySelect.value, repeat: repeatSelect.value, duration: Number(durationSelect.value) };
  if (!events[selectedKey]) events[selectedKey] = [];
  const idx = Number(editIndexInput.value);
  if (idx >= 0) {
    const oldEv = events[selectedKey][idx];
    if (oldEv.exceptions) ev.exceptions = oldEv.exceptions;
    events[selectedKey][idx] = ev;
  } else { events[selectedKey].push(ev); }
  events[selectedKey].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  saveEvents(); resetForm(); renderEventList(); 
  if (isListView) renderListView(); else render();
  scheduleReminders();
}

function deleteEvent(ev) {
  const list = events[ev._baseKey];
  if (!list) return;
  if (ev.repeat && ev.repeat !== 'none') { if (!confirm(`Это повторяющееся событие. Удалить ВСЮ серию?`)) return; }
  const idx = list.findIndex(x => x.title === ev.title && (x.time || '') === (ev.time || '') && (x.category || 'default') === (ev.category || 'default') && (x.repeat || 'none') === (ev.repeat || 'none'));
  if (idx === -1) return;
  list.splice(idx, 1); if (list.length === 0) delete events[ev._baseKey];
  saveEvents(); renderEventList(); 
  if (isListView) renderListView(); else render();
  scheduleReminders();
}

function skipOccurrence(ev, dayKey) {
  const list = events[ev._baseKey];
  if (!list) return;
  const base = list.find(x => x.title === ev.title && (x.time || '') === (ev.time || '') && (x.category || 'default') === (ev.category || 'default') && (x.repeat || 'none') === (ev.repeat || 'none'));
  if (!base) return;
  if (!base.exceptions) base.exceptions = [];
  if (!base.exceptions.includes(dayKey)) base.exceptions.push(dayKey);
  saveEvents(); renderEventList(); 
  if (isListView) renderListView(); else render();
  scheduleReminders();
}

// ============ Слушатели интерфейса ============
document.getElementById('prevBtn').addEventListener('click', () => { 
  current.setMonth(current.getMonth() - 1); 
  if (isListView) renderListView(); else render(); 
});
document.getElementById('nextBtn').addEventListener('click', () => { 
  current.setMonth(current.getMonth() + 1); 
  if (isListView) renderListView(); else render(); 
});
document.getElementById('todayBtn').addEventListener('click', () => { 
  current = new Date(); 
  if (isListView) renderListView(); else render(); 
});

// Переключатель режима Список/Сетка
listViewBtn.addEventListener('click', () => {
  isListView = !isListView;
  if (isListView) {
    grid.style.display = 'none';
    listView.style.display = 'flex';
    listViewBtn.classList.add('active');
    renderListView();
  } else {
    grid.style.display = 'grid';
    listView.style.display = 'none';
    listViewBtn.classList.remove('active');
    render();
  }
});

document.getElementById('themeBtn').addEventListener('click', () => { document.body.classList.toggle('dark'); const isDark = document.body.classList.contains('dark'); localStorage.setItem('calendar-theme', isDark ? 'dark' : 'light'); });
searchInput.addEventListener('input', (event) => { searchQuery = event.target.value.trim(); if (isListView) renderListView(); else render(); });
cancelBtn.addEventListener('click', closeModal);
saveBtn.addEventListener('click', saveEvent);
titleInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') saveEvent(); });
overlay.addEventListener('click', (event) => { if (event.target === overlay) closeModal(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') closeModal(); });

// ============ Экспорт / Импорт ============
document.getElementById('exportBtn').addEventListener('click', () => { const blob = new Blob([JSON.stringify(events, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'calendar-events-' + toKey(new Date()) + '.json'; a.click(); URL.revokeObjectURL(url); });
document.getElementById('importBtn').addEventListener('click', () => { document.getElementById('importFile').click(); });
document.getElementById('importFile').addEventListener('change', (event) => {
  const file = event.target.files[0]; if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let data;
    try { data = JSON.parse(reader.result); if (typeof data !== 'object' || Array.isArray(data)) throw new Error('bad'); } catch { alert('Некорректный файл'); event.target.value = ''; return; }
    const merge = confirm('Импортировать данные.\n\nOK — слить с текущими\nОтмена — заменить текущие');
    if (merge) {
      let added = 0;
      for (const [key, list] of Object.entries(data)) {
        if (!Array.isArray(list)) continue; if (!events[key]) events[key] = [];
        for (const ev of list) {
          const dup = events[key].some(x => x.title === ev.title && (x.time || '') === (ev.time || '') && (x.category || 'default') === (ev.category || 'default') && (x.repeat || 'none') === (ev.repeat || 'none'));
          if (!dup) { events[key].push(ev); added++; }
        }
        events[key].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
      }
      alert('Слияние завершено. Добавлено событий: ' + added);
    } else { events = data; alert('Данные заменены'); }
    saveEvents(); 
    if (isListView) renderListView(); else render();
    scheduleReminders();
  };
  reader.readAsText(file); event.target.value = '';
});

document.getElementById('exportIcsBtn').addEventListener('click', () => {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//MyCalendar//RU', 'CALSCALE:GREGORIAN'];
  const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  for (const [key, list] of Object.entries(events)) {
    for (const ev of list) {
      const [hh, mm] = (ev.time || '00:00').split(':').map(Number);
      const [y, m, d] = key.split('-').map(Number);
      const start = new Date(y, m - 1, d, hh, mm);
      const durationMs = (ev.duration || 60) * 60 * 1000;
      const end = new Date(start.getTime() + durationMs);
      const fmt = (dt) => dt.getFullYear() + pad(dt.getMonth() + 1) + pad(dt.getDate()) + 'T' + pad(dt.getHours()) + pad(dt.getMinutes()) + '00';
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + key + '-' + Math.random().toString(36).slice(2) + '@mycal');
      lines.push('DTSTAMP:' + now); lines.push('DTSTART:' + fmt(start)); lines.push('DTEND:' + fmt(end));
      lines.push('SUMMARY:' + escapeIcs(ev.title));
      if (ev.category) lines.push('CATEGORIES:' + escapeIcs(ev.category));
      if (ev.repeat && ev.repeat !== 'none') {
        const freq = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' }[ev.repeat];
        if (freq) lines.push('RRULE:FREQ=' + freq);
      }
      if (ev.exceptions) { ev.exceptions.forEach(ex => { const [ey, em, ed] = ex.split('-').map(Number); lines.push('EXDATE:' + ey + pad(em) + pad(ed) + 'T' + pad(hh) + pad(mm) + '00'); }); }
      lines.push('END:VEVENT');
    }
  }
  lines.push('END:VCALENDAR');
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar' });
  const url = URL.createObjectURL(blob); const a = document.createElement('a');
  a.href = url; a.download = 'calendar-' + toKey(new Date()) + '.ics'; a.click(); URL.revokeObjectURL(url);
});
function escapeIcs(s) { return String(s).replace(/\\/g, '\\\\').replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\n/g, '\\n'); }

// ============ Напоминания (Локальные) ============
notifyBtn.addEventListener('click', async () => {
  if (!notificationsEnabled) {
    if (!('Notification' in window)) { alert('Браузер не поддерживает уведомления'); return; }
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { alert('Разрешение не выдано'); return; }
    notificationsEnabled = true;
    notifyBtn.textContent = '🔔 Напоминания: вкл'; notifyBtn.classList.add('active');
    await subscribeToPush(); 
    scheduleReminders();
  } else {
    notificationsEnabled = false;
    notifyBtn.textContent = '🔔 Напоминания: выкл'; notifyBtn.classList.remove('active');
    reminderTimers.forEach(t => clearTimeout(t)); reminderTimers = [];
  }
});

function scheduleReminders() {
  reminderTimers.forEach(t => clearTimeout(t)); reminderTimers = [];
  if (!notificationsEnabled) return;
  const now = new Date(); const horizon = now.getTime() + 24 * 60 * 60 * 1000;
  for (let d = 0; d <= 1; d++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + d); const key = toKey(date);
    for (const ev of eventsForDay(key)) {
      if (!ev.time) continue;
      const [hh, mm] = ev.time.split(':').map(Number);
      const when = new Date(date.getFullYear(), date.getMonth(), date.getDate(), hh, mm);
      const notifyTime = new Date(when.getTime() - 15 * 60 * 1000);
      const delay = notifyTime.getTime() - now.getTime();
      if (delay > 0 && notifyTime.getTime() <= horizon) {
        const t = setTimeout(() => {
          new Notification('Напоминание: ' + ev.title, { body: 'Начало в ' + when.toLocaleString('ru-RU', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'long' }) + ' (через 15 минут)' });
        }, delay);
        reminderTimers.push(t);
      }
    }
  }
}

// ============ PUSH-УВЕДОМЛЕНИЯ ============
async function subscribeToPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return;

    // ВСТАВЬ СЮДА СВОЙ ПУБЛИЧНЫЙ КЛЮЧ
    const PUBLIC_VAPID_KEY = 'BJb1pDI6jTuJrblReHrXUWCpDwPUQ045C1GJHIJMGp-6KOHEIE7vu_VuaOJk0K7QYeAqMmsFL9B-BB-xgnfxOn8'; 

    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(PUBLIC_VAPID_KEY)
    });

    await fetch('/api/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + authToken },
      body: JSON.stringify(subscription)
    });
  } catch (e) { console.error('Ошибка подписки:', e); }
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) { outputArray[i] = rawData.charCodeAt(i); }
  return outputArray;
}

// ============ АВТОРИЗАЦИЯ ============
const authScreen = document.getElementById('authScreen');
const authTitle = document.getElementById('authTitle');
const authUsername = document.getElementById('authUsername');
const authPassword = document.getElementById('authPassword');
const authBtn = document.getElementById('authBtn');
const authSwitchText = document.getElementById('authSwitchText');
const authSwitchLink = document.getElementById('authSwitchLink');
const authError = document.getElementById('authError');
let isLoginMode = true;

authSwitchLink.addEventListener('click', (e) => {
  e.preventDefault(); isLoginMode = !isLoginMode;
  if (isLoginMode) { authTitle.textContent = 'Вход в календарь'; authBtn.textContent = 'Войти'; authSwitchText.textContent = 'Нет аккаунта?'; authSwitchLink.textContent = 'Зарегистрироваться'; }
  else { authTitle.textContent = 'Регистрация'; authBtn.textContent = 'Создать аккаунт'; authSwitchText.textContent = 'Уже есть аккаунт?'; authSwitchLink.textContent = 'Войти'; }
  authError.textContent = '';
});

authBtn.addEventListener('click', async () => {
  const username = authUsername.value.trim(); const password = authPassword.value;
  if (!username || !password) return;
  const endpoint = isLoginMode ? '/api/login' : '/api/register';
  authBtn.disabled = true; authError.textContent = '';
  try {
    const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Ошибка');
    authToken = data.token; currentUser = data.username;
    localStorage.setItem('calendar-token', authToken); localStorage.setItem('calendar-user', currentUser);
    authScreen.style.display = 'none';
    init(); 
  } catch (e) { authError.textContent = e.message; } finally { authBtn.disabled = false; }
});

// ============ Старт и Синхронизация ============
async function init() {
  if (!authToken) return;
  events = await loadEvents();
  if (isListView) renderListView(); else render();
  scheduleReminders();
  
  setInterval(async () => {
    try {
      const response = await fetch('/api/events', { headers: { 'Authorization': 'Bearer ' + authToken } });
      if (response.ok) {
        const freshData = await response.json();
        if (JSON.stringify(freshData) !== JSON.stringify(events)) { 
          events = freshData; 
          if (isListView) renderListView(); else render(); 
          scheduleReminders(); 
        }
      }
    } catch (e) {}
  }, 5000);
}

if (authToken) { authScreen.style.display = 'none'; init(); } 
else { authScreen.style.display = 'flex'; }