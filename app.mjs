import { rankMessage, suggestWords, suggestModelWords, learnWords } from './language.mjs';
import { startGaze, startMotion, startAmbient } from './sensors.mjs';
import { createVolumeGate, focusWindow, importCalendar } from './controls.mjs';

const paths = {
  attune: '<path d="M12 2c.7 6.7 3 9 9.8 10-6.7.5-9 3.2-10 9.8C11 15 8.8 12.8 2 12 8.7 11 11.1 8.6 12 2Z" fill="currentColor" stroke="none"/><path d="m19 3 .2 4m-2.2-1.8 4-.3M4 19l2-2"/>',
  home: '<path d="m3 10 9-7 9 7v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 21v-8h6v8"/>',
  activity: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7 16v-3m5 3V8m5 8v-6"/>',
  notify: '<path d="M4 16q3.8-2.2 3.4-7.5C7 2.7 16.5 2.3 17 8q-.1 4.8 3 7.7-7 2-16 .3zm5.8 4q2.1 2.1 4.2-.3M3.2 6.5l1.5-2.1m14.7 0L21 6"/>',
  keyboard: '<path d="M2.1 8Q2 5.2 5 5.4l14-.4q2.8-.1 2.8 3l-.2 8.2q0 2.4-2.6 2.5l-14.8.2Q2 19 2.2 16z"/><path d="M6 9.5h.3m3.5-.2h.3m3.6 0h.3m3.7-.3h.3M6 13h.3m3.5-.1h.3m3.6.1h.3m3.7-.3h.3m-10 3.1 8-.2"/>',
  focus: '<path d="M20.9 14Q9.2 16.8 10.7 3 2.8 4.7 3.3 13q.3 6.5 7.9 7.7 6.8.8 9.7-6.7Z"/><path d="m17.8 3 .2 5m-2.5-2.2 5-.4"/>',
  attention: '<path d="M2 12.5Q12.6.8 22 11.5q-9.8 12.4-20 1z"/><path d="M14.5 11.8q.1 2.7-2.5 2.6-2.4 0-2.5-2.4 0-2.8 2.6-2.6 2.4 0 2.4 2.4z"/>',
  volume: '<path d="m3 9.3 4.2-.3 4.6-4.4.5 14.8-5.4-4.3-3.6.2zm13.2-1q3.6 3.8.1 7.3m3-10.8q5.3 7 .1 14"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m9 3-1 3-3 1-2 4 2 2v3l4 3 3-1 3 1 4-3v-3l2-2-2-4-3-1-1-3z"/>',
  profile: '<circle cx="12" cy="8" r="3.4"/><path d="M5 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  close: '<path d="m18 6-12 12M6 6l12 12"/>',
  shield: '<path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="m8 5 12 7-12 7z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  upload: '<path d="M12 15V3m-4 4 4-4 4 4M4 14v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5"/>',
};
const features = {
  notify: { name: 'Priority Inbox', description: 'Find urgent updates in the messages you add.' },
  keyboard: { name: 'Attune Keyboard', description: 'Type naturally with Hinglish suggestions.' },
  focus: { name: 'Smart Focus', description: 'Quiet Attune during focus sessions and classes.' },
  attention: { name: 'True Screen Time', description: 'Track time on Attune and estimate attention.' },
  volume: { name: 'Ambient Volume', description: 'Adapt Attune alert volume to room noise.' },
};
const headings = { home: 'Overview', activity: 'Activity', settings: 'Settings', profile: 'Profile' };
const storageKey = 'attune-web-v1';
const $ = (id) => document.getElementById(id);
const output = $('content');
const icon = (name) => `<span data-icon="${name}"></span>`;
const sanitize = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const uid = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
const dateTime = (time) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(time);
const formatDuration = (ms) => {
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  return min < 60 ? `${min}m ${sec % 60}s` : `${Math.floor(min / 60)}h ${min % 60}m`;
};
const todayKey = () => new Date().toLocaleDateString('en-CA');
const empty = (message) => `<div class="empty">${sanitize(message)}</div>`;
const help = (message) => `<p class="help">${sanitize(message)}</p>`;
const button = (label, action, variant = 'secondary', name = '') =>
  `<button type="button" class="button ${variant}" data-action="${action}">${name ? icon(name) : ''}${label}</button>`;
const metric = (label, value, id = '') =>
  `<div class="metric"><span class="help">${label}</span><strong${id ? ` id="${id}"` : ''}>${value}</strong></div>`;
const note = (message) => `<div class="capability">${message}</div>`;
const emptyDay = () => ({ day: todayKey(), visible: 0, looking: 0, away: 0, unknown: 0 });
const defaults = () => ({
  name: '', learning: true, learned: [], prioritySound: false, scheduledFocus: true, manualUntil: 0,
  calendar: [], skipped: [], inboxCount: 0, log: [], days: {},
  volumeSettings: { min: 20, max: 100, volume: 20, adapt: true },
});
function restore() {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    if (parsed && typeof parsed === 'object') return { ...defaults(), ...parsed };
  } catch { /* Storage is optional in private browsing. */ }
  return defaults();
}
let state = restore();
let day = state.days[todayKey()] ?? emptyDay();
const messages = [];
let draft = '';
let inboxFilter = 'all';
let keyboardUppercase = false;
let keyboardSymbols = false;
let suggestionTimer;
let suggestionRequest = 0;
let lastSuggestionPrefix;
let route = 'home';
let toastTimer;
let attentionMode = null;
let attentionCleanup = null;
let attentionToken = 0;
let attentionSample = { state: 'unknown', detail: '' };
let attentionLast = 0;
let attentionLookingAt = 0;
let micToken = 0;
let micCleanup = null;
let micStarting = false;
let micDb = null;
let micBars = [];
let volumeChangePending = null;
let toneContext = null;
let lastTick = performance.now();
let lastSaved = lastTick;
let lastFocusWindow = null;
let storageFailed = false;
const volumeGate = createVolumeGate();

function save() {
  state.days[day.day] = day;
  state.days = Object.fromEntries(Object.entries(state.days).sort().slice(-30));
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch {
    if (!storageFailed) toast('Browser storage is unavailable. Changes last until this tab closes.');
    storageFailed = true;
  }
}

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3800);
}

