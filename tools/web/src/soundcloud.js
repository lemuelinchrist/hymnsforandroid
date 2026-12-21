// The SoundCloud player (prototype): a bar at the bottom of the app that plays a queue of SoundCloud recordings and
// stays while the reader moves from hymn to hymn. A tap on a SoundCloud link in a hymn's "Listen and links" card plays
// that recording first, then the album's other recordings that the app links (the link table: same album, same
// artist) in random order. Every recording in the queue belongs to a hymn of the app, so each row opens its hymn.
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
const WIDGET_OPTIONS = {auto_play: true, visual: false, show_artwork: true, hide_related: true, show_comments: false,
  show_user: true, show_reposts: false, show_teaser: false, buying: false, sharing: false, download: false};
const SVG = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">${d}</svg>`;
const SKIP_PREV = SVG('<path d="M6 5h2v14H6zM20 5v14L9.5 12z"/>');
const CHEVRON = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg>';
const SKIP_NEXT = SVG('<path d="M16 5h2v14h-2zM4 5v14l10.5-7z"/>');

let root = null, frame = null, widget = null, api = null;
let queue = [], pos = -1, playing = false, sound = null, album = null, open = false, started = false, nudge = null;
const startListeners = new Set();
const ui = {};
// a hymn's book colour as a style attribute ("--gd:…;--gn:…"), from app.js, so the queue uses the colours the reader chose
let bookStyle = () => null;
export function setBookStyle(fn) { bookStyle = fn; }

// fn() is called whenever a SoundCloud recording starts: the hymn page stops its own players then
export function onStart(fn) { startListeners.add(fn); return () => startListeners.delete(fn); }
export function pause() { if (widget && playing) widget.pause(); }
export const isActive = () => !!root && pos >= 0;

// the app's own players pause this one
Player.onStart(() => pause());

// tracks: [{url, hymns: [id], title, artist}], the first one plays first; from: {album, artist} for the queue's header
export async function playQueue(tracks, from) {
  if (!tracks.length) return;
  queue = tracks;
  album = from || null;
  pos = -1;
  build();
  drawQueue();
  try {
    api = api || (await loadScript(API), window.SC);
  } catch (e) {
    toast(tr('SoundCloud could not be reached. Are you online?'));
    close();
    return;
  }
  playAt(0);
}

function playAt(i) {
  if (i < 0 || i >= queue.length) return;
  pos = i;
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
  // a browser may refuse to start the sound on its own (iPhone): then the widget's own play button has to be tapped
  clearTimeout(nudge);
  nudge = setTimeout(() => {
    if (!started && pos === i) { setOpen(true); toast(tr('Tap play on the SoundCloud player to start')); }
  }, 4000);
}

// (re)bound after each load, so no event is bound twice
function bindEvents() {
  const E = api.Widget.Events;
  for (const ev of [E.PLAY, E.PAUSE, E.FINISH, E.ERROR, E.PLAY_PROGRESS]) widget.unbind(ev);
  widget.bind(E.PLAY, () => {
    playing = true;
    started = true;
    Player.stop();
    startListeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } });
    widget.getCurrentSound((s) => { sound = s; drawNow(); });
    drawNow();
  });
  widget.bind(E.PAUSE, () => { playing = false; drawNow(); });
  widget.bind(E.FINISH, () => { playing = false; if (pos < queue.length - 1) playAt(pos + 1); else drawNow(); });
  widget.bind(E.ERROR, () => {
    toast(tr('This recording could not be played'));
    if (pos < queue.length - 1) setTimeout(() => playAt(pos + 1), 1200);
  });
  widget.bind(E.PLAY_PROGRESS, (e) => { ui.progress.style.width = (100 * (e.relativePosition || 0)).toFixed(2) + '%'; });
  widget.getCurrentSound((s) => { if (s) { sound = s; drawNow(); } });
}

function togglePlay() {
  if (!widget) return;
  if (playing) widget.pause(); else widget.play();
}
function prev() {
  if (!widget) return;
  widget.getPosition((ms) => { if (ms > 3000 || pos === 0) widget.seekTo(0); else playAt(pos - 1); });
}
function next() { if (pos < queue.length - 1) playAt(pos + 1); }

function close() {
  clearTimeout(nudge);
  if (widget) { try { widget.pause(); } catch (e) { /* gone */ } }
  if (root) root.remove();
  root = frame = widget = null;
  queue = []; pos = -1; playing = false; sound = null; open = false;
  document.body.classList.remove('sc-open', 'sc-queue-open');
}

function setOpen(on) {
  open = !!on;
  root.classList.toggle('open', open);
  document.body.classList.toggle('sc-queue-open', open);
  ui.expand.setAttribute('aria-expanded', String(open));
}

function build() {
  if (root) return;
  frame = h('iframe', {class: 'sc-frame', title: 'SoundCloud', allow: 'autoplay; encrypted-media', scrolling: 'no', frameborder: 'no'});
  ui.head = h('div', {class: 'sc-head'});
  ui.list = h('ol', {class: 'sc-list'});
  const panel = h('div', {class: 'sc-panel', role: 'region', 'aria-label': tr('Queue')}, ui.head, frame, ui.list);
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
      title: tr('Open on SoundCloud'), 'aria-label': tr('Open on SoundCloud')}, icon('cloud'), 'SoundCloud'),
    artist ? ' · ' : '',
    artist ? h('a', {href: user ? user.permalink_url : t.url, target: '_blank', rel: 'noopener'}, artist) : '');
  const art = sound && (sound.artwork_url || (user && user.avatar_url));
  ui.art.hidden = !art;
  if (art) ui.art.src = art;
  ui.play.replaceChildren(icon(playing ? 'pause' : 'play'));
  ui.play.title = playing ? tr('Pause') : tr('Play');
  ui.play.setAttribute('aria-label', ui.play.title);
  ui.next.disabled = pos >= queue.length - 1;
  if (!playing && !started) ui.progress.style.width = '0';
}

// the queue: the album's name and who made it, then each recording with its hymn (a tap plays it; the hymn number opens the hymn)
function drawQueue() {
  if (!root) return;
  ui.head.replaceChildren(
    h('span', {class: 'sc-album'}, album && album.album ? album.album : tr('Queue')),
    h('span', {class: 'sc-count'}, album && album.artist ? album.artist + ' · ' + queue.length : String(queue.length)));
  ui.list.replaceChildren(...queue.map((t, i) => h('li', {class: i === pos ? 'now' : null, style: bookStyle(t.hymns[0])},
    h('a', {class: 'sc-hymn', href: '#/h/' + t.hymns[0], onclick: () => setOpen(false)}, t.hymns[0]),
    h('button', {type: 'button', class: 'sc-track', onclick: () => playAt(i)}, t.title || t.url))));
}
