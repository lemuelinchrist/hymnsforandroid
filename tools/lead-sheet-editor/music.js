// The lead sheet's logic, with no page in it: keys and chords, bars, MEI, the left hand made from the chords.
// The page (editor.js) and the tests (test_music.js, under Node) both use it: LeadSheet.toMei(sheet), .accompany(sheet) ...
//
// A sheet is a list of notes (README.md: leadsheet.json). Times are in sixteenths: `t` counts from the first note,
// `g` ("grid") counts from the start of the first bar, so that a bar line is always at a multiple of the bar length.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.LeadSheet = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var KEYS = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb'];
  var PC = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
  var LETTERS = 'cdefgab', NATURAL = [0, 2, 4, 5, 7, 9, 11];
  var SHARP = [['c', 0], ['c', 1], ['d', 0], ['d', 1], ['e', 0], ['f', 0], ['f', 1], ['g', 0], ['g', 1], ['a', 0], ['a', 1], ['b', 0]];
  var FLAT = [['c', 0], ['d', -1], ['d', 0], ['e', -1], ['e', 0], ['f', 0], ['g', -1], ['g', 0], ['a', -1], ['a', 0], ['b', -1], ['b', 0]];
  var SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  var FIFTHS = {0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1};
  var DUR = {16: ['1', 0], 12: ['2', 1], 8: ['2', 0], 6: ['4', 1], 4: ['4', 0], 3: ['8', 1], 2: ['8', 0], 1: ['16', 0]};
  var DUR_BUTTONS = [[1, '16th'], [2, '8th'], [3, '8th.'], [4, 'Quarter'], [6, 'Quarter.'], [8, 'Half'], [12, 'Half.'], [16, 'Whole']];
  var ROOTS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  var QUALITIES = [['', 'maj'], ['m', 'm'], ['7', '7'], ['maj7', 'maj7'], ['m7', 'm7'], ['6', '6'], ['9', '9'], ['add9', 'add9'],
    ['sus4', 'sus4'], ['sus2', 'sus2'], ['7sus4', '7sus4'], ['dim', 'dim'], ['dim7', 'dim7'], ['m7b5', 'm7b5'], ['aug', 'aug']];
  var ACCID = {'-2': 'ff', '-1': 'f', '0': 'n', '1': 's', '2': 'x'}, ACCID_GES = {'-2': 'ff', '-1': 'f', '1': 's', '2': 'ss'};

  function mod12(x) { return ((x % 12) + 12) % 12; }
  function accOf(a) { return a === '#' || a === '♯' ? 1 : a === 'b' || a === '♭' ? -1 : 0; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function len(n) { return Math.max(1, n.d | 0); }
  function isRest(n) { return n.p == null || (Array.isArray(n.p) && !n.p.length); }
  // Low interval limits: a close interval low on the piano sounds muddy (a third under C3 growls, worse on a phone speaker). For each
  // pair of neighbouring notes of a left-hand chord, the lower note must be at least LIL[interval] (MIDI); otherwise the upper note
  // goes up an octave (on past a note it would double; left out when that is above G4). Octaves of the bass stay as they are,
  // and fifths too unless the lower note is below B♭1 (34).
  var LIL = {1: 52, 2: 51, 3: 48, 4: 46, 5: 45, 6: 46, 7: 34, 8: 41, 9: 41, 10: 41, 11: 41};
  function clearLow(ps) {
    var p = ps.slice().sort(function (a, b) { return a - b; });
    for (var guard = 0; guard < 12; guard++) {
      var bad = -1;
      for (var i = 1; i < p.length; i++) {
        var iv = p[i] - p[i - 1];
        if ((p[i] - p[0]) % 12 === 0) continue;   // the bass again an octave up: open and clear, it stays
        if (iv > 0 && iv < 12 && p[i - 1] < LIL[iv]) { bad = i; break; }
      }
      if (bad < 0) break;
      var q = p[bad] + 12; while (p.indexOf(q) >= 0) q += 12;
      var rest = p.slice(0, bad).concat(p.slice(bad + 1));
      p = (q <= 67 ? rest.concat([q]) : rest).sort(function (a, b) { return a - b; });
    }
    return p;
  }
  function pitchesOf(n) { return isRest(n) ? [] : Array.isArray(n.p) ? n.p.slice().sort(function (a, b) { return a - b; }) : [n.p]; }
  function samePitches(a, b) { var x = pitchesOf(a), y = pitchesOf(b); return x.length > 0 && x.length === y.length && x.every(function (p, i) { return p === y[i]; }); }

  // ---- chords
  function splitChord(s) {
    var m = /^([A-G])([#b♯♭]?)(.*?)(?:\/([A-G])([#b♯♭]?))?$/.exec((s || '').trim());
    if (!m) return null;
    var normAcc = function (a) { return a === '♯' ? '#' : a === '♭' ? 'b' : a; };
    return {root: m[1], acc: normAcc(m[2]), quality: m[3].replace(/♭/g, 'b').replace(/♯/g, '#'), bass: m[4] || '', bassAcc: normAcc(m[5] || '')};
  }
  function symbolic(ch) {   // the app's sheets write ♯ and ♭ (the viewer moves the chords for the guitar by them)
    return (ch || '').replace(/^([A-G])([#b])/, function (m, l, a) { return l + (a === '#' ? '♯' : '♭'); }).replace(/\/([A-G])([#b])/, function (m, l, a) { return '/' + l + (a === '#' ? '♯' : '♭'); });
  }
  function composeChord(p) { return p.root ? p.root + p.acc + p.quality + (p.bass ? '/' + p.bass + p.bassAcc : '') : ''; }
  function trChord(ch, d, flat) {   // `flat` (true/false): spell by the new key; without it, as the chord was written
    return ch.replace(/(^|\/)([A-G])([#b♯♭]?)/g, function (m, pre, l, acc) {
      var pc = mod12(PC[l] + accOf(acc) + d);
      return pre + ((typeof flat === 'boolean' ? flat : (acc === 'b' || acc === '♭')) ? FLAT_NAMES : SHARP_NAMES)[pc];
    });
  }
  // What a chord symbol means: its root and bass, and its tones as [semitones above the root, letters above the root].
  function chordInfo(s) {
    var p = splitChord(s); if (!p || !p.root) return null;
    var q = (p.quality || '').trim().replace(/°/g, 'dim').replace(/^\+/, 'aug').replace(/^M(?=7|9|11|13)/, 'maj');   // as the app's sheets print them
    var r = mod12(PC[p.root] + accOf(p.acc));
    var minor = q.indexOf('m') === 0 && q.indexOf('maj') !== 0, dim = q.indexOf('dim') === 0;
    var third = q.indexOf('sus2') >= 0 ? [2, 1] : q.indexOf('sus') >= 0 ? [5, 3] : (minor || dim) ? [3, 2] : [4, 2];
    var fifth = (dim || q.indexOf('b5') >= 0) ? [6, 4] : (q.indexOf('aug') === 0 || q.indexOf('#5') >= 0 || q === '+') ? [8, 4] : [7, 4];
    var tones = [[0, 0], third, fifth], add = /add/.test(q), six = /6/.test(q);
    if (q.indexOf('dim7') >= 0) tones.push([9, 6]);
    else if (/maj(7|9|11|13)/.test(q)) tones.push([11, 6]);
    else if (/7/.test(q) || (/9|11|13/.test(q) && !add && !six)) tones.push([10, 6]);
    else if (six) tones.push([9, 5]);
    return {root: r, bass: p.bass ? mod12(PC[p.bass] + accOf(p.bassAcc)) : r, slash: !!p.bass, tones: tones, ninth: /9/.test(q),
      rootLetter: LETTERS.indexOf(p.root.toLowerCase()), bassLetter: p.bass ? LETTERS.indexOf(p.bass.toLowerCase()) : -1,
      bassAlter: accOf(p.bassAcc), seventh: tones.length > 3};
  }
  // the chord played as a soft block (a click on a chord button; the chords when there is no left hand)
  function chordPitches(s) {
    var c = chordInfo(s); if (!c) return [];
    var notes = [(c.bass >= 9 ? 36 : 48) + c.bass], ivs = c.tones.map(function (t) { return t[0]; });   // bass A2..G#3
    if (c.ninth) ivs.push(14);
    ivs.forEach(function (iv) { var m = 55 + mod12(c.root + iv - 7); if (notes.indexOf(m) < 0) notes.push(m); });   // G3..F#4, close
    return notes;
  }

  // ---- the key
  function tonicPc(sheet) { var k = sheet.key || 'C'; return mod12(PC[k[0]] + accOf(k[1])); }
  function fifths(sheet) {   // sharps (flats negative) of the key signature; a sheet that is not ours gives the number itself
    return typeof sheet.fifths === 'number' ? sheet.fifths : FIFTHS[(tonicPc(sheet) + (sheet.mode === 'minor' ? 3 : 0)) % 12];
  }
  function keyAlter(sheet) {   // the key signature: letter -> -1, 0, 1
    var f = fifths(sheet), a = {c: 0, d: 0, e: 0, f: 0, g: 0, a: 0, b: 0}, i;
    for (i = 0; i < f; i++) a['fcgdaeb'[i]] = 1;
    for (i = 0; i < -f; i++) a['beadgcf'[i]] = -1;
    return a;
  }
  function scalePcs(sheet) { var t = mod12(fifths(sheet) * 7); return [0, 2, 4, 5, 7, 9, 11].map(function (x) { return (t + x) % 12; }); }
  function spell(sheet, p, other) {   // by the key: sharps in sharp keys; `other` writes it the other way, or as it says ('e1': E sharp, 'c-1': C flat)
    if (typeof other === 'string') { var al = +other.slice(1), na = NATURAL[LETTERS.indexOf(other[0])]; if (na != null && mod12(na + al) === mod12(p)) return {pname: other[0], alter: al, oct: Math.floor((p - al) / 12) - 1}; }
    var flat = fifths(sheet) < 0; if (other) flat = !flat;
    var s = (flat ? FLAT : SHARP)[mod12(p)];
    return {pname: s[0], alter: s[1], oct: Math.floor((p - s[1]) / 12) - 1};
  }
  function spellInChord(sheet, p, c) {   // by the chord it belongs to: the third of D is F sharp also in a flat key
    if (!c) return spell(sheet, p);
    var pc = mod12(p), letter = -1;
    if (c.slash && pc === c.bass) letter = c.bassLetter;
    else for (var i = 0; i < c.tones.length; i++) if (mod12(c.root + c.tones[i][0]) === pc) { letter = (c.rootLetter + c.tones[i][1]) % 7; break; }
    if (letter < 0 && mod12(c.root + 2) === pc) letter = (c.rootLetter + 1) % 7;   // warm 9th / 2nd above the root
    if (letter < 0) return spell(sheet, p);
    var alter = mod12(pc - NATURAL[letter] + 6) - 6;
    if (alter < -2 || alter > 2) return spell(sheet, p);
    return {pname: LETTERS[letter], alter: alter, oct: Math.floor((p - alter) / 12) - 1};
  }
  function noteName(sheet, p, other) {
    if (p == null) return 'Rest';
    var s = spell(sheet, p, other); return s.pname.toUpperCase() + (s.alter > 0 ? '♯' : s.alter < 0 ? '♭' : '') + s.oct;
  }
  function keyChords(sheet) {
    var t = tonicPc(sheet), flat = fifths(sheet) < 0 || (sheet.mode === 'minor' && (t === 0 || t === 2 || t === 5 || t === 7));
    var pcs = flat ? FLAT_NAMES : SHARP_NAMES;
    var degs = sheet.mode === 'minor'
      ? [[0, 'm'], [3, ''], [5, 'm'], [7, 'm'], [7, ''], [7, '7'], [8, ''], [10, '']]
      : [[0, ''], [2, 'm'], [4, 'm'], [5, ''], [7, ''], [7, '7'], [9, 'm']];
    return degs.map(function (d) { return pcs[(t + d[0]) % 12] + d[1]; });
  }

  // ---- time and bars
  function barLen(sheet) { return Math.round(sheet.time[0] * 16 / sheet.time[1]); }
  function compound(sheet) { return sheet.time[1] === 8 && sheet.time[0] % 3 === 0; }
  function beatLen(sheet) { return compound(sheet) ? 6 : Math.max(1, Math.round(16 / sheet.time[1])); }
  // sixteenths between the start of the first bar and the first note (an upbeat starts late in its bar)
  function gridOff(sheet) { var bar = barLen(sheet); return sheet.pickup > 0 && sheet.pickup < bar ? bar - sheet.pickup : 0; }
  function onsets(events) { var t = 0; return events.map(function (n) { var s = t; t += len(n); return s; }); }
  function total(events) { var t = 0; events.forEach(function (n) { t += len(n); }); return t; }
  // ---- triplets: three notes with the first marked "tp" are played in the time of two. They keep whole-sixteenth lengths
  // here (so the bars, the chords and the left hand stay on the grid): the three of a span S (4, 8 or 16 sixteenths: an
  // eighth, quarter or half note triplet) are S/3 rounded; the MEI writes them as a real tuplet, and playList plays
  // them evenly.
  var TRIP = {4: 2, 8: 4, 16: 8};   // the span -> the written length of each note
  function tripSplit(S) { var a = Math.round(S / 3), b = Math.round(2 * S / 3); return [a, b - a, S - b]; }
  function fixTriplets(notes) {   // keeps "tp" only where this note and the next two make a triplet, and gives them their lengths
    for (var i = 0; i < notes.length; i++) {
      var n = notes[i];
      if (!n.tp) continue;
      var a = notes[i + 1], b = notes[i + 2], S = a && b ? len(n) + len(a) + len(b) : 0;
      if (!TRIP[S]) { delete n.tp; continue; }
      var sp = tripSplit(S); n.d = sp[0]; a.d = sp[1]; b.d = sp[2]; delete a.tp; delete b.tp; i += 2;
    }
    return notes;
  }
  // ---- moving words: the syllables of notes a..b one sung note to the left (dir -1) or right (+1). A rest or a tied note
  // holds no word and is passed over. A syllable in the way moves on with them, up to the first note with no syllable (a
  // melisma note), which takes up the shift, so the words after it stay where they are; the note the chosen syllables
  // leave becomes a melisma note of the word before. Each verse moves on its own. Changes notes and returns where the
  // chosen syllables are now ({a, b}, and how many other syllables moved: pushed), or null (no free note that way).
  function shiftWords(notes, a, b, dir) {
    var sung = function (i) { return notes[i] && notes[i].p != null && !tied(notes, i); };   // (a tie left over from before a pitch was changed is none)
    var word = function (i, v) { return (notes[i].w && notes[i].w[v]) || ''; };
    var idx = [], nv = 1, m = 0, i, v, k;
    for (i = dir > 0 ? a : b; i >= 0 && i < notes.length; i += dir) if (sung(i)) idx.push(i);
    while (m < idx.length && idx[m] >= a && idx[m] <= b) m++;   // the chosen sung notes come first
    if (!m || idx.length <= m) return null;
    notes.forEach(function (n) { if (n.w && n.w.length > nv) nv = n.w.length; });
    var free = [], pushed = 0;
    for (v = 0; v < nv; v++) {
      var any = false;
      for (k = 0; k < m; k++) if (word(idx[k], v)) any = true;
      if (!any) { free.push(-1); continue; }   // this verse has no word in the chosen notes: left alone
      for (k = m; k < idx.length && word(idx[k], v); k++);
      if (k >= idx.length) return null;
      free.push(k);
    }
    if (free.every(function (f) { return f < 0; })) return null;
    for (v = 0; v < nv; v++) {
      if (free[v] < 0) continue;
      pushed = Math.max(pushed, free[v] - m);
      for (k = free[v]; k > 0; k--) {
        var n = notes[idx[k]]; n.w = n.w || [];
        while (n.w.length <= v) n.w.push('');
        n.w[v] = word(idx[k - 1], v);
        if (n.w[v]) delete n.tie;   // a left-over tie goes, or the word would vanish if the pitches met again
      }
      if (notes[idx[0]].w) notes[idx[0]].w[v] = '';   // (a note whose tie was taken away has no words yet)
    }
    return dir > 0 ? {a: idx[1], b: idx[m], pushed: pushed} : {a: idx[m], b: idx[1], pushed: pushed};
  }
  function triplets(notes) {   // event index -> {k: 0..2, S, W (written length), at (index of the first)}
    var out = {};
    for (var i = 0; i + 2 < notes.length; i++) {
      if (!notes[i].tp) continue;
      var S = len(notes[i]) + len(notes[i + 1]) + len(notes[i + 2]);
      if (!TRIP[S]) continue;
      for (var k = 0; k < 3; k++) out[i + k] = {k: k, S: S, W: TRIP[S], at: i};
      i += 2;
    }
    return out;
  }
  function timing(notes) {   // [{t, d}] in sixteenths, a triplet's notes evenly
    var G = triplets(notes), t = 0, t0 = 0;
    return notes.map(function (n, i) {
      var g = G[i], d = g ? g.S / 3 : len(n), r = {t: t, d: d};
      if (g && g.k === 0) t0 = t;
      t = g ? (g.k === 2 ? t0 + g.S : t + d) : t + d;   // the end of a triplet is exactly on the grid
      return r;
    });
  }
  // A note with "tie" is not sounded again: it is the note before it held on (same pitch), e.g. under a new chord.
  function tied(events, i) { var n = events[i], b = events[i - 1]; return !!(n && b && n.tie && samePitches(n, b)); }

  // Split event `idx` in `list`: at the next barline when it crosses one (tying non-rests across it),
  // otherwise at the first piece boundary if layout already splits it in-bar (e.g. 2+4 across beat 3),
  // otherwise into two halves.
  function splitNote(sheet, list, idx, hand) {
    var n = list && list[idx];
    if (!n || !(n.d > 1)) return false;
    var bar = barLen(sheet), off = gridOff(sheet), t = 0;
    for (var i = 0; i < idx; i++) t += len(list[i]);
    var barPos = (t + off) % bar, rem = bar - barPos, cross = n.d > rem;
    var ps = !cross ? pieces(bar, barPos, n.d) : null;
    var leftD = cross ? rem : (ps.length > 1 ? ps[0] : Math.floor(n.d / 2)), rightD = n.d - leftD;
    var m;
    if (hand === 'l') {
      m = {p: isRest(n) ? null : pitchesOf(n), d: rightD};
    } else {
      m = {p: isRest(n) ? null : n.p, d: rightD};
      if (!isRest(n)) m.w = (n.w || ['']).map(function () { return ''; });
    }
    if (isRest(n) && n.hide) m.hide = true;
    if (cross && !isRest(n)) {
      m.tie = true;
      if (n.e && hand !== 'l') m.e = n.e;
    }
    list.splice(idx + 1, 0, m);
    n.d = leftD;
    return true;
  }

  // ---- two endings: a note's `only` ('loop' or 'end') says that the sheet from its bar on, up to the next such note, is played and shown
  // only while Loop is on (it leads back to the beginning) or only while it is off. The apps show the one that fits (piano.js oneEnding).
  function hasEndings(sheet) { return sheet.notes.some(function (n) { return n.only; }); }
  // bar index -> {kind, no: the bar's number on the page, first: whether the ending begins there}; the two endings have the same numbers
  function endings(sheet, nBars) {
    var out = {}, on = onsets(sheet.notes), off = gridOff(sheet), bar = barLen(sheet), marks = [];
    sheet.notes.forEach(function (n, i) { if (n.only) marks.push([Math.floor((on[i] + off) / bar), n.only]); });
    marks.forEach(function (m, k) {
      var to = k + 1 < marks.length ? marks[k + 1][0] : nBars;
      for (var b = m[0]; b < to; b++) out[b] = {kind: m[1], no: marks[0][0] + 1 + b - m[0], first: b === m[0], last: b === to - 1};
    });
    return out;
  }
  // Marks the bar of note i as the beginning of an ending, or takes the mark away when it is that already. A note held over the bar line
  // is split there. -> the index of the bar's first note
  function markEnding(sheet, i, kind) {
    var notes = sheet.notes, off = gridOff(sheet), bar = barLen(sheet), on = onsets(notes);
    var start = Math.max(0, Math.floor((on[i] + off) / bar) * bar - off), k = i;
    while (k > 0 && on[k] > start) k--;
    if (on[k] < start) { splitNote(sheet, notes, k, 'n'); k++; }
    if (notes[k].only === kind) delete notes[k].only; else notes[k].only = kind;
    return k;
  }
  // Puts a copy of the bars that the notes i..j of `list` lie in right after them: notes, words and chords, with the same time of the left hand
  // and of voice 2 (a last note longer than a bar: all the bars it is held through). What stands there once stays with the first: marker, tempo change, comment, repeat signs. Copied whole, an ending gets a
  // copy for the other case (`only`), if there is none yet. -> {t: where the copy begins (sixteenths), bars, only}, or null for the upbeat
  function copyBars(sheet, list, i, j) {
    var off = gridOff(sheet), bar = barLen(sheet), at = onsets(list);
    var b0 = Math.floor((at[i] + off) / bar), b1 = Math.floor((at[j] + off) / bar);
    for (var q = j; q < list.length && at[q] + off < (b1 + 1) * bar; q++) if (len(list[q]) > bar) b1 = Math.floor((at[q] + off + len(list[q]) - 1) / bar);
    var from = b0 * bar - off, to = (b1 + 1) * bar - off, n = b1 - b0 + 1;
    if (from < 0) return null;
    var all = total(sheet.notes), ends = endings(sheet, Math.ceil((Math.max(all, to) + off) / bar)), a = ends[b0], z = ends[b1], other = '';
    if (a && z && a.first && z.last && a.kind === z.kind) {
      other = a.kind === 'loop' ? 'end' : 'loop';
      if (sheet.notes.some(function (x) { return x.only === other; })) other = '';
    }
    function cut(L, t, hand) {   // -> the index of the note that begins at t; one held over t is split there
      var on = onsets(L), k = 0;
      while (k < L.length && on[k] < t) k++;
      if (k && on[k - 1] + len(L[k - 1]) > t) splitNote(sheet, L, k - 1, hand);
      return k;
    }
    [[sheet.notes, 'n'], [sheet.left, 'l'], [sheet.voice2, 'v']].forEach(function (x) {
      var L = x[0], have = L && L.length ? total(L) : 0;
      if (!have || have <= from) return;
      if (have < to) L.push({p: null, d: to - have});
      var k0 = cut(L, from, x[1]), k1 = cut(L, to, x[1]), c = JSON.parse(JSON.stringify(L.slice(k0, k1)));
      c.forEach(function (m) { delete m.mark; delete m.bpm; delete m.c; delete m.bar; delete m.only; });
      if (x[1] === 'n' && other) c[0].only = other;
      Array.prototype.splice.apply(L, [k1, 0].concat(c));
    });
    // what is kept by its place moves on with the music after the copy
    function later(s) { return s.map(function (y) { return y[0] >= to ? [y[0] + n * bar, y[1]] : y; }); }
    if (Array.isArray(sheet.sync)) sheet.sync = later(sheet.sync);
    for (var rec in sheet.syncs || {}) sheet.syncs[rec] = later(sheet.syncs[rec]);
    if (sheet.bars) { var bars = {}; for (var k in sheet.bars) bars[+k > b1 + 1 ? +k + n : k] = sheet.bars[k]; sheet.bars = bars; }
    (sheet.dirs || []).forEach(function (d) { if (d.bar > b1 + 1) d.bar += n; });
    // the order of the bars counts the two endings as one (expandBars): only a plain copy is played beside the first
    if (sheet.playOrder && !other) sheet.playOrder = sheet.playOrder.replace(/(\d+)(?:\s*-\s*(\d+))?/g, function (m, x, y) {
      var s = +x > b1 + 1 ? +x + n : +x, e = +(y || x) >= b1 + 1 ? +(y || x) + n : +(y || x); return s === e ? '' + s : s + '-' + e;
    });
    return {t: to, bars: n, only: other};
  }
  // ---- repeat signs and 1st/2nd endings: by bar number in sheet.bars, or on a bar's first note (n.bar, as sheets from the app have them:
  // app_sheet.py), so that they go with the music when bars before it come or go. -> {bar number: {rptstart, rptend, ending, label, right, dirs}}
  // (dirs: words over that bar that belong to no note, as in sheet.dirs but without the bar)
  function barMeta(sheet) {
    var out = {}, k, any = false;
    for (k in sheet.bars || {}) out[k] = sheet.bars[k];
    var on = null, off, bar, last = 0;
    sheet.notes.forEach(function (n, i) {
      if (!n.bar) return;
      if (!on) { on = onsets(sheet.notes); off = gridOff(sheet); bar = barLen(sheet); }
      var b = Math.floor((on[i] + off) / bar) + 1, o = out[b] = Object.assign({}, out[b]); any = true;
      for (var x in n.bar) o[x] = x === 'dirs' && o[x] ? o[x].concat(n.bar[x]) : n.bar[x];
      if (b > last) last = b;
    });
    if (any) for (k = 2; k < last; k++) {   // a bar put into the middle of an ending belongs to it
      if (out[k] && out[k].ending) continue;
      var a = out[k - 1], z = k + 1; while (z < last && !(out[z] && out[z].ending)) z++;
      if (a && a.ending && !a.rptend && out[z] && out[z].ending === a.ending) out[k] = Object.assign({}, out[k], {ending: a.ending, label: a.label});
    }
    return out;
  }
  // The note that note i is tied to: the one before it, but for the first note of the second ending the one before both endings.
  function noteBefore(notes, i) {
    var f = -1;
    if (notes[i] && notes[i].only) notes.some(function (n, k) { if (n.only) f = k; return !!n.only; });
    return f >= 0 && f < i ? f - 1 : i - 1;
  }

  // ---- markers ("Chorus") and tempo changes sit on a note (n.mark, n.bpm), so they go with it when notes before it change
  // The notes that go away hand theirs to `to` (the note that takes their place), unless it has its own.
  function handOn(gone, to) {
    if (!to) return;
    var mark = to.mark, bpm = to.bpm;
    gone.forEach(function (n) { if (n !== to) { if (!to.only && n.only) to.only = n.only; if (n.bar) to.bar = Object.assign({}, n.bar, to.bar, n.bar.dirs && to.bar && to.bar.dirs ? {dirs: n.bar.dirs.concat(to.bar.dirs)} : null); if (!to.mark && n.mark) mark = n.mark; if (!to.bpm && n.bpm) bpm = n.bpm; } });
    if (mark) to.mark = mark; if (bpm) to.bpm = bpm;
  }
  // Moves the marker and the tempo change of note i to the note before or after (dir -1, 1); one that is there changes places.
  function moveMark(notes, i, dir) {
    var a = notes[i], b = notes[i + dir];
    if (!a || !b || !(a.mark || a.bpm)) return false;
    ['mark', 'bpm'].forEach(function (k) { var x = a[k], y = b[k]; if (y) a[k] = y; else delete a[k]; if (x) b[k] = x; else delete b[k]; });
    return true;
  }
  // An older sheet has its markers by bar number (sheet.dirs), which stay behind when bars come or go: a boxed one over the
  // start of a note goes onto that note. The others ("D.S.") stay as they are.
  function pinDirs(sheet) {
    if (!Array.isArray(sheet.dirs)) return sheet;
    var on = onsets(sheet.notes), bar = barLen(sheet), off = gridOff(sheet), per = 16 / sheet.time[1];
    sheet.dirs = sheet.dirs.filter(function (d) {
      if (!d.box || (d.place && d.place !== 'above')) return true;
      var t = (d.bar - 1) * bar + ((d.beat == null ? 1 : d.beat) - 1) * per + (d.bar === 1 ? off : 0) - off, i = on.indexOf(t);
      if (i < 0 || i >= sheet.notes.length || sheet.notes[i].mark) return true;
      sheet.notes[i].mark = d.text; return false;
    });
    if (!sheet.dirs.length) delete sheet.dirs;
    return sheet;
  }
  // Tempo changes as they come in playing order: changes [{t, f}] in the written order (f: how many times the sheet's own tempo),
  // ranges [[from, to]] the bars as they are played -> [{t, f}] in playing time. A bar has its written tempo however it is reached.
  function tempoInOrder(changes, ranges) {
    var out = [], at = 0, cur = 1;
    function set(t, f) { if (f !== cur) { out.push({t: t, f: f}); cur = f; } }
    if (changes.length) ranges.forEach(function (r) {
      var f = 1;
      changes.forEach(function (c) { if (c.t <= r[0] + 1e-6) f = c.f; });
      set(at, f);
      changes.forEach(function (c) { if (c.t > r[0] + 1e-6 && c.t < r[1] - 1e-6) set(at + c.t - r[0], c.f); });
      at += r[1] - r[0];
    });
    return out;
  }
  // The clock of a sheet whose tempo changes: at(t) is the time that has gone by at place t, counted in the sheet's own tempo
  // (twice as fast: half as much), and place(x) the way back. With no changes both give what they get.
  function tempoClock(points) {
    var seg = [{t: 0, x: 0, f: 1}];
    (points || []).forEach(function (p) {
      var l = seg[seg.length - 1], x = l.x + (p.t - l.t) / l.f;
      if (p.t <= l.t + 1e-9) l.f = p.f; else seg.push({t: p.t, x: x, f: p.f});
    });
    function find(k, v) { var i = seg.length - 1; while (i > 0 && seg[i][k] > v) i--; return seg[i]; }
    return {
      at: function (t) { var s = find('t', t); return s.x + (t - s.t) / s.f; },
      place: function (x) { var s = find('x', x); return s.t + (x - s.x) * s.f; },
      speed: function (t) { return find('t', t).f; }
    };
  }
  function tempoChanges(sheet) {
    var on = onsets(sheet.notes), base = sheet.tempo || 90, out = [];
    sheet.notes.forEach(function (n, i) { if (n.bpm) out.push({t: on[i], f: n.bpm / base}); });
    return out;
  }

  // Scale all note lengths in a sheet by 2 (augmentation) or 0.5 (diminution), adjusting tempo, upbeat and sync.
  // Returns {ok: true, warn?: string} after mutating sheet, or {ok: false, reason: string} leaving sheet untouched.
  function scaleDurations(sheet, factor) {
    if (factor !== 2 && factor !== 0.5) return {ok: false, reason: 'Scale factor must be 2 or 0.5'};
    var bar = barLen(sheet), p0 = sheet.pickup || 0;
    if (factor < 1 && p0 % 2) return {ok: false, reason: 'Cannot halve: upbeat has a 16th-note length'};
    function cloneNote(n) {
      var m = {};
      Object.keys(n).forEach(function (k) {
        var v = n[k];
        m[k] = Array.isArray(v) ? v.slice() : (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
      });
      return m;
    }
    function scaleList(events, allowTriplets) {
      var G = allowTriplets ? triplets(events) : {}, out = [];
      for (var i = 0; i < events.length; i++) {
        var g = G[i];
        if (g && g.k === 0) {
          var S2 = Math.round(g.S * factor);
          if (!TRIP[S2]) return {ok: false, reason: factor > 1
            ? 'Cannot double: a half-note triplet is already the largest triplet'
            : 'Cannot halve: an eighth-note triplet is already the smallest triplet'};
          var sp = tripSplit(S2);
          for (var k = 0; k < 3; k++) {
            var tn = cloneNote(events[i + k]);
            tn.d = sp[k];
            if (k === 0) tn.tp = true; else delete tn.tp;
            out.push(tn);
          }
          i += 2;
          continue;
        }
        var n = events[i], d0 = len(n);
        if (factor < 1 && d0 % 2) return {ok: false, reason: 'Cannot halve: sheet has a 16th or dotted-8th note (would become a 32nd note)'};
        var d2 = Math.round(d0 * factor), rem = d2, first = true;
        while (rem > 0) {
          var take = Math.min(16, rem);
          if (first) {
            var m = cloneNote(n); m.d = take; delete m.tp;
            out.push(m);
            first = false;
          } else {
            var cont = {p: Array.isArray(n.p) ? n.p.slice() : n.p, d: take};
            if (Array.isArray(n.w)) cont.w = n.w.map(function () { return ''; });
            if (isRest(n)) { if (n.hide) cont.hide = true; }
            else { cont.tie = true; if (n.e) cont.e = true; }
            out.push(cont);
          }
          rem -= take;
        }
      }
      return {ok: true, events: allowTriplets ? fixTriplets(out) : out};
    }
    var rNotes = scaleList(sheet.notes || [], true);
    if (!rNotes.ok) return rNotes;
    var rVoice2 = sheet.voice2 && sheet.voice2.length ? scaleList(sheet.voice2, false) : null;
    if (rVoice2 && !rVoice2.ok) return rVoice2;
    var rLeft = sheet.left && sheet.left.length ? scaleList(sheet.left, false) : null;
    if (rLeft && !rLeft.ok) return rLeft;
    sheet.notes = rNotes.events;
    if (rVoice2) sheet.voice2 = rVoice2.events;
    if (rLeft) sheet.left = rLeft.events;
    sheet.pickup = Math.round(p0 * factor) % bar;
    sheet.tempo = Math.max(20, Math.min(320, Math.round((sheet.tempo || 90) * factor)));
    sheet.notes.forEach(function (n) { if (n.bpm) n.bpm = Math.max(20, Math.min(320, Math.round(n.bpm * factor))); });
    if (Array.isArray(sheet.sync)) sheet.sync = sheet.sync.map(function (x) { return [Math.round(x[0] * factor), x[1]]; });
    for (var rec in sheet.syncs || {}) sheet.syncs[rec] = sheet.syncs[rec].map(function (x) { return [Math.round(x[0] * factor), x[1]]; });
    var hasBarMeta = Object.keys(barMeta(sheet)).length || (sheet.dirs && sheet.dirs.length);
    return {ok: true, warn: hasBarMeta ? 'Note lengths scaled — check repeat barlines and directions' : ''};
  }

  // the written lengths of a note of `n` sixteenths that starts at `pos` in its bar
  function pieces(bar, pos, n) {
    var out = [], vals = [16, 12, 8, 6, 4, 3, 2, 1], four = bar === 16;
    while (n > 0) {
      for (var i = 0; i < vals.length; i++) {
        var v = vals[i], dotted = v % 3 === 0, g = dotted ? v / 3 : Math.max(1, v / 2);
        if (v > n || pos % g) continue;
        if (four && pos < 8 && pos + v > 8 && pos % 4) continue;   // do not hide the middle of a 4/4 bar
        out.push(v); pos += v; n -= v; break;
      }
    }
    return out;
  }

  // bars: [{len, items: [{id, idx, v, pos, rest}]}]. Ids: n<idx> for the melody, l<idx> for the left hand, with _<part>
  // for the later pieces of a note that is written as several tied ones; the rests that fill up are p… and q….
  function layout(sheet, events, prefix, minTotal) {
    var bar = barLen(sheet), bars = [], cur = null, pos = 0, pre = prefix || 'n', pad = pre === 'n' ? 'p' : 'q', placed = 0;
    function open() { cur = {len: bars.length === 0 && sheet.pickup > 0 && sheet.pickup < bar ? sheet.pickup : bar, items: []}; bars.push(cur); pos = 0; }
    open();
    function put(idx, rest, n) {
      var part = 0;
      while (n > 0) {
        if (pos >= cur.len) open();
        var off = bar - cur.len, take = Math.min(n, cur.len - pos), ps = pieces(bar, pos + off, take);
        for (var i = 0; i < ps.length; i++) {
          cur.items.push({id: (idx < 0 ? pad + bars.length + '_' + cur.items.length : pre + idx + (part ? '_' + part : '')), idx: idx, v: ps[i], pos: pos + off, rest: rest});
          pos += ps[i]; part++;
        }
        n -= take;
      }
    }
    var G = triplets(events), skip = 0;
    events.forEach(function (n, idx) {
      if (skip) { skip--; return; }
      var g = G[idx];
      if (g && g.k === 0) {   // a triplet is written whole: it needs the room in one bar, else it is written as plain notes
        if (pos >= cur.len) open();
        if (pos + g.S <= cur.len) {
          var off0 = bar - cur.len;
          for (var k = 0; k < 3; k++) {
            var e = events[idx + k];
            cur.items.push({id: pre + (idx + k), idx: idx + k, v: g.W, pos: pos + off0, rest: isRest(e), tp: k + 1});
            pos += len(e);
          }
          placed += g.S; skip = 2; return;
        }
      }
      put(idx, isRest(n), len(n)); placed += len(n);
    });
    if (minTotal > placed) put(-1, true, minTotal - placed);   // the other hand goes on longer
    var lastBm = barMeta(sheet)[bars.length] || {};
    if (sheet.pickup > 0 && sheet.pickup < bar && lastBm.rptend && pos === bar - sheet.pickup && cur.items.length) {
      cur.items.forEach(function (it) { it.pos += bar - pos; });
      cur.len = pos;   // exact closing complement of the upbeat pickup (no trailing rest pad)
    } else if (pos < cur.len && cur.items.length) put(-1, true, cur.len - pos);   // fill the last bar with rests
    return bars;
  }

  function endGrid(sheet) {
    var bar = barLen(sheet), off = gridOff(sheet), raw = total(sheet.notes) + off;
    var nBars = Math.ceil(raw / bar), bm = barMeta(sheet)[nBars] || {};
    if (sheet.pickup > 0 && sheet.pickup < bar && bm.rptend && raw % bar === bar - sheet.pickup) return raw;
    return nBars * bar;
  }
  // ---- the chords in time
  // [{i (note), ch, info, g, end}]: where each chord sounds for the left hand and pad. Each chord plays at its own time,
  // off the beat too (matching chordsOnBeat). Two chords closer than an eighth (MIN_APART): only one sounds, the one
  // on the beat (or, with neither or both on it, the first; at one place, the later one).
  var MIN_APART = 2;   // sixteenths
  function chordSpans(sheet) {
    var notes = sheet.notes, on = onsets(notes), off = gridOff(sheet), beat = beatLen(sheet), bar = barLen(sheet), out = [];
    notes.forEach(function (n, i) {
      if (!n.ch) return;
      var g = on[i] + off, onBeat = g % beat === 0;
      var last = out[out.length - 1];
      if (last && g - last.g < MIN_APART) {
        if (g > last.g && !(onBeat && !last.onBeat)) return;
        g = Math.max(g, last.g);
        out.pop();
      }
      out.push({i: i, ch: n.ch, info: chordInfo(n.ch), g: g, onBeat: onBeat});
    });
    var end = endGrid(sheet);
    out.forEach(function (s, k) { s.end = k + 1 < out.length ? out[k + 1].g : Math.max(end, s.g); });
    return out;
  }
  // how well each chord would sit under the melody from note i to the next chord (at most a bar): 0..1
  function chordFit(sheet, i, chords) {
    var notes = sheet.notes, w = {}, sum = 0, t = 0, bar = barLen(sheet);
    for (var k = i; k < notes.length && t < bar && (k === i || !notes[k].ch); k++) {
      if (!isRest(notes[k])) { var pc = mod12(notes[k].p); w[pc] = (w[pc] || 0) + len(notes[k]); sum += len(notes[k]); }
      t += len(notes[k]);
    }
    return chords.map(function (ch) {
      var c = chordInfo(ch), hit = 0; if (!c || !sum) return 0;
      c.tones.forEach(function (tn) { hit += w[mod12(c.root + tn[0])] || 0; });
      return hit / sum;
    });
  }

  // ---- the right hand: notes of the chord added under the melody
  // [pitches | null] for every note, or null when the sheet has none. sheet.rh is {"add": 1 | 2, "on": "chord" (where
  // a chord starts) | "beat" (notes on a beat, and long ones) | "long" (two beats or more) | "all"}; a note's "h" is
  // its added notes set by hand ([] for none). They are the nearest notes of the chord from a third below the melody
  // down, never below F3.
  function rightHand(sheet) {
    var rh = sheet.rh || null, notes = sheet.notes;
    if (!(rh && rh.add > 0) && !notes.some(function (n) { return Array.isArray(n.h); })) return null;
    var on = onsets(notes), off = gridOff(sheet), beat = beatLen(sheet), chord = null, any = false;
    var v2 = sheet.voice2 && sheet.voice2.length ? sheet.voice2 : null, v2on = v2 ? onsets(v2) : null;
    function hasV2At(t, d) {
      if (!v2) return false;
      for (var j = 0; j < v2.length; j++) if (!isRest(v2[j]) && v2on[j] < t + d && v2on[j] + len(v2[j]) > t) return true;
      return false;
    }
    var prevAlto = null, leadAlto = !!(rh && rh.add === 1 && (rh.voiceLead || (sheet.acc && sheet.acc.chorale)));
    var out = notes.map(function (n, i) {
      if (n.ch) chord = chordInfo(n.ch);
      if (isRest(n)) return null;
      var ps = null;
      if (Array.isArray(n.h)) ps = n.h.filter(function (p) { return p < n.p; });
      else if (rh && rh.add > 0 && chord) {
        var d = len(n), g = on[i] + off; for (var q = i + 1; tied(notes, q); q++) d += len(notes[q]);
        var want = rh.on === 'all' ? true : rh.on === 'chord' ? !!n.ch : rh.on === 'long' ? d >= 2 * beat : g % beat === 0 || d >= 2 * beat || d >= Math.min(beat, 4);
        if (want && !hasV2At(on[i], d)) {
          ps = fillUnder(n.p, chord, rh.add, leadAlto ? {prev: prevAlto} : null);
          if (ps && ps.length === 1) prevAlto = ps[0];
        }
      }
      if (!ps || !ps.length) return null;
      any = true; return ps.slice().sort(function (a, b) { return a - b; });
    });
    return any ? out : null;
  }
  // the notes added under one melody note: the nearest `add` notes of the chord from a third below it down.
  // With `opt.prev` (Chorale voice-led alto, add === 1), picks a chord tone in [max(53, p-10)..p-3] that minimizes
  // leap from the previous alto pitch while favoring the chord's 3rd and avoiding hollow octave doublings.
  function fillUnder(p, chord, add, opt) {
    var pcs = chord.tones.map(function (t) { return mod12(chord.root + t[0]); }), ps = [];
    if (opt && add === 1) {
      var thirdPc = chord.tones[1] ? mod12(chord.root + chord.tones[1][0]) : -1;
      var best = null, bestCost = Infinity, prev = opt.prev;
      for (var q = p - 3; q > p - 12 && q >= 53; q--) {
        var pc = mod12(q);
        if (pcs.indexOf(pc) < 0) continue;
        var span = p - q;
        var cost = (prev != null ? Math.abs(q - prev) : span * 0.5)
          + (pc === mod12(p) ? 4 : 0)
          + (span > 9 ? 1.5 : 0)
          - (pc === thirdPc && mod12(p) !== thirdPc ? 2.5 : 0);
        if (cost < bestCost) { bestCost = cost; best = q; }
      }
      if (best != null) return [best];
    }
    for (var q2 = p - 3; q2 > p - 12 && q2 >= 53 && ps.length < add; q2--) if (pcs.indexOf(mod12(q2)) >= 0) ps.push(q2);
    return ps.sort(function (a, b) { return a - b; });
  }
  // Chords at any place in their bars, moved onto the beat as chordSpans does: chords [{g, ch}] in order, bars
  // [{g, len, beat}], sound [[from, to]] the melody's notes (tied ones as one) -> [{g, ch, info, end}]
  // The chords as they are played: each at its own time, off the beat too (a chord on the "and" changes there; 2026-11-27,
  // before that an off-beat chord was moved onto a beat and often lost to the chord on it). Two chords closer than an eighth:
  // only one sounds, the one on the beat (or, with neither or both on it, the first; at one place, the later one).
  function chordsOnBeat(chords, bars, sound, endG) {
    var out = [];
    chords.forEach(function (c) {
      var k = 0; while (k < bars.length - 1 && bars[k + 1].g <= c.g + 1e-6) k++;
      var g = Math.round(c.g), r = (g - bars[k].g) % bars[k].beat, onBeat = Math.abs(r) < 1e-6;
      var last = out[out.length - 1];
      if (last && g - last.g < MIN_APART - 1e-6) {
        if (g > last.g && !(onBeat && !last.onBeat)) return;
        g = Math.max(g, last.g);
        out.pop();
      }
      out.push({g: g, ch: c.ch, info: chordInfo(c.ch), onBeat: onBeat, src: c});
    });
    out.forEach(function (x, i) { x.end = i + 1 < out.length ? out[i + 1].g : Math.max(endG, x.g); });
    return out;
  }

  // ---- the left hand from the chords
  // A pattern is steps on a grid of `rate` sixteenths (0: one step, held): "1 5 8 5", "1 c c", "1+5 - - c | c".
  //   1 3 5 7 8 9 10 12  the chord's notes counted up from the bass (8 the octave, 9 warm ninth, 10 third above octave)
  //   c  C               the chord in the middle of the keyboard: c two notes (third + fifth or seventh), C all of them
  //   t                  the tenor: one note of the chord in the middle, moving as little as it can, and rather the
  //                      chord's third or fifth than a note the bass or the melody already has (a hymnal's left hand)
  //   w                  a smooth walking/connecting bass step leading into the next chord's bass
  //   D U K              a guitar strum (guitarShape): D down, every string; U up, the top four strings; K a chuck, the
  //                      top four strings struck and damped at once (a percussive beat)
  //   T A g b e          a guitar's strings picked: T the bass (thumb), A the string above it (the other bass), g b e the
  //                      G, B and high E strings
  //   a+b                together;  -  the step before goes on;  .  silence
  //   A | B              A in the bar where the chord starts, B in the bars it goes on in
  function parsePattern(str) {
    var parts = String(str || '').split('|').map(function (part) {
      return part.trim().split(/\s+/).filter(Boolean).map(function (st) {
        if (st === '-' || st === '_') return {hold: true};
        var toks = st.split('+').filter(function (x) { return /^(1|3|5|7|8|9|10|12|c|C|t|w|D|d|B|U|K|k|T|A|g|b|e)$/.test(x); });
        return toks.length ? {toks: toks} : {rest: true};
      });
    }).filter(function (p) { return p.length; });
    return parts.some(function (p) { return p.some(function (s) { return s.toks; }); }) ? parts : [];
  }
  function patternText(parts) {
    return parts.map(function (p) { return p.map(function (s) { return s.hold ? '-' : s.rest ? '.' : s.toks.join('+'); }).join(' '); }).join(' | ');
  }
  // Smooth walking/connecting bass pitch leading from chord `c` (at `bass`) into `next` chord's bass.
  // Uses the key signature (`fifths`) when known so approach steps stay cleanly diatonic.
  function walkPitch(c, next, bass, lad, low, fifths) {
    var fallback = lad[2] || (bass + 7);
    if (!next || !next.info) return fallback;
    var nBase = low + mod12(next.info.bass - low), target = nBase;
    [nBase - 12, nBase, nBase + 12].forEach(function (cand) {
      if (cand >= Math.max(36, low - 4) && Math.abs(cand - bass) < Math.abs(target - bass)) target = cand;
    });
    if (mod12(target) === mod12(bass)) return fallback;
    var diff = target - bass, pcs = c.tones.map(function (t) { return mod12(c.root + t[0]); });
    var thirdIv = c.tones[1] ? c.tones[1][0] : 4;
    // 1. Classic stepwise passing tone on a 3rd/4th drop or rise (always diatonic: C->B->A, G->F#->E, Am->G->F, F->G->Am)
    if (diff === -3 && thirdIv === 4) return bass - 1;
    if (diff === 3 && thirdIv === 3) return bass + 2;
    if (diff === -4 && thirdIv === 3) return bass - 2;
    if (diff === 4 && thirdIv === 4) return bass + 2;
    // 2. A tone of the current chord that sits 1 or 2 semitones away from the next bass (e.g. C->E->F, G->B->C, D->F#->G)
    var best = null, bestScore = Infinity;
    for (var step = -2; step <= 2; step++) {
      if (!step) continue;
      var cand = target + step;
      if (cand < 36 || cand > 62 || mod12(cand) === mod12(bass)) continue;
      if (pcs.indexOf(mod12(cand)) < 0) continue;
      var between = (diff > 0 && cand > bass && cand < target) || (diff < 0 && cand < bass && cand > target);
      var score = (between ? 0 : 6) + Math.abs(step) + Math.abs(cand - bass) * 0.25;
      if (score < bestScore) { bestScore = score; best = cand; }
    }
    if (best != null) return best;
    // 3. Diatonic scale neighbor 1 or 2 semitones from the next bass when key signature is known (e.g. F->G via A or E)
    if (fifths != null) {
      var tonic = mod12(fifths * 7), scale = [0, 2, 4, 5, 7, 9, 11].map(function (x) { return (tonic + x) % 12; });
      for (var dStep = -2; dStep <= 2; dStep++) {
        if (!dStep) continue;
        var dc = target + dStep;
        if (dc < 36 || dc > 62 || mod12(dc) === mod12(bass) || scale.indexOf(mod12(dc)) < 0) continue;
        var dBetween = (diff > 0 && dc > bass && dc < target) || (diff < 0 && dc < bass && dc > target);
        var dScore = (dBetween ? 0 : 5) + Math.abs(dStep) + Math.abs(dc - bass) * 0.25;
        if (dScore < bestScore) { bestScore = dScore; best = dc; }
      }
      if (best != null) return best;
    }
    return fallback;
  }
  // the pitches of every token for one chord; `low` is the lowest bass note allowed (MIDI, 40 = E2, the default: lower sounds muddy and distorts on a phone; the bass is the first
  // such note from there up). `opt`: {next, prevMid, smooth} for walking bass (`w`) and smooth voice-leading (`c`, `C`);
  // {prevTen, under, mel} for the tenor (`t`): its last pitch, the lowest right-hand note over it, the melody's pitch class.
  function voicing(c, low, parts, opt) {
    opt = opt || {};
    var pcs = c.tones.map(function (t) { return mod12(c.root + t[0]); }), nt = pcs.length;
    var used = {}; parts.forEach(function (p) { p.forEach(function (s) { (s.toks || []).forEach(function (t) { used[t] = true; }); }); });
    function ladder(bass) {   // the chord's notes upwards from the bass
      var out = [bass], p = bass;
      while (out.length < nt + 4) { p++; if (pcs.indexOf(mod12(p)) >= 0) out.push(p); }
      return out;
    }
    function at(lad, d) {
      if (d === 9) {
        var isDim = c.tones[2] && c.tones[2][0] === 6;
        if (isDim || c.slash) return lad[nt];   // avoid clashing 9th on diminished/half-diminished or slash chords (e.g. C/E)
        var oct = lad[nt], ninth = oct + mod12(c.root + 2 - oct);
        var p9 = ninth <= oct + 4 ? ninth : oct + 2;
        if (opt.melPcs && opt.melPcs.some(function (mp) { var df = mod12(mp - p9); return df === 1 || df === 11; })) return oct;
        return p9;
      }
      return lad[d < 8 ? {1: 0, 3: 1, 5: 2, 7: Math.min(3, nt)}[d] : nt + {8: 0, 10: 1, 12: 2}[d]];
    }
    low = low == null ? 40 : low;
    var bass = low + mod12(c.bass - low), degs = Object.keys(used).filter(function (t) { return /\d/.test(t); }).map(Number);
    var lad = ladder(bass), out = {};
    degs.forEach(function (d) { out[d] = [at(lad, d)]; });
    if (used.w) out.w = [walkPitch(c, opt.next, bass, lad, low, opt.fifths)];
    function middle(ivs) {
      if (!opt.smooth) return ivs.map(function (iv) { return 52 + mod12(c.root + iv - 52); }).sort(function (a, b) { return a - b; });   // E3..D#4
      // Smooth voice-leading: pick the compact inversion closest to prevMid (default A3 = 57), staying in [50..65]
      var target = opt.prevMid != null ? opt.prevMid : 57;
      var uniq = [];
      ivs.forEach(function (iv) { var pc = mod12(c.root + iv); if (uniq.indexOf(pc) < 0) uniq.push(pc); });
      var best = null, bestCost = Infinity;
      for (var lo = 48; lo <= 58; lo++) {
        var cand = uniq.map(function (pc) { return lo + mod12(pc - lo); }).sort(function (a, b) { return a - b; });
        if (cand[0] < 48 || cand[cand.length - 1] > 66) continue;
        var avg = cand.reduce(function (s, x) { return s + x; }, 0) / cand.length;
        var cost = Math.abs(avg - target) + (cand[cand.length - 1] - cand[0]) * 0.15;
        if (cost < bestCost) { bestCost = cost; best = cand; }
      }
      return best || ivs.map(function (iv) { return 52 + mod12(c.root + iv - 52); }).sort(function (a, b) { return a - b; });
    }
    if (used.c) out.c = middle([c.tones[1][0], c.tones[c.seventh ? 3 : 2][0]]);
    if (used.C) out.C = middle(c.tones.map(function (t) { return t[0]; }));
    if (used.t) out.t = [tenor()];
    if (used.D || used.d || used.B || used.U || used.K || used.k || used.T || used.A || used.g || used.b || used.e) {
      var cp = opt.capo | 0, gs = guitarShape(c, opt.capo), on = gs.filter(function (p) { return p != null; });
      var alt = on[1] != null ? on[1] : on[0];
      // 4-string open shapes (D, Dm): drop alternating thumb A to the open 5th string when it is a chord tone, else stay on root so A never duplicates g
      if (on.length <= 4 && gs[0] == null && gs[1] == null) alt = pcs.indexOf(mod12(45 + cp)) >= 0 ? 45 + cp : on[0];
      else if (gs[3] != null && alt === gs[3]) alt = on[0];
      out.D = on; out.d = on.slice(-4); out.B = on.slice(0, Math.min(3, on.length));
      out.U = out.K = out.k = on.slice(-4); out.T = [on[0]]; out.A = [alt];
      ['g', 'b', 'e'].forEach(function (k, i) { var p = gs[3 + i]; out[k] = [p != null ? p : on[on.length - 1]]; });
    }
    return out;
    function tenor() {
      var prev = opt.prevTen != null ? opt.prevTen : 55, top = Math.min(64, (opt.under != null ? opt.under : 99) - 1), best = null, bestCost = Infinity;
      var thirdPc = c.tones[1] ? mod12(c.root + c.tones[1][0]) : -1;
      var needThird = thirdPc >= 0 && mod12(bass) !== thirdPc && opt.mel !== thirdPc;
      for (var q = Math.max(48, bass + 3); q <= top; q++) {
        var pc = mod12(q); if (pcs.indexOf(pc) < 0) continue;
        var cost = Math.abs(q - prev) + (pc === mod12(bass) ? 5 : 0) + (pc === opt.mel ? 3 : 0) - (needThird && pc === thirdPc ? 3 : 0);
        if (cost < bestCost) { bestCost = cost; best = q; }
      }
      return best != null ? best : lad[1] < 48 ? lad[1] + 12 : lad[1];
    }
  }
  // A chord as a guitar plays it in the first frets: the bass (the chord's, or the slash note) on the lowest string that
  // has it within four frets, the strings under it silent, every other string on its lowest fret that is a note of the
  // chord. This gives the open shapes guitarists use (C x32010, G 320003, D xx0232, Am x02210). -> six pitches or null.
  // With a capo (the guitar sheet's: a number, 0 for none) the shape is moved a capo's frets lower and played above
  // the capo, keeping slash basses (e.g. E/G# with capo 4 plays the C/E shape 032010 above fret 4) even though the
  // guitar sheet hides slash basses on screen. When a slash bass sits a 2nd below the next string (Am/G, F/G, Dm/C),
  // that adjacent bass string is muted (3x2210, 3x3211, x3x231) so the low end stays clean.
  var STRINGS = [40, 45, 50, 55, 59, 64];
  function guitarShape(c, capo) {
    var cp = capo | 0, root = c.root - cp, bass = c.bass - cp;
    var pcs = c.tones.map(function (t) { return mod12(root + t[0]); }), out = [null, null, null, null, null, null], low = -1;
    for (var k = 0; k < 4 && low < 0; k++) { var f0 = mod12(bass - STRINGS[k]); if (f0 <= 4) { out[k] = STRINGS[k] + f0; low = k; } }
    if (low < 0) { low = 0; out[0] = 40 + mod12(bass - 40); }   // nowhere in the first frets: the low E string, higher up
    for (var s = low + 1; s < 6; s++) for (var f = 0; f <= 4; f++) if (pcs.indexOf(mod12(STRINGS[s] + f)) >= 0) {
      var p = STRINGS[s] + f;
      if (c.slash && s === low + 1 && p - out[low] <= 2) break;
      out[s] = p; break;
    }
    return out.map(function (p) { return p == null ? null : p + cp; });
  }
  // the steady strum (Ballad) by the length of a beat, in seconds: longer than the first (below ♩ = 110) it touches every beat,
  // from there it strums every other beat at most, in turn with picked strings, and from the second (♩ = 140) every other beat only
  var STEADY_MIXED = 60 / 110 + 1e-6, STEADY_WIDE = 60 / 140 + 1e-6;
  // a Ballad or Folk strum, in seconds: from the first string to the last at most, and the last string after the beat at most
  var STRUM_MAX = 0.08, STRUM_TAIL = 0.025;
  // Flowing on a 4/4 sheet in long notes (♩ = 170 and up): each mood's figure over two written bars, in quarters
  var LONG_NOTES = {sway: ['1 - 5 -', 'c - 8 -'], serene: ['1 5 10 -', '8 - 5 -'], velvet: ['1 - 5 -', 'c - - -'], walk: ['1 - 5 -', 'c - w -'],
    rolled: ['1+5+10 - - -', 'c - 8 -'], ballad: ['1 5 8 -', 'c - 8 -']};
  function meter(sheet) { var bar = barLen(sheet), beat = beatLen(sheet); return {bar: bar, beat: beat, beats: Math.round(bar / beat), compound: compound(sheet)}; }
  // [id, name, hint, {steps: pat}, low, extra]
  var ARP = [
    ['flowing', 'Flowing', 'full-bar arch with warm 9th', {
      2: '1 5', 3: '1 5 9', 4: '1 5 8 9', 6: '1 5 8 9 10 8 | 1 5 8 10 8 5',
      8: '1 5 8 9 10 - 8 5 | 1 5 8 - 9 8 5 -'}, 40, {bassRing: true, shortPat: '1 5 8 9'}],
    ['ballad', 'Ballad', 'breathing syncopated arpeggio', {
      2: '1 5', 3: '1 5 8', 4: '1 5 8 -', 6: '1 5 8 - 10 8 | 1 5 8 - 9 8',
      8: '1 5 8 - 10 8 5 - | 1 5 8 - 9 8 5 -'}, 40, {bassRing: true, shortPat: '1 5 8 -'}],
    ['open', 'Open', 'root, fifth, octave', {
      2: '1 5', 3: '1 5 8', 4: '1 5 8 5', 6: '1 5 8 5 8 5',
      8: '1 5 8 5 10 5 8 5 | 1 5 8 5 9 5 8 5'}, 40, {bassRing: true, shortPat: '1 5 8 5'}],
    ['wide', 'Wide', 'up to the tenth', {
      2: '1 5', 3: '1 5 10', 4: '1 5 10 5', 6: '1 5 8 10 8 5',
      8: '1 5 8 10 12 10 8 5'}, 40, {bassRing: true, shortPat: '1 5 10 5'}],
    ['broken', 'Broken chord', 'root, third, fifth', {
      2: '1 5', 3: '1 3 5', 4: '1 3 5 3', 6: '1 3 5 3 5 3',
      8: '1 3 5 8 5 3 5 3'}, 43, {bassRing: true, shortPat: '1 3 5 3'}],
    ['alberti', 'Alberti', 'low, high, middle, high', {
      2: '1 5', 3: '1 5 3', 4: '1 5 3 5', 6: '1 5 3 5 3 5'}, 43, {bassRing: true}],
    ['rise', 'Rise and hold', 'up, then held', {
      2: '1 5', 3: '1 5 8', 4: '1 5 8 -', 6: '1 5 8 - - -',
      8: '1 5 8 10 - - - -'}, 36, {bassRing: true}]];
  function arpPattern(shape, steps) {
    var t = shape[3];
    if (t[steps]) return t[steps];
    if (steps % 3 === 0) return steps % 6 === 0 ? t[6] : t[3];
    return steps === 2 ? t[2] : steps % 8 === 0 && t[8] ? t[8] : t[4];
  }
  // The styles the page offers, for this sheet's time signature. Each choice is {id, name, pat, rate, low, ...}.
  function styles(sheet) {
    var m = meter(sheet), beat = m.beat, n = m.beats, half = n % 2 === 0 && n > 2 ? m.bar / 2 : 0;
    function strikes(pat, low, id, name, hint, extra) {
      var rh = [[0, 'held', 'Held']]; if (half) rh.push([half, 'half', 'Twice a bar']); rh.push([beat, 'beat', 'Every beat']);
      return {id: id, name: name, hint: hint, rhythms: rh.map(function (r) { return Object.assign({id: r[1], name: r[2], pat: pat, rate: r[0], low: low}, extra || {}); })};
    }
    var bc;
    if (m.compound) bc = [['bcc', 'Bass, chord, chord', '1 c c', 2], ['long', 'Bass and chord', '1 - - c - -', 2], ['alt', 'Root and fifth', '1 c c 5 c c', 2]];
    else if (n === 3) bc = [['waltz', 'Waltz', '1 c c', beat], ['slow', 'Bass, then chord', '1 - c', beat], ['pulse', 'Waltz in eighths', '1 - c - c -', beat / 2]];
    else if (n === 2) bc = [['oom', 'Bass, chord', '1 c', beat], ['pulse', 'In eighths', '1 c 5 c', beat / 2]];
    else bc = [['alt', 'Root and fifth', '1 c 5 c', beat], ['bcc', 'Bass and chords', '1 c c c', beat], ['slow', 'Slow', '1 - c -', beat], ['pulse', 'In eighths', '1 - c - 5 - c -', beat / 2]];
    var rates = m.compound ? [[2, '8', 'Eighths'], [1, '16', 'Sixteenths']] : [[beat, '4', beat === 4 ? 'Quarters' : 'On the beat'], [beat / 2, '8', beat === 4 ? 'Eighths' : 'Twice a beat'], [beat / 4, '16', beat === 4 ? 'Sixteenths' : 'Four a beat']];
    rates = rates.filter(function (r) { return r[0] >= 1 && r[0] === Math.round(r[0]); });
    var eighth = m.compound ? 2 : Math.max(1, Math.round(beat / 2));
    // Lively (`dynamic/pulse`): phrase-shuffled upbeat piano weaving five joyful moods across 2–4 bar phrases
    // (3-3-2 acoustic pop pulse, classic hymn bounce, driving quarter chords, gospel walk, and sparkling bouncy arpeggios)
    // with crisp detached mid-chord bounce articulation (`bouncy: true`) and walking bass pickups (`w`).
    var pulseMoods = [
      {id: 'pop332', roll: 0.006, halfTimeMs: 0.175, vary: m.compound
        ? {short: ['1 - c'], calm: ['1 - c 5 - c', '1+5 - c 5 - c'], cont: ['1 - c 5 - w', '1 - c c 5 -'], fill: ['1 - c 5 c w', '1 - c 5 - w'], late: ['5 - c', 'c - w']}
        : n === 3 ? {short: ['1 - c -'], calm: ['1 - c - 5 c', '1 - - c 5 -'], cont: ['1 - c - 5 w', '1 - c 5 c -'], fill: ['1 - c - 5 w', '1 - c 5 c w'], late: ['c - 5 -', 'c - w -']}
        : n === 2 ? {short: ['1 c'], calm: ['1 - c 5', '1 c 5 c'], cont: ['1 - c w', '1 c 5 w'], fill: ['1 - c w'], late: ['c 5']}
        : {short: ['1 - c -', '1 - c 5'], calm: ['1 - - c - - 5 -', '1+5 - - c - - c -', '1 - - c - 5 c -'], cont: ['1 - - c - - w -', '1 - - c - 5 w -'], fill: ['1 - - c - 5 c -', '1 - - c - 5 w -'], late: ['c - 5 -', 'c - w -']}},
      {id: 'bounce', roll: 0.006, halfTimeMs: 0.175, vary: m.compound
        ? {short: ['1 c c'], calm: ['1 - c 5 - c', '1 c c 5 c c'], cont: ['1 - c 5 - w', '1 c c 5 - w'], fill: ['1 - c 5 c c', '1 - c 5 - w'], late: ['5 c c', '5 - w']}
        : n === 3 ? {short: ['1 - c -'], calm: ['1 - c - c -', '1 - c - 5 c'], cont: ['1 - c - c w', '1 - c - 5 w'], fill: ['1 - c - c -', '1 - c - 5 w'], late: ['c - c -', 'c - w -']}
        : n === 2 ? {short: ['1 c'], calm: ['1 c 5 c', '1 - c 5'], cont: ['1 c 5 w', '1 c - w'], fill: ['1 c 5 w'], late: ['5 c']}
        : {short: ['1 - c -', '1 c 5 c'], calm: ['1 - c - 5 - c -', '1 - c 5 - c - 5', '1 - c - 5 - c 5'], cont: ['1 - c - 5 - w -', '1 - c 5 - c w -'], fill: ['1 - c - 5 - c 5', '1 - c - 5 - w -'], late: ['5 - c -', '5 - w -']}},
      {id: 'drive', roll: 0.006, halfTimeMs: 0.175, vary: m.compound
        ? {short: ['1+c - c'], calm: ['1+c - c 5+c - c', '1+c c c 5+c - c'], cont: ['1+c - c 5+c - w', '1+c - c c - w'], fill: ['1+c - c 5+c c c', '1+c - c 5+c - w'], late: ['5+c - c', '5+c - w']}
        : n === 3 ? {short: ['1+c - c -'], calm: ['1+c - c - c -', '1+c - c - 5+c -'], cont: ['1+c - c - c w', '1+c - c - 5 w'], fill: ['1+c - c - 5+c -', '1+c - c - 5 w'], late: ['c - c -', '5+c - w -']}
        : n === 2 ? {short: ['1+c c'], calm: ['1+c c 5+c c', '1+c - 5+c c'], cont: ['1+c c 5+c w'], fill: ['1+c c 5+c w'], late: ['5+c c']}
        : {short: ['1+c - c -', '1+c - 5+c -'], calm: ['1+c - c - 5+c - c -', '1+c - c - 1+c - c 5', '1+c - c 5 1+c - c -'], cont: ['1+c - c - 5+c - w -', '1+c - c - 5+c - c w'], fill: ['1+c - c - 5+c - c 5', '1+c - c - 5+c - w -'], late: ['5+c - c -', '5+c - w -']}},
      {id: 'gospel', roll: 0.006, halfTimeMs: 0.175, vary: m.compound
        ? {short: ['1 - c'], calm: ['1 - c 5 - w', '1 c 5 c - w'], cont: ['1 - c 3 - w', '1 - c 5 c w'], fill: ['1 c 5 c - w', '1 - c 5 - w'], late: ['5 - w', 'c - w']}
        : n === 3 ? {short: ['1 - c -'], calm: ['1 - c - w -', '1 - c 5 - w'], cont: ['1 - c - 3 w', '1 - c 5 c w'], fill: ['1 - c 5 - w', '1 - c - w -'], late: ['c - w -', '5 - w -']}
        : n === 2 ? {short: ['1 w'], calm: ['1 c 5 w', '1 - c w'], cont: ['1 c 3 w'], fill: ['1 c 5 w'], late: ['c w']}
        : {short: ['1 - c -', '1 - w -'], calm: ['1 - c - 3 - c w', '1 - c 5 - c w -', '1 - - c 5 - w -'], cont: ['1 - c - 5 - w -', '1 - c 3 - c w -'], fill: ['1 - c 5 - c w -', '1 - c - 3 - c w'], late: ['5 - w -', 'c - w -']}},
      {id: 'sparkle', roll: 0.006, halfTimeMs: 0.175, vary: m.compound
        ? {short: ['1 5 c'], calm: ['1 5 c 8 c 5', '1 5 10 8 5 c'], cont: ['1 5 c 8 c w', '1 5 c 5 c w'], fill: ['1 5 10 8 c 5', '1 5 c 8 c w'], late: ['8 c 5', 'c 5 w']}
        : n === 3 ? {short: ['1 5 c -'], calm: ['1 5 c 8 c 5', '1 - 5 c 8 c'], cont: ['1 5 c 8 c w', '1 - 5 c 5 w'], fill: ['1 5 10 8 c 5', '1 5 c 8 c w'], late: ['8 c 5 -', 'c 5 w -']}
        : n === 2 ? {short: ['1 5'], calm: ['1 5 c 8', '1 5 c 5'], cont: ['1 5 c w'], fill: ['1 5 10 8'], late: ['c 8']}
        : {short: ['1 5 c -', '1 5 8 -'], calm: ['1 5 c - 5 c 8 -', '1 - 5 c - c 5 -', '1 5 10 - 5 c 8 -'], cont: ['1 5 c - 5 c w -', '1 - 5 c - c w -'], fill: ['1 5 10 - 5 c 8 -', '1 5 c - 5 c w -'], late: ['5 c 8 -', '5 c w -']}}];
    var pulseShort = m.compound ? '1 - c' : n === 2 ? '1 c' : '1 - c -';
    var adaptCalm = m.compound ? '1 - 5 c - 5' : n === 3 ? '1 - 5 - c -' : n === 2 ? '1 - c -' : '1 - - 5 - - c -';
    var adaptFill = m.compound ? '1 - 5 9 - 10' : n === 3 ? '1 - 5 - 9 -' : n === 2 ? '1 - 10 -' : '1 - 5 - 9 - 10 -';
    var adaptLate = m.compound ? 'c - 5' : n === 2 ? 'c -' : 'c - 9 -';
    // Adaptive (Flowing) weaves six calm pianist moods across the song by musical phrase (2–4 bars, transitioning
    // cleanly right after a cadence pause bar or every 4 bars, deterministic from songSeed + seed so Shuffle Style
    // creates fresh coherent takes). Pauses stay unhurried (warm 9th/10th shimmer, quiet walking pickup `w`, or gentle
    // settling instead of frantic eighth-note runs), with smart per-chord sustain pedal and feathered upper notes.
    var adaptMoods = [
      {id: 'sway', roll: 0.018, halfTimeMs: 0.21, vary: m.compound
        ? {short: ['1 - -'], calm: ['1 - 5 c - 5', '1 - 5 10 - 5'], cont: ['1 - c 5 - c', '1 - 5 9 - 5'], fill: ['1 - 5 9 - 10', '1 - 5 10 - 8', '1 - c 9 - -'], late: ['c - 5', '9 - 8']}
        : n === 3 ? {short: ['1 - c -', '1 - 5 -'], calm: ['1 - 5 - c -', '1 - c - 5 -', '1 - 5 - 10 -'], cont: ['1 - c - 9 -', '1 - 5 - c -'], fill: ['1 - 5 - 9 -', '1 - 5 - 10 -', '1 - c - 9 -'], late: ['c - 9 -', '5 - 10 -']}
        : n === 2 ? {short: ['1 -'], calm: ['1 - c -', '1 - 5 -'], cont: ['1 - c -', '1 - 5 -'], fill: ['1 - 10 -', '1 - 9 -'], late: ['c -', '9 -']}
        : {short: ['1 - c -', '1 - 10 -', '1 - 5 -'], calm: ['1 - - 5 - - c -', '1 - - 5 - - 10 -', '1 - 5 - c - - -'], cont: ['1 - - c - - 5 -', '1 - - 5 - - 9 -'], fill: ['1 - 5 - 9 - 10 -', '1 - - 5 - - 9 -', '1 - 5 - c - 9 -'], late: ['c - 9 -', '9 - 10 -', '5 - c -']}},
      {id: 'serene', roll: 0.016, halfTimeMs: 0.20, vary: m.compound
        ? {short: ['1 - -'], calm: ['1 5 8 10 - 8', '1 5 8 c - 8'], cont: ['1 5 8 9 - 8', '1 5 c 8 - 5'], fill: ['1 5 8 9 - 10', '1 5 8 10 - -'], late: ['9 - 10', 'c - 8']}
        : n === 3 ? {short: ['1 - 10 -', '1 - c -'], calm: ['1 - 5 - 10 -', '1 - 5 - c -', '1 - 5 - 9 -'], cont: ['1 - 5 - 9 -', '1 - c - 8 -'], fill: ['1 - 5 - 9 -', '1 - 5 - 10 -'], late: ['9 - 10 -', 'c - 8 -']}
        : n === 2 ? {short: ['1 -'], calm: ['1 - 10 -', '1 - c -'], cont: ['1 - 9 -', '1 - c -'], fill: ['1 - 9 -', '1 - 10 -'], late: ['9 -', 'c -']}
        : {short: ['1 - 10 -', '1 - c -', '1 - 5 -'], calm: ['1 - 5 - 10 - 8 -', '1 - 5 - c - 8 -', '1 - 5 - 9 - 8 -'], cont: ['1 - 5 - 9 - 10 -', '1 - c - 9 - 8 -'], fill: ['1 - 5 - 9 - 10 -', '1 - 5 - 10 - 9 -', '1 - 5 - c - 10 -'], late: ['9 - 10 -', 'c - 8 -', '8 - 9 -']}},
      {id: 'velvet', roll: 0.024, halfTimeMs: 0.21, vary: m.compound
        ? {short: ['1 - -'], calm: ['1 - 5 c - -', '1 - 5 10 - -'], cont: ['1 - - c - 5', '1 - 5 9 - -'], fill: ['1+5 - - 9 - -', '1 - 5 10 - w'], late: ['c - -', '9 - -']}
        : n === 3 ? {short: ['1 - c -', '1 - 5 -'], calm: ['1 - 5 - c -', '1 - - c - -'], cont: ['1 - c - 5 -', '1 - 5 - 9 -'], fill: ['1+5 - 9 - - -', '1 - 5 - w -', '1 - c - 9 -'], late: ['c - - -', '9 - - -']}
        : n === 2 ? {short: ['1 -'], calm: ['1 - c -', '1 - 5 -'], cont: ['1 - c -'], fill: ['1+5 - 9 -', '1 - w -'], late: ['c -']}
        : {short: ['1 - c -', '1 - 5 -'], calm: ['1 - - 5 - - c -', '1 - 5 - c - - -', '1 - - - 5 - c -'], cont: ['1 - - - c - 5 -', '1 - - 5 - - 9 -'], fill: ['1+5 - - - 9 - - -', '1 - 5 - 10 - - -', '1 - - - c - w -'], late: ['c - - -', '9 - - -', '5 - w -']}},
      {id: 'walk', roll: 0.018, halfTimeMs: 0.21, vary: m.compound
        ? {short: ['1 - -'], calm: ['1 - 5 c - 5', '1 - 5 10 - 5'], cont: ['1 - c 5 - w', '1 - 5 c - w'], fill: ['1 - 5 c - w', '1 - 5 9 - w', '1 - 5 10 - w'], late: ['c - w', '9 - w']}
        : n === 3 ? {short: ['1 - w -', '1 - c -'], calm: ['1 - 5 - c -', '1 - c - 5 -'], cont: ['1 - c - w -', '1 - 5 - w -'], fill: ['1 - 5 - w -', '1 - c - w -', '1 - 10 - w -'], late: ['c - w -', '5 - w -']}
        : n === 2 ? {short: ['1 -'], calm: ['1 - c -', '1 - 5 -'], cont: ['1 - w -'], fill: ['1 - w -', '1 - c -'], late: ['w -']}
        : {short: ['1 - w -', '1 - c -'], calm: ['1 - 5 - c - - -', '1 - - 5 - - c -', '1 - 5 - 10 - - -'], cont: ['1 - c - 5 - w -', '1 - - - c - w -'], fill: ['1 - 5 - c - w -', '1 - 5 - 10 - w -', '1 - c - 9 - w -'], late: ['c - w -', '9 - w -', '5 - w -']}},
      {id: 'rolled', roll: 0.030, halfTimeMs: 0.21, vary: m.compound
        ? {short: ['1 - -'], calm: ['1+5+10 - - c - -', '1+5 - - c - 5'], cont: ['1+5 - - c - -', '1 - - c - -'], fill: ['1+5+10 - - 9 - -', '1+5+9 - - c - -'], late: ['c - -', '9 - -']}
        : n === 3 ? {short: ['1+5+10 - - -', '1+5 - - -'], calm: ['1+5+10 - c - - -', '1+5 - c - 5 -'], cont: ['1+5 - c - - -', '1 - c - 5 -'], fill: ['1+5+10 - 9 - - -', '1+5+9 - c - - -'], late: ['c - - -', '9 - - -']}
        : n === 2 ? {short: ['1+5 -'], calm: ['1+5+10 - - -', '1+5 - c -'], cont: ['1+5 - - -'], fill: ['1+5+10 - - -', '1+5+9 - - -'], late: ['c -']}
        : {short: ['1+5+10 - - -', '1+5 - - -'], calm: ['1+5+10 - - - c - - -', '1+5 - - - c - 5 -', '1+5+8 - - - c - - -'], cont: ['1+5 - - - c - - -', '1 - - - c - 5 -'], fill: ['1+5+10 - - - 9 - - -', '1+5+9 - - - c - - -', '1+5+10 - - - - - w -'], late: ['c - - -', '9 - - -']}},
      {id: 'ballad', roll: 0.018, halfTimeMs: 0.27, vary: m.compound
        ? {short: ['1 - -'], calm: ['1 5 8 10 - 8', '1 5 9 8 - 5'], cont: ['1 5 8 c - 8', '1 5 10 8 - 5'], fill: ['1 - 5 9 - -', '1 - 5 10 - -'], late: ['9 - -', 'c - -']}
        : n === 3 ? {short: ['1 - 5 8', '1 - c -'], calm: ['1 - 5 8 10 -', '1 - 5 8 c -'], cont: ['1 - 5 9 8 -', '1 - 5 c 8 -'], fill: ['1 - 5 - 10 -', '1 - 5 - 9 -'], late: ['9 - - -', 'c - - -']}
        : n === 2 ? {short: ['1 -'], calm: ['1 - 5 8', '1 - c -'], cont: ['1 - 5 8'], fill: ['1 - 10 -', '1 - 9 -'], late: ['9 -']}
        : {short: ['1 - 5 8', '1 - c -'], calm: ['1 - 5 8 10 - 8 5', '1 - 5 9 10 - 8 -', '1 - 5 8 c - 8 -'], cont: ['1 - 5 8 9 - 8 -', '1 - 5 c - - 8 5'], fill: ['1 - 5 - 9 - 10 -', '1 - 5 - 10 - - -', '1 - 5 - c - 9 -'], late: ['9 - - -', 'c - 8 -', '10 - - -']}}];
    var adaptVary = adaptMoods[0].vary;
    // Dynamic phrase-shuffled Walking (`dynamic/walking`): weaves five musical walking-bass piano moods across 2–4 bar
    // phrases (classic stepwise bass walk, bass + mid-chord stride walk, warm gospel walk, pedaled lyrical walk, and
    // steady walking pulse), with diatonic stepwise bass sculpting (`walkLines`) and fast-tempo relaxation.
    var walkMoods = [
      {id: 'smooth', roll: 0.010, walkStep: true, vary: m.compound
        ? {short: ['1 - w', '1 - -'], calm: ['1 - 3 5 - w', '1 - 5 c - w'], cont: ['1 - c 5 - w', '1 - 3 5 - w'], fill: ['1 - 5 8 - w', '1 - 3 5 - w'], late: ['5 - w', 'c - w']}
        : n === 3 ? {short: ['1'], calm: ['1 3 w', '1 5 w'], cont: ['1 c w', '1 3 w'], fill: ['1 5 w', '1 3 w'], late: ['w']}
        : n === 2 ? {short: ['1'], calm: ['1 w', '1 5'], cont: ['1 w'], fill: ['1 w'], late: ['w']}
        : {short: ['1 w', '1 5'], calm: ['1 3 5 w', '1 5 3 w', '1 3 c w'], cont: ['1 3 5 w', '1 c 5 w'], fill: ['1 3 5 w', '1 5 8 w'], late: ['5 w', 'c w']}},
      {id: 'stride', roll: 0.008, vary: m.compound
        ? {short: ['1 - c', '1 - w'], calm: ['1 - c 5 - w', '1 c c 5 - w'], cont: ['1 - c 3 - w', '1 - c 5 - w'], fill: ['1 - c 5 c w', '1 - c 5 - w'], late: ['c - w', '5 - w']}
        : n === 3 ? {short: ['1'], calm: ['1 c w', '1+c 5 w'], cont: ['1 c w', '1 c 5'], fill: ['1 c w'], late: ['w']}
        : n === 2 ? {short: ['1'], calm: ['1+c w', '1 c'], cont: ['1 w'], fill: ['1+c w'], late: ['w']}
        : {short: ['1 c', '1 w'], calm: ['1 c 3 w', '1 c 5 w', '1+c 3 c w'], cont: ['1 c 5 w', '1 c 3 w'], fill: ['1 c 5 w', '1 c 8 w'], late: ['c w', '5 w']}},
      {id: 'gospel', roll: 0.010, walkStep: true, vary: m.compound
        ? {short: ['1+c - w'], calm: ['1+c - 3 5 - w', '1+5 - c 5 - w'], cont: ['1+c - 5 c - w', '1 - c 5 - w'], fill: ['1+c - 5 8 - w', '1+5 - c 5 - w'], late: ['5 - w', 'c - w']}
        : n === 3 ? {short: ['1+c'], calm: ['1+c 3 w', '1+5 c w'], cont: ['1+c 5 w', '1 c w'], fill: ['1+c 5 w'], late: ['w']}
        : n === 2 ? {short: ['1+c'], calm: ['1+c w', '1+5 w'], cont: ['1+c w'], fill: ['1+c w'], late: ['w']}
        : {short: ['1+c w', '1 w'], calm: ['1+c 3 5 w', '1+5 3 c w', '1 c 3 w'], cont: ['1+c 5 3 w', '1 c 5 w'], fill: ['1+c 3 5 w', '1+5 8 5 w'], late: ['3 w', '5 w']}},
      {id: 'lyrical', roll: 0.018, pedalMood: true, vary: m.compound
        ? {short: ['1 - -'], calm: ['1 - 5 c - w', '1 - - 5 - w'], cont: ['1 - - c - w', '1 - 5 c - w'], fill: ['1 - 5 9 - w', '1 - 5 c - w'], late: ['c - w', '9 - w']}
        : n === 3 ? {short: ['1'], calm: ['1 - w', '1 5 w'], cont: ['1 - w', '1 c w'], fill: ['1 5 w', '1 9 w'], late: ['w']}
        : n === 2 ? {short: ['1'], calm: ['1 w', '1 -'], cont: ['1 w'], fill: ['1 w'], late: ['w']}
        : {short: ['1 -', '1 w'], calm: ['1 - 5 w', '1 5 c w', '1 - c w'], cont: ['1 - c w', '1 - 5 w'], fill: ['1 5 9 w', '1 5 c w'], late: ['c w', '5 w']}},
      {id: 'pulse', roll: 0.008, walkStep: true, vary: m.compound
        ? {short: ['1 - w'], calm: ['1 - 5 8 - w', '1 5 c 8 - w'], cont: ['1 - 5 c - w', '1 - 3 5 - w'], fill: ['1 5 8 10 - w', '1 - 5 8 - w'], late: ['8 - w', '5 - w']}
        : n === 3 ? {short: ['1'], calm: ['1 5 w', '1 c w'], cont: ['1 5 w', '1 3 w'], fill: ['1 5 w'], late: ['w']}
        : n === 2 ? {short: ['1'], calm: ['1 w', '1 5'], cont: ['1 w'], fill: ['1 w'], late: ['w']}
        : {short: ['1 w', '1 c'], calm: ['1 5 8 w', '1 5 c w', '1 3 5 w'], cont: ['1 5 c w', '1 3 c w'], fill: ['1 5 8 w', '1 5 10 w'], late: ['8 w', 'c w']}}];
    var walkE = m.compound ? '1 - 5 8 - w' : n === 3 ? '1 - 5 - w -' : n === 2 ? '1 5 8 w' : '1 - 5 - 8 - w -';
    var walkDynExtra = {low: 40, smooth: true, adaptive: true, walking: true, roll: 0.010,
      fillPat: walkMoods[0].vary.fill[0], latePat: walkMoods[0].vary.late[0], shortPat: walkMoods[0].vary.short[0],
      vary: walkMoods[0].vary, moods: walkMoods};
    var walkRhythms = m.compound
      ? [Object.assign({id: '8', name: 'Eighths', pat: walkMoods[0].vary.calm[0], rate: 2, bassRing: true}, walkDynExtra)]
      : [Object.assign({id: '4', name: beat === 4 ? 'Quarters' : 'On the beat', pat: walkMoods[0].vary.calm[0], rate: beat}, walkDynExtra),
         {id: '8', name: beat === 4 ? 'Eighths' : 'Twice a beat', pat: walkE, rate: eighth, low: 40, bassRing: true, shortPat: '1 - w -'}];
    var rolledRhythms = [{id: 'held', name: 'Held', pat: '1+5+8+10', rate: 0, low: 40, roll: 0.032}];
    if (half) rolledRhythms.push({id: 'half', name: 'Twice a bar', pat: '1+5+8+10', rate: half, low: 40, roll: 0.028});
    // Unified phrase-shuffled guitar picking (`guitar/pick`): weaves eight acoustic fingerstyle moods across
    // 2–4 bar musical phrases (pinch, Travis folk, calm quarters, ballad arch, rise & shimmer, gentle harp,
    // breathing plucked chords, and 3-3-2 / alternating plucked chords), deterministic per songSeed + seed.
    var guitarPickMoods = [
      {id: 'pinch', vary: m.compound
        ? {short: ['T+b - g'], calm: ['T+b - g A - b', 'T+e - b g - b'], cont: ['T+e - b g - b'], fill: ['T+b g b e - -', 'T+e - b g - -'], late: ['b - g', 'e - -']}
        : n === 3 ? {short: ['T+b - g -'], calm: ['T+b - g - e -', 'T+e - g - b -'], cont: ['T - g b g -', 'T+b - g - b -'], fill: ['T+b - g b e -', 'T+e - g - - -'], late: ['g - e -', 'b - - -']}
        : n === 2 ? {short: ['T+b -'], calm: ['T+b - g b', 'T+e - g -'], cont: ['T+b - g -'], fill: ['T+b - e -'], late: ['b -']}
        : {short: ['T+b - g -', 'T+e - g -'], calm: ['T+b - g - A - e b', 'T+e - g b A - b -'], cont: ['T+e - g b A - b -', 'T+b - g - A - g -'], fill: ['T+b - g b e - b -', 'T+e - b g b - - -'], late: ['g - b -', 'b - e -']}},
      {id: 'travis', vary: m.compound
        ? {short: ['T - g'], calm: ['T - g b - g', 'A - b e - b'], cont: ['A - b e - b', 'T - b g - b'], fill: ['T g b e - b', 'T - g b - e'], late: ['b - e', 'g - b']}
        : n === 3 ? {short: ['T - g b'], calm: ['T - g b e -', 'A - g b g -'], cont: ['A - g b e -', 'T - b g b -'], fill: ['T - g b e -', 'T - b e - -'], late: ['b e -', 'g - b -']}
        : n === 2 ? {short: ['T -'], calm: ['T - b g', 'A - e b'], cont: ['A - b g'], fill: ['T - e b'], late: ['b -']}
        : {short: ['T - b g', 'T - g b'], calm: ['T - b g A - e g', 'T - g b A - e b'], cont: ['T - g b A - b g', 'T - b g A - g b'], fill: ['T - g b e - b -', 'T - b g e - - -'], late: ['g b e -', 'b - g -']}},
      {id: 'quarters', vary: m.compound
        ? {short: ['T - -'], calm: ['T - - b - g', 'T - - g - b'], cont: ['A - - b - g', 'T - - e - b'], fill: ['T - g b - e', 'T - - b - e'], late: ['b - -', 'e - -']}
        : n === 3 ? {short: ['T - g -'], calm: ['T - g - b -', 'T - b - g -'], cont: ['A - g - b -', 'T - g - e -'], fill: ['T - g - e -', 'T - b - e -'], late: ['g - b -']}
        : n === 2 ? {short: ['T -'], calm: ['T - g -', 'T - b -'], cont: ['A - b -'], fill: ['T - e -'], late: ['b -']}
        : {short: ['T - g -', 'T - b -'], calm: ['T - g - A - b -', 'T - b - A - g -'], cont: ['T - g - A - e -', 'T - b - A - e -'], fill: ['T - g - b - e -', 'T - b - e - - -'], late: ['g - b -', 'b - e -']}},
      {id: 'arch', vary: m.compound
        ? {short: ['T g b'], calm: ['T g b e - -', 'T g b - e b'], cont: ['T g b - e b', 'T g b e - b'], fill: ['T g b e - -', 'T - g b e -'], late: ['b e -', 'e - -']}
        : n === 3 ? {short: ['T g b -'], calm: ['T g b e - -', 'T g b - e -'], cont: ['T g b - e -', 'T - g b e -'], fill: ['T g b e - -', 'T - g b - -'], late: ['b e -', 'g - e -']}
        : n === 2 ? {short: ['T g'], calm: ['T g b -', 'T g e -'], cont: ['T g b -'], fill: ['T g e -'], late: ['b -']}
        : {short: ['T g b -', 'T - b -'], calm: ['T g b e - - b g', 'T g b - e - b -'], cont: ['T g b - e - b -', 'T - g b e - b -'], fill: ['T g b e - - - -', 'T - g b e - - -'], late: ['g b e -', 'b - e -']}},
      {id: 'shimmer', vary: m.compound
        ? {short: ['T g b'], calm: ['T g b e - -', 'T - g e - -'], cont: ['T g b - - -', 'T - b e - -'], fill: ['T g b e - -'], late: ['e - -']}
        : n === 3 ? {short: ['T g b -'], calm: ['T g b e - -', 'T - g e - -'], cont: ['T g b - - -', 'T - b e - -'], fill: ['T g b e - -', 'T - g - e -'], late: ['e - - -', 'b - - -']}
        : n === 2 ? {short: ['T -'], calm: ['T g b -', 'T - e -'], cont: ['T g b -'], fill: ['T g e -'], late: ['e -']}
        : {short: ['T g b -', 'T - e -'], calm: ['T g b e - - - -', 'T - g b e - - -'], cont: ['T g b - - - b -', 'T - g e - - b -'], fill: ['T g b e - - - -', 'T - g - e - - -'], late: ['b - e -', 'e - - -']}},
      {id: 'harp', vary: m.compound
        ? {short: ['T - g'], calm: ['T - g b - e', 'T - b e - b'], cont: ['T - b e - b', 'T - g e - b'], fill: ['T - g b - e', 'T - g e - -'], late: ['b - e', 'e - -']}
        : n === 3 ? {short: ['T - g -'], calm: ['T - g - b -', 'T - b - e -'], cont: ['T - g - e -', 'T - b - g -'], fill: ['T - g - e -', 'T - b - e -'], late: ['b - e -']}
        : n === 2 ? {short: ['T -'], calm: ['T - g -', 'A - b -'], cont: ['T - b -'], fill: ['T - e -'], late: ['b -']}
        : {short: ['T - g -', 'T - b -'], calm: ['T - g - b - e -', 'T - b - e - b -'], cont: ['T - g - e - b -', 'T - b - g - e -'], fill: ['T - g - b - e -', 'T - g - e - - -'], late: ['g - e -', 'b - e -']}},
      {id: 'pluck-calm', vary: m.compound
        ? {short: ['T+g+b+e - -'], calm: ['T+g+b+e - - g+b+e - -', 'T+g+b+e - - A+g+b+e - -'], cont: ['T+g+b+e - - g+b+e - b'], fill: ['T+g+b+e - - g+b+e - -'], late: ['g+b+e - -']}
        : n === 3 ? {short: ['T+g+b+e - - -'], calm: ['T+g+b+e - g+b+e - - -', 'T+g+b+e - - - g+b+e -'], cont: ['T+g+b+e - g+b+e - g+b+e -', 'T+g+b+e - - - g+b+e -'], fill: ['T+g+b+e - g+b+e - - -', 'T+g+b+e - - - b -'], late: ['g+b+e - - -']}
        : n === 2 ? {short: ['T+g+b+e -'], calm: ['T+g+b+e - g+b+e -'], cont: ['T+g+b+e - - -'], fill: ['T+g+b+e - - -'], late: ['g+b+e -']}
        : {short: ['T+g+b+e - - -'], calm: ['T+g+b+e - - - A+g+b+e - - -', 'T+g+b+e - - - g+b+e - - -'], cont: ['T+g+b+e - - - g+b+e - b -', 'T+g+b+e - - - A+g+b+e - - -'], fill: ['T+g+b+e - - - g+b+e - - -', 'T+g+b+e - - - - - b -'], late: ['g+b+e - - -', 'b - - -']}},
      {id: 'pluck-groove', vary: m.compound
        ? {short: ['T+g+b+e - -'], calm: ['T+g+b+e - g+b+e A+g+b+e - g+b+e', 'T+g+b+e - - g+b+e - g+b+e'], cont: ['T+g+b+e - - A+g+b+e - g+b+e'], fill: ['T+g+b+e - - g+b+e - -'], late: ['g+b+e - -']}
        : n === 3 ? {short: ['T+g+b+e - g+b+e -'], calm: ['T+g+b+e - g+b+e - g+b+e -', 'T+g+b+e - g+b+e - A+g+b+e -'], cont: ['T+g+b+e - g+b+e - g+b+e -'], fill: ['T+g+b+e - g+b+e - - -'], late: ['g+b+e - - -']}
        : n === 2 ? {short: ['T+g+b+e -'], calm: ['T+g+b+e - g+b+e -', 'T+g+b+e - A+g+b+e -'], cont: ['T+g+b+e - g+b+e -'], fill: ['T+g+b+e - - -'], late: ['g+b+e -']}
        : {short: ['T+g+b+e - g+b+e -', 'T+g+b+e - - -'], calm: ['T+g+b+e - - g+b+e - - A+g+b+e -', 'T+g+b+e - g+b+e - A+g+b+e - g+b+e -'], cont: ['T+g+b+e - - g+b+e - - g+b+e -', 'T+g+b+e - g+b+e - A+g+b+e - - -'], fill: ['T+g+b+e - - g+b+e - - - -', 'T+g+b+e - - - A+g+b+e - - -'], late: ['g+b+e - - -', 'A+g+b+e - - -']}}];
    var pickExtra = {pick: true, adaptive: true, settle: true, fillPat: m.compound ? 'T g b e - -' : n === 2 ? 'T g b -' : 'T g b e - - - -', latePat: m.compound ? 'b - e' : n === 2 ? 'b -' : 'g - b -', vary: guitarPickMoods[0].vary, moods: guitarPickMoods};
    // Dynamic phrase-shuffled Folk strumming (`guitar/folk`): weaves six acoustic folk moods across 2–4 bar phrases
    // (classic campfire, bass-strum folk, 3-3-2 acoustic push, open breathe, soft palm-damped pocket, and pick-strum hybrid)
    var guitarFolkMoods = [
      {id: 'campfire', vary: m.compound
        ? {short: ['D d U', 'D - U'], calm: ['D - U d - U', 'D d U B d U'], cont: ['B - U d - U', 'B d U d - U'], fill: ['D - - d - U', 'D - U d - -'], late: ['d - U', 'd U -']}
        : n === 3 ? {short: ['D - d U', 'B - d U'], calm: ['D - d U d U', 'D - d U - U'], cont: ['B - d U d U', 'B - d - d U'], fill: ['D - - U d U', 'D - d - - U'], late: ['d U - -', '- U d U']}
        : n === 2 ? {short: ['D U', 'd U'], calm: ['D - d U', 'D U d U'], cont: ['B - d U'], fill: ['D - - U'], late: ['d U']}
        : {short: ['D - d U', 'B - d U'], calm: ['D - d U - U d U', 'D - d U - U d -', 'D - B U - U d U'], cont: ['B - d U - U d U', 'B - d U - U - U', 'D - d - - U d U'], fill: ['D - - U - U d U', 'D - d U - - d U'], late: ['- U d U', '- U d -', 'd - U -']}},
      {id: 'bassfolk', vary: m.compound
        ? {short: ['T d U'], calm: ['T - U A d U', 'T d U A - U'], cont: ['A - U T d U', 'T - U d - U'], fill: ['T - - A - U'], late: ['A - U', 'd - U']}
        : n === 3 ? {short: ['T - d U'], calm: ['T - d U d U', 'T - d - d U'], cont: ['A - d U d U', 'A - d - d U'], fill: ['T - d - - U', 'T - d U - -'], late: ['d - U -', 'd U - -']}
        : n === 2 ? {short: ['T d'], calm: ['T - d U', 'T d A U'], cont: ['A - d U'], fill: ['T - - U'], late: ['d U']}
        : {short: ['T - d U', 'T - d -'], calm: ['T - d U - U d U', 'T - d U A - d U', 'T - d U A U d U'], cont: ['A - d U - U d U', 'T - d U A - d -', 'A - d U T - d U'], fill: ['T - d U - - A U', 'T - - U A - d U'], late: ['A - d U', 'A - d -']}},
      {id: 'push', vary: m.compound
        ? {short: ['D - U'], calm: ['D - U - d U', 'D - - U d U'], cont: ['B - U - d U', 'B - - U d U'], fill: ['D - - U d -'], late: ['- d U']}
        : n === 3 ? {short: ['D - - U'], calm: ['D - - U d U', 'D - d - - U'], cont: ['B - - U d U', 'B - d - - U'], fill: ['D - - U d -'], late: ['- U d -']}
        : n === 2 ? {short: ['D U'], calm: ['D - - U', 'D - d U'], cont: ['B - - U'], fill: ['D - - U'], late: ['- U']}
        : {short: ['D - - U', 'D - d U'], calm: ['D - - U - d U -', 'D - - d - U d U', 'D - d U - d - U'], cont: ['B - - U - d U -', 'B - - d - U d U', 'D - - U - d - U'], fill: ['D - - U - d - -', 'D - - d - - d U'], late: ['- d U -', '- d - U']}},
      {id: 'breathe', vary: m.compound
        ? {short: ['D - -'], calm: ['D - - d - U', 'D - - - - U'], cont: ['B - - d - U', 'T - - d - U'], fill: ['D - - - - U', 'D - - - - -'], late: ['d - -', '- - U']}
        : n === 3 ? {short: ['D - - -'], calm: ['D - - - d U', 'D - - U - -'], cont: ['B - - - d U', 'T - - - d U'], fill: ['D - - - - U', 'D - - - - -'], late: ['- - d U', 'd - - -']}
        : n === 2 ? {short: ['D -'], calm: ['D - - U', 'D - d -'], cont: ['B - - U'], fill: ['D - - -'], late: ['- U']}
        : {short: ['D - - U', 'D - d -'], calm: ['D - - - d U - U', 'D - - U - - d U', 'D - - - B - d U'], cont: ['B - - - d U - U', 'B - - U d - - U', 'T - - - d - U -'], fill: ['D - - - - - d U', 'D - - - d - - -'], late: ['d - - U', 'd - - -']}},
      {id: 'pocket', vary: m.compound
        ? {short: ['D k U'], calm: ['D - U k - U', 'D d U k d U'], cont: ['B - U k - U', 'T - U k d U'], fill: ['D - - k - U'], late: ['k - U']}
        : n === 3 ? {short: ['D - k U'], calm: ['D - k U d U', 'D - d U k U'], cont: ['B - k U d U', 'T - k U d U'], fill: ['D - k U - -'], late: ['k U - -', 'd U - -']}
        : n === 2 ? {short: ['D k'], calm: ['D U k U', 'D - k U'], cont: ['B U k U'], fill: ['D - k U'], late: ['k U']}
        : {short: ['D - k U', 'D - d U'], calm: ['D - k U - U d U', 'D - d U k - d U', 'D - k U - U k U'], cont: ['B - k U - U d U', 'B - d U k - d U', 'T - k U - U d U'], fill: ['D - k U - - d U', 'D - - U k - d U'], late: ['k - d U', '- U k U']}},
      {id: 'hybrid', vary: m.compound
        ? {short: ['T g d'], calm: ['T g b d - U', 'T g d A b U'], cont: ['A g b d - U', 'T - g d - U'], fill: ['T g b e - -', 'T g b d - -'], late: ['g b d', 'g b e']}
        : n === 3 ? {short: ['T g d U'], calm: ['T g d U d U', 'T g b d - U'], cont: ['A g d U d U', 'T g b d - -'], fill: ['T g b e - -', 'T - g b d -'], late: ['g b d -', 'g b - -']}
        : n === 2 ? {short: ['T g'], calm: ['T g d U', 'T b d U'], cont: ['A g d U'], fill: ['T g b -'], late: ['g d']}
        : {short: ['T g d U', 'T - d U'], calm: ['T g d U - U d U', 'T - g b d - U -', 'T g d U A g d U'], cont: ['T g b d - U d U', 'A g d U - U d -', 'T - g b d U - U'], fill: ['T g b e - - d U', 'T - g b d - - -'], late: ['g b d -', 'g b e -']}}];
    // Ballad strumming (`guitar/ballad`): one steady, gentle strum the whole song through: the full chord, slowly, where it comes,
    // then a light touch on every beat (in compound time also on the last eighth of each beat). The strokes stand on the beats of the
    // bar (`steady`, accompanyOn), also after a chord that comes off the beat; only where the tune holds on to the end of a bar does an
    // upstroke or two lead on, and Shuffle changes those. (Until 2026-12-31 it went through five moods, and sounded unsteady.)
    var balladPat = m.compound ? 'D - U d - U' : n === 3 ? 'D - d - d -' : n === 2 ? 'D - d -' : 'D - d - d - d -';
    var balladShort = m.compound ? 'D - U' : n === 2 ? 'D -' : 'D - d -';
    var guitarBalladMoods = [{id: 'steady', roll: 0.022, softStrum: true, steady: true}];
    var folkExtra = {adaptive: true, fillPat: guitarFolkMoods[0].vary.fill[0], latePat: guitarFolkMoods[0].vary.late[0], vary: guitarFolkMoods[0].vary, moods: guitarFolkMoods};
    var balladExtra = {adaptive: true, fillPat: balladPat, moods: guitarBalladMoods};
    // Backbeat strum (`guitar/backbeat`, 4/4), taken from a recording (BF526): one figure over two bars, the hand going down on the
    // beats and up between them, a muted slap (K) on beat 3 of every bar, no stroke on beat 1 of the second. Its flag `groove` (accompanyOn)
    // takes the figure's two parts bar by bar, by the place in the bar, and plays the last upstroke before a chord change on the next chord.
    var BACKBEAT = 'D - - U K U D U | - U - U K U d U';
    // guitar strums and picking, by the time signature: [id, name, hint, pattern, shortPat, extra]
    var GUITAR = m.compound ? [
      ['folk', 'Folk strum', 'phrase-shuffled acoustic folk strumming: campfire, bass-strum, 3-3-2 push, open breathe, soft pocket and pick-strum hybrid', guitarFolkMoods[0].vary.calm[0], guitarFolkMoods[0].vary.short[0], folkExtra],
      ['ballad', 'Ballad', 'a steady, gentle strum: the chord slowly, then a light touch on every beat', balladPat, balladShort, balladExtra],
      ['country', 'Country', 'bass, then strums, the other bass', 'T D U A D U', 'T D U'],
      ['pick', 'Fingerpicking', 'phrase-shuffled fingerpicking, ballad arches, harp and plucked chords', 'T+b - g A - b | T+e - b g - b', 'T+b - g', pickExtra]]
      : n === 3 ? [
      ['folk', 'Folk strum', 'phrase-shuffled acoustic folk strumming: campfire, bass-strum, 3-3-2 push, open breathe, soft pocket and pick-strum hybrid', guitarFolkMoods[0].vary.calm[0], guitarFolkMoods[0].vary.short[0], folkExtra],
      ['ballad', 'Ballad', 'a steady, gentle strum: the chord slowly, then a light touch on every beat', balladPat, balladShort, balladExtra],
      ['country', 'Country', 'bass, then strums, the other bass', 'T - D U D U | A - D U D U', 'T - D U'],
      ['pick', 'Fingerpicking', 'phrase-shuffled fingerpicking, ballad arches, harp and plucked chords', 'T+b - g - e - | T - g b g -', 'T+b - g -', pickExtra]]
      : n === 2 ? [
      ['folk', 'Folk strum', 'phrase-shuffled acoustic folk strumming: campfire, bass-strum, 3-3-2 push, open breathe, soft pocket and pick-strum hybrid', guitarFolkMoods[0].vary.calm[0], guitarFolkMoods[0].vary.short[0], folkExtra],
      ['ballad', 'Ballad', 'a steady, gentle strum: the chord slowly, then a light touch on every beat', balladPat, balladShort, balladExtra],
      ['country', 'Country', 'bass, strum, the other bass, strum', 'T D A D', 'T D'],
      ['pick', 'Fingerpicking', 'phrase-shuffled fingerpicking, ballad arches, harp and plucked chords', 'T+b - g b', 'T+b -', pickExtra]]
      : [
      ['folk', 'Folk strum', 'phrase-shuffled acoustic folk strumming: campfire, bass-strum, 3-3-2 push, open breathe, soft pocket and pick-strum hybrid', guitarFolkMoods[0].vary.calm[0], guitarFolkMoods[0].vary.short[0], folkExtra],
      ['ballad', 'Ballad', 'a steady, gentle strum: the chord slowly, then a light touch on every beat', balladPat, balladShort, balladExtra],
      ['backbeat', 'Backbeat strum', 'a two-bar strum with a muted slap on beat 3, the next chord coming in early', BACKBEAT, 'D - - U', {groove: true}],
      ['country', 'Country', 'bass, strum, the other bass, strum', 'T - D U A - D U', 'T - D U'],
      ['pick', 'Fingerpicking', 'phrase-shuffled fingerpicking, ballad arches, harp and plucked chords', 'T+b - g - A - e b | T+e - g b A - b -', 'T+b - g -', pickExtra]];
    // Pure 4-part hymnal Chorale (`dynamic/chorale/half`): consistent, reverent bass + voice-led tenor across all meters
    // (4/4, 3/4, 3/2, 6/8, 9/8, 12/8, 2/4), warm per-chord sustain pedal, smooth diatonic passing notes, and expressive
    // SATB phrase shaping — faithful to a 4-part hymnal without dynamic mood shuffling.
    var choraleRate = m.compound ? 6 : beat;
    var choralePat = m.compound ? '1+t 1+t | 1+t t'
      : n === 3 ? '1+t - t | 1+t - -'
      : n === 2 ? '1+t - | 1+t t'
      : '1+t - 1+t - | 1+t - t -';
    var choraleShort = m.compound ? '1+t' : n <= 3 ? '1+t' : '1+t -';
    var choraleRhythms = [
      {id: 'held', name: 'Held', pat: '1+t', rate: 0, low: 40, passing: true, chorale: true},
      {id: 'half', name: 'Twice a bar', pat: choralePat, shortPat: choraleShort, rate: choraleRate, low: 40,
        passing: true, chordPedal: true, chorale: true, roll: 0.008}];
    return [
      {id: 'strike', name: 'Strike', hint: 'the chord in one stroke', kinds: [
        strikes('1+5', 41, 'two', 'Two notes', 'root and fifth'),
        strikes('1+3+5', 43, 'three', 'Three notes', 'the whole triad'),
        strikes('1+5+8', 40, 'open', 'Open', 'root, fifth, octave'),
        strikes('1+5 | c', 41, 'hymn', 'Hymn', 'low at the chord, higher while it lasts')]},
      {id: 'bass', name: 'Bass + chord', hint: 'a bass note, then the chord', kinds: bc.filter(function (b) { return b[3] >= 1 && b[3] === Math.round(b[3]); }).map(function (b) {
        return {id: b[0], name: b[1], hint: b[2], rhythms: [{id: 'x', name: '', pat: b[2], rate: b[3], low: 40, smooth: true}]};
      })},
      {id: 'arp', name: 'Arpeggio', hint: 'the chord one note at a time', kinds: ARP.map(function (a) {
        return {id: a[0], name: a[1], hint: a[2], rhythms: rates.map(function (r) {
          var steps = Math.round(m.bar / r[0]), extra = a[5] || {};
          var item = {id: r[1], name: r[2], pat: arpPattern(a, steps), rate: r[0], low: a[4]};
          if (extra.bassRing) item.bassRing = true;
          if (extra.shortPat && steps >= 8) item.shortPat = extra.shortPat;
          return item;
        })};
      })},
      {id: 'guitar', name: 'Guitar', hint: 'strummed or picked like a guitar', kinds: GUITAR.map(function (gk) {
        var extra = gk[5] || {};
        var strum8 = Object.assign({id: '8', name: '', pat: gk[3], shortPat: gk[4], rate: eighth, low: 40, guitar: true}, extra), rhythms = [strum8];
        // Folk strum and Ballad also strum on the beat, for a sheet written in long notes (accompanyOn: strumHalfTimed)
        if (extra.moods && !extra.pick && !m.compound && beat > eighth) {
          strum8.name = beat === 4 ? 'Eighths' : 'Twice a beat';
          rhythms.push(Object.assign({}, strum8, {id: '4', name: beat === 4 ? 'Quarters' : 'On the beat', rate: beat}));
        }
        return {id: gk[0], name: gk[1], hint: gk[2], pick: !!extra.pick, rhythms: rhythms};
      })},
      {id: 'dynamic', name: 'Dynamic', hint: 'musical patterns that breathe and move', kinds: [
        {id: 'adaptive', name: 'Adaptive', hint: 'phrase-shuffled flowing piano: warm pedaled sway, serene arches, soft rolled chords and lyrical walks, unhurried on pauses', rhythms: [
          {id: '8', name: '', pat: adaptCalm, fillPat: adaptFill, latePat: adaptLate, shortPat: m.compound ? '1 - -' : '1 - c -', rate: eighth, low: 40, bassRing: true, chordPedal: true, adaptive: true, smooth: true, settle: true, feather: true, roll: 0.020, vary: adaptVary, moods: adaptMoods}]},
        {id: 'rolled', name: 'Rolled', hint: 'soft upward harp-like chords', rhythms: rolledRhythms},
        {id: 'pulse', name: 'Pulse', hint: 'phrase-shuffled lively piano: joyful 3-3-2 pop pulse, cheerful bounce, driving chords, gospel walk and sparkling arpeggios', rhythms: [
          {id: '8', name: '', pat: pulseMoods[0].vary.calm[0], fillPat: pulseMoods[0].vary.fill[0], latePat: pulseMoods[0].vary.late[0], shortPat: pulseShort, rate: eighth, low: 40, smooth: true, adaptive: true, bouncy: true, roll: 0.006, vary: pulseMoods[0].vary, moods: pulseMoods}]},
        {id: 'walking', name: 'Walking', hint: 'phrase-shuffled walking bass piano: smooth stepwise walks, bass-and-chord stride, warm gospel walk and lyrical pedaled lines', rhythms: walkRhythms},
        {id: 'chorale', name: 'Chorale', hint: 'bass and tenor, as in a hymnal', rhythms: choraleRhythms}]}];
  }
  // which style a pattern is: {family, kind, rhythm} (indices into styles()), by its "style" hint or by its pattern
  function findStyle(sheet, a) {
    if (!a || !a.pat) return null;
    var st = styles(sheet), hint = (a.style || '').split('/'), norm = patternText(parsePattern(a.pat)), found = null, byHint = null;
    st.forEach(function (f, fi) { f.kinds.forEach(function (k, ki) { k.rhythms.forEach(function (r, ri) {
      var same = patternText(parsePattern(r.pat)) === norm && r.rate === (a.rate || 0);
      if (same && !found) found = {family: fi, kind: ki, rhythm: ri};
      if (same && f.id === hint[0] && k.id === hint[1]) byHint = {family: fi, kind: ki, rhythm: ri};
    }); }); });
    return byHint || found;
  }
  function styleName(sheet, a) {
    if (!a || !a.pat) return 'No left hand';
    var f = findStyle(sheet, a); if (!f) return a.pat;
    var st = styles(sheet), fam = st[f.family], k = fam.kinds[f.kind], r = k.rhythms[f.rhythm];
    return (fam.id === 'bass' || !r.name) ? k.name : fam.name + ': ' + k.name.toLowerCase() + ', ' + r.name.toLowerCase();
  }

  // The left hand the patterns give: {events: [{p: [pitches] | null, d, ring}], marks: [{t, text}]}, or null when the
  // sheet has none. sheet.acc is the pattern of the whole song, a note's "lh" changes it from that note on (or with
  // "for": "bar" / "chord" only until the bar or the chord ends). A pattern is {pat, rate, low, pedal, style}. The
  // upbeat bar stays empty, the last bar is one held chord (unless acc.end is false), and a note that would reach the
  // right hand sounding over it takes its whole figure down an octave: the hands do not cross. Never lower than E2 for the bass figure
  // (C2 before) or C3 for the chord in the middle (E2 before): a hymn whose melody is low (G3) kept the chords in the muddy low register.
  function accompany(sheet) {
    var base = sheet.acc || null, notes = sheet.notes;
    if (!base && !notes.some(function (n) { return n.lh; })) return null;
    var bar = barLen(sheet), beat = beatLen(sheet), off = gridOff(sheet), on = onsets(notes), spans = chordSpans(sheet);
    var endG = endGrid(sheet), first = off ? bar : 0;
    if (endG <= 0) return null;
    function spanAt(g) { for (var k = spans.length - 1; k >= 0; k--) if (spans[k].g <= g) return g < spans[k].end ? spans[k] : null; return null; }
    // the pattern changes, snapped to the beat like the chords
    var changes = [];
    notes.forEach(function (n, i) {
      if (!n.lh) return;
      var g = on[i] + off; g -= g % beat; if (g < first) g = first;
      var sp = spanAt(g), until = n.lh['for'] === 'bar' ? (Math.floor(g / bar) + 1) * bar : n.lh['for'] === 'chord' && sp ? sp.end : Infinity;
      changes.push({g: g, end: until, a: n.lh, i: i});
    });
    var bars = [], fx = fifths(sheet); for (var b = 0; b < endG; b += bar) bars.push({g: b, len: Math.min(bar, endG - b), beat: beat, fifths: fx});
    var fills = rightHand(sheet), mel = [], last = -1;   // the right hand: the melody (and voice2), or the lowest note added under it
    notes.forEach(function (n, i) { if (!isRest(n)) mel.push([on[i] + off, on[i] + off + len(n), fills && fills[i] ? fills[i][0] : n.p]); });
    for (var i = notes.length - 1; i >= 0; i--) if (!isRest(notes[i]) && !tied(notes, i)) { last = on[i] + off; break; }
    if (sheet.voice2 && sheet.voice2.length) {
      var v2 = sheet.voice2, v2on = onsets(v2);
      v2.forEach(function (n, i) { if (!isRest(n)) mel.push([v2on[i] + off, v2on[i] + off + len(n), n.p]); });
      for (var j = v2.length - 1; j >= 0; j--) if (!isRest(v2[j]) && !tied(v2, j)) { last = Math.max(last, v2on[j] + off); break; }
      mel.sort(function (a, b) { return a[0] - b[0]; });
    }
    var out = accompanyOn({bars: bars, first: first, chords: spans, mel: mel, last: last, base: base, changes: changes, bpm: sheet.tempo || 0});
    var events = [];
    function push(p, d, ring, src) {
      var prev = events[events.length - 1];
      if (!p && prev && !prev.p) { prev.d += d; return; }
      var e = {p: p, d: d}; if (ring) e.ring = ring;
      if (src && src.fresh) e.fresh = true;   // the first note of a chord's stretch is played a little harder
      if (src && src.cont) e.cont = true;
      if (src && src.pause) e.pause = true;
      if (src && src.walk) e.walk = true;
      if (src && src.feather) e.feather = true;
      if (src && src.bouncy) e.bouncy = true;
      if (src && src.chorale) e.chorale = true;
      if (src && src.walking) e.walking = true;
      if (src && src.passWalk) e.passWalk = true;
      if (src && src.tied) e.tied = src.tied;
      if (src && src.mood) e.mood = src.mood;
      if (src && src.roll != null) e.roll = src.roll;
      if (src && src.inst) {
        e.inst = src.inst;
        if (src.mute) e.mute = true;
        if (src.up) e.up = true;
        if (src.pluck) e.pluck = true;
        if (src.thumb) e.thumb = true;
        if (src.rings) e.rings = src.rings;
        if (src.strumDyn) e.strumDyn = true;
        if (src.groove) e.groove = src.groove;
        if (src.stroke) e.stroke = src.stroke;
        if (src.softMute) e.softMute = true;
        if (src.softStrum) e.softStrum = true;
      }   // a guitar strum or fingerpluck (played by the page, not written in the sheet)
      events.push(e);
    }
    if (first) push(null, first - off);   // the upbeat
    out.events.forEach(function (e) { push(e.p, e.d, e.ring, e); });
    return {events: events, marks: out.marks.map(function (m) { return {t: m.g - off, a: m.a, song: m.song}; }), changes: changes};
  }
  // The left hand over any music, bar by bar (accompany above gives it a lead sheet; the web app a sheet of the app). tl:
  //   bars: [{g, len, beat, fifths}] every bar's start and length in sixteenths (g counts from the first bar line), its
  //                                 beat and key signature (both optional: for passing notes)
  //   first                         where the left hand may start: after an upbeat bar
  //   chords: [{g, info, end}]      on the beat, in order; end is the next chord's g, or the end of the music
  //   mel: [[from, to, pitch]]      the right hand's lowest note, in order of `from`
  //   last                          g of the last note struck (its bar is one held chord), or -1
  //   base, changes: [{g, end, a}]  the pattern of the whole, and the patterns that take over at g (until end)
  // -> {events: [{g, d, p: [pitches] | null, ring}], marks: [{g, a, song}]}: in order from `first`, none over a bar line
  function accompanyOn(tl) {
    var bars = tl.bars, spans = tl.chords, changes = tl.changes || [], base = tl.base || null, first = tl.first || 0, mel = tl.mel;
    var endG = bars.length ? bars[bars.length - 1].g + bars[bars.length - 1].len : 0;
    function barAt(g) { var k = 0; while (k < bars.length - 1 && bars[k + 1].g <= g) k++; return k; }
    function spanAt(g) { for (var k = spans.length - 1; k >= 0; k--) if (spans[k].g <= g) return g < spans[k].end ? spans[k] : null; return null; }
    function patAt(g) {
      var a = base;
      changes.forEach(function (c) { if (c.g <= g && c.end === Infinity) a = c.a; });
      changes.forEach(function (c) { if (c.g <= g && g < c.end && c.end !== Infinity) a = c.a; });
      return a;
    }
    var cuts = {}; cuts[first] = 1;
    bars.forEach(function (b) { if (b.g > first && b.g < endG) cuts[b.g] = 1; });
    spans.forEach(function (s) { if (s.g > first && s.g < endG) cuts[s.g] = 1; });
    changes.forEach(function (c) { if (c.g > first && c.g < endG) cuts[c.g] = 1; if (c.end > first && c.end < endG) cuts[c.end] = 1; });
    var at = Object.keys(cuts).map(Number).sort(function (x, y) { return x - y; });
    function melLow(g, d) {   // the lowest note of the right hand sounding in [g, g + d)
      var lo = Infinity;
      for (var k = 0; k < mel.length && mel[k][0] < g + d; k++) if (mel[k][1] > g) lo = Math.min(lo, mel[k][2]);
      return lo;
    }
    var lastBar = tl.last >= 0 ? barAt(tl.last) : -1, events = [], marks = [], lastA = null, prevMid = null, prevTen = null;
    // Varied (`vary`): each stretch takes one of the style's figures for its situation by a random number made from the
    // song and from acc.seed (the take; 0 is the song's own, another number is another take), so the same notes play
    // every time; half the time a stretch keeps the figure it took last time, so a figure carries on for a while
    var songSeed = spans.length * 7919 + Math.round(endG) * 131 + mel.length * 17, lastPick = {};
    function rnd(x) { x = (x + 0x6D2B79F5) | 0; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }
    function varyPick(kind, n, a, seed) {
      var base = songSeed + seed * 104729 + Math.round(a) * 977 + kind.charCodeAt(0) * 31, prev = lastPick[kind];
      var k = prev != null && prev < n && rnd(base) < 0.5 ? prev : Math.floor(rnd(base ^ 0x5bd1e995) * n);
      lastPick[kind] = k; return k;
    }
    // Adaptive: where in [a, z) the melody stops moving (its last note starts, or it rests) and holds on to z, on the grid
    // of `rate` from a; -1 when it moves until less than half a bar (at least 6 sixteenths) is left: no room to bloom
    function holdFrom(a, z, rate, barL) {
      var h = a;
      for (var k = 0; k < mel.length && mel[k][0] < z; k++) if (mel[k][0] > a) h = mel[k][0];
      h = a + Math.ceil((h - a) / rate) * rate;
      return z - h >= Math.max(6, barL / 2) ? h : -1;
    }
    function melPc(g) { for (var k = mel.length - 1; k >= 0; k--) if (mel[k][0] <= g + 0.01) return g < mel[k][1] ? mod12(mel[k][2]) : null; return null; }
    function melPcsIn(g, d) {
      var out = [];
      for (var k = 0; k < mel.length && mel[k][0] < g + d; k++) if (mel[k][1] > g) out.push(mod12(mel[k][2]));
      return out;
    }
    // Phrase-grouped mood schedule for styles with `moods` (Adaptive / Flowing): stay in one mood for a musical
    // phrase (2–4 bars, transitioning cleanly right after a long-pause cadence bar or every 4 bars) without repeating
    // the same mood back-to-back, deterministic from songSeed + acc.seed.
    var moodCache = {};
    function moodForBar(acc, bi) {
      if (!acc || !acc.moods || !acc.moods.length) return null;
      var key = (acc.guitar ? 'g:' : 'p:') + acc.moods[0].id + ':' + acc.moods.length + ':' + (acc.seed | 0);
      if (!moodCache[key]) {
        var sched = [], curM = null, pLen = 0, pIdx = 0;
        var isPauseBar = function (b) {
          var lastOn = b.g;
          for (var k = 0; k < mel.length && mel[k][0] < b.g + b.len; k++) if (mel[k][0] >= b.g) lastOn = mel[k][0];
          return b.len >= (b.beat || 4) * 2 && (b.g + b.len - lastOn) >= Math.max(6, b.len / 2);
        };
        bars.forEach(function (b, idx) {
          var prevPause = idx > 0 && isPauseBar(bars[idx - 1]);
          if (!curM || pLen >= 4 || (prevPause && pLen >= 2)) {
            var prevId = curM ? curM.id : null;
            var cands = acc.moods.filter(function (m) { return m.id !== prevId; });
            if (!cands.length) cands = acc.moods;
            curM = cands[Math.floor(rnd(songSeed + (acc.seed | 0) * 104729 + pIdx * 6151) * cands.length)];
            pLen = 0; pIdx++;
          }
          sched[idx] = curM;
          if (b.len >= (b.beat || 4) * 2) pLen++;
        });
        moodCache[key] = sched;
      }
      return moodCache[key][bi] || acc.moods[0];
    }
    at.forEach(function (a, k) {
      var z = k + 1 < at.length ? at[k + 1] : endG, sp = spanAt(a), acc = patAt(a), parts = acc ? parsePattern(acc.pat) : [];
      if (acc && /^guitar\//.test(acc.style || '')) {
        if (!acc.guitar) acc = Object.assign({}, acc, {guitar: true});   // a saved pattern knows its style, not the flag
        if (acc.pick == null && /^guitar\/(pick|travis|arp|harp)/.test(acc.style)) acc = Object.assign({}, acc, {pick: true});
        if (acc.groove == null && /^guitar\/backbeat/.test(acc.style)) acc = Object.assign({}, acc, {groove: true});
      }
      if (z <= a) return;
      if (acc !== lastA) { marks.push({g: a, a: acc, song: acc === base}); lastA = acc; }
      if (!sp || !sp.info || !parts.length) { events.push({g: a, d: z - a, p: null}); return; }
      var bi = barAt(a), barStart = bars[bi].g, barL = bars[bi].len, fresh = sp.g >= barStart || barStart === first && sp.g < first;
      var rate = acc.rate | 0, useParts = parts, bloom = -1, lateSteps = null;
      var curMood = rate ? moodForBar(acc, bi) : null;
      // When looping (acc.end === false), the last bar should keep flowing into the next stanza instead of
      // landing on a sparse chord-hold mood (rolled/velvet/pluck-calm/shimmer) that feels like a closing strike.
      var loopLast = acc.end === false && lastBar >= 0 && bi >= lastBar;
      if (loopLast && curMood && /^(rolled|velvet|pluck-calm|shimmer|breathe|harp|lyrical)$/.test(curMood.id)) curMood = acc.moods[0];
      var activeVary = curMood ? curMood.vary : acc.vary;
      var groove = !!(acc.groove && rate), strumDyn = !!(acc.guitar && !acc.pick && (acc.moods || acc.vary || acc.groove));
      // Fast-notated sheets (e.g. cut-time 4/4 at ♩=200 or fast 3/4 at ♩=180): relax guitar picking, dynamic folk/ballad strums, flowing piano,
      // and brisk quarter-note walking into spacious half-bar pacing so they never sound frantic.
      var isCompoundBar = bars[bi].beat === 6;
      // the Backbeat strum's strokes come about six a second, as recorded: a slower sheet (below about 110) has the whole
      // figure in one bar, in sixteenths, with the slaps on beats 2 and 4
      if (groove && rate >= 2 && tl.bpm > 0 && (rate / 4) * (60 / tl.bpm) > 0.27) { rate /= 2; useParts = [[].concat.apply([], useParts)]; }
      var halfTimed = !!(acc.pick && rate && tl.bpm > 0 && !isCompoundBar && (rate / 4) * (60 / tl.bpm) < 0.21);
      // the steady strum (Ballad) is for slow songs, so the faster the sheet, the fewer its touches: 0 every beat, 1 every other
      // beat, in turn with picked strings, 2 every other beat (also as "Quarters")
      var steady = !!(strumDyn && curMood && curMood.steady), beatSec = tl.bpm > 0 ? (bars[bi].beat || 4) / 4 * (60 / tl.bpm) : 1;
      var pace = !steady || isCompoundBar ? 0 : rate >= (bars[bi].beat || 4) || beatSec <= STEADY_WIDE ? 2 : beatSec <= STEADY_MIXED ? 1 : 0;
      var strumOnBeat = !!(strumDyn && !steady && !groove && !isCompoundBar && rate >= (bars[bi].beat || 4));   // the "Quarters" strum: the same figures, at any tempo
      var strumHalfTimed = strumOnBeat || !!(strumDyn && !steady && !groove && rate && tl.bpm > 0 && !isCompoundBar && (rate / 4) * (60 / tl.bpm) < 0.175);
      var pianoHalfTimed = !!(curMood && !acc.guitar && !acc.chorale && !acc.walking && rate && tl.bpm > 0 && !isCompoundBar && (rate / 4) * (60 / tl.bpm) < (curMood.halfTimeMs || 0.21));
      var walkFast = !!(acc.walking && curMood && !isCompoundBar && tl.bpm >= 170 && rate);
      if (halfTimed) {
        rate *= 2;
        var mid = curMood ? curMood.id : '';
        if (/^pluck/.test(mid)) {
          var plStr = (z - a) <= barL / 2 ? 'T+g+b+e -' : barL === 12 ? 'T+g+b+e g+b+e -' : 'T+g+b+e - A+g+b+e -';
          useParts = parsePattern(plStr);
        } else if (barL === 12 && bars[bi].beat === 4) {
          var waltzPat = /arch|shimmer|harp/.test(mid || acc.kind || acc.style || '') ? 'T g b | T b e' : 'T g b | A b e';
          useParts = parsePattern((z - a) <= barL / 2 ? 'T g' : waltzPat);
        } else if (mid) {
          var gpStr = (z - a) <= barL / 2 ? (/arch|shimmer|harp/.test(mid) ? 'T g' : 'T+b g')
            : /arch|shimmer|harp/.test(mid) ? 'T g b e | T b e b' : 'T+b g A b | T+e g A b';
          useParts = parsePattern(gpStr);
        } else if (acc.shortPat && (z - a) <= barL / 2) {
          var spFast = parsePattern(acc.shortPat); if (spFast.length) useParts = spFast;
        }
      } else if (strumHalfTimed) {
        if (!strumOnBeat) rate *= 2;
        var fmId = curMood ? curMood.id : 'campfire';
        var fStr;
        if ((z - a) <= barL / 2) fStr = fmId === 'bassfolk' || fmId === 'hybrid' ? 'T d' : fmId === 'breathe' ? 'D -' : 'D U';
        else if (barL === 12) fStr = fmId === 'bassfolk' ? 'T d U' : fmId === 'push' ? 'D - U' : fmId === 'breathe' ? 'D - d' : fmId === 'pocket' ? 'D k U' : fmId === 'hybrid' ? 'T g d' : 'D d U';
        else fStr = fmId === 'bassfolk' ? 'T d A d' : fmId === 'push' ? 'D - d U' : fmId === 'breathe' ? 'D - d -' : fmId === 'pocket' ? 'D k d U' : fmId === 'hybrid' ? 'T g d U' : (fresh ? 'D d U d' : 'B d U d');
        var fParts = parsePattern(fStr); if (fParts.length) useParts = [fParts[0], fParts[0]];
      } else if (pianoHalfTimed) {
        rate *= 2;
        var pfStr = (z - a) <= barL / 2 ? '1 c' : barL === 12 ? (fresh ? '1 5 c' : '1 c 5') : (fresh ? '1 5 c 8' : '1 c 5 c');
        if (acc.bouncy) {
          if ((z - a) <= barL / 2) pfStr = curMood.id === 'drive' ? '1+c c' : '1 c';
          else if (barL === 12) pfStr = curMood.id === 'drive' ? '1+c c c' : curMood.id === 'gospel' ? '1 c w' : '1 c c';
          else pfStr = curMood.id === 'drive' ? '1+c c 5+c c' : curMood.id === 'gospel' ? '1 c 5 w' : '1 c 5 c';
        } else {
          if (curMood.id === 'rolled') pfStr = (z - a) <= barL / 2 ? '1+5+10 -' : barL === 12 ? '1+5+10 c -' : '1+5+10 - c -';
          if (curMood.id === 'walk' && (z - a) > barL / 2) pfStr = barL === 12 ? '1 c w' : '1 5 c w';
          // 4/4 at 170 and up is a slow song written in long notes (its beat is the half note): a bar is half a real bar,
          // so one figure goes over two written bars while the chord stays, or Flowing is twice as busy as the song (BF526)
          if (barL === 16 && tl.bpm >= 170) {
            var lng = LONG_NOTES[curMood.id] || LONG_NOTES.sway;
            pfStr = (z - a) <= barL / 2 ? '1 -' : lng[(bi - barAt(Math.max(sp.g, first))) % 2];
          }
        }
        var pfParts = parsePattern(pfStr); if (pfParts.length) useParts = [pfParts[0], pfParts[0]];
      } else if (walkFast) {
        var wfStr = (z - a) <= barL / 2 ? '1 -' : barL === 12 ? (curMood.id === 'stride' ? '1 c w' : '1 - w') : (curMood.id === 'stride' ? '1 - c w' : '1 - 5 w');
        var wfParts = parsePattern(wfStr); if (wfParts.length) useParts = [wfParts[0], wfParts[0]];
      } else if (rate && acc.shortPat && !groove && (z - a) <= barL / 2) {
        // Short-chord adaptation (e.g. 2-beat chord in 4/4), and Adaptive: calm while the melody moves, a fill from where it
        // holds a note or rests (the whole stretch when it holds from the start, else the late fill from that beat)
        var spParts = parsePattern(acc.shortPat); if (spParts.length) useParts = spParts;
      } else if (rate && acc.adaptive && acc.fillPat && !loopLast && (bloom = holdFrom(a, z, rate, barL)) >= 0) {
        if (bloom === a) { var fpParts = parsePattern(acc.fillPat); if (fpParts.length) useParts = fpParts; }
        else { var lp = parsePattern(acc.latePat || acc.fillPat); lateSteps = lp.length ? lp[0] : null; }
      }
      if (activeVary && rate && !pianoHalfTimed && !halfTimed && !strumHalfTimed && !walkFast) {
        var kind = acc.shortPat && (z - a) <= barL / 2 ? 'short' : bloom === a ? 'fill' : bloom > a ? 'late' : fresh ? 'calm' : 'cont';
        var baseKind = kind === 'late' ? (fresh ? 'calm' : 'cont') : kind;
        var vl = activeVary[baseKind];
        if (vl && vl.length) {
          var vp = parsePattern(vl[varyPick(baseKind, vl.length, a, acc.seed | 0)]);
          if (vp.length) useParts = [vp[0], vp[0]];
        }
        if (kind === 'late' && activeVary.late && activeVary.late.length) {
          var lvp = parsePattern(activeVary.late[varyPick('late', activeVary.late.length, a, acc.seed | 0)]);
          if (lvp.length) lateSteps = lvp[0];
        }
      }
      var qStart = halfTimed && !(barL === 12 && bars[bi].beat === 4) ? Math.round((a - sp.g) / rate) : 0;
      var steps = halfTimed && qStart > 0 && useParts[0].length
        ? useParts[Math.min(useParts.length - 1, Math.floor(qStart / useParts[0].length))]
        : useParts[fresh ? 0 : Math.min(1, useParts.length - 1)];
      // a groove runs on by the bars, whatever the chords do: its parts are the bars of the figure, and a stretch begins at its place in the bar
      if (groove) { steps = useParts[(bi - barAt(first)) % useParts.length]; qStart = Math.floor((a - barStart) / rate + 1e-6); }
      // what is played when in this stretch: [{toks | null, g, d}]
      var plan = [], isEnding = acc.end !== false && rate && sp === spans[spans.length - 1] && bi >= lastBar && lastBar >= 0;
      if (isEnding) {
        var all = acc.guitar ? ['D'] : acc.chorale ? ['1', '5', 't'] : acc.walking ? ['1', '5', '8', 'c'] : curMood ? ['1', '5', '8', '10'] : ['1', '5'];
        if (!acc.guitar && !curMood) steps.forEach(function (s) { (s.toks || []).forEach(function (t) { if (/^[378t]$/.test(t) && all.indexOf(t) < 0) all.push(t); }); });   // one hand can hold it
        plan.push({toks: all, g: a, d: z - a, ending: true});
      } else if (!rate) plan.push({toks: steps[0].toks || null, g: a, d: z - a});
      else if (steady) {
        // the steady strum (Ballad): the chord at a, then a touch on each beat of the bar (pace 2: every other) that is at least a beat away
        var beat1 = bars[bi].beat || 4, barEnd = barStart + barL, strokes = [[a, fresh ? 'D' : 'B']], holds = bloom >= 0 && !isCompoundBar && z >= barEnd - 1e-6;
        var way = holds ? varyPick('fill', 3, a, acc.seed | 0) : -1;   // the tune holds: something light leads into the next bar
        if (pace === 1) {
          // strum and picking in turn, four bars: chord and touch | chord and two strings | chord and touch | chord and a string on each beat
          var turn = (((bi - barAt(first) + (acc.seed | 0)) % 4) + 4) % 4, nb = Math.round(barL / beat1);
          var line = turn === 1 ? (nb === 3 ? ['', '', 'b'] : ['', '', 'g', 'b']) : turn === 3 ? ['', 'g', 'b', 'e'] : ['', '', 'd'];
          if (holds && turn % 2 === 0 && !line[nb - 1]) line[nb - 1] = way === 2 ? 'd' : 'b';
          if (!fresh && turn % 2) strokes[0][1] = 'T';   // the same chord goes on: its bass alone
          for (var bk = 1; bk < nb; bk++) if (line[bk] && barStart + bk * beat1 >= a + beat1 - 1e-6 && barStart + bk * beat1 < z - 1e-6) strokes.push([barStart + bk * beat1, line[bk]]);
          if (way === 1 && strokes[strokes.length - 1][0] <= barEnd - beat1 + 1e-6) strokes.push([barEnd - rate, turn === 3 ? 'b' : 'e']);
        } else {
          var bt = pace === 2 ? beat1 * 2 : beat1, up = pace === 2 ? beat1 : rate, li;
          for (var sg = barStart + (Math.floor((a - barStart) / bt + 1e-6) + (isCompoundBar ? 0 : 1)) * bt; sg < z - 1e-6; sg += bt) {
            if (sg - a >= (isCompoundBar ? rate : beat1) - 1e-6) strokes.push([sg, 'd']);
            if (isCompoundBar && sg + 2 * rate - a >= rate - 1e-6 && sg + 2 * rate < z - 1e-6) strokes.push([sg + 2 * rate, 'U']);
          }
          if (holds) {
            li = strokes.length - 1;
            if (!pace && way === 1 && li >= 2) strokes.splice(li - 1, 1);
            if (!pace && way === 2 && li >= 2) strokes.splice(li, 0, [strokes[li][0] - rate, 'U']);
            if (!(pace === 2 && way === 1) && barEnd - up - strokes[strokes.length - 1][0] >= up - 1e-6) strokes.push([barEnd - up, 'U']);
          }
        }
        strokes.forEach(function (st, k) { plan.push({toks: [st[1]], g: st[0], d: (k + 1 < strokes.length ? strokes[k + 1][0] : z) - st[0], isPause: bloom >= 0 && st[0] >= bloom}); });
      } else {
        // a chord that comes off the pattern's grid (on the "and"): its first step sounds there and lasts to the next step of
        // the bar's grid, and the pattern goes on from there in time with the bar
        var t0 = a, q0 = qStart, offGrid = (a - barStart) % rate;
        if (offGrid > 1e-6 && !halfTimed) {
          var s0 = steps[q0 % steps.length], next = Math.min(z, a - offGrid + rate);
          plan.push({toks: (s0.hold && !groove ? steps[0].toks : s0.toks) || null, g: a, d: next - a});
          t0 = next; q0++;
        }
        var swapped = false;
        for (var t = t0, q = q0; t < z; t += rate, q++) {
          if (lateSteps && !swapped && t >= bloom) { steps = lateSteps; q = 0; swapped = true; }
          var s = steps[q % steps.length], d = Math.min(rate, z - t), last = plan[plan.length - 1];
          if (s.hold && last && last.toks) last.d += d; else plan.push({toks: s.toks || null, g: t, d: d, isPause: bloom >= 0 && t >= bloom});
        }
        // the last upstroke before a chord change is already on the next chord, and rings on where the next stretch starts with a hold
        var lastUp = plan[plan.length - 1], after = groove && z < endG ? spanAt(z) : null;
        if (after && after !== sp && after.g === z && after.info && lastUp && lastUp.toks && lastUp.toks[0] === 'U' && plan.length > 1) lastUp.early = after;
      }
      // settle: the last beat holds the note before it so the hand/fingers have a beat before jumping to the next chord's bass
      // (preserve an intentional connecting bass step `w`, which steps smoothly into the next chord's bass)
      var doSettle = acc.settle && rate && !isEnding && !pianoHalfTimed && (!acc.pick || (z >= sp.end - 0.01 && (z - a) > (bars[bi].beat || rate * 2)));
      if (doSettle) {
        var beatL = bars[bi].beat || rate * 2, lastBeat = z - beatL + 0.01;
        for (var pk = plan.length - 1; pk > 0; pk--) {
          var stp = plan[pk];
          if (stp.g > lastBeat && stp.toks && stp.toks.indexOf('w') < 0) { plan[pk - 1].d += stp.d; plan.splice(pk, 1); }
        }
      }
      // the figure counted up from the bass and the chord in the middle each go down an octave, whole, where one of
      // their notes would reach the melody
      var spIdx = spans.indexOf(sp), nextSp = spIdx >= 0 && spIdx + 1 < spans.length ? spans[spIdx + 1] : null;
      var under = melLow(a, z - a);
      var v = voicing(sp.info, acc.low, [[{toks: ['1', '3', '5', '7', '8', '9', '10', '12', 'c', 'C', 't', 'w', 'D', 'd', 'B', 'U', 'K', 'k', 'T', 'A', 'g', 'b', 'e']}]],
        {next: nextSp, prevMid: prevMid, smooth: !!acc.smooth, prevTen: prevTen, under: under === Infinity ? null : under, mel: melPc(a), melPcs: melPcsIn(a, z - a), capo: acc.capo, fifths: bars[bi].fifths});
      // For Flowing's optional connecting bass `w`: only keep it when it genuinely steps smoothly into a moving next bass
      // (Walking always keeps its connecting step unless the next chord stays on the same bass — then it steps to the 5th)
      if (curMood && !acc.walking && !isEnding && plan.length > 1) {
        var lastSt = plan[plan.length - 1];
        if (lastSt.toks && lastSt.toks.indexOf('w') >= 0) {
          var nb = nextSp && nextSp.info ? (acc.low != null ? acc.low : 40) + mod12(nextSp.info.bass - (acc.low != null ? acc.low : 40)) : -1;
          var wp = v.w && v.w[0];
          var smoothStep = nextSp && nextSp.info && nextSp.info.bass !== sp.info.bass && wp != null &&
            Math.min(Math.abs(nb - wp), Math.abs(nb - 12 - wp), Math.abs(nb + 12 - wp)) <= 3;
          if (!smoothStep) { plan[plan.length - 2].d += lastSt.d; plan.pop(); }
        }
      }
      var shift = {fig: 0, mid: 0};
      function layer(t) { return /[\dw]/.test(t) ? 'fig' : 'mid'; }
      if (!acc.guitar) ['fig', 'mid'].forEach(function (L) {   // a guitar stays where its strings are
        for (var n = 0; n < 2; n++) {
          var hit = false, lowest = Infinity;
          plan.forEach(function (st) { (st.toks || []).forEach(function (t) {
            if (layer(t) !== L) return;
            var lo = melLow(st.g, st.d);
            v[t].forEach(function (p) { p -= 12 * shift[L]; lowest = Math.min(lowest, p); if (p >= lo) hit = true; });
          }); });
          if (hit && lowest - 12 >= (L === 'fig' ? 36 : 48)) shift[L]++; else break;
        }
      });
      if (plan.some(function (st) { return (st.toks || []).indexOf('t') >= 0; })) prevTen = v.t[0] - 12 * shift.mid;
      // Update smooth voice-leading anchor from the middle chord actually used in this stretch
      if (acc.smooth) {
        var midNotes = v.C || v.c;
        if (midNotes && midNotes.length) {
          prevMid = midNotes.reduce(function (s, p) { return s + (p - 12 * shift.mid); }, 0) / midNotes.length;
        }
      }
      var usePedal = !!(acc.chordPedal || (curMood && curMood.pedalMood));
      var walkSt = usePedal ? plan.find(function (st) { return st.toks && st.toks.indexOf('w') >= 0; }) : null;
      var pedalLimit = walkSt ? walkSt.g : z;
      plan.forEach(function (st, pi) {
        var o = [];
        var vs = st.early ? voicing(st.early.info, acc.low, [[{toks: st.toks}]], {capo: acc.capo, fifths: bars[bi].fifths}) : v;
        (st.toks || []).forEach(function (t) { vs[t].forEach(function (p) { p -= 12 * shift[layer(t)]; if (o.indexOf(p) < 0) o.push(p); }); });
        var isWalk = !!(st.toks && st.toks.indexOf('w') >= 0);
        var e = {g: st.g, d: st.d, p: o.length ? o.sort(function (x, y) { return x - y; }) : null};
        if (e.p && !acc.guitar) e.p = clearLow(e.p);
        if (e.p) {
          if (acc.pedal && rate && z - st.g > st.d) e.ring = z - st.g;
          else if (usePedal && rate && !isWalk) {
            var stopAt = st.g < pedalLimit ? pedalLimit : z;
            var ringLen = Math.min(stopAt - st.g, 14);   // warm per-chord damper pedal, lifting cleanly before `w` or chord change
            if (ringLen > st.d) e.ring = ringLen;
          }
          else if (acc.bassRing && rate && pi === 0 && (st.toks || []).indexOf('1') >= 0 && z - st.g > st.d) e.ring = z - st.g;
          if (st.ending) e.roll = acc.bouncy ? 0.022 : acc.chorale ? 0.032 : curMood && !acc.guitar ? 0.036 : 0.032;
          else if (curMood && !acc.guitar && e.p.length > 1) e.roll = curMood.roll || 0.018;
          else if (acc.roll && e.p.length > 1) e.roll = acc.roll;
          if (acc.guitar) {   // strummed: down from the bass, up (U alone) from the top string; picked: warm fingers, strings let ring
            e.inst = 'guitar';
            var sToks = st.toks || [];
            var isSoftStrum = !!(curMood && curMood.softStrum);
            var pickedInStrum = !acc.pick && strumDyn && sToks.length > 0 && sToks.every(function (t) { return /^[TAgbe]$/.test(t); });
            if (acc.pick || pickedInStrum) {
              e.pluck = true;
              e.spanEnd = sp.end;
              if (sToks.indexOf('T') >= 0 || sToks.indexOf('A') >= 0) e.thumb = true;
              e.roll = e.p.length > 1 ? (st.ending ? 0.022 : 0.004) : 0;
              if (strumDyn) { e.strumDyn = true; if (isSoftStrum) e.softStrum = true; if (!fresh) e.cont = true; if (st.isPause) e.pause = true; }
            } else {
              var stroke = sToks.length === 1 ? sToks[0] : 'D';
              if (strumDyn) {
                e.strumDyn = true;
                e.stroke = st.ending ? 'D' : stroke;
                if (groove) e.groove = pi > 0 && plan[pi - 1].toks && plan[pi - 1].toks[0] === 'K' ? 2 : 1;   // 2: right after the slap
                if (isSoftStrum) e.softStrum = true;
                if (!fresh) e.cont = true;
                if (st.isPause) e.pause = true;
              }
              if (st.ending) e.roll = isSoftStrum ? 0.036 : 0.030;
              else if (e.p.length > 1) {
                if (strumDyn) {
                  var mRoll = curMood && curMood.roll ? curMood.roll : 0;
                  e.roll = stroke === 'U' ? (isSoftStrum ? 0.009 : 0.0075)
                    : stroke === 'd' ? (isSoftStrum ? 0.0115 : 0.0095)
                    : stroke === 'B' ? (isSoftStrum ? 0.014 : 0.011)
                    : stroke === 'k' ? 0.0055 : stroke === 'K' ? 0.004
                    : mRoll ? (st.isPause ? Math.max(mRoll, 0.026) : mRoll)
                    : st.isPause ? 0.024 : (fresh && pi === 0 ? 0.016 : 0.013);
                } else {
                  e.roll = acc.roll || 0.012;
                }
              }
              if (stroke === 'U') e.up = true;
              if (stroke === 'K' || stroke === 'k') { e.mute = true; if (stroke === 'k') e.softMute = true; if (!strumDyn) e.roll = 0.004; }
            }
          }
          if (pi === 0 && fresh) e.fresh = true;
          if (curMood) e.mood = curMood.id;
          if (acc.chorale) {
            e.chorale = true;
            if (!fresh) e.cont = true;
            if (st.isPause) e.pause = true;
            if (isWalk) e.walk = true;
          }
          if (acc.walking) {
            e.walking = true;
            if (!fresh) e.cont = true;
            if (st.isPause) e.pause = true;
            if (isWalk) e.walk = true;
            if (curMood && curMood.walkStep && !st.ending) { e._wSpan = sp; e._wNext = nextSp; }
          }
          if (acc.feather) {
            e.feather = true;
            if (!fresh) e.cont = true;
            if (st.isPause) e.pause = true;
            if (isWalk) e.walk = true;
          }
          if (acc.bouncy && !st.ending) e.bouncy = true;
          if (acc.passing && (e.p.length === 2 || (acc.chorale && e.p.length >= 2)) || st.ending) { e.span = sp; e.pass = acc.passing === 2 ? 2 : acc.passing ? 1 : 0; }
        }
        if (groove && !e.p && pi === 0 && events.length) {   // no stroke on beat 1: what was struck before the bar line rings on
          var before = events[events.length - 1];
          if (before.p && !before.mute && Math.abs(before.g + before.d - e.g) < 1e-6) before.ring = before.d + e.d;
        }
        events.push(e);
      });
    });
    // Fingerpicked guitar strings ring naturally over one another until that same string/pitch is plucked again or the chord ends
    events.forEach(function (e, idx) {
      if (!e.pluck || !e.p) return;
      var cap = Math.min(e.spanEnd, e.g + 16);
      e.rings = e.p.map(function (pitch) {
        var stopG = cap;
        for (var m = idx + 1; m < events.length; m++) {
          var nx = events[m];
          if (nx.g >= stopG) break;
          if (nx.p && (nx.p.indexOf(pitch) >= 0 || nx.mute || (nx.inst === 'guitar' && !nx.pluck && nx.p[0] <= pitch))) { stopG = nx.g; break; }
        }
        return Math.max(e.d, stopG - e.g - 0.2);
      });
      delete e.spanEnd;
    });
    passingNotes(events, bars, barAt, mel);
    walkLines(events, bars, barAt, mel);
    return {events: events, marks: marks};
  }
  // Smooth stepwise walking-bass sculpting for Walking (`walkStep` moods): turns a 3- or 4-beat single-note chord span
  // (e.g. `1 3 5 w`) into a genuine diatonic walking line stepping smoothly into the next chord's root (e.g. F->G->A->B->C,
  // C->B->A->G->F, G->A->B->D->C) while staying cleanly below the melody and avoiding semitone clashes.
  function walkLines(events, bars, barAt, mel) {
    function melLowIn(t, d) { var lo = Infinity; for (var k = 0; k < mel.length && mel[k][0] < t + d; k++) if (mel[k][1] > t) lo = Math.min(lo, mel[k][2]); return lo; }
    function clashes(x, t, d) { for (var k = 0; k < mel.length && mel[k][0] < t + d; k++) if (mel[k][1] > t && [1, 11].indexOf(mod12(mel[k][2] - x)) >= 0) return true; return false; }
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (!e._wSpan || !e.p || !e._wNext || !e._wNext.info) continue;
      var sp = e._wSpan, bar = bars[barAt(e.g)], bt = bar.beat || 4;
      if (bar.fifths == null || bar.beat === 6) continue;
      // Collect contiguous beat-length walking events belonging to this chord span inside this bar
      var run = [e], j = i + 1;
      while (j < events.length && events[j]._wSpan === sp && barAt(events[j].g) === barAt(e.g) && Math.abs(events[j].g - (run[run.length - 1].g + run[run.length - 1].d)) < 0.01) {
        run.push(events[j]); j++;
      }
      i = j - 1;
      if ((run.length !== 3 && run.length !== 4) || !run.every(function (x) { return x.p && x.d === bt; })) continue;
      // Only sculpt when beats 2..N are single bass notes (beat 1 may be 1 or 1+c / 1+5)
      if (!run.slice(1).every(function (x) { return x.p.length === 1; })) continue;
      // Ensure this run leads right into the next chord
      if (Math.abs(run[run.length - 1].g + run[run.length - 1].d - sp.end) > 0.01) continue;
      var tonic = mod12(bar.fifths * 7), scalePcs = [0, 2, 4, 5, 7, 9, 11].map(function (x) { return (tonic + x) % 12; });
      var scale = [];
      for (var p = 36; p <= 64; p++) if (scalePcs.indexOf(mod12(p)) >= 0) scale.push(p);
      var startP = run[0].p[0], i0 = scale.indexOf(startP);
      if (i0 < 0) continue;
      var nextPc = mod12(e._wNext.info.bass);
      var iT = -1, bestDist = Infinity;
      for (var s = 0; s < scale.length; s++) {
        if (mod12(scale[s]) === nextPc && scale[s] >= 38 && scale[s] <= 55) {
          var dist = Math.abs(s - i0);
          if (dist > 0 && dist < bestDist) { bestDist = dist; iT = s; }
        }
      }
      if (iT < 0) continue;
      var steps = iT - i0, path = null;
      if (run.length === 4) {
        if (steps === 4) path = [i0, i0 + 1, i0 + 2, i0 + 3];
        else if (steps === -4) path = [i0, i0 - 1, i0 - 2, i0 - 3];
        else if (steps === 3) path = [i0, i0 + 1, i0 + 2, i0 + 4];       // classic walking enclosure: G->A->B->D->(C)
        else if (steps === -3) path = [i0, i0 - 1, i0 - 2, i0 - 4];      // C->B->A->F->(G)
        else if (steps === 2) path = [i0, i0 - 1, i0, i0 + 1];           // F->E->F->G->(A)
        else if (steps === -2) path = [i0, i0 + 1, i0, i0 - 1];          // A->B->A->G->(F)
        else if (steps === 1) path = [i0, i0 + 2, i0 + 4, i0 + 2];       // F->A->C->A->(G)
        else if (steps === -1) path = [i0, i0 + 2, i0 + 1, i0];          // G->B->A->G->(F)
      } else if (run.length === 3) {
        if (steps === 3) path = [i0, i0 + 1, i0 + 2];
        else if (steps === -3) path = [i0, i0 - 1, i0 - 2];
        else if (steps === 2) path = [i0, i0 + 3, i0 + 1];
        else if (steps === -2) path = [i0, i0 + 1, i0 - 1];
        else if (steps === 1) path = [i0, i0 + 4, i0 + 2];
        else if (steps === -1) path = [i0, i0 + 2, i0];
      }
      if (!path || path.some(function (idx) { return idx < 0 || idx >= scale.length; })) continue;
      var notes = path.map(function (idx) { return scale[idx]; });
      var ok = true;
      for (var k = 1; k < run.length; k++) {
        var nk = notes[k], rk = run[k];
        if (nk < 38 || nk >= melLowIn(rk.g, rk.d) || (k < run.length - 1 && clashes(nk, rk.g, rk.d))) { ok = false; break; }
      }
      if (!ok) continue;
      for (var k2 = 1; k2 < run.length; k2++) run[k2].p = [notes[k2]];
    }
    events.forEach(function (e) { delete e._wSpan; delete e._wNext; });
  }
  // Passing notes, as a hymnal's lower voices walk (Chorale, `passing`): where the bass, or else the tenor, leaps a third
  // into the next chord, the last beat of the chord before takes the note of the key between (C B A, G A B). Not where
  // the chord lasts less than two beats, where that note would sit a semitone from the melody, or where the key is not
  // known (a bar's `fifths`). One voice at a change, so it stays a sprinkle. `passing: 2` (More walking) walks more:
  // both voices at a change, a fourth in two steps (C D E F: the last two beats, or two halves of the last beat), and in
  // a chord of four beats or more, or of two or three while the melody holds one note through it (a held "throne"), the
  // bass goes to another note of the chord halfway (on a beat), towards the next chord's bass.
  function passingNotes(events, bars, barAt, mel) {
    function melAt(g) { for (var k = mel.length - 1; k >= 0; k--) if (mel[k][0] <= g + 0.01) return g < mel[k][1] ? mel[k][2] : null; return null; }
    function clashes(x, t, d) {   // a semitone (or major seventh) from a melody note sounding in [t, t + d)
      for (var k = 0; k < mel.length && mel[k][0] < t + d; k++) if (mel[k][1] > t && [1, 11].indexOf(mod12(mel[k][2] - x)) >= 0) return true;
      return false;
    }
    function melLowIn(t, d) { var lo = Infinity; for (var k = 0; k < mel.length && mel[k][0] < t + d; k++) if (mel[k][1] > t) lo = Math.min(lo, mel[k][2]); return lo; }
    function nextChord(i) { var sp = events[i].span; for (var j = i + 1; j < events.length; j++) { var f = events[j]; if (f.span !== sp) return f.p && f.span && f.g === f.span.g ? f : null; } return null; }
    function split(i, at) {   // events[i] in two at `at`, the same notes
      var e = events[i]; if (at <= e.g || at >= e.g + e.d) return;
      var f = {g: at, d: e.g + e.d - at, p: e.p.slice(), span: e.span, pass: e.pass};
      if (e.chorale) f.chorale = true;
      if (e.mood) f.mood = e.mood;
      if (e.roll != null) f.roll = e.roll;
      e.d = at - e.g; delete e.ring; events.splice(i + 1, 0, f);
    }
    // the bass halfway through a long chord (More walking)
    for (var i = 0; i < events.length; i++) {
      var e = events[i];
      if (e.pass !== 2 || !e.span || !e.p || e.span.g !== e.g) continue;
      var S = e.span, beat = bars[barAt(S.g)].beat || 4, len = S.end - S.g, last = i;
      while (last + 1 < events.length && events[last + 1].span === S) last++;
      var f = nextChord(last);
      var holds = !mel.some(function (n) { return n[0] > S.g + 0.01 && n[0] < S.end - 0.01; });   // the melody holds one note through it
      if (len < 2 * beat || (len < 4 * beat && !holds) || !f || !S.info) continue;
      var mid = S.g + beat * Math.floor(len / beat / 2), bass = e.p[0], nb = f.p[0], top = Infinity, best = null, bestCost = Infinity;
      for (var k = i; k <= last; k++) if (events[k].p) top = Math.min(top, events[k].p[1]);
      var pcs = S.info.tones.map(function (t) { return mod12(S.info.root + t[0]); });
      for (var q = Math.max(36, bass - 9); q <= bass + 9 && q < top - 2; q++) {
        if (pcs.indexOf(mod12(q)) < 0 || mod12(q) === mod12(bass) || q === nb || Math.abs(q - nb) > 5 || clashes(q, mid, S.end - mid)) continue;
        var cost = Math.abs(Math.abs(q - nb) - 2) * 2 + Math.abs(q - bass) * 0.25;
        if (cost < bestCost) { bestCost = cost; best = q; }
      }
      if (best == null) continue;
      for (var k2 = i; k2 <= last; k2++) if (events[k2].g < mid && events[k2].g + events[k2].d > mid) { split(k2, mid); last++; break; }
      for (var k3 = i; k3 <= last; k3++) if (events[k3].g >= mid && events[k3].p) {
        var held = events[k3].p.slice(1);
        events[k3].p[0] = best; delete events[k3].ring;
        events[k3].passWalk = true;
        if (events[k3].g === mid && held.length) events[k3].tied = held;
      }
      i = last;
    }
    // the passing notes into the next chord
    for (var j = 0; j + 1 < events.length; j++) {
      var a = events[j], b = events[j + 1];
      if (!a.pass || !b.span || !b.p || a.span === b.span || b.g !== b.span.g || a.g + a.d !== b.g) continue;
      var bar = bars[barAt(a.g)], bt = bar.beat || 4, more = a.pass === 2;
      if (bar.fifths == null || a.d < 2 * bt || a.span.end - a.span.g < 2 * bt) continue;
      var tonic = mod12(bar.fifths * 7), scale = [0, 2, 4, 5, 7, 9, 11].map(function (x) { return (tonic + x) % 12; });
      var end = a.g + a.d, walks = [];
      for (var v = 0; v < 2; v++) {
        if (walks.length && !more) break;
        if (v === 1 && (a.p.length !== 2 || b.p.length !== 2)) break;
        var from = a.p[v], to = b.p[v], diff = to - from, dir = diff > 0 ? 1 : -1, size = Math.abs(diff);
        var steps = [1, 2, 3, 4].map(function (k) { return from + dir * k; }).filter(function (x) { return dir * (to - x) > 0 && scale.indexOf(mod12(x)) >= 0; });
        var notes = null;
        if ((size === 3 || size === 4) && steps.length === 1) notes = [{t: end - bt, d: bt, x: steps[0]}];
        else if (more && size === 5 && steps.length === 2) {
          if (a.d >= 3 * bt) notes = [{t: end - 2 * bt, d: bt, x: steps[0]}, {t: end - bt, d: bt, x: steps[1]}];
          else if (bt % 2 === 0) notes = [{t: end - bt, d: bt / 2, x: steps[0]}, {t: end - bt / 2, d: bt / 2, x: steps[1]}];
        }
        if (!notes || notes.some(function (n) { return n.x < 36 || clashes(n.x, n.t, n.d) || (v === 1 && n.x >= melLowIn(n.t, n.d)); })) continue;
        walks.push({v: v, notes: notes});
      }
      if (!walks.length) continue;
      var cuts = [a.g, end];
      walks.forEach(function (w) { w.notes.forEach(function (n) { cuts.push(n.t, n.t + n.d); }); });
      cuts = cuts.filter(function (c, k) { return cuts.indexOf(c) === k; }).sort(function (x, y) { return x - y; });
      var segs = [];
      for (var c = 0; c + 1 < cuts.length; c++) {
        var t0 = cuts[c], p = a.p.slice();
        walks.forEach(function (w) { w.notes.forEach(function (n) { if (n.t <= t0 && t0 < n.t + n.d) p[w.v] = n.x; }); });
        if (p[0] >= p[1]) { segs = null; break; }
        var seg = {g: t0, d: cuts[c + 1] - t0, p: p};
        if (a.chorale) seg.chorale = true;
        if (a.mood) seg.mood = a.mood;
        if (c > 0) {
          var prevP = segs[c - 1].p;
          var tiedP = p.filter(function (pitch, idx) { return prevP[idx] === pitch; });
          if (tiedP.length) seg.tied = tiedP;
          seg.passWalk = true;
        }
        segs.push(seg);
      }
      if (!segs) continue;
      a.d = segs[0].d; delete a.ring;
      events.splice.apply(events, [j + 1, 0].concat(segs.slice(1)));
      j += segs.length - 1;
    }
    events.forEach(function (e) { delete e.span; delete e.pass; });
  }
  // the left hand to draw and play: written out by hand (sheet.left), or made from the patterns
  function leftHand(sheet) {
    if (Array.isArray(sheet.left) && sheet.left.length) return {events: sheet.left, marks: [], written: true};
    return accompany(sheet);
  }
  // events [a, b) of a part, cut at the edges (the second half of a cut note is tied to the first)
  function sliceEvents(events, a, b) {
    var out = [], t = 0;
    events.forEach(function (e) {
      var s = t, z = t + len(e); t = z;
      if (z <= a || s >= b) return;
      var c = {p: isRest(e) ? null : (Array.isArray(e.p) ? e.p.slice() : e.p), d: Math.min(z, b) - Math.max(s, a)};
      if (!isRest(e) && (s < a || e.tie)) c.tie = true;
      if (!isRest(e) && s >= a && e.w) c.w = e.w.slice();
      if (!isRest(e) && e.e) c.e = e.e;
      if (isRest(e) && e.hide) c.hide = true;
      out.push(c);
    });
    return out;
  }
  function replaceRange(events, a, b, repl) {
    var tot = total(events), head = sliceEvents(events, 0, a), tail = sliceEvents(events, b, Math.max(b, tot));
    if (tot < a) head.push({p: null, d: a - tot});
    if (head.length) delete head[0].tie;
    return head.concat(repl, tail);
  }

  // ---- MEI
  // One hand as MEI: for every bar the content of its layer and what follows the staves (ties, slurs, chord symbols).
  function voiceMei(sheet, bars, events, o) {
    var ka = keyAlter(sheet), bar = barLen(sheet), beat = sheet.time[1] === 8 && sheet.time[0] % 3 === 0 ? 6 : 4;
    function sung(n) { return !!(n.w && n.w.some(Boolean)); }   // in any verse: an echo has its words in the second row only
    var hasWords = o.lead && events.some(sung);
    var piecesOf = {};   // event index -> its piece ids in order
    bars.forEach(function (b) { b.items.forEach(function (it) { if (it.idx >= 0) (piecesOf[it.idx] = piecesOf[it.idx] || []).push(it.id); }); });
    function spanAt(g) { if (!o.spans) return null; for (var k = o.spans.length - 1; k >= 0; k--) if (o.spans[k].g <= g) return g < o.spans[k].end ? o.spans[k].info : null; return null; }
    // with o.fill (the right hand's added notes) a melody note is a chord: the added notes below, the melody on top
    function psOf(idx) { var n = events[idx]; return o.fill && o.fill[idx] && !isRest(n) ? o.fill[idx].concat(pitchesOf(n)) : pitchesOf(n); }
    var chordOf = []; if (o.fill) { var cc = null; events.forEach(function (n, i) { if (n.ch) cc = chordInfo(n.ch); chordOf[i] = cc; }); }
    return bars.map(function (b, bi) {
      var state = {}, layer = '', extra = '', open = false;
      // 4/4: a half bar of four eighth notes is one beam, else a beam per beat
      function group(it) {
        if (bar === 16 && beat === 4) {
          var h = Math.floor(it.pos / 8), inHalf = b.items.filter(function (x) { return Math.floor(x.pos / 8) === h; });
          if (inHalf.length === 4 && inHalf.every(function (x) { return x.v === 2 && !x.rest; })) return 'h' + h;
        }
        return 'b' + Math.floor(it.pos / beat);
      }
      b.items.forEach(function (it, k) {
        var beamable = !it.rest && it.v < 4 && !it.tp, g = beamable ? group(it) : null;
        var prev = b.items[k - 1], next = b.items[k + 1];
        var withPrev = beamable && prev && !prev.rest && prev.v < 4 && !prev.tp && group(prev) === g;
        var withNext = beamable && next && !next.rest && next.v < 4 && !next.tp && group(next) === g;
        if (it.tp === 1) layer += '<tuplet num="3" numbase="2" num.visible="true" bracket.visible="true">' + (it.v < 4 && b.items.slice(k, k + 3).every(function (x) { return !x.rest; }) ? '<beam>' : '');
        if (beamable && withNext && !withPrev) { layer += '<beam>'; open = true; }
        var d = DUR[it.v], attrs = ' xml:id="' + it.id + '" dur="' + d[0] + '"' + (d[1] ? ' dots="1"' : '');
        if (it.rest) {
          layer += '<' + (it.idx >= 0 && events[it.idx] && events[it.idx].hide ? 'space' : 'rest') + attrs + '/>';
          if (o.lead && !o.voice2 && it.idx >= 0 && events[it.idx].fermata && piecesOf[it.idx][piecesOf[it.idx].length - 1] === it.id) extra += '<fermata staff="1" place="above" startid="#' + it.id + '"/>';
        } else {
          var n = events[it.idx], ps = psOf(it.idx), many = ps.length > 1, chord = o.lead ? chordOf[it.idx] : o.chordAt ? o.chordAt(it.pos) : spanAt(bi * bar + it.pos);
          var ids = piecesOf[it.idx], first = ids[0] === it.id, at = ids.indexOf(it.id), verses = '';
          if (first && o.lead && n.w) n.w.forEach(function (w, vi) {
            if (!w) return;
            var goes = /-$/.test(w), text = w.replace(/-$/, ''),   // (a hyphen that is printed, "life-giving", is a U+2011 at the end)
              before = false;
            for (var j = it.idx - 1; j >= 0; j--) { var pw = events[j].w && events[j].w[vi]; if (pw) { before = /-$/.test(pw); break; } }
            var wp = goes ? (before ? 'm' : 'i') : (before ? 't' : '');
            verses += '<verse n="' + (vi + 1 + (o.verseOffset || 0)) + '"><syl' + (wp ? ' wordpos="' + wp + '"' : '') + (goes && !/[-\u2011]$/.test(text) ? ' con="d"' : '') + '>' + esc(text.replace(/\u2011$/, '-')) + '</syl></verse>';
          });
          if (first && o.countLine) verses += '<verse n="' + o.countLine + '" xml:id="cv' + it.idx + '"><syl>.</syl></verse>';   // room for the counting
          var inner = '';
          ps.forEach(function (p, pi) {
            var top = o.lead && pi === ps.length - 1;   // the melody note itself
            var s = top ? spell(sheet, p, n.e) : spellInChord(sheet, p, chord), key = s.pname + s.oct, cur = key in state ? state[key] : ka[s.pname], acc = '';
            if (s.alter !== cur) { acc = ' accid="' + ACCID[s.alter] + '"'; state[key] = s.alter; }
            else if (s.alter) acc = ' accid.ges="' + ACCID_GES[s.alter] + '"';
            var pitch = ' pname="' + s.pname + '" oct="' + s.oct + '"' + acc, me = many ? it.id + 'k' + pi : it.id;
            if (many) inner += '<note xml:id="' + me + '"' + pitch + (o.lead && !top ? ' type="fill"' : '') + '/>';
            else layer += '<note' + attrs + pitch + (verses ? '>' + verses + '</note>' : '/>');
            if (at < ids.length - 1) extra += '<tie startid="#' + me + '" endid="#' + ids[at + 1] + (many ? 'k' + pi : '') + '"/>';
            else if (tied(events, it.idx + 1) && (top || !o.lead)) {   // "tie": held on from this note
              var nx = psOf(it.idx + 1), j = nx.indexOf(p);
              if (j >= 0) extra += '<tie startid="#' + me + '" endid="#' + piecesOf[it.idx + 1][0] + (nx.length > 1 ? 'k' + j : '') + '"/>';
            }
          });
          if (many) layer += '<chord' + attrs + '>' + inner + verses + '</chord>';
          if (o.lead && !o.voice2 && n.fermata && at === ids.length - 1) extra += '<fermata staff="1" place="above" startid="#' + it.id + '"/>';   // on the last of its tied pieces
          // a note without a syllable is sung on the syllable before it: a slur from that note to the last such note
          if (first && hasWords && sung(n)) {
            var last = it.idx;
            while (last + 1 < events.length && events[last + 1].p != null && !events[last + 1].only && !sung(events[last + 1])) last++;
            var slurred = false; for (var q = it.idx + 1; q <= last; q++) if (!tied(events, q)) slurred = true;   // ties alone need no slur
            if (slurred) extra += '<slur startid="#' + it.id + '" endid="#' + piecesOf[last][0] + '"/>';
          }
        }
        if (o.lead && !o.voice2 && it.idx >= 0 && piecesOf[it.idx][0] === it.id && events[it.idx].ch)
          extra += '<harm staff="1" place="above" tstamp="' + (1 + (it.pos - (bar - b.len)) / (16 / sheet.time[1])) + '">' + esc(symbolic(events[it.idx].ch)) + '</harm>';   // as the app's sheets (tools/hymn-midi reads tstamp)
        if (o.lead && !o.voice2 && it.idx >= 0 && piecesOf[it.idx][0] === it.id && (events[it.idx].mark || events[it.idx].bpm)) {
          var ts = ' tstamp="' + (1 + (it.pos - (bar - b.len)) / (16 / sheet.time[1])) + '"', ev = events[it.idx];
          if (ev.mark) extra += '<dir staff="1" place="above"' + ts + '><rend rend="box" fontweight="bold">' + esc(ev.mark) + '</rend></dir>';
          if (ev.bpm) extra += '<tempo staff="1" place="above"' + ts + ' midi.bpm="' + ev.bpm + '"><rend glyph.auth="smufl">\uE1D5</rend> = ' + ev.bpm + '</tempo>';
        }
        if (open && beamable && !withNext) { layer += '</beam>'; open = false; }
        if (it.tp === 3) layer += (it.v < 4 && b.items.slice(k - 2, k + 1).every(function (x) { return !x.rest; }) ? '</beam>' : '') + '</tuplet>';
      });
      return {layer: layer, extra: extra};
    });
  }
  // One bar of the left hand as MEI, for a sheet that is not ours (the web app adds a staff to the app's sheets):
  // o = {fifths, time: [count, unit], len (the bar's length in sixteenths), shift (how late an upbeat bar starts in a
  // whole bar), events: [{p, d}] filling the bar, id (the prefix of the ids), chordAt(pos) -> the chord there, for
  // the spelling} -> {layer, extra}
  function barMei(o) {
    var sheet = {fifths: o.fifths, time: o.time, pickup: 0, notes: []}, bar = barLen(sheet), pos = o.shift || 0, items = [];
    o.events.forEach(function (e, idx) {
      pieces(bar, pos, len(e)).forEach(function (v, part) {
        items.push({id: o.id + idx + (part ? '_' + part : ''), idx: idx, v: v, pos: pos, rest: isRest(e)}); pos += v;
      });
    });
    return voiceMei(sheet, [{len: o.len, items: items}], o.events, {chordAt: o.chordAt})[0];
  }
  // The sheet as MEI, in the form of the app's sheets. opt.right: the right hand's added notes (rightHand), drawn as
  // chords under the melody; opt.left: the left hand's events, for a second staff in the
  // bass clef; opt.marks: [{t, text}] written over that staff (the page shows where a pattern starts); opt.pedal;
  // opt.flags: which of two endings is which, for the editor's page;
  // opt.countLine: keep a line free under the words (the page writes "1 & 2 &" there, between the staves).
  function toMei(sheet, opt) {
    opt = opt || {};
    var notes = sheet.notes, v2 = sheet.voice2 && sheet.voice2.length ? sheet.voice2 : null, left = opt.left && opt.left.length ? opt.left : null, f = fifths(sheet), bar = barLen(sheet);
    var need = (left || v2) ? Math.max(total(notes), left ? total(left) : 0, v2 ? total(v2) : 0) : 0;
    var bars = layout(sheet, notes, 'n', need), v2bars = v2 ? layout(sheet, v2, 'v', need) : null, lbars = left ? layout(sheet, left, 'l', need) : null;
    var nv = 1; notes.forEach(function (n) { if (n.w && n.w.length > nv) nv = n.w.length; });
    var nv2 = 0; if (v2) { nv2 = 1; v2.forEach(function (n) { if (n.w && n.w.length > nv2) nv2 = n.w.length; }); }
    var one = voiceMei(sheet, bars, notes, {lead: true, countLine: opt.countLine ? nv + nv2 + 1 : 0, fill: opt.right || null});
    var v2m = v2 ? voiceMei(sheet, v2bars, v2, {lead: true, voice2: true, verseOffset: nv}) : null;
    var two = left ? voiceMei(sheet, lbars, left, {spans: chordSpans(sheet)}) : null;
    var dirs = {}, off = gridOff(sheet);
    function dir(t, text, place, type) {
      var g = t + off, bi = Math.max(0, Math.min(bars.length - 1, Math.floor(g / bar))), b = bars[bi];
      dirs[bi] = (dirs[bi] || '') + '<dir staff="2" place="' + place + '"' + (type ? ' type="' + type + '"' : '') + ' tstamp="' +
        (1 + Math.max(0, g - bi * bar - (bar - b.len)) / (16 / sheet.time[1])) + '">' + esc(text) + '</dir>';
    }
    if (left) {
      (opt.marks || []).forEach(function (m) { dir(m.t, m.text, 'above', 'pattern'); });
      if (opt.pedal) { var lo = onsets(left), fi = -1; left.some(function (e, i) { if (!isRest(e)) { fi = i; return true; } return false; }); if (fi >= 0) dir(lo[fi], 'con pedale', 'below'); }
    }
    var x = '<?xml version="1.0" encoding="UTF-8"?>\n<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0"><meiHead><fileDesc><titleStmt><title>' +
      esc(sheet.title || '') + '</title></titleStmt><pubStmt>' +
      (sheet.playOrder ? '<identifier type="playOrder">' + esc(sheet.playOrder) + '</identifier>' : '') +
      '</pubStmt></fileDesc></meiHead>\n<music><body><mdiv><score>\n' +
      '<scoreDef key.sig="' + (f === 0 ? '0' : Math.abs(f) + (f > 0 ? 's' : 'f')) + '" meter.count="' + sheet.time[0] + '" meter.unit="' + sheet.time[1] +
      (sheet.time[0] === 4 && sheet.time[1] === 4 ? '" meter.sym="common' : '') + '" midi.bpm="' + (sheet.tempo || 90) + '">' +
      (left ? '<staffGrp symbol="brace" bar.thru="true"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp>'
        : '<staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp>') + '</scoreDef>\n<section>\n';
    var metas = barMeta(sheet), dirs1 = {}, ends = endings(sheet, bars.length);
    function idOf(i, last) { var id = null; bars.forEach(function (b) { b.items.forEach(function (it) { if (it.idx === i && (last || !id)) id = it.id; }); }); return id; }
    notes.forEach(function (n, i) {   // the first note of the second ending, held on from before the first one
      var from = noteBefore(notes, i);
      if (!n.only || !n.tie || from === i - 1 || from < 0 || !samePitches(n, notes[from])) return;
      bars.forEach(function (b, bi) { if (b.items.some(function (it) { return it.idx === from && it.id === idOf(from, true); })) one[bi].extra += '<tie startid="#' + idOf(from, true) + '" endid="#' + idOf(i) + '"/>'; });
    });
    if (opt.flags) Object.keys(ends).forEach(function (bi) { if (ends[bi].first) dirs1[bi] = '<dir staff="1" place="above" tstamp="1"><rend rend="box">Loop ' + (ends[bi].kind === 'loop' ? 'on' : 'off') + '</rend></dir>'; });
    var words = sheet.dirs || [];
    Object.keys(metas).forEach(function (b) { (metas[b].dirs || []).forEach(function (d) { words = words.concat(Object.assign({bar: +b}, d)); }); });
    words.forEach(function (d) {
      var bi = (d.bar | 0) - 1;
      if (bi < 0 || bi >= bars.length) return;
      var ts = d.beat != null ? d.beat : 1;
      var body = d.box ? '<rend rend="box" fontweight="bold">' + esc(d.text) + '</rend>' : esc(d.text);
      dirs1[bi] = (dirs1[bi] || '') + '<dir staff="1" place="' + (d.place || 'above') + '" tstamp="' + ts + '">' + body + '</dir>';
    });
    var openEnd = 0;
    bars.forEach(function (b, bi) {
      var bm = metas[bi + 1] || {};
      var endN = bm.ending | 0, only = ends[bi];
      if (openEnd && endN !== openEnd) { x += '</ending>\n'; openEnd = 0; }
      if (endN && endN !== openEnd) { x += '<ending n="' + endN + '" label="' + esc(bm.label || (endN + '.')) + '">\n'; openEnd = endN; }
      var hasV2 = v2bars && v2bars[bi].items.some(function (it) { return !it.rest; });
      var leftAttr = bm.rptstart ? ' left="rptstart"' : '';
      var rightAttr = bm.rptend || only && only.last && only.kind === 'loop' ? ' right="rptend"' : (bi === bars.length - 1 || only && only.last ? ' right="end"' : (bm.right ? ' right="' + esc(bm.right) + '"' : ''));
      x += '<measure n="' + (only ? only.no : bi + 1) + '"' + (only ? ' type="' + only.kind + '"' : '') + (b.len < bar ? ' metcon="false"' : '') + leftAttr + rightAttr +
        '><staff n="1"><layer n="1">' + one[bi].layer + '</layer>' + (hasV2 ? '<layer n="2">' + v2m[bi].layer + '</layer>' : '') + '</staff>' +
        (two ? '<staff n="2"><layer n="1">' + two[bi].layer + '</layer></staff>' : '') + one[bi].extra + (dirs1[bi] || '') + (hasV2 ? v2m[bi].extra : '') + (two ? two[bi].extra + (dirs[bi] || '') : '') + '</measure>\n';
    });
    if (openEnd) x += '</ending>\n';
    return x + '</section>\n</score></mdiv></body></music></mei>';
  }

  // ---- how the accompaniment is played: how hard, how early and how long each note sounds. One source for the editor's player
  // and the viewer (tools/web/src/piano.js), so the two sound alike. Velocities are MIDI (0-127); positions are sixteenths
  // from the start of the bar (an upbeat bar counts from its first note).
  function melodyVel(pos, d, beat, layer) {   // the melody: beat 1 strongest, then the beats, then long notes, then the rest
    var onDownbeat = pos < 0.01, onBeat = Math.abs(pos % beat) < 0.01;
    return (onDownbeat ? 103 : onBeat ? 98 : d >= beat ? 96 : 90) - (layer > 1 ? 6 : 0);
  }
  function fillVel(melVel, count, fi) { return Math.round(melVel * 0.64) - (count - 1 - fi) * 3; }   // an added note under the melody
  // the left hand's events of one bar, items: [{e, pos}], bar: {nominal, beat} -> for each item (none for a rest) the notes
  // to sound [{p, vel, off (a roll, in seconds), dur}]: a grounded beat 1, a warm half bar, light weak beats and feathered
  // offbeat arpeggio notes; a moving single line swells with its contour; a chord is rolled a little, its lowest note first
  function leftDyn(items, bar) {
    var pitches = items.filter(function (x) { return x.e.p; }).map(function (x) { return x.e.p[0]; });
    var loP = pitches.length ? Math.min.apply(null, pitches) : 40, hiP = pitches.length ? Math.max.apply(null, pitches) : 60, spanP = Math.max(1, hiP - loP);
    return items.map(function (it, k) {
      var e = it.e;
      if (!e.p || !e.p.length) return null;
      var pos = it.pos, onDownbeat = pos < 0.01, onHalf = bar.nominal >= 12 && Math.abs(pos - bar.nominal / 2) < 0.01, onBeat = Math.abs(pos % bar.beat) < 0.01;
      var baseVel = e.feather
        ? (onDownbeat ? 68 : onHalf ? 58 : onBeat ? 52 : 45)
        : e.walking
          ? (onDownbeat ? 74 : onHalf ? 64 : onBeat ? 60 : 52)
          : e.chorale
            ? (onDownbeat ? 72 : onHalf ? 64 : onBeat ? 56 : 48)
            : (onDownbeat ? 72 : onHalf ? 62 : onBeat ? 54 : 47);
      if (e.fresh) baseVel += 4;
      if (e.feather) {
        if (e.cont) baseVel -= 4;     // continuation bars breathe noticeably softer
        if (e.pause) baseVel -= 5;    // pause notes taper softly instead of intruding
        if (e.walk) baseVel += 2;     // gentle warmth on connecting bass pickup
      } else if (e.walking) {
        if (e.cont) baseVel -= 3;
        if (e.pause) baseVel -= 4;
        if (e.walk) baseVel += 6;     // purposeful beat-4 leading bass pickup into the next downbeat
      } else if (e.chorale) {
        if (e.cont) baseVel -= 4;     // continuation bars stay calm under the melody
        if (e.pause) baseVel -= 5;    // pause fills breathe gently instead of thumping
        if (e.walk || e.passWalk) baseVel += 4;   // walking/passing bass steps sing clearly
      }
      var single = e.p.length === 1, microOff = 0;
      if (single && !onDownbeat) {
        var rel = (e.p[0] - loP) / spanP;
        if (e.feather) {
          baseVel -= Math.round(rel * 7);   // feathered upper shimmer: softer & slightly laid-back
          microOff = e.pause ? 0.008 : 0.003;
        } else {
          var prevP = k > 0 && items[k - 1].e.p ? items[k - 1].e.p[0] : e.p[0], rising = e.p[0] > prevP;
          baseVel += Math.round((rising ? 5 : -3) + rel * 4);
          microOff = onBeat ? 0.002 : (rising ? 0.005 : 0.003);
        }
      }
      var roll = e.roll != null ? e.roll : (e.p.length > 1 ? 0.012 : 0), lead = 0;
      // a slow strum (Ballad, Folk strum; not the Backbeat, whose timing is a recording's) starts a little before the beat, as a guitarist plays it, so that the chord is complete on the beat:
      // started on the beat, its top strings came 0.1 s and more after the melody and it sounded late
      if (e.strumDyn && !e.groove && !e.pluck && roll && e.p.length > 1) {
        roll = Math.min(roll, STRUM_MAX / (e.p.length - 1));
        lead = Math.max(0, (e.p.length - 1) * roll - STRUM_TAIL);
      }
      if (e.strumDyn && !e.pluck) {
        var backbeat = !e.softStrum && ((bar.nominal === 16 && (Math.abs(pos - 4) < 0.01 || Math.abs(pos - 12) < 0.01))
          || (bar.nominal === 12 && Math.abs(pos - 4) < 0.01));
        var softAdj = e.softStrum ? -3 : 0;
        if (e.stroke === 'D') {
          baseVel = (onDownbeat ? 73 : onHalf ? 65 : onBeat ? 61 : 54) + softAdj;
          if (e.fresh) baseVel += 4;
          if (e.cont && onDownbeat) baseVel -= 5;
          if (e.pause) baseVel -= 6;
        } else if (e.stroke === 'd') {
          baseVel = (backbeat ? 63 : onBeat ? 57 : 51) + softAdj + (e.pause ? -5 : 0);
        } else if (e.stroke === 'B') {
          baseVel = (onDownbeat ? 65 : 58) + softAdj + (e.cont && onDownbeat ? -3 : 0);
        } else if (e.stroke === 'U') {
          baseVel = (onBeat ? 50 : 46) + softAdj + (!e.softStrum && (Math.abs(pos - 6) < 0.01 || Math.abs(pos - 10) < 0.01) ? 3 : 0) + (e.pause ? -4 : 0);
        } else if (e.stroke === 'K') {
          baseVel = onHalf || e.groove ? 72 : 62;   // the slap of the Backbeat strum
        } else if (e.stroke === 'k') {
          baseVel = Math.max(38, Math.min(54, (backbeat ? 51 : 47) + (e.cont ? -2 : 0)));
        }
        // the Backbeat strum's upstrokes are as strong as its downstrokes, but for the one right after the slap (as recorded)
        if (e.groove && !onDownbeat && e.stroke !== 'K') baseVel = e.stroke === 'U' ? (e.groove === 2 ? 55 : 64) : 65;
      } else if (e.strumDyn && e.pluck) {
        baseVel = (onDownbeat ? 70 : onHalf ? 64 : onBeat ? 58 : 51) + (e.softStrum ? -3 : 0) + (e.fresh ? 3 : 0) + (e.cont && onDownbeat ? -4 : 0);
      } else if (e.up) {
        baseVel -= 9;   // a guitar's up strum: lighter, from the top string down
      }
      var isChordPop = !!(e.bouncy && !onDownbeat && e.p.length >= 2 && e.p[0] >= 48);
      var isSyncPush = !!(e.bouncy && !onBeat && e.p.length >= 2);
      var isBassStep = !!(e.bouncy && e.p.length === 1 && e.p[0] < 54);
      var isWalkMid = !!(e.walking && !onDownbeat && e.p.length >= 2 && e.p[0] >= 48 && !e.ring);
      var dur = e.ring ? Math.max(e.d, e.ring - 0.35) : isWalkMid ? Math.max(0.75, Math.min(e.d * 0.72, e.d - 0.3)) : e.d;   // a pedal lift just before the next chord keeps the harmonies clear
      return e.p.map(function (p, pi) {
        var voiceAdj;
        if (e.strumDyn && !e.pluck) {
          var lastI = e.p.length - 1;
          if (e.stroke === 'D') voiceAdj = pi <= 1 ? 3 : pi === lastI ? 1 : -1;
          else if (e.stroke === 'B') voiceAdj = pi === 0 ? 3 : -2;
          else if (e.stroke === 'd') voiceAdj = pi >= lastI - 1 ? 2 : -2;
          else if (e.stroke === 'U') voiceAdj = 2 - (lastI - pi) * 2;
          else if (e.stroke === 'k') voiceAdj = pi === 0 ? -2 : 0;
          else voiceAdj = 0;
        } else {
          voiceAdj = e.pluck ? (e.p.length > 1 ? (pi === 0 && e.thumb ? 3 : -3) : (e.thumb ? 3 : -3))
            : e.inst ? 0
            : e.feather && e.p.length > 1 ? (pi === 0 ? 4 : -4 - Math.min(6, pi * 2))
            : e.chorale && e.p.length > 1 ? (pi === 0 ? 4 : -4 - Math.min(5, pi * 2))
            : e.p.length > 1 ? (pi === 0 ? 4 : -4 - Math.min(4, pi)) : 0;
        }
        var d0 = e.rings && e.rings[pi] != null ? e.rings[pi] : dur;
        var minV = e.feather ? 30 : 34, maxV = e.feather ? 82 : 86;
        var vel = Math.max(minV, Math.min(maxV, baseVel + voiceAdj));
        var off = roll ? (e.up ? e.p.length - 1 - pi : pi) * roll - lead : microOff;
        if (e.bouncy) {
          if (e.p.length > 1) off = pi * 0.006;
          if (onDownbeat) vel = Math.min(88, vel + 6);
          else if (isSyncPush) vel = Math.min(82, vel + 12);
          else if (isChordPop) vel = Math.min(78, vel + (onBeat ? 9 : 6));
          else if (onHalf && isBassStep) vel = Math.min(80, vel + 5);
          if (isChordPop && !e.ring) d0 = Math.max(0.55, Math.min(e.d * 0.62, e.d - 0.35));
          else if (onDownbeat && e.p.length >= 3 && !e.ring && pi > 0) d0 = Math.max(0.6, Math.min(e.d * 0.65, e.d - 0.35));
        }
        return {p: p, vel: vel, off: off, dur: d0};
      });
    });
  }

  // Pure Expressive SATB Chorale performance engine (shared by 4-part voiced SATB sheets and lead-sheet Chorale).
  // Keeps every written note 100% faithful while shaping musical phrases (gentle swell toward melodic apex, warm cadence
  // taper, subtle climax lift), contrapuntal inner-voice listening (moving inner voices sing forward under a held melody;
  // repeated inner pitches tuck softly), organic piano micro-voicing & cadence rolls, finger-legato vs. phrase-end breath,
  // and optional diatonic bass passing notes on 4-part voiced sheets when `More walking` (`opt.walk`) is enabled.
  function expressChorale(bars, per, opt) {
    opt = opt || {};
    var voiced = !!opt.voiced, walk = !!opt.walk, loop = !!opt.loop;
    if (!bars || !bars.length) return {phrases: []};
    function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, Math.round(v))); }
    function barAtG(g) { var k = 0; while (k < bars.length - 1 && bars[k + 1].g <= g + 1e-6) k++; return k; }

    // 1. Collect all melody notes & detect 2–4 bar musical phrases from cadence holds / rests
    var allEvs = [], melEvs = [];
    per.forEach(function (list, bi) {
      list.forEach(function (e) {
        e._bi = bi;
        allEvs.push(e);
        if (e.hand === 'm' && (e.layer || 1) === 1) melEvs.push(e);
      });
    });
    melEvs.sort(function (a, b) { return a.g - b.g; });
    var isUpbeat = bars.length > 1 && bars[0].len < bars[0].nominal - 1e-6;
    var phrases = [], curStart = 0, fullCount = 0;
    function isCadenceBar(bi) {
      var b = bars[bi], bt = b.beat || 4;
      var inBar = melEvs.filter(function (e) { return e.g >= b.g - 1e-6 && e.g < b.g + b.len - 1e-6; });
      if (!inBar.length) return b.len >= bt * 2;
      var last = inBar[inBar.length - 1];
      var longHold = last.dg >= Math.max(2 * bt, b.len * 0.5) - 0.01;
      var endsRest = (b.g + b.len) - (last.g + last.dg) >= bt * 0.5 - 0.01;
      return longHold || endsRest;
    }
    for (var bi = 0; bi < bars.length; bi++) {
      var b = bars[bi], full = !(bi === 0 && isUpbeat) && b.len >= (b.beat || 4) * 1.5;
      if (full) fullCount++;
      var isLast = bi === bars.length - 1;
      if (isLast || (fullCount >= 2 && isCadenceBar(bi)) || fullCount >= 4) {
        phrases.push({start: curStart, end: bi});
        curStart = bi + 1;
        fullCount = 0;
      }
    }
    if (curStart < bars.length) phrases.push({start: curStart, end: bars.length - 1});

    // Compute per-phrase melodic peak & climax phrase (highest average top pitch)
    var barToPhrase = [];
    var climaxIdx = -1, bestAvg = -Infinity;
    phrases.forEach(function (ph, pi) {
      var g0 = bars[ph.start].g, g1 = bars[ph.end].g + bars[ph.end].len;
      ph.g0 = g0; ph.g1 = g1;
      var pMel = melEvs.filter(function (e) { return e.g >= g0 - 1e-6 && e.g < g1 - 1e-6; });
      var hi = 0, hiG = g0 + (g1 - g0) * 0.6, sum = 0;
      pMel.forEach(function (e) { sum += e.note; if (e.note > hi) { hi = e.note; hiG = e.g; } });
      ph.peakG = pMel.length ? hiG : g0 + (g1 - g0) * 0.6;
      ph.avgPitch = pMel.length ? sum / pMel.length : 60;
      ph.lastMelG = pMel.length ? pMel[pMel.length - 1].g : g1;
      if (phrases.length >= 3 && pi > 0 && ph.avgPitch > bestAvg) { bestAvg = ph.avgPitch; climaxIdx = pi; }
      for (var k = ph.start; k <= ph.end; k++) barToPhrase[k] = pi;
    });

    function phraseDelta(bi, g) {
      var pi = barToPhrase[bi] != null ? barToPhrase[bi] : 0;
      var ph = phrases[pi];
      if (!ph || ph.g1 <= ph.g0) return 0;
      var span = ph.g1 - ph.g0;
      var dist = Math.abs(g - ph.peakG) / Math.max(1, span);
      var arch = 4 - dist * 7.5;
      var isFinalPhrase = pi === phrases.length - 1;
      if (g >= ph.lastMelG - 0.01 && !isFinalPhrase) arch -= 2.5;
      if (pi === climaxIdx) arch += 2.5;
      if (pi === 0 && phrases.length >= 3) arch -= 1.0;
      return arch;
    }

    var melAttackAt = {};
    melEvs.forEach(function (e) { melAttackAt[Math.round(e.g * 100)] = e; });
    var lastBarIdx = bars.length - 1;
    var finalAttackG = melEvs.length ? melEvs[melEvs.length - 1].g : -1;

    // 2. Optional diatonic bass passing notes on 4-part voiced sheets when `More walking` is enabled
    if (voiced && walk) {
      var bassEvs = allEvs.filter(function (e) { return e.layer === 12; }).sort(function (a, b) { return a.g - b.g; });
      var otherAttacks = allEvs.filter(function (e) { return e.layer !== 12; });
      var clashesOther = function (x, t, d) {
        for (var k = 0; k < otherAttacks.length; k++) {
          var o = otherAttacks[k];
          if (o.g < t + d - 0.01 && o.g + o.dg > t + 0.01 && [1, 11].indexOf(mod12(o.note - x)) >= 0) return true;
        }
        return false;
      };
      var hasMoveIn = function (t, d) {
        for (var k = 0; k < otherAttacks.length; k++) {
          var o = otherAttacks[k];
          if (o.g >= t - 0.01 && o.g < t + d - 0.01) return true;
        }
        return false;
      };
      for (var bi2 = 0; bi2 + 1 < bassEvs.length; bi2++) {
        var a = bassEvs[bi2], b2 = bassEvs[bi2 + 1];
        if (Math.abs(a.g + a.dg - b2.g) > 0.05) continue;
        var bar = bars[a._bi], bt = bar.beat || 4;
        if (bar.fifths == null || a.dg < 2 * bt - 0.01) continue;
        var diff = b2.note - a.note, dir = diff > 0 ? 1 : -1, size = Math.abs(diff);
        if (size !== 3 && size !== 4 && size !== 5) continue;
        var tonic = mod12(bar.fifths * 7), scale = [0, 2, 4, 5, 7, 9, 11].map(function (x) { return (tonic + x) % 12; });
        var steps = [1, 2, 3, 4].map(function (k) { return a.note + dir * k; }).filter(function (x) { return dir * (b2.note - x) > 0 && scale.indexOf(mod12(x)) >= 0; });
        var pNotes = null, endA = a.g + a.dg;
        if ((size === 3 || size === 4) && steps.length === 1) pNotes = [{g: endA - bt, dg: bt, note: steps[0]}];
        else if (size === 5 && steps.length === 2 && a.dg >= 3 * bt - 0.01) pNotes = [{g: endA - 2 * bt, dg: bt, note: steps[0]}, {g: endA - bt, dg: bt, note: steps[1]}];
        if (!pNotes) continue;
        if (pNotes.some(function (pn) { return pn.note < 36 || clashesOther(pn.note, pn.g, pn.dg) || hasMoveIn(pn.g, pn.dg); })) continue;
        a.dg = pNotes[0].g - a.g;
        pNotes.forEach(function (pn) {
          var tBi = barAtG(pn.g);
          var ne = {g: pn.g, dg: pn.dg, note: pn.note, vel: clamp(a.vel + 3, 48, 84), hand: 'l', layer: 12, ids: [], _bi: tBi, _pass: true};
          per[tBi].push(ne);
          allEvs.push(ne);
        });
      }
    }

    // 3. Shape Soprano melodic contour + Phrase Arch + finger-legato / phrase-end breath
    var prevMel = null;
    melEvs.forEach(function (e, idx) {
      var bi3 = e._bi, bar = bars[bi3], bt = bar.beat || 4;
      var pd = phraseDelta(bi3, e.g);
      var contour = 0;
      if (prevMel != null) {
        if (e.note - prevMel >= 3) contour += 3;        // ascending melodic leap blooms warmly
        else if (e.note === prevMel && Math.abs((e.g - bar.g) % bt) > 0.01) contour -= 3;
      }
      if (e.dg >= 2 * bt - 0.01) contour += 2;          // singing held notes project warmly
      else if (e.dg < bt - 0.01 && Math.abs((e.g - bar.g) % bt) > 0.01) contour -= 4;   // quick passing note
      e.vel = clamp(e.vel + pd + contour, 74, 114);
      prevMel = e.note;
      var pi = barToPhrase[bi3] != null ? barToPhrase[bi3] : 0, ph = phrases[pi];
      var nextM = idx + 1 < melEvs.length ? melEvs[idx + 1] : null;
      var atPhraseEnd = ph && pi < phrases.length - 1 && nextM && Math.abs(e.g + e.dg - nextM.g) < 0.05 && nextM.g >= ph.g1 - (bt + 0.05) && e.g >= ph.lastMelG - 0.01;
      if (atPhraseEnd && e.dg >= bt - 0.01) {
        e._breath = Math.min(0.65, e.dg * 0.16);
        e.dg = Math.max(bt * 0.72, e.dg - e._breath);
      } else if (nextM && nextM.note !== e.note && Math.abs(e.g + e.dg - nextM.g) < 0.05) {
        e.dg += 0.12;   // subtle finger-legato overlap (player.js multiplies by 0.97)
      }
    });

    if (!voiced) {
      // Lead-sheet Chorale: shape right-hand alto fills & left-hand bass+tenor like a real 4-part SATB choir
      var prevAlto = null, prevLeftNotes = {};
      allEvs.sort(function (a, b) { return a.g - b.g || a.note - b.note; });
      allEvs.forEach(function (e) {
        if (e.hand === 'm') return;
        var pd = phraseDelta(e._bi, e.g) * 0.8;
        var mAt = melAttackAt[Math.round(e.g * 100)];
        if (e.hand === 'f') {
          var repeated = prevAlto != null && e.note === prevAlto;
          e.vel = clamp(e.vel + pd + (repeated ? -5 : 0), 38, 76);
          prevAlto = e.note;
          if (mAt && mAt._breath) e.dg = Math.max(1, e.dg - mAt._breath);
        } else if (e.hand === 'l') {
          // Tuck repeated mid-bar strikes on the same pitch so held-chord re-attacks breathe gently
          var prevSame = prevLeftNotes[e.note];
          var repeatedL = prevSame && Math.abs((prevSame.g + prevSame.dg) - e.g) < 0.6;
          e.vel = clamp(e.vel + pd + (repeatedL ? -5 : 0), 34, 86);
          prevLeftNotes[e.note] = e;
        }
      });
      // Subtle unified SATB micro-voicing across simultaneous S-A-T-B attacks
      var lGroups = {};
      allEvs.forEach(function (e) { var k = Math.round(e.g * 100); (lGroups[k] = lGroups[k] || []).push(e); });
      Object.keys(lGroups).forEach(function (k) {
        var gList = lGroups[k].sort(function (a, b) { return a.note - b.note; });
        if (gList.length < 3) return;
        var e0 = gList[0], bi5 = e0._bi, bar = bars[bi5], bt = bar.beat || 4;
        var maxD = gList.reduce(function (m, x) { return Math.max(m, x.dg); }, 0);
        var isFinal = !loop && bi5 === lastBarIdx && Math.abs(e0.g - finalAttackG) < 0.05;
        var stepRoll = isFinal ? 0.0095 : maxD >= 2 * bt - 0.01 ? 0.005 : 0.0028;
        gList.forEach(function (ev, idx) { ev.off = idx * stepRoll; });
      });
      allEvs.forEach(function (e) { delete e._bi; delete e._breath; delete e.layer; });
      return {phrases: phrases};
    }

    // 4. 4-Part Voiced SATB: contrapuntal inner-voice listening & organic micro-voicing
    var byLayer = {2: [], 11: [], 12: []};
    allEvs.forEach(function (e) { if (e.hand === 'l' && byLayer[e.layer]) byLayer[e.layer].push(e); });
    Object.keys(byLayer).forEach(function (ly) {
      var list = byLayer[ly].sort(function (a, b) { return a.g - b.g; });
      var prevP = null;
      list.forEach(function (e, idx) {
        var bi4 = e._bi, bar = bars[bi4], bt = bar.beat || 4;
        var mAt = melAttackAt[Math.round(e.g * 100)];
        var pd = phraseDelta(bi4, e.g) * 0.85;
        var moved = prevP == null || e.note !== prevP;
        var indep = moved && !mAt;                      // inner voice moves while soprano holds!
        var baseMult = Number(ly) === 12 ? 0.76 : Number(ly) === 11 ? 0.61 : 0.57;
        var ref = melodyVel(e.g - bar.g, e.dg, bt, 2);
        var v = ref * baseMult + pd;
        if (indep || e._pass) v += 7;                   // let moving counterpoint sing clearly
        else if (!moved) v -= 6;                        // tuck repeated stationary inner notes so chords don't thump
        e.vel = clamp(v, 36, Number(ly) === 12 ? 88 : 78);
        prevP = e.note;
        var nextV = idx + 1 < list.length ? list[idx + 1] : null;
        if (mAt && mAt._breath && Math.abs((e.g + e.dg) - (mAt.g + mAt.dg + mAt._breath)) < 0.15) {
          e.dg = Math.max(bt * 0.72, e.dg - mAt._breath);
        } else if (nextV && nextV.note !== e.note && Math.abs(e.g + e.dg - nextV.g) < 0.05) {
          e.dg += 0.12;
        }
      });
    });

    // Group simultaneous attacks across all 4 voices for organic micro-voicing & cadence rolls
    var groups = {};
    allEvs.forEach(function (e) {
      var k = Math.round(e.g * 100);
      (groups[k] = groups[k] || []).push(e);
    });
    Object.keys(groups).forEach(function (k) {
      var gList = groups[k].sort(function (a, b) { return a.note - b.note; });
      if (gList.length < 2) return;
      var e0 = gList[0], bi5 = e0._bi, bar = bars[bi5], bt = bar.beat || 4;
      var maxD = gList.reduce(function (m, x) { return Math.max(m, x.dg); }, 0);
      var isFinal = !loop && bi5 === lastBarIdx && Math.abs(e0.g - finalAttackG) < 0.05;
      var stepRoll = isFinal ? 0.0095 : (maxD >= 2 * bt - 0.01 && gList.length >= 3) ? 0.0055 : gList.length >= 3 ? 0.0028 : 0;
      if (stepRoll > 0) gList.forEach(function (ev, idx) { ev.off = (ev.off || 0) + idx * stepRoll; });
    });

    allEvs.forEach(function (e) { delete e._bi; delete e._breath; delete e._pass; delete e.layer; });
    return {phrases: phrases};
  }

  // "1 & 2 &" under a note that starts at `pos` in its bar and is `v` long
  function countLabel(pos, v, beat, held) {
    var b0 = Math.floor(pos / beat) + 1, r0 = pos % beat, s;
    if (beat === 4) {
      var start = r0 === 0 ? String(b0) : r0 === 2 ? '&' : r0 === 1 ? 'e' : 'a';
      if (r0 === 0 && v === 6) s = b0 + ' & ' + (b0 + 1);
      else if (r0 === 0 && v === 3) s = b0 + ' &';
      else if (r0 === 2 && v === 4) s = '& ' + (b0 + 1);
      else if (r0 === 0 && v >= 8 && v % 4 === 0) {
        var bs = []; for (var k = 0; k < v / 4; k++) bs.push(b0 + k);
        s = bs.join('–');
      } else {
        var inner = [];
        for (var p = pos + 1; p < pos + v; p++) if (p % 4 === 0) inner.push(p / 4 + 1);
        s = inner.length ? start + '–' + inner.join('–') : start;
      }
    } else {
      var step = Math.max(1, beat / 2);
      s = r0 === 0 ? String(b0) : r0 === step ? '&' : String(b0) + '+';
    }
    return held ? '(' + s + ')' : s;
  }

  // Parses a 1-based bar playOrder string (e.g. "1-16, 1-15, 17-26, 9-15") into 0-based bar indices.
  function expandPlayOrder(spec, nBars) {
    if (!spec || typeof spec !== 'string') return null;
    var out = [];
    spec.split(/[,\s]+/).forEach(function (tok) {
      if (!tok) return;
      var m = /^(\d+)(?:-(\d+))?$/.exec(tok);
      if (!m) return;
      var a = parseInt(m[1], 10), b = m[2] ? parseInt(m[2], 10) : a;
      var step = a <= b ? 1 : -1;
      for (var k = a; step > 0 ? k <= b : k >= b; k += step) {
        if (k >= 1 && k <= nBars) out.push(k - 1);
      }
    });
    return out.length ? out : null;
  }

  function hasRepeats(sheet) {
    if (sheet.playOrder && typeof sheet.playOrder === 'string' && sheet.playOrder.trim()) return true;
    var bm = barMeta(sheet);
    return Object.keys(bm).some(function (k) { var b = bm[k]; return b && (b.rptstart || b.rptend || b.ending); }) || hasEndings(sheet);
  }

  // Played once, the sheet has the ending for that (see endings), not the loop's; round and round (loop) the other way.
  function expandBars(sheet, nBars, loop) {
    var ends = endings(sheet, nBars);
    function played(i) { return !(ends[i] && ends[i].kind === (loop ? 'end' : 'loop')); }
    if (sheet.playOrder) {
      var there = []; for (var h = 0; h < nBars; h++) if (played(h)) there.push(h);   // it counts the bars as the apps do: with one of the two endings
      var custom = expandPlayOrder(sheet.playOrder, there.length);
      if (custom) return custom.map(function (x) { return there[x]; });
    }
    var bm = barMeta(sheet);
    if (!hasRepeats(sheet)) return null;
    var order = [], start = 0, repeating = false, prevEnding = 0, i = 0, guard = 0, done = {};
    while (i < nBars && guard++ < nBars * 4 + 10) {
      var b = bm[i + 1] || bm[String(i + 1)] || {};
      if (!played(i)) { i++; continue; }
      var ending = b.ending | 0;
      if (b.rptstart) start = i;
      if (repeating && ending === 1) { i++; continue; }
      if (repeating && ending === 0 && prevEnding >= 2) { repeating = false; start = i; }
      order.push(i);
      prevEnding = ending;
      if (b.rptend && !done[i]) { done[i] = true; repeating = true; i = start; continue; }
      if (b.rptend) { repeating = false; start = i + 1; }
      i++;
    }
    return order.length ? order : null;
  }

  // ---- what to play: {mel: [{t, d, p, i}], fill: [{t, d, ps, i}], left: [{t, d, ps, i}], pad: [{t, d, ps}], total},
  // t and d in sixteenths. opt.ordered: expand sheet.playOrder into repeated playback order;
  // opt.loop: with the ending that leads back to the beginning.
  function playList(sheet, opt) {
    opt = opt || {};
    var notes = sheet.notes, tm = timing(notes), on = tm.map(function (x) { return x.t; }), mel = [], left = [], pad = [], fill = [], fills = rightHand(sheet);
    function dur(i) { return tm[i].d; }
    if (fills) fills.forEach(function (ps, i) {   // an added note lasts as long as its melody note, ties included, until the next added one
      if (!ps) return;
      var d = dur(i); for (var q = i + 1; tied(notes, q) && !fills[q]; q++) d += dur(q);
      fill.push({t: on[i], d: d, ps: ps, i: i});
    });
    notes.forEach(function (n, i) {
      if (isRest(n) || tied(notes, i)) return;
      var d = dur(i); for (var q = i + 1; tied(notes, q); q++) d += dur(q);
      mel.push({t: on[i], d: d, p: n.p, i: i});
    });
    var v2 = [], v2n = sheet.voice2 && sheet.voice2.length ? sheet.voice2 : null;
    if (v2n) {
      var vo = onsets(v2n);
      v2n.forEach(function (n, i) {
        if (isRest(n) || tied(v2n, i)) return;
        var d = len(n); for (var q = i + 1; tied(v2n, q); q++) d += len(v2n[q]);
        v2.push({t: vo[i], d: d, p: n.p, i: i});
      });
    }
    var lh = leftHand(sheet);
    if (lh) {
      var lo = onsets(lh.events);
      lh.events.forEach(function (e, i) {
        if (isRest(e) || tied(lh.events, i)) return;
        var d = len(e); for (var q = i + 1; tied(lh.events, q); q++) d += len(lh.events[q]);
        left.push({t: lo[i], d: e.ring || d, g: d, ring: e.ring, rings: e.rings, ps: pitchesOf(e), i: i, inst: e.inst, mute: e.mute, up: e.up, roll: e.roll, pluck: e.pluck, thumb: e.thumb, fresh: e.fresh, cont: e.cont, pause: e.pause, walk: e.walk, feather: e.feather, bouncy: e.bouncy, chorale: e.chorale, walking: e.walking, passWalk: e.passWalk, strumDyn: e.strumDyn, stroke: e.stroke, softMute: e.softMute, softStrum: e.softStrum, groove: e.groove});
      });
    }
    var off = gridOff(sheet);
    chordSpans(sheet).forEach(function (s) { if (s.info && s.end > s.g) pad.push({t: Math.max(0, s.g - off), d: s.end - Math.max(off, s.g), ps: chordPitches(s.ch)}); });
    // how it is played (melodyVel, fillVel, leftDyn: the same as the viewer): a note's position in its bar counts an upbeat bar
    // from its first note
    var bar = barLen(sheet), beat = beatLen(sheet), off0 = gridOff(sheet), pick = off0 > 0 ? bar - off0 : 0;
    function barOf(t) { return pick && t < pick ? 0 : Math.floor((t + off0) / bar); }
    function posOf(t) { return pick && t < pick ? t : (t + off0) % bar; }
    var fillAt = {}, feather = !!(sheet.acc && sheet.acc.feather);
    fill.forEach(function (f) { fillAt[f.i] = f; });
    function shapeFill(f, melV) {
      var whisper = feather && f.ps.length === 1;
      var fillRoll = whisper ? 0.012 : f.ps.length >= 2 ? 0.01 : 0;
      f.roll = fillRoll;
      f.vels = f.ps.map(function (p, fi) { return whisper ? Math.round(melV * 0.55) : fillVel(melV, f.ps.length, fi); });
      return fillRoll;
    }
    mel.forEach(function (m) {
      m.vel = melodyVel(posOf(m.t), m.d, beat, 1);
      var f = fillAt[m.i];
      if (f) {
        var fillRoll = shapeFill(f, m.vel);
        if (fillRoll) m.off = f.ps.length * fillRoll;
      }
    });
    // a fill on a tied note (e.g. a new chord entering under a held melody note) has no own mel entry
    fill.forEach(function (f) {
      if (!f.vels) shapeFill(f, melodyVel(posOf(f.t), f.d, beat, 1));
    });
    v2.forEach(function (m) { m.vel = melodyVel(posOf(m.t), m.d, beat, 2); });
    var byBar = {};
    left.forEach(function (l) { (byBar[barOf(l.t)] = byBar[barOf(l.t)] || []).push(l); });
    Object.keys(byBar).forEach(function (bi) {
      var items = byBar[bi], dyn = leftDyn(items.map(function (l) { return {e: {p: l.ps, d: l.g, ring: l.ring, rings: l.rings, inst: l.inst, up: l.up, roll: l.roll, pluck: l.pluck, thumb: l.thumb, fresh: l.fresh, cont: l.cont, pause: l.pause, walk: l.walk, feather: l.feather, bouncy: l.bouncy, chorale: l.chorale, walking: l.walking, passWalk: l.passWalk, strumDyn: l.strumDyn, stroke: l.stroke, softMute: l.softMute, softStrum: l.softStrum, groove: l.groove}, pos: posOf(l.t)}; }), {nominal: bar, beat: beat});
      items.forEach(function (l, k) { l.notes = dyn[k] || []; });
    });
    var acc = sheet.acc, guitar = !!(acc && (acc.guitar || /^guitar\//.test(acc.style || '')));
    var tot = Math.max(total(notes), v2n ? total(v2n) : 0, lh ? total(lh.events) : 0);
    if (opt.ordered && hasRepeats(sheet)) {
      var nBars = Math.ceil((tot + off0) / bar);
      var ord = expandBars(sheet, nBars, opt.loop);
      if (ord) {
        var bRange = function (bi) {
          var s = bi === 0 ? 0 : (pick ? pick + (bi - 1) * bar : bi * bar);
          var e = Math.min(tot, pick ? (bi === 0 ? pick : pick + bi * bar) : (bi + 1) * bar);
          return [s, Math.max(s, e)];
        };
        var oMel = [], oV2 = [], oFill = [], oLeft = [], oPad = [], barStarts = {}, at = 0;
        var cloneIn = function (src, dst, s, e, at0, skipTieP) {
          src.forEach(function (x) {
            if (x.t >= s - 1e-6 && x.t < e - 1e-6) {
              if (skipTieP != null && Math.abs(x.t - s) < 1e-6 && x.p === skipTieP && dst.length) {
                var prev = dst[dst.length - 1];
                if (prev.p === x.p && prev.t + prev.d >= at0 - 1e-6) {
                  prev.d = Math.max(prev.d, at0 + x.d - prev.t);
                  return;
                }
              }
              var c = Object.assign({}, x, {t: at0 + (x.t - s)});
              dst.push(c);
            }
          });
        };
        ord.forEach(function (bi, oi) {
          var r = bRange(bi), s = r[0], e = r[1], blen = e - s;
          if (!(bi in barStarts)) barStarts[bi] = at;
          var skipTieP = null;
          if (oi > 0 && ord[oi - 1] !== bi - 1) {
            // Volta jump (e.g. from bar 18 straight to 2nd ending bar 20): merge a leading tied note of the same pitch
            var firstIdx = notes.findIndex(function (_, ni) { return on[ni] >= s - 1e-6 && on[ni] < e - 1e-6; });
            if (firstIdx >= 0 && notes[firstIdx].tie && !isRest(notes[firstIdx])) skipTieP = notes[firstIdx].p;
          }
          cloneIn(mel, oMel, s, e, at, skipTieP);
          cloneIn(v2, oV2, s, e, at);
          cloneIn(fill, oFill, s, e, at);
          cloneIn(left, oLeft, s, e, at);
          pad.forEach(function (p) {
            var a = Math.max(p.t, s), z = Math.min(p.t + p.d, e);
            if (z > a + 1e-6) oPad.push(Object.assign({}, p, {t: at + (a - s), d: z - a}));
          });
          at += blen;
        });
        return {guitar: guitar, mel: oMel, v2: oV2, fill: oFill, left: oLeft, pad: oPad, total: at, tempos: tempoInOrder(tempoChanges(sheet), ord.map(bRange)), ordered: true, barStarts: barStarts, order: ord};
      }
    }
    return {guitar: guitar, mel: mel, v2: v2, fill: fill, left: left, pad: pad, total: tot, tempos: tempoInOrder(tempoChanges(sheet), [[0, tot]])};
  }

  return {clearLow: clearLow, guitarShape: guitarShape, symbolic: symbolic, KEYS: KEYS, PC: PC, DUR: DUR, DUR_BUTTONS: DUR_BUTTONS, ROOTS: ROOTS, QUALITIES: QUALITIES, FLAT_NAMES: FLAT_NAMES, SHARP_NAMES: SHARP_NAMES,
    mod12: mod12, esc: esc, len: len, isRest: isRest, pitchesOf: pitchesOf, samePitches: samePitches,
    splitChord: splitChord, composeChord: composeChord, trChord: trChord, chordInfo: chordInfo, chordPitches: chordPitches,
    tonicPc: tonicPc, fifths: fifths, keyAlter: keyAlter, scalePcs: scalePcs, spell: spell, spellInChord: spellInChord, noteName: noteName, keyChords: keyChords,
    barLen: barLen, beatLen: beatLen, gridOff: gridOff, meter: meter, onsets: onsets, total: total, tied: tied, splitNote: splitNote, scaleDurations: scaleDurations,
    handOn: handOn, hasEndings: hasEndings, endings: endings, markEnding: markEnding, copyBars: copyBars, noteBefore: noteBefore, moveMark: moveMark, pinDirs: pinDirs, tempoChanges: tempoChanges, tempoInOrder: tempoInOrder, tempoClock: tempoClock, pieces: pieces, layout: layout,
    chordSpans: chordSpans, chordFit: chordFit, parsePattern: parsePattern, patternText: patternText, voicing: voicing, styles: styles,
    findStyle: findStyle, styleName: styleName, rightHand: rightHand, fillUnder: fillUnder, chordsOnBeat: chordsOnBeat,
    accompany: accompany, accompanyOn: accompanyOn, barMei: barMei, leftHand: leftHand, sliceEvents: sliceEvents, replaceRange: replaceRange,
    toMei: toMei, expandPlayOrder: expandPlayOrder, hasRepeats: hasRepeats, expandBars: expandBars, countLabel: countLabel, playList: playList, melodyVel: melodyVel, fillVel: fillVel, leftDyn: leftDyn, expressChorale: expressChorale, fixTriplets: fixTriplets, shiftWords: shiftWords, triplets: triplets, tripSplit: tripSplit, TRIP: TRIP, timing: timing};
});