function addLog(feature, description) {
  state.log = [{ feature, description, at: Date.now() }, ...state.log].slice(0, 60);
  save();
}

function decorate(container = document) {
  for (const element of container.querySelectorAll('[data-icon]:empty')) {
    const path = paths[element.dataset.icon];
    if (path) element.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  }
}

function nav(id, label, symbol = id) {
  return `<a href="#${id}" class="nav-link" data-route="${id}">${icon(symbol)}<span>${label}</span></a>`;
}
$('primary-nav').innerHTML = nav('home', 'Overview') + nav('activity', 'Activity');
$('feature-nav').innerHTML = '<div class="nav-caption">Features</div>' +
  Object.entries(features).map(([id, f]) => nav(id, f.name)).join('');
$('mobile-nav').innerHTML = nav('home', 'Home') + nav('activity', 'Activity') +
  nav('settings', 'Settings') + nav('profile', 'Profile');

function pageHeading(title, description, id = '') {
  return `<div class="page-heading">
    <div><a class="back-link" href="#home">${icon('chevron')}Overview</a><h1>${title}</h1>
    <p class="help">${description}</p></div>
    ${id ? `<span class="tile-icon">${icon(id)}</span>` : ''}
  </div>`;
}

function activeFocus(now = Date.now()) {
  if (state.manualUntil > now) return { id: 'manual', title: 'Focus session', end: state.manualUntil };
  if (!state.scheduledFocus) return null;
  return focusWindow(state.calendar, now, state.skipped);
}

function phoneDrawing() {
  return `<svg class="phone-drawing" viewBox="0 0 416 310" aria-hidden="true" focusable="false">
    <defs>
      <filter id="paper-edge" x="-12%" y="-12%" width="124%" height="124%">
        <feTurbulence type="fractalNoise" baseFrequency=".045" numOctaves="2" seed="6" result="grain"/>
        <feDisplacementMap in="SourceGraphic" in2="grain" scale="2.2" xChannelSelector="R" yChannelSelector="G"/>
      </filter>
    </defs>
    <g class="drawing-ground" fill="none"><path d="M82 269c68-13 179-13 251 0M114 280c61-8 136-8 197-3"/></g>
    <g filter="url(#paper-edge)" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.6">
      <g class="drawing-phone">
        <path class="drawing-shadow" d="M164 54q11-12 27-9l90 14q22 4 22 24l-17 151q-3 25-26 23l-100-16q-19-3-17-25z"/>
        <path class="drawing-case" d="M157 48q9-12 24-9l99 14q19 3 17 24l-21 153q-3 21-24 19l-97-15q-20-4-17-24z"/>
        <path class="drawing-screen" d="m173 52 101 15q12 2 10 13l-20 146q-1 12-13 10l-94-15q-9-1-7-12l18-146q1-9 5-11z"/>
        <path d="m211 61 28 4m-41 153 25 4" fill="none"/>
        <path d="M185 132q6 9 14 3m32 4q6 10 14 3m-40 14q7 10 17 2" fill="none"/>
        <path class="drawing-cheeks" d="m182 145 9 1m47 7 8 1"/>
      </g>
      <g class="drawing-note">
        <path class="drawing-note-fill" d="M70 111q-3-9 8-11l86-12q10-1 12 9l8 48q2 10-9 12l-30 4-17 17 1-15-42 6q-10 1-11-8z"/>
        <path d="M94 145q6-5 5-13c-1-12 17-15 20-4q1 8 8 11zm11 4q4 5 8-1m22-25 25-4m-24 13 17-2" fill="none"/>
      </g>
      <g class="drawing-moon">
        <path class="drawing-moon-fill" d="M313 101q-16 21 11 36 15 6 27-7-10 27-35 23-24-4-26-25-1-17 23-27z"/>
        <path d="M343 97l1 15m-8-8 15-1" fill="none"/>
      </g>
      <path class="drawing-marks" d="m57 84-11-10m20 2-4-14m275 111 20-5m-15 18 16 3M105 212l-13 6m9 6-10 11" fill="none"/>
    </g>
  </svg>`;
}

const chapters = [
  { id: 'notify', time: '8:15 AM', scene: 'Before class', title: 'What changed?', copy: 'A room change lands in the middle of a busy group chat. Paste the update into Priority Inbox to see where it ranks.', caption: 'Class moved to B-204', detail: 'A change worth noticing', action: 'Open Priority Inbox' },
  { id: 'keyboard', time: '10:40 AM', scene: 'Between lectures', title: 'Type like you talk.', copy: 'Reply in the Roman Hinglish you already use. Try a phrase and watch suggestions update as you type.', caption: 'bhai kal class hai?', detail: 'Roman Hinglish', action: 'Try the keyboard' },
  { id: 'focus', time: '2:00 PM', scene: 'At the library', title: 'Make room to focus.', copy: 'Start a timer or import your schedule. Attune quiets its own alerts while your session is active.', caption: 'Study session', detail: 'Focus timer', action: 'Start a focus session' },
  { id: 'attention', time: '5:20 PM', scene: 'After studying', title: 'Where did the time go?', copy: 'See how long Attune was visible and review optional camera or motion estimates alongside it.', caption: 'A moment to check in', detail: 'Visible time and attention', action: 'Open True Screen Time' },
  { id: 'volume', time: '7:45 PM', scene: 'On the way home', title: 'Let the room set the tone.', copy: 'Try Ambient Volume to see how the sound around you can change Attune’s alert level within the limits you set.', caption: 'Crowded café', detail: 'Ambient sound', action: 'Try Ambient Volume' },
];

