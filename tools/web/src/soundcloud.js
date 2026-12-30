// The SoundCloud player (prototype): a bar at the bottom of the app that plays a queue of SoundCloud recordings and
// stays while the reader moves from hymn to hymn. A tap on a SoundCloud link in a hymn's "Listen and links" card plays
// that recording first, then the album's other recordings that the app links (the link table: same album, same
// artist) in random order, or for a recording with no album the artist's others (app.js playSoundCloud). Every recording in the queue belongs to a hymn of the app, so each row opens its hymn.
//
// The sound comes from SoundCloud's own embedded player (the Widget API, https://developers.soundcloud.com/docs/api/html5-widget)
// in an iframe. The bar and the queue are ours; the widget itself is shown in the opened queue, and the bar always
// names the artist with a link to their SoundCloud page and to the track, so the people who made the recording get
// the credit. Only one thing plays at a time: the app's own players (tune, sheet, jukebox; player.js) pause this one,
// and this one stops them (onStart).
import {h, icon, toast} from './ui.js';
import {tr} from './i18n.js';
import {loadScript} from './files.js';
import * as Player from './player.js';

const API = 'https://w.soundcloud.com/player/api.js';
const LOAD_TIMEOUT = 20000;   // ms a recording may take to load before SoundCloud counts as out of reach
export const ACCOUNT_BATCH_SIZE = 50;
const AUTO_APPEND_THRESHOLD = 3;
// bindEvents starts a recording once it is ready, as the reader may have paused it meanwhile
const WIDGET_OPTIONS = {auto_play: false, visual: false, show_artwork: true, hide_related: true, show_comments: false,
  show_user: true, show_reposts: false, show_teaser: false, buying: false, sharing: false, download: false};
const SVG = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">${d}</svg>`;
const SKIP_PREV = SVG('<path d="M6 5h2v14H6zM20 5v14L9.5 12z"/>');
const CHEVRON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
const SKIP_NEXT = SVG('<path d="M16 5h2v14h-2zM4 5v14l10.5-7z"/>');

let root = null, frame = null, widget = null, api = null;
let queue = [], pool = [], pos = -1, playing = false, sound = null, album = null, open = false, started = false, nudge = null;
let wanted = false;   // the reader wants to hear it: false from a pause, also while it still loads
let run = 0;          // counts the queues, so one replaced or closed while api.js loads does not start
let skip = null, loadTimer = null, pausedAt = 0;
const startListeners = new Set();
const ui = {};
// a hymn's book colour as a style attribute ("--gd:…;--gn:…"), from app.js, so the queue uses the colours the reader chose
let bookStyle = () => null;
export function setBookStyle(fn) { bookStyle = fn; }

// fn() is called whenever a SoundCloud recording starts: the hymn page stops its own players then
export function onStart(fn) { startListeners.add(fn); return () => startListeners.delete(fn); }
export function pause() {
  wanted = false;
  pausedAt = Date.now();
  clearTimeout(skip);
  clearTimeout(nudge);
  if (widget) widget.pause();
  if (playing) { playing = false; drawNow(); }
}
// It sounds though it was paused: SoundCloud's player does not hear a pause while a recording is just starting, so it is
// paused again. Not when it was started in SoundCloud's own player, which takes the queue being open.
function pausedAgain() {
  if (!widget) return true;   // closed meanwhile
  if (wanted || (open && Date.now() - pausedAt > 1500)) return false;
  widget.pause();
  return true;
}
export const isActive = () => !!root && pos >= 0;

// the app's own players pause this one
Player.onStart(() => pause());

