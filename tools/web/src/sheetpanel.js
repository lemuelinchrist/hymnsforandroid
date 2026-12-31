// The sheet music with its toolbar: Piano | Guitar, Chords only, Jianpu (Staff, Staff + Jianpu, Jianpu), the key, Both hands (and its panel at the bottom; on
// the guitar sheet Strumming, a guitar strumming the chords, with a panel of its own), the
// zoom, the sheet alone, and ⋯ (Edit chords, Original chords, the original key and size, light paper, Print, Save MIDI); the
// player's row under it. The web app shows it beside the lyrics or alone (#/sheet/E8); the Android app's sheet viewer
// is this alone (tools/web/android). What differs between the two comes in as options, or through host.js.
import {SheetView, MAX_SHIFT, MIN_SCALE, MAX_SCALE, DEFAULT_SCALE, levelOf} from './sheet.js';
import {createEditor} from './editor.js';
import {createSheetDock} from './pianopanel.js';
import {createSheetPlayer} from './sheetplayer.js';
import {DEFAULT as PIANO_DEFAULT, strumOfSheet, SAVED, forgetOldChoices} from './piano.js';
import {host as appHost} from './host.js';
import * as Player from './player.js';
import {tr, tn} from './i18n.js';
import {h, append, icon, store, toast, isDark, popupMenu, themeListeners} from './ui.js';

forgetOldChoices();   // the choices kept under their old names (piano.js SAVED)

// remembered between hymns: piano or guitar, the staff, the zoom, both hands (the guitar sheet always plays strummed, on a guitar),
// jianpu (Staff for everyone until a reader picks jianpu: then it opens every hymn). Transposition is per hymn (in the URL only).
const JIANPU = ['', 'both', 'only'];
function sheetPrefs() {
  return Object.assign({guitar: false, staff: true, scale: DEFAULT_SCALE, hands: false, melody: false, simplify: '', guitarLevel: '', jianpu: ''}, store.get('sheet', {}));
}