function home() {
  return `<div class="story-progress" aria-hidden="true"></div>
  <section class="story-opening" aria-labelledby="story-title">
    <div class="story-intro">
      <p class="story-kicker">Attune / The everyday edition</p>
      <h1 id="story-title">Same phone.<br><em>Just smarter.</em></h1>
      <p>A day with Attune, from the first class update to the last trip home.</p>
      <div class="actions"><a class="button" href="#story-notify">Start the story <span aria-hidden="true">↓</span></a><a class="button secondary" href="#story-tools">Jump to tools</a></div>
    </div>
    <div class="story-cover" aria-hidden="true"><div class="story-cover-object">
      <span class="cover-orbit"></span><span class="cover-spark">${icon('attune')}</span>
      ${phoneDrawing()}
    </div></div>
    <a class="story-scroll" href="#story-notify">Scroll to begin <span aria-hidden="true">↓</span></a>
  </section>
  <div class="story-book">
    <nav class="story-index" aria-label="Story chapters"><ol>
      ${chapters.map(({ id, scene }, index) => `<li><a href="#story-${id}"><span aria-hidden="true">0${index + 1}</span> ${scene}</a></li>`).join('')}
    </ol></nav>
    <div class="story-chapters">
    ${chapters.map(({ id, time, scene, title, copy, caption, detail, action }, index) => `
      <section class="story-chapter" id="story-${id}" data-feature="${id}" aria-labelledby="chapter-${id}" tabindex="-1">
        <div class="story-copy">
          <p class="story-kicker">${time} <span aria-hidden="true">/</span> ${scene}</p>
          <h2 id="chapter-${id}">${title}</h2>
          <p>${copy}</p><a class="button secondary" href="#${id}">${action} ${icon('chevron')}</a>
        </div>
        <div class="story-scene" aria-hidden="true"><div class="story-object">
          <div class="story-object-back"></div>
          <div class="story-object-face"><span class="story-object-icon">${icon(id)}</span><span class="story-folio">0${index + 1}</span></div>
          <div class="story-note"><small>${detail}</small><strong>${caption}</strong></div>
        </div></div>
      </section>`).join('')}
    </div>
  </div>
  <section class="story-tools" id="story-tools" aria-labelledby="tools-title" tabindex="-1">
    <div class="section-heading"><h2 id="tools-title">Your toolkit</h2><a href="#activity">View activity ${icon('chevron')}</a></div>
  <section class="hero-summary" aria-labelledby="today-heading"><h2 id="today-heading">Today on Attune</h2>
      <div class="summary-row"><span>Priority inbox</span><strong>${messages.filter((m) => m.verdict === 'priority' && !m.read).length} unread</strong></div>
      <div class="summary-row"><span>Focus</span><strong id="home-focus">${activeFocus() ? 'Active' : 'Off'}</strong></div>
      <div class="summary-row"><span>Time on Attune</span><strong id="home-time">${formatDuration(day.visible)}</strong></div>
  </section>
  <div class="feature-grid">${Object.entries(features).map(([id, f]) =>
    `<a class="tile" href="#${id}" data-feature="${id}"><div class="tile-top"><span class="tile-icon">${icon(id)}</span>${icon('chevron')}</div>
     <h3>${f.name}</h3><p>${f.description}</p></a>`).join('')}</div>
  </section>`;
}

function inbox() {
  return `${pageHeading(features.notify.name, 'Review messages by urgency.', 'notify')}
    <div class="page-grid">
      <section class="card stack"><div class="row-between"><h2>Inbox</h2><span class="pill" id="inbox-count"></span></div>
        <div class="tabbar" role="group" aria-label="Filter inbox">${[['all', 'All'], ['priority', 'Priority'], ['original', 'Left in place'], ['digest', 'Held']].map(([key, label]) =>
          `<button type="button" class="tab" data-filter="${key}" aria-pressed="${inboxFilter === key}">${label}</button>`).join('')}</div>
        <div class="list" id="inbox-items"></div>
      </section>
      <div class="stack">
        ${note('Add messages manually. Android can read system notifications after you grant access.')}
        <form id="inbox-form" class="card form-stack"><h2>Add a message</h2>
          <label>Sender or chat<input id="inbox-sender" maxlength="80" placeholder="Class group" autocomplete="off"></label>
          <label>Message<textarea id="inbox-message" required maxlength="3000" placeholder="Paste the latest message"></textarea></label>
          <button class="button" type="submit">${icon('plus')} Rank message</button>
          <label class="inline-check"><input id="priority-sound" type="checkbox" ${state.prioritySound ? 'checked' : ''}> Play a sound for priority messages</label>
          ${help('Message content is kept in this tab until you close it.')}
        </form>
      </div>
    </div>`;
}

const verdicts = { priority: 'Priority', original: 'Left in place', digest: 'Held' };
function drawInbox() {
  if (!$('inbox-items')) return;
  const selected = messages.filter((m) => inboxFilter === 'all' || m.verdict === inboxFilter);
  $('inbox-count').textContent = `${selected.length} ${selected.length === 1 ? 'message' : 'messages'}`;
  $('inbox-items').innerHTML = selected.length ? selected.map((m) =>
    `<article class="list-item" data-entry="${m.id}"><div class="row-between"><strong>${sanitize(m.sender)}</strong>
      <span class="pill">${verdicts[m.verdict]} · ${m.score}</span></div>
      <p>${sanitize(m.text)}</p><div class="help">${sanitize(m.reason)}${m.read ? ' · Read' : ''}</div>
      <div class="actions message-actions">
        ${m.read ? '' : button('Mark read', 'read-message', 'secondary small')}
        ${m.verdict === 'priority' ? button('Lower priority', 'lower-message', 'secondary small') :
          button('Mark important', 'raise-message', 'secondary small')}
        ${button('Remove', 'remove-message', 'secondary small')}
      </div></article>`).join('') : empty('No messages in this view.');
  for (const element of output.querySelectorAll('[data-filter]')) {
    element.setAttribute('aria-pressed', String(element.dataset.filter === inboxFilter));
  }
}

function keyboard() {
  return `${pageHeading(features.keyboard.name, 'Use the editor or the on-screen keyboard.', 'keyboard')}
  <div class="page-grid"><section class="card stack">
    <label>Typing pad<textarea id="typing-pad" spellcheck="false" autocomplete="off" placeholder="Type in Hinglish">${sanitize(draft)}</textarea></label>
    <div><span class="help">Suggestions</span><div id="suggestions" class="suggestions"></div></div>
    <div class="keyboard-panel" id="keyboard-panel" aria-label="On-screen keyboard"></div>
    <div class="actions">
      ${button('Copy text', 'copy-text', 'primary')}
      ${button('Learn from text', 'learn-text')}
      ${button('Clear pad', 'clear-pad')}
    </div>
  </section><div class="stack">
    ${note('The web keyboard works in this editor. The Android app can be selected as your system keyboard.')}
    <section class="card stack"><h2>Personalization</h2>
      <label class="inline-check"><input id="learning-enabled" type="checkbox" ${state.learning ? 'checked' : ''}> Allow learning</label>
      ${help('You choose when to learn from this editor. Your typing pad stays in memory.')}
      ${button('Clear learned words', 'clear-learning')}
    </section>
  </div></div>`;
}