// tracks: [{url, hymns: [id], title, artist}], the first one plays first; from: {album, artist, url} for the queue's header
export async function playQueue(tracks, from, {batchSize = Infinity} = {}) {
  if (!tracks.length || saidOffline()) return false;
  const mine = ++run;
  if (widget) pause();
  wanted = true;
  const take = Math.min(tracks.length, Math.max(1, batchSize));
  queue = tracks.slice(0, take);
  pool = take < tracks.length ? tracks.slice(take) : [];
  album = from || null;
  pos = -1;
  build();
  drawQueue();
  try {
    api = api || (await loadScript(API), window.SC);
  } catch (e) {
    if (mine !== run) return false;
    toast(UNREACHABLE());
    close();
    return false;
  }
  if (mine !== run) return false;   // closed, or another queue was chosen, while api.js loaded
  playAt(0, wanted);
  return true;
}

export function playBatched(tracks, from, batchSize = ACCOUNT_BATCH_SIZE) {
  return playQueue(tracks, from, {batchSize});
}

export function loadMore(count = ACCOUNT_BATCH_SIZE) {
  if (!pool.length || count <= 0) return 0;
  const take = pool.splice(0, count);
  queue.push(...take);
  drawNow();
  drawQueue();
  return take.length;
}

const UNREACHABLE = () => tr('SoundCloud could not be reached. Are you online?');
function saidOffline() {
  if (navigator.onLine !== false) return false;
  toast(UNREACHABLE());
  return true;
}

// SoundCloud's player did not load: the queue stops where it is, and Play or a tap on a recording tries again in a new frame
function unreachable() {
  if (wanted) toast(UNREACHABLE());
  clearTimers();
  const fresh = newFrame();
  frame.replaceWith(fresh);
  frame = fresh;
  widget = null;
  playing = wanted = false;
  drawNow();
}
function clearTimers() { for (const t of [skip, nudge, loadTimer]) clearTimeout(t); }

function playAt(i, play = true) {
  if (i < 0 || i >= queue.length) return;
  clearTimers();
  if (saidOffline()) { wanted = playing; drawNow(); return; }   // the bar stays on the recording it has, which may play to its end
  pos = i;
  if (pool.length && pos >= queue.length - AUTO_APPEND_THRESHOLD) {
    queue.push(...pool.splice(0, ACCOUNT_BATCH_SIZE));
  }
  wanted = play;
  playing = false;
  sound = null;
  started = false;
  drawNow();
  drawQueue();
  const url = queue[i].url;
  if (!widget) {
    const params = Object.entries(WIDGET_OPTIONS).map(([k, v]) => k + '=' + v).join('&');
    frame.src = 'https://w.soundcloud.com/player/?url=' + encodeURIComponent(url) + '&' + params;
    widget = api.Widget(frame);
    widget.bind(api.Widget.Events.READY, bindEvents);
  } else {
    widget.load(url, Object.assign({}, WIDGET_OPTIONS, {callback: bindEvents}));
  }
  loadTimer = setTimeout(unreachable, LOAD_TIMEOUT);
}

// (re)bound after each load, so no event is bound twice
function bindEvents() {
  if (!widget) return;   // closed meanwhile
  clearTimeout(loadTimer);
  const E = api.Widget.Events;
  for (const ev of [E.PLAY, E.PAUSE, E.FINISH, E.ERROR, E.PLAY_PROGRESS]) widget.unbind(ev);
  widget.bind(E.PLAY, () => {
    if (pausedAgain()) return;
    clearTimeout(nudge);
    wanted = true;
    playing = true;
    started = true;
    Player.stop();
    startListeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    widget.getCurrentSound((s) => { sound = s; drawNow(); });
    drawNow();
  });
  widget.bind(E.PAUSE, () => { playing = false; drawNow(); });
  widget.bind(E.FINISH, () => { playing = false; if (wanted && pos < queue.length - 1) playAt(pos + 1); else drawNow(); });
  widget.bind(E.ERROR, () => {
    clearTimers();
    playing = false;
    drawNow();
    if (!wanted) return;
    toast(tr('This recording could not be played'));
    if (pos < queue.length - 1) skip = setTimeout(() => playAt(pos + 1), 1200);
  });
  widget.bind(E.PLAY_PROGRESS, (e) => { pausedAgain(); ui.progress.style.width = (100 * (e.relativePosition || 0)).toFixed(2) + '%'; });
  widget.getCurrentSound((s) => { if (s) { sound = s; drawNow(); drawHead(); } });
  if (!wanted) return;
  widget.play();
  // a browser may refuse to start the sound on its own (iPhone): then the widget's own play button has to be tapped
  nudge = setTimeout(() => {
    if (!started && wanted) { setOpen(true); toast(tr('Tap play on the SoundCloud player to start')); }
  }, 4000);
}

