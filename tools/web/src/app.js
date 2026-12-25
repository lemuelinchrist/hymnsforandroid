// Hymns (the web app / PWA): routing, screens and settings.
// Screens (hash URLs, so the server only serves files):
//   #/                 home: hymnals, recent, favorites
//   #/search?q=…       search results (&all=0 for the current hymnal only)
//   #/browse/E         a hymnal by number (&tab=cat for categories); #/browse is the current hymnal
//   #/h/E8             a hymn: lyrics and sheet (&tab=sheet on a phone; &v=guitar&t=2&staff=0&z=50&j=both for the sheet; &sheet=E8_a1 opens on another tune)
//   #/sheet/E8         the sheet only, for a music stand
//   #/favorites        favorites, with import/export in the Android app's format
//   #/recordings       SoundCloud recordings: browse Albums & Accounts, drill down, and search
//   #/settings         settings, chord edits, offline, about
import * as DB from './db.js';
import {GROUPS, BY_CODE, splitId, langOf, currentCode, currentId, bookName, languageName, bookSubtitle, firstGroup} from './groups.js';
import {tr, tn, trh, num, lang, LANGS, getChoice, setChoice, applyStatic} from './i18n.js';
import {parseScripture} from './scripture.js';
import {setHost, host} from './host.js';
import {fetchGzJson, loadScript, cacheDataResponse} from './files.js';
import * as Edits from './edits.js';
import * as Player from './player.js';
import * as SC from './soundcloud.js';
import {h, append, icon, store, toast, stickyToast, isDark, popupMenu, themeListeners} from './ui.js';

// ---- where the sheet code gets its sheets (host.js; the Android app's viewer has its own) ----

// sheets and sheet lyrics come in one file per hymnal (build.py)
async function fromPack(kind, id) {
  const g = (/^([A-Z]{1,3})\d/.exec(id) || [])[1];
  const file = g && DB.version && DB.version[kind][g];
  if (!file) return null;
  const pack = await fetchGzJson(file);
  return pack[id] || null;
}

setHost({
  verovio: () => 'verovio/verovio-toolkit-wasm.js' + (DB.version ? '?v=' + DB.version.verovio : ''),
  mei: async (id) => {
    const xml = await fromPack('sheets', id);
    if (!xml) throw new Error('no sheet ' + id);
    return xml;
  },
  lyrics: (id) => fromPack('lyrics', id),
});

// the hymnals' sheet files and lazy viewer scripts, for offline use (the service worker keeps what is fetched)
async function prefetchAll() {
  const v = DB.version;
  const files = v ? [...Object.values(v.sheets), ...Object.values(v.lyrics)] : [];
  const lazy = v && v.lazy ? v.lazy : [];
  const verovioUrl = v && v.verovio ? 'verovio/verovio-toolkit-wasm.js?v=' + v.verovio : null;
  const fetchOk = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status + ' for ' + url);
    return r;
  };
  return Promise.all([
    verovioUrl ? fetchOk(verovioUrl).then((r) => cacheDataResponse(verovioUrl, r)) : null,
    ...files.map((f) => fetchGzJson(f)),
    ...lazy.map((f) => fetchOk(f)),
  ]);
}

async function waitForSwController() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  await navigator.serviceWorker.ready.catch(() => {});
  if (navigator.serviceWorker.controller) return;
  await new Promise((resolve) => {
    let timer;
    const done = () => {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', done);
      resolve();
    };
    navigator.serviceWorker.addEventListener('controllerchange', done, {once: true});
    timer = setTimeout(done, 5000);
  });
}

// every sheet, lyric, tune and deferred module for offline use. Starts by itself a little after the app is open
// (background: three tunes at a time, not on a data saver) and the Offline card in Settings shows progress.
let offlineRunning = false, offlineText = '', offlineListener = null;
function offlineSay(text) { offlineText = text; if (offlineListener) offlineListener(); }
async function offlineDownload(background) {
  if (offlineRunning) return;
  offlineRunning = true;
  const unsub = DB.onFullProgress((f) => offlineSay(tr('Downloading hymns… {0}%', Math.round(f * 100))));
  try {
    if (navigator.storage && navigator.storage.persist) await navigator.storage.persist();
    await DB.whenFull();
    await DB.whenSaved();
    unsub();
    offlineSay(tr('Downloading the sheet music…'));
    await waitForSwController();
    await prefetchAll();
    const failed = await Player.prefetch(DB.allTuneFiles(), (f) => offlineSay(tr('Downloading the tunes… {0}%', Math.round(f * 100))), background ? 3 : 8);
    if (failed) throw new Error(tn('{0} tune could not be fetched', '{0} tunes could not be fetched', failed));
    store.set('offlineAll', DB.version.build);
    offlineText = '';
    offlineSay(tr('All sheet music and tunes are on this device.'));
  } catch (e) {
    unsub();
    offlineSay(tr('Download stopped: {0}', e.message));
  }
  offlineRunning = false;
  if (offlineListener) offlineListener();
}

function offlineInBackground() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  if (navigator.connection && navigator.connection.saveData) return;
  navigator.serviceWorker.ready.then(() => setTimeout(() => {
    if (store.get('offlineAll', null) !== DB.version.build) offlineDownload(true);
  }, 8000)).catch(() => {});
}

// ---- small helpers ----

const $ = (sel, root = document) => root.querySelector(sel);
const setKids = (el, ...nodes) => el.replaceChildren(...nodes.filter(Boolean));

// 20 curated (day, night) colour presets matching Android's BookColors.PRESETS (5 x 4 grid)
const BOOK_COLOR_PRESETS = [
  {day: '#3D577A', night: '#B0BEC5'}, // Slate Blue
  {day: '#3F51B5', night: '#9FA8DA'}, // Indigo
  {day: '#1565C0', night: '#64B5F6'}, // Royal Blue
  {day: '#0288D1', night: '#4FC3F7'}, // Sky Blue
  {day: '#00838F', night: '#4DD0E1'}, // Cyan
  {day: '#00897B', night: '#80CBC4'}, // Teal
  {day: '#2E7D32', night: '#66BB6A'}, // Forest Green
  {day: '#33691E', night: '#7CB342'}, // Leaf Green
  {day: '#669900', night: '#A5D6A7'}, // Olive Green
  {day: '#8D9124', night: '#E6EE9C'}, // Lime
  {day: '#E67A00', night: '#FFCC80'}, // Amber
  {day: '#F4511E', night: '#FFAB91'}, // Deep Orange
  {day: '#CC0000', night: '#EF9A9A'}, // Crimson
  {day: '#F44336', night: '#E57373'}, // Coral Red
  {day: '#E91E63', night: '#F48FB1'}, // Pink
  {day: '#880E4F', night: '#F06292'}, // Burgundy
  {day: '#9C27B0', night: '#CE93D8'}, // Purple
  {day: '#673AB7', night: '#B39DDB'}, // Deep Purple
  {day: '#795548', night: '#BCAAA4'}, // Brown
  {day: '#546E7A', night: '#90A4AE'}, // Blue Grey
];

let bookColors = store.get('bookColors', {});
if (!bookColors || typeof bookColors !== 'object' || Array.isArray(bookColors)) bookColors = {};

function groupColors(code) {
  const custom = bookColors[code];
  return custom && custom.day && custom.night ? custom : BY_CODE[code];
}

function groupStyle(code) {
  const g = groupColors(code);
  return `--gd:${g.day};--gn:${g.night}`;
}
SC.setBookStyle((id) => groupStyle(splitId(id).group));

function setBookColor(code, preset) {
  const def = BY_CODE[code];
  if (!preset || (def && preset.day.toLowerCase() === def.day.toLowerCase())) {
    delete bookColors[code];
  } else {
    bookColors[code] = {day: preset.day, night: preset.night};
  }
  store.set('bookColors', bookColors);
  if (code === currentGroup) setGroup(currentGroup);
}

function chip(code, text) {
  return h('span', {class: 'chip', style: groupStyle(code)}, text || code);
}

// ---- settings ----

// What this device saved under the old codes of three hymnals (MY, R, FY; 2026-11) gets the new codes, once
function migrateStoredCodes() {
  if (!store.get('lyricSizeShifted2026_12', false)) {
    const rawSize = store.get('lyricSize', null);
    if (typeof rawSize === 'number') store.set('lyricSize', Math.min(5, Math.max(0, rawSize + 1)));
    store.set('lyricSizeShifted2026_12', true);
  }
  if (store.get('codesMigrated2026_11', false)) return;
  const group = store.get('group', null);
  if (group && currentCode(group) && currentCode(group) !== group) store.set('group', currentCode(group));
  for (const key of ['recent', 'favorites']) {
    const ids = store.get(key, null);
    if (Array.isArray(ids)) store.set(key, [...new Set(ids.map(currentId))]);
  }
  const hiddenCodes = store.get('hidden', null);
  if (Array.isArray(hiddenCodes)) store.set('hidden', [...new Set(hiddenCodes.map((c) => currentCode(c) || c))]);
  store.set('codesMigrated2026_11', true);
}
migrateStoredCodes();

// a new person starts in the first book of the app's language (Android's first_hymn): C1 in Traditional Chinese, Z1 in Simplified
let currentGroup = store.get('group', null);
if (!BY_CODE[currentGroup]) currentGroup = firstGroup();

function updateSearchPlaceholder() {
  const q = $('#q');
  if (!q || !BY_CODE[currentGroup]) return;
  if (window.innerWidth <= 720) {
    q.placeholder = document.activeElement === q ? tr('Number or words') : tr('Search');
  } else if (window.innerWidth < 1080) {
    q.placeholder = tr('Number or words');
  } else {
    q.placeholder = tr('Search {0} by number, or any hymnal by words', BY_CODE[currentGroup].name);
  }
}

function setGroup(code) {
  currentGroup = code;
  store.set('group', code);
  const style = groupStyle(code);
  const top = $('.topbar');
  if (top) top.setAttribute('style', style);
  const btn = $('#hymnalBtn');
  btn.setAttribute('style', style);
  $('#hymnalName').textContent = BY_CODE[code].name;
  $('#hymnalBtn .dot').dataset.code = code;
  updateSearchPlaceholder();
}

function applyTheme() {
  const t = store.get('theme', null);
  if (t) document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}


// 'light', 'dark', 'black', or null to follow the device
function setTheme(t) {
  store.set('theme', t);
  applyTheme();
  themeListeners.forEach((f) => f());
}

// 0 is Tiny, 1 is Extra Small (web app); 2-5 are Small, Medium, Large, Extra Large
const LYRIC_SIZES = [0.7, 0.8, 1, 1.12, 1.25, 1.4];
let lyricSize = store.get('lyricSize', 3);

function setLyricSize(i) {
  lyricSize = Math.max(0, Math.min(LYRIC_SIZES.length - 1, i));
  store.set('lyricSize', lyricSize);
  document.documentElement.style.setProperty('--lyric-scale', LYRIC_SIZES[lyricSize]);
}

// hymnals switched off in the settings (as in the Android app, Indonesian is off until switched on)
let hidden = new Set(store.get('hidden', ['I']));
function isShown(code) { return !hidden.has(code); }
function setHidden(code, off) {
  if (off) hidden.add(code); else hidden.delete(code);
  store.set('hidden', [...hidden]);
}
function shownGroups() {
  const counts = DB.groupCounts();
  return GROUPS.filter((g) => counts[g.code] && isShown(g.code));
}

// a single chorus is printed after every stanza, as in the printed hymnal and the Android app
let repeatChorus = store.get('repeatChorus', true);

// keep the screen on while the app is open (Screen Wake Lock; iOS 18.4+ for a home-screen app)
let keepAwake = store.get('keepAwake', false);
// the button on the lower right after a switch to another language: {back: the hymn just left, at: the hymn shown now}.
// It goes as soon as any other hymn is shown (the Android app's back-to-hymn button).
let swapBack = null;
let wakeLock = null;
async function updateWakeLock() {
  try {
    if (keepAwake && document.visibilityState === 'visible' && 'wakeLock' in navigator) {
      if (!wakeLock) {
        wakeLock = await navigator.wakeLock.request('screen');
        wakeLock.addEventListener('release', () => { wakeLock = null; });
      }
    } else if (wakeLock) {
      await wakeLock.release();
      wakeLock = null;
    }
  } catch (e) { wakeLock = null; }
}

function remember(id) {
  const recent = store.get('recent', []).filter((x) => x !== id);
  recent.unshift(id);
  store.set('recent', recent.slice(0, 30));
}

function favorites() { return store.get('favorites', []); }

function toggleFavorite(id) {
  let favs = favorites();
  const on = !favs.includes(id);
  favs = on ? [id, ...favs] : favs.filter((x) => x !== id);
  store.set('favorites', favs);
  toast(on ? tr('{0} added to favorites', id) : tr('{0} removed from favorites', id));
  return on;
}

// ---- routing ----

let route = null;      // {parts, params}
let cleanup = null;    // the current screen's teardown
let renderSeq = 0;

function parseHash() {
  const hash = location.hash.slice(1) || '/';
  let raw;
  try {
    raw = decodeURI(hash);
  } catch (e) {
    raw = hash;
  }
  const i = raw.indexOf('?');
  const path = i < 0 ? raw : raw.slice(0, i);
  return {parts: path.split('/').filter(Boolean), params: new URLSearchParams(i < 0 ? '' : raw.slice(i + 1))};
}

function href(path, params) {
  const qs = params && [...Object.entries(params)].filter(([, v]) => v != null && v !== '')
    .map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
  return '#' + path + (qs ? '?' + qs : '');
}

// how many screens deep we are in this visit: the back button shows when there is somewhere to go back to
// (a home-screen app on iPhone has no browser back button)
function depth() { return (history.state && history.state.n) || 0; }
let shownDepth = 0;

// draws the new screen straight away (a key pressed right after still goes to the new screen)
function go(url) {
  if (location.hash !== url) history.pushState({n: depth() + 1}, '', url);
  render();
}

// change the URL without drawing the screen again (sheet settings, tabs, search text)
function quietly(url) {
  history.replaceState(history.state, '', url);
  route = parseHash();
}

function goBack() {
  if (depth() > 0) history.back();
  else go('#/');
}

// Inline loading progress card shown when opening Search or Browse while the background SQLite database is still downloading.
async function waitForFullDb(view, seq) {
  if (DB.isFull()) return true;
  const bar = h('div', {class: 'progress-fill', style: 'height:100%;width:0;background:#3D577A;transition:width .2s'});
  const msg = h('p', {class: 'loading-msg'}, tr('Downloading hymns… {0}%', 0));
  const box = h('div', {class: 'loading-box', style: 'margin:24px auto'},
    msg, h('div', {class: 'progress'}, bar),
    h('p', {class: 'muted small'}, tr('Only the first visit downloads the hymns; after that they open straight from this device, also offline.')));
  view.appendChild(box);
  document.body.classList.add('ready');
  let unsub = null;
  unsub = DB.onFullProgress((f) => {
    if (seq !== renderSeq) { if (unsub) unsub(); return; }
    const pct = Math.round(f * 100);
    bar.style.width = pct + '%';
    msg.textContent = tr('Downloading hymns… {0}%', pct);
  });
  try {
    await DB.whenFull();
  } catch (e) {
    if (seq === renderSeq) view.replaceChildren(h('div', {class: 'empty'}, h('p', null, tr('Could not load the hymns: {0}', e.message))));
    return false;
  } finally {
    if (unsub) unsub();
  }
  if (seq !== renderSeq) return false;
  view.innerHTML = '';
  return true;
}

async function render() {
  const seq = ++renderSeq;
  route = parseHash();
  onInstallPrompt = null;
  if (cleanup) { cleanup(); cleanup = null; }
  const view = $('#view');
  view.innerHTML = '';
  view.className = '';
  document.body.classList.remove('sheet-only');
  const [screen, arg] = route.parts;
  if (screen !== 'h' && screen !== 'sheet') swapBack = null;   // a detour (home, search, settings) ends the back-to-hymn button
  if (screen !== 'search') $('#q').value = '';
  shownDepth = depth();
  $('#backBtn').hidden = !screen || shownDepth === 0;
  const tab = !screen ? 'home' : ['browse', 'favorites', 'recordings', 'settings'].includes(screen) ? screen : null;
  $('#favoritesTop').classList.toggle('current', tab === 'favorites');
  $('#settingsTop').classList.toggle('current', tab === 'settings');
  window.scrollTo(0, 0);

  let title = tr('Hymns');
  try {
    if (!screen) {
      homeScreen(view, seq);
    } else if (screen === 'search') {
      await searchScreen(view, route.params.get('q') || '', seq);
      title = tr('Search') + ' · ' + title;
    } else if (screen === 'browse' && (!arg || BY_CODE[arg.toUpperCase()])) {
      const code = arg ? arg.toUpperCase() : currentGroup;
      if (!DB.isFull() && !await waitForFullDb(view, seq)) return;
      browseScreen(view, code);
      title = BY_CODE[code].name + ' · ' + title;
    } else if (screen === 'favorites') {
      await favoritesScreen(view, seq);
      title = tr('Favorites') + ' · ' + title;
    } else if (screen === 'recordings') {
      if (!DB.isFull() && !await waitForFullDb(view, seq)) return;
      recordingsScreen(view);
      title = tr('Recordings') + ' · ' + title;
    } else if (screen === 'settings') {
      settingsScreen(view, seq);
      title = tr('Settings') + ' · ' + title;
    } else if ((screen === 'h' || screen === 'sheet') && arg) {
      const hymn = DB.hymn(arg) || await DB.ensureHymn(arg);
      if (seq !== renderSeq) return;
      if (!hymn) {
        notFound(view, arg);
      } else {
        if (hymn.id !== arg) { quietly(href('/' + screen + '/' + hymn.id, Object.fromEntries(route.params))); }
        if (screen === 'h') hymnScreen(view, hymn);
        else sheetScreen(view, hymn);
        title = hymn.id + ' · ' + (hymn.first || '') + ' · ' + tr('Hymns');
      }
    } else if (splitId(screen)) {
      quietly(href('/h/' + screen.toUpperCase()));
      return render();
    } else {
      notFound(view, screen);
    }
  } catch (e) {
    if (seq !== renderSeq) return;
    console.error(e);
    view.appendChild(h('div', {class: 'empty'}, h('h2', null, tr('Something went wrong')), h('p', null, String(e))));
  }
  if (seq === renderSeq) document.title = title;
}

function notFound(view, what) {
  view.appendChild(h('div', {class: 'empty'},
    h('h2', null, tr('No hymn “{0}”', what)),
    h('p', null, tr('It may have been removed or renumbered. '), h('a', {href: '#/'}, tr('Back to the start')))));
}

// ---- home ----

// A closed hint comes back after a day (the older 'installHintClosed' choice is no longer read, so it comes back too)
const INSTALL_HINT_REST = 24 * 60 * 60 * 1000;

// iPhone and iPad: Safari has no install prompt, so say how (until it is installed or the hint is closed)
function installHint() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
  if (installed || Date.now() - store.get('installHintClosedAt', 0) < INSTALL_HINT_REST) return null;
  if (!ios && !deferredInstall) return null;
  const box = h('section', {class: 'install card'},
    h('img', {src: 'icons/apple-touch-icon.png', alt: '', width: 44, height: 44}),
    h('div', null,
      h('b', null, tr('Install Hymns on this {0}', tr(ios ? (/iPad/.test(navigator.userAgent) ? 'iPad' : 'iPhone') : 'device'))),
      ios ? h('p', null, trh('Tap {0} Share, then {1}. It opens like an app and works without internet.', icon('share'), h('b', null, tr('Add to Home Screen'))))
        : h('p', null, trh('It opens like an app and works without internet. {0}',
          h('button', {class: 'link', onclick: async () => { deferredInstall.prompt(); deferredInstall = null; box.remove(); }}, tr('Install'))))),
    h('button', {class: 'icon-btn', 'aria-label': tr('Close'), onclick: () => { store.set('installHintClosedAt', Date.now()); box.remove(); }}, icon('close')));
  return box;
}