function drawKeys() {
  const rows = keyboardSymbols ? ['1234567890', '!@#$%&*()', '-_+.,?'] : ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  $('keyboard-panel').innerHTML = rows.map((row, i) =>
    `<div class="keyboard-row">${i === 2 && !keyboardSymbols ? '<button class="key" data-key="shift" aria-label="Shift" type="button">Shift</button>' : ''}
      ${Array.from(keyboardUppercase ? row.toUpperCase() : row).map((key) =>
        `<button class="key" data-key="${sanitize(key)}" type="button">${sanitize(key)}</button>`).join('')}
      ${i === 2 ? '<button class="key" data-key="delete" aria-label="Backspace" type="button">Del</button>' : ''}
    </div>`).join('') +
    '<div class="keyboard-row"><button class="key" data-key="symbols" type="button">' +
    (keyboardSymbols ? 'ABC' : '123') + '</button><button class="key wide" data-key="space" type="button">Space</button><button class="key" data-key="enter" type="button">Enter</button></div>';
}

function drawSuggestions() {
  const field = $('typing-pad');
  if (!field) return;
  const beforeCursor = field.value.slice(0, field.selectionStart);
  const container = $('suggestions');
  if (beforeCursor === lastSuggestionPrefix) return;
  lastSuggestionPrefix = beforeCursor;
  const learned = state.learning ? state.learned : [];
  const quick = suggestWords(beforeCursor, learned);
  const request = ++suggestionRequest;
  fillSuggestionButtons(container, quick);
  clearTimeout(suggestionTimer);
  if (!beforeCursor.trim()) return;
  suggestionTimer = setTimeout(async () => {
    const predicted = await suggestModelWords(beforeCursor);
    if (request !== suggestionRequest || !container.isConnected || !predicted.length) return;
    fillSuggestionButtons(container, [...new Set([...predicted.slice(0, 4), ...quick])]);
  }, 130);
}

function fillSuggestionButtons(container, suggestions) {
  if (container.contains(document.activeElement)) return;
  container.replaceChildren();
  if (suggestions.length === 0) {
    const prompt = document.createElement('span');
    prompt.className = 'help';
    prompt.textContent = 'Suggestions appear as you type.';
    container.append(prompt);
  }
  for (const word of suggestions.slice(0, 6)) {
    const element = document.createElement('button');
    element.className = 'button secondary small';
    element.type = 'button';
    element.dataset.suggestion = word;
    element.textContent = word;
    container.append(element);
  }
}

function insertText(text, options = {}) {
  const field = $('typing-pad');
  if (!field) return;
  let start = field.selectionStart;
  const end = field.selectionEnd;
  if (options.backspace && start === end) start = Math.max(0, start - 1);
  if (options.suggestion) {
    const word = /[\p{L}\p{M}]+$/u.exec(field.value.slice(0, start))?.[0];
    if (word && text.toLowerCase().startsWith(word.toLowerCase())) start -= word.length;
    else if (word) text = ' ' + text;
    text += ' ';
  }
  field.setRangeText(text, start, end, 'end');
  field.focus();
  draft = field.value;
  drawSuggestions();
}

function focus() {
  const now = new Date();
  const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const plusHour = new Date(now.getTime() - now.getTimezoneOffset() * 60000 + 3_600_000).toISOString().slice(0, 16);
  return `${pageHeading(features.focus.name, 'Schedule quiet time for Attune alerts.', 'focus')}
  <div class="page-grid"><div class="stack">
    <section class="card stack"><div class="row-between"><h2>Focus session</h2><span class="pill" id="focus-state"></span></div>
      <strong class="timer" id="focus-timer">00:00</strong><p id="focus-label"></p>
      <form class="actions" id="focus-form"><label>Duration
        <select id="focus-duration"><option value="15">15 minutes</option><option value="25" selected>25 minutes</option><option value="45">45 minutes</option><option value="60">60 minutes</option></select></label>
        <button class="button" type="submit">${icon('play')} Start focus</button>
        ${button('End / skip focus', 'end-focus')}</form>
    </section>
    <section class="card"><div class="row-between"><h2>Schedule</h2>
      <label class="inline-check"><input id="schedule-enabled" type="checkbox" ${state.scheduledFocus ? 'checked' : ''}> Auto-focus</label>
    </div><div class="list" id="focus-events"></div></section>
  </div><div class="stack">
    ${note('Focus silences this website’s alerts. Use Android Attune for system Do Not Disturb.')}
    <form class="card form-stack" id="window-form"><h2>Add focus window</h2>
      <label>Name<input id="window-name" required maxlength="100" placeholder="Study session"></label>
      <label>Starts<input id="window-start" type="datetime-local" value="${localDate}" required></label>
      <label>Ends<input id="window-end" type="datetime-local" value="${plusHour}" required></label>
      <button class="button secondary" type="submit">${icon('plus')} Add to schedule</button></form>
    <section class="card form-stack"><h2>Import timetable</h2>
      <label>Calendar file<input id="calendar-import" type="file" accept=".ics,text/calendar"></label>
      ${help('Imports timed and standard daily or weekly calendar events.')}
    </section>
  </div></div>`;
}

function drawSchedule() {
  const list = $('focus-events');
  if (!list) return;
  const events = state.calendar.filter((event) => event.end > Date.now());
  list.innerHTML = events.length ? events.slice(0, 20).map((event) =>
    `<article class="list-item" data-event="${sanitize(event.id)}"><div class="row-between">
      <strong>${sanitize(event.title)}</strong>${button('Remove', 'remove-event', 'secondary small')}</div>
      <p>${dateTime(event.start)} to ${dateTime(event.end)}</p></article>`).join('') : empty('No upcoming focus windows.');
}

