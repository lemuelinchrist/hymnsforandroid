// Unified Bottom Dock (Proposal 1 "Apple Music" Mini-Player) for Sheet Music (shared between web and Android viewer).
// Matches the Jukebox layout 1:1:
//   - Razor-thin 3px top progress bar along the dock's top edge
//   - Slim 1-row bar: circular Play/Stop FAB, From-start (when playing/open), Style + BPM summary, Loop toggle, Expand chevron, Close
//   - Expandable drawer:
//       * Piano sheet: segmented category tabs (Hymn's own | Piano | Guitar | Melody), organized style pill rail
//         with attached refresh side-buttons (Flowing, Lively, Fingerpicking), Chorale More walking switch,
//         Tempo slider, and Right hand (RH: 1 note | RH: 2 notes).
//       * Guitar sheet: Guitar style pill rail (Folk strum..Fingerpicking ↻), Tone rail, and Tempo slider.

import {styles, pattern, DEFAULT, PRESETS, presetChoice, presetOf, TONES, STRUM_DEFAULT} from './piano.js';
import {MIN_SPEED, MAX_SPEED} from './sheetplayer.js';
import {tr} from './i18n.js';
import {popupMenu} from './ui.js';

const IC = {
  play: '<svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M7.5 5.2v13.6L19 12z"/></svg>',
  stop: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>',
  start: '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor" aria-hidden="true"><path d="M6 5h2.2v14H6zM18.5 5.5v13L9.5 12z"/></svg>',
  loop: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>',
  chevUp: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>',
  chevDown: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
  close: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>',
  refresh: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36L21 8"/><path d="M21 3v5h-5"/></svg>',
};

const PIANO_PRESETS = PRESETS.filter((p) => !p.anyKind);
const GUITAR_PRESET = PRESETS.find((p) => p.anyKind);