let deferredInstall = null;   // Chrome/Android's install prompt, kept for the hint's Install button
let onInstallPrompt = null;

// The same hint at the top of a hymn page (above its number): a link from a video or a message opens the hymn, never the home screen. Chrome
// fires its install prompt after the page has loaded, so a hint that was not possible yet is added when the prompt arrives.
function installHintFor(pane) {
  const box = installHint();
  if (box) { pane.prepend(box); return; }
  onInstallPrompt = () => {
    const late = pane.isConnected && !pane.querySelector('.install') ? installHint() : null;
    if (late) pane.prepend(late);
  };
}

function homeScreen(view, seq) {
  const counts = DB.groupCounts();
  const list = (ids) => h('ul', {class: 'hymn-list'}, ids.map((id) => hymnRow(DB.hymn(id))));
  const touch = window.matchMedia('(pointer: coarse)').matches;
  const listsBox = h('div', {class: 'home-lists'});
  let hero = null;

  const drawLists = () => {
    const recent = store.get('recent', []).filter((id) => DB.exists(id)).slice(0, 8);
    const favs = favorites().filter((id) => DB.exists(id)).slice(0, 8);
    if (hero) hero.hidden = !!(recent.length || favs.length);
    setKids(listsBox,
      // Favorites always shows (also empty): on phones it is the way to the Favorites page and its import
      h('section', {class: 'card'}, h('h2', null, icon('star'), tr('Favorites'),
        h('a', {class: 'link small', href: '#/favorites'}, favs.length ? tr('All') : tr('Import'))),
        favs.length ? list(favs) : h('p', {class: 'muted small home-empty'},
          tr('Tap the star on a hymn to keep it here, or import your favorites from the Android app.'))),
      recent.length ? h('section', {class: 'card'}, h('h2', null, tr('Recently opened'),
        h('button', {class: 'link small', onclick: () => { store.set('recent', []); render(); }}, tr('Clear'))), list(recent)) : null);
  };

  hero = h('section', {class: 'hero'},   // first-run hint only
    h('h1', null, tr('Hymns')),
    h('p', null, trh('Type a number to open it in {0}, or a few words from any line to search every hymnal.', h('b', null, BY_CODE[currentGroup].name))),
    h('div', {class: 'hero-tips'},
      h('button', {class: 'tip', onclick: () => go('#/h/' + currentGroup + '1')}, currentGroup + ' 1'),
      h('button', {class: 'tip', onclick: () => searchFor('blessings flow')}, '“blessings flow”'),
      h('button', {class: 'tip', onclick: () => searchFor('NS 151')}, 'NS 151'),
      touch ? null : h('button', {class: 'tip', onclick: () => $('#helpDialog').showModal()}, icon('keyboard'), tr('Shortcuts'))));
  drawLists();

  const home = h('div', {class: 'home'},
    hero,
    listsBox,
    h('section', {class: 'hymnals'},
      h('h2', null, tr('Hymnals')),
      h('div', {class: 'hymnal-grid'}, shownGroups().map((g) =>
        h('a', {class: 'hymnal-card' + (g.code === currentGroup ? ' current' : ''), href: '#/browse/' + g.code,
          style: groupStyle(g.code)},
          h('span', {class: 'code'}, g.code),
          h('span', {class: 'name', dir: 'auto'}, g.name),
          h('span', {class: 'count'}, bookSubtitle(g.code, tn('{0} hymn', '{0} hymns', counts[g.code]))))))));
  view.appendChild(home);
  installHintFor(home);   // Chrome may fire its install prompt after this screen is drawn

  if (!DB.isComplete()) {
    const needed = [...store.get('recent', []).slice(0, 8), ...favorites().slice(0, 8)];
    if (needed.some((id) => !DB.hymn(id))) {
      DB.ensureHymns(needed).then(() => { if (seq === renderSeq && home.isConnected) drawLists(); });
    }
  }
}

function hymnRow(hm, extra) {
  return h('li', null, h('a', {href: '#/h/' + hm.id, class: 'hymn-row'},
    chip(hm.group || splitId(hm.id).group, hm.id),
    h('span', {class: 'first', lang: langOf(hm.group || splitId(hm.id).group)}, hm.first || hm.line || ''),
    extra));
}

// ---- search ----

function searchFor(text) {
  $('#q').value = text;
  go(href('/search', {q: text}));
}

function highlight(text, words) {
  // normalise character by character, remembering where each normalised character came from
  let n = '';
  const map = [];
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i);
    const ch = String.fromCodePoint(cp);
    let c = ch.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase().replace(/ς/g, 'σ');
    if (!/^[\p{L}\p{M}\p{N}]+$/u.test(c)) c = ' ';
    if (!(c === ' ' && n.endsWith(' '))) for (const x of c) { n += x; map.push([i, i + ch.length]); }
    i += ch.length;
  }
  // the words together where they are together, else each word
  const phrase = words.join(' ');
  const parts = words.length > 1 && n.includes(phrase) ? [phrase] : words;
  const ranges = [];
  for (const w of parts) {
    const whole = DB.isShortWord(w);
    for (let at = n.indexOf(w); at >= 0 && w; at = n.indexOf(w, at + w.length)) {
      if (whole && ((at > 0 && n[at - 1] !== ' ') || (at + w.length < n.length && n[at + w.length] !== ' '))) continue;
      ranges.push([map[at][0], map[at + w.length - 1][1]]);
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const [s, e] of ranges) {
    if (s < pos) continue;
    frag.appendChild(document.createTextNode(text.slice(pos, s)));
    frag.appendChild(h('mark', null, text.slice(s, e)));
    pos = e;
  }
  frag.appendChild(document.createTextNode(text.slice(pos)));
  return frag;
}

// the second line of a result: why it matched, when it was not its first line (HYMNAL_SPEC.md §9.3)
function whyLine(r, words) {
  if (r.where === 'first') return null;
  const x = DB.hymn(r.id);
  if (!x) return null;
  const join = (sep, ...parts) => parts.map((p) => (p || '').trim()).filter(Boolean).join(sep);
  const label = (l, v) => (v || '').trim() ? tr(l, v.trim()) : '';
  switch (r.where) {
    case 'title': return {text: x.title || ''};
    case 'chorus': return {text: x.chorus || ''};
    case 'subject': return {text: tr('Subject: {0}', join(' – ', x.category, x.subcategory))};
    case 'people': return {text: join(' · ', label('Author: {0}', x.author), label('Composer: {0}', x.composer))};
    case 'music': return {text: join(' · ', label('Key: {0}', x.key), label('Tune: {0}', x.tune))};
    default: {
      const line = DB.matchLine(r.id, words);
      return line ? {text: line, lyrics: true} : null;
    }
  }
}

async function searchScreen(view, q, seq) {
  const singleBook = route.params.get('all') === '0';
  const only = ['music', 'people'].includes(route.params.get('in')) ? route.params.get('in') : null;
  // keep what is being typed (a space at the end); the URL has the text trimmed
  if ($('#q').value.trim() !== q) $('#q').value = q;
  const pq = DB.parseQuery(q, currentGroup);

  if (pq.id) {
    const main = DB.hymn(pq.id) || await DB.ensureHymn(pq.id);
    if (seq !== renderSeq) return;
    const box = h('div', {class: 'search'});
    view.replaceChildren(box);
    box.appendChild(h('h1', {class: 'results-title'}, main ? tr('Go to {0}', main.id) : tr('No hymn {0}', pq.id)));
    if (main) box.appendChild(h('section', {class: 'card list-card'}, h('ul', {class: 'hymn-list big'}, hymnRow(main, h('span', {class: 'enter'}, 'Enter ↵')))));
    if (pq.number) {
      if (DB.isFull()) {
        const no = pq.id.replace(/^\D+/, '');
        const others = shownGroups().filter((g) => g.code !== currentGroup).map((g) => DB.hymn(g.code + no)).filter(Boolean);
        if (others.length) {
          box.appendChild(h('h2', {class: 'results-sub'}, tr('Number {0} in other hymnals', no)));
          box.appendChild(h('section', {class: 'card list-card'}, h('ul', {class: 'hymn-list'}, others.map((o) => hymnRow(o)))));
        }
      } else {
        DB.whenFull().then(() => { if (seq === renderSeq) searchScreen(view, q, seq); }, () => {});
      }
    }
    return;
  }
  if (!pq.words.length) {
    const box = h('div', {class: 'search'});
    view.replaceChildren(box);
    box.appendChild(h('div', {class: 'empty'}, h('p', null, tr('Type a number or some words.'))));
    return;
  }
  if (!DB.isFull() && !await waitForFullDb(view, seq)) return;
  const box = h('div', {class: 'search'});
  view.appendChild(box);

  const t0 = performance.now();
  const found = DB.search(pq.words, pq.phrase, currentGroup, 3000, only).filter((r) => isShown(r.group) || r.group === currentGroup);
  const inGroup = found.filter((r) => r.group === currentGroup);
  const showAll = !singleBook || !inGroup.length;
  const results = showAll ? found : inGroup;
  const ms = Math.round(performance.now() - t0);

  box.appendChild(h('div', {class: 'results-head'},
    h('div', {class: 'seg', role: 'group'},
      h('a', {href: href('/search', {q, in: only}), class: showAll ? 'on' : ''}, tr('All hymnals'),
        h('span', {class: 'n'}, found.length)),
      h('a', {href: href('/search', {q, all: 0, in: only}), class: !showAll ? 'on' : '', 'aria-disabled': inGroup.length ? null : 'true'},
        BY_CODE[currentGroup].name, h('span', {class: 'n'}, inGroup.length))),
    h('span', {class: 'muted small', title: ms + ' ms'}, found.length >= 3000 ? tr('showing the first {0}', num(3000)) : '')));

  if (!results.length) {
    box.appendChild(h('div', {class: 'empty'}, h('p', null, tr('Nothing found for “{0}”.', q))));
    return;
  }
  const ul = h('ul', {class: 'hymn-list results'});
  box.appendChild(h('section', {class: 'card list-card'}, ul));
  let shown = 0;
  const more = h('button', {class: 'more', onclick: () => page()}, tr('Show more'));
  function page() {
    const next = results.slice(shown, shown + 60);
    for (const r of next) {
      const first = r.line || '';
      const why = whyLine(r, pq.words);
      ul.appendChild(h('li', null, h('a', {href: '#/h/' + r.id, class: 'hymn-row'},
        chip(r.group, r.id),
        h('span', {class: 'first', lang: langOf(r.group)}, highlight(first, pq.words)),
        why && DB.norm(why.text) !== DB.norm(first)
          ? h('span', {class: 'snippet', lang: langOf(r.group)}, why.lyrics ? '… ' : '', highlight(why.text, pq.words), why.lyrics ? ' …' : '')
          : null)));
    }
    shown += next.length;
    if (shown >= results.length) more.remove();
  }
  page();
  if (shown < results.length) box.appendChild(more);
}

// ---- browse ----

function browseScreen(view, code) {
  const g = BY_CODE[code];
  if (code !== currentGroup) setGroup(code);
  const tab = route.params.get('tab') === 'cat' ? 'cat' : 'no';
  const hymns = DB.list(code);
  const page = h('div', {class: 'browse', style: groupStyle(code)});
  view.appendChild(page);
  page.appendChild(h('header', {class: 'browse-head'},
    h('h1', null, chip(code), ' ', g.name),
    h('p', {class: 'muted'}, bookSubtitle(code, tn('{0} hymn', '{0} hymns', hymns.length))),
    h('div', {class: 'seg'},
      h('a', {href: href('/browse/' + code), class: tab === 'no' ? 'on' : ''}, tr('By number')),
      h('a', {href: href('/browse/' + code, {tab: 'cat'}), class: tab === 'cat' ? 'on' : ''}, tr('By category')))));

  if (tab === 'no') {
    page.appendChild(h('div', {class: 'numbers', dir: 'ltr'}, hymns.map((x) =>
      h('a', {href: '#/h/' + x.id, title: x.first || ''}, x.no))));
    return;
  }
  const cats = DB.categories(code);
  page.appendChild(h('div', {class: 'cats', dir: g.rtl ? 'rtl' : null, lang: langOf(code)}, cats.map((c) =>
    h('details', {class: 'card', open: cats.length <= 3 ? true : null},
      h('summary', null, c.name, h('span', {class: 'n'}, c.subs.reduce((n, s) => n + s.hymns.length, 0))),
      c.subs.map((s) => [
        s.name ? h('h3', null, s.name) : null,
        h('ul', {class: 'hymn-list'}, s.hymns.map((x) => hymnRow({id: x.id, group: code, first: x.first}))),
      ])))));
}

function shuffleCopy(list) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildShuffledQueue(tracks, startUrl, startHymn) {
  if (!tracks.length) return [];
  if (!startUrl) return shuffleCopy(tracks);
  const found = tracks.find((t) => t.url === startUrl);
  const rest = shuffleCopy(tracks.filter((t) => t.url !== startUrl));
  if (!found) return rest;
  const hymns = startHymn ? [startHymn, ...found.hymns.filter((x) => x !== startHymn)] : found.hymns;
  return [Object.assign({}, found, {hymns}), ...rest];
}

async function playAlbumFromCatalog(album, {startUrl = null, startHymn = null, shuffle = true, onStart = null} = {}) {
  const all = album.toTracks();
  if (!all.length) return;
  const tracks = shuffle ? buildShuffledQueue(all, startUrl, startHymn) : all;
  const started = await SC.playQueue(tracks, {album: album.name, artist: album.displayArtist});
  if (started) {
    if (onStart) onStart();
    if (tracks[0] && tracks[0].hymns[0]) go('#/h/' + tracks[0].hymns[0]);
  }
}

async function playAccountFromCatalog(account, {startUrl = null, startHymn = null, onStart = null} = {}) {
  const all = account.toTracks();
  if (!all.length) return;
  const tracks = buildShuffledQueue(all, startUrl, startHymn);
  const started = await SC.playBatched(tracks, {album: '', artist: account.displayName}, SC.ACCOUNT_BATCH_SIZE);
  if (started) {
    if (onStart) onStart();
    if (tracks[0] && tracks[0].hymns[0]) go('#/h/' + tracks[0].hymns[0]);
  }
}

// ---- recordings (SoundCloud browse & search: shared by #hymnalDialog's Recordings tab and #/recordings) ----