function tickFocus() {
  const now = Date.now();
  const active = activeFocus(now);
  if (active?.id !== lastFocusWindow?.id) {
    if (active && active.id !== 'manual') addLog('focus', 'Scheduled focus started');
    lastFocusWindow = active;
  }
  if ($('home-focus')) $('home-focus').textContent = active ? 'Active' : 'Off';
  if (!$('focus-timer')) return;
  const remaining = Math.max(0, Math.ceil(((active?.end ?? now) - now) / 1000));
  $('focus-timer').textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
  $('focus-state').textContent = active ? 'Active' : 'Off';
  $('focus-label').textContent = active?.title ?? 'Ready when you are.';
  output.querySelector('[data-action="end-focus"]').disabled = !active;
}

function attention() {
  return `${pageHeading(features.attention.name, 'Compare visible time with on-device attention estimates.', 'attention')}
  <div class="page-grid"><div class="stack">
    <section class="card stack"><h2>Today</h2><div class="metric-grid">
      ${metric('Time on Attune', formatDuration(day.visible), 'attention-visible')}
      ${metric('Likely looking', formatDuration(day.looking), 'attention-looking')}
      ${metric('Likely away', formatDuration(day.away), 'attention-away')}
      ${metric('Uncertain', formatDuration(day.unknown), 'attention-unknown')}
    </div></section>
    <section class="card stack"><div class="row-between"><h2>Live estimate</h2><span class="pill" id="attention-source">Off</span></div>
      <strong id="attention-reading">Start a source</strong><p class="help" id="attention-detail">Look at the screen naturally during camera calibration.</p>
      <video id="camera-preview" class="camera-preview" muted playsinline hidden aria-label="Local camera preview"></video>
      <div class="actions">${button('Start camera', 'start-camera', 'primary')}${button('Use motion', 'start-motion')}${button('Stop', 'stop-attention')}</div>
    </section>
  </div><div class="stack">
    ${note('Visible time counts this website. Motion can estimate phone posture. The browser cannot read other apps’ usage.')}
    <section class="card stack"><h2>Sensor privacy</h2>
      ${help('Camera frames stay on your device. Timings are saved in this browser. The camera stops when you leave this screen or hide the tab.')}
      <a class="button secondary" href="#activity">Attention history</a>
    </section>
  </div></div>`;
}

function tickAttention() {
  const values = { visible: day.visible, looking: day.looking, away: day.away, unknown: day.unknown };
  for (const [key, value] of Object.entries(values)) {
    if ($(`attention-${key}`)) $(`attention-${key}`).textContent = formatDuration(value);
  }
  if ($('home-time')) $('home-time').textContent = formatDuration(day.visible);
  if (!$('attention-source')) return;
  $('attention-source').textContent = attentionMode ?? 'Off';
  const fresh = performance.now() - attentionLast < 1800;
  const grace = attentionMode === 'Camera' && attentionSample.state === 'unknown' &&
    attentionLookingAt > 0 && performance.now() - attentionLookingAt < 3000;
  const detected = fresh ? attentionSample.state : 'unknown';
  $('attention-reading').textContent = attentionMode === null ? 'Start a source' :
    attentionMode === 'Motion' ? 'Motion estimate' : grace || detected === 'looking' ? 'Likely looking at screen' :
      detected === 'away' ? 'Likely looking away' : 'Attention uncertain';
  $('attention-detail').textContent = attentionSample.detail || 'Look at the screen naturally during camera calibration.';
}

function stopAttention() {
  attentionToken++;
  attentionCleanup?.();
  attentionCleanup = null;
  attentionMode = null;
  attentionLookingAt = 0;
  attentionLast = 0;
  attentionSample = { state: 'unknown', detail: '' };
  if ($('camera-preview')) $('camera-preview').hidden = true;
  tickAttention();
}

async function launchAttention(kind) {
  stopAttention();
  const token = attentionToken;
  const video = $('camera-preview');
  if (kind === 'Camera') video.hidden = false;
  attentionMode = kind;
  attentionSample.detail = 'Waiting for permission and a reading…';
  tickAttention();
  const receive = (sample) => {
    if (token !== attentionToken) return;
    attentionSample = sample;
    attentionLast = performance.now();
    if (sample.state === 'looking') attentionLookingAt = attentionLast;
    if (sample.state === 'away') attentionLookingAt = 0;
    tickAttention();
  };
  try {
    const cleanup = await (kind === 'Camera' ? startGaze(video, receive) : startMotion(receive));
    if (token !== attentionToken) { cleanup(); return; }
    attentionCleanup = cleanup;
    video.hidden = kind !== 'Camera';
    addLog('attention', `${kind} estimate started`);
  } catch (error) {
    if (token !== attentionToken) return;
    stopAttention();
    attentionSample.detail = error?.message || `${kind} is unavailable here.`;
    tickAttention();
  }
}

function volume() {
  return `${pageHeading(features.volume.name, 'Use room noise to adjust Attune’s alert volume.', 'volume')}
    <div class="page-grid"><div class="stack">
      <section class="card stack"><div class="row-between"><h2>Live sound</h2><span class="pill" id="mic-status">Microphone off</span></div>
        <div class="metric-grid">${metric('Sound level estimate', '—', 'mic-level')}${metric('Attune alert volume', `${state.volumeSettings.volume}%`, 'alert-volume')}</div>
        <div id="noise-bars" class="sensor-bars" aria-hidden="true"></div>
        <div class="actions">${button('Start microphone', 'start-mic', 'primary')}${button('Stop', 'stop-mic')}${button('Play alert', 'play-alert')}</div>
        <p class="help" id="mic-detail">Only the sound level is measured.</p>
      </section>
    </div><div class="stack">
      ${note('Attune adjusts its own alert audio. System ringer and media volume stay in Android settings.')}
      <section class="card stack"><h2>Volume limits</h2>
        <label>Minimum <span id="min-value">${state.volumeSettings.min}%</span><input id="min-volume" type="range" min="0" max="95" step="5" value="${state.volumeSettings.min}"></label>
        <label>Maximum <span id="max-value">${state.volumeSettings.max}%</span><input id="max-volume" type="range" min="5" max="100" step="5" value="${state.volumeSettings.max}"></label>
        <label class="inline-check"><input id="adapt-enabled" type="checkbox" ${state.volumeSettings.adapt ? 'checked' : ''}> Adapt automatically</label>
        ${help('A sustained 10 dB change is checked for five seconds. The cancelable countdown appears here.')}
      </section>
    </div></div>`;
}