// pane: the element to fill. o:
//   sheetId, lyricsId, id   the sheet, the hymn whose words go under it when it is another's (or null), the hymn shown
//   params                  URLSearchParams with v=guitar, staff=0, t=<shift>, z=<scale>, j=both|only (a link opens the same view)
//   onParams(p)             the settings changed: {v, staff, t, z, j, sheet} as the URL should now have them
//   full                    the sheet alone: it has its own Play button
//   tune                    the url of the hymn's tune file (the sheet is played at its tempo), or null
//   title, note             elements above and below the toolbar, or null
//   exit                    {icon, title, href | run, first}: the toolbar's last button (the sheet alone: back), or with
//                           first its first (the Android viewer's ‹, where Android has its back button), or null
//   sheetOnly(p)            opens the sheet alone with these settings (the ⤢ button), or null
//   pinch                   pinching the sheet changes its size (where the page itself does not zoom)
//   stopTune(), onplay()    the hymn's own Play button: stop its tune; the sheet started or stopped playing
export function createSheetPanel(pane, o) {
  const {full = false, stopTune = () => Player.stop(), onplay = () => {}} = o;
  const tunes = Array.isArray(o.tunes) && o.tunes.length > 1 ? o.tunes : [];
  let activeSheetId = o.sheetId;
  // the hymn's own sheet (its translation words fit only there), which is not the sheet the viewer opened on when a
  // tune's Sheet button opened it
  const mainSheetId = (tunes.find((t) => t.kind === 'main') || {}).sheet || o.sheetId;
  const tuneLabel = (t) => !t ? '' : t.kind === 'alternate' ? (t.name ? tr('Alternate - {0}', tr(t.name)) : tr('Alternate {0}', t.ord)) : t.kind === 'new' ? tr('New Tune - {0}', t.sheet) : t.kind === 'original' ? tr('Original tune - {0}', t.name) : t.name === 'This tune' ? tr('This tune - {0}', t.sheet) : t.name ? tr(t.name) : tr('Main tune');
  const currentTune = () => tunes.find((t) => t.sheet === activeSheetId) || tunes[0] || null;
  const p = o.params || new URLSearchParams();
  if (p.get('sheet') && tunes.some((t) => t.sheet === p.get('sheet'))) activeSheetId = p.get('sheet');   // &sheet=E1170_a1: open on that tune
  const prefs = sheetPrefs();
  const state = {
    guitar: p.has('v') ? p.get('v') === 'guitar' : prefs.guitar,
    staff: p.has('staff') ? p.get('staff') !== '0' : prefs.staff,
    shift: Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, parseInt(p.get('t') || '0', 10) || 0)),
    scale: Math.max(MIN_SCALE, Math.min(MAX_SCALE, parseInt(p.get('z') || '', 10) || prefs.scale)),
    hands: !!prefs.hands,
    melody: !!prefs.melody,   // playing the melody alone (the dock's Melody): apart from Both hands, which only shows the left hand on the sheet
    simplify: ['hard', 'medium', 'easy'].includes(prefs.simplify) ? prefs.simplify : '',   // Hard (lead sheets), Medium (default, ''), Easy; Original is for this hymn only (sheet.js levelOf)
    guitarLevel: prefs.guitarLevel === 'medium' ? 'medium' : '',   // the guitar sheet's own: Easy (the default, ''), or Medium
    jianpu: p.has('j') ? (JIANPU.includes(p.get('j')) ? p.get('j') : '') : (JIANPU.includes(prefs.jianpu) ? prefs.jianpu : ''),
  };
  // Original (the four voices) is a choice for the hymn at hand: it is not kept, the next hymn opens at the level that was kept before
  let keptLevel = state.simplify;
  let levelForced = false;   // Edit chords put a four-voice sheet at Medium: that is not the reader's own choice, so it is not kept
  const keep = () => {
    if (state.simplify !== 'original' && !levelForced) keptLevel = state.simplify;
    store.set('sheet', {guitar: state.guitar, staff: state.staff, scale: state.scale, hands: state.hands, melody: state.melody, simplify: keptLevel, guitarLevel: state.guitarLevel, jianpu: state.jianpu});
  };

  const btn = (label, title, onclick, cls = '') => h('button', {type: 'button', class: 'tb ' + cls, title, 'aria-label': title, onclick}, label);
  // on a narrow screen (sheet.css) Piano | Guitar show their icons instead of the words (the staff button keeps its words)
  const named = (ic, text) => [icon(ic), h('span', {class: 'lbl'}, text)];
  const bPiano = btn(named('piano', tr('Piano')), tr('Piano sheet (P)'), () => set({guitar: false}), 'pair');
  const bGuitar = btn(named('guitar', tr('Guitar')), tr('Guitar sheet (G)'), () => set({guitar: true}), 'pair');
  const bDown = btn('−', tr('Transpose down a semitone (−)'), () => set({shift: state.shift - 1}), 'step');
  const bUp = btn('+', tr('Transpose up a semitone (+)'), () => set({shift: state.shift + 1}), 'step');
  const keyLabel = h('button', {type: 'button', class: 'key', title: tr('Back to the original key')}, '…');
  keyLabel.addEventListener('click', () => set({shift: 0}));
  // "Chords only": the staff hidden, the chords over the words; lit while it is on
  // (just "Chords" under 400 px, where there is no room for more: sheet.css)
  const bStaff = btn([h('span', {class: 'full'}, tr('Chords only')), h('span', {class: 'short'}, tr('Chords'))], tr('Show or hide the staff (H)'), () => set({staff: !state.staff}), 'toggle');
  // "Simplify" (piano sheet; the guitar sheet keeps Chords only and has Simplify in ⋯): chord levels — Original/Medium/Easy
  // on voiced sheets, Hard/Medium/Easy on lead sheets with Hard chords; guitar has Medium/Easy kept apart
  const effectiveLevel = () => {
    const lv = levelOf(state);
    if (lv === 'original' && !view.voiced) return 'medium';
    if (lv === 'hard' && !view.hard) return 'medium';
    return lv;
  };
  const simplifyMenu = (anchor) => {
    const top = view.hard ? ['hard', tr('Hard')] : ['original', tr('Original')];
    const cur = effectiveLevel();
    return popupMenu(anchor, [top, ['medium', tr('Medium')], ['easy', tr('Easy')]]
      .filter(([level]) => !(state.guitar && (level === 'original' || level === 'hard'))).map(([level, label]) =>
        ({icon: 'edit', label, checked: cur === level,
          disabled: (level === 'original' && !view.voiced) || (level === 'hard' && !view.hard),
          run: () => set(state.guitar ? {guitarLevel: level === 'medium' ? 'medium' : ''} : {simplify: level})})), 'sheet-menu');
  };
  const bSimple = btn(tr('Simplify'), tr('Simpler chords on the sheet'), () => simplifyMenu(bSimple), 'toggle');
  bSimple.setAttribute('aria-haspopup', 'menu');
  // Jianpu (簡譜, numbered notation, jianpu.js): the staff alone, the digits under the chords above it, or the digits alone; the choice
  // stays for every hymn. On a narrow bar it is in ⋯ (fit(), sheet.css)
  const jianpuMenu = (anchor) => popupMenu(anchor, [['', tr('Staff')], ['both', tr('Staff + Numbered notes')], ['only', tr('Numbered notes')]].map(([mode, label]) =>
    ({icon: 'staff', label, checked: state.staff && state.jianpu === mode, run: () => set({jianpu: mode, staff: true})})), 'sheet-menu');
  const bJianpu = btn(tr('Numbered notes'), tr('Numbered notes (Jianpu): 1–7 melody numbers with the staff or instead of it (J)'), () => jianpuMenu(bJianpu), 'jianpu');
  bJianpu.setAttribute('aria-haspopup', 'menu');
  const bZoomOut = btn(icon('zoomOut'), tr('Smaller (Z)'), () => set({scale: state.scale - 5}), 'icon');
  const bZoomIn = btn(icon('zoomIn'), tr('Bigger (Shift+Z)'), () => set({scale: state.scale + 5}), 'icon');
  // both hands: a piano part made from the chords (piano.js); how the hands play is chosen in the panel at the bottom
  const bHands = btn(tr('Both hands'), tr('A piano part: a left hand made from the chords (B)'), () => set({hands: !state.hands}), 'hands');
  // play the sheet: the hymn page's own Play button does it while the sheet is shown; the sheet alone has this one
  const bPlay = btn(icon('play'), tr('Play the sheet as it is shown, with both hands when they are on (M)'), () => sp.toggle(), 'icon playsheet');
  bPlay.hidden = !full;
  let sp = null;
  // the rest, used less, in the ⋯ menu: chord editing (for players who reharmonize), the original chords, the original
  // key and size, light paper (dark theme), Save MIDI. The sheet alone (for a music stand) keeps its own button.
  const bMore = btn(icon('more'), tr('More'), () => moreMenu(), 'icon sheet-more');
  bMore.setAttribute('aria-haspopup', 'menu');
  bMore.setAttribute('aria-expanded', 'false');
  const lightPaper = () => store.get('sheetPaper', null) === 'light';
  function moreMenu() {
    const items = [];
    // what the bar had no room for (fit(), sheet.css) is here instead: Both hands, then the zoom
    const fit = +bar.dataset.fit || 0;
    if (fit >= 3 && !bHands.hidden) items.push({icon: 'piano', label: tr('Both hands'), checked: !!state.hands, run: () => set({hands: !state.hands})});
    if ((fit >= 5 || bStaff.hidden) && !view.chordsOnly) items.push({icon: 'staff', label: tr('Chords only'), checked: !state.staff, run: () => set({staff: !state.staff})});
    if (fit >= 2 && !view.chordsOnly) items.push({icon: 'staff', label: tr('Numbered notes'), checked: state.staff && !!state.jianpu, run: () => jianpuMenu(bMore)});
    if (fit >= 1) {
      if (state.scale > MIN_SCALE) items.push({icon: 'zoomOut', label: tr('Smaller'), run: () => set({scale: state.scale - 5})});
      if (state.scale < MAX_SCALE) items.push({icon: 'zoomIn', label: tr('Bigger'), run: () => set({scale: state.scale + 5})});
    }
    if (!view.chordsOnly) items.push({icon: 'edit', label: view.editing ? tr('Stop editing chords') : tr('Edit chords'), run: () => setEdit(!view.editing)});
    if ((view.chorale || view.hard) && !view.chordsOnly && !view.editing && (state.guitar || fit >= 5)) items.push({icon: 'edit', label: tr('Simplify chords'), checked: view.hard ? effectiveLevel() !== 'medium' : effectiveLevel() !== 'original', run: () => simplifyMenu(bMore)});
    if (view.hasEdits()) items.push({icon: 'original', label: tr('Original chords'), checked: !!state.original, run: () => set({original: !state.original})});
    if (state.shift || state.scale !== DEFAULT_SCALE) items.push({icon: 'reset', label: tr('Original key and size'), run: () => set({shift: 0, scale: DEFAULT_SCALE})});
    // dark theme only: the sheet on light paper (black on white); remembered like the zoom
    if (isDark()) items.push({icon: 'paper', label: tr('Light paper'), checked: lightPaper(), run: () => { store.set('sheetPaper', lightPaper() ? null : 'light'); paperLook(); }});
    items.push({icon: 'print', label: tr('Print'), run: printSheet});
    if (!view.chordsOnly) items.push({icon: 'download', label: tr('Save MIDI'), run: () => sp.saveMidi()});
    bookColour(popupMenu(bMore, items, 'sheet-menu'));
  }
  // Print: the sheet alone as it is shown (the key, Chords only, Both hands, the edited chords), black on white, laid
  // out for paper (sheet.js); the rest of the page is left out while it prints (html.print-sheet, sheet.css)
  function printSheet() {
    const path = [];
    for (let e = view.root; e && e !== document.body; e = e.parentElement) { e.classList.add('print-path'); path.push(e); }
    document.documentElement.classList.add('print-sheet');
    view.setPrinting(true);
    let over = false;
    appHost.print(view.title.textContent || document.title, () => {
      if (over) return;
      over = true;
      document.documentElement.classList.remove('print-sheet');
      for (const e of path) e.classList.remove('print-path');
      view.setPrinting(false);
    });
  }
  const exit = o.exit
    ? (o.exit.href
      ? h('a', {class: 'tb icon', href: o.exit.href, title: o.exit.title, 'aria-label': o.exit.title}, icon(o.exit.icon))
      : btn(icon(o.exit.icon), o.exit.title, o.exit.run, 'icon exit' + (o.exit.first ? ' exit-first' : '')))
    : null;
  const bSheetOnly = o.sheetOnly
    ? h('a', {class: 'tb icon', href: '#', title: tr('Sheet only, for a music stand'), 'aria-label': tr('Sheet only, for a music stand'),
      onclick: (e) => { e.preventDefault(); o.sheetOnly(sheetParams()); }}, icon('expand'))
    : null;

  const first = o.exit && o.exit.first;
  const bar = h('div', {class: 'sheet-bar', role: 'toolbar', 'aria-label': tr('Sheet music')},
    first ? exit : null,
    h('div', {class: 'seg'}, bPiano, bGuitar),
    bStaff,
    bSimple,
    bJianpu,
    h('div', {class: 'transpose'}, bDown, keyLabel, bUp),
    bHands,
    h('div', {class: 'zoom'}, bZoomOut, bZoomIn),
    h('span', {class: 'grow'}),
    full ? bPlay : null,
    bSheetOnly,
    bMore,
    first ? null : exit);
  // the toolbar and the player's row together (the Android viewer keeps them at the top of the screen)
  const top = h('div', {class: 'sheet-top'}, bar);
  const host = h('div', {class: 'sheet-host'});
  append(pane, [o.title || null, top, o.note || null, host]);

  const view = new SheetView(host);
  // what is put on the page outside the pane (the panels at the bottom, the ⋯ menu) takes the hymn's book colour too
  function bookColour(el) {
    const from = pane.closest('[style*="--gd"]');
    if (!el || !from) return el;
    for (const v of ['--gd', '--gn']) el.style.setProperty(v, from.style.getPropertyValue(v));
    return el;
  }
  // dark theme: dark paper, or light paper if the reader chose it with the paper button
  function paperLook() {
    const light = isDark() && store.get('sheetPaper', null) === 'light';
    view.root.classList.toggle('dark', isDark() && !light);
    view.root.classList.toggle('light-paper', light);
  }
  paperLook();

  function sheetParams() {
    const out = {};
    if (state.guitar !== false) out.v = 'guitar';
    if (!state.staff) out.staff = '0';
    if (state.jianpu) out.j = state.jianpu;
    if (state.shift) out.t = state.shift;
    if (state.scale !== DEFAULT_SCALE) out.z = state.scale;
    if (tunes.length && activeSheetId !== mainSheetId) out.sheet = activeSheetId;   // another tune (a reload, a shared link and the ⤢ button keep it)
    return out;
  }

  // how the hands play: this hymn's own (a change in the panel), else the one the sheet starts with (a sheet of ours
  // that names its piano part), else the default (Flowing)
  function pianoChoice() {
    const own = store.get(SAVED.handsOf, {})[activeSheetId];
    return {choice: own || view.baseHands || PIANO_DEFAULT};
  }
  function keepOwn(choice) {
    if (state.melody) set({melody: false});   // a style chosen while the melody alone was playing: it plays now (Both hands is left as it is)
    const all = store.get(SAVED.handsOf, {});
    if (JSON.stringify(choice) === JSON.stringify(view.baseHands || PIANO_DEFAULT)) delete all[activeSheetId];
    else all[activeSheetId] = choice;
    store.set(SAVED.handsOf, all);
    view.piano = choice;
    view.set({});
  }
  view.piano = pianoChoice().choice;
  view.onSheet = () => { view.piano = pianoChoice().choice; view.strum = strumPick().choice; if (dock) dock.refresh(); };   // the sheet may name its own piano part

  // how the guitar strums on the guitar sheet ({kind, tone}): this hymn's own, else the sheet's own style or the default
  function strumPick() {
    const own = store.get(SAVED.strumOf, {})[activeSheetId];
    return {choice: own || strumOfSheet(view.baseHands)};
  }
  function keepStrum(choice) {
    const all = store.get(SAVED.strumOf, {});
    if (JSON.stringify(choice) === JSON.stringify(strumOfSheet(view.baseHands))) delete all[activeSheetId];
    else all[activeSheetId] = choice;
    store.set(SAVED.strumOf, all);
    view.strum = choice;
    if (sp) sp.refresh();   // nothing on the sheet changes: only what is heard
  }
  view.strum = strumPick().choice;

  // Upper-left tune dropdown in the sheet header (shown only when the hymn has >1 tune; hidden when printing)
  let bTune = null;
  function updateTuneBtn() {
    if (!bTune) return;
    const t = currentTune();
    const lbl = tuneLabel(t);
    bTune.replaceChildren(h('span', {class: 'lbl'}, lbl), h('span', {class: 'caret', 'aria-hidden': 'true'}, '▾'));
    bTune.title = lbl;
  }
  function setTune(nextSheetId) {
    if (!nextSheetId || nextSheetId === activeSheetId) return;
    if (tunes.length && !tunes.some((t) => t.sheet === nextSheetId)) return;
    if (view.editing) setEdit(false);
    activeSheetId = nextSheetId;
    if (sp) sp.newSheet();   // stops what is playing: the tune on the sheet is another one now
    state.shift = 0;   // tunes may be in different keys
    updateTuneBtn();
    view.piano = pianoChoice().choice;
    view.strum = strumPick().choice;
    const shown = view.show(activeSheetId, state, o.lyricsId, activeSheetId === mainSheetId);
    if (o.onTune) shown.then(() => { if (activeSheetId === nextSheetId) o.onTune(nextSheetId, !!view.lyricsShown); });
    if (o.onParams) o.onParams(sheetParams());
    if (dock) dock.refresh();
  }
  if (tunes.length > 1) {
    bTune = h('button', {type: 'button', class: 'sheet-tune-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false'});
    bTune.addEventListener('click', () => {
      bookColour(popupMenu(bTune, tunes.map((t) => ({
        icon: 'note',
        label: tuneLabel(t),
        checked: t.sheet === activeSheetId,
        run: () => setTune(t.sheet),
      })), 'sheet-menu'));
    });
    updateTuneBtn();
    view.setTuneControl(bTune);
  }

  // Unified Bottom Dock: replaces the old top playback bar and bottom Style/Strumming panels with one dock.
  // Shown while the player is open (Play pressed until Close), while Both hands is on (piano sheet with staff),
  // or when hosted inline in the desktop Companion Rail (`dockHost`).
  let dock = null, dockHost = o.dockHost || null, dockActive = o.dockActive !== false;
  // the Jianpu view is up (no staff for a piano part); while the chords are edited the staff is back
  const jianpuOnly = () => state.jianpu === 'only' && !view.editing;
  function syncPanel(openIt = false) {
    const ready = !view.chordsOnly && !view.editing && view.renders > 0;
    const playerOpen = !!(sp && sp.open);
    const wantHands = !state.guitar && state.staff && !jianpuOnly() && state.hands;
    const want = dockActive && ready && (!!dockHost || playerOpen || wantHands);
    if (!want) { if (dock) dock.show('hidden'); return; }
    if (!dock && sp) {
      dock = createSheetDock({
        player: sp,
        getPiano: pianoChoice, setPiano: keepOwn,
        getBaseHands: () => view.baseHands,
        getStrum: strumPick, setStrum: keepStrum,
        getTunes: tunes.length > 1 ? () => ({tunes, active: activeSheetId, label: tuneLabel, select: setTune}) : null,
        isGuitar: () => !!state.guitar,
        hasHands: () => !state.melody,   // a style is playing (not the melody alone)
        setHands: (on) => set({melody: !on}),
        time: () => view.time,
        host: dockHost,
      });
      bookColour(dock.el);
    }
    if (!dock) return;
    if (openIt) dock.show('open');
    else if (dock.mode === 'hidden') dock.show(dockHost && window.matchMedia('(min-width: 1080px)').matches ? 'open' : 'peek');
    else dock.refresh();
  }
  function setDock(cfg = {}) {
    if ('host' in cfg) dockHost = cfg.host || null;
    if ('active' in cfg) dockActive = !!cfg.active;
    if (dock) dock.setHost(dockHost);
    syncPanel();
  }

  // chord editing: only on the piano sheet with the staff shown and the edits in place
  let editor = null;
  function setEdit(on) {
    if (on && view.chordsOnly) return;   // chords over the words only: nothing to edit on a staff
    document.body.classList.remove('bars-away');
    if (on && dock) dock.show('hidden');
    if (on) {
      // a sheet with its four voices is edited at its Medium level: those are the chords that are changed (Original is named from the voices)
      const level = (view.voiced || view.hard) && levelOf({...state, guitar: false}) !== 'medium' ? {simplify: 'medium'} : {};   // (the piano's level: editing leaves the guitar sheet)
      if (level.simplify) levelForced = true;
      Object.assign(state, {guitar: false, staff: true, original: false}, level);
      if (!editor) {
        editor = createEditor(view, {onclose: () => setEdit(false)});
        bookColour(editor.el);
      }
      view.setEditing(true, {guitar: false, staff: true, original: false, ...level});
      editor.open();
    } else {
      if (editor) editor.close();
      view.setEditing(false);
    }
    keep();
    updateBar();
    if (o.onedit) o.onedit(on);
  }

  function set(changes) {
    if (view.editing && (changes.guitar || changes.staff === false || changes.original || changes.jianpu || ('simplify' in changes && (view.voiced || view.hard) && levelOf(changes) !== 'medium'))) setEdit(false);
    const handsOn = changes.hands === true && !state.hands;
    if ('simplify' in changes) levelForced = false;   // the reader chose a level
    Object.assign(state, changes);
    state.shift = Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, state.shift));
    state.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, state.scale));
    keep();
    view.set(state);
    updateBar();
    if (handsOn) syncPanel(true);
    if (o.onParams) o.onParams(sheetParams());
  }

  function updateBar(info = view.info, started = false) {
    bPiano.setAttribute('aria-pressed', String(!state.guitar));
    bGuitar.setAttribute('aria-pressed', String(state.guitar));
    bStaff.setAttribute('aria-pressed', String(!state.staff));
    // a Chorale sheet or a lead sheet with Hard chords has Simplify here on the piano sheet, and Chords only is in ⋯; any other has Chords only
    const hasLevels = !!(view.chorale || view.hard);
    const simple = hasLevels && !view.chordsOnly;
    bStaff.hidden = !!view.chordsOnly || (simple && !state.guitar);
    bSimple.hidden = !simple || state.guitar;
    bSimple.setAttribute('aria-pressed', String(view.hard ? effectiveLevel() !== 'medium' : effectiveLevel() !== 'original'));
    bPlay.hidden = !full || !!view.chordsOnly;   // a sheet of chords over the words has no notes to play
    if (sp) {
      bPlay.replaceChildren(icon(sp.playing ? 'pause' : 'play'));
      bPlay.setAttribute('aria-pressed', String(sp.playing));
      sp.available(!view.chordsOnly);
    }
    bHands.hidden = !!view.chordsOnly || state.guitar || !state.staff || jianpuOnly();   // a piano part needs the piano sheet's staff
    bJianpu.hidden = !!view.chordsOnly;   // a sheet of chords over the words has no melody
    bJianpu.setAttribute('aria-pressed', String(state.staff && !!state.jianpu));
    bHands.setAttribute('aria-pressed', String(!!state.hands));
    bMore.classList.toggle('dot', !!state.original || (effectiveLevel() !== (state.guitar ? 'easy' : 'medium') && hasLevels));   // not the sheet's usual chords: a mark on ⋯, where to turn it off
    bDown.disabled = state.shift <= -MAX_SHIFT;
    bUp.disabled = state.shift >= MAX_SHIFT;
    bZoomOut.disabled = state.scale <= MIN_SCALE;
    bZoomIn.disabled = state.scale >= MAX_SCALE;
    keyLabel.textContent = info.tonic ? info.tonic + (state.shift ? ' (' + (state.shift > 0 ? '+' : '') + state.shift + ')' : '') : '…';
    keyLabel.title = !state.shift ? tr('Original key') : state.shift > 0
      ? tn('Transposed up {0} semitone · click for the original key', 'Transposed up {0} semitones · click for the original key', state.shift)
      : tn('Transposed down {0} semitone · click for the original key', 'Transposed down {0} semitones · click for the original key', -state.shift);
    keyLabel.disabled = !state.shift;
    syncPanel(started);
    onplay();
    fit();   // the key's label and the buttons shown change the width the bar needs
  }
  // One row at any width: give up a little at a time until the bar fits (the steps are in sheet.css, "data-fit"):
  // the zoom buttons, the words of Piano | Guitar, Both hands, the narrowest buttons, Chords only; the menu takes over what is dropped
  function fit() {
    if (!bar.clientWidth) return;   // not shown (a tab that is not open): the observer calls this again when it is
    for (let level = 0; level <= 5; level++) {
      bar.dataset.fit = String(level);
      if (bar.scrollWidth <= bar.clientWidth) return;
    }
    bar.dataset.fit = '6';
  }
  const barObserver = new ResizeObserver(fit);
  barObserver.observe(bar);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
  sp = createSheetPlayer(view, {
    tune: o.tune || null, store, stopTune,
    onchange: (i) => updateBar(view.info, !!(i && i.started)),
    onprogress: (barNo, total) => { if (dock) dock.setProgress(barNo, total); },
  });
  view.onsound = () => sp.refresh();
  view.onchange = (st, info) => updateBar(info);
  view.onedited = () => { updateBar(); if (editor) editor.refresh(); };
  updateBar();
  const opened = view.show(activeSheetId, state, o.lyricsId, activeSheetId === mainSheetId);
  if (o.onTune && tunes.length && activeSheetId !== mainSheetId) opened.then(() => o.onTune(activeSheetId, !!view.lyricsShown));

  const onTheme = paperLook;
  themeListeners.add(onTheme);
  const stopHiding = hideBarsOnScroll(pane);
  const stopPinch = o.pinch ? pinchToZoom(host, () => state.scale, (scale) => set({scale})) : () => {};
  return {
    set, state,
    setEdit,
    setDock,
    setTune,
    get activeSheetId() { return activeSheetId; },
    get editing() { return !!view.editing; },
    togglePlay: () => sp.toggle(),
    get playing() { return !!(sp && sp.playing); },
    // a sheet with notes on it, drawn: its music can be played
    get playable() { return view.renders > 0 && !view.chordsOnly; },
    get chordsOnly() { return !!view.chordsOnly; },
    get failed() { return !!view.failed; },
    destroy() {
      sp.destroy(); if (editor) editor.destroy(); if (dock) dock.destroy(); view.destroy(); themeListeners.delete(onTheme);
      stopHiding(); stopPinch(); barObserver.disconnect();
    },
  };
}

