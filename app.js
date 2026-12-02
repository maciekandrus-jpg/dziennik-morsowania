const $ = id => document.getElementById(id);
const fullDate = new Intl.DateTimeFormat('pl-PL', {day:'numeric', month:'long', year:'numeric'});
const monthFormat = new Intl.DateTimeFormat('pl-PL', {month:'long', year:'numeric'});
const monthName = new Intl.DateTimeFormat('pl-PL', {month:'long'});
const today = new Date();
const pad = n => String(n).padStart(2, '0');
const dateKey = (y, m, d) => String(y).padStart(4,'0') + '-' + pad(m + 1) + '-' + pad(d);
const todayKey = dateKey(today.getFullYear(), today.getMonth(), today.getDate());
const parseDay = key => new Date(key + 'T12:00:00');
const duration = n => Math.floor(n / 60) + ':' + pad(n % 60);
const countLabel = n => n === 1 ? 'wejście do wody' : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 'wejścia do wody' : 'wejść do wody';

function read(key, fallback) {
  try { return JSON.parse(localStorage.getItem('morsowanie.' + key)) ?? fallback; }
  catch { return fallback; }
}

function write(key, value) {
  localStorage.setItem('morsowanie.' + key, JSON.stringify(value));
}

let data = read('records', {entries:[], deleted:[]});
let settings = read('sync', {});
let selected = todayKey;
let view = new Date(today.getFullYear(), today.getMonth(), 1);
let editing;
let toastTimer;
let syncInProgress = false;

function toast(message) {
  $('toast').textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 3500);
}

function node(tag, className, value) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (value !== undefined) element.textContent = value;
  return element;
}

function save(next) {
  write('records', next);
  data = next;
  renderJournal();
  renderStats();
}

function renderJournal() {
  const y = view.getFullYear();
  const m = view.getMonth();
  const prefix = dateKey(y, m, 1).slice(0, 7);
  const monthEntries = data.entries.filter(entry => entry.date.startsWith(prefix));
  const loggedDays = new Set(monthEntries.map(entry => entry.date));
  const month = monthFormat.format(view);
  $('calendar-month').textContent = month[0].toUpperCase() + month.slice(1);
  $('month-label').textContent = month;
  $('month-count').textContent = monthEntries.length;
  $('month-count-label').textContent = countLabel(monthEntries.length);
  const days = $('days');
  days.replaceChildren();
  const first = (view.getDay() + 6) % 7;
  for (let i = 0; i < first; i++) days.append(node('span'));
  for (let i = 1; i <= new Date(y, m + 1, 0).getDate(); i++) {
    const key = dateKey(y, m, i);
    const logged = loggedDays.has(key);
    const button = node('button', 'day', i);
    button.classList.toggle('today', key === todayKey);
    button.classList.toggle('logged', logged);
    button.setAttribute('aria-pressed', String(key === selected));
    button.setAttribute('aria-label', fullDate.format(parseDay(key)) + (logged ? ', morsowanie' : ''));
    button.dataset.day = key;
    days.append(button);
  }
  $('selected-label').textContent = fullDate.format(parseDay(selected));
  const entries = $('entries');
  entries.replaceChildren();
  const onDay = data.entries.filter(entry => entry.date === selected);
  if (!onDay.length) entries.append(node('p', 'empty', 'Brak wpisów w tym dniu.'));
  for (const entry of onDay) {
    const button = node('button', 'card entry');
    const body = node('span');
    const place = entry.place || (entry.latitude != null && entry.longitude != null
      ? entry.latitude.toFixed(5) + ', ' + entry.longitude.toFixed(5)
      : 'Morsowanie');
    const weather = [entry.conditions, entry.temp == null ? '' : entry.temp + ' °C', entry.wind == null ? '' : entry.wind + ' km/h'].filter(Boolean).join(' · ');
    body.append(node('strong', '', place), node('small', '', weather || (entry.source === 'watch' ? 'Z zegarka' : 'Wpis ręczny')));
    button.append(body, node('b', '', duration(entry.duration)));
    button.addEventListener('click', () => openEntry(entry));
    entries.append(button);
  }
}

function changeMonth(offset) {
  view = new Date(view.getFullYear(), view.getMonth() + offset, 1);
  selected = dateKey(view.getFullYear(), view.getMonth(), 1);
  if (selected.slice(0,7) === todayKey.slice(0,7)) selected = todayKey;
  renderJournal();
}