function tickVolume() {
  if (!$('mic-status')) return;
  $('mic-status').textContent = micCleanup ? 'Microphone active' : micStarting ? 'Starting microphone' : 'Microphone off';
  $('mic-level').textContent = micDb === null ? '—' : `${Math.round(micDb)} dB`;
  $('alert-volume').textContent = `${state.volumeSettings.volume}%`;
  $('noise-bars').replaceChildren(...micBars.map((db) => {
    const bar = document.createElement('span');
    bar.style.height = `${Math.max(2, Math.min(100, db / 90 * 100))}%`;
    return bar;
  }));
  output.querySelector('[data-action="start-mic"]').disabled = Boolean(micCleanup || micStarting);
  output.querySelector('[data-action="stop-mic"]').disabled = !micCleanup && !micStarting;
}

function updateCountdown(change) {
  const dialog = $('volume-countdown');
  if (!change || route !== 'volume' || document.hidden) {
    volumeChangePending = null;
    if (dialog.open) dialog.close();
    return;
  }
  volumeChangePending = change;
  $('volume-seconds').textContent = change.seconds;
  $('volume-change-text').textContent = `${state.volumeSettings.volume}% to ${change.target}%`;
  if (!dialog.open) dialog.showModal();
}

function applyMicReading({ db }) {
  if (!Number.isFinite(db) || document.hidden) return;
  micDb = Math.max(0, Math.min(100, db + 90));
  micBars = [...micBars, micDb].slice(-54);
  const config = state.volumeSettings;
  if (config.adapt) {
    const result = volumeGate.step({ now: performance.now(), db: micDb, level: config.volume,
      min: config.min, max: config.max, visible: route === 'volume' });
    if (result?.apply) {
      config.volume = result.target;
      updateCountdown(null);
      addLog('volume', `Alert volume changed to ${result.target}%`);
    } else updateCountdown(result);
  }
  tickVolume();
}

function stopMic() {
  micToken++;
  micCleanup?.();
  micCleanup = null;
  micStarting = false;
  micDb = null;
  volumeGate.reset();
  updateCountdown(null);
  tickVolume();
}

async function launchMic() {
  if (micCleanup || micStarting) return;
  const token = ++micToken;
  micStarting = true;
  tickVolume();
  try {
    const cleanup = await startAmbient((reading) => { if (token === micToken) applyMicReading(reading); });
    if (token !== micToken) { cleanup(); return; }
    micCleanup = cleanup;
    micStarting = false;
    if ($('mic-detail')) $('mic-detail').textContent = 'Room level is an estimate based on your microphone.';
    addLog('volume', 'Microphone sensing started');
  } catch (error) {
    if (token !== micToken) return;
    stopMic();
    if ($('mic-detail')) $('mic-detail').textContent = error?.message || 'The microphone is unavailable.';
  }
  tickVolume();
}

async function playAlert() {
  if (activeFocus()) { toast('Focus is active. Attune alerts are silent.'); return; }
  try {
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) throw new Error('Audio is unavailable.');
    toneContext ??= new Audio();
    await toneContext.resume();
    const at = toneContext.currentTime;
    for (const [index, hz] of [630, 845, 1060].entries()) {
      const start = at + index * 0.13;
      const tone = toneContext.createOscillator();
      const gain = toneContext.createGain();
      tone.type = 'sine';
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(0.23 * state.volumeSettings.volume / 100, start + 0.03);
      gain.gain.linearRampToValueAtTime(0, start + 0.22);
      tone.connect(gain).connect(toneContext.destination);
      tone.start(start);
      tone.stop(start + 0.24);
    }
  } catch { toast('Audio playback is unavailable in this browser.'); }
}

function activity() {
  const history = Object.values(state.days).sort((a, b) => b.day.localeCompare(a.day)).slice(0, 7);
  return `${pageHeading('Activity', 'Review recent Attune activity on this browser.')}
    <div class="page-grid"><div class="stack">
      <section class="card stack"><h2>Today</h2><div class="metric-grid">
       ${metric('Time on Attune', formatDuration(day.visible), 'attention-visible')}
       ${metric('Likely looking', formatDuration(day.looking), 'attention-looking')}
       ${metric('Messages ranked', state.inboxCount)}
      </div></section>
      <section class="card"><h2>Recent activity</h2><div class="list">${state.log.length ? state.log.slice(0, 20).map((item) =>
        `<article class="list-item"><strong>${sanitize(item.description)}</strong>
          <p class="help">${sanitize(features[item.feature]?.name ?? 'Attune')} · ${dateTime(item.at)}</p></article>`).join('') :
        empty('Activity appears after you use a feature.')}</div></section>
    </div><section class="card"><h2>Screen time history</h2><div class="list">${history.length ? history.map((item) =>
      `<article class="list-item"><div class="row-between"><strong>${sanitize(item.day)}</strong><span>${formatDuration(item.visible)}</span></div>
        <p class="help">Looking ${formatDuration(item.looking)} · Away ${formatDuration(item.away)} · Uncertain ${formatDuration(item.unknown)}</p></article>`).join('') :
      empty('No history yet.')}</div></section></div>`;
}

function settings() {
  return `${pageHeading('Settings', 'Manage privacy and browser capabilities.')}
    <div class="page-grid"><div class="stack">
      <section class="card stack"><h2>Privacy</h2>
        ${help('Camera and microphone are requested only when you start them. Media is processed locally and never stored. Timings, preferences, schedules and optional keyboard learning stay in this browser.')}
        <div class="actions">${button('Clear local data', 'clear-data', 'danger')}</div>
      </section>
    </div><section class="card stack"><h2>Browser capabilities</h2>
      <div class="list">
        ${Object.entries(features).map(([id, f]) => `<a class="list-item row-between" data-feature="${id}" href="#${id}"><strong>${f.name}</strong>${icon('chevron')}</a>`).join('')}
      </div>
    </section></div>`;
}