// phones, tablets (any touch screen, however big) and short screens: the bars slide away while scrolling down the
// sheet (more room for the music). Scrolling up does not bring them back (small moves to fit the music would keep
// uncovering them): a tap on the sheet does, or reaching the top of the page. Not while editing chords.
const smallScreen = window.matchMedia('(max-width: 1079px), (max-height: 600px), (pointer: coarse)');
function hideBarsOnScroll(pane) {
  const body = document.body;
  const usable = () => smallScreen.matches && pane.offsetParent !== null && !body.classList.contains('editing-chords') && !body.classList.contains('piano-open') && !body.classList.contains('sheet-playing');
  const away = (on) => {
    body.classList.toggle('bars-away', on);
    if (on && !store.get('barsHintShown', false)) { store.set('barsHintShown', true); toast(tr('Tap the sheet to show the toolbar')); }
  };
  let lastY = window.scrollY;
  const onScroll = () => {
    const y = window.scrollY;
    if (y <= 40) { body.classList.remove('bars-away'); lastY = y; return; }
    if (y < lastY) { lastY = y; return; }
    if (y - lastY < 8) return;
    lastY = y;
    if (usable() && !body.classList.contains('bars-away')) away(true);
  };
  const onTap = () => {
    if (!usable()) return;
    if (body.classList.contains('bars-away')) away(false);
    else if (window.scrollY > 40) away(true);
  };
  const host = pane.querySelector('.sheet-host');
  window.addEventListener('scroll', onScroll, {passive: true});
  host.addEventListener('click', onTap);
  return () => { window.removeEventListener('scroll', onScroll); host.removeEventListener('click', onTap); body.classList.remove('bars-away'); };
}

