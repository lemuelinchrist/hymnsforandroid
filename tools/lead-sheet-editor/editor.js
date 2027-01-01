// Lead sheet editor: the page. The sheet is a list of notes (README.md: leadsheet.json); what follows from them (bars,
// ties, beams, accidentals, the left hand the chords give) is worked out in music.js each time the sheet is drawn with
// Verovio. Every change goes through edit(): an undo step, a redraw, a save into the file.
(function () {
  'use strict';
  var M = window.LeadSheet, S = window.LeadSound;
  var $ = function (id) { return document.getElementById(id); };
  var tk = null, sheet = null, rev = '', song = '', hintStart = null;
  var sel = 0, anchor = 0;      // the chosen note, and the other end when several are chosen
  var hand = 'n', head = -1;    // 'n' the melody, 'v' voice 2 (layer 2), 'l' a written-out left hand; the chosen note of a left-hand chord (-1: all)
  var scope = 'song', scopeFor = -1;
  var undo = [], redo = [], dirty = false, saving = false, saveTimer = null, changed = {};
  var lh = null, rh = null, leadMei = '', pianoMei = '', sentPiano = null, drawnBars = [];
  var rec = '', isDraft = false, inApp = false;   // the recording that is played ('' the one in the song's folder); whether the song has a draft here, a sheet in the app
  var ceUi = null, clip = null, toastTimer = null, opening = '', toldPattern = false, heardIdx = -1;
  var prefs = {counts: true, left: true, keys: true, zoom: 1, metro: false, loop: false, speed: 1, mel: true, acc: true, tone: 'piano', follow: true, theme: ''};
  try { var saved = JSON.parse(localStorage.getItem('leadSheetEditor') || '{}'); Object.keys(prefs).forEach(function (k) { if (typeof saved[k] === typeof prefs[k]) prefs[k] = saved[k]; }); } catch (e) {}
  function keep() { try { localStorage.setItem('leadSheetEditor', JSON.stringify(prefs)); } catch (e) {} }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function copy(x) { return JSON.parse(JSON.stringify(x)); }

  // ---- what is chosen
  function list() { return hand === 'l' && sheet.left ? sheet.left : hand === 'v' && sheet.voice2 ? sheet.voice2 : sheet.notes; }
  function lo() { return Math.min(sel, anchor); }
  function hi() { return Math.max(sel, anchor); }
  function chosen() { return list().slice(lo(), hi() + 1); }
  function timeOf(i, events) { var t = 0; for (var k = 0; k < i && k < events.length; k++) t += M.len(events[k]); return t; }
  function indexAt(events, t) { var s = 0; for (var k = 0; k < events.length; k++) { s += M.len(events[k]); if (t < s) return k; } return events.length - 1; }
  function selTime() { return timeOf(lo(), list()); }
  function place(t) {   // where a time is: {bar (from 1), start and end of that bar, beat as text}
    var bar = M.barLen(sheet), off = M.gridOff(sheet), g = t + off, b = Math.floor(g / bar), inBar = g - b * bar, beat = M.beatLen(sheet);
    var rem = inBar % beat, txt = (Math.floor(inBar / beat) + 1) + (rem === 0 ? '' : beat === 4 ? (rem === 2 ? '&' : rem === 1 ? 'e' : 'a') : '+');
    return {bar: b + 1, start: Math.max(0, b * bar - off), end: (b + 1) * bar - off, beat: txt};
  }
  function verseCount() { var nv = 1; sheet.notes.forEach(function (n) { if (n.w && n.w.length > nv) nv = n.w.length; }); return nv; }
  function eventName(n, i) {
    if (M.isRest(n)) return n.hide ? 'Rest (hidden)' : 'Rest';
    var s = M.pitchesOf(n).map(function (p) { return M.noteName(sheet, p, hand === 'n' && n.e); }).join(' + ');
    if (hand === 'n' && rh && rh[i]) s += ' (with ' + rh[i].map(function (p) { return M.noteName(sheet, p); }).reverse().join(', ') + ')';
    return s;
  }
  function durName(d) { for (var i = 0; i < M.DUR_BUTTONS.length; i++) if (M.DUR_BUTTONS[i][0] === d) return M.DUR_BUTTONS[i][1].toLowerCase(); return d / 2 + ' eighths'; }
  function toast(text) {
    var t = $('toast'); t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 4200);
  }

  // ---- drawing
  function patternLabel(a) { return a && M.parsePattern(a.pat).length ? M.styleName(sheet, a) : 'no left hand'; }
  function render() {
    if (!tk || !sheet) return;
    $('heading').textContent = sheet.title || '';
    lh = M.leftHand(sheet); rh = M.rightHand(sheet);
    if (hand === 'l' && !(lh && lh.written)) { hand = 'n'; head = -1; }
    if (hand === 'v' && !(sheet.voice2 && sheet.voice2.length)) { hand = 'n'; head = -1; }
    sel = clamp(sel, 0, Math.max(0, list().length - 1)); anchor = clamp(anchor, 0, Math.max(0, list().length - 1));
    var piano = !!(lh || rh), show = piano && prefs.left, left = lh ? lh.events : null;   // the piano part: either hand has more than the lead sheet
    var pedal = !!(lh && !lh.written && ((sheet.acc && sheet.acc.pedal) || sheet.notes.some(function (n) { return n.lh && n.lh.pedal; })));
    var marks = show && lh ? lh.marks.filter(function (m, i) { return i > 0 || !m.song; }).map(function (m) { return {t: m.t, text: patternLabel(m.a)}; }) : [];
    leadMei = M.toMei(sheet);
    pianoMei = piano ? M.toMei(sheet, {left: left, right: rh, pedal: pedal}) : '';
    var shown = show ? M.toMei(sheet, {left: left, right: rh, pedal: pedal, marks: marks, flags: true, countLine: prefs.counts && !!lh}) : M.hasEndings(sheet) ? M.toMei(sheet, {flags: true}) : leadMei;
    drawnBars = M.layout(sheet, sheet.notes, 'n', show && lh ? Math.max(M.total(sheet.notes), M.total(lh.events)) : 0);
    var width = $('music').clientWidth || 800, scale = Math.round(clamp(Math.round(width / 18), 40, 64) * prefs.zoom);
    tk.setOptions({pageWidth: Math.round(width * 100 / scale), pageHeight: 60000, adjustPageHeight: true, scale: scale, breaks: 'auto',
      header: 'none', footer: 'none', pageMarginLeft: 20, pageMarginRight: 20, pageMarginTop: 30, pageMarginBottom: prefs.counts ? 70 : 10,
      lyricSize: 4.5, lyricWordSpace: 3, spacingStaff: 10, spacingSystem: prefs.counts || (show && lh) ? 18 : 14});
    try {
      tk.loadData(shown);
      var html = ''; for (var p = 1; p <= tk.getPageCount(); p++) html += tk.renderToSVG(p);
      $('music').innerHTML = html;
      drawHits(); if (prefs.counts) drawCounts();
    } catch (e) { $('music').textContent = 'Could not draw the sheet: ' + e; return; }
    document.body.classList.toggle('lh-written', !!(lh && lh.written));
    document.body.classList.toggle('hand-l', hand === 'l'); document.body.classList.toggle('hand-v', hand === 'v'); document.body.classList.toggle('hand-n', hand === 'n');
    $('pianoMei').disabled = !piano; $('lhshow').disabled = !piano; $('lhshow').classList.toggle('on', show);
    $('playCh').textContent = piano ? 'Piano part' : 'Chords';
    mark();
  }
  function drawHits() {
    var ns = 'http://www.w3.org/2000/svg';
    // a generous, invisible target round every note, rest and chord symbol: the drawn glyphs alone are small to hit
    document.querySelectorAll('#music g.note, #music g.rest, #music g.chord').forEach(function (g) {
      var nh = g.querySelector('.notehead') || g, box, st = g.querySelector('.stem');
      try { box = nh.getBBox(); if (st) { var sb = st.getBBox(); box = {x: box.x, y: Math.min(box.y, sb.y), width: box.width, height: Math.max(box.y + box.height, sb.y + sb.height) - Math.min(box.y, sb.y)}; } } catch (e) { return; }
      var padX = g.classList.contains('chord') ? 60 : 110, padY = g.classList.contains('chord') ? 60 : 140, r = document.createElementNS(ns, 'rect');
      r.setAttribute('class', 'hit'); r.setAttribute('x', String(Math.round(box.x - padX))); r.setAttribute('y', String(Math.round(box.y - padY)));
      r.setAttribute('width', String(Math.round(box.width + 2 * padX))); r.setAttribute('height', String(Math.round(box.height + 2 * padY)));
      g.appendChild(r);
    });
  }
  // "1 & 2 &" under the melody: under the words, or under the upper staff
  function drawCounts() {
    var piecesOf = {}, beat = sheet.time[1] === 8 && sheet.time[0] % 3 === 0 ? 6 : Math.max(2, Math.round(16 / sheet.time[1]));
    drawnBars.forEach(function (b) { b.items.forEach(function (it) { if (it.idx >= 0) (piecesOf[it.idx] = piecesOf[it.idx] || []).push(it.id); }); });
    var ns = 'http://www.w3.org/2000/svg', maxY = 0;
    document.querySelectorAll('#music g.system').forEach(function (sys) {
      var vy = 0, line = 0;
      sys.querySelectorAll('g.verse[id^="cv"] text').forEach(function (t) { line = Math.max(line, +t.getAttribute('y') || 0); });   // the line kept free for it
      if (line) { sys.dataset.countY = String(line); return; }
      sys.querySelectorAll('g.verse text').forEach(function (t) { vy = Math.max(vy, +t.getAttribute('y') || 0); });
      if (!vy) sys.querySelectorAll('g.measure').forEach(function (m) {
        var st = m.querySelector('g.staff'); if (!st) return;
        Array.prototype.forEach.call(st.children, function (p) {
          if (p.tagName.toLowerCase() !== 'path') return;
          var mm = /M\d+\s+(\d+)/.exec(p.getAttribute('d') || ''); if (mm) vy = Math.max(vy, +mm[1] + 250);
        });
      });
      var cy = (vy || 2400) + 420;
      sys.dataset.countY = String(cy); if (cy > maxY) maxY = cy;
    });
    document.querySelectorAll('#music svg.definition-scale').forEach(function (inner) {
      inner.setAttribute('overflow', 'visible');
      var vb = (inner.getAttribute('viewBox') || '').split(/\s+/).map(Number);
      if (vb.length === 4 && maxY + 250 > vb[3]) inner.setAttribute('viewBox', vb[0] + ' ' + vb[1] + ' ' + vb[2] + ' ' + (maxY + 250));
    });
    drawnBars.forEach(function (b) {
      b.items.forEach(function (it) {
        var el = document.getElementById(it.id); if (!el) return;
        var sys = el.closest('g.system'), mEl = el.closest('g.measure'); if (!sys || !mEl) return;
        var nh = el.querySelector('.notehead') || el, box;
        try { box = nh.getBBox(); } catch (e) { return; }
        var held = it.rest || piecesOf[it.idx][0] !== it.id || M.tied(sheet.notes, it.idx);
        var t = document.createElementNS(ns, 'text');
        t.setAttribute('class', 'count' + (held ? ' held' : ''));
        t.setAttribute('x', String(Math.round(box.x + box.width / 2)));
        t.setAttribute('y', sys.dataset.countY);
        t.textContent = M.countLabel(it.pos, it.v, beat, held);
        mEl.appendChild(t);
      });
    });
  }
  // the drawn elements of an event (a long note is several tied ones), and of one note of a left-hand chord
  function els(h, i) {
    return Array.prototype.filter.call(document.querySelectorAll('#music [id="' + h + i + '"], #music [id^="' + h + i + '_"]'), function (e) { return !/k\d+$/.test(e.id); });
  }
  function headEls(i, k) { return Array.prototype.slice.call(document.querySelectorAll('#music [id="l' + i + 'k' + k + '"], #music [id^="l' + i + '_"][id$="k' + k + '"]')); }
  function mark() {
    document.querySelectorAll('#music .sel, #music .selsoft, #music .changed, #music .noted').forEach(function (e) { e.classList.remove('sel', 'selsoft', 'changed', 'noted'); });
    sheet.notes.forEach(function (n, i) {
      if (n.c) els('n', i).forEach(function (e) { e.classList.add('noted'); });
      if (changed[i]) els('n', i).forEach(function (e) { e.classList.add('changed'); });
    });
    var one = lo() === hi() && hand === 'l' && head >= 0 && M.pitchesOf(list()[sel] || {}).length > 1;
    for (var i = lo(); i <= hi(); i++) els(hand, i).forEach(function (e) { e.classList.add(one ? 'selsoft' : 'sel'); });
    if (one) headEls(sel, head).forEach(function (e) { e.classList.add('sel'); });
    panel(); keyboard();
  }
  function reveal(e) { if (e && e.scrollIntoView) e.scrollIntoView({block: 'nearest', inline: 'nearest'}); }
  function select(i, o) {
    o = o || {};
    sel = clamp(i, 0, Math.max(0, list().length - 1));
    if (!o.extend) anchor = sel;
    if (!o.keepHead) head = -1;
    mark(); reveal(els(hand, sel)[0]);
    if (!o.quiet) beep(list()[sel]);
  }
  function setHand(h) { hand = h; head = -1; document.body.classList.toggle('hand-l', h === 'l'); document.body.classList.toggle('hand-v', h === 'v'); document.body.classList.toggle('hand-n', h === 'n'); }
  // ---- the side panel
  function keyList() {   // the chords of the key in the order of their numbers: I ii iii IV V vi V7
    var k = M.keyChords(sheet);
    return sheet.mode === 'minor' ? k : [k[0], k[1], k[2], k[3], k[4], k[6], k[5]];
  }
  function panel() {
    var a = list(), n = a[sel];
    $('noteTitle').textContent = hand === 'l' ? 'Left hand' : hand === 'v' ? 'Voice 2' : 'Chosen note';
    if (!n) { $('what').textContent = 'Click a note'; lhPanel(); rhPanel(); recPanel(); return; }
    var pl = place(timeOf(sel, a)), many = hi() - lo() + 1;
    $('what').innerHTML = (many > 1 ? many + ' notes chosen' : M.esc(eventName(n, sel)) + ', ' + durName(n.d)) +
      '<small>bar ' + pl.bar + ', beat ' + pl.beat + ' · ' + (hand === 'l' ? 'left hand ' : hand === 'v' ? 'voice 2 ' : 'note ') + (sel + 1) + ' of ' + a.length + '</small>';
    $('where').textContent = 'Bar ' + pl.bar + ' · beat ' + pl.beat;
    if (hand === 'v') {
      var box2 = $('verses');
      if (box2.children.length !== 1 || box2.dataset.forHand !== 'v') {
        box2.innerHTML = '<div class="row"><label>Voice 2</label><input type="text" data-verse="0" autocomplete="off"></div>';
        box2.dataset.forHand = 'v';
      }
      var inp2 = box2.querySelector('input');
      if (inp2) {
        var val2 = (n.w && n.w[0]) || '';
        if (document.activeElement !== inp2 || inp2.dataset.for !== String(sel)) inp2.value = val2;
        inp2.dataset.for = String(sel); inp2.disabled = n.p == null;
      }
    }
    if (hand === 'n') {
      var nv = verseCount(), box = $('verses');
      if (box.children.length !== nv || box.dataset.forHand !== 'n') {
        box.innerHTML = ''; box.dataset.forHand = 'n';
        for (var v = 0; v < nv; v++) {
          var row = document.createElement('div'); row.className = 'row';
          row.innerHTML = '<label>' + (nv > 1 ? 'Verse ' + (v + 1) : 'Word') + '</label><input type="text" data-verse="' + v + '" autocomplete="off">';
          if (v === 0) {   // move the word, as the chord row moves the chord
            var seg = document.createElement('span'); seg.className = 'seg';
            seg.innerHTML = '<button type="button" data-act="wordleft" title="Move the word to the note before: the words in the way move on (Alt Shift ← or &lt;)">←</button>' +
              '<button type="button" data-act="wordright" title="Move the word to the next note: the words in the way move on (Alt Shift → or &gt;)">→</button>';
            seg.querySelectorAll('button').forEach(function (bt) { bt.onclick = function () { act(bt.dataset.act); bt.blur(); }; });
            row.appendChild(seg);
          }
          box.appendChild(row);
        }
      }
      box.querySelectorAll('input').forEach(function (inp) {
        var vi = +inp.dataset.verse, val = (n.w && n.w[vi]) || '';
        if (document.activeElement !== inp || inp.dataset.for !== String(sel)) inp.value = val;
        inp.dataset.for = String(sel); inp.disabled = n.p == null;
      });
      if (document.activeElement !== $('chord')) $('chord').value = n.ch || '';
      var cur = n.ch || '', p = M.splitChord(cur) || {root: '', acc: '', quality: '', bass: '', bassAcc: ''};
      var kc = keyList(), kKey = kc.join(',');
      if (ceUi.lastKey !== kKey) {
        ceUi.lastKey = kKey; $('ceKey').innerHTML = '<span class="ce-lbl">In key</span>';
        ceUi.keyBtns = kc.map(function (c, i) {
          var b = document.createElement('button'); b.type = 'button'; b.className = 'note'; b.innerHTML = '<sup>' + (i + 1) + '</sup>' + M.esc(c);
          b.onclick = function () { var m = sheet.notes[sel]; setChordText(m && m.ch === c ? '' : c); b.blur(); }; $('ceKey').appendChild(b); return [c, b];
        });
      }
      var fit = M.chordFit(sheet, sel, kc);
      ceUi.keyBtns.forEach(function (kb, i) {
        kb[1].classList.toggle('on', cur === kb[0]);
        kb[1].classList.toggle('fit', fit[i] >= 0.5); kb[1].classList.toggle('half', fit[i] >= 0.5 && fit[i] < 0.8);
        kb[1].title = fit[i] >= 0.5 ? 'Holds ' + Math.round(fit[i] * 100) + '% of the melody from here to the next chord' : '';
      });
      M.ROOTS.forEach(function (r, i) {
        ceUi.rootBtns[i].classList.toggle('on', p.root === r);
        ceUi.bassBtns[i].classList.toggle('on', p.bass === r);
        ceUi.bassBtns[i].disabled = !p.root;
      });
      ceUi.flat.classList.toggle('on', p.acc === 'b'); ceUi.sharp.classList.toggle('on', p.acc === '#');
      ceUi.flat.disabled = ceUi.sharp.disabled = !p.root;
      ceUi.qualBtns.forEach(function (qb) { qb[1].classList.toggle('on', !!p.root && p.quality === qb[0]); qb[1].disabled = !p.root; });
      ceUi.bassNone.classList.toggle('on', !!p.root && !p.bass); ceUi.bassNone.disabled = !p.root;
      ceUi.bassFlat.classList.toggle('on', p.bassAcc === 'b'); ceUi.bassSharp.classList.toggle('on', p.bassAcc === '#');
      ceUi.bassFlat.disabled = ceUi.bassSharp.disabled = !p.bass;
      $('chordClear').disabled = !cur;
      var firstCh = -1, lastCh = -1;
      for (var ci = lo(); ci <= hi(); ci++) if (sheet.notes[ci] && sheet.notes[ci].ch) { if (firstCh < 0) firstCh = ci; lastCh = ci; }
      document.querySelectorAll('button[data-act="chordleft"]').forEach(function (b) { b.disabled = firstCh <= 0; });
      document.querySelectorAll('button[data-act="chordright"]').forEach(function (b) { b.disabled = lastCh < 0 || lastCh >= sheet.notes.length - 1; });
      var wl = canShiftWord(-1), wr = canShiftWord(1);
      document.querySelectorAll('button[data-act="wordleft"]').forEach(function (b) { b.disabled = !wl; });
      document.querySelectorAll('button[data-act="wordright"]').forEach(function (b) { b.disabled = !wr; });
      if (document.activeElement !== $('mark')) $('mark').value = n.mark || '';
      var ending = M.endings(sheet, 1e4)[place(selTime()).bar - 1], begins = ending && ending.first ? ending.kind : '';
      $('endLoop').classList.toggle('on', begins === 'loop'); $('endStop').classList.toggle('on', begins === 'end');
      if (document.activeElement !== $('noteTempo')) $('noteTempo').value = n.bpm || '';
      $('markLeft').disabled = !(n.mark || n.bpm) || sel <= 0; $('markRight').disabled = !(n.mark || n.bpm) || sel >= sheet.notes.length - 1;
      if (document.activeElement !== $('comment')) $('comment').value = n.c || '';
    }
    document.querySelectorAll('#durs button').forEach(function (bt) { bt.classList.toggle('on', many === 1 && +bt.dataset.d === n.d); });
    var cl = $('comments'); cl.innerHTML = '';
    sheet.notes.forEach(function (m, i) {
      if (!m.c) return;
      var d = document.createElement('div'); d.innerHTML = '<b>Note ' + (i + 1) + ' (' + M.esc((m.w && m.w[0]) || M.noteName(sheet, m.p, m.e)) + ')</b> ' + M.esc(m.c);
      d.onclick = function () { setHand('n'); select(i); }; cl.appendChild(d);
    });
    lhPanel(); rhPanel(); recPanel();
  }

  // ---- the app's presets (matching tools/web/src/piano.js PRESETS: left + right hand together)
  var PRESETS = [
    {id: 'plain', name: 'Plain', lh: ['strike', 'hymn', 'half'], add: 0},
    {id: 'chorale', name: 'Chorale', lh: ['dynamic', 'chorale', 'half'], add: 1, on: 'beat'},
    {id: 'flowing', name: 'Flowing', lh: ['dynamic', 'adaptive', '8'], add: 1},
    {id: 'lively', name: 'Lively', lh: ['dynamic', 'pulse', '8'], add: 1},
    {id: 'walking', name: 'Walking', lh: ['dynamic', 'walking', '4'], add: 1},
    {id: 'guitar', name: 'Guitar', lh: ['guitar', 'folk', '8'], add: 0, anyKind: true}
  ];
  var STYLE_FLAGS = ['shortPat', 'fillPat', 'latePat', 'bassRing', 'chordPedal', 'adaptive', 'roll', 'smooth', 'passing', 'guitar', 'pick', 'settle', 'vary', 'moods', 'groove', 'feather', 'bouncy'];
  function presetEntry(p) {
    var st = M.styles(sheet), fam = st.filter(function (x) { return x.id === p.lh[0]; })[0];
    if (!fam) return null;
    var kind = fam.kinds.filter(function (k) { return k.id === p.lh[1]; })[0] || fam.kinds[0];
    var r = kind.rhythms.filter(function (x) { return x.id === p.lh[2]; })[0] || kind.rhythms.filter(function (x) { return x.id === '8'; })[0] || kind.rhythms[0];
    return {fam: fam, kind: kind, r: r};
  }
  function activePreset() {
    if (!sheet || (lh && lh.written)) return null;
    var cur = sheet.acc; if (!cur || !M.parsePattern(cur.pat).length) return null;
    var f = M.findStyle(sheet, cur); if (!f) return null;
    var st = M.styles(sheet), fam = st[f.family], kind = fam.kinds[f.kind], r = kind.rhythms[f.rhythm];
    var rhi = sheet.rh || {add: 0}, add = rhi.add | 0, on = rhi.on || 'chord';
    if (add > 1 || cur.pedal || cur.low !== r.low) return null;
    for (var i = 0; i < PRESETS.length; i++) {
      var p = PRESETS[i], e = presetEntry(p);
      if (!e || e.fam.id !== fam.id) continue;
      if (!p.anyKind && (e.kind.id !== kind.id || e.r.id !== r.id)) continue;
      if (add === 0 || on === (p.on || 'chord')) return p;
    }
    return null;
  }
  function applyPreset(p, shuffle) {
    var e = presetEntry(p); if (!e) return;
    var cur = sheet.acc || {}, a = {pat: e.r.pat, rate: e.r.rate, low: e.r.low, style: e.fam.id + '/' + e.kind.id};
    STYLE_FLAGS.forEach(function (k) { if (e.r[k] != null) a[k] = e.r[k]; });
    if (e.r.passing && (cur.walk || cur.passing === 2)) { a.walk = true; a.passing = 2; }
    if (shuffle && (e.r.vary || e.r.moods)) a.seed = 1 + Math.floor(Math.random() * 99999);
    edit(function () {
      delete sheet.left;
      sheet.acc = a;
      if (p.add) sheet.rh = {add: p.add, on: p.on || 'chord'}; else delete sheet.rh;
    });
    if (!prefs.left) { prefs.left = true; keep(); render(); }
    audition();
  }
  function presetPanel() {
    var box = $('presets'); if (!box || !sheet) return;
    var curP = activePreset(), curAcc = sheet.acc || {};
    var stTxt = curP ? '· ' + curP.name + (curAcc.seed && (curAcc.vary || curAcc.moods) ? ' (shuffled)' : '') : '';
    $('presetState').textContent = stTxt;
    box.innerHTML = '';
    PRESETS.forEach(function (p) {
      var e = presetEntry(p), on = curP && curP.id === p.id;
      var varies = !!(e && (e.r.vary || e.r.moods));
      if (varies) {
        var wrap = document.createElement('span'); wrap.className = 'split-chip' + (on ? ' on' : '');
        var main = document.createElement('button'); main.type = 'button'; main.textContent = p.name; main.title = e.kind.hint || '';
        main.onclick = function () { applyPreset(p, false); };
        var side = document.createElement('button'); side.type = 'button'; side.textContent = '↻'; side.title = 'Shuffle ' + p.name + ' phrasing';
        side.onclick = function () { applyPreset(p, true); };
        wrap.appendChild(main); wrap.appendChild(side); box.appendChild(wrap);
      } else {
        var b = document.createElement('button'); b.type = 'button'; b.textContent = p.name; b.className = on ? 'on' : '';
        b.title = e && e.kind.hint ? e.kind.hint : '';
        b.onclick = function () { applyPreset(p, false); };
        box.appendChild(b);
      }
    });
  }

  // ---- the right hand's panel: notes of the chord under the melody
  var RH_ON = {chord: 'where a chord starts', beat: 'on the beat', long: 'on long notes', all: 'on every note'};
  function rhPanel() {
    if (!sheet) return;
    var r = sheet.rh || {add: 0}, add = r.add | 0, on = r.on || 'chord';
    document.querySelectorAll('#rhAdd button').forEach(function (b) { b.classList.toggle('on', +b.dataset.add === add); });
    document.querySelectorAll('#rhOn button').forEach(function (b) { b.classList.toggle('on', b.dataset.on === on); });
    $('rhOn').style.display = add ? '' : 'none';
    $('rhState').textContent = add ? '· ' + (add === 1 ? 'two' : 'three') + ' notes ' + RH_ON[on] : '';
    $('rhHandRow').style.display = hand === 'n' && chosen().some(function (n) { return Array.isArray(n.h); }) ? '' : 'none';
  }
  function setRight(add, on) {
    edit(function () { if (add) sheet.rh = {add: add, on: on || (sheet.rh && sheet.rh.on) || 'chord'}; else delete sheet.rh; });
    if (!prefs.left && add) { prefs.left = true; keep(); render(); }
    if (add) audition();
  }

  // ---- the left hand's panel
  var RATES = [[0, 'held'], [16, 'whole notes'], [8, 'half notes'], [6, 'dotted quarters'], [4, 'quarters'], [3, 'dotted eighths'], [2, 'eighths'], [1, 'sixteenths']];
  function inEffect() {   // the pattern that plays at the chosen note
    var a = sheet.acc || null, i = hand === 'n' ? sel : indexAt(sheet.notes, selTime()), on = M.onsets(sheet.notes), once = null;
    for (var k = 0; k <= i && k < sheet.notes.length; k++) {
      var x = sheet.notes[k].lh; if (!x) continue;
      if (!x['for']) a = x; else if (place(on[k]).bar === place(on[i]).bar) once = x;
    }
    return once || a;
  }
  function target() { var n = sheet.notes[sel]; return scope === 'song' ? (sheet.acc || null) : (n && n.lh) || null; }
  function lhPanel() {
    if (!sheet) return;
    var n = hand === 'n' ? sheet.notes[sel] : null;
    if (n && n.lh) scope = n.lh['for'] === 'bar' ? 'bar' : 'here'; else if (scopeFor !== sel || hand !== 'n') scope = 'song';
    var cur = target() || (scope === 'song' ? null : inEffect()), off = !cur || !M.parsePattern(cur.pat).length;
    var st = M.styles(sheet), f = off ? null : M.findStyle(sheet, cur);
    $('lhState').textContent = lh && lh.written ? 'written out' : lh ? '· ' + patternLabel(inEffect()) : '';
    var fams = [['none', 'None']].concat(st.map(function (x) { return [x.id, x.name]; }), [['own', 'Own']]);
    var active = off ? 'none' : f ? st[f.family].id : 'own', fb = $('lhFamily');
    fb.innerHTML = '';
    fams.forEach(function (x) {
      var b = document.createElement('button'); b.type = 'button'; b.textContent = x[1]; b.className = x[0] === active ? 'on' : '';
      b.onclick = function () { pickFamily(x[0]); }; fb.appendChild(b);
    });
    var kb = $('lhKind'), rb = $('lhRhythm'); kb.innerHTML = ''; rb.innerHTML = '';
    if (f) {
      var fam = st[f.family];
      fam.kinds.forEach(function (k, ki) {
        var b = document.createElement('button'); b.type = 'button'; b.className = ki === f.kind ? 'on' : '';
        b.innerHTML = M.esc(k.name) + (fam.id === 'bass' ? '' : '<small>' + M.esc(k.hint) + '</small>'); b.title = k.rhythms[0].pat;
        b.onclick = function () { applyStyle(fam, k, k.rhythms[Math.min(f.rhythm, k.rhythms.length - 1)]); }; kb.appendChild(b);
      });
      var kind = fam.kinds[f.kind];
      if (kind.rhythms.length > 1) kind.rhythms.forEach(function (r, ri) {
        var b = document.createElement('button'); b.type = 'button'; b.className = ri === f.rhythm ? 'on' : ''; b.textContent = r.name; b.title = r.pat;
        b.onclick = function () { applyStyle(fam, kind, r); }; rb.appendChild(b);
      });
    }
    $('lhCustom').style.display = off ? 'none' : '';
    document.querySelector('#lhCard details').style.display = off ? 'none' : '';
    document.querySelector('#lhCard .opts').style.display = off ? 'none' : '';
    if (!off) {
      if (document.activeElement !== $('lhPat')) $('lhPat').value = cur.pat;
      var rs = $('lhRate'), has = false; rs.innerHTML = '';
      RATES.forEach(function (r) { var o = document.createElement('option'); o.value = r[0]; o.textContent = r[1]; rs.appendChild(o); if (r[0] === (cur.rate | 0)) has = true; });
      if (!has) { var o2 = document.createElement('option'); o2.value = cur.rate | 0; o2.textContent = (cur.rate | 0) + ' sixteenths'; rs.appendChild(o2); }
      rs.value = String(cur.rate | 0);
      $('lhLow').textContent = M.noteName(sheet, cur.low == null ? 36 : cur.low);
      $('lhPedal').classList.toggle('on', !!cur.pedal); $('lhEnd').classList.toggle('on', cur.end !== false);
      $('lhPedal').disabled = !(cur.rate | 0);
      var hasWalk = !!cur.passing, hasShuffle = !!(cur.vary || cur.moods);
      $('lhWalk').hidden = !hasWalk; $('lhWalk').classList.toggle('on', !!(cur.walk || cur.passing === 2));
      $('lhShuffle').hidden = !hasShuffle;
    }
    presetPanel();
    document.querySelectorAll('#lhScope button').forEach(function (b) { b.classList.toggle('on', b.dataset.scope === scope); b.disabled = hand !== 'n'; });
    var ch = $('lhChanges'); ch.innerHTML = '';
    sheet.notes.forEach(function (m, i) {
      if (!m.lh) return;
      var d = document.createElement('div'), x = document.createElement('button');
      d.innerHTML = '<b>Bar ' + place(timeOf(i, sheet.notes)).bar + (m.lh['for'] === 'bar' ? ' only' : ' on') + '</b><span>' + M.esc(patternLabel(m.lh)) + '</span>';
      x.type = 'button'; x.textContent = '✕'; x.title = 'Take this change out';
      x.onclick = function (e) { e.stopPropagation(); edit(function () { delete m.lh; }); };
      d.onclick = function () { setHand('n'); select(i, {quiet: true}); }; d.appendChild(x); ch.appendChild(d);
    });
    $('writeOut').disabled = !lh || lh.written;
  }
  function setPattern(a) {   // a pattern, or null for none, where the "Applies to" buttons say
    var n = sheet.notes[sel], where = scope;
    if (where !== 'song' && (hand !== 'n' || !n)) where = 'song';
    edit(function () {
      if (where === 'song') { if (a) { delete a['for']; sheet.acc = a; } else delete sheet.acc; }
      else { a = a || {pat: ''}; if (where === 'bar') a['for'] = 'bar'; else delete a['for']; n.lh = a; }
    });
    if (a && !prefs.left) { prefs.left = true; keep(); render(); }
    if (a && a.pat) audition();
  }
  function applyStyle(fam, kind, r) {
    var cur = target() || inEffect() || {}, a = {pat: r.pat, rate: r.rate, low: r.low, style: fam.id + '/' + kind.id};
    STYLE_FLAGS.forEach(function (k) { if (r[k] != null) a[k] = r[k]; });
    if (r.passing && (cur.walk || cur.passing === 2)) { a.walk = true; a.passing = 2; }
    if (cur.pedal && r.rate) a.pedal = true;
    if (cur.end === false) a.end = false;
    setPattern(a);
  }
  function pickFamily(id) {
    if (id === 'none') { setPattern(null); return; }
    if (id === 'own') {
      if (!target() && !inEffect()) setPattern({pat: '1 5 8 5', rate: Math.max(1, M.beatLen(sheet) / 2), low: 36});
      $('lhPat').focus(); $('lhPat').select(); return;
    }
    var fam = M.styles(sheet).filter(function (x) { return x.id === id; })[0], kind = fam.kinds[0];
    applyStyle(fam, kind, kind.rhythms.filter(function (r) { return r.id === '8'; })[0] || kind.rhythms[0]);   // an arpeggio starts in eighths
  }
  function tweak(fn) {   // change one thing of the pattern shown
    var cur = target() || inEffect(); if (!cur) return;
    var a = copy(cur); fn(a); setPattern(a);
  }
  function audition() {   // let the bar of the chosen note be heard
    if (!prefs.acc || S.playing()) return;
    var pl = place(selTime()); startPlay(pl.start, pl.end, false, true);
  }

  // ---- the recording beside the sheet
  // sheet.sync: [[sixteenths from the first note, seconds in the recording], ...], places set by ear; between two of
  // them time runs evenly, outside them at the sheet's tempo.
  // A recording of HymnsLibrary has its own places (sheet.syncs[its id]); sheet.sync are those of the file in the song's folder.
  function syncs() { return (rec ? (sheet.syncs || {})[rec] : sheet.sync) || []; }
  function setSyncs(a) {
    if (!rec) { if (a) sheet.sync = a; else delete sheet.sync; return; }
    var all = Object.assign({}, sheet.syncs); if (a) all[rec] = a; else delete all[rec];
    if (Object.keys(all).length) sheet.syncs = all; else delete sheet.syncs;
  }
  function chooseRec(id) {   // which recording is played: the one chosen last for this song, else the first
    rec = id; $('audio').pause(); $('audio').src = '/audio' + q() + (id ? '&rec=' + encodeURIComponent(id) : ''); $('audio').playbackRate = +$('recRate').value || 1;
    $('recWhich').value = id; recPanel();
  }
  function recChoices(j) {
    var box = $('recWhich'), all = (j.audio ? [{id: '', name: 'The recording in the song’s folder'}] : []).concat(j.recordings || []), last = null;
    box.innerHTML = all.map(function (r) { return '<option value="' + M.esc(r.id) + '">' + M.esc(r.name) + '</option>'; }).join('');
    box.hidden = !all.length; box.disabled = all.length < 2; $('audiocard').hidden = !all.length;
    try { last = localStorage.getItem('leadSheetRec:' + song); } catch (e) {}
    if (all.length) chooseRec(all.some(function (r) { return r.id === last; }) ? last : all[0].id); else { rec = ''; $('audio').removeAttribute('src'); }
  }
  function unit() { return 60 / (sheet.tempo || 90) / 4; }
  function clock() { return M.tempoClock(M.tempoInOrder(M.tempoChanges(sheet), [[0, M.total(sheet.notes)]])); }
  function syncPoints() {
    var a = syncs().filter(function (x) { return x && x.length === 2; }).slice().sort(function (x, y) { return x[0] - y[0]; });
    if (!a.length && hintStart != null && !rec) { var i = 0; while (i < sheet.notes.length - 1 && M.isRest(sheet.notes[i])) i++; a = [[timeOf(i, sheet.notes), hintStart]]; }
    return a.length ? a : [[0, 0]];
  }
  function secondsAt(t) {
    var a = syncPoints(), u = unit(), c = clock();
    if (a.length === 1) return a[0][1] + (c.at(t) - c.at(a[0][0])) * u;
    var k = 0; while (k < a.length - 2 && t > a[k + 1][0]) k++;
    var x = a[k], y = a[k + 1], slope = y[0] > x[0] ? (y[1] - x[1]) / (y[0] - x[0]) : u;
    return x[1] + (t - x[0]) * slope;
  }
  function timeAt(sec) {
    var a = syncPoints(), u = unit(), c = clock();
    if (a.length === 1) return c.place(c.at(a[0][0]) + (sec - a[0][1]) / u);
    var k = 0; while (k < a.length - 2 && sec > a[k + 1][1]) k++;
    var x = a[k], y = a[k + 1], slope = y[1] > x[1] ? (y[0] - x[0]) / (y[1] - x[1]) : 1 / u;
    return x[0] + (sec - x[1]) * slope;
  }
  function recPanel() {
    if ($('audiocard').hidden || !sheet) return;
    var n = syncs().length;
    $('syncInfo').textContent = n ? n + (n === 1 ? ' place' : ' places') + ' set by ear' : hintStart != null && !rec ? 'The start is taken from the transcription' : 'Not set: the recording is taken to start with the first note';
    $('syncClear').hidden = !n; $('follow').classList.toggle('on', prefs.follow);
    recBar();
  }
  function fmt(s) { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }
  function recBar() {   // the long bar: where the recording is, the places set by ear, the chosen note
    var au = $('audio'), dur = au.duration || 0, seek = $('recSeek');
    if (!seek.matches(':active')) seek.value = dur ? Math.round(au.currentTime / dur * 1000) : 0;
    $('recTime').textContent = fmt(au.currentTime) + ' / ' + fmt(dur);
    $('recPlay').textContent = au.paused ? '▶' : '❚❚';
    var box = $('recMarks'), html = '';
    if (dur && sheet) {
      syncPoints().forEach(function (p) { if (p[1] > 0 || syncs().length) html += '<i style="left:' + (p[1] / dur * 100) + '%" title="Set by ear"></i>'; });
      var s = secondsAt(selTime()); if (s >= 0 && s <= dur) html += '<i class="sel" style="left:' + (s / dur * 100) + '%" title="The chosen note"></i>';
    }
    box.innerHTML = html;
  }
  function follow() {
    var au = $('audio');
    document.querySelectorAll('#music .heard').forEach(function (e) { e.classList.remove('heard'); });
    if (au.paused || !prefs.follow || !sheet) { heardIdx = -1; return; }
    var t = timeAt(au.currentTime), i = t < 0 || t >= M.total(sheet.notes) ? -1 : indexAt(sheet.notes, t);
    if (i >= 0) { var e = els('n', i); e.forEach(function (x) { x.classList.add('heard'); }); if (i !== heardIdx) reveal(e[0]); }
    heardIdx = i; requestAnimationFrame(follow);
  }

  // ---- the keyboard at the bottom: what sounds at the chosen note, and a way to listen to a pitch (it never changes the sheet)
  var KEY_LO = 36, KEY_HI = 84, keyEls = {};
  function buildKeys() {
    var box = $('keys'), whites = 0, p;
    for (p = KEY_LO; p <= KEY_HI; p++) if ([1, 3, 6, 8, 10].indexOf(p % 12) < 0) whites++;
    var w = 100 / whites, x = 0;
    for (p = KEY_LO; p <= KEY_HI; p++) {
      var black = [1, 3, 6, 8, 10].indexOf(p % 12) >= 0, k = document.createElement('div');
      k.className = 'k ' + (black ? 'b' : 'w'); k.dataset.p = p;
      k.style.left = (black ? x - w * 0.3 : x) + '%'; k.style.width = (black ? w * 0.6 : w) + '%';
      k.innerHTML = '<i></i>' + (p % 12 === 0 ? '<span>C' + (p / 12 - 1) + '</span>' : '');
      box.appendChild(k); keyEls[p] = k; if (!black) x += w;
    }
    box.addEventListener('mousedown', function (e) {
      var k = e.target.closest('.k'); if (!k || !sheet) return;
      e.preventDefault(); keyPressed(+k.dataset.p);
    });
  }
  function keyboard() {
    if (!sheet || !prefs.keys) return;
    Object.keys(keyEls).forEach(function (p) { keyEls[p].classList.remove('mel', 'left', 'tone'); });
    var t = selTime(), mi = hand === 'n' ? sel : indexAt(sheet.notes, t), m = sheet.notes[mi];
    var chord = null; for (var k = Math.min(mi, sheet.notes.length - 1); k >= 0; k--) if (sheet.notes[k].ch) { chord = M.chordInfo(sheet.notes[k].ch); break; }
    if (chord) { var pcs = chord.tones.map(function (x) { return M.mod12(chord.root + x[0]); }); Object.keys(keyEls).forEach(function (p) { if (pcs.indexOf(p % 12) >= 0) keyEls[p].classList.add('tone'); }); }
    if (lh && lh.events.length && t < M.total(lh.events)) M.pitchesOf(lh.events[hand === 'l' ? sel : indexAt(lh.events, t)]).forEach(function (p) { if (keyEls[p]) keyEls[p].classList.add('left'); });
    if (rh && rh[mi] && (hand === 'n' || t < M.total(sheet.notes))) rh[mi].forEach(function (p) { if (keyEls[p]) keyEls[p].classList.add('left'); });
    if (m && !M.isRest(m) && (hand === 'n' || t < M.total(sheet.notes)) && keyEls[m.p]) keyEls[m.p].classList.add('mel');
  }
  function keyPressed(p) {   // the keyboard only plays: it never changes the sheet
    try { S.note(p, S.now(), 0.4, 0.22, prefs.tone); } catch (e) {}
    light([p], 400);
  }
  function light(ps, ms) {
    ps.forEach(function (p) { var k = keyEls[p]; if (!k) return; k.classList.add('sound'); setTimeout(function () { k.classList.remove('sound'); }, Math.max(80, ms)); });
  }

  // ---- every change goes through edit(): undo step, redraw, save
  function edit(fn, keepRedo) {
    var was = JSON.stringify(sheet);
    fn(); M.fixTriplets(sheet.notes);
    if (JSON.stringify(sheet) === was) { render(); return; }   // nothing changed: no step for Undo
    undo.push(was); if (undo.length > 300) undo.shift();
    if (!keepRedo) redo = [];
    changed = {}; touch();
  }
  function touch() { dirty = true; render(); status('Saving…', 'busy'); clearTimeout(saveTimer); saveTimer = setTimeout(save, 500); }
  function status(text, kind) { $('status').textContent = text; $('status').className = 'pill' + (kind ? ' ' + kind : ''); }
  function now() { return new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'}); }
  function q() { return '?song=' + encodeURIComponent(song); }
  function save() {
    if (saving || !dirty) return;
    saving = true; dirty = false;
    var lead = leadMei, piano = pianoMei, mine = song, at = q(), title = sheet.title;   // (another song may be open when the answer comes)
    fetch('/api/sheet' + at + '&rev=' + rev, {method: 'PUT', body: JSON.stringify(sheet)})
      .then(function (r) { return r.json().then(function (j) { return {code: r.status, j: j}; }); })
      .then(function (r) {
        saving = false;
        if (r.code === 200 && song !== mine) { option(mine, title); fetch('/api/mei' + at, {method: 'PUT', body: lead}).catch(function () {}); if (dirty) save(); return; }
        if (song !== mine) { toast('The last change to ' + mine + ' was not saved: ' + (r.j.error || r.code)); if (dirty) save(); return; }
        if (r.code === 200) {
          rev = r.j.rev; if (!isDraft) { isDraft = true; option(song, title); }
          if (dirty) save(); else status('Saved ' + now());
          fetch('/api/mei' + at, {method: 'PUT', body: lead}).catch(function () {});   // leadsheet.mei beside it
          if (piano !== sentPiano) { sentPiano = piano; fetch('/api/mei' + at + '&kind=piano', {method: 'PUT', body: piano}).catch(function () {}); }   // piano.mei, or none
        }
        else if (r.code === 409) load(true, 'The file was changed elsewhere at the same moment: that version is shown, your last change was not saved');
        else status('Not saved: ' + (r.j.error || r.code), 'warn');
      }).catch(function () { saving = false; dirty = true; status('Not saved: is the server running?', 'warn'); });
  }
  function tidy(s) { s.time = s.time || [4, 4]; s.notes = M.fixTriplets(s.notes || []); s.pickup = s.pickup || 0; M.pinDirs(s); if (!Array.isArray(s.left) || !s.left.length) delete s.left; if (!Array.isArray(s.voice2) || !s.voice2.length) delete s.voice2; return s; }
  function load(keepSel, why, held) {   // held: the revision the page had when it asked; a change made since then is not written over
    var mine = song;
    return fetch('/api/sheet' + q()).then(function (r) { return r.json(); }).then(function (j) {
      if (mine !== song || (held !== undefined && (dirty || saving || rev !== held))) return;   // another one was opened meanwhile, or this one changed
      if (j.blocked) { block(song, j.error); return; }
      if (!j.sheet) { status(j.error || 'No sheet', 'warn'); if (!sheet) block(song, j.error || 'No sheet'); return; }
      $('blocked').hidden = true; document.body.classList.remove('none'); isDraft = !!j.draft; inApp = !!j.inApp; $('toappBtn').hidden = !inApp;
      if (j.hands) withHands(j.sheet, j.hands);
      var old = sheet; sheet = tidy(j.sheet); rev = j.rev; dirty = false; hintStart = typeof j.start === 'number' ? j.start : null;
      changed = {};
      if (old && keepSel) {   // what changed in the file: compared from the front and from the back
        var a = old.notes, b = sheet.notes, s = 0, e = 0;
        while (s < a.length && s < b.length && JSON.stringify(a[s]) === JSON.stringify(b[s])) s++;
        while (e < a.length - s && e < b.length - s && JSON.stringify(a[a.length - 1 - e]) === JSON.stringify(b[b.length - 1 - e])) e++;
        for (var i = s; i < b.length - e; i++) changed[i] = true;
        undo.push(JSON.stringify(old)); redo = [];
      } else { undo = []; redo = []; sel = anchor = 0; setHand('n'); sentPiano = null; }
      fields(); render();
      if (!keepSel) recChoices(j);
      recPanel();
      status(why || (keepSel ? 'Updated from the file ' + now() : isDraft ? 'Your draft' : 'From the app'), why ? 'warn' : '');
    });
  }
  function poll() {
    if (!song || dirty || saving) return;
    var mine = song, held = rev;
    fetch('/api/rev' + q()).then(function (r) { return r.json(); }).then(function (j) {
      if (j.rev && j.rev !== rev && rev === held && song === mine && !dirty && !saving) load(true, '', held);
    }).catch(function () { status('The server does not answer', 'warn'); });
  }
  function fields() {
    $('title').value = sheet.title || ''; $('key').value = sheet.key || 'C'; $('mode').value = sheet.mode || 'major';
    $('timeN').value = sheet.time[0]; $('timeD').value = sheet.time[1]; $('tempo').value = sheet.tempo || 90; $('pickup').value = (sheet.pickup || 0) / 2;
    if (document.activeElement !== $('message')) $('message').value = sheet.message || '';
  }

  // ---- sound
  function beep(n) {
    if (!n || M.isRest(n) || S.playing()) return;
    var ps = M.pitchesOf(n); if (hand === 'l' && head >= 0 && ps[head] != null) ps = [ps[head]];
    try { ps.forEach(function (p) { S.note(p, S.now(), 0.35, hand === 'l' ? 0.17 : 0.22, prefs.tone); }); } catch (e) {}
  }
  function beepChord(s) {
    if (!s || S.playing() || !prefs.acc) return;
    try { M.chordPitches(s).forEach(function (p, i) { S.note(p, S.now(), 0.5, i === 0 ? 0.12 : 0.08, 'soft'); }); } catch (e) {}
  }
  function stopPlay() { S.stop(); }
  var VOL = 0.3;   // the viewer's MIDI velocities as the editor's loudness (0..1)
  function startPlay(from, to, loop, quiet, ordered) {
    var pl = M.playList(sheet, {ordered: !!ordered}), ev = [], tone = prefs.tone, clk = M.tempoClock(pl.tempos);
    if (pl.ordered) {
      var bar = M.barLen(sheet), off0 = M.gridOff(sheet), pick = off0 > 0 ? bar - off0 : 0;
      var bi = pick && from < pick ? 0 : Math.floor((from + off0) / bar);
      var bStart = bi === 0 ? 0 : (pick ? pick + (bi - 1) * bar : bi * bar);
      from = (pl.barStarts && bi in pl.barStarts ? pl.barStarts[bi] : 0) + Math.max(0, from - bStart);
      to = pl.total;
    }
    pl.mel.forEach(function (m) {
      ev.push({t: m.t, d: m.d, show: !quiet, hand: 'n', i: m.i, ps: [m.p], fire: function (when, sec) {
        if (!prefs.mel) return;
        if (pl.guitar) S.guitar(m.p, when + (m.off || 0), sec * 0.96, Math.min(1, m.vel * 1.2 / 127), {});   // a guitar sheet: the tune on the guitar too, as the viewer plays it
        else S.note(m.p, when + (m.off || 0), sec * 0.96, m.vel / 127 * VOL, tone);
      }});
    });
    (pl.v2 || []).forEach(function (m) {
      ev.push({t: m.t, d: m.d, show: !quiet, hand: 'v', i: m.i, ps: [m.p], fire: function (when, sec) { if (prefs.mel) S.note(m.p, when, sec * 0.96, m.vel / 127 * VOL, tone); }});
    });
    if (prefs.acc) {
      pl.fill.forEach(function (f) {
        ev.push({t: f.t, d: f.d, fire: function (when, sec) { f.ps.forEach(function (p, fi) { S.note(p, when + fi * (f.roll || 0), sec * 0.96, f.vels[fi] / 127 * VOL, tone); }); if (prefs.keys && !quiet) setTimeout(function () { light(f.ps, sec * 900); }, Math.max(0, (when - S.now()) * 1000)); }});
      });
      pl.left.forEach(function (l) {
        ev.push({t: l.t, d: l.d, show: !quiet, hand: 'l', i: l.i, ps: l.ps, fire: function (when, sec) {
          var per = sec / l.d;   // seconds in a sixteenth of the note's own length (the viewer's dynamics: music.js leftDyn)
          l.notes.forEach(function (x) {
            if (l.inst === 'guitar') S.guitar(x.p, when + x.off, per * x.dur * 0.98, x.vel / 127, {mute: l.mute, pluck: l.pluck});   // a strum or fingerpluck
            else S.note(x.p, when + x.off, per * x.dur * 0.98, x.vel / 127 * VOL, tone);
          });
        }});
      });
      if (!pl.left.length && !pl.fill.length) pl.pad.forEach(function (c) {
        ev.push({t: c.t, d: c.d, fire: function (when, sec) { c.ps.forEach(function (p, i) { S.note(p, when + i * 0.01, Math.max(0.05, sec - 0.03), (i ? 38 : 48) / 127 * VOL, 'soft'); }); }});
      });
    }
    if (prefs.metro && !quiet) {
      var beat = M.beatLen(sheet), bar = M.barLen(sheet), off = pl.ordered ? 0 : M.gridOff(sheet);
      for (var g = Math.ceil(off / beat) * beat; g - off < pl.total; g += beat) (function (strong) {
        ev.push({t: g - off, d: 1, fire: function (when) { S.click(when, strong); }});
      })(g % bar === 0);
    }
    ev.sort(function (a, b) { return a.t - b.t; });
    sounding(ev, {from: from, to: Math.max(from + 1, to), loop: loop, unit: unit() / prefs.speed, clock: clk});
  }
  function sounding(ev, o) {   // plays the events and lights up what sounds
    $('play').textContent = '■ Stop'; $('play').classList.add('sounding');
    S.play({events: ev, from: o.from, to: o.to, loop: o.loop || !!o.steady, steady: o.steady, unit: o.unit, clock: o.clock,
      onEvent: function (e) {
        document.querySelectorAll('#music .playing.h' + e.hand).forEach(function (x) { x.classList.remove('playing', 'h' + e.hand); });
        els(e.hand, e.i).forEach(function (x) { x.classList.add('playing', 'h' + e.hand); });
        if (prefs.keys) light(e.ps, (o.clock.at(e.t + e.d) - o.clock.at(e.t)) * o.unit * 900);
      },
      onEnd: function () {
        document.querySelectorAll('#music .playing').forEach(function (x) { x.classList.remove('playing', 'hn', 'hv', 'hl'); });
        $('play').textContent = '▶ Play'; $('play').classList.remove('sounding');
      }});
  }
  // Loop: the whole song round and round, made by the web app's own player (piano.js scoreOf), so that the place where it starts again sounds as
  // it will in the apps: the loop's ending, the rests laid over each other, the upbeat with its chords. The first round starts at the chosen
  // note. A left hand that the apps have no name for (written out, or changed on the way) is the editor's own.
  var app = null;
  function loopSong(from) {
    if (!app) { import('/piano.js').then(function (m) { app = m; if (!S.playing()) loopSong(from); }).catch(function () { toast('The player for the loop could not be loaded.'); }); return; }
    var hands = handsOf(sheet), m = /^(\w+)\/(\w+)\/(\w+)(?:\s+rh=([012]):(\w+))?$/.exec(hands), tone = prefs.tone;
    var own = !!(lh || rh) && (!m || !!sheet.left || sheet.notes.some(function (n) { return n.lh || n.h; }));
    var choice = m && !own ? {lh: {family: m[1], kind: m[2], rhythm: m[3], oct: 0, pedal: !!(sheet.acc && sheet.acc.pedal)}, rh: {add: +m[4] || 0, on: m[5] || 'chord'}} : null;
    var score = app.scoreOf(new DOMParser().parseFromString(leadMei, 'text/xml'), choice, {hands: !!choice, loop: true});
    if (!score || !score.events.length) { toast('There is nothing to play yet.'); return; }
    var lap = score.loop ? score.loop.lapLen : score.length + score.loopGap, clk = score.clock || M.tempoClock([]);
    var pl = M.playList(sheet, {ordered: true, loop: true}), mine = [];
    pl.left.forEach(function (l) {   // the left hand on the page lights up; it sounds only when it is the editor's own
      mine.push({t: l.t / 4, d: l.d / 4, show: true, hand: 'l', i: l.i, ps: l.ps, fire: function (when, sec) {
        if (!own || !prefs.acc) return;
        l.notes.forEach(function (x) {
          var s = sec / l.d * x.dur * 0.98;
          if (l.inst === 'guitar') S.guitar(x.p, when + x.off, s, x.vel / 127, {mute: l.mute, pluck: l.pluck}); else S.note(x.p, when + x.off, s, x.vel / 127 * VOL, tone);
        });
      }});
    });
    if (own) pl.fill.forEach(function (f) { mine.push({t: f.t / 4, d: f.d / 4, fire: function (when, sec) { if (prefs.acc) f.ps.forEach(function (p, k) { S.note(p, when + k * (f.roll || 0), sec * 0.96, f.vels[k] / 127 * VOL, tone); }); }}); });
    if (prefs.metro) {   // a click on every beat; an upbeat counts to the bar after it
      var beat = M.beatLen(sheet) / 4, bars = score.barAt, up = M.gridOff(sheet) > 0;
      bars.forEach(function (b, k) {
        var end = k + 1 < bars.length ? bars[k + 1].q : lap, c = up && k === 0 ? end - Math.floor((end - b.q) / beat + 1e-6) * beat : b.q, one = !(up && k === 0);
        for (; c < Math.min(end, lap) - 1e-6; c += beat, one = false) (function (strong) { mine.push({t: c, d: 0.25, fire: function (when) { S.click(when, strong); }}); })(one);
      });
    }
    mine = mine.filter(function (e) { return e.t < lap - 1e-6; });
    function heard(e) {
      var id = null; (e.ids || []).some(function (x) { return (id = /^([nv])(\d+)/.exec(x)); });
      var tune = e.hand === 'm';
      return {t: e.q, d: e.d, show: tune && !!id, hand: id && id[1], i: id && +id[2], ps: [e.note], fire: function (when, sec) {
        if (!(tune ? prefs.mel : prefs.acc)) return;
        if (e.inst === 'guitar') S.guitar(e.note, when + (e.off || 0), sec * 0.97, e.vel / 127, {mute: e.mute, pluck: e.pluck});
        else S.note(e.note, when + (e.off || 0), sec * 0.97, e.vel / 127 * VOL, e.hand === 'c' ? 'soft' : tone);
      }};
    }
    function round(list) { return list.filter(function (e) { return !(own && e.hand !== 'm'); }).map(heard).concat(mine).sort(function (a, b) { return a.t - b.t; }); }
    var q = 0, i = indexAt(sheet.notes, from);
    if (i < sheet.notes.length - 1) for (; i < sheet.notes.length; i++) {   // where the chosen note is, else the next one that is played in the loop
      var at = Object.keys(score.idQ).find(function (x) { return x === 'n' + i || x.indexOf('n' + i + '_') === 0; }); if (at) { q = score.idQ[at]; break; }
    }
    if (q > lap - 0.25) q = 0;
    sounding(round(score.loop ? score.loop.first : score.events), {from: q, to: lap, steady: round(score.loop ? score.loop.steady : score.events), unit: unit() * 4 / prefs.speed, clock: clk});
  }
  function play() {
    if (S.playing()) { stopPlay(); return; }
    var a = list(), many = hi() > lo(), from = timeOf(lo(), a), end = Math.max(M.total(sheet.notes), sheet.voice2 ? M.total(sheet.voice2) : 0, lh ? M.total(lh.events) : 0);   // lh: the left hand may go on longer
    if (!$('audio').paused) $('audio').pause();
    if (prefs.loop && many) startPlay(from, timeOf(hi() + 1, a), true);
    else if (prefs.loop) loopSong(from);
    else startPlay(!many && sel >= a.length - 1 ? 0 : from, many ? timeOf(hi() + 1, a) : end, false, false, !many && M.hasRepeats(sheet));
  }

  // ---- actions
  function stepPitch(p, dir, how) {
    if (how === 'semi') p += dir; else if (how === 'oct') p += 12 * dir;
    else { var sc = M.scalePcs(sheet); do { p += dir; } while (sc.indexOf(M.mod12(p)) < 0); }
    return clamp(p, hand === 'l' ? 21 : 36, 96);
  }
  function step(dir, how) {
    var ns = chosen().filter(function (n) { return !M.isRest(n); }); if (!ns.length) return;
    edit(function () {
      ns.forEach(function (n) {
        if (hand === 'l') {
          var ps = M.pitchesOf(n), one = ns.length === 1 && head >= 0 && head < ps.length, moved = null;
          ps = ps.map(function (p, k) { if (one && k !== head) return p; var x = stepPitch(p, dir, how); if (one) moved = x; return x; });
          ps = ps.filter(function (p, k) { return ps.indexOf(p) === k; }).sort(function (a, b) { return a - b; });
          n.p = ps; if (one) head = ps.indexOf(moved);
        } else { n.p = stepPitch(n.p, dir, how); delete n.e; }
        delete n.tie;
      });
    });
    beep(list()[sel]);
  }
  function setDur(d) { var ns = chosen(); if (ns.length) edit(function () { ns.forEach(function (n) { n.d = d; }); }); }
  function near() { var a = sheet.notes; for (var i = Math.min(sel, a.length - 1); i >= 0; i--) if (a[i] && a[i].p != null) return a[i].p; return 67; }
  function blank(n) {   // a new event like this one
    if (hand === 'l') return {p: n && !M.isRest(n) ? M.pitchesOf(n) : [48], d: n ? n.d : 4};
    return {p: n && n.p != null ? n.p : near(), d: n ? n.d : 4, w: ['']};
  }
  function setChordText(v) {
    var n = sheet && hand === 'n' && sheet.notes[sel]; if (!n) return;
    v = (v || '').trim();
    if ((n.ch || '') === v) return;
    edit(function () { if (v) n.ch = v; else delete n.ch; });
    if (v) { if (lh || rh) audition(); else beepChord(v); }
  }
  function noteField(key, v) {   // the marker or the tempo change on the chosen note; empty takes it away
    var n = sheet && hand === 'n' && sheet.notes[sel]; if (!n || (n[key] || '') === (v || '')) return;
    edit(function () { if (v) n[key] = v; else delete n[key]; });
  }
  function shiftMark(dir) {
    if (!sheet || hand !== 'n' || !M.moveMark(copy(sheet.notes), sel, dir)) return;
    edit(function () { M.moveMark(sheet.notes, sel, dir); sel = anchor = sel + dir; });
  }
  function editChordPart(fn) {
    var n = sheet && hand === 'n' && sheet.notes[sel]; if (!n) return;
    var p = M.splitChord(n.ch) || {root: '', acc: '', quality: '', bass: '', bassAcc: ''};
    fn(p); setChordText(M.composeChord(p));
  }
  function goBar(dir) {
    var a = list(), on = M.onsets(a), pl = place(on[sel] || 0), i;
    if (dir > 0) { for (i = sel + 1; i < a.length && on[i] < pl.end; i++); if (i < a.length) select(i); }
    else { for (i = sel; i > 0 && on[i - 1] >= pl.start; i--); if (i === sel && i > 0) { var p2 = place(on[i - 1]); for (i = i - 1; i > 0 && on[i - 1] >= p2.start; i--); } select(i); }
  }
  function goChord(dir) {
    if (hand !== 'n') return;
    for (var i = sel + dir; i >= 0 && i < sheet.notes.length; i += dir) if (sheet.notes[i].ch) { select(i, {quiet: true}); beepChord(sheet.notes[i].ch); return; }
  }
  function shiftChord(dir) {
    if (!sheet || hand !== 'n') return;
    var notes = sheet.notes, a = lo(), b = hi(), firstCh = -1, lastCh = -1;
    for (var i = a; i <= b; i++) if (notes[i] && notes[i].ch) { if (firstCh < 0) firstCh = i; lastCh = i; }
    if (firstCh < 0 || (dir < 0 ? firstCh <= 0 : lastCh >= notes.length - 1)) return;
    var moved = '';
    edit(function () {
      var start = dir > 0 ? lastCh : firstCh, end = dir > 0 ? firstCh : lastCh;
      for (var j = start; dir > 0 ? j >= end : j <= end; j -= dir) {
        if (!notes[j].ch) continue;
        var ch = notes[j].ch, dst = notes[j + dir], prev = dst.ch;
        dst.ch = ch;
        if (prev) notes[j].ch = prev; else delete notes[j].ch;
        moved = ch;
      }
      sel = clamp(sel + dir, 0, notes.length - 1);
      anchor = clamp(anchor + dir, 0, notes.length - 1);
    });
    if (moved) { if (lh || rh) audition(); else beepChord(moved); }
  }
  function shiftWord(dir) {   // the chosen syllables one sung note left or right (M.shiftWords: the ones in the way move on)
    if (!sheet || hand !== 'n') return;
    var a = lo(), b = hi(), r = M.shiftWords(JSON.parse(JSON.stringify(sheet.notes)), a, b, dir);
    if (!r) return;
    edit(function () {
      M.shiftWords(sheet.notes, a, b, dir);
      if (sel >= anchor) { anchor = r.a; sel = r.b; } else { anchor = r.b; sel = r.a; }
    });
  }
  function canShiftWord(dir) { return !!M.shiftWords(JSON.parse(JSON.stringify(sheet.notes)), lo(), hi(), dir); }
  function download(data, name, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], {type: type})); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function letter(l, add) {   // the nearest pitch with that letter, in the key; `add`: one more note in a left-hand chord
    var n = list()[sel]; if (!n) return;
    var ka = M.keyAlter(sheet), pc = M.mod12(M.PC[l.toUpperCase()] + ka[l.toLowerCase()]), ps = M.pitchesOf(n);
    var base = hand === 'l' ? (ps.length ? ps[head >= 0 && head < ps.length ? head : ps.length - 1] : 48) : (n.p != null ? n.p : near()), best = null;
    for (var p = base - 6; p <= base + 6; p++) if (M.mod12(p) === pc && (best === null || Math.abs(p - base) < Math.abs(best - base))) best = p;
    edit(function () {
      if (hand === 'l') {
        if (add || !ps.length) ps.push(best); else ps[head >= 0 && head < ps.length ? head : ps.length - 1] = best;
        ps = ps.filter(function (x, k) { return ps.indexOf(x) === k; }).sort(function (a, b) { return a - b; });
        n.p = ps; head = ps.indexOf(best);
      } else { n.p = best; delete n.e; n.w = n.w || ['']; }
      delete n.tie;
    });
    beep(n);
  }
  function copyNotes(cut) {
    var ns = chosen(); if (!ns.length) return;
    clip = {hand: hand, events: copy(ns)};
    if (cut) act('del'); else toast(ns.length + (ns.length === 1 ? ' note' : ' notes') + ' copied: Ctrl V puts them after the chosen note');
  }
  function paste() {
    if (!clip || !clip.events.length) return;
    var evs = clip.events.map(function (e) {
      if (hand === 'l') return {p: M.isRest(e) ? null : M.pitchesOf(e), d: e.d};
      var n = {p: M.isRest(e) ? null : M.pitchesOf(e).pop(), d: e.d};   // the words stay behind: a repeated line is sung to other words
      if (n.p != null) n.w = ['']; if (clip.hand === 'n') { if (e.ch) n.ch = e.ch; if (e.e) n.e = true; if (e.tie) n.tie = true; if (e.h) n.h = e.h; }
      return n;
    });
    edit(function () { var a = list(), at = a.length ? hi() + 1 : 0; Array.prototype.splice.apply(a, [at, 0].concat(evs)); anchor = at; sel = at + evs.length - 1; });
  }
  function act(a) {
    var L = list(), n = L[sel], ns = chosen();
    if (a === 'up') step(1); else if (a === 'down') step(-1); else if (a === 'sharp') step(1, 'semi'); else if (a === 'flat') step(-1, 'semi');
    else if (a === 'octup') step(1, 'oct'); else if (a === 'octdown') step(-1, 'oct');
    else if (a === 'enh') { if (hand !== 'l' && ns.length) edit(function () { ns.forEach(function (m) { if (m.p == null) return; if (m.e) delete m.e; else m.e = true; }); }); }
    else if (a === 'rest') {
      if (ns.length) edit(function () { ns.forEach(function (m) {
        if (M.isRest(m)) { m.p = m.was || (hand === 'l' ? [48] : near()); delete m.was; delete m.hide; if (hand !== 'l') m.w = m.w || ['']; }
        else { m.was = m.p; m.p = null; delete m.tie; }
      }); });
    }
    else if (a === 'hiderest') {
      var rs = ns.filter(M.isRest);
      if (rs.length) edit(function () {
        var allHidden = rs.every(function (m) { return m.hide; });
        rs.forEach(function (m) { if (allHidden) delete m.hide; else m.hide = true; });
      });
    }
    else if (a === 'before' || a === 'after') {
      edit(function () {
        var m = blank(n), at = a === 'before' ? lo() : hi() + 1;
        if (!L.length) at = 0;
        L.splice(at, 0, m); sel = anchor = at; head = -1;
      });
    }
    else if (a === 'copybar') {
      if (!n) return;
      if (timeOf(lo(), L) < M.barLen(sheet) - M.gridOff(sheet) && M.gridOff(sheet)) { toast('The upbeat is not a whole bar: choose a note in another bar'); return; }
      var done;
      edit(function () { done = M.copyBars(sheet, L, lo(), hi()); sel = anchor = indexAt(L, done.t); head = -1; });
      toast((done.bars > 1 ? done.bars + ' bars' : 'Bar') + ' copied' + (done.only ? ', the copy for Loop ' + (done.only === 'loop' ? 'on' : 'off') : ''));
    }
    else if (a === 'endloop' || a === 'endstop') {
      if (hand === 'n' && n) edit(function () { sel = anchor = M.markEnding(sheet, sel, a === 'endloop' ? 'loop' : 'end'); });
    }
    else if (a === 'tie') {
      var b = L[hand === 'n' ? M.noteBefore(L, sel) : sel - 1];
      if (n && !M.isRest(n) && b && !M.isRest(b)) edit(function () {
        if (n.tie) delete n.tie;
        else { n.tie = true; n.p = hand === 'l' ? M.pitchesOf(b) : b.p; delete n.e; if (b.e) n.e = true; if (hand !== 'l') n.w = (n.w || ['']).map(function () { return ''; }); }
      });
    }
    else if (a === 'triplet') {
      if (hand !== 'n' || !n) return;
      var G = M.triplets(L), g = G[sel];
      if (g) edit(function () {   // back to three plain notes, each as long as it is written
        var at = g.at; delete L[at].tp; for (var k = 0; k < 3; k++) L[at + k].d = g.W; sel = anchor = at; head = -1;
      });
      else {
        var at = lo(), cnt = hi() - lo() + 1, three = cnt === 3, len3;
        if (cnt !== 1 && !three) { toast('Choose one note (it becomes three in its time) or three notes'); return; }
        if (three) {
          len3 = L[at].d + L[at + 1].d + L[at + 2].d;
          if (!M.TRIP[len3]) { var w = L[at].d; len3 = w === 2 || w === 4 || w === 8 ? 2 * w : 0; }
        } else len3 = n.d;
        if (!M.TRIP[len3]) { toast('A triplet takes a quarter, half or whole note\'s time: make the note one of those first'); return; }
        edit(function () {
          if (!three) {
            var m1 = blank(L[at]), m2 = blank(L[at]);
            m1.d = m2.d = 1; if (M.isRest(L[at])) { m1.p = null; m2.p = null; delete m1.w; delete m2.w; }
            L.splice(at + 1, 0, m1, m2);
          }
          var sp = M.tripSplit(len3);
          L[at].tp = true; L[at].d = sp[0]; L[at + 1].d = sp[1]; L[at + 2].d = sp[2];
          sel = anchor = at; head = -1;
        });
      }
    }
    else if (a === 'split') { if (n && n.d > 1) edit(function () { M.splitNote(sheet, L, sel, hand); anchor = sel; }); }
    else if (a === 'merge') {
      var m0 = lo(), m1 = hi();
      if (m0 === m1) m1 = m0 + 1;
      if (m0 >= 0 && m1 < L.length && m1 > m0) edit(function () {
        var first = L[m0], sum = 0, ch = first.ch || '', maxV = first.w ? first.w.length : 0;
        for (var i = m0; i <= m1; i++) {
          sum += M.len(L[i]);
          if (!ch && L[i].ch) ch = L[i].ch;
          if (L[i].w && L[i].w.length > maxV) maxV = L[i].w.length;
        }
        first.d = sum; delete first.tp;
        if (ch) first.ch = ch;
        if (hand !== 'l' && maxV) {
          var w = [];
          for (var vi = 0; vi < maxV; vi++) {
            var cur = '';
            for (var k = m0; k <= m1; k++) {
              var s = (L[k].w && L[k].w[vi]) || '';
              if (!s) continue;
              cur = !cur ? s : /-$/.test(cur) ? cur.slice(0, -1) + s : cur + ' ' + s;
            }
            w.push(cur);
          }
          first.w = w;
        }
        M.handOn(L.slice(m0 + 1, m1 + 1), first);
        L.splice(m0 + 1, m1 - m0);
        sel = anchor = m0; head = -1;
      });
    }
    else if (a === 'del') {
      if (!ns.length) return;
      edit(function () {
        var ps = n ? M.pitchesOf(n) : [];
        if (hand === 'l' && ns.length === 1 && head >= 0 && ps.length > 1) { ps.splice(head, 1); n.p = ps; head = -1; return; }   // one note of a chord
        if (hand === 'n') M.handOn(ns, L[hi() + 1]);   // a marker or tempo change goes on to the next note
        L.splice(lo(), ns.length); sel = anchor = clamp(lo(), 0, Math.max(0, L.length - 1)); head = -1;
        if (hand === 'l' && !L.length) delete sheet.left;
        if (hand === 'v' && (!L.length || L.every(M.isRest))) { delete sheet.voice2; setHand('n'); sel = anchor = 0; }
      });
    }
    else if (a === 'markleft') shiftMark(-1); else if (a === 'markright') shiftMark(1);
    else if (a === 'undo') { if (undo.length) { redo.push(JSON.stringify(sheet)); sheet = tidy(JSON.parse(undo.pop())); changed = {}; fields(); touch(); } }
    else if (a === 'redo') { if (redo.length) { undo.push(JSON.stringify(sheet)); sheet = tidy(JSON.parse(redo.pop())); changed = {}; fields(); touch(); } }
    else if (a === 'trup' || a === 'trdown') {
      edit(function () {
        var d = a === 'trup' ? 1 : -1, pc = M.mod12(M.tonicPc(sheet) + d);
        var newKey = M.FLAT_NAMES[pc] === 'Gb' ? 'F#' : M.FLAT_NAMES[pc], oldKey = sheet.key, flatKey; sheet.key = newKey; flatKey = M.fifths(sheet) < 0; sheet.key = oldKey;
        sheet.notes.forEach(function (m) { if (m.p != null) m.p += d; delete m.e; if (m.ch) m.ch = M.trChord(m.ch, d, flatKey); if (m.h) m.h = m.h.map(function (p) { return p + d; }); });
        (sheet.voice2 || []).forEach(function (m) { if (m.p != null) m.p += d; delete m.e; });
        (sheet.left || []).forEach(function (m) { if (!M.isRest(m)) m.p = M.pitchesOf(m).map(function (p) { return p + d; }); });
        sheet.key = M.FLAT_NAMES[pc] === 'Gb' ? 'F#' : M.FLAT_NAMES[pc]; fields();
      });
    }
    else if (a === 'scaleup' || a === 'scaledown') {
      var factor = a === 'scaleup' ? 2 : 0.5;
      var check = M.scaleDurations(copy(sheet), factor);
      if (!check.ok) { toast(check.reason); return; }
      var res;
      edit(function () { res = M.scaleDurations(sheet, factor); fields(); });
      toast(res.warn || ((factor > 1 ? 'Doubled' : 'Halved') + ' all note lengths (tempo ' + sheet.tempo + ' BPM)'));
    }
    else if (a === 'verse') edit(function () { var nv = verseCount(); sheet.notes.forEach(function (m) { if (m.p != null) { m.w = m.w || ['']; while (m.w.length <= nv) m.w.push(''); } }); });
    else if (a === 'voice2') {
      if (hand === 'v') { setHand('n'); sel = anchor = indexAt(sheet.notes, timeOf(sel, sheet.voice2 || [])); mark(); return; }
      var t0 = timeOf(lo(), sheet.notes), d0 = n ? n.d : 4, p0 = n && n.p != null ? n.p - 3 : 60, tot = M.total(sheet.notes);
      edit(function () {
        if (!sheet.voice2 || !sheet.voice2.length) sheet.voice2 = [{p: null, d: Math.max(tot, t0 + d0)}];
        sheet.voice2 = M.replaceRange(sheet.voice2, t0, t0 + d0, [{p: p0, d: d0, w: ['']}]);
        setHand('v'); sel = anchor = indexAt(sheet.voice2, t0);
      });
    }
    else if (a === 'counts') { prefs.counts = !prefs.counts; keep(); toggles(); render(); }
    else if (a === 'lhshow') { prefs.left = !prefs.left; keep(); render(); }
    else if (a === 'zoomin' || a === 'zoomout') { prefs.zoom = clamp(Math.round((prefs.zoom + (a === 'zoomin' ? 0.1 : -0.1)) * 10) / 10, 0.6, 1.8); keep(); toggles(); render(); }
    else if (a === 'keysshow') { prefs.keys = !prefs.keys; keep(); toggles(); keyboard(); }
    else if (a === 'theme') { prefs.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; keep(); toggles(); }
    else if (a === 'help') $('help').hidden = !$('help').hidden;
    else if (a === 'playMel') { prefs.mel = !prefs.mel; keep(); toggles(); }
    else if (a === 'playCh') { prefs.acc = !prefs.acc; keep(); toggles(); if (S.playing()) { stopPlay(); play(); } }
    else if (a === 'loop') { prefs.loop = !prefs.loop; keep(); toggles(); if (S.playing()) { stopPlay(); play(); } }
    else if (a === 'metro') { prefs.metro = !prefs.metro; keep(); toggles(); if (S.playing()) { stopPlay(); play(); } }
    else if (a === 'play') play();
    else if (a === 'prevbar') goBar(-1); else if (a === 'nextbar') goBar(1);
    else if (a === 'prevchord') goChord(-1); else if (a === 'nextchord') goChord(1);
    else if (a === 'chordleft') shiftChord(-1); else if (a === 'chordright') shiftChord(1);
    else if (a === 'wordleft') shiftWord(-1); else if (a === 'wordright') shiftWord(1);
    else if (a === 'print') window.print();
    else if (a === 'mei') download(leadMei, (song || 'sheet') + '.mei', 'application/xml');
    else if (a === 'pianomei') { if (pianoMei) download(pianoMei, (song || 'sheet') + '-piano.mei', 'application/xml'); }
    else if (a === 'midi') { var bin = atob(tk.renderToMIDI()), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); download(u, (song || 'sheet') + '.mid', 'audio/midi'); }
    // the left hand
    else if (a === 'lhdown' || a === 'lhup') tweak(function (x) { x.low = clamp((x.low == null ? 36 : x.low) + (a === 'lhup' ? 12 : -12), 24, 60); });
    else if (a === 'lhpedal') tweak(function (x) { if (x.pedal) delete x.pedal; else x.pedal = true; });
    else if (a === 'lhend') tweak(function (x) { if (x.end === false) delete x.end; else x.end = false; });
    else if (a === 'lhwalk') tweak(function (x) { if (x.walk || x.passing === 2) { delete x.walk; x.passing = 1; } else { x.walk = true; x.passing = 2; } });
    else if (a === 'lhshuffle') tweak(function (x) { x.seed = 1 + Math.floor(Math.random() * 99999); });
    else if (a === 'writeout') {
      if (!lh || lh.written) return;
      edit(function () { sheet.left = lh.events.map(function (e) { return {p: e.p ? e.p.slice() : null, d: e.d}; }); });
      toast('The left hand is notes of its own now: click one to change it. Undo (Ctrl Z) goes back to the pattern.');
    }
    else if (a === 'rhauto') { if (hand === 'n' && ns.some(function (m) { return m.h; })) edit(function () { ns.forEach(function (m) { delete m.h; }); }); }
    else if (a === 'unwrite') { if (sheet.left) { edit(function () { delete sheet.left; }); toast('The left hand follows the chords and the pattern again.'); } }
    else if (a === 'regenbar') {
      var gen = M.accompany(sheet);
      if (!sheet.left || !gen) { toast('The sheet has no pattern to make this bar from: choose one after "Back to the pattern".'); return; }
      var p1 = place(timeOf(lo(), L)), p2 = place(Math.max(timeOf(lo(), L), timeOf(hi() + 1, L) - 1));
      edit(function () {
        var part = M.sliceEvents(gen.events, p1.start, p2.end); if (part.length) delete part[0].tie;
        sheet.left = M.replaceRange(sheet.left, p1.start, p2.end, part);
        if (hand === 'l') sel = anchor = indexAt(sheet.left, p1.start);
      });
    }
    // the recording
    else if (a === 'recfrom') {
      var au = $('audio'); if ($('audiocard').hidden) return;
      if (!au.paused) { au.pause(); return; }
      stopPlay(); au.playbackRate = +$('recRate').value || 1;
      try { au.currentTime = Math.max(0, secondsAt(selTime()) - 0.12); } catch (e) {}
      au.play();
    }
    else if (a === 'recplay') { var au2 = $('audio'); if (au2.paused) { stopPlay(); au2.playbackRate = +$('recRate').value || 1; au2.play(); } else au2.pause(); }
    else if (a === 'recnote') {
      var ti = timeAt($('audio').currentTime), ix = indexAt(sheet.notes, Math.max(0, ti)); if (hand !== 'n') setHand('n'); select(ix, {quiet: true});
    }
    else if (a === 'follow') { prefs.follow = !prefs.follow; keep(); recPanel(); follow(); }
    else if (a === 'syncset') {
      var sec = Math.round($('audio').currentTime * 100) / 100, t = selTime();
      edit(function () { setSyncs(syncs().filter(function (x) { return x[0] !== t; }).concat([[t, sec]]).sort(function (x, y) { return x[0] - y[0]; })); });
      toast('Set: this note is at ' + sec.toFixed(2) + ' s of the recording. Two or more places make it follow closely.');
    }
    else if (a === 'syncclear') { if (syncs().length) edit(function () { setSyncs(null); }); }
    else if (a === 'toapp') toApp(false); else if (a === 'toappwrite') toApp(true); else if (a === 'toappclose') $('toapp').hidden = true;
  }
  function toggles() {
    var on = function (id, v) { $(id).classList.toggle('on', !!v); };
    on('counts', prefs.counts); on('keysshow', prefs.keys); on('playMel', prefs.mel); on('playCh', prefs.acc); on('loop', prefs.loop); on('metro', prefs.metro);
    $('zoomv').textContent = Math.round(prefs.zoom * 100) + '%';
    document.body.classList.toggle('no-keys', !prefs.keys);
    document.documentElement.dataset.theme = prefs.theme || (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    $('speed').value = String(prefs.speed); $('tone').value = prefs.tone;
  }
  function noteIcon(d) {   // a small picture of a note length, for its button
    var base = d >= 16 ? 1 : d >= 8 ? 2 : d >= 4 ? 4 : d >= 2 ? 8 : 16, dot = d === 3 || d === 6 || d === 12, hollow = base <= 2;
    var s = '<svg viewBox="0 0 24 26" width="22" height="24" aria-hidden="true"><ellipse cx="9" cy="20" rx="4.6" ry="3.2" transform="rotate(-22 9 20)" ' +
      (hollow ? 'fill="none" stroke="currentColor" stroke-width="1.7"' : 'fill="currentColor"') + '/>';
    if (base > 1) s += '<path d="M13.2 19V3.5" stroke="currentColor" stroke-width="1.5" fill="none"/>';
    if (base >= 8) s += '<path d="M13.2 3.5c.6 3.6 5 4.2 4.6 8.6" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/>';
    if (base >= 16) s += '<path d="M13.2 8c.6 3.6 5 4.2 4.6 8.6" stroke="currentColor" stroke-width="1.5" fill="none" stroke-linecap="round"/>';
    if (dot) s += '<circle cx="' + (base >= 8 ? 20.5 : 17.5) + '" cy="20" r="1.5" fill="currentColor"/>';
    return s + '</svg>';
  }

  // ---- wiring
  function init() {
    M.KEYS.forEach(function (k) { var o = document.createElement('option'); o.textContent = k; $('key').appendChild(o); });
    M.DUR_BUTTONS.forEach(function (d) {
      var b = document.createElement('button'); b.innerHTML = noteIcon(d[0]); b.title = d[1]; b.dataset.d = d[0]; b.onclick = function () { setDur(d[0]); b.blur(); }; $('durs').appendChild(b);
    });
    document.querySelectorAll('button[data-act]').forEach(function (b) { b.onclick = function () { act(b.dataset.act); b.blur(); }; });
    document.querySelectorAll('#lhScope button').forEach(function (b) { b.onclick = function () {
      var n = hand === 'n' && sheet && sheet.notes[sel], to = b.dataset.scope; b.blur();
      if (n && n.lh) {   // this note already starts a change: the buttons say how far it reaches
        if (to === 'song') toast('This note starts a pattern of its own. Take it out (✕ in the list below) to follow the song\'s pattern here.');
        else if ((n.lh['for'] === 'bar') !== (to === 'bar')) edit(function () { if (to === 'bar') n.lh['for'] = 'bar'; else delete n.lh['for']; });
        return;
      }
      scope = to; scopeFor = sel; lhPanel();
    }; });
    document.querySelectorAll('#rhAdd button').forEach(function (b) { b.onclick = function () { b.blur(); setRight(+b.dataset.add); }; });
    document.querySelectorAll('#rhOn button').forEach(function (b) { b.onclick = function () { b.blur(); setRight((sheet.rh && sheet.rh.add) || 1, b.dataset.on); }; });
    buildKeys(); toggles();
    $('music').addEventListener('click', function (e) {
      var g = e.target.closest ? e.target.closest('g.note, g.rest, g.chord') : null;
      if (!g || !sheet) return;
      var m = /^([nlv])(\d+)(?:_\d+)?(?:k(\d+))?$/.exec(g.id); if (!m) return;
      if (m[1] === 'n') { if (hand !== 'n') { setHand('n'); anchor = +m[2]; } select(+m[2], {extend: e.shiftKey}); return; }
      if (m[1] === 'v') { if (hand !== 'v') { setHand('v'); anchor = +m[2]; } select(+m[2], {extend: e.shiftKey}); return; }
      if (!(lh && lh.written)) {   // the pattern's notes are not edited one by one: go to the melody note over it
        setHand('n'); select(indexAt(sheet.notes, timeOf(+m[2], lh.events)), {quiet: true});
        if (!toldPattern) { toldPattern = true; toast('The left hand follows the chords and its pattern. To change single notes, "Write it out as notes".'); }
        return;
      }
      var k = m[3] === undefined ? -1 : +m[3], same = hand === 'l' && sel === +m[2] && head === k && !e.shiftKey;
      if (hand !== 'l') { setHand('l'); anchor = +m[2]; }
      select(+m[2], {extend: e.shiftKey, keepHead: true}); head = same ? -1 : k; mark();
    });
    function headField(id, fn) { $(id).addEventListener('change', function () { edit(function () { fn($(id).value); }); }); }
    headField('title', function (v) { sheet.title = v; }); headField('key', function (v) { sheet.key = v; }); headField('mode', function (v) { sheet.mode = v; });
    headField('timeN', function (v) { sheet.time = [Math.max(1, +v || 4), sheet.time[1]]; }); headField('timeD', function (v) { sheet.time = [sheet.time[0], +v]; });
    headField('tempo', function (v) { sheet.tempo = clamp(+v || 90, 20, 320); }); headField('pickup', function (v) { sheet.pickup = Math.max(0, Math.round((+v || 0) * 2)); });
    $('message').addEventListener('change', function () { edit(function () { sheet.message = $('message').value; }); });
    $('chord').addEventListener('change', function () { setChordText($('chord').value); });
    $('mark').addEventListener('change', function () { var v = $('mark').value.trim(); noteField('mark', v); });
    $('noteTempo').addEventListener('change', function () { var v = parseInt($('noteTempo').value, 10); noteField('bpm', v ? clamp(v, 20, 320) : 0); });
    $('chordClear').addEventListener('click', function () { setChordText(''); });
    (function buildChordUi() {
      function mk(parent, label, fn, cls) {
        var b = document.createElement('button'); b.type = 'button'; if (cls) b.className = cls;
        b.textContent = label; b.onclick = function () { fn(); b.blur(); }; parent.appendChild(b); return b;
      }
      function lbl(parent, text) { var s = document.createElement('span'); s.className = 'ce-lbl'; s.textContent = text; parent.appendChild(s); }
      var rRow = $('ceRoot'), qRow = $('ceQual'), bRow = $('ceBass');
      lbl(rRow, 'Root');
      var rootBtns = M.ROOTS.map(function (r) { return mk(rRow, r, function () { editChordPart(function (p) { p.root = r; p.acc = ''; }); }, 'note'); });
      var flat = mk(rRow, '♭', function () { editChordPart(function (p) { if (p.root) p.acc = p.acc === 'b' ? '' : 'b'; }); }, 'note');
      var sharp = mk(rRow, '♯', function () { editChordPart(function (p) { if (p.root) p.acc = p.acc === '#' ? '' : '#'; }); }, 'note');
      lbl(qRow, 'Type');
      var qualBtns = M.QUALITIES.map(function (qq) { return [qq[0], mk(qRow, qq[1], function () { editChordPart(function (p) { p.quality = qq[0]; }); })]; });
      lbl(bRow, 'Bass');
      var bassNone = mk(bRow, 'none', function () { editChordPart(function (p) { p.bass = ''; p.bassAcc = ''; }); });
      var bassBtns = M.ROOTS.map(function (r) { return mk(bRow, r, function () { editChordPart(function (p) { p.bass = r; p.bassAcc = ''; }); }, 'note'); });
      var bassFlat = mk(bRow, '♭', function () { editChordPart(function (p) { if (p.bass) p.bassAcc = p.bassAcc === 'b' ? '' : 'b'; }); }, 'note');
      var bassSharp = mk(bRow, '♯', function () { editChordPart(function (p) { if (p.bass) p.bassAcc = p.bassAcc === '#' ? '' : '#'; }); }, 'note');
      ceUi = {lastKey: '', keyBtns: [], rootBtns: rootBtns, flat: flat, sharp: sharp, qualBtns: qualBtns,
        bassNone: bassNone, bassBtns: bassBtns, bassFlat: bassFlat, bassSharp: bassSharp};
    })();
    $('comment').addEventListener('change', function () { var n = sheet.notes[sel], v = $('comment').value.trim(); if (hand === 'n' && n && (n.c || '') !== v) edit(function () { if (v) n.c = v; else delete n.c; }); });
    ['chord', 'comment', 'lhPat'].forEach(function (id) { $(id).addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === 'Escape') $(id).blur();
      else if (e.key === 'Tab' && id === 'chord') { e.preventDefault(); $(id).blur(); goBar(e.shiftKey ? -1 : 1); }   // on to the next bar's chord
    }); });
    // the pattern as text, and how long its steps are
    function ownPattern() {
      var text = $('lhPat').value.trim(), cur = target() || inEffect() || {};
      if (!M.parsePattern(text).length) { toast('A pattern needs at least one note: 1, 3, 5, 7, 8, 10, 12, c or C.'); lhPanel(); return; }
      if (text === cur.pat && +$('lhRate').value === (cur.rate | 0)) return;
      var a = {pat: text, rate: +$('lhRate').value, low: cur.low == null ? 36 : cur.low};
      if (cur.pedal && a.rate) a.pedal = true; if (cur.end === false) a.end = false;
      setPattern(a);
    }
    $('lhPat').addEventListener('change', ownPattern); $('lhRate').addEventListener('change', ownPattern);
    // words: Space or Enter goes to the next note, "-" marks that the word goes on and goes to the next note
    function commitWord(inp) {
      var i = +inp.dataset.for, v = +inp.dataset.verse, arr = hand === 'v' ? (sheet.voice2 || []) : sheet.notes, n = arr[i], val = inp.value.trim();
      if (!n || n.p == null || ((n.w && n.w[v]) || '') === val) return;
      edit(function () { n.w = n.w || ['']; while (n.w.length <= v) n.w.push(''); n.w[v] = val; });
    }
    $('verses').addEventListener('change', function (e) { if (e.target.dataset.verse !== undefined) commitWord(e.target); });
    $('verses').addEventListener('keydown', function (e) {
      var inp = e.target; if (inp.dataset.verse === undefined) return;
      if (e.key === 'Escape') { inp.blur(); return; }
      if (e.key !== ' ' && e.key !== 'Enter' && e.key !== '-') return;
      e.preventDefault();
      if (e.key === '-' && inp.value.trim()) inp.value = inp.value.trim().replace(/-$/, '') + '-';
      var v = inp.dataset.verse, arr = hand === 'v' ? (sheet.voice2 || []) : sheet.notes; commitWord(inp);
      var j = sel + 1; while (j < arr.length && arr[j].p == null) j++;
      if (j < arr.length) { select(j, {quiet: true}); var nx = $('verses').querySelector('input[data-verse="' + v + '"]'); nx.value = (arr[j].w && arr[j].w[v]) || ''; nx.focus(); nx.select(); }
    });
    $('speed').addEventListener('change', function () { prefs.speed = +$('speed').value || 1; keep(); if (S.playing()) { stopPlay(); play(); } });
    $('tone').addEventListener('change', function () { prefs.tone = $('tone').value; keep(); });
    $('recRate').addEventListener('change', function () { $('audio').playbackRate = +$('recRate').value || 1; });
    $('audio').addEventListener('play', function () { stopPlay(); follow(); recBar(); });
    ['pause', 'ended', 'timeupdate', 'loadedmetadata', 'durationchange', 'seeked'].forEach(function (ev) { $('audio').addEventListener(ev, recBar); });
    $('recSeek').addEventListener('input', function () {
      var au = $('audio'); if (!au.duration) return;
      try { au.currentTime = $('recSeek').value / 1000 * au.duration; } catch (e) {}
      recBar();
    });
    $('recSeek').addEventListener('change', function () { $('recSeek').blur(); });
    document.addEventListener('change', function (e) { if (e.target.tagName === 'SELECT') e.target.blur(); });   // the keys go to the sheet again
    // menus
    document.querySelectorAll('button[data-menu]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation(); var m = b.parentNode, open = m.classList.contains('open');
        document.querySelectorAll('.menu.open').forEach(function (x) { x.classList.remove('open'); });
        if (!open) { m.classList.add('open'); if (b.dataset.menu === 'versions') versions(); }
      });
    });
    document.addEventListener('click', function () { document.querySelectorAll('.menu.open').forEach(function (x) { x.classList.remove('open'); }); });
    $('help').addEventListener('click', function (e) { if (e.target === $('help')) $('help').hidden = true; });

    document.addEventListener('keydown', function (e) {
      var t = e.target.tagName, k = e.key, ctrl = e.ctrlKey || e.metaKey, done = true;
      if (k === 'Escape') { if (!$('toapp').hidden) $('toapp').hidden = true; else if (!$('help').hidden) $('help').hidden = true; else if (t !== 'INPUT' && t !== 'TEXTAREA' && sheet) { anchor = sel; head = -1; mark(); } return; }
      if (t !== 'INPUT' && t !== 'TEXTAREA' && !ctrl && !e.altKey && (k === 'o' || k === 'O')) { e.preventDefault(); $('find').focus(); $('find').select(); return; }
      if (t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || !sheet || !$('toapp').hidden) return;
      var chordKeys = e.altKey && !ctrl && hand === 'n';   // Alt and a key: chords
      if (ctrl && k.toLowerCase() === 'z') act(e.shiftKey ? 'redo' : 'undo');
      else if (ctrl && k.toLowerCase() === 'y') act('redo');
      else if (ctrl && k.toLowerCase() === 'c') copyNotes(false);
      else if (ctrl && k.toLowerCase() === 'x') copyNotes(true);
      else if (ctrl && k.toLowerCase() === 'v') paste();
      else if (ctrl && k.toLowerCase() === 'd') act('copybar');
      else if (ctrl && k.toLowerCase() === 'a') { anchor = 0; sel = list().length - 1; mark(); }
      else if (k === '?') act('help');
      else if (chordKeys && e.shiftKey && (k === 'ArrowLeft' || k === 'ArrowRight')) shiftWord(k === 'ArrowRight' ? 1 : -1);
      else if (chordKeys && (k === 'ArrowLeft' || k === 'ArrowRight')) shiftChord(k === 'ArrowRight' ? 1 : -1);
      else if (k === 'ArrowLeft') select(sel - 1, {extend: e.shiftKey}); else if (k === 'ArrowRight') select(sel + 1, {extend: e.shiftKey});
      else if (k === 'Home') select(0, {extend: e.shiftKey}); else if (k === 'End') select(list().length - 1, {extend: e.shiftKey});
      else if (k === 'Tab') goBar(e.shiftKey ? -1 : 1);
      else if (k === ' ') act('play');
      else if (chordKeys && (/^[a-gA-G]$/.test(k) || /^[1-8]$/.test(k) || k === 'Delete' || k === 'Backspace' || k === 'Enter')) {
        e.preventDefault();
        if (/^[a-gA-G]$/.test(k)) { $('chord').value = k.toUpperCase(); $('chord').focus(); }
        else if (/^[1-8]$/.test(k)) { var kc = keyList(); if (kc[+k - 1]) setChordText(kc[+k - 1]); }
        else if (k === 'Enter') { $('chord').focus(); $('chord').select(); }
        else setChordText('');
      }
      else if (ctrl) { if (k === 'ArrowUp') step(1, 'oct'); else if (k === 'ArrowDown') step(-1, 'oct'); else done = false; }
      else if (e.altKey) done = false;
      else if (k === 'l' || k === 'L') act('loop'); else if (k === 'm' || k === 'M') act('metro'); else if (k === 'p' || k === 'P') act('recfrom');
      else if (k === '[' && hand === 'n') goChord(-1); else if (k === ']' && hand === 'n') goChord(1);
      else if (k === '{' && hand === 'n') shiftChord(-1); else if (k === '}' && hand === 'n') shiftChord(1);
      else if (k === '<' && hand === 'n') shiftWord(-1); else if (k === '>' && hand === 'n') shiftWord(1);
      else if (k === 'ArrowUp') step(1, e.shiftKey ? 'semi' : ''); else if (k === 'ArrowDown') step(-1, e.shiftKey ? 'semi' : '');
      else if (k >= '3' && k <= '7') setDur({3: 1, 4: 2, 5: 4, 6: 8, 7: 16}[k]);
      else if (k === '.') { var ns = chosen(), map = {2: 3, 3: 2, 4: 6, 6: 4, 8: 12, 12: 8}; if (ns.some(function (x) { return map[x.d]; })) edit(function () { ns.forEach(function (x) { if (map[x.d]) x.d = map[x.d]; }); }); }
      else if (/^[a-gA-G]$/.test(k)) letter(k, hand === 'l' && e.shiftKey);
      else if (k === 'r' || k === 'R') act('rest'); else if (k === 'n' || k === 'N' || k === 'Insert') act('after');
      else if (k === 't' || k === 'T') act('tie');
      else if (k === '8') act('triplet');
      else if (k === 's' || k === 'S') act('split'); else if (k === 'j' || k === 'J') act('merge'); else if (k === 'Delete' || k === 'Backspace') act('del');
      else if (k === 'Enter' && hand === 'n') { var inp = $('verses').querySelector('input:not(:disabled)'); if (inp) { inp.focus(); inp.select(); } }
      else if ((k === 'h' || k === 'H') && hand === 'n') { $('chord').focus(); $('chord').select(); }
      else done = false;
      if (done) e.preventDefault();
    });
    var rt; window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(render, 200); });
    window.addEventListener('beforeunload', function (e) { if (dirty || saving) { save(); e.preventDefault(); e.returnValue = ''; } });
    $('song').addEventListener('change', function () { open($('song').value); });
    $('recWhich').addEventListener('change', function () { try { localStorage.setItem('leadSheetRec:' + song, $('recWhich').value); } catch (e) {} chooseRec($('recWhich').value); });
    $('find').addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { $('find').value = ''; $('find').blur(); }
      else if (e.key === 'Enter' && $('find').value.trim()) { e.preventDefault(); find($('find').value.trim()); }
    });
    $('toapp').addEventListener('click', function (e) { if (e.target === $('toapp')) $('toapp').hidden = true; });
    fetch('/api/list').then(function (r) { return r.json(); }).then(function (songs) {
      songs.forEach(function (s) { option(s.song, s.title); });
      var want = new URLSearchParams(location.search).get('song');
      if (songs.some(function (s) { return s.song === want; })) open(want);
      else if (want) find(want);
      else if (songs.length) open(songs[0].song);
      else { block('', 'Type a hymn’s number at the top, like NS1, and press Enter.'); $('find').focus(); }
    });
    setInterval(poll, 1500);
  }
  // the versions kept before each save: any of them can be brought back (and Undo returns to the present one)
  function versions() {
    var box = $('versions'); box.innerHTML = '<div class="empty">Looking…</div>';
    fetch('/api/history' + q()).then(function (r) { return r.json(); }).then(function (names) {
      box.innerHTML = names.length ? '' : '<div class="empty">No earlier versions yet: one is kept at every save.</div>';
      if (inApp && isDraft) {
        var f = document.createElement('button'); f.innerHTML = 'Start again from the app’s sheet<small>this draft stays in the list below</small>';
        f.onclick = function () { fetch('/api/fresh' + q(), {method: 'POST', body: '{}'}).then(function () { dirty = false; open(song); toast('The app’s sheet is open. Your draft is among the Versions.'); }); };
        box.appendChild(f);
      }
      names.slice(0, 60).forEach(function (v) {
        var m = /^(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)$/.exec(v), b = document.createElement('button');
        var when = m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null;
        b.innerHTML = when ? when.toLocaleDateString([], {month: 'short', day: 'numeric'}) + ', ' + when.toLocaleTimeString([], {hour: '2-digit', minute: '2-digit', second: '2-digit'}) + '<small>bring this version back</small>' : M.esc(v);
        b.onclick = function () {
          fetch('/api/history' + q() + '&v=' + encodeURIComponent(v)).then(function (r) { return r.json(); }).then(function (j) {
            if (!j.sheet) { toast('That version could not be read.'); return; }
            edit(function () { sheet = tidy(j.sheet); setHand('n'); sel = anchor = 0; }); fields();
            toast('That version is back. Undo (Ctrl Z) returns to the one before.');
          });
        };
        box.appendChild(b);
      });
    }).catch(function () { box.innerHTML = '<div class="empty">The server does not answer.</div>'; });
  }
  // ---- any hymn by its number: its draft, else the app's sheet (server.py find); a four-part sheet is never shown
  function option(id, title) {
    if (Array.prototype.some.call($('song').options, function (o) { return o.value === id; })) return;
    var o = document.createElement('option'); o.value = id; o.textContent = title + ' (' + id + ')'; $('song').appendChild(o); if (id === song) $('song').value = id;
  }
  function block(name, why) {
    sheet = null; song = ''; dirty = false; $('audio').pause(); $('audiocard').hidden = true; $('song').value = '';
    $('blockedTitle').textContent = name ? name + ' is not opened here' : 'Lead sheet editor'; $('blockedText').textContent = why; $('blocked').hidden = false; document.body.classList.add('none');
  }
  function find(text) {
    if (dirty || saving) { save(); setTimeout(function () { find(text); }, 200); return; }
    fetch('/api/find?q=' + encodeURIComponent(text)).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.song) { toast(j.error); if (!sheet) block('', j.error); return; }
      $('find').value = ''; $('find').blur(); open(j.song);
      if (j.asked) toast(j.asked + ' is sung to ' + j.song + '’s sheet, so that one is open.');
    }).catch(function () { status('The server does not answer', 'warn'); });
  }
  // the piano part a sheet of the app starts with ("guitar/folk/8 rh=1:beat") as the page's acc and rh, and back ('' for a pattern of one's own)
  function withHands(s, text) {
    var m = /^(\w+)\/(\w+)\/(\w+)(?:\s+rh=([012]):(\w+))?$/.exec(text), fam = m && M.styles(s).find(function (f) { return f.id === m[1]; }), kind = fam && fam.kinds.find(function (k) { return k.id === m[2]; });
    var r = kind && (kind.rhythms.find(function (x) { return x.id === m[3]; }) || kind.rhythms.find(function (x) { return m[3] === 'beat' && x.rate === M.beatLen(s); }));
    if (!r) return;
    s.acc = {pat: r.pat, rate: r.rate, low: r.low, style: m[1] + '/' + m[2]};
    STYLE_FLAGS.forEach(function (k) { if (r[k] != null) s.acc[k] = copy(r[k]); });
    if (+m[4]) s.rh = {add: +m[4], on: m[5]};
  }
  function handsOf(s) {
    var a = s.acc, p = a && a.pat && a.style ? a.style.split('/') : null, fam = p && M.styles(s).find(function (f) { return f.id === p[0]; }), kind = fam && fam.kinds.find(function (k) { return k.id === p[1]; });
    var r = kind && kind.rhythms.find(function (x) { return x.rate === a.rate && x.pat === a.pat; });
    return r ? a.style + '/' + r.id + (s.rh && s.rh.add ? ' rh=' + s.rh.add + ':' + (s.rh.on || 'chord') : '') : '';
  }
  // Save to app: first what would change, bar by bar, then (write) it is written
  var WORDS = {'taken out': 'this bar is taken out', 'new': 'a new bar'};
  function toApp(write) {
    if (!sheet) return;
    if (dirty || saving) { if (!saving) save(); setTimeout(function () { toApp(write); }, 150); return; }
    fetch('/api/app' + q()).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.sheet) { toast(j.error || 'The app’s sheet could not be read.'); return; }
      var h = handsOf(sheet), b = copy(j.sheet), left = rest(sheet); if (left === rest(b)) left = 0; if (j.hands) { withHands(b, j.hands); if (handsOf(b) === h) h = ''; }   // (the same part under another name)
      return fetch('/api/toapp' + q(), {method: 'POST', body: JSON.stringify({base: M.toMei(tidy(j.sheet)), cur: M.toMei(sheet), md5: j.md5, hands: h, write: write})}).then(function (r) { return r.json(); }).then(function (r) {
        if (left && r.changes) r.note = ['The song now ends in the middle of a bar: a note is too long or too short somewhere, and every bar after it is shifted. Look at the first bar in the list.', r.note].filter(Boolean).join(' ');
        shown(r);
      });
    }).catch(function () { toast('The server does not answer.'); });
    function rest(s) { return (M.total(s.notes) + M.gridOff(s)) % M.barLen(s); }
    function shown(r) {
      if (!r.changes) { $('toapp').hidden = true; toast(r.error || 'It could not be saved.'); return; }
      if (r.written) {
        $('toapp').hidden = true; status('In the app ' + now());
        toast(song + ' is in the app’s sheets now.' + (r.database ? ' Its key or time changed: tell Claude, the hymn’s page shows it too.' : '') + ' Claude still has to commit it.'); return;
      }
      if (!r.changes.length) { $('toapp').hidden = true; toast('The app’s sheet is already like this one: nothing to save.'); return; }
      $('toappTitle').textContent = 'What changes in ' + song;
      $('toappNote').hidden = !r.note; $('toappNote').textContent = r.note || '';
      $('toappList').innerHTML = r.changes.map(function (c) {
        return '<div><b>' + (c.bar ? 'Bar ' + M.esc(c.bar) : 'Song') + '</b><span>' + c.what.map(function (w) { return M.esc(WORDS[w] || w); }).join(', ') +
          (c.from || c.to ? '<small>' + (c.from ? M.esc(c.from) + ' → ' : '') + M.esc(c.to || '') + '</small>' : '') + '</span></div>';
      }).join('');
      $('toappMore').textContent = r.error || [r.words ? r.words + (r.words === 1 ? ' word moves' : ' words move') + ' to the start of the tied or slurred note.' : '',
        r.hard ? 'The app makes this song’s Hard chords from your chords from now on.' : ''].filter(Boolean).join(' ');
      $('toappWrite').hidden = !!r.error; $('toapp').hidden = false; (r.error ? $('toappClose') : $('toappWrite')).focus();
    }
  }
  function open(name, tries) {
    if (dirty || saving) {   // first the last change of this song: one made while a save was under way would be lost
      if (!saving) save();
      opening = name;
      if ((tries | 0) < 60) { setTimeout(function () { if (opening === name) open(name, (tries | 0) + 1); }, 50); return; }
      toast('The last change to ' + song + ' could not be saved: is the server running?'); $('song').value = song; return;
    }
    opening = '';
    stopPlay(); $('audio').pause(); song = name; $('song').value = name; history.replaceState(null, '', '?song=' + encodeURIComponent(name)); sheet = null; load(false);
  }
  // for the console and for tests
  window.leadSheet = {mei: function () { return leadMei; }, piano: function () { return pianoMei; }, sheet: function () { return sheet; },
    select: select, act: act, state: function () { return {sel: sel, anchor: anchor, hand: hand, head: head, scope: scope}; }};
  // Verovio's runtime may be ready before or after this script runs (it is cached after the first visit): try until it is
  (function boot() {
    try { tk = new verovio.toolkit(); } catch (e) { tk = null; setTimeout(boot, 100); return; }
    render();
  })();
  init();
})();