function profile() {
  return `${pageHeading('Profile', 'Preferences for this browser.')}
    <div class="page-grid"><form id="profile-form" class="card form-stack"><h2>This device</h2>
      <label>Display name<input id="profile-name" maxlength="40" value="${sanitize(state.name)}" autocomplete="off" placeholder="Optional"></label>
      <button class="button" type="submit">Save profile</button>
    </form><section class="card stack"><h2>Local data</h2>
      ${help('Your profile, history and settings are stored on this browser.')}
      <a class="button secondary" href="#settings">Privacy settings</a>
    </section></div>`;
}

const views = { home, activity, settings, profile, notify: inbox, keyboard, focus, attention, volume };
function render({ scroll = false } = {}) {
  const requested = location.hash.slice(1).split('?')[0];
  const storyTarget = requested.startsWith('story-') ? requested : '';
  if (storyTarget && output.dataset.feature === 'home') {
    const target = $(storyTarget);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    return;
  }
  const next = Object.hasOwn(views, requested) ? requested : 'home';
  if (next !== route && route === 'attention') stopAttention();
  if (next !== route && route === 'volume') {
    if (volumeChangePending) volumeGate.reset();
    updateCountdown(null);
  }
  route = next;
  if (route === 'activity') save();
  output.dataset.feature = route;
  output.innerHTML = views[route]();
  const title = features[route]?.name ?? headings[route];
  $('crumb').textContent = title;
  document.title = route === 'home' ? 'Attune' : `${title} · Attune`;
  for (const element of document.querySelectorAll('a.nav-link')) {
    const target = element.getAttribute('href');
    if (target === `#${route}` || (target === '#home' && features[route] && element.closest('.mobile-nav'))) {
      element.setAttribute('aria-current', 'page');
    } else element.removeAttribute('aria-current');
  }
  if (route === 'notify') drawInbox();
  if (route === 'keyboard') { lastSuggestionPrefix = undefined; drawKeys(); drawSuggestions(); }
  if (route === 'focus') drawSchedule();
  tickFocus();
  tickAttention();
  tickVolume();
  decorate();
  if (storyTarget) {
    const target = $(storyTarget);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView();
  } else if (scroll) {
    window.scrollTo(0, 0);
    output.focus({ preventScroll: true });
  }
}

window.addEventListener('hashchange', () => render({ scroll: true }));
document.querySelector('.skip').addEventListener('click', (event) => {
  event.preventDefault();
  output.focus();
});
output.addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'inbox-form') {
    const text = $('inbox-message').value.trim();
    if (!text) return;
    const sender = $('inbox-sender').value.trim() || 'Message';
    const ranked = rankMessage({ sender, text });
    messages.unshift({ id: uid(), sender, text, ...ranked, read: false });
    if (messages.length > 100) messages.pop();
    state.inboxCount++;
    addLog('notify', 'Message ranked');
    inboxFilter = 'all';
    drawInbox();
    $('inbox-message').value = '';
    $('inbox-message').focus();
    if (ranked.verdict === 'priority' && state.prioritySound && !activeFocus()) void playAlert();
  } else if (form.id === 'focus-form') {
    state.manualUntil = Date.now() + Number($('focus-duration').value) * 60000;
    addLog('focus', 'Focus session started');
    tickFocus();
  } else if (form.id === 'window-form') {
    const start = new Date($('window-start').value).getTime();
    const end = new Date($('window-end').value).getTime();
    const title = $('window-name').value.trim();
    if (!title || !Number.isFinite(start) || !Number.isFinite(end) || end <= start || end <= Date.now()) {
      toast('Choose a name and a valid future focus window.');
      return;
    }
    if (addCalendar([{ title, start, end }])) {
      $('window-name').value = '';
      addLog('focus', 'Focus window added');
    }
    drawSchedule();
    tickFocus();
  } else if (form.id === 'profile-form') {
    state.name = $('profile-name').value.trim();
    save();
    toast('Profile saved.');
  }
});

function addCalendar(events) {
  const known = new Set(state.calendar.filter((item) => item.end > Date.now()).map((item) => `${item.title}\0${item.start}\0${item.end}`));
  const additions = [];
  for (const item of events) {
    const key = `${item.title}\0${item.start}\0${item.end}`;
    if (known.has(key)) continue;
    known.add(key);
    additions.push({ ...item, id: uid() });
  }
  const before = state.calendar.filter((event) => event.end > Date.now());
  const remaining = Math.max(0, 250 - before.length);
  state.calendar = [...before, ...additions.slice(0, remaining)].sort((a, b) => a.start - b.start);
  if (remaining === 0 && additions.length) toast('Schedule is full. Remove an event to add another.');
  save();
  return Math.min(remaining, additions.length);
}

function endFocus() {
  const active = activeFocus();
  if (!active) return;
  if (active.id === 'manual') state.manualUntil = 0;
  else state.skipped = [...state.skipped, active.id].slice(-250);
  addLog('focus', 'Focus session ended');
  tickFocus();
}

function changeMessage(action, element) {
  const id = element.closest('[data-entry]')?.dataset.entry;
  const index = messages.findIndex((message) => message.id === id);
  if (index < 0) return;
  const message = messages[index];
  if (action === 'remove-message') messages.splice(index, 1);
  if (action === 'read-message') message.read = true;
  if (action === 'raise-message' || action === 'lower-message') {
    message.verdict = action === 'raise-message' ? 'priority' : 'original';
    message.reason = 'Priority set by you';
  }
  drawInbox();
}