function renderRecordingsBody(body, {query = '', mode = 'albums', sort = 'most', albumKey = '', accountHandle = '',
  onMode, onSort, onOpenAlbum, onOpenAccount, onBack, onAfterPlay}) {
  const catalog = DB.soundCloudCatalog((code) => isShown(code));

  const albumRow = (alb, tokens, parentAccount) => {
    const songs = tn('{0} song', '{0} songs', alb.entries.length);
    const sub = alb.displayArtist ? alb.displayArtist + ' · ' + songs : songs;
    return h('li', {class: 'rec-item'},
      h('button', {type: 'button', class: 'rec-row', onclick: () => onOpenAlbum(alb, parentAccount)},
        h('span', {class: 'rec-icon rec-icon-album'}, icon('album')),
        h('span', {class: 'rec-text'},
          h('span', {class: 'rec-title'}, tokens.length ? highlight(alb.name, tokens) : alb.name),
          h('span', {class: 'rec-sub'}, tokens.length ? highlight(sub, tokens) : sub))),
      h('button', {
        type: 'button', class: 'icon-btn rec-play',
        title: tr('Shuffle album {0}', alb.name), 'aria-label': tr('Shuffle album {0}', alb.name),
        onclick: () => playAlbumFromCatalog(alb, {shuffle: true, onStart: onAfterPlay}),
      }, icon('shuffle')));
  };

  const accountRow = (acc, tokens) => {
    const songs = tn('{0} song', '{0} songs', acc.entries.length);
    const sub = acc.albums.length ? tn('{0} album', '{0} albums', acc.albums.length) + ' · ' + songs : songs;
    return h('li', {class: 'rec-item'},
      h('button', {type: 'button', class: 'rec-row', onclick: () => onOpenAccount(acc)},
        h('span', {class: 'rec-icon rec-icon-sc'}, icon('soundcloud')),
        h('span', {class: 'rec-text'},
          h('span', {class: 'rec-title'}, tokens.length ? highlight(acc.displayName, tokens) : acc.displayName),
          h('span', {class: 'rec-sub'}, sub))),
      h('button', {
        type: 'button', class: 'icon-btn rec-play',
        title: tr('Shuffle account {0}', acc.displayName), 'aria-label': tr('Shuffle account {0}', acc.displayName),
        onclick: () => playAccountFromCatalog(acc, {onStart: onAfterPlay}),
      }, icon('shuffle')));
  };

  const trackRow = (entry, sub, tokens, onPlay) => {
    const hid = entry.hymns[0] || '';
    const s = splitId(hid);
    return h('li', {class: 'rec-item'},
      h('button', {type: 'button', class: 'rec-row rec-track-btn', onclick: onPlay},
        s ? chip(s.group, hid) : h('span', {class: 'chip'}, hid),
        h('span', {class: 'rec-text'},
          h('span', {class: 'rec-title', lang: s ? langOf(s.group) : null}, tokens.length ? highlight(entry.title, tokens) : entry.title),
          sub ? h('span', {class: 'rec-sub'}, tokens.length ? highlight(sub, tokens) : sub) : null),
        h('span', {class: 'rec-play-hint', 'aria-hidden': 'true'}, icon('play'))));
  };

  const q = (query || '').trim();
  if (q) {
    const res = catalog.search(q);
    const tokens = DB.norm(q).split(' ').filter(Boolean);
    if (!res.albums.length && !res.accounts.length && !res.tracks.length) {
      setKids(body, h('div', {class: 'empty'}, h('p', null, tr('No matching SoundCloud recordings'))));
      return;
    }
    const sections = [];
    if (res.albums.length) {
      sections.push(
        h('div', {class: 'rec-sec-head'}, h('span', null, tr('Albums')), h('span', null, String(res.albums.length))),
        h('section', {class: 'card list-card'}, h('ul', {class: 'rec-list'}, res.albums.map((a) => albumRow(a, tokens, null)))));
    }
    if (res.accounts.length) {
      sections.push(
        h('div', {class: 'rec-sec-head'}, h('span', null, tr('SoundCloud Accounts')), h('span', null, String(res.accounts.length))),
        h('section', {class: 'card list-card'}, h('ul', {class: 'rec-list'}, res.accounts.map((a) => accountRow(a, tokens)))));
    }
    if (res.tracks.length) {
      sections.push(
        h('div', {class: 'rec-sec-head'}, h('span', null, tr('Recordings')), h('span', null, String(res.totalTracks))),
        h('section', {class: 'card list-card'}, h('ul', {class: 'rec-list'}, res.tracks.map((e) => {
          const sub = e.album ? (e.displayArtist ? e.displayArtist + ' · ' + e.album : e.album) : e.displayArtist;
          return trackRow(e, sub, tokens, () => {
            const alb = e.albumKey && catalog.albumByKey.get(e.albumKey);
            if (alb) { playAlbumFromCatalog(alb, {startUrl: e.url, startHymn: e.hymns[0], shuffle: true, onStart: onAfterPlay}); return; }
            const acc = e.account && catalog.accountByHandle.get(e.account);
            if (acc) { playAccountFromCatalog(acc, {startUrl: e.url, startHymn: e.hymns[0], onStart: onAfterPlay}); return; }
            SC.playQueue([e.toTrack()], {album: e.album, artist: e.displayArtist}).then((ok) => {
              if (ok) { if (onAfterPlay) onAfterPlay(); if (e.hymns[0]) go('#/h/' + e.hymns[0]); }
            });
          });
        }))));
    }
    setKids(body, ...sections);
    return;
  }

  if (albumKey) {
    const alb = catalog.albumByKey.get(albumKey);
    if (alb) {
      const songs = tn('{0} song', '{0} songs', alb.entries.length);
      const sub = alb.displayArtist ? alb.displayArtist + ' · ' + songs : songs;
      const header = h('section', {class: 'card rec-drill'},
        h('div', {class: 'rec-drill-top'},
          h('button', {type: 'button', class: 'icon-btn rec-back', 'aria-label': tr('Back'), onclick: onBack}, icon('prev')),
          h('div', {class: 'rec-drill-info'}, h('h1', null, alb.name), h('p', {class: 'muted small'}, sub))),
        h('div', {class: 'rec-actions'},
          h('button', {type: 'button', class: 'rec-btn primary', onclick: () => playAlbumFromCatalog(alb, {shuffle: true, onStart: onAfterPlay})},
            icon('shuffle'), tr('Shuffle album ({0})', alb.entries.length)),
          h('button', {type: 'button', class: 'rec-btn', onclick: () => playAlbumFromCatalog(alb, {shuffle: false, onStart: onAfterPlay})},
            tr('In order'))));
      const listCard = h('section', {class: 'card list-card'},
        h('ul', {class: 'rec-list'}, alb.entries.map((e) => {
          const line = e.firstLine && e.firstLine.toLowerCase() !== e.title.toLowerCase() ? e.firstLine : '';
          return trackRow(e, line, [], () => playAlbumFromCatalog(alb, {startUrl: e.url, startHymn: e.hymns[0], shuffle: true, onStart: onAfterPlay}));
        })));
      setKids(body, header, listCard);
      return;
    }
  }

  if (accountHandle) {
    const acc = catalog.accountByHandle.get(accountHandle);
    if (acc) {
      const songs = tn('{0} song', '{0} songs', acc.entries.length);
      const sub = acc.albums.length ? tn('{0} album', '{0} albums', acc.albums.length) + ' · ' + songs : songs;
      const shuffleLabel = acc.entries.length > SC.ACCOUNT_BATCH_SIZE
        ? tr('Shuffle {0} of {1}', SC.ACCOUNT_BATCH_SIZE, acc.entries.length)
        : tr('Shuffle all ({0})', acc.entries.length);
      const header = h('section', {class: 'card rec-drill'},
        h('div', {class: 'rec-drill-top'},
          h('button', {type: 'button', class: 'icon-btn rec-back', 'aria-label': tr('Back'), onclick: onBack}, icon('prev')),
          h('div', {class: 'rec-drill-info'}, h('h1', null, acc.displayName), h('p', {class: 'muted small'}, sub))),
        h('div', {class: 'rec-actions'},
          h('button', {type: 'button', class: 'rec-btn primary', onclick: () => playAccountFromCatalog(acc, {onStart: onAfterPlay})},
            icon('shuffle'), shuffleLabel)));
      const nodes = [header];
      if (acc.albums.length) {
        nodes.push(
          h('div', {class: 'rec-sec-head'}, h('span', null, tr('Albums')), h('span', null, String(acc.albums.length))),
          h('section', {class: 'card list-card'}, h('ul', {class: 'rec-list'}, acc.albums.map((a) => albumRow(a, [], acc.handle)))));
      }
      if (acc.singles.length) {
        nodes.push(
          h('div', {class: 'rec-sec-head'}, h('span', null, acc.albums.length ? tr('Singles') : tr('Recordings')), h('span', null, String(acc.singles.length))),
          h('section', {class: 'card list-card'}, h('ul', {class: 'rec-list'}, acc.singles.map((e) => {
            const line = e.firstLine && e.firstLine.toLowerCase() !== e.title.toLowerCase() ? e.firstLine : '';
            return trackRow(e, line, [], () => playAccountFromCatalog(acc, {startUrl: e.url, startHymn: e.hymns[0], onStart: onAfterPlay}));
          }))));
      }
      setKids(body, ...nodes);
      return;
    }
  }

  const nextSort = sort === 'most' ? 'az' : 'most';
  const controls = h('div', {class: 'rec-controls'},
    h('div', {class: 'seg', role: 'group'},
      h('button', {type: 'button', class: mode === 'albums' ? 'on' : '', onclick: () => onMode('albums')},
        tr('Albums'), h('span', {class: 'n'}, catalog.albums.length)),
      h('button', {type: 'button', class: mode === 'accounts' ? 'on' : '', onclick: () => onMode('accounts')},
        tr('Accounts'), h('span', {class: 'n'}, catalog.accounts.length))),
    h('button', {type: 'button', class: 'rec-sort', onclick: () => onSort(nextSort)},
      sort === 'most' ? tr('Most songs') + ' ▾' : tr('A–Z') + ' ▾'));

  if (mode === 'albums') {
    const list = sort === 'az'
      ? catalog.albums.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, {sensitivity: 'base'}))
      : catalog.albums;
    setKids(body, controls, list.length
      ? h('section', {class: 'card list-card'}, h('ul', {class: 'rec-list'}, list.map((a) => albumRow(a, [], null))))
      : h('div', {class: 'empty'}, h('p', null, tr('No SoundCloud recordings available'))));
  } else {
    const list = sort === 'az'
      ? catalog.accounts.slice().sort((a, b) => a.handle.localeCompare(b.handle, undefined, {sensitivity: 'base'}))
      : catalog.accounts;
    setKids(body, controls, list.length
      ? h('section', {class: 'card list-card'}, h('ul', {class: 'rec-list'}, list.map((a) => accountRow(a, []))))
      : h('div', {class: 'empty'}, h('p', null, tr('No SoundCloud recordings available'))));
  }
}

function recordingsScreen(view) {
  let mode = route.params.get('tab') === 'accounts' ? 'accounts' : 'albums';
  let sort = route.params.get('sort') === 'az' ? 'az' : 'most';
  const qInit = (route.params.get('q') || '').trim();
  const albumKey = route.params.get('album') || '';
  const accountHandle = route.params.get('account') || '';

  const page = h('div', {class: 'recordings'});
  view.appendChild(page);

  const searchInput = h('input', {
    type: 'search', class: 'rec-search-input', value: qInit,
    placeholder: tr('Search albums & accounts'), autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
    'aria-label': tr('Search albums & accounts'),
  });
  const clearBtn = h('button', {
    type: 'button', class: 'icon-btn rec-clear', 'aria-label': tr('Clear'), hidden: !qInit,
    onclick: () => { searchInput.value = ''; clearBtn.hidden = true; quietly(href('/recordings', {tab: mode === 'accounts' ? 'accounts' : null, sort: sort === 'az' ? 'az' : null})); draw(); searchInput.focus(); },
  }, icon('close'));
  const body = h('div', {class: 'rec-body'});
  page.append(h('div', {class: 'rec-search'}, icon('search'), searchInput, clearBtn), body);

  function draw() {
    renderRecordingsBody(body, {
      query: searchInput.value, mode, sort, albumKey, accountHandle,
      onMode: (m) => { mode = m; go(href('/recordings', {tab: m === 'accounts' ? 'accounts' : null, sort: sort === 'az' ? 'az' : null})); },
      onSort: (s) => { sort = s; go(href('/recordings', {tab: mode === 'accounts' ? 'accounts' : null, sort: s === 'az' ? 'az' : null})); },
      onOpenAlbum: (alb, parentAccount) => go(href('/recordings', {account: parentAccount || null, album: alb.key})),
      onOpenAccount: (acc) => go(href('/recordings', {account: acc.handle})),
      onBack: () => { if (depth() > 0) goBack(); else go(accountHandle && albumKey ? href('/recordings', {account: accountHandle}) : '#/recordings'); },
    });
  }

  let timer = null;
  searchInput.addEventListener('input', () => {
    clearBtn.hidden = !searchInput.value;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const q = searchInput.value.trim();
      if (q) quietly(href('/recordings', {q}));
      else quietly(href('/recordings', {tab: mode === 'accounts' ? 'accounts' : null, sort: sort === 'az' ? 'az' : null, account: accountHandle || null, album: albumKey || null}));
      draw();
    }, 80);
  });
  draw();
}

// ---- a hymn ----

// stanza markup -> nodes: only line breaks, italics and underlines are kept
function richText(html) {
  const doc = new DOMParser().parseFromString('<div>' + (html || '').replace(/<!--[\s\S]*?-->/g, '') + '</div>', 'text/html');
  const out = document.createDocumentFragment();
  (function walk(src, dst) {
    for (const n of src.childNodes) {
      if (n.nodeType === 3) dst.appendChild(document.createTextNode(n.textContent));
      else if (n.nodeName === 'BR') dst.appendChild(document.createElement('br'));
      // italics across a line break are dropped: lines are split at top-level breaks
      else if (['I', 'EM', 'U', 'B', 'STRONG'].includes(n.nodeName) && !n.querySelector('br')) walk(n, dst.appendChild(document.createElement(n.nodeName.toLowerCase())));
      else if (n.nodeType === 1) walk(n, dst);
    }
  })(doc.body.firstChild, out);
  // one block per line, so a line too long for the screen wraps with a hanging indent
  const lines = document.createDocumentFragment();
  let line = null;
  for (const n of [...out.childNodes]) {
    if (n.nodeName === 'BR') { line = null; continue; }
    if (!line) line = lines.appendChild(h('div', {class: 'line'}));
    line.appendChild(n);
  }
  for (const l of [...lines.childNodes]) if (!l.textContent.trim()) l.remove();
  return lines;
}

function stanzaKind(no) {
  const n = (no || '').toLowerCase();
  if (n === 'chorus') return 'chorus';
  if (/note/.test(n) || n === 'copyright') return 'note';
  return 'verse';
}

// the stanzas as the app shows them: a hymn with one chorus has it after every stanza that follows it
function lyricsNode(hymn) {
  const g = BY_CODE[hymn.group];
  const box = h('div', {class: 'lyrics' + (g.cjk ? ' cjk' : ''), dir: g.rtl ? 'rtl' : null, lang: langOf(hymn.group)});
  if (!hymn.stanzas.length) box.appendChild(h('p', {class: 'muted'}, tr('No lyrics for this hymn.')));
  const choruses = hymn.stanzas.filter((s) => stanzaKind(s.no) === 'chorus');
  const repeat = repeatChorus && choruses.length === 1;
  let chorus = null;
  const node = (s, kind, again) => h('div', {class: 'stanza ' + kind + (again ? ' again' : '')},
    h('div', {class: 'no'}, kind === 'verse' && s.no !== '-' ? s.no : ''),
    h('div', {class: 'text'}, s.note ? h('div', {class: 'stanza-note'}, s.note) : null, richText(s.text)));
  for (const s of hymn.stanzas) {
    const kind = stanzaKind(s.no);
    box.appendChild(node(s, kind, false));
    if (kind === 'chorus') chorus = s;
    else if (kind === 'verse' && repeat && chorus) box.appendChild(node(chorus, 'chorus', true));
  }
  return box;
}

// the lyrics as plain text, for the clipboard
function lyricsText(hymn) {
  const out = [hymn.id + (hymn.first ? ' · ' + hymn.first : ''), ''];
  for (const s of hymn.stanzas) {
    const kind = stanzaKind(s.no);
    if (kind === 'verse') out.push(s.no);
    else if (kind === 'chorus') out.push(s.note ? '(' + s.note + ')' : '');
    out.push(DB.plain(s.text), '');
  }
  return out.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim() + '\n';
}