// two fingers apart or together: the sheet is drawn again at the new size, so the music reflows instead of running off
// the screen (where the page itself cannot be zoomed: the Android viewer)
function pinchToZoom(el, getScale, setScale) {
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  let pinch = null;
  const start = (e) => { if (e.touches.length === 2) pinch = {d: dist(e.touches), s: getScale(), f: 1}; };
  const move = (e) => {
    if (!pinch || e.touches.length !== 2) return;
    pinch.f = dist(e.touches) / pinch.d;
    el.style.transformOrigin = 'center top';
    el.style.transform = 'scale(' + pinch.f + ')';   // a preview while the fingers move
    e.preventDefault();
  };
  const end = (e) => {
    if (!pinch || e.touches.length >= 2) return;
    el.style.transform = '';
    const scale = Math.round(pinch.s * pinch.f / 5) * 5;
    pinch = null;
    if (scale !== getScale()) setScale(scale);
  };
  el.addEventListener('touchstart', start, {passive: true});
  el.addEventListener('touchmove', move, {passive: false});
  el.addEventListener('touchend', end);
  el.addEventListener('touchcancel', end);
  return () => {
    el.removeEventListener('touchstart', start); el.removeEventListener('touchmove', move);
    el.removeEventListener('touchend', end); el.removeEventListener('touchcancel', end);
  };
}