output.addEventListener('click', async (event) => {
  const element = event.target.closest('button');
  if (!element) return;
  const { action, filter, key, suggestion } = element.dataset;
  if (filter) { inboxFilter = filter; drawInbox(); return; }
  if (suggestion) { insertText(suggestion, { suggestion: true }); return; }
  if (key) {
    if (key === 'shift') { keyboardUppercase = !keyboardUppercase; drawKeys(); return; }
    if (key === 'symbols') { keyboardSymbols = !keyboardSymbols; drawKeys(); return; }
    if (key === 'delete') insertText('', { backspace: true });
    else insertText(key === 'space' ? ' ' : key === 'enter' ? '\n' : key);
    if (keyboardUppercase) { keyboardUppercase = false; drawKeys(); }
    return;
  }
  switch (action) {
    case 'read-message': case 'raise-message': case 'lower-message': case 'remove-message':
      changeMessage(action, element);
      break;
    case 'copy-text':
      try { await navigator.clipboard.writeText(draft); toast('Copied to clipboard.'); }
      catch { $('typing-pad')?.select(); toast('Text selected. Use your browser’s Copy option.'); }
      break;
    case 'clear-pad':
      draft = '';
      $('typing-pad').value = '';
      drawSuggestions();
      break;
    case 'learn-text':
      if (!state.learning) { toast('Enable learning first.'); break; }
      if (!draft.trim()) { toast('Type something in the pad first.'); break; }
      state.learned = learnWords(draft, state.learned);
      addLog('keyboard', 'Keyboard learned from the typing pad');
      lastSuggestionPrefix = undefined;
      drawSuggestions();
      toast('Learned on this browser.');
      break;
    case 'clear-learning':
      state.learned = [];
      save();
      lastSuggestionPrefix = undefined;
      drawSuggestions();
      toast('Learned words cleared.');
      break;
    case 'end-focus': endFocus(); break;
    case 'remove-event':
      state.calendar = state.calendar.filter((eventItem) => eventItem.id !== element.closest('[data-event]')?.dataset.event);
      save();
      drawSchedule();
      tickFocus();
      break;
    case 'start-camera': await launchAttention('Camera'); break;
    case 'start-motion': await launchAttention('Motion'); break;
    case 'stop-attention': stopAttention(); break;
    case 'start-mic': await launchMic(); break;
    case 'stop-mic': stopMic(); break;
    case 'play-alert': await playAlert(); break;
    case 'clear-data':
      $('clear-dialog').returnValue = '';
      $('clear-dialog').showModal();
      break;
  }
});

output.addEventListener('input', (event) => {
  const element = event.target;
  if (element.id === 'typing-pad') { draft = element.value; drawSuggestions(); }
  if (!['min-volume', 'max-volume'].includes(element.id)) return;
  const config = state.volumeSettings;
  if (element.id === 'min-volume') config.min = Math.min(config.max - 5, Number(element.value));
  else config.max = Math.max(config.min + 5, Number(element.value));
  element.value = element.id === 'min-volume' ? config.min : config.max;
  config.volume = Math.max(config.min, Math.min(config.max, config.volume));
  $('min-value').textContent = `${config.min}%`;
  $('max-value').textContent = `${config.max}%`;
  volumeGate.reset();
  updateCountdown(null);
  tickVolume();
  save();
});

output.addEventListener('change', async (event) => {
  const element = event.target;
  switch (element.id) {
    case 'learning-enabled':
      state.learning = element.checked;
      lastSuggestionPrefix = undefined;
      drawSuggestions();
      break;
    case 'priority-sound': state.prioritySound = element.checked; break;
    case 'schedule-enabled': state.scheduledFocus = element.checked; tickFocus(); break;
    case 'adapt-enabled':
      state.volumeSettings.adapt = element.checked;
      volumeGate.reset();
      updateCountdown(null);
      break;
    case 'calendar-import': {
      const file = element.files?.[0];
      if (!file) break;
      try {
        if (file.size > 2_000_000) throw new Error('Choose a valid .ics file under 2 MB.');
        const result = importCalendar(await file.text());
        const count = addCalendar(result.events);
        const detail = result.skipped ? ` · ${result.skipped} skipped` : '';
        toast(`${count} ${count === 1 ? 'event' : 'events'} added${detail}.`);
        if (count) addLog('focus', 'Calendar imported');
        drawSchedule();
        tickFocus();
      } catch (error) { toast(error?.message || 'Could not read the calendar.'); }
      element.value = '';
      break;
    }
    default: return;
  }
  save();
});

document.addEventListener('selectionchange', () => {
  if (document.activeElement?.id === 'typing-pad') drawSuggestions();
});
// Keep the editor selection intact when a suggestion or virtual key receives pointer input.
output.addEventListener('pointerdown', (event) => {
  if (event.target.closest('[data-key], [data-suggestion]') && document.activeElement?.id === 'typing-pad') {
    event.preventDefault();
  }
});

function cancelVolume() { volumeGate.cancel(); updateCountdown(null); }
$('volume-cancel').addEventListener('click', cancelVolume);
$('volume-cancel-icon').addEventListener('click', cancelVolume);
$('volume-countdown').addEventListener('cancel', (event) => { event.preventDefault(); cancelVolume(); });
$('clear-dialog').addEventListener('close', () => {
  if ($('clear-dialog').returnValue !== 'clear') return;
  stopAttention();
  stopMic();
  messages.length = 0;
  draft = '';
  state = defaults();
  day = emptyDay();
  try { localStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
  render();
  toast('Attune browser data cleared.');
});

function tick() {
  const now = performance.now();
  const delta = Math.min(1600, Math.max(0, now - lastTick));
  lastTick = now;
  if (day.day !== todayKey()) {
    save();
    day = state.days[todayKey()] ?? emptyDay();
  }
  if (!document.hidden) {
    day.visible += delta;
    // Motion reports posture only, so it cannot create looking or away measurements.
    if (attentionMode === 'Camera' && attentionCleanup) {
      const measured = now - attentionLast < 1800 ? attentionSample.state : 'unknown';
      day[measured] += delta;
    }
    if (now - lastSaved >= 10_000) { save(); lastSaved = now; }
  }
  tickFocus();
  tickAttention();
}
document.addEventListener('visibilitychange', () => {
  lastTick = performance.now();
  if (!document.hidden) return;
  stopAttention();
  stopMic();
  save();
});
window.addEventListener('pagehide', () => { stopAttention(); stopMic(); save(); });
render();
setInterval(tick, 350);
if ('serviceWorker' in navigator && globalThis.isSecureContext) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).catch(() => {});
  });
}