// the Search row of the links card: YouTube and SoundCloud searches for the hymn, the words made as the Android app's
// YouTube button does (YouTubeSearchLauncher.searchFor). English and New Songs recordings are titled with the number
// ("Hymn 313", "NS 46"); the other books use the first stanza line and the first chorus line.
function searchWords(hymn) {
  const first = hymn.first || '', chorus = hymn.chorus || '';
  const prefix = {E: 'Hymn ', NS: 'NS '}[hymn.group.toUpperCase()];
  const query = prefix && hymn.no ? prefix + hymn.no + ' ' + first : (first ? first + ' ' : '') + chorus;
  // the Android app's punctuation, plus ? ’, the full-width marks and CJK brackets; the marks are removed (heav'n -> heavn); runs of spaces count as one, so no "++"
  return query.replace(/[+.;!?"':,\u2019\uff0c\uff1b\uff1f\uff01\u3002\uff0e\u3001\u300c\u300d\u300e\u300f\u3010\u3011\u300a\u300b]/g, '').trim().replace(/\s+/g, '+');
}
const youtubeSearchUrl = (hymn) => 'https://www.youtube.com/results?search_query=' + searchWords(hymn);
const soundcloudSearchUrl = (hymn) => 'https://soundcloud.com/search/sounds?q=' + searchWords(hymn);

// the Share button (as the Android one): a small menu under it. Where the browser can share (phones, tablets, Safari,
// Edge) it offers Share lyrics, Share link and Copy lyrics; elsewhere Copy lyrics and Copy link.
const hymnLink = (hymn) => hymn.id + (hymn.first ? ' \u00b7 ' + hymn.first : '') + '\n' + WEB_URL + '#/h/' + hymn.id;
async function copyText(text, done) {
  try { await navigator.clipboard.writeText(text); toast(done); } catch (e) { toast(tr('Could not copy')); }
}
async function shareNow(text, title) {
  try { await navigator.share({title, text}); } catch (e) { if (e.name !== 'AbortError') toast(tr('Could not share')); }
}
function shareMenu(hymn, anchor) {
  document.querySelector('.share-menu')?.remove();
  const title = hymn.id + (hymn.first ? ' \u00b7 ' + hymn.first : '');
  const items = navigator.share
    ? [['shareNodes', tr('Share lyrics'), () => shareNow(lyricsText(hymn), title)], ['link', tr('Share link'), () => shareNow(hymnLink(hymn), title)], ['copy', tr('Copy lyrics'), () => copyLyrics(hymn)]]
    : [['copy', tr('Copy lyrics'), () => copyLyrics(hymn)], ['link', tr('Copy link'), () => copyText(hymnLink(hymn), tr('Link copied'))]];
  popupMenu(anchor, items.map(([ic, label, fn]) => ({icon: ic, label, run: fn})));
}


async function copyLyrics(hymn) {
  try {
    await navigator.clipboard.writeText(lyricsText(hymn));
    toast(tr('Lyrics copied'));
  } catch (e) {
    toast(tr('Could not copy the lyrics'));
  }
}

// the Bible references as links to the Recovery Version text (as hymnal.net does); a part that can't be read stays text
function scriptureNode(verses) {
  const refs = parseScripture(verses);
  if (!refs.length) return null;
  return h('span', {class: 'scripture'}, refs.map((r, i) => [i ? ', ' : '',
    r.url ? h('a', {href: r.url, target: '_blank', rel: 'noopener', title: tr('Open in the Recovery Version')}, r.text) : r.text]));
}

function metaNode(hymn) {
  // each value but the scripture opens the search (all hymnals) for it; a person without the life dates
  // and only in its own column of the search table (music, people): 4/4 is a time there, but a scripture reference
  // in a subject or the lyrics (&in=, dropped as soon as the words are edited)
  const find = (value, words, column) => h('a', {href: href('/search', {q: '"' + (words || value).replace(/"/g, '') + '"', all: 1, in: column})}, value);
  const person = (p) => p && find(p, p.replace(/\s*\([^)]*\)/g, '').replace(/,\s*v\.\s*\d+.*$/, '').trim(), 'people');
  const plain = (v) => v && find(v, null, 'music');
  const items = [
    [tr('Author'), person(hymn.author)], [tr('Composer'), person(hymn.composer)], [tr('Meter'), plain(hymn.meter)],
    [tr('Key'), plain(hymn.key)], [tr('Time'), plain(hymn.time)],
    [tr('Tune'), hymn.tune && hymn.tune.trim() !== '0' ? find(hymn.tune.trim(), null, 'music') : null],
    [tr('Scripture'), scriptureNode(hymn.verse)],
    [tr('From'), hymn.parentId && hymn.parentId !== hymn.id ? h('a', {href: '#/h/' + hymn.parentId}, hymn.parentId) : null],
  ].filter(([, v]) => v);
  return h('footer', {class: 'card meta'},
    h('h2', {class: 'card-label'}, tr('Details')),
    hymn.sheetId ? null : h('p', {class: 'no-sheet'}, tr('No sheet music for this hymn.')),
    items.length ? h('dl', null, items.map(([k, v]) => [h('dt', null, k), h('dd', null, v)])) : null);
}

// A card of the hymn page that folds into its title row (as the Android app's JUKEBOX and LISTEN AND LINKS, which fold as
// its OTHER LANGUAGES does): a tap on "TITLE      Hide ▴" hides the rest of the card, "Show ▾" brings it back. Kept for
// every hymn (store key). -> the card's h2
function foldTitle(card, title, key) {
  const act = h('span', {class: 'fold-act'});
  const btn = h('button', {type: 'button', class: 'fold-head'}, h('span', null, title), act);
  const show = (folded) => {
    card.classList.toggle('folded', folded);
    btn.setAttribute('aria-expanded', String(!folded));
    act.textContent = folded ? tr('Show') + ' ▾' : tr('Hide') + ' ▴';
  };
  btn.addEventListener('click', () => { const folded = !card.classList.contains('folded'); store.set(key, folded); show(folded); });
  show(!!store.get(key, false));
  return h('h2', null, btn);
}

// The jukebox (Proposal 1 Unified Bottom Dock on the lyrics tab): floating frosted bottom mini-player matching the
// sheet viewer's dock, with a 3px top progress bar, slim 1-row Play/Style/Loop/Expand/Close bar, and an expandable
// drawer with 4 category tabs (Hymn's own | Piano | Guitar | Melody), horizontal style chips (shuffle controls live
// only in the sheet music viewer), Chorale More walking switch, and Tempo slider.
function jukeboxCard(hymn, stopOthers, onChange) {
  const JB_IC = {
    play: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M7.5 5.2v13.6L19 12z"/></svg>',
    stop: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
    loop: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
    chevUp: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>',
    chevDown: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    close: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>',
  };
  const el = h('section', {class: 'ud-dock jukebox-dock', hidden: true, role: 'region', 'aria-label': tr('Jukebox')});
  const prefs = Object.assign({loop: true}, store.get('jukebox', {}), {speed: 1});   // the tempo is not kept: every hymn starts at its own
  const keep = () => store.set('jukebox', {loop: !!prefs.loop});
  const allTunes = DB.tunesOf(hymn);
  let playableTunes = [];
  let activeSheet = hymn.sheetId;
  const sheetInfos = new Map();
  let J = null, info = null, juke = null, playing = false, disposed = false, expanded = true, startIt = null, stopIt = null, selectTuneFn = async () => {}, ro = null;
  let inlineMode = false, readyOk = false, closeBtnRef = null, setExpandedRef = null;
  const setHeight = () => {
    if (!inlineMode && !el.hidden) document.body.style.setProperty('--editor-h', (el.offsetHeight + 14) + 'px');
  };
  const syncBody = () => {
    const floatingOpen = !inlineMode && !el.hidden;
    document.body.classList.toggle('jukebox-open', floatingOpen);
    if (!floatingOpen) document.body.style.removeProperty('--editor-h');
    else setHeight();
  };
  const changed = () => { if (onChange) onChange(); };
  const ready = (async () => {
    try {
      const mod = await import('./jukebox.js');
      J = mod;
      const list = allTunes.length ? allTunes : [{sheet: hymn.sheetId, kind: 'main', ord: 0, tune: hymn.tune || null, name: null}];
      const loaded = await Promise.all(list.map(async (t) => {
        try {
          const xml = await host.mei(t.sheet);
          const si = J.sheetInfo(xml);
          if (si.playable) { sheetInfos.set(t.sheet, si); return t; }
        } catch (e) { /* skip unplayable */ }
        return null;
      }));
      playableTunes = loaded.filter(Boolean);
      if (disposed || !playableTunes.length) return false;
      if (hymn.familyTunes && playableTunes[0].sheet !== hymn.sheetId) return false;   // a chords-only New Tune: Play must not sing the original tune instead
      activeSheet = playableTunes[0].sheet;
      info = sheetInfos.get(activeSheet);
      readyOk = true;
      build();
      if (inlineMode && !disposed) {
        el.hidden = false;
        if (closeBtnRef) closeBtnRef.hidden = true;
        if (setExpandedRef) setExpandedRef(window.matchMedia('(min-width: 1080px)').matches);
        syncBody();
      }
      return true;
    } catch (e) { return false; /* no sheet to read: no jukebox */ }
  })();
  // Play: shows the dock and plays in it, or, while it plays, stops it (the dock stays). false: nothing to play
  async function toggle() {
    Player.unlock();
    if (!(await ready) || disposed) return false;
    if (playing) { stopIt(); return true; }
    el.hidden = false;
    syncBody();
    startIt();
    changed();
    return true;
  }
  async function playTune(sheetId) {
    Player.unlock();
    if (!(await ready) || disposed || !sheetInfos.has(sheetId)) return false;
    el.hidden = false;
    syncBody();
    await selectTuneFn(sheetId, true);
    changed();
    return true;
  }
  function close() { if (playing) stopIt(); if (!inlineMode) el.hidden = true; syncBody(); changed(); }
  function setInline(on) {
    inlineMode = !!on;
    el.classList.toggle('jukebox-inline', inlineMode);
    if (closeBtnRef) closeBtnRef.hidden = inlineMode;
    if (inlineMode) {
      if (readyOk && !disposed) {
        el.hidden = false;
        if (setExpandedRef) setExpandedRef(window.matchMedia('(min-width: 1080px)').matches);
      }
    } else if (!playing) {
      el.hidden = true;
    }
    syncBody();
  }

  function build() {
    prefs.speed = Math.max(J.MIN_SPEED, Math.min(J.MAX_SPEED, +prefs.speed || 1));
    const subsOf = (gid) => J.STYLES.filter((x) => x.group === gid);
    const randomIn = (gid, not) => {
      let pool = subsOf(gid).filter((x) => x.random && x.id !== not);
      if (!pool.length) pool = subsOf(gid).filter((x) => x.id !== not);
      return pool[Math.floor(Math.random() * pool.length)] || null;
    };
    let curStyle = J.styleFor(null, info.own), curWalk = false;
    if (subsOf(curStyle.group).length > 1) curStyle = randomIn(curStyle.group);

    const multiTune = playableTunes.length > 1;
    const currentTuneObj = () => playableTunes.find((t) => t.sheet === activeSheet) || playableTunes[0];

    const fill = h('i');
    const progBar = h('div', {class: 'ud-prog', 'aria-hidden': 'true'}, fill);
    const playBtn = h('button', {class: 'ud-play', type: 'button', 'aria-pressed': 'false'});
    const nameEl = h('div', {class: 'ud-name'});
    const tempoBadge = h('span');
    const extraBadge = h('span');
    const barBadge = h('span');
    const subEl = h('div', {class: 'ud-sub'}, tempoBadge, extraBadge, barBadge);
    const metaBtn = h('button', {
      class: 'ud-meta' + (multiTune ? ' ud-tune-pick' : ''),
      type: 'button',
      'aria-haspopup': multiTune ? 'menu' : null,
      'aria-expanded': multiTune ? 'false' : 'true',
      title: multiTune ? tr('Choose tune') : tr('Style & tempo'),
    }, nameEl, subEl);
    const loopBtn = h('button', {class: 'ud-icbtn ud-loop', type: 'button', 'aria-pressed': String(!!prefs.loop), title: tr('Play again and again'), 'aria-label': tr('Loop')});
    loopBtn.innerHTML = JB_IC.loop;
    const expandBtn = h('button', {class: 'ud-icbtn ud-expand', type: 'button', 'aria-expanded': 'true', title: tr('Style & tempo'), 'aria-label': tr('Style & tempo')});
    const closeBtn = h('button', {class: 'ud-icbtn ud-close', type: 'button', title: tr('Close the jukebox'), 'aria-label': tr('Close the jukebox'), onclick: close});
    closeBtn.innerHTML = JB_IC.close;
    closeBtn.hidden = inlineMode;
    closeBtnRef = closeBtn;
    const bar = h('div', {class: 'ud-bar'}, playBtn, metaBtn, loopBtn, expandBtn, closeBtn);

    const tabsEl = h('div', {class: 'ud-tabs', role: 'group', 'aria-label': tr('Category')});
    const chipRail = h('div', {class: 'ud-rail', role: 'group', 'aria-label': tr('Style')});
    const tempoBtn = h('button', {class: 'ud-tempo', type: 'button', title: tr('The hymn\'s own tempo')});
    const speed = h('input', {class: 'ud-speed', type: 'range', min: String(J.MIN_SPEED), max: String(J.MAX_SPEED), step: '0.05', 'aria-label': tr('Tempo')});
    speed.value = String(prefs.speed);
    const mixWrap = h('div', {class: 'ud-mix'});
    const optRow = h('div', {class: 'ud-row'}, h('div', {class: 'ud-tempo-wrap'}, tempoBtn, speed), mixWrap);
    const drawer = h('div', {class: 'ud-drawer'}, tabsEl, chipRail, optRow);

    el.append(progBar, bar, drawer);
    ro = new ResizeObserver(setHeight);
    ro.observe(el);

    const setExpanded = (on) => {
      expanded = !!on;
      drawer.hidden = !expanded;
      el.classList.toggle('open', expanded);
      if (!multiTune) metaBtn.setAttribute('aria-expanded', String(expanded));
      expandBtn.setAttribute('aria-expanded', String(expanded));
      expandBtn.classList.toggle('on', expanded);
      expandBtn.innerHTML = expanded ? JB_IC.chevDown : JB_IC.chevUp;
      setHeight();
    };
    setExpandedRef = setExpanded;
    if (multiTune) {
      metaBtn.addEventListener('click', () => {
        popupMenu(metaBtn, playableTunes.map((t) => ({
          icon: 'note',
          label: tuneLabel(t),
          checked: t.sheet === activeSheet,
          run: () => selectTuneFn(t.sheet, false),
        })), 'sheet-menu');
      });
    } else {
      metaBtn.addEventListener('click', () => setExpanded(!expanded));
    }
    expandBtn.addEventListener('click', () => setExpanded(!expanded));
    setExpanded(true);

    const catBtns = new Map();
    function buildCatTabs() {
      tabsEl.textContent = '';
      catBtns.clear();
      for (const grp of J.GROUPS) {
        if (grp.id === 'own' && !info.own) continue;
        const b = h('button', {type: 'button', 'aria-pressed': 'false'}, tr(grp.name));
        b.addEventListener('click', () => {
          if (grp.id === curStyle.group) return;
          choose(subsOf(grp.id).length > 1 ? randomIn(grp.id) : J.STYLES.find((x) => x.group === grp.id));
        });
        catBtns.set(grp.id, b);
        tabsEl.appendChild(b);
      }
    }
    buildCatTabs();

    function renderMetaHeader() {
      if (multiTune) {
        const t = currentTuneObj();
        nameEl.replaceChildren(document.createTextNode(tuneLabel(t) + ' '), h('span', {class: 'ud-caret', 'aria-hidden': 'true'}, '▾'));
        tempoBadge.textContent = '';
        extraBadge.textContent = '';
        subEl.hidden = !barBadge.textContent;
      } else {
        const parts = [tr(curStyle.name)];
        if (curStyle.walk && curWalk) parts.push(tr('More walking'));
        nameEl.textContent = parts.join(' · ');
        extraBadge.textContent = prefs.loop ? ' · ' + tr('Loop') : '';
        subEl.hidden = false;
      }
    }

    function renderStyles() {
      const subs = subsOf(curStyle.group);
      renderMetaHeader();
      for (const [gid, b] of catBtns) b.setAttribute('aria-pressed', String(gid === curStyle.group));

      chipRail.textContent = '';
      if (subs.length > 1) {
        chipRail.hidden = false;
        for (const st of subs) {
          const on = st.id === curStyle.id;
          const b = h('button', {class: 'ud-chip', type: 'button', 'aria-pressed': String(on)}, tr(st.name));
          b.addEventListener('click', () => choose(st));
          chipRail.appendChild(b);
        }
      } else {
        chipRail.hidden = true;
      }

      mixWrap.textContent = '';
      if (curStyle.walk) {
        const sw = h('button', {class: 'ud-switch', type: 'button', role: 'switch', 'aria-checked': String(curWalk), title: tr('The bass and the tenor walk between the chords more often')},
          h('span', {class: 'ud-track', 'aria-hidden': 'true'}), h('span', {class: 'ud-switch-lbl'}, tr('More walking')));
        sw.addEventListener('click', () => { curWalk = !curWalk; renderStyles(); again(); });
        mixWrap.appendChild(sw);
      }
      setHeight();
    }

    function choose(st) {
      if (!st || st.id === curStyle.id) return;
      curStyle = st;
      renderStyles();
      again();
    }

    const showTempo = () => {
      const txt = '♩ = ' + Math.round(info.bpm * prefs.speed);
      tempoBtn.textContent = txt;
      if (!multiTune) tempoBadge.textContent = txt;
    };
    const show = () => {
      playBtn.innerHTML = playing ? JB_IC.stop : JB_IC.play;
      playBtn.setAttribute('aria-pressed', String(playing));
      changed();
      const label = playing ? tr('Stop') : tr('Play');
      playBtn.title = label;
      playBtn.setAttribute('aria-label', label);
      loopBtn.classList.toggle('on', !!prefs.loop);
      loopBtn.setAttribute('aria-pressed', String(!!prefs.loop));
      if (!playing) { fill.style.width = '0'; barBadge.textContent = ''; }
      renderMetaHeader();
    };
    const onBar = (barNo, bars) => {
      fill.style.width = (100 * barNo / Math.max(1, bars)) + '%';
      barBadge.textContent = (tempoBadge.textContent ? ' · ' : '') + tr('Bar {0} of {1}', barNo, bars);
      if (multiTune) subEl.hidden = false;
    };
    const options = () => ({style: curStyle.id, loop: !!prefs.loop, speed: prefs.speed, seed: 0, walk: !!(curStyle.walk && curWalk)});
    function start() {
      if (!playing) {
        stopOthers();
        if (juke) juke.stop();
        const sid = activeSheet;
        juke = J.jukeboxPlayer({
          load: async () => {
            await loadScript('music.js');
            const [xml, saved] = await Promise.all([host.mei(sid), host.edits.get(sid).catch(() => null)]);
            return {xml, edits: saved && saved.bars};
          },
          onBar, onStop: () => { playing = false; show(); }});
      }
      playing = true;
      show();
      juke.play(options()).catch((e) => { console.error(e); playing = false; show(); toast(tr('Sorry, no tune for this hymn')); });
    }
    selectTuneFn = async (nextSheetId, forcePlay) => {
      if (!nextSheetId || !sheetInfos.has(nextSheetId)) return;
      const wasPlaying = playing;
      const changedSheet = nextSheetId !== activeSheet;
      if (changedSheet) {
        if (playing) stopIt();
        activeSheet = nextSheetId;
        info = sheetInfos.get(activeSheet);
        if (curStyle.group === 'own' && !info.own) curStyle = J.styleFor(null, false);
        buildCatTabs();
        renderStyles();
        showTempo();
      }
      if (forcePlay || wasPlaying) start();
    };
    const again = () => { if (playing) start(); };
    startIt = start;
    stopIt = () => { if (juke) juke.stop(); playing = false; show(); };
    playBtn.addEventListener('click', () => { if (playing) stopIt(); else start(); });
    speed.addEventListener('input', () => { prefs.speed = parseFloat(speed.value) || 1; showTempo(); });
    speed.addEventListener('change', () => { keep(); again(); });
    tempoBtn.addEventListener('click', () => { speed.value = '1'; prefs.speed = 1; showTempo(); keep(); again(); });
    loopBtn.addEventListener('click', () => { prefs.loop = !prefs.loop; keep(); show(); again(); });
    renderStyles();
    showTempo();
    show();
  }
  const isPlayable = async (sheetId) => !!(await ready) && sheetInfos.has(sheetId);
  return {el, ready, toggle, playTune, isPlayable, close, setInline, get playing() { return playing; }, stopPlay() { if (playing) stopIt(); },
    stop() { disposed = true; if (ro) ro.disconnect(); if (juke) juke.stop(); document.body.classList.remove('jukebox-open'); }};
}

// the card under the details for links that open outside the app (the Android app's "Listen and links" card), in sections:
// Recordings (the hymn's sung YouTube and SoundCloud links, or those of the nearest hymn above it that has some),
// Instrumental (its instrumental recordings, each with a music-note icon and an Instrumental pill), Piano videos
// (its parent's when it has none), New tunes (the Be Filled hymns with another tune for its words, each with its own
// recordings under it) and Search (YouTube and SoundCloud). A link is a row of at least 56 px (icon, who made it, which
// album, an arrow); where the card is wide (a tablet, an unfolded phone) the links are cards in a grid (app.css). A section
// shows its first LINKS_SHOWN links and a "Show N more" button; the links a book's editor chose (no publisher, no album: the
// Spanish and German youth books) are always shown.
const LINKS_SHOWN = 3;
function linksNode(hymn) {
  const open = {};   // section key -> all links shown
  const platform = (kind) => (kind === 'soundcloud' ? 'SoundCloud' : 'YouTube');
  // no recording of its own: the nearest hymn above it that has some; in another language each link says which
  // ("English – NYCYPCD") so nobody takes an English recording for a Spanish one
  const up = DB.inheritedLinks(hymn);
  const language = up && (languageName(splitId(up.from).group) || DB.languageOf(splitId(up.from).group));
  const foreign = up && DB.languageOf(splitId(up.from).group) !== DB.languageOf(hymn.group);
  // two links of a list with the same title get numbers ("Saints' Singing 1", "Saints' Singing 2"); LinkTitles.java does the same
  const numberSame = (items) => {
    const total = {}, seen = {};
    items.forEach((i) => { total[i.title] = (total[i.title] || 0) + 1; });
    items.forEach((i) => { if (total[i.title] > 1) { seen[i.title] = (seen[i.title] || 0) + 1; i.title += ' ' + seen[i.title]; } });
    return items;
  };
  // a SoundCloud recording a hymn of the app sings (not an instrumental, which is keyed by its tune) plays in the app's
  // SoundCloud bar, with the rest of its album after it (prototype)
  const recItem = (r, tuneId, useForeign = true, hymnId = null) => {
    const title = r.label || r.album || platform(r.kind);
    const sub = r.label ? (r.album || platform(r.kind)) : (r.album ? (r.artist && r.artist !== r.album ? r.artist : platform(r.kind)) : null);
    return {icon: r.instrumental ? 'note' : (r.kind === 'soundcloud' ? 'soundcloud' : 'play'),
      title: !tuneId && useForeign && foreign ? language + ' – ' + title : title,
      sub: tuneId ? (sub ? tuneId + ' · ' + sub : tuneId) : sub, tag: r.instrumental, href: r.url, pinned: !r.label && !r.album, kids: [],
      sc: r.kind === 'soundcloud' && !r.instrumental && hymnId ? {url: r.url, hymn: hymnId, album: r.album, artist: r.artist} : null};
  };
  const own = numberSame((up ? up.recordings : DB.recordings(hymn)).map((r) => recItem(r, null, true, up ? up.from : hymn.id)));
  const inst = numberSame(DB.instrumentals(hymn).map((r) => recItem(r, null, false)));
  const piano = DB.videos(hymn).map((v) => ({icon: 'piano', title: v.label || tr('Video'), sub: tr('Piano video · YouTube'),
    href: v.url, kids: []}));
  // a New Tune listed in the Tunes card ("New Tune - BF404", which opens its words) contributes only its recordings here; one without
  // a sheet is not in that card, so it keeps a row that opens it
  const listed = new Set(DB.tunesOf(hymn).filter(isNewTuneHymn).map((t) => t.sheet));
  const tunes = DB.newTunes(hymn).flatMap((t) => {
    const found = numberSame(t.recordings.map((r) => recItem(r, t.id, false, t.id)));
    if (listed.has(t.id)) return found;
    return [{icon: 'tune', title: tr('{0} · New tune', t.id), sub: tr('Same words, another tune · opens in the app'),
      href: '#/h/' + t.id, inApp: true, kids: found}];
  });
  const find = [
    {icon: 'search', title: 'YouTube', sub: tr('Search for this hymn'), href: youtubeSearchUrl(hymn), kids: []},
    {icon: 'search', title: 'SoundCloud', sub: tr('Search for this hymn'), href: soundcloudSearchUrl(hymn), kids: []},
  ];
  const row = (it, child) => h('a', {class: 'lk-row' + (child ? ' child' : ''), href: it.href,
    target: it.inApp ? null : '_blank', rel: it.inApp ? null : 'noopener',
    // Ctrl/Cmd/Shift-click still opens SoundCloud itself
    onclick: it.sc ? (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); playSoundCloud(it.sc); } : null},
  h('span', {class: 'lk-ic' + (it.icon === 'soundcloud' ? ' sc' : '')}, icon(it.icon)),
  h('span', {class: 'lk-t'},
    h('span', {class: 'lk-t1'}, h('span', {class: 'lk-title'}, it.title), it.tag ? h('span', {class: 'lk-tag'}, tr('Instrumental')) : null),
    it.sub ? h('span', {class: 'lk-t2'}, it.sub) : null),
  h('span', {class: 'lk-go', 'aria-hidden': 'true'}, it.inApp ? '›' : it.sc ? '▸' : '↗'));
  const section = (key, title, items) => {
    if (!items.length) return null;
    const box = h('div', {class: 'lk-section'});
    const draw = () => {
      let n = 0;
      const shown = items.filter((it) => it.pinned || open[key] || ++n <= LINKS_SHOWN);
      const hidden = items.length - shown.length;
      box.replaceChildren(
        h('div', {class: 'lk-head'}, h('span', null, title), h('span', {class: 'lk-n'}, String(items.length))),
        h('div', {class: 'lk-list'}, shown.flatMap((it) => [row(it, false), ...it.kids.map((k) => row(k, true))])),
        ...(hidden > 0 || open[key] ? [h('button', {type: 'button', class: 'lk-more', 'aria-expanded': String(!!open[key]),
          onclick: () => { open[key] = !open[key]; draw(); }},
        open[key] ? tr('Show fewer') : tr('Show {0} more', hidden))] : []));
    };
    draw();
    return box;
  };
  // every hymn has the search section, so the card is on every hymn page
  const card = h('section', {class: 'card links-card'});
  append(card, [foldTitle(card, tr('Listen and links'), 'linksFolded'),   // it folds into its title, as the jukebox does
    section('rec', tr('Recordings'), own), section('inst', tr('Instrumental'), inst),
    section('piano', tr('Piano videos'), piano), section('tunes', tr('New tunes'), tunes), section('search', tr('Search'), find)]);
  return card;
}

// the SoundCloud bar's queue for a tapped recording: that recording first, then in random order the rest of its album,
// or for a recording with no album the artist's others, MOST_OF_AN_ARTIST in all at most (SoundCloudPlayer.queueFor)
const MOST_OF_AN_ARTIST = 30;
function playSoundCloud({url, hymn, album, artist}) {
  const all = album ? DB.albumTracks(album, artist) : DB.artistTracks(url, artist);
  const found = all.find((t) => t.url === url);
  const first = found ? Object.assign({}, found, {hymns: [hymn, ...found.hymns.filter((x) => x !== hymn)]})
    : {url, hymns: [hymn], title: '', artist: artist || ''};
  const rest = all.filter((t) => t.url !== url);
  for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  if (!album) rest.splice(MOST_OF_AN_ARTIST - 1);
  SC.playQueue([first, ...rest], {album, artist});
}

function familyNode(hymn) {
  const fam = DB.family(hymn.id).filter((f) => f.id !== hymn.id && isShown(f.group));
  if (!fam.length) return null;
  let folded = !!store.get('otherLanguagesFolded', false);
  const act = h('span', {class: 'lang-fold-act'});
  const headBtn = h('button', {type: 'button', class: 'lang-fold-head'},
    h('span', {class: 'lang-fold-lbl'}, tr('Other languages')),
    h('span', {class: 'lang-badge'}, String(fam.length)),
    act);
  const nav = h('nav', {class: 'family', 'aria-label': tr('Other languages')},
    fam.map((f) => h('a', {href: href('/h/' + f.id, keepSheetParams()), class: 'fam',
      title: bookName(f.group) + ' ' + f.no, 'aria-label': bookName(f.group) + ' ' + f.no,
      onclick: () => { swapBack = {back: hymn.id, at: f.id}; }},
    h('span', {class: 'fam-code'}, f.group), h('span', {class: 'fam-no'}, f.no))));
  const wrap = h('div', {class: 'family-wrap'}, headBtn, nav);
  const show = (on) => {
    folded = !!on;
    wrap.classList.toggle('folded', folded);
    headBtn.setAttribute('aria-expanded', String(!folded));
    act.textContent = folded ? tr('Show') + ' ▾' : tr('Hide') + ' ▴';
  };
  headBtn.addEventListener('click', () => {
    store.set('otherLanguagesFolded', !folded);
    show(!folded);
  });
  show(folded);
  return wrap;
}

// the round button on the lower right after a switch to another language: it goes back to the hymn just left
function swapBackButton(hymn) {
  if (!swapBack || swapBack.at !== hymn.id || !DB.exists(swapBack.back)) { swapBack = null; return null; }
  const back = swapBack.back;
  return h('a', {class: 'swap-back', href: '#/h/' + back, style: groupStyle(splitId(back).group),
    title: tr('Back to {0}', back), 'aria-label': tr('Back to {0}', back),
    onclick: () => { swapBack = {back: hymn.id, at: back}; }}, back);
}

// a New Tune that is a hymn of the app (sheet = its id, "BF404"): the Tunes card's label opens it, so the links card leaves its row out (HymnTune.isNewTuneHymn)
const isNewTuneHymn = (t) => t.kind === 'new' && /^[A-Z]+\d+$/.test(t.sheet);
const tuneHymn = (t) => (t.kind === 'original' ? t.name : isNewTuneHymn(t) ? t.sheet : null);   // the hymn a tune's label opens, or null (HymnTune.hymnToOpen)
const tuneLabel = (t) => !t ? '' : t.kind === 'alternate' ? (t.name ? tr('Alternate - {0}', tr(t.name)) : tr('Alternate {0}', t.ord)) : t.kind === 'new' ? tr('New Tune - {0}', t.sheet) : t.kind === 'original' ? tr('Original tune - {0}', t.name) : t.name === 'This tune' ? tr('This tune - {0}', t.sheet) : t.name ? tr(t.name) : tr('Main tune');

// other hymns sung to this tune (or grouped by tune when the hymn has >1 tune), as a foldable card
function sameTuneNode(hymn, {onPlayTune, isPlayable, onOpenSheet} = {}) {
  const tunes = DB.tunesOf(hymn);
  if (tunes.length <= 1) {
    const list = DB.sameTune(hymn.id, isShown);
    if (!list.length) return null;
    const card = h('section', {class: 'card same-tune'});
    append(card, [foldTitle(card, tr('Also sung to this tune'), 'sameTuneFolded'),
      h('ul', {class: 'hymn-list'}, list.map((x) => hymnRow(x)))]);
    return card;
  }
  const card = h('section', {class: 'card same-tune same-tune-grouped'});
  const body = h('div', {class: 'st-groups'});
  for (const t of tunes) {
    const mates = t.tune ? DB.sameTuneForCode(hymn.id, t.tune, isShown) : [];
    const actions = h('div', {class: 'st-actions'});
    if (onPlayTune) {
      const bPlay = h('button', {type: 'button', class: 'st-mini-btn', onclick: () => onPlayTune(t.sheet)},
        icon('play'), h('span', null, tr('Play')));
      if (isPlayable) isPlayable(t.sheet).then((ok) => { if (!ok) bPlay.hidden = true; }, () => {});   // a chords-only sheet has nothing to play
      actions.appendChild(bPlay);
    }
    if (onOpenSheet) {
      actions.appendChild(h('button', {type: 'button', class: 'st-mini-btn', onclick: () => onOpenSheet(t.sheet)},
        icon('note'), h('span', null, tr('Sheet'))));
    }
    const hd = h('div', {class: 'st-group-hd'},
      h('div', {class: 'st-group-title'},
        // a New Tune that is a hymn of the app (BF404): its label opens that hymn's words
        // and the original tune's label opens the hymn this New Tune was made for
        tuneHymn(t)
          ? h('a', {class: 'st-group-label st-group-link', href: '#/h/' + tuneHymn(t)}, tuneLabel(t), ' ›')
          : h('span', {class: 'st-group-label'}, tuneLabel(t))),
      actions);
    const grp = h('div', {class: 'st-group'}, hd);
    if (mates.length) grp.appendChild(h('ul', {class: 'hymn-list'}, mates.map((x) => hymnRow(x))));
    body.appendChild(grp);
  }
  append(card, [foldTitle(card, tr('Tunes for this hymn'), 'sameTuneFolded'), body]);
  return card;
}

// the sheet and tab part of the URL, kept when moving to another hymn
function keepSheetParams() {
  const p = route ? route.params : new URLSearchParams();
  return {tab: p.get('tab')};
}

function hymnScreen(view, hymn) {
  remember(hymn.id);
  setGroup(hymn.group);
  const g = BY_CODE[hymn.group];
  const nb = DB.neighbours(hymn.id);
  const hasSheet = !!hymn.sheetId;
  const companionMq = window.matchMedia('(min-width: 840px)');
  const splitMq = window.matchMedia('(min-width: 1200px)');
  let tab = route.params.get('tab') === 'sheet' && hasSheet ? 'sheet' : 'lyrics';
  let wideMode = store.get('wideMode', 'split');
  if (!['lyrics', 'sheet', 'split'].includes(wideMode)) wideMode = 'split';
  let userPickedMode = false;
  const urlWantsSheet = hasSheet && ['tab', 'v', 'staff', 't', 'z', 'j', 'sheet'].some((k) => route.params.has(k) && (k !== 'tab' || route.params.get('tab') === 'sheet'));
  const effectiveWideMode = () => {
    if (!hasSheet) return 'lyrics';
    if (splitMq.matches) return !userPickedMode && urlWantsSheet && wideMode === 'lyrics' ? 'split' : wideMode;
    return (!userPickedMode && urlWantsSheet) || wideMode === 'sheet' ? 'sheet' : 'lyrics';
  };
  let disposed = false;
  const fav = favorites().includes(hymn.id);

  // Play: while the sheet music is shown (its tab, or beside the lyrics on a wide screen) it plays the sheet as it is shown
  // (sheetplayer.js); else the tune, looped, as in the Android app. It stops when another hymn is opened.
  const tune = DB.tuneFile(hymn);
  const playBtn = h('button', {class: 'icon-btn play', 'aria-pressed': 'false', onclick: () => togglePlay()});
  const sheetShown = () => !!(sheet && sheet.playable && (companionMq.matches ? effectiveWideMode() !== 'lyrics' : tab === 'sheet'));
  // a sheet of chords over the words (kind "chords", no melody yet) has nothing to play: Play is disabled for it
  let chordsOnlySheet = false;
  if (hasSheet && !tune) {
    host.mei(hymn.sheetId).then((xml) => {
      chordsOnlySheet = /<identifier[^>]*type="kind"[^>]*>\s*chords\s*</.test(xml || '');
      if (chordsOnlySheet) refreshPlay();
    }, () => {});
  }
  let tunePlaying = false, hiddenToken = null;   // hiddenToken: the lyrics' Play is playing the sheet unseen (playSheetHidden)
  const showPlay = (on) => { tunePlaying = on; if (!on) hiddenToken = null; refreshPlay(); };
  function refreshPlay() {
    const on = tunePlaying || !!(sheet && sheet.playing) || !!(jukebox && jukebox.playing), onSheet = sheetShown();
    playBtn.replaceChildren(icon(on ? 'pause' : 'play'));
    playBtn.setAttribute('aria-pressed', String(on));
    playBtn.disabled = !on && !onSheet && !tune && (!hasSheet || chordsOnlySheet);
    const label = on ? tr('Stop (Space)') : (chordsOnlySheet && !tune) ? tr('No tune for this hymn') : onSheet ? tr('Play the sheet (Space)') : tune ? tr('Play the tune (Space)') : hasSheet ? tr('Play the sheet (Space)') : tr('No tune for this hymn');
    playBtn.title = label;
    playBtn.setAttribute('aria-label', label);
  }
  // Play on the lyrics of a hymn with no tune file: open the sheet, wait until it is drawn, play it
  async function playSheetFromLyrics() {
    Player.unlock();
    if (companionMq.matches) setWideMode('sheet');
    else showTab('sheet');
    for (let i = 0; i < 100 && !disposed && !(sheet && (sheet.playable || sheet.chordsOnly || sheet.failed)); i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (disposed) return;
    if (sheet && sheet.playable) sheet.togglePlay(); else toast(tr('Sorry, no tune for this hymn'));
  }
  // Play on the lyrics of a hymn with no tune file, without opening the sheet (as the Android app's hidden sheet player,
  // android/play.js): the melody with a guitar's folk strum by default (the guitar sheet's Strumming choice: this hymn's
  // own, else the device's), or the piano part when the sheet names one or the sheet's Both hands is on. If the sheet
  // cannot be read here, the sheet is opened and played as before.
  async function playSheetHidden() {
    Player.unlock();
    const mine = hiddenToken = {};
    showPlay(true);
    try {
      await loadSheetPanel();   // also loads music.js, which scoreOf needs
      const [S, P] = await Promise.all([import('./sheet.js'), import('./piano.js')]);
      const [xml, saved] = await Promise.all([host.mei(hymn.sheetId), host.edits.get(hymn.sheetId).catch(() => null)]);
      const doc = S.soundDoc(xml, saved && saved.bars);
      const named = S.handsOf(doc), id = hymn.sheetId;
      const piano = !!store.get('sheet', {}).hands || !!named;
      const choice = piano
        ? (store.get(P.SAVED.handsOf, {})[id] || named || P.DEFAULT)
        : P.strumChoice(store.get(P.SAVED.strumOf, {})[id] || P.STRUM_DEFAULT, S.capoOf(doc));
      const score = P.scoreOf(doc, choice, {hands: true, loop: true});
      if (!score || !score.events.length) throw new Error('nothing to play in ' + id);
      let bpm = S.bpmOf(doc) || 110;
      while (bpm > 250) bpm /= 2;
      while (bpm < 40) bpm *= 2;
      if (disposed || hiddenToken !== mine) return;   // stopped (or left the hymn) while loading
      Player.playScore(score, {from: 0, bpm, loop: true, mute: {}});
    } catch (e) {
      console.error(e);
      if (hiddenToken !== mine) return;
      hiddenToken = null;
      showPlay(false);
      playSheetFromLyrics();
    }
  }
  // Play on the lyrics: the jukebox card plays in its dock (or inline Companion Rail). Where there is no melody to play
  // in it, the tune plays as before.
  const jukeboxHere = () => !!jukebox && (companionMq.matches ? effectiveWideMode() === 'lyrics' : tab === 'lyrics');
  function togglePlay() {
    if (jukebox && jukebox.playing) { jukebox.stopPlay(); return; }
    if (jukeboxHere() && !hiddenToken && Player.playing() !== hymn.id) {
      jukebox.toggle().then((ok) => { if (!ok && !disposed) togglePlayPlain(); });
      return;
    }
    togglePlayPlain();
  }
  function togglePlayPlain() {
    if (hiddenToken) { hiddenToken = null; Player.stop(); showPlay(false); return; }
    if (Player.playing() === hymn.id) { Player.stop(); showPlay(false); return; }
    if (sheet && sheet.playing) { sheet.togglePlay(); return; }
    if (sheetShown()) { sheet.togglePlay(); return; }
    if (!tune && hasSheet && chordsOnlySheet) { toast(tr('Sorry, no tune for this hymn')); return; }
    if (!tune && hasSheet) { playSheetHidden(); return; }   // no tune file: the sheet is the tune (played from the lyrics)
    if (!tune) { toast(tr('Sorry, no tune for this hymn')); return; }
    showPlay(true);
    Player.play(tune, hymn.id).catch(() => { showPlay(false); toast(tr('Could not play the tune')); });
  }

  const favBtn = h('button', {class: 'icon-btn' + (fav ? ' on' : ''), title: tr('Favorite (F)'), 'aria-pressed': String(fav),
    onclick: () => { const on = toggleFavorite(hymn.id); favBtn.classList.toggle('on', on); favBtn.setAttribute('aria-pressed', String(on)); }},
  icon('star'));

  const viewModeBtns = hasSheet ? [
    ['lyrics', tr('Lyrics'), ''],
    ['sheet', tr('Sheet'), ''],
    ['split', tr('Split'), 'split-btn'],
  ].map(([mode, label, extraCls]) => h('button', {type: 'button', class: extraCls || null, 'data-mode': mode, 'aria-pressed': 'false',
    onclick: () => setWideMode(mode)}, label)) : [];
  const viewMode = hasSheet ? h('div', {class: 'view-mode seg', role: 'group', 'aria-label': tr('View mode')}, viewModeBtns) : null;

  const otherLangs = familyNode(hymn);
  const headLangs = h('div', {class: 'head-langs', hidden: true});

  const head = h('header', {class: 'card hymn-head'},
    h('div', {class: 'hymn-nav'},
      h('a', {class: 'icon-btn' + (nb.prev ? '' : ' disabled'), href: nb.prev ? href('/h/' + nb.prev, keepSheetParams()) : null,
        title: nb.prev ? tr('Previous: {0} (←)', nb.prev) : null, 'aria-label': tr('Previous hymn')}, icon('prev')),
      h('a', {class: 'hymn-id', href: '#/browse/' + hymn.group, title: tr('All of {0}', g.name)},
        h('span', {class: 'hymnal'}, g.name), h('span', {class: 'hcode'}, hymn.group), h('span', {class: 'num'}, hymn.no)),
      h('a', {class: 'icon-btn' + (nb.next ? '' : ' disabled'), href: nb.next ? href('/h/' + nb.next, keepSheetParams()) : null,
        title: nb.next ? tr('Next: {0} (→)', nb.next) : null, 'aria-label': tr('Next hymn')}, icon('next')),
      h('span', {class: 'grow'}),
      h('div', {class: 'action-pill'},
        playBtn,
        h('button', {class: 'icon-btn share', title: tr('Share (C copies the lyrics)'), 'aria-label': tr('Share'), 'aria-haspopup': 'menu', 'aria-expanded': 'false',
          onclick: (e) => shareMenu(hymn, e.currentTarget)}, icon('share')),
        favBtn)),
    (hymn.category || hymn.newTune || viewMode) ? h('div', {class: 'hymn-head-sub'},
      hymn.category || hymn.newTune ? h('p', {class: 'category', dir: g.rtl ? 'rtl' : null, lang: langOf(hymn.group)},
        hymn.category ? h('span', {class: 'cat-main'}, hymn.category) : null,
        hymn.subcategory ? h('span', {class: 'cat-sub'}, hymn.subcategory) : null,
        hymn.newTune ? h('span', {class: 'cat-newtune'}, '(New Tune)') : null) : null,
      viewMode) : null,
    headLangs);

  const tabs = hasSheet ? h('div', {class: 'tabs', role: 'tablist'},
    h('button', {role: 'tab', 'data-tab': 'lyrics', onclick: () => showTab('lyrics')}, tr('Lyrics')),
    h('button', {role: 'tab', 'data-tab': 'sheet', onclick: () => showTab('sheet')}, tr('Sheet music'))) : null;

  const jukebox = hasSheet ? jukeboxCard(hymn, () => { Player.stop(); if (sheet && sheet.playing) sheet.togglePlay(); showPlay(false); }, () => refreshPlay()) : null;
  const railPlayerSlot = hasSheet ? h('div', {class: 'rail-player-slot'}) : null;
  const lyricsCard = h('section', {class: 'card lyrics-card'}, h('div', {class: 'lyrics-box'}, lyricsNode(hymn)));
  const sameTuneCard = sameTuneNode(hymn, {
    onPlayTune: jukebox ? (sheetId) => {
      if (companionMq.matches && effectiveWideMode() !== 'lyrics') setWideMode('lyrics');
      jukebox.playTune(sheetId);
    } : null,
    isPlayable: jukebox ? (sheetId) => jukebox.isPlayable(sheetId) : null,
    onOpenSheet: hasSheet ? (sheetId) => {
      if (companionMq.matches) { if (effectiveWideMode() === 'lyrics') setWideMode(splitMq.matches ? 'split' : 'sheet'); }   // no room for both under 1200 px
      else showTab('sheet');
      ensureSheet();
      if (sheet) sheet.setTune(sheetId);
    } : null,
  });
  const detailsCard = metaNode(hymn);
  const linksCard = linksNode(hymn);
  const familyCard = otherLangs ? h('section', {class: 'card family-card'}) : null;
  const lyricsPane = h('section', {class: 'pane lyrics-pane'});
  const sheetPane = hasSheet ? h('section', {class: 'pane sheet-pane'}) : null;
  const panes = h('div', {class: 'panes' + (hasSheet ? ' two' : '')});
  const mainCol = h('div', {class: 'hymn-main'});
  const railCol = h('aside', {class: 'companion-rail', hidden: true});
  const layout = h('div', {class: 'hymn-layout'}, mainCol, railCol);
  const page = h('article', {class: 'hymn', style: groupStyle(hymn.group)}, layout, swapBackButton(hymn));
  installHintFor(page);   // above the hymn number, right under the search bar
  view.appendChild(page);

  let sheet = null;
  function ensureSheet() {
    if (sheet || !hasSheet) return;
    sheet = sheetPanel(sheetPane, hymn, {
      full: false,
      stopTune: () => { Player.stop(); if (jukebox && jukebox.playing) jukebox.stopPlay(); showPlay(false); },
      onplay: () => refreshPlay(),
      dockHost: companionMq.matches && effectiveWideMode() !== 'lyrics' ? railPlayerSlot : null,
      dockActive: companionMq.matches ? effectiveWideMode() !== 'lyrics' : tab === 'sheet',
    });
  }
  function setWideMode(mode) {
    if (!hasSheet) return;
    wideMode = mode;
    userPickedMode = true;
    store.set('wideMode', mode);
    tab = mode === 'lyrics' ? 'lyrics' : 'sheet';
    page.dataset.tab = tab;
    if (tabs) for (const b of tabs.children) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
    if (mode !== 'lyrics' && jukebox) jukebox.stopPlay();
    if (mode === 'lyrics' && sheet && sheet.playing) sheet.togglePlay();
    layoutPanes();
    const params = Object.fromEntries(route.params);
    if (mode === 'lyrics') delete params.tab; else params.tab = 'sheet';
    quietly(href('/h/' + hymn.id, params));
    refreshPlay();
  }
  function layoutPanes() {
    const twoPane = companionMq.matches;
    page.classList.toggle('two-pane', twoPane);
    if (twoPane) {
      const mode = effectiveWideMode();
      page.dataset.wideMode = mode;
      for (const b of viewModeBtns) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
      if (otherLangs && familyCard) familyCard.replaceChildren(otherLangs);
      headLangs.hidden = true;
      setKids(panes, lyricsCard, sheetPane);
      setKids(mainCol, head, tabs, panes, linksCard);
      setKids(railCol, detailsCard, railPlayerSlot, familyCard, sameTuneCard);
      railCol.hidden = false;
      if (mode === 'lyrics') {
        if (sheet) sheet.setDock({host: null, active: false});
        if (jukebox && railPlayerSlot) { setKids(railPlayerSlot, jukebox.el); jukebox.setInline(true); }
      } else {
        if (jukebox) { jukebox.stopPlay(); jukebox.setInline(false); jukebox.el.hidden = true; }
        if (railPlayerSlot && jukebox && jukebox.el.parentNode === railPlayerSlot) railPlayerSlot.replaceChildren();
        ensureSheet();
        if (sheet) sheet.setDock({host: railPlayerSlot, active: true});
      }
    } else {
      delete page.dataset.wideMode;
      if (sheet) sheet.setDock({host: null, active: tab === 'sheet'});
      if (otherLangs) headLangs.replaceChildren(otherLangs);
      headLangs.hidden = !otherLangs;
      setKids(lyricsPane, jukebox && jukebox.el, lyricsCard, sameTuneCard, detailsCard, linksCard);
      setKids(panes, lyricsPane, sheetPane);
      setKids(mainCol, head, tabs, panes);
      railCol.replaceChildren();
      railCol.hidden = true;
      if (jukebox) jukebox.setInline(false);
    }
  }
  function showTab(t) {
    tab = t;
    if (t === 'sheet' && jukebox) jukebox.stopPlay();   // the sheet has a playback panel of its own
    document.body.classList.remove('bars-away', 'tabs-away');
    page.dataset.tab = t;
    if (tabs) for (const b of tabs.children) b.setAttribute('aria-selected', String(b.dataset.tab === t));
    if (t === 'sheet' || (companionMq.matches && effectiveWideMode() !== 'lyrics')) ensureSheet();
    if (!companionMq.matches && sheet) sheet.setDock({host: null, active: t === 'sheet'});
    const params = Object.fromEntries(route.params);
    if (t === 'sheet') params.tab = 'sheet'; else delete params.tab;
    quietly(href('/h/' + hymn.id, params));
    refreshPlay();
  }
  layoutPanes();
  showTab(tab);
  showPlay(Player.playing() === hymn.id);
  const onWide = () => { layoutPanes(); refreshPlay(); };
  companionMq.addEventListener('change', onWide);
  splitMq.addEventListener('change', onWide);

  // swipe left or right on the lyrics for the next or previous hymn (phones)
  let touch = null;
  const onStart = (e) => { touch = e.touches.length === 1 ? {x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now()} : null; };
  const onEnd = (e) => {
    if (!touch) return;
    const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y;
    if (Math.abs(dx) > 80 && Math.abs(dx) > 2 * Math.abs(dy) && Date.now() - touch.t < 600) {
      const to = dx < 0 ? nb.next : nb.prev;
      if (to) go(href('/h/' + to, keepSheetParams()));
    }
    touch = null;
  };
  lyricsPane.addEventListener('touchstart', onStart, {passive: true});
  lyricsPane.addEventListener('touchend', onEnd, {passive: true});

  keys = {
    ArrowLeft: () => nb.prev && go(href('/h/' + nb.prev, keepSheetParams())),
    ArrowRight: () => nb.next && go(href('/h/' + nb.next, keepSheetParams())),
    l: () => hasSheet && (companionMq.matches ? setWideMode('lyrics') : showTab('lyrics')),
    s: () => hasSheet && (companionMq.matches ? setWideMode('sheet') : showTab('sheet')),
    f: () => favBtn.click(),
    c: () => copyLyrics(hymn),
    ' ': () => togglePlay(),
    ...sheetKeys(() => {
      ensureSheet();
      if (companionMq.matches) { if (effectiveWideMode() === 'lyrics') setWideMode('sheet'); }
      else if (tab !== 'sheet') showTab('sheet');
      return sheet;
    }),
  };
  // a SoundCloud recording started (the bar at the bottom): this page's own players stop
  const offSoundCloud = SC.onStart(() => {
    Player.stop();
    if (jukebox && jukebox.playing) jukebox.stopPlay();
    if (sheet && sheet.playing) sheet.togglePlay();
    showPlay(false);
  });
  cleanup = () => {
    disposed = true;
    offSoundCloud();
    companionMq.removeEventListener('change', onWide);
    splitMq.removeEventListener('change', onWide);
    if (sheet) sheet.destroy();
    if (jukebox) jukebox.stop();
    Player.stop();
    keys = {};
  };
}

function sheetScreen(view, hymn) {
  document.body.classList.add('sheet-only');
  remember(hymn.id);
  if (!hymn.sheetId) {
    view.appendChild(h('div', {class: 'empty'}, h('h2', null, tr('No sheet music for {0}', hymn.id)),
      h('p', null, h('a', {href: '#/h/' + hymn.id}, tr('Back to the lyrics')))));
    return;
  }
  const pane = h('section', {class: 'pane sheet-pane full', style: groupStyle(hymn.group)});
  view.appendChild(pane);
  const sheet = sheetPanel(pane, hymn, {full: true});
  const nb = DB.neighbours(hymn.id);
  const same = () => {
    const p = Object.fromEntries(route.params);
    return p;
  };
  keys = {
    ArrowLeft: () => nb.prev && go(href('/sheet/' + nb.prev, same())),
    ArrowRight: () => nb.next && go(href('/sheet/' + nb.next, same())),
    Escape: () => go(href('/h/' + hymn.id)),
    ' ': () => sheet.togglePlay(),   // the sheet alone: Space plays it (with the lyrics beside it, Space plays the tune)
    ...sheetKeys(() => sheet),
  };
  cleanup = () => { sheet.destroy(); keys = {}; };
}

// ---- the sheet toolbar and view (sheetpanel.js), with the web app's links and URL ----

let sheetModPromise = null;
const loadSheetPanel = () => sheetModPromise || (sheetModPromise = Promise.all([loadScript('music.js'), import('./sheetpanel.js')]).then(([, m]) => m));

// the keys of the sheet: the same as sheetKeys in sheetpanel.js (the Android viewer's), kept here because sheetpanel.js is
// loaded only when a sheet is first opened; a key added there goes here too
function sheetKeys(getSheet) {
  const with_ = (fn) => () => { const s = getSheet(); if (s) fn(s); };
  const jianpu = ['', 'both', 'only'];
  return {
    p: with_((s) => s.set({guitar: false})),
    g: with_((s) => s.set({guitar: true})),
    h: with_((s) => s.set({staff: !s.state.staff})),
    j: with_((s) => { if (!s.chordsOnly) s.set({jianpu: jianpu[(jianpu.indexOf(s.state.jianpu || '') + 1) % 3], staff: true}); }),
    b: with_((s) => { if (!s.state.guitar) s.set({hands: !s.state.hands}); }),
    m: with_((s) => s.togglePlay()),
    e: with_((s) => s.setEdit(!document.body.classList.contains('editing-chords'))),
    o: with_((s) => s.set({original: !s.state.original})),
    '+': with_((s) => s.set({shift: (s.state.shift || 0) + 1})),
    '=': with_((s) => s.set({shift: (s.state.shift || 0) + 1})),
    '-': with_((s) => s.set({shift: (s.state.shift || 0) - 1})),
    '0': with_((s) => s.set({shift: 0})),
    z: with_((s) => s.set({scale: (s.state.scale || 40) - 5})),
    Z: with_((s) => s.set({scale: (s.state.scale || 40) + 5})),
  };
}

function sheetPanel(pane, hymn, {full, stopTune, onplay, dockHost = null, dockActive = true} = {}) {
  // "Music of E1358 (English), with the words of C664": under the sheet of another hymn; it follows the tune that is shown
  const baseOf = (id) => id.replace(/_[an]\d+$/, '');   // the sheet of a second tune (E501_a1) belongs to its hymn
  const note = h('p', {class: 'sheet-from'});
  const setNote = (sheetId, words) => {
    const base = baseOf(sheetId);
    note.hidden = base === hymn.id;
    if (note.hidden) return;
    note.replaceChildren(...trh('Music of {0} ({1})', h('a', {href: '#/h/' + base}, sheetId), BY_CODE[splitId(base).group].name), words ? tr(', with the words of {0}', hymn.id) : '');
  };
  setNote(hymn.sheetId, !!hymn.lyricsId);
  let inner = null, dead = false, failed = false, pendingTune = null;
  const curDock = {host: dockHost, active: dockActive};
  const opts = {
    sheetId: hymn.sheetId, lyricsId: hymn.lyricsId, id: hymn.id,
    tunes: DB.tunesOf(hymn),
    params: route.params,
    // the sheet's settings are in the URL (a link opens the same view); the other parameters (the tab) stay
    onParams: (sheet) => {
      const params = Object.assign(Object.fromEntries([...route.params].filter(([k]) => !['v', 'staff', 't', 'z', 'j', 'sheet'].includes(k))), sheet);
      quietly(href('/' + route.parts[0] + '/' + hymn.id, params));
    },
    full, tune: DB.tuneFile(hymn), note, onTune: setNote,
    pinch: matchMedia('(pointer: coarse)').matches,   // a phone or tablet: two fingers on the sheet change its size, not the page's zoom
    exit: full ? {icon: 'close', title: tr('Back to the lyrics (Esc)'), href: href('/h/' + hymn.id)} : null,
    sheetOnly: full ? null : (params) => go(href('/sheet/' + hymn.id, params)),
    stopTune, onplay,
  };
  loadSheetPanel().then(({createSheetPanel}) => {
    if (dead || !pane.isConnected) return;
    opts.dockHost = curDock.host;
    opts.dockActive = curDock.active;
    if (pendingTune) opts.sheetId = pendingTune;
    inner = createSheetPanel(pane, opts);
    if (onplay) onplay();
  }).catch((e) => {
    failed = true;
    if (!dead && pane.isConnected) pane.replaceChildren(h('p', {class: 'sheet-status error'}, String(e)));
  });
  return {
    get state() { return inner ? inner.state : {}; },
    get playable() { return inner ? inner.playable : false; },
    get playing() { return inner ? inner.playing : false; },
    get chordsOnly() { return inner ? inner.chordsOnly : false; },
    get failed() { return failed || (inner ? inner.failed : false); },
    set: (patch) => inner && inner.set(patch),
    setEdit: (on) => inner && inner.setEdit(on),
    setDock: (cfg = {}) => { Object.assign(curDock, cfg); if (inner) inner.setDock(curDock); },
    setTune: (sheetId) => { if (inner) inner.setTune(sheetId); else pendingTune = sheetId; },
    togglePlay: () => inner && inner.togglePlay(),
    destroy: () => { dead = true; if (inner) inner.destroy(); },
  };
}

// ---- keyboard ----

let keys = {};

function onKey(e) {
  const t = e.target;
  const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ($('dialog[open]')) return;
  if (typing) return;
  if (e.key === '/') { e.preventDefault(); $('#q').focus(); $('#q').select(); return; }
  if (e.key === '?') { $('#helpDialog').showModal(); return; }
  const fn = keys[e.key];
  if (fn) { e.preventDefault(); fn(); }
}

// ---- the search box ----

function setupSearch() {
  const q = $('#q');
  let timer = null;
  setupKeyboardToggle(q);
  q.addEventListener('focus', updateSearchPlaceholder);
  q.addEventListener('blur', updateSearchPlaceholder);
  window.addEventListener('resize', updateSearchPlaceholder, {passive: true});
  q.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const text = q.value.trim();
      const onSearch = route && route.parts[0] === 'search';
      if (!text) { if (onSearch) go('#/'); return; }
      if (onSearch && route.params.get('q') === text) return;
      const url = href('/search', {q: text, all: onSearch && route.params.get('all') === '0' ? 0 : null});
      if (onSearch) { quietly(url); rerenderSearch(); } else { go(url); $('#q').focus(); }
    }, 100);
  });
  q.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      clearTimeout(timer);
      const text = q.value.trim();
      if (!text) return;
      const pq = DB.parseQuery(text, currentGroup);
      if (pq.id && (DB.exists(pq.id) || (!DB.isFull() && splitId(pq.id)))) { q.blur(); go('#/h/' + pq.id); return; }
      if (route.parts[0] !== 'search') {
        go(href('/search', {q: text}));
      } else if (route.params.get('q') !== text) {
        quietly(href('/search', {q: text}));
        rerenderSearch();
      }
      const first = $('.results a.hymn-row, .search a.hymn-row');
      if (first) { q.blur(); first.click(); }
    } else if (e.key === 'ArrowDown') {
      const first = $('#view a.hymn-row');
      if (first) { e.preventDefault(); first.focus(); }
    } else if (e.key === 'Escape') {
      q.value = '';
      q.blur();
      if (route.parts[0] === 'search') go('#/');
    }
  });
  // arrow keys move through the results
  $('#view').addEventListener('keydown', (e) => {
    if (!e.target.classList || !e.target.classList.contains('hymn-row')) return;
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...document.querySelectorAll('#view a.hymn-row')];
    const i = rows.indexOf(e.target);
    e.preventDefault();
    e.stopPropagation();
    if (e.key === 'ArrowUp' && i === 0) { q.focus(); return; }
    const to = rows[i + (e.key === 'ArrowDown' ? 1 : -1)];
    if (to) to.focus();
  });
}