function el(tag, cls, text, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

function toggle(label, on, onclick, title) {
  const b = el('button', 'ud-switch', null, {type: 'button', role: 'switch', 'aria-checked': String(!!on)});
  if (title) b.title = title;
  b.append(el('span', 'ud-track', null, {'aria-hidden': 'true'}), el('span', 'ud-switch-lbl', label));
  if (onclick) b.addEventListener('click', onclick);
  return b;
}

function chip(label, pressed, onclick, cls = '') {
  const b = el('button', 'ud-chip ' + cls, label, {type: 'button', 'aria-pressed': String(!!pressed)});
  b.addEventListener('click', onclick);
  return b;
}

function splitChip(label, pressed, onMain, onSide, sideLabel, sideTitle, mainTitle) {
  const wrap = el('span', 'ud-split' + (pressed ? ' active' : ''));
  const main = chip(label, pressed, onMain, 'ud-split-main');
  if (mainTitle) main.title = mainTitle;
  const side = el('button', 'ud-chip ud-split-side', null, {type: 'button', 'aria-label': sideLabel, title: sideTitle || sideLabel});
  side.innerHTML = IC.refresh;
  side.addEventListener('click', onSide);
  wrap.append(main, side);
  return wrap;
}

function sameChoice(a, b) {
  return !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
}

export function createSheetDock({player, getPiano, setPiano, getBaseHands, getStrum, setStrum, getTunes = null, isGuitar, hasStaff, hasHands, setHands, time, host = null}) {
  const root = el('section', 'ud-dock sheet-dock', null, {role: 'region', 'aria-label': tr('Play the sheet')});
  const progBar = el('div', 'ud-prog', null, {'aria-hidden': 'true'});
  const progFill = el('i');
  progBar.append(progFill);

  // Slim 1-row mini-player bar
  const bar = el('div', 'ud-bar');
  const bPlay = el('button', 'ud-play', null, {type: 'button', 'aria-label': tr('Play')});
  const bStart = el('button', 'ud-icbtn ud-start', null, {type: 'button', title: tr('From the start'), 'aria-label': tr('From the start')});
  bStart.innerHTML = IC.start;
  const meta = el('button', 'ud-meta', null, {type: 'button', 'aria-expanded': 'false', title: tr('Style & tempo')});
  const nameEl = el('div', 'ud-name');
  const subEl = el('div', 'ud-sub');
  const tempoBadge = el('span', 'ud-sub-tempo');
  const extraBadge = el('span', 'ud-sub-extra');
  const barBadge = el('span', 'ud-sub-bar');
  subEl.append(tempoBadge, extraBadge, barBadge);
  meta.append(nameEl, subEl);
  const bLoop = el('button', 'ud-icbtn ud-loop', null, {type: 'button', title: tr('Play again and again'), 'aria-label': tr('Loop'), 'aria-pressed': 'false'});
  bLoop.innerHTML = IC.loop;
  const bExpand = el('button', 'ud-icbtn ud-expand', null, {type: 'button', title: tr('Style & tempo'), 'aria-label': tr('Style & tempo'), 'aria-expanded': 'false'});
  const bClose = el('button', 'ud-icbtn ud-close', null, {type: 'button', title: tr('Close the player'), 'aria-label': tr('Close the player')});
  bClose.innerHTML = IC.close;
  bar.append(bPlay, bStart, meta, bLoop, bExpand, bClose);

  // Expandable drawer (same organized layout as Jukebox)
  const drawer = el('div', 'ud-drawer');
  const tabsEl = el('div', 'ud-tabs', null, {role: 'group', 'aria-label': tr('Category')});
  const styleRail = el('div', 'ud-rail ud-styles', null, {role: 'group', 'aria-label': tr('Style')});
  const toneRail = el('div', 'ud-rail ud-tones');
  const optRow = el('div', 'ud-row ud-opts');
  const tempoWrap = el('div', 'ud-tempo-wrap');
  const tempoBtn = el('button', 'ud-tempo', null, {type: 'button'});
  const speed = el('input', 'ud-speed', null, {type: 'range', min: String(MIN_SPEED), max: String(MAX_SPEED), step: '0.05',
    title: tr('Tempo (double tap: the tune\'s)'), 'aria-label': tr('Tempo')});
  tempoWrap.append(tempoBtn, speed);
  const mixWrap = el('div', 'ud-mix');
  optRow.append(tempoWrap, mixWrap);
  drawer.append(tabsEl, styleRail, toneRail, optRow);
  root.append(progBar, bar, drawer);

  bPlay.addEventListener('click', () => player.toggle());
  bStart.addEventListener('click', () => player.fromStart());
  bLoop.addEventListener('click', () => player.setLoop(!player.loop));
  bClose.addEventListener('click', () => player.close());
  speed.addEventListener('input', () => { player.setSpeed(speed.value, false); updateTempo(); });
  speed.addEventListener('change', () => { player.setSpeed(speed.value, true); });
  speed.addEventListener('dblclick', () => { speed.value = '1'; player.setSpeed(1, true); });
  tempoBtn.addEventListener('click', () => { if (player.speed !== 1) { speed.value = '1'; player.setSpeed(1, true); } });

  let mode = 'hidden';   // 'hidden' | 'peek' | 'open'
  let ownPicked = false; // distinguishes "Hymn's own" tab from the Piano tab when baseHands matches a Piano preset (e.g. Chorale)
  let dockHost = host || null;
  const isInline = () => !!dockHost;
  const mount = () => {
    root.classList.toggle('jukebox-inline', isInline());
    if (isInline()) {
      if (root.parentNode !== dockHost) dockHost.replaceChildren(root);
    } else if (root.parentNode !== document.body) {
      document.body.appendChild(root);
    }
  };
  const setHeight = () => {
    if (isInline() || root.hidden) document.body.style.removeProperty('--editor-h');
    else document.body.style.setProperty('--editor-h', (root.offsetHeight + 14) + 'px');
  };
  function show(m) {
    const inline = isInline();
    if (m === mode && root.hidden === (m === 'hidden')) { if (m !== 'hidden') refresh(); return; }
    mode = m;
    root.hidden = m === 'hidden';
    drawer.hidden = m !== 'open';
    root.classList.toggle('open', m === 'open');
    meta.setAttribute('aria-expanded', String(m === 'open'));
    bExpand.setAttribute('aria-expanded', String(m === 'open'));
    bExpand.innerHTML = m === 'open' ? IC.chevDown : IC.chevUp;
    document.body.classList.toggle('piano-open', !inline && m === 'open');
    document.body.classList.toggle('piano-peek', !inline && m === 'peek');
    if (inline || m === 'hidden') document.body.style.removeProperty('--editor-h');
    if (m !== 'hidden') { refresh(); setHeight(); }
  }
  const toggleOpen = () => show(mode === 'open' ? 'peek' : 'open');
  const activeTuneInfo = () => {
    const tInfo = getTunes ? getTunes() : null;
    return tInfo && tInfo.tunes && tInfo.tunes.length > 1 ? tInfo : null;
  };
  meta.addEventListener('click', () => {
    const tInfo = activeTuneInfo();
    if (tInfo) {
      popupMenu(meta, tInfo.tunes.map((t) => ({
        icon: 'note',
        label: tInfo.label(t),
        checked: t.sheet === tInfo.active,
        run: () => tInfo.select(t.sheet),
      })), 'sheet-menu');
    } else {
      toggleOpen();
    }
  });
  bExpand.addEventListener('click', toggleOpen);

  let dragY = null;
  bar.addEventListener('pointerdown', (e) => {
    if (isInline() || e.target.closest('button:not(.ud-meta)')) return;
    dragY = e.clientY;
  });
  const onMove = (e) => {
    if (dragY == null) return;
    const dy = e.clientY - dragY;
    if (mode === 'peek' && dy < -24) { dragY = null; show('open'); }
    else if (mode === 'open' && dy > 36) { dragY = null; show('peek'); }
  };
  const onUp = () => { dragY = null; };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);

  mount();
  root.hidden = true;
  const ro = new ResizeObserver(setHeight);
  ro.observe(root);

  function changePiano(fn) {
    const choice = JSON.parse(JSON.stringify(getPiano().choice || DEFAULT));
    choice.rh = choice.rh || {add: 0, on: 'chord'};
    if (fn) fn(choice);
    setPiano(choice);
    refresh();
  }
  function changeStrum(patch) {
    const next = Object.assign({}, STRUM_DEFAULT, getStrum().choice, patch);
    if (!next.seed) delete next.seed;
    setStrum(next);
    refresh();
  }

  function updateTempo() {
    const own = player.baseBpm, pct = Math.round(player.speed * 100);
    const label = '♩ = ' + player.currentBpm;
    tempoBtn.textContent = label + (pct === 100 ? '' : ' (' + pct + '%)');
    tempoBtn.title = pct === 100 ? '' : tr('Tap: the tune\'s own tempo (♩ = {0})', own);
    if (!activeTuneInfo()) tempoBadge.textContent = label;
    speed.value = String(player.speed);
  }

  function setProgress(barNo, total) {
    const pct = barNo > 0 && total > 0 ? Math.min(100, (100 * barNo) / total) : 0;
    progFill.style.width = pct + '%';
    const multi = !!activeTuneInfo();
    barBadge.textContent = barNo > 0 && total > 0 ? (multi ? '' : ' · ') + tr('Bar {0} of {1}', barNo, total) : '';
    if (multi) subEl.hidden = !barBadge.textContent;
  }

  function refresh() {
    if (mode === 'hidden') return;
    const playing = player.playing;
    const playerOpen = player.open;
    const guitar = isGuitar();
    const staff = hasStaff();
    const hands = hasHands();

    bPlay.innerHTML = playing ? IC.stop : IC.play;
    bPlay.setAttribute('aria-pressed', String(playing));
    bPlay.title = bPlay.ariaLabel = playing ? tr('Stop') : tr('Play');
    bStart.hidden = !playerOpen && player.from <= 0;
    bLoop.setAttribute('aria-pressed', String(player.loop));
    bLoop.classList.toggle('on', player.loop);
    bExpand.classList.toggle('on', mode === 'open');
    bClose.hidden = isInline() || !playerOpen;

    const tInfo = activeTuneInfo();
    meta.classList.toggle('ud-tune-pick', !!tInfo);
    if (tInfo) {
      meta.setAttribute('aria-haspopup', 'menu');
      meta.removeAttribute('aria-expanded');
      meta.title = tr('Choose tune');
    } else {
      meta.removeAttribute('aria-haspopup');
      meta.setAttribute('aria-expanded', String(mode === 'open'));
      meta.title = tr('Style & tempo');
    }

    updateTempo();
    setProgress(player.bar, player.bars);
    if (tInfo) {
      tempoBadge.textContent = '';
      extraBadge.textContent = '';
      subEl.hidden = !barBadge.textContent;
    } else {
      extraBadge.textContent = player.loop ? ' · ' + tr('Loop') : '';
      subEl.hidden = false;
    }

    tabsEl.textContent = '';
    styleRail.textContent = '';
    toneRail.textContent = '';
    mixWrap.textContent = '';
    tabsEl.hidden = true;
    styleRail.hidden = true;
    toneRail.hidden = true;

    const tSig = time();
    const allStyles = styles(tSig);
    let summary = '';

    if (guitar) {
      styleRail.hidden = false;
      const cur = Object.assign({}, STRUM_DEFAULT, getStrum().choice);
      if (/^(travis|pick-flow|arp|harp|arp-flow)$/.test(cur.kind)) cur.kind = 'pick';
      const fam = allStyles.find((f) => f.id === 'guitar');
      const kind = fam.kinds.find((k) => k.id === cur.kind) || fam.kinds[0];
      for (const k of fam.kinds) {
        const kVaries = !!(k.rhythms[0] && (k.rhythms[0].vary || k.rhythms[0].moods));
        if (kVaries) {
          styleRail.append(splitChip(tr(k.name), k === kind,
            () => changeStrum({kind: k.id, seed: 0}),
            () => changeStrum({kind: k.id, seed: 1 + Math.floor(Math.random() * 99999)}),
            tr('Shuffle Style'), tr('Shuffle this style\'s phrasing'), tr(k.hint)));
        } else {
          const b = chip(tr(k.name), k === kind, () => changeStrum({kind: k.id, seed: 0}));
          b.title = tr(k.hint);
          styleRail.append(b);
        }
      }
      const tone = TONES.find((t) => t[0] === cur.tone) || TONES[1];
      toneRail.hidden = false;
      toneRail.append(el('span', 'ud-rail-lbl', tr('Tone')),
        ...TONES.map(([id, name]) => chip(tr(name), tone[0] === id, () => changeStrum({tone: id}), 'sm')));
      const varies = !!(kind.rhythms[0] && (kind.rhythms[0].vary || kind.rhythms[0].moods));
      const parts = [tr(kind.name)];
      if (varies && cur.seed) parts.push(tr('Shuffled'));
      parts.push(tr(tone[1]));
      summary = parts.join(' · ');
    } else if (staff) {
      const {choice} = getPiano(), lh = choice.lh || null, rh = choice.rh || {add: 0, on: 'chord'};
      const cur = pattern(lh, tSig), preset = presetOf(choice, tSig);
      const baseHands = getBaseHands ? getBaseHands() : null;
      const isOwn = !!(hands && baseHands && sameChoice(choice, baseHands));
      const isGuitarCat = !!(hands && cur && cur.family === 'guitar');
      const activeCat = !hands ? 'melody' : (isOwn && (ownPicked || !preset)) ? 'own' : isGuitarCat ? 'guitar' : 'piano';

      const cats = [];
      if (baseHands) cats.push(['own', 'Hymn\'s own']);
      cats.push(['piano', 'Piano'], ['guitar', 'Guitar'], ['melody', 'Melody']);
      tabsEl.hidden = false;
      for (const [cid, label] of cats) {
        const b = el('button', null, tr(label), {type: 'button', 'aria-pressed': String(cid === activeCat)});
        b.addEventListener('click', () => {
          if (cid === activeCat) return;
          if (cid === 'melody') {
            ownPicked = false;
            setHands(false);
            refresh();
          } else if (cid === 'own' && baseHands) {
            ownPicked = true;
            setPiano(JSON.parse(JSON.stringify(baseHands)));
            refresh();
          } else if (cid === 'guitar') {
            ownPicked = false;
            changePiano((c) => {
              if (c.lh && c.lh.family === 'guitar') return;
              const n = presetChoice(GUITAR_PRESET);
              if (c.lh && c.lh.tone) n.lh.tone = c.lh.tone;
              c.lh = n.lh; c.rh = n.rh;
            });
          } else {
            ownPicked = false;
            if (!hands || isGuitarCat || !preset) {
              const target = !hands && !isGuitarCat && preset ? choice : (baseHands && presetOf(baseHands, tSig) && !presetOf(baseHands, tSig).anyKind ? baseHands : DEFAULT);
              setPiano(JSON.parse(JSON.stringify(target)));
            }
            refresh();
          }
        });
        tabsEl.append(b);
      }

      if (activeCat === 'piano') {
        styleRail.hidden = false;
        const selectPreset = (p) => {
          ownPicked = false;
          changePiano((c) => {
            const n = presetChoice(p);
            if (c.lh && c.lh.walk) n.lh.walk = true;
            if (c.lh && c.lh.tone) n.lh.tone = c.lh.tone;
            c.lh = n.lh; c.rh = n.rh;
          });
        };
        const shufflePreset = (p) => {
          ownPicked = false;
          changePiano((c) => {
            if (preset !== p) {
              const n = presetChoice(p);
              if (c.lh && c.lh.walk) n.lh.walk = true;
              if (c.lh && c.lh.tone) n.lh.tone = c.lh.tone;
              c.lh = n.lh; c.rh = n.rh;
            }
            c.lh.seed = 1 + Math.floor(Math.random() * 99999);
          });
        };
        for (const p of PIANO_PRESETS) {
          const pPat = pattern(presetChoice(p).lh, tSig);
          const on = preset === p;
          if (pPat && (pPat.vary || pPat.moods)) {
            styleRail.append(splitChip(tr(p.name), on, () => selectPreset(p), () => shufflePreset(p),
              tr('Shuffle Style'), tr('Shuffle this style\'s phrasing')));
          } else {
            styleRail.append(chip(tr(p.name), on, () => selectPreset(p)));
          }
        }
        const walks = !!(cur && cur.passing);
        if (walks) {
          mixWrap.append(toggle(tr('More walking'), !!lh.walk,
            () => { ownPicked = false; changePiano((c) => { if (c.lh.walk) delete c.lh.walk; else c.lh.walk = true; }); },
            tr('The bass and the tenor walk between the chords more often')));
        }
        const rhSeg = el('div', 'ud-seg', null, {role: 'group', 'aria-label': tr('Right hand')});
        [[0, 'RH: 1 note', 'Melody alone'], [1, 'RH: 2 notes', 'Two notes']].forEach(([n, lbl, title]) => {
          const b = el('button', null, tr(lbl), {type: 'button', 'aria-pressed': String(rh.add === n), title: tr(title)});
          b.addEventListener('click', () => { ownPicked = false; changePiano((c) => { c.rh = {add: n, on: (preset && preset.on) || 'chord'}; }); });
          rhSeg.append(b);
        });
        mixWrap.append(rhSeg);

        const said = [preset ? tr(preset.name) : tr('Custom')];
        if (walks && lh.walk) said.push(tr('More walking'));
        const varies = !!(cur && (cur.vary || cur.moods));
        if (varies && lh.seed) said.push(tr('Shuffled'));
        summary = said.join(' · ');
      } else if (activeCat === 'guitar') {
        styleRail.hidden = false;
        const fam = allStyles.find((f) => f.id === 'guitar');
        for (const k of fam.kinds) {
          const kVaries = !!(k.rhythms[0] && (k.rhythms[0].vary || k.rhythms[0].moods));
          if (kVaries) {
            styleRail.append(splitChip(tr(k.name), k.id === cur.kind,
              () => { ownPicked = false; changePiano((c) => { c.lh.kind = k.id; c.lh.rhythm = ''; delete c.lh.seed; }); },
              () => { ownPicked = false; changePiano((c) => { c.lh.kind = k.id; c.lh.rhythm = ''; c.lh.seed = 1 + Math.floor(Math.random() * 99999); }); },
              tr('Shuffle Style'), tr('Shuffle this style\'s phrasing'), tr(k.hint)));
          } else {
            const b = chip(tr(k.name), k.id === cur.kind, () => { ownPicked = false; changePiano((c) => { c.lh.kind = k.id; c.lh.rhythm = ''; delete c.lh.seed; }); });
            b.title = tr(k.hint);
            styleRail.append(b);
          }
        }
        const kindObj = fam.kinds.find((k) => k.id === cur.kind) || fam.kinds[0];
        const varies = !!(cur && (cur.vary || cur.moods));
        summary = tr('Guitar') + ' · ' + tr(kindObj.name) + (varies && lh.seed ? ' · ' + tr('Shuffled') : '');
      } else if (activeCat === 'own') {
        summary = tr('Hymn\'s own') + (preset ? ' · ' + tr(preset.name) : '');
      } else {
        summary = tr('Melody alone');
      }
    } else {
      summary = tr('Chords only');
    }

    if (tInfo) {
      const curTune = tInfo.tunes.find((t) => t.sheet === tInfo.active) || tInfo.tunes[0];
      nameEl.replaceChildren(document.createTextNode(tInfo.label(curTune) + ' '), el('span', 'ud-caret', '▾', {'aria-hidden': 'true'}));
    } else {
      nameEl.textContent = summary;
    }
    setHeight();
  }

  function setHost(nextHost) {
    dockHost = nextHost || null;
    mount();
    const inline = isInline();
    document.body.classList.toggle('piano-open', !inline && mode === 'open');
    document.body.classList.toggle('piano-peek', !inline && mode === 'peek');
    setHeight();
    if (mode !== 'hidden') refresh();
  }

  return {
    el: root,
    get mode() { return mode; },
    get isOpen() { return mode === 'open'; },
    show,
    open() { show('open'); },
    refresh,
    setProgress,
    setHost,
    destroy() {
      ro.disconnect(); window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onUp);
      show('hidden'); root.remove();
    },
  };
}