// the keys of the sheet (a computer, or a tablet with a keyboard)
export function sheetKeys(getSheet) {
  const with_ = (fn) => () => { const s = getSheet(); if (s) fn(s); };
  return {
    p: with_((s) => s.set({guitar: false})),
    g: with_((s) => s.set({guitar: true})),
    h: with_((s) => s.set({staff: !s.state.staff})),
    j: with_((s) => { if (!s.chordsOnly) s.set({jianpu: JIANPU[(JIANPU.indexOf(s.state.jianpu) + 1) % 3], staff: true}); }),
    b: with_((s) => { if (!s.state.guitar) s.set({hands: !s.state.hands}); }),
    m: with_((s) => s.togglePlay()),
    e: with_((s) => s.setEdit(!document.body.classList.contains('editing-chords'))),
    o: with_((s) => s.set({original: !s.state.original})),
    '+': with_((s) => s.set({shift: s.state.shift + 1})),
    '=': with_((s) => s.set({shift: s.state.shift + 1})),
    '-': with_((s) => s.set({shift: s.state.shift - 1})),
    '0': with_((s) => s.set({shift: 0})),
    z: with_((s) => s.set({scale: s.state.scale - 5})),
    Z: with_((s) => s.set({scale: s.state.scale + 5})),
  };
}