// On touch screens the box opens the number pad first, as hymns are called by number in meetings; the 123 / ABC
// button switches to the letters (the iPhone number pad has no key for that), and the choice is remembered.
function setupKeyboardToggle(q) {
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  const btn = $('#kbToggle');
  let wasFocused = false;
  const show = () => {
    const numbers = store.get('keyboard', 'numbers') === 'numbers';
    q.inputMode = numbers ? 'numeric' : 'search';
    btn.textContent = numbers ? 'ABC' : '123';   // like the iPhone's own key: what it switches to
    btn.setAttribute('aria-label', numbers ? tr('Type letters') : tr('Type numbers'));
  };
  show();
  btn.hidden = false;
  // the tap takes the focus from the box before the click; remember whether the keyboard was up
  btn.addEventListener('pointerdown', () => { wasFocused = document.activeElement === q; });
  btn.addEventListener('mousedown', (e) => e.preventDefault());
  btn.addEventListener('click', () => {
    store.set('keyboard', store.get('keyboard', 'numbers') === 'numbers' ? 'letters' : 'numbers');
    show();
    if (wasFocused || document.activeElement === q) {
      q.blur();   // the keyboard changes only when the box is focused again
      q.focus();
    }
  });
}

function rerenderSearch() {
  if (cleanup) { cleanup(); cleanup = null; }
  const seq = ++renderSeq;
  const view = $('#view');
  view.innerHTML = '';
  searchScreen(view, route.params.get('q') || '', seq);
  document.title = tr('Search') + ' · ' + tr('Hymns');
}