function togglePlay() {
  if (playing) pause();
  else if (widget) { wanted = true; widget.play(); }
  else if (pos >= 0) playAt(pos);   // SoundCloud could not be reached: try again
}
function prev() {
  if (!widget) return;
  widget.getPosition((ms) => { if (ms > 3000 || pos === 0) widget.seekTo(0); else playAt(pos - 1); });
}
function next() {
  if (pos < queue.length - 1) playAt(pos + 1);
  else if (pool.length) { queue.push(...pool.splice(0, ACCOUNT_BATCH_SIZE)); playAt(pos + 1); }
}

function close() {
  run++;
  clearTimers();
  if (widget) { try { widget.pause(); } catch (e) { /* gone */ } }
  if (root) root.remove();
  root = frame = widget = null;
  queue = []; pool = []; pos = -1; playing = wanted = false; sound = null; open = false;
  document.body.classList.remove('sc-open', 'sc-queue-open');
}

function setOpen(on) {
  open = !!on;
  root.classList.toggle('open', open);
  document.body.classList.toggle('sc-queue-open', open);
  ui.expand.setAttribute('aria-expanded', String(open));
}

const newFrame = () => h('iframe', {class: 'sc-frame', title: 'SoundCloud', allow: 'autoplay; encrypted-media', scrolling: 'no', frameborder: 'no'});

function build() {
  if (root) return;
  frame = newFrame();
  ui.head = h('div', {class: 'sc-head'});
  ui.list = h('ol', {class: 'sc-list'});
  ui.more = h('button', {type: 'button', class: 'sc-more', hidden: true, onclick: () => loadMore(ACCOUNT_BATCH_SIZE)});
  const panel = h('div', {class: 'sc-panel', role: 'region', 'aria-label': tr('Queue')}, ui.head, frame, ui.list, ui.more);
  ui.progress = h('i');
  ui.art = h('img', {class: 'sc-art', alt: '', onclick: () => setOpen(!open)});
  ui.t1 = h('span', {class: 'sc-t1'});
  ui.t2 = h('span', {class: 'sc-t2'});
  ui.expand = h('button', {type: 'button', class: 'sc-info', 'aria-expanded': 'false', title: tr('Show the queue'),
    onclick: () => setOpen(!open)}, ui.t1, h('span', {class: 'sc-chev', 'aria-hidden': 'true', html: CHEVRON}));
  ui.play = h('button', {type: 'button', class: 'sc-btn sc-play', onclick: togglePlay});
  const bar = h('div', {class: 'sc-bar'},
    h('div', {class: 'sc-progress'}, ui.progress),
    h('div', {class: 'sc-main'},
      h('div', {class: 'sc-who'}, ui.art, h('div', {class: 'sc-text'}, ui.expand, ui.t2)),
      h('button', {type: 'button', class: 'sc-btn', title: tr('Previous'), 'aria-label': tr('Previous'), html: SKIP_PREV, onclick: prev}),
      ui.play,
      ui.next = h('button', {type: 'button', class: 'sc-btn', title: tr('Next'), 'aria-label': tr('Next'), html: SKIP_NEXT, onclick: next}),
      h('button', {type: 'button', class: 'sc-btn', title: tr('Close'), 'aria-label': tr('Close'), onclick: close}, icon('close'))));
  root = h('div', {class: 'sc-player'}, panel, bar);
  document.body.appendChild(root);
  document.body.classList.add('sc-open');
}