function renderStats() {
  const period = $('period').value;
  for (const type of ['month', 'year', 'custom']) $(type + '-filter').hidden = type !== period;
  const year = Number($(period === 'month' ? 'month-year' : 'stat-year').value);
  const month = Number($('stat-month').value);
  const prefix = period === 'month' ? dateKey(year, month, 1).slice(0,7) : String(year) + '-';
  const start = $('start-date').value;
  const end = $('end-date').value;
  const valid = period === 'custom' ? start && end && start <= end : Number.isInteger(year) && year >= 1900 && year <= 9999;
  $('stat-error').textContent = valid ? '' : period === 'custom' ? 'Wybierz prawidłowe daty od i do.' : 'Podaj rok od 1900 do 9999.';
  const entries = valid ? data.entries.filter(entry => period === 'custom'
    ? entry.date >= start && entry.date <= end : entry.date.startsWith(prefix)) : [];
  const total = entries.reduce((sum, entry) => sum + entry.duration, 0);
  const max = entries.reduce((value, entry) => Math.max(value, entry.duration), 0);
  const cards = [
    ['Wejścia', entries.length], ['Łączny czas', duration(total)],
    ['Średni czas', entries.length ? duration(Math.round(total / entries.length)) : '—'],
    ['Najdłuższe wejście', entries.length ? duration(max) : '—']
  ];
  $('summary').replaceChildren(...cards.map(([label, value]) => {
    const card = node('div', 'card metric');
    card.append(node('span', '', label), node('b', '', value));
    return card;
  }));
  const buckets = new Map();
  for (const entry of entries) {
    const key = period === 'month' ? entry.date : entry.date.slice(0,7);
    buckets.set(key, (buckets.get(key) || 0) + 1);
  }
  const maxBucket = Math.max(1, ...buckets.values());
  $('activity').replaceChildren();
  if (!buckets.size) $('activity').append(node('p', 'empty', 'Brak morsowań w wybranym okresie.'));
  for (const [key, count] of [...buckets].sort(([a],[b]) => a.localeCompare(b))) {
    const row = node('div', 'bar-row');
    const label = period === 'month' ? key.slice(8) + '.' + key.slice(5,7) : key.slice(5,7) + '.' + key.slice(0,4);
    const track = node('div', 'bar-bg');
    track.setAttribute('aria-hidden', 'true');
    const bar = node('i', 'bar');
    bar.style.width = 100 * count / maxBucket + '%';
    track.append(bar);
    row.append(node('span', '', label), track, node('b', '', count));
    $('activity').append(row);
  }
}

const entryForm = $('entry-form');
const field = key => entryForm.elements.namedItem(key);
function openEntry(entry) {
  editing = entry;
  entryForm.reset();
  $('entry-title').textContent = entry ? 'Edytuj morsowanie' : 'Dodaj morsowanie';
  $('delete').hidden = !entry;
  $('form-status').textContent = '';
  field('date').value = entry?.date ?? selected;
  field('minutes').value = entry ? Math.floor(entry.duration / 60) : '';
  field('seconds').value = entry ? entry.duration % 60 : '0';
  for (const key of ['place','conditions','temp','wind']) field(key).value = entry?.[key] ?? '';
  $('entry-dialog').showModal();
}

entryForm.addEventListener('submit', event => {
  event.preventDefault();
  const seconds = Number(field('minutes').value) * 60 + Number(field('seconds').value);
  if (seconds < 1 || seconds > 86400) {
    $('form-status').textContent = 'Wpisz czas od 1 sekundy do 24 godzin.';
    return;
  }
  const entry = {
    ...editing, id:editing?.id ?? (globalThis.crypto?.randomUUID?.() || 'manual-' + Date.now() + '-' + Math.random()),
    source:editing?.source ?? 'manual', date:field('date').value, duration:seconds,
    place:field('place').value.trim(), conditions:field('conditions').value.trim(),
    temp:field('temp').value === '' ? null : Number(field('temp').value),
    wind:field('wind').value === '' ? null : Number(field('wind').value)
  };
  try {
    selected = entry.date;
    view = parseDay(selected.slice(0,7) + '-01');
    save({...data, entries:[...data.entries.filter(item => item.id !== entry.id), entry]});
    $('entry-dialog').close();
    toast('Morsowanie zapisane');
  } catch { $('form-status').textContent = 'Brak miejsca na zapis wpisu.'; }
});

$('delete').onclick = () => {
  if (!editing || !confirm('Usunąć ten wpis?')) return;
  try {
    const deleted = editing.source === 'watch' ? [...data.deleted, editing.id] : data.deleted;
    save({entries:data.entries.filter(entry => entry.id !== editing.id), deleted});
    $('entry-dialog').close();
    toast('Wpis usunięty');
  } catch { $('form-status').textContent = 'Nie udało się zapisać zmiany.'; }
};