// ---- the supercharged Browse & Search Hub (#hymnalDialog) ----
// Opened from the hymnal button in the top bar: combines Android's SearchActivity tabs (Hymnals, Hymns browse/search,
// Favorites, Recordings, History) with a shared search bar, keeping the toolbar clean.

const hubState = {
  wired: false,
  tab: 'hymnals',
  queries: {hymnals: '', hymns: '', recordings: ''},
  hymnsBrowse: 'no',       // 'no' | 'cat'
  hymnsAll: true,          // All hymnals vs current hymnal in search results
  recMode: 'albums',       // 'albums' | 'accounts'
  recSort: 'most',         // 'most' | 'az'
  recStack: [],            // [{type: 'album'|'account', id, parentAccount?}]
};

function setupHymnalPicker(initialTab = 'hymnals') {
  const dlg = $('#hymnalDialog');
  const input = $('#hubSearch');
  const clearBtn = $('#hubClear');
  const tabsEl = $('#hubTabs');
  const body = $('#hubBody');
  if (!hubState.hint) {
    hubState.hint = $('#hymnalHint') || h('p', {id: 'hymnalHint', class: 'dialog-hint muted small', hidden: true});
    hubState.grid = $('#hymnalChoices') || h('div', {id: 'hymnalChoices', class: 'hymnal-grid'});
  }
  const hint = hubState.hint;
  const grid = hubState.grid;

  dlg.setAttribute('style', groupStyle(currentGroup));
  hubState.tab = initialTab;
  hubState.queries.hymnals = '';
  hubState.recStack = [];

  const TABS = [
    ['hymnals', 'book', 'Hymnals'],
    ['hymns', 'search', 'Hymns'],
    ['favorites', 'star', 'Favorites'],
    ['recordings', 'headphones', 'Recordings'],
    ['history', 'history', 'History'],
  ];

  const closeAndGo = (url) => { dlg.close(); go(url); };

  const placeholderFor = (t) => t === 'hymnals' ? tr('Search hymnals or hymns')
    : t === 'recordings' ? tr('Search albums & accounts')
      : tr('Number, ID, or lyrics');

  const syncSearchBox = () => {
    const q = hubState.queries[hubState.tab] || '';
    input.value = q;
    input.placeholder = placeholderFor(hubState.tab);
    clearBtn.hidden = !q;
  };

  const drawTabs = () => {
    setKids(tabsEl, ...TABS.map(([id, ic, label]) =>
      h('button', {
        type: 'button', class: 'hub-tab', role: 'tab', 'data-tab': id,
        'aria-selected': String(hubState.tab === id),
        onclick: () => {
          if (hubState.tab === id) return;
          hubState.tab = id;
          drawTabs();
          syncSearchBox();
          drawBody();
          body.scrollTop = 0;
        },
      }, icon(ic), h('span', null, tr(label)))));
  };

  const dialogHymnRow = (hm, extra) => h('li', null,
    h('a', {href: '#/h/' + hm.id, class: 'hymn-row', onclick: (e) => { e.preventDefault(); closeAndGo('#/h/' + hm.id); }},
      chip(hm.group || splitId(hm.id).group, hm.id),
      h('span', {class: 'first', lang: langOf(hm.group || splitId(hm.id).group)}, hm.first || hm.line || ''),
      extra));

  function drawHymnalsTab() {
    const counts = DB.groupCounts();
    const onHymn = route && route.parts[0] === 'h' && DB.hymn(route.parts[1]);
    const q = (hubState.queries.hymnals || '').trim();
    const qNorm = DB.norm(q);
    hint.hidden = !onHymn || !!q;
    if (onHymn) hint.textContent = tr('Opens {0} in the hymnal you pick, where it has it.', onHymn.id);

    const groups = shownGroups().filter((g) => !qNorm || DB.norm(g.code + ' ' + g.name + ' ' + (g.long || '')).includes(qNorm));
    grid.innerHTML = '';
    for (const g of groups) {
      const there = onHymn && g.code !== onHymn.group ? DB.relatedIn(onHymn.id, g.code) : null;
      grid.appendChild(h('button', {type: 'button', class: 'hymnal-card' + (g.code === currentGroup ? ' current' : ''),
        style: groupStyle(g.code), onclick: () => {
          dlg.close();
          if (onHymn && g.code === onHymn.group) return;
          setGroup(g.code);
          if (there) swapBack = {back: onHymn.id, at: there};
          go(there ? '#/h/' + there : '#/browse/' + g.code);
        }},
      h('span', {class: 'code'}, g.code), h('span', {class: 'name', dir: 'auto'}, g.name),
      h('span', {class: 'count'}, there ? tr('Has this hymn: {0}', splitId(there).no) : bookSubtitle(g.code, tn('{0} hymn', '{0} hymns', counts[g.code])))));
    }
    const jumpBtn = q ? h('button', {type: 'button', class: 'hub-jump', onclick: () => {
      hubState.queries.hymns = q;
      hubState.tab = 'hymns';
      drawTabs();
      syncSearchBox();
      drawBody();
    }}, h('span', null, tr('Search hymns for “{0}”', q)), icon('next')) : null;

    setKids(body, jumpBtn, hint, groups.length ? grid : null);
  }

  function drawHymnsTab() {
    if (!DB.isFull()) {
      setKids(body, h('div', {class: 'empty'}, h('p', null, tr('Loading hymns…'))));
      DB.whenFull().then(() => { if (dlg.open && hubState.tab === 'hymns') drawBody(); }, () => {});
      return;
    }
    const q = (hubState.queries.hymns || '').trim();
    if (!q) {
      const g = BY_CODE[currentGroup];
      const hymns = DB.list(currentGroup);
      const controls = h('div', {class: 'rec-controls'},
        h('div', {class: 'seg', role: 'group'},
          h('button', {type: 'button', class: hubState.hymnsBrowse === 'no' ? 'on' : '', onclick: () => { hubState.hymnsBrowse = 'no'; drawBody(); }}, tr('By number')),
          h('button', {type: 'button', class: hubState.hymnsBrowse === 'cat' ? 'on' : '', onclick: () => { hubState.hymnsBrowse = 'cat'; drawBody(); }}, tr('By category'))),
        h('span', {class: 'muted small'}, g.name + ' · ' + tn('{0} hymn', '{0} hymns', hymns.length)));

      if (hubState.hymnsBrowse === 'no') {
        const nums = h('div', {class: 'numbers', dir: 'ltr'}, hymns.map((x) =>
          h('a', {href: '#/h/' + x.id, title: x.first || '', onclick: (e) => { e.preventDefault(); closeAndGo('#/h/' + x.id); }}, x.no)));
        setKids(body, controls, nums);
      } else {
        const cats = DB.categories(currentGroup);
        const catList = h('div', {class: 'cats', dir: g.rtl ? 'rtl' : null, lang: langOf(currentGroup)}, cats.map((c) =>
          h('details', {class: 'card', open: cats.length <= 3 ? true : null},
            h('summary', null, c.name, h('span', {class: 'n'}, c.subs.reduce((n, s) => n + s.hymns.length, 0))),
            c.subs.map((s) => [
              s.name ? h('h3', null, s.name) : null,
              h('ul', {class: 'hymn-list'}, s.hymns.map((x) => dialogHymnRow({id: x.id, group: currentGroup, first: x.first}))),
            ]))));
        setKids(body, controls, catList);
      }
      return;
    }

    const pq = DB.parseQuery(q, currentGroup);
    if (pq.id) {
      const main = DB.hymn(pq.id);
      const nodes = [h('div', {class: 'hub-sec-head'}, h('h3', null, main ? tr('Go to {0}', main.id) : tr('No hymn {0}', pq.id)))];
      if (main) nodes.push(h('section', {class: 'card list-card'}, h('ul', {class: 'hymn-list big'}, dialogHymnRow(main))));
      if (pq.number) {
        const no = pq.id.replace(/^\D+/, '');
        const others = shownGroups().filter((g) => g.code !== currentGroup).map((g) => DB.hymn(g.code + no)).filter(Boolean);
        if (others.length) {
          nodes.push(
            h('div', {class: 'hub-sec-head'}, h('h3', null, tr('Number {0} in other hymnals', no))),
            h('section', {class: 'card list-card'}, h('ul', {class: 'hymn-list'}, others.map((o) => dialogHymnRow(o)))));
        }
      }
      setKids(body, ...nodes);
      return;
    }
    if (!pq.words.length) {
      setKids(body, h('div', {class: 'empty'}, h('p', null, tr('Type a number or some words.'))));
      return;
    }
    const found = DB.search(pq.words, pq.phrase, currentGroup, 1000).filter((r) => isShown(r.group) || r.group === currentGroup);
    const inGroup = found.filter((r) => r.group === currentGroup);
    const showAll = hubState.hymnsAll || !inGroup.length;
    const results = showAll ? found : inGroup;

    const head = h('div', {class: 'rec-controls'},
      h('div', {class: 'seg', role: 'group'},
        h('button', {type: 'button', class: showAll ? 'on' : '', onclick: () => { hubState.hymnsAll = true; drawBody(); }},
          tr('All hymnals'), h('span', {class: 'n'}, found.length)),
        h('button', {type: 'button', class: !showAll ? 'on' : '', disabled: !inGroup.length || null, onclick: () => { hubState.hymnsAll = false; drawBody(); }},
          BY_CODE[currentGroup].name, h('span', {class: 'n'}, inGroup.length))));

    if (!results.length) {
      setKids(body, head, h('div', {class: 'empty'}, h('p', null, tr('Nothing found for “{0}”.', q))));
      return;
    }
    const ul = h('ul', {class: 'hymn-list results'});
    let shown = 0;
    const more = h('button', {type: 'button', class: 'more', onclick: () => page()}, tr('Show more'));
    function page() {
      const next = results.slice(shown, shown + 60);
      for (const r of next) {
        const first = r.line || '';
        const why = whyLine(r, pq.words);
        ul.appendChild(h('li', null, h('a', {href: '#/h/' + r.id, class: 'hymn-row', onclick: (e) => { e.preventDefault(); closeAndGo('#/h/' + r.id); }},
          chip(r.group, r.id),
          h('span', {class: 'first', lang: langOf(r.group)}, highlight(first, pq.words)),
          why && DB.norm(why.text) !== DB.norm(first)
            ? h('span', {class: 'snippet', lang: langOf(r.group)}, why.lyrics ? '… ' : '', highlight(why.text, pq.words), why.lyrics ? ' …' : '')
            : null)));
      }
      shown += next.length;
      if (shown >= results.length) more.remove();
    }
    page();
    setKids(body, head, h('section', {class: 'card list-card'}, ul), shown < results.length ? more : null);
  }

  function drawFavoritesTab() {
    const raw = favorites();
    if (!DB.isComplete() && raw.some((id) => !DB.hymn(id))) {
      DB.ensureHymns(raw).then(() => { if (dlg.open && hubState.tab === 'favorites') drawBody(); }, () => {});
    }
    const favs = raw.filter((id) => DB.exists(id));
    const head = h('div', {class: 'hub-sec-head'},
      h('h3', null, tn('{0} hymn', '{0} hymns', favs.length)),
      h('a', {class: 'link small', href: '#/favorites', onclick: (e) => { e.preventDefault(); closeAndGo('#/favorites'); }},
        favs.length ? tr('Manage') : tr('Import')));
    if (!favs.length) {
      setKids(body, head, h('div', {class: 'empty'},
        h('p', null, tr('Tap the star on a hymn to keep it here, or import your favorites from the Android app.'))));
      return;
    }
    setKids(body, head, h('section', {class: 'card list-card'},
      h('ul', {class: 'hymn-list'}, favs.map((id) => DB.hymn(id)).filter(Boolean).map((hm) => dialogHymnRow(hm)))));
  }

  function drawRecordingsTab() {
    if (!DB.isFull()) {
      setKids(body, h('div', {class: 'empty'}, h('p', null, tr('Loading hymns…'))));
      DB.whenFull().then(() => { if (dlg.open && hubState.tab === 'recordings') drawBody(); }, () => {});
      return;
    }
    const top = hubState.recStack[hubState.recStack.length - 1] || null;
    renderRecordingsBody(body, {
      query: hubState.queries.recordings || '',
      mode: hubState.recMode,
      sort: hubState.recSort,
      albumKey: top && top.type === 'album' ? top.id : '',
      accountHandle: top && top.type === 'account' ? top.id : (top && top.parentAccount ? top.parentAccount : ''),
      onMode: (m) => { hubState.recMode = m; drawBody(); body.scrollTop = 0; },
      onSort: (s) => { hubState.recSort = s; drawBody(); body.scrollTop = 0; },
      onOpenAlbum: (alb, parentAccount) => {
        if ((hubState.queries.recordings || '').trim()) {
          hubState.queries.recordings = '';
          hubState.recStack = [];
          syncSearchBox();
        }
        hubState.recStack.push({type: 'album', id: alb.key, parentAccount: parentAccount || ''});
        drawBody();
        body.scrollTop = 0;
      },
      onOpenAccount: (acc) => {
        if ((hubState.queries.recordings || '').trim()) {
          hubState.queries.recordings = '';
          hubState.recStack = [];
          syncSearchBox();
        }
        hubState.recStack.push({type: 'account', id: acc.handle});
        drawBody();
        body.scrollTop = 0;
      },
      onBack: () => {
        hubState.recStack.pop();
        drawBody();
        body.scrollTop = 0;
      },
      onAfterPlay: () => dlg.close(),
    });
  }

  function drawHistoryTab() {
    const raw = store.get('recent', []);
    if (!DB.isComplete() && raw.some((id) => !DB.hymn(id))) {
      DB.ensureHymns(raw).then(() => { if (dlg.open && hubState.tab === 'history') drawBody(); }, () => {});
    }
    const recent = raw.filter((id) => DB.exists(id));
    const head = h('div', {class: 'hub-sec-head'},
      h('h3', null, tr('Recently opened')),
      recent.length ? h('button', {type: 'button', class: 'link small', onclick: () => { store.set('recent', []); drawBody(); }}, tr('Clear')) : null);
    if (!recent.length) {
      setKids(body, head, h('div', {class: 'empty'}, h('p', null, tr('No recently opened hymns.'))));
      return;
    }
    setKids(body, head, h('section', {class: 'card list-card'},
      h('ul', {class: 'hymn-list'}, recent.map((id) => DB.hymn(id)).filter(Boolean).map((hm) => dialogHymnRow(hm)))));
  }

  function drawBody() {
    if (hubState.tab === 'hymnals') drawHymnalsTab();
    else if (hubState.tab === 'hymns') drawHymnsTab();
    else if (hubState.tab === 'favorites') drawFavoritesTab();
    else if (hubState.tab === 'recordings') drawRecordingsTab();
    else drawHistoryTab();
  }

  hubState.drawTabs = drawTabs;
  hubState.syncSearchBox = syncSearchBox;
  hubState.drawBody = drawBody;
  hubState.closeAndGo = closeAndGo;

  // Wire dialog input/events once (always delegating through hubState so re-opening works cleanly)
  if (!hubState.wired) {
    hubState.wired = true;
    let timer = null;
    input.addEventListener('focus', () => {
      if (hubState.tab === 'favorites' || hubState.tab === 'history') {
        hubState.tab = 'hymns';
        hubState.drawTabs();
        hubState.syncSearchBox();
        hubState.drawBody();
      }
    });
    input.addEventListener('input', () => {
      if (hubState.tab === 'favorites' || hubState.tab === 'history') {
        hubState.tab = 'hymns';
        hubState.drawTabs();
      }
      hubState.queries[hubState.tab] = input.value;
      clearBtn.hidden = !input.value;
      clearTimeout(timer);
      timer = setTimeout(() => hubState.drawBody(), 80);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      clearTimeout(timer);
      const q = input.value.trim();
      if (!q) return;
      if (hubState.tab === 'hymnals') {
        const pq = DB.parseQuery(q, currentGroup);
        if (pq.id && DB.exists(pq.id)) { hubState.closeAndGo('#/h/' + pq.id); return; }
        hubState.queries.hymns = q;
        hubState.tab = 'hymns';
        hubState.drawTabs();
        hubState.syncSearchBox();
        hubState.drawBody();
        return;
      }
      if (hubState.tab === 'hymns') {
        const pq = DB.parseQuery(q, currentGroup);
        if (pq.id && DB.exists(pq.id)) { hubState.closeAndGo('#/h/' + pq.id); return; }
        hubState.drawBody();
        const first = body.querySelector('a.hymn-row');
        if (first) first.click();
      }
    });
    clearBtn.addEventListener('click', () => {
      hubState.queries[hubState.tab] = '';
      input.value = '';
      clearBtn.hidden = true;
      hubState.drawBody();
      input.focus();
    });
    dlg.addEventListener('cancel', (e) => {
      if (hubState.tab === 'recordings' && hubState.recStack.length) {
        e.preventDefault();
        hubState.recStack.pop();
        hubState.drawBody();
        body.scrollTop = 0;
      }
    });
  }

  drawTabs();
  syncSearchBox();
  drawBody();
  body.scrollTop = 0;
}