const hymnLabel = (t) => t.hymns.join(', ');

// the bar: which hymn, its title, and the credit (artist and track on SoundCloud)
function drawNow() {
  if (!root || pos < 0) return;
  const t = queue[pos];
  ui.t1.replaceChildren(h('span', {class: 'sc-id', style: bookStyle(t.hymns[0])}, hymnLabel(t)),
    ' · ' + (t.title || (sound && sound.title) || ''));
  const user = sound && sound.user;
  const artist = (user && user.username) || t.artist || '';
  // the credit comes first, so a narrow bar never cuts it: SoundCloud's mark (the track's page), then the artist (their page)
  ui.t2.replaceChildren(
    h('a', {class: 'sc-on', href: (sound && sound.permalink_url) || t.url, target: '_blank', rel: 'noopener',
      title: tr('Open on SoundCloud'), 'aria-label': tr('Open on SoundCloud')}, icon('soundcloud'), 'SoundCloud'),
    artist ? ' · ' : '',
    artist ? h('a', {href: user ? user.permalink_url : t.url, target: '_blank', rel: 'noopener'}, artist) : '');
  const art = sound && sound.artwork_url;   // never the uploader's own picture, often a photo of a person
  ui.art.hidden = !art;
  if (art) ui.art.src = art;
  ui.play.replaceChildren(icon(playing ? 'pause' : 'play'));
  ui.play.title = playing ? tr('Pause') : tr('Play');
  ui.play.setAttribute('aria-label', ui.play.title);
  ui.next.disabled = pos >= queue.length - 1 && !pool.length;
  if (!playing && !started) ui.progress.style.width = '0';
}

// the queue's title: the album and who made it, or for an artist's/account's recordings the name;
// clickable to open the album's SoundCloud playlist (or account page) when known
// a title that opens its page on SoundCloud, with a small icon that stays on the line of the last word
export function titleLink(cls, text, href) {
  const last = Array.from(text).pop() || '';
  return h('a', {class: cls, href, target: '_blank', rel: 'noopener', title: tr('Open on SoundCloud')},
    text.slice(0, text.length - last.length), h('span', {class: 'nowrap'}, last, icon('external')));
}

function drawHead() {
  const {album: name, artist, url} = album || {};
  const heading = name || artist || (sound && sound.user && sound.user.username) || tr('Queue');
  const href = url || '';   // none: an album without a playlist, or an artist's recordings from several accounts
  const total = queue.length + pool.length;
  const count = pool.length ? `${queue.length} / ${total}` : String(queue.length);
  ui.head.replaceChildren(
    href
      ? titleLink('sc-album sc-album-link', heading, href)
      : h('span', {class: 'sc-album'}, heading),
    h('span', {class: 'sc-count'}, name && artist ? artist + ' · ' + count : count));
}

// the queue: its title, then each recording with its hymn (a tap plays it; the hymn number opens the hymn)
function drawQueue() {
  if (!root) return;
  drawHead();
  ui.list.replaceChildren(...queue.map((t, i) => h('li', {class: i === pos ? 'now' : null, style: bookStyle(t.hymns[0])},
    h('a', {class: 'sc-hymn', href: '#/h/' + t.hymns[0], onclick: () => setOpen(false)}, t.hymns[0]),
    h('button', {type: 'button', class: 'sc-track', onclick: () => playAt(i)}, t.title || t.url))));
  if (ui.more) {
    if (pool.length) {
      const nextN = Math.min(ACCOUNT_BATCH_SIZE, pool.length);
      ui.more.textContent = tr('Load {0} more ({1} remaining)', nextN, pool.length);
      ui.more.hidden = false;
    } else {
      ui.more.hidden = true;
    }
  }
}