function importEntries(list) {
  if (!Array.isArray(list)) throw new Error('Zły format');
  const existing = new Set([...data.entries.map(entry => entry.id), ...data.deleted]);
  const fresh = [];
  for (const item of list) {
    if (!item || typeof item.id !== 'string' || existing.has(item.id)) continue;
    if (typeof item.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) || !Number.isInteger(item.duration) || item.duration < 1 || item.duration > 86400) continue;
    const parsed = parseDay(item.date);
    if (!Number.isFinite(+parsed) || dateKey(parsed.getFullYear(),parsed.getMonth(),parsed.getDate()) !== item.date) continue;
    const numeric = (value, min, max) => Number.isFinite(value) && value >= min && value <= max ? value : null;
    fresh.push({
      id:item.id.slice(0,120), source:'watch', date:item.date, duration:item.duration,
      place:typeof item.place === 'string' ? item.place.slice(0,160) : '',
      conditions:typeof item.conditions === 'string' ? item.conditions.slice(0,160) : '',
      temp:numeric(item.temp,-100,70), wind:numeric(item.wind,0,400),
      latitude:numeric(item.latitude,-90,90), longitude:numeric(item.longitude,-180,180)
    });
    existing.add(item.id);
  }
  if (fresh.length) save({...data, entries:[...data.entries, ...fresh]});
  return fresh.length;
}

async function sync() {
  if (!settings.url || !settings.key || syncInProgress || !navigator.onLine) return;
  syncInProgress = true;
  const activeSettings = settings;
  $('sync-status').textContent = 'Pobieranie zapisów z zegarka…';
  try {
    const response = await fetch(activeSettings.url + '/sessions', {
      headers:{Authorization:'Bearer ' + activeSettings.key}, cache:'no-store'
    });
    if (!response.ok) throw new Error();
    const result = await response.json();
    if (settings !== activeSettings) return;
    const count = importEntries(result.sessions);
    $('sync-status').textContent = count ? 'Pobrane wpisy: ' + count : 'Dziennik jest aktualny.';
    if (count) toast('Pobrane wpisy z zegarka: ' + count);
  } catch {
    if (settings === activeSettings) $('sync-status').textContent = 'Brak połączenia. Sprawdź adres i klucz parowania.';
  } finally {
    syncInProgress = false;
    if (settings !== activeSettings) void sync();
  }
}

const settingsForm = $('settings-form');
$('settings-button').onclick = () => {
  settingsForm.elements.namedItem('url').value = settings.url || '';
  settingsForm.elements.namedItem('key').value = settings.key || '';
  $('settings-dialog').showModal();
};

settingsForm.onsubmit = event => {
  event.preventDefault();
  const url = settingsForm.elements.namedItem('url').value.trim().replace(/\/+$/, '');
  const key = settingsForm.elements.namedItem('key').value.trim();
  const configured = url || key;
  if (configured && (!url.startsWith('https://') || /[?#]/.test(url) || !/^[a-zA-Z0-9_-]{32,128}$/.test(key))) {
    $('sync-status').textContent = 'Wpisz adres HTTPS i klucz o długości od 32 do 128 znaków.';
    return;
  }
  try {
    const next = {url,key};
    write('sync', next);
    settings = next;
    if (configured) void sync();
    else $('sync-status').textContent = 'Synchronizacja wyłączona.';
  } catch { $('sync-status').textContent = 'Nie udało się zapisać ustawień.'; }
};

$('import-button').onclick = () => {
  try {
    const count = importEntries(JSON.parse($('import-data').value));
    $('sync-status').textContent = count ? 'Zaimportowane wpisy: ' + count : 'Brak nowych poprawnych wpisów.';
    if (count) $('import-data').value = '';
  } catch { $('sync-status').textContent = 'Nie udało się odczytać danych. Skopiuj cały tekst z Zepp.'; }
};

for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => $(button.dataset.close).close();
$('days').onclick = event => {
  const day = event.target.closest('[data-day]');
  if (!day) return;
  selected = day.dataset.day;
  renderJournal();
  $('days').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
};
$('prev').onclick = () => changeMonth(-1);
$('next').onclick = () => changeMonth(1);
$('add').onclick = () => openEntry();
for (const tab of ['journal', 'stats']) $(tab + '-tab').onclick = () => {
  for (const panel of ['journal', 'stats']) {
    $(panel).hidden = panel !== tab;
    $(panel + '-tab').setAttribute('aria-pressed', String(panel === tab));
  }
  if (tab === 'stats') renderStats();
};

for (let month = 0; month < 12; month++) {
  const option = node('option', '', monthName.format(new Date(2020,month,1)));
  option.value = month;
  $('stat-month').append(option);
}
$('stat-month').value = today.getMonth();
$('month-year').value = today.getFullYear();
$('stat-year').value = today.getFullYear();
$('start-date').value = todayKey.slice(0,7) + '-01';
$('end-date').value = todayKey;
for (const fieldId of ['period','stat-month','month-year','stat-year','start-date','end-date']) $(fieldId).addEventListener('input', renderStats);
renderJournal();
renderStats();
void sync();
window.addEventListener('online', sync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) void sync(); });
setInterval(() => { if (!document.hidden) void sync(); }, 60000);
navigator.serviceWorker?.register('./sw.js').catch(() => {});