function openBookColorDialog(code, onSaved) {
  const dlg = $('#bookColorDialog');
  const body = $('#bookColorBody');
  const g = BY_CODE[code];
  if (!dlg || !body || !g) return;

  let chosen = bookColors[code] ? {...bookColors[code]} : {day: g.day, night: g.night};
  const preview = h('div', {class: 'color-preview'});
  const badge = h('span', {class: 'chip'}, g.code);
  const status = h('span', {class: 'muted small'});
  preview.append(badge, h('div', {class: 'color-preview-meta'},
    h('span', {class: 'color-preview-name', dir: 'auto'}, g.name), status));

  const grid = h('div', {class: 'color-grid', role: 'group', 'aria-label': tr('Book color')});
  const swatches = BOOK_COLOR_PRESETS.map((preset) => {
    const btn = h('button', {
      type: 'button',
      class: 'color-swatch',
      style: `background:${preset.day}`,
      'aria-label': preset.day,
      'aria-pressed': 'false',
      onclick: () => { chosen = {...preset}; refresh(); },
    }, icon('check'));
    grid.appendChild(btn);
    return {preset, btn};
  });

  const okBtn = h('button', {type: 'button', class: 'btn primary', onclick: () => {
    setBookColor(code, chosen);
    dlg.close();
    if (onSaved) onSaved();
  }}, tr('OK'));

  const resetBtn = h('button', {type: 'button', class: 'btn', onclick: () => {
    setBookColor(code, null);
    dlg.close();
    if (onSaved) onSaved();
  }}, tr('Reset'));

  const cancelBtn = h('button', {type: 'button', class: 'btn', onclick: () => dlg.close()}, tr('Cancel'));

  const actions = h('div', {class: 'color-actions'}, resetBtn, h('span', {class: 'grow'}), cancelBtn, okBtn);

  function refresh() {
    const style = `--gd:${chosen.day};--gn:${chosen.night}`;
    body.setAttribute('style', style);
    const isDefault = chosen.day.toLowerCase() === g.day.toLowerCase();
    status.textContent = isDefault ? tr('Default color') : tr('Custom color');
    for (const {preset, btn} of swatches) {
      btn.setAttribute('aria-pressed', String(preset.day.toLowerCase() === chosen.day.toLowerCase()));
    }
  }

  setKids(body, preview, grid, actions);
  refresh();
  dlg.showModal();
}

// ---- favorites ----

// the same text as the Android app's Back up: a short note, then one "E1 – first line" per hymn
function favoritesText() {
  const favs = favorites().filter((id) => DB.exists(id));
  const lines = favs.map((id) => {
    const hymn = DB.hymn(id);
    const first = (hymn.first || hymn.chorus || '').trim();
    return first ? id + ' – ' + first : id;
  });
  return tr('My favorite hymns (Hymns For Android): {0}', tn('{0} hymn', '{0} hymns', favs.length)) + '\n\n' +
    tr('To put them back: in the Android app, open this text as a file or tap Search, then Favorites > Restore;\nin the web app, paste it under Favorites.')
    + '\n\n' + lines.join('\n') + '\n';
}

// the hymn numbers in a favorites text, as the Android app reads them: the first word of each line,
// or every item of a comma-separated line (the old export format, e.g. "E1,C215,NS151,")
function favoriteIds(text) {
  const ids = [];
  for (let line of (text || '').split(/\r?\n/)) {
    line = line.replace(/^[^A-Za-z0-9]+/, '');
    const words = /^[A-Za-z0-9,;\s]*,[A-Za-z0-9,;\s]*$/.test(line) ? line.split(/[,;\s]+/) : [line.split(/[^A-Za-z0-9]/)[0]];
    for (const word of words) {
      const id = currentId(word.toUpperCase());
      if (/^[A-Z]{1,3}[0-9]{1,5}[A-Z]?$/.test(id) && DB.exists(id) && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

function importFavorites(text) {
  const ids = favoriteIds(text);
  if (!ids.length) return 0;
  const favs = favorites();
  const added = ids.filter((id) => !favs.includes(id));
  store.set('favorites', [...added, ...favs]);   // in the order of the list, before the ones already here
  return added.length;
}

async function shareText(text, title) {
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({title, text}); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast(tr('Copied: paste it into a message or a note'));
  } catch (e) {
    toast(tr('Could not copy'));
  }
}

async function favoritesScreen(view, seq) {
  if (!DB.isComplete()) {
    await DB.ensureHymns(favorites());
    if (seq !== renderSeq) return;
  }
  const favs = favorites().filter((id) => DB.exists(id));
  const box = h('div', {class: 'page'});
  view.appendChild(box);
  box.appendChild(h('h1', {class: 'page-title'}, icon('star'), tr('Favorites')));
  if (!favs.length) {
    box.appendChild(h('p', {class: 'muted'}, tr('No favorites yet. Tap the star on a hymn to add it here.')));
  } else {
    box.appendChild(h('section', {class: 'card list-card'}, h('ul', {class: 'hymn-list'}, favs.map((id) => {
      const row = hymnRow(DB.hymn(id), null);
      row.appendChild(h('button', {class: 'icon-btn remove', title: tr('Remove from favorites'), 'aria-label': tr('Remove {0}', id),
        onclick: () => {
          store.set('favorites', favorites().filter((x) => x !== id));
          toast(tr('{0} removed', id));
          if (!favorites().some((x) => DB.exists(x))) render(); else row.remove();
        }}, icon('close')));
      return row;
    }))));
  }
  const area = h('textarea', {class: 'paste', rows: 3, placeholder: tr('Paste your favorites here (the text made by Export or by the Android app\'s Back up)')});
  box.appendChild(h('section', {class: 'card settings-card'},
    h('h2', null, tr('Move favorites between devices')),
    h('p', {class: 'muted small'}, tr('Works with the Android app: there, Search → Favorites → Back up / Restore.')),
    h('div', {class: 'row'},
      h('button', {class: 'btn', disabled: !favs.length || null, onclick: () => shareText(favoritesText(), tr('Hymn favorites'))}, icon('share'), tr('Export')),
      h('button', {class: 'btn', onclick: async () => {
        try { area.value = await navigator.clipboard.readText(); } catch (e) { area.focus(); }
      }}, tr('Paste'))),
    area,
    h('div', {class: 'row'}, h('button', {class: 'btn primary', onclick: async () => {
      if (!area.value.trim()) { toast(tr('Paste a list first')); return; }
      if (!DB.isFull()) await DB.whenFull();
      const n = importFavorites(area.value);
      toast(n ? tn('{0} favorite added', '{0} favorites added', n) : tr('Nothing new in that list'));
      render();
    }}, tr('Import')))));
}

// ---- settings ----

// ", " between names in a list; 、 in Chinese
const listSeparator = () => (lang.startsWith('zh') ? '、' : ', ');

// the app's language was changed (Settings -> Language): the page's own texts and the open screen are written again
function changeLanguage(value) {
  setChoice(value);
  applyStatic();
  setGroup(currentGroup);
  render();
}

function toggleRow(label, hint, on, onchange) {
  const input = h('input', {type: 'checkbox', role: 'switch', checked: on || null, onchange: (e) => onchange(e.target.checked)});
  return h('label', {class: 'setting'}, h('span', null, h('span', {class: 'label'}, label), hint ? h('span', {class: 'hint'}, hint) : null), input);
}

function downloadFile(name, text, type) {
  const blob = new Blob([text], {type});
  const file = new File([blob], name, {type});
  if (navigator.canShare && navigator.canShare({files: [file]}) && window.matchMedia('(pointer: coarse)').matches) {
    return navigator.share({files: [file], title: name}).catch(() => {});
  }
  const a = h('a', {href: URL.createObjectURL(blob), download: name});
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// ---- share the app ----

const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.lemuelinchrist.android.hymns';
const WEB_URL = 'https://lemuelinchrist.github.io/hymnsforandroid/';

// the QR code as an inline SVG (black squares on white, with a margin of two squares)
function qrSvg(text) {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount(), m = 2;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += 'M' + (c + m) + ' ' + (r + m) + 'h1v1h-1z';
  const size = n + 2 * m;
  return '<svg viewBox="0 0 ' + size + ' ' + size + '" shape-rendering="crispEdges" role="img" aria-label="' + tr('QR code for {0}', text) + '">'
    + '<rect width="100%" height="100%" fill="#fff"/><path d="' + d + '" fill="#111"/></svg>';
}

function shareCard() {
  let web = true;   // a person on the web app is most likely sharing the web app
  const card = h('section', {class: 'card settings-card share-card'}, h('h2', null, tr('Share the app')));
  const draw = () => {
    const url = web ? WEB_URL : PLAY_URL;
    const qr = h('div', {class: 'qr'});
    if (window.qrcode) qr.innerHTML = qrSvg(url);
    else loadScript('vendor/qrcode.js').then(() => { if (qr.isConnected) draw(); }).catch(() => {});
    const seg = h('div', {class: 'seg'}, [[false, 'Android'], [true, tr('iPhone and all devices')]].map(([isWeb, label]) =>
      h('button', {type: 'button', 'aria-pressed': String(web === isWeb), onclick: () => { web = isWeb; draw(); }}, label)));
    const copy = async () => {
      try { await navigator.clipboard.writeText(url); toast(tr('Link copied')); } catch (e) { toast(url); }
    };
    card.replaceChildren(
      h('h2', null, tr('Share the app')),
      h('p', {class: 'muted small'}, tr('Let someone scan this with their phone’s camera.')),
      h('div', {class: 'share-seg'}, seg),
      qr,
      h('p', {class: 'qr-url'}, url.replace('https://', '')),
      h('p', {class: 'muted small qr-note'}, web
        ? tr('Opens the web app in the browser. On an iPhone or iPad: tap Share, then Add to Home Screen, and it works offline like an app.')
        : tr('Opens Hymns For Android on Google Play.')),
      h('div', {class: 'row share-row'},
        h('button', {type: 'button', class: 'btn', onclick: copy}, tr('Copy link')),
        navigator.share ? h('button', {type: 'button', class: 'btn', onclick: () => navigator.share({title: 'Hymns For Android', url}).catch(() => {})}, icon('share'), tr('Share link')) : null));
  };
  draw();
  return card;
}

function settingsScreen(view, seq) {
  const box = h('div', {class: 'page'});
  view.appendChild(box);
  box.appendChild(h('h1', {class: 'page-title'}, icon('settings'), tr('Settings')));

  // install (Firefox and others never offer the install prompt, so the way is told here)
  const standalone = navigator.standalone || window.matchMedia('(display-mode: standalone)').matches;
  const iosDevice = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (!standalone) {
    box.appendChild(h('section', {class: 'card settings-card'},
      h('h2', null, tr('Install the app')),
      h('p', {class: 'muted small'}, iosDevice
        ? trh('Tap {0} Share, then {1}. It opens like an app and works without internet.', icon('share'), h('b', null, tr('Add to Home Screen')))
        : tr('Open your browser’s menu (⋮ or ☰) and tap Install app, Install or Add to Home screen. It opens like an app and works without internet.')),
      deferredInstall ? h('button', {type: 'button', class: 'btn', onclick: async () => { deferredInstall.prompt(); deferredInstall = null; render(); }}, tr('Install')) : null));
  }

  // display
  // text size: Tiny, Extra Small, Small, Medium, Large, Extra Large
  const SIZE_NAMES = ['Tiny', 'Extra Small', 'Small', 'Medium', 'Large', 'Extra Large'];
  const step = () => Math.max(0, Math.min(5, lyricSize));
  const sizeValue = h('span', null, tr(SIZE_NAMES[step()]));
  const sizeSteps = h('div', {class: 'card size-steps', role: 'group', 'aria-label': tr('Text size')}, SIZE_NAMES.map((name, i) =>
    h('button', {type: 'button', 'aria-label': tr(name), 'aria-pressed': String(i === step()), style: 'font-size:' + Math.round(9.5 + 3.1 * i) + 'px',
      onclick: () => {
        setLyricSize(i);
        sizeValue.textContent = tr(name);
        for (const [j, x] of [...sizeSteps.children].entries()) x.setAttribute('aria-pressed', String(j === i));
      }}, 'A')));
  box.appendChild(h('div', {class: 'set-head'}, h('h2', null, tr('Text size')), sizeValue));
  box.appendChild(sizeSteps);

  // theme: a small picture per choice
  const themeNow = store.get('theme', null);
  const THEMES = [
    [null, 'System', 'System default', {bg: '#ffffff', bar: '#3d577a', line: '#8a9099', half: true}],
    ['light', 'Light', 'Light', {bg: '#ffffff', bar: '#3d577a', line: '#c9ced5'}],
    ['dark', 'Dark', 'Dark', {bg: '#1d1f23', bar: '#2c3e57', line: '#4a4f57'}],
    ['black', 'Black', 'Black', {bg: '#000000', bar: '#1c2a3c', line: '#3a3a3a'}]];
  const themeValue = h('span', null, tr(THEMES.find((t) => t[0] === themeNow)[2]));
  const mock = (m) => {
    const e = h('span', {class: 'mock', style: `--m-bg:${m.bg};--m-bar:${m.bar};--m-line:${m.line}`});
    if (m.half) e.appendChild(h('span', {class: 'half'}));
    for (const [top, right] of [[19, 8], [26, 16], [33, 10], [40, 28]]) e.appendChild(h('i', {style: `top:${top}px;right:${right}px`}));
    return e;
  };
  box.appendChild(h('div', {class: 'set-head'}, h('h2', null, tr('Appearance')), themeValue));
  box.appendChild(h('div', {class: 'theme-tiles', role: 'group', 'aria-label': tr('Appearance')}, THEMES.map(([t, name, full, m]) =>
    h('button', {type: 'button', class: 'theme-tile', 'aria-pressed': String(themeNow === t), 'aria-label': tr(full),
      onclick: () => { setTheme(t); render(); document.querySelector(`.theme-tile[aria-label="${tr(full)}"]`)?.focus(); }},   // the page is drawn again: keep the focus
    h('span', {class: 'frame'}, mock(m)), h('span', {class: 'name'}, tr(name))))));

  box.appendChild(h('section', {class: 'card settings-card'},
    h('h2', null, tr('Display')),
    toggleRow(tr('Repeat the chorus'), tr('After every stanza, when a hymn has one chorus'), repeatChorus,
      (on) => { repeatChorus = on; store.set('repeatChorus', on); }),
    toggleRow(tr('Keep the screen on'), 'wakeLock' in navigator ? tr('While the app is open') : tr('Not supported by this browser (on iPhone: iOS 18.4 or later)'),
      keepAwake, (on) => { keepAwake = on; store.set('keepAwake', on); updateWakeLock(); })));

  // the app's language (the hymns stay in their own languages)
  box.appendChild(h('section', {class: 'card settings-card'},
    h('h2', null, tr('Language')),
    h('label', {class: 'setting'}, h('span', {class: 'label'}, tr('App language')),
      h('select', {class: 'lang-select', onchange: (e) => changeLanguage(e.target.value)},
        [['', tr('Phone\'s language')], ...LANGS].map(([code, name]) =>
          h('option', {value: code, selected: code === getChoice() || null}, name))))));

  // hymnals
  const counts = DB.groupCounts();
  const all = GROUPS.filter((g) => counts[g.code]);
  const booksSummary = h('p', {class: 'muted small'});
  const updateBooksSummary = () => {
    const hiddenNames = all.filter((g) => !isShown(g.code)).map((g) => g.name);
    booksSummary.textContent = tr('Simplify your view by hiding books you don\'t use ({0}). Hidden books leave the lists, search and the “other languages” row.',
      hiddenNames.length
        ? (hiddenNames.length > 3 ? tr('hiding {0} of {1}', hiddenNames.length, all.length) : tr('hiding {0}', hiddenNames.join(listSeparator())))
        : tr('all {0} shown', all.length));
  };
  updateBooksSummary();
  box.appendChild(h('section', {class: 'card settings-card'},
    h('h2', null, tr('Languages (Hymn Books)')),
    booksSummary,
    h('p', {class: 'muted small'}, tr("Tap a book's color icon to customize its color.")),
    h('div', {class: 'hymnal-toggles'}, GROUPS.filter((g) => counts[g.code]).map((g) => {
      const row = h('div', {class: 'hymnal-toggle', style: groupStyle(g.code)});
      const openColor = (e) => {
        e.preventDefault();
        e.stopPropagation();
        openBookColorDialog(g.code, () => row.setAttribute('style', groupStyle(g.code)));
      };
      const codeChip = h('span', {class: 'chip', onclick: openColor, title: tr('Change book color')}, g.code);
      row.append(
        h('label', {class: 'hymnal-toggle-main'},
          h('input', {type: 'checkbox', checked: isShown(g.code) || null, onchange: (e) => {
            if (!e.target.checked && shownGroups().length <= 1) { e.target.checked = true; return; }
            setHidden(g.code, !e.target.checked);
            if (!e.target.checked && currentGroup === g.code) setGroup(shownGroups()[0].code);
            updateBooksSummary();
          }}),
          codeChip, h('span', {dir: 'auto'}, g.name)),
        h('button', {type: 'button', class: 'icon-btn color-btn', 'aria-label': tr('Change book color'),
          title: tr('Change book color'), onclick: openColor}, icon('palette')));
      return row;
    }))));

  // chord edits
  const editsCard = h('section', {class: 'card settings-card'}, h('h2', null, tr('Chord edits')));
  box.appendChild(editsCard);
  const editsInfo = h('p', {class: 'muted small'}, '…');
  const fileInput = h('input', {type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const r = await Edits.importAll(JSON.parse(await f.text()));
      toast(tn('{0} sheet imported', '{0} sheets imported', r.added) + (r.kept ? listSeparator() + tr('{0} kept (newer here)', r.kept) : ''));
      render();
    } catch (err) {
      toast(err.message || tr('Could not read that file'));
    }
  }});
  const editedList = h('ul', {class: 'hymn-list'});
  append(editsCard, [
    h('p', {class: 'muted small'}, tr('Chords you change on a piano sheet (Edit chords) are saved on this device. Export them to keep a copy, to move them to another device, or to send them in so they can go into the sheets for everyone.')),
    editsInfo, editedList,
    h('div', {class: 'row'},
      h('button', {class: 'btn', onclick: async () => {
        const data = await Edits.exportAll();
        if (!Object.keys(data.sheets).length) { toast(tr('No chord edits yet')); return; }
        downloadFile('hymns-chord-edits-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(data, null, 1), 'application/json');
      }}, icon('share'), tr('Export')),
      h('button', {class: 'btn', onclick: () => fileInput.click()}, tr('Import')), fileInput)]);
  Edits.all().then(async (list) => {
    if (!DB.isComplete() && list.length) await DB.ensureHymns(list.map((r) => r.sheet.replace(/_[an]\d+$/, '')));
    if (seq !== renderSeq || !editedList.isConnected) return;
    editsInfo.textContent = list.length ? tn('{0} sheet with edits:', '{0} sheets with edits:', list.length) : tr('No chord edits yet.');
    list.sort((a, b) => b.updated - a.updated);
    for (const r of list) {
      const hm = DB.hymn(r.sheet.replace(/_[an]\d+$/, ''));   // the sheet of a second tune (E1340_a1) belongs to its hymn
      if (hm) editedList.appendChild(hymnRow(hm, h('span', {class: 'snippet'}, tn('{0} bar', '{0} bars', Object.keys(r.bars).length) + ' · ' + new Date(r.updated).toLocaleDateString(lang))));
    }
  });

  // offline
  const offlineStatus = h('p', {class: 'muted small'}, '');
  const offlineBtn = h('button', {class: 'btn', onclick: () => offlineDownload(false)}, tr('Download all sheet music and tunes'));
  const offlineRow = h('div', {class: 'row'}, offlineBtn);
  const sw = 'serviceWorker' in navigator && window.isSecureContext;
  const showOffline = () => {
    const done = store.get('offlineAll', null) === (DB.version && DB.version.build);
    offlineStatus.textContent = !sw ? tr('Offline use needs the app’s https address.') : offlineText
      || (done ? tr('All sheet music and tunes are on this device.')
        : tr('Sheet music and tunes are downloaded in the background (about 30 MB). You can also start it here.'));
    offlineBtn.disabled = offlineRunning;
    offlineRow.hidden = !sw || (done && !offlineRunning);
  };
  offlineListener = showOffline;
  showOffline();
  box.appendChild(h('section', {class: 'card settings-card'},
    h('h2', null, tr('Offline')), offlineStatus, sw ? offlineRow : null));

  // share the app: a QR code for the Google Play page, or for the web app (iPhone and every other device)
  box.appendChild(shareCard());

  // about
  const v = DB.version || {};
  box.appendChild(h('section', {class: 'card settings-card about'},
    h('h2', null, tr('About')),
    h('p', null, tr('Hymns {0} · {1} hymns · data of {2}', v.app || '', num(v.hymns || 0), v.built || '?')),
    h('p', {class: 'muted small'}, trh('The same hymns as the Android app {0}. Sheet music from www.hymnal.net, engraved with Verovio (LGPL).',
      h('a', {href: 'https://play.google.com/store/apps/details?id=com.lemuelinchrist.android.hymns', target: '_blank', rel: 'noopener'}, 'Hymns For Android'))),
    h('p', {class: 'muted small'}, tr('Source code: '),
      h('a', {href: 'https://github.com/lemuelinchrist/hymnsforandroid', target: '_blank', rel: 'noopener', style: 'overflow-wrap: anywhere'}, 'github.com/lemuelinchrist/hymnsforandroid')),
    h('p', {class: 'muted small'}, tr('Feedback: '), h('a', {href: 'mailto:hymnsforandroid.support@gmail.com'}, 'hymnsforandroid.support@gmail.com')),
    window.matchMedia('(pointer: coarse)').matches ? null
      : h('p', null, h('button', {class: 'link', onclick: () => $('#helpDialog').showModal()}, tr('Keyboard shortcuts')))));
  cleanup = () => { offlineListener = null; };
}

// ---- start ----

function setupServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  const hadController = !!navigator.serviceWorker.controller;
  let updateReady = false, reloading = false;
  const canAutoReload = () => document.hidden
    && !document.body.classList.contains('editing-chords')
    && !document.body.classList.contains('sheet-playing')
    && !Player.playing()
    && !SC.isActive()   // a SoundCloud queue, playing or paused, would be lost
    && !offlineRunning
    && $('#loading').hidden;
  const reloadNow = () => { if (reloading) return; reloading = true; location.reload(); };
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // look for a new build when the app comes back to the screen and once an hour, not only when it is opened
    const check = () => reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    setInterval(check, 60 * 60 * 1000);
  }).catch((e) => console.warn('service worker', e));
  document.addEventListener('visibilitychange', () => { if (updateReady && canAutoReload()) reloadNow(); });
  // a new build took over. Out of sight and idle: load it by itself. While open: offer to reload so nothing
  // in progress (opening a hymn, editing chords, listening, downloading) is interrupted.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController) return;
    updateReady = true;
    if (canAutoReload()) { reloadNow(); return; }
    stickyToast(tr('A new version is ready. '), h('button', {class: 'link toast-link', onclick: reloadNow}, tr('Reload')));
  });
}

async function start() {
  applyStatic();
  applyTheme();
  setLyricSize(lyricSize);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => themeListeners.forEach((f) => f()));
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });   // a click outside closes it
  }
  for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
  $('#favoritesTop').appendChild(icon('star'));
  $('#settingsTop').appendChild(icon('settings'));
  $('#backBtn').addEventListener('click', goBack);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstall = e;
    if (onInstallPrompt) { const fn = onInstallPrompt; onInstallPrompt = null; fn(); }
  });
  document.addEventListener('visibilitychange', updateWakeLock);
  setupServiceWorker();

  let cached = false;
  try {
    ({cached} = await DB.init());
    if (cached) {
      try { await DB.openFull(); } catch (e) { cached = false; }
    }
  } catch (e) {
    console.error(e);
    $('#loadingText').textContent = tr('Could not load the hymns: {0}', e.message);
    $('#loading').hidden = false;
    $('#loading').classList.add('error');
    return;
  }
  $('#loading').hidden = true;
  if (cached) document.body.classList.add('db-ready');
  if (!isShown(currentGroup) || !DB.groupCounts()[currentGroup]) currentGroup = shownGroups()[0].code;
  setGroup(currentGroup);
  $('#hymnalBtn').addEventListener('click', () => { setupHymnalPicker(); $('#hymnalDialog').showModal(); });
  setupSearch();
  document.addEventListener('keydown', onKey);
  // a link was followed (a new entry has no depth yet) or Back/Forward: draw the screen of the new address
  window.addEventListener('hashchange', () => {
    if (!history.state) history.replaceState({n: shownDepth + 1}, '', location.hash);
    render();
  });
  updateWakeLock();
  await render();
  document.body.classList.add('ready');
  // On a cold visit, load the full SQLite search/browse DB in the background once the landing view has painted
  if (!cached) {
    DB.whenFull().then(() => DB.whenSaved()).then(() => document.body.classList.add('db-ready')).catch(() => {});
  }
  // a database of an earlier build was opened: the new one is fetched quietly once the app has been idle a while
  if (cached && DB.hasStale()) setTimeout(() => DB.updateInBackground(), 15000);
  offlineInBackground();
}

start();
