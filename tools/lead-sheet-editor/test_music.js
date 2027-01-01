// Tests of music.js, the editor's logic.  usage: node tools/lead-sheet-editor/test_music.js
// Checks the bars, the MEI (also through the app's Verovio, when it is there) and the left hand the patterns give.
'use strict';
const fs = require('fs'), path = require('path'), assert = require('assert');
const M = require('./music.js');
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const nm = p => NAMES[p % 12] + (Math.floor(p / 12) - 1);
const show = events => events.map(e => (e.p ? e.p.map(nm).join('+') : 'r') + '/' + e.d).join(' ');
let count = 0;
function test(name, fn) { fn(); count++; console.log('ok  ' + name); }


test('shiftWords: a syllable moves a note, the ones in its way move on up to a melisma note, rests and ties are passed', () => {
  const mk = spec => spec.split(' ').map(x => x === 'r' ? {p: null, d: 2} : x === '^' ? {p: 60, d: 2, tie: true} : {p: 60, d: 2, w: [x === '_' ? '' : x]});
  const words = ns => ns.map(n => n.p == null ? 'r' : n.tie ? '^' : (n.w[0] || '_')).join(' ');
  let ns = mk('We are learn- _ ing Christ');               // "learn-" one note early: to the right, into the melisma note
  assert.deepStrictEqual(M.shiftWords(ns, 2, 2, 1), {a: 3, b: 3, pushed: 0});
  assert.strictEqual(words(ns), 'We are _ learn- ing Christ');
  ns = mk('We are learn- ing _ Christ');                   // "are" to the right pushes "learn- ing" up to the melisma note
  assert.deepStrictEqual(M.shiftWords(ns, 1, 1, 1), {a: 2, b: 2, pushed: 2});
  assert.strictEqual(words(ns), 'We _ are learn- ing Christ');
  assert.deepStrictEqual(M.shiftWords(ns, 2, 2, -1), {a: 1, b: 1, pushed: 0});   // and back
  assert.strictEqual(words(ns), 'We are _ learn- ing Christ');
  ns = mk('the Bo- _ dy r of Christ _');                     // a chosen run moves as one, over a rest
  assert.deepStrictEqual(M.shiftWords(ns, 3, 5, 1), {a: 5, b: 6, pushed: 1});   // "Christ" is pushed into the melisma note
  assert.strictEqual(words(ns), 'the Bo- _ _ r dy of Christ');
  ns = mk('life ^ _ The');                                  // a tied note takes no word
  assert.deepStrictEqual(M.shiftWords(ns, 0, 0, 1), {a: 2, b: 2, pushed: 0});
  assert.strictEqual(words(ns), '_ ^ life The');
  ns = [{p: 62, d: 4, w: ['']}, {p: 61, d: 16, tie: true}, {p: 62, d: 6, w: ['them,']}];   // a tie left over on a note of another pitch is no tie
  assert.deepStrictEqual(M.shiftWords(ns, 2, 2, -1), {a: 1, b: 1, pushed: 0});
  assert.deepStrictEqual(ns, [{p: 62, d: 4, w: ['']}, {p: 61, d: 16, w: ['them,']}, {p: 62, d: 6, w: ['']}]);
  ns = mk('a b c');                                         // no free note that way: nothing changes
  assert.strictEqual(M.shiftWords(ns, 0, 0, 1), null);
  assert.strictEqual(M.shiftWords(ns, 0, 0, -1), null);
  assert.strictEqual(words(ns), 'a b c');
  ns = [{p: 60, d: 2, w: ['one', 'a']}, {p: 60, d: 2, w: ['', 'b']}, {p: 60, d: 2, w: ['two', '']}];   // each verse on its own
  M.shiftWords(ns, 0, 0, 1);
  assert.deepStrictEqual(ns.map(n => n.w), [['', ''], ['one', 'a'], ['two', 'b']]);
  ns = [{p: 60, d: 2}, {p: 60, d: 2, w: ['a']}, {p: 60, d: 2}];   // the first chosen note never had words (its tie was taken away)
  assert.deepStrictEqual(M.shiftWords(ns, 0, 1, 1), {a: 1, b: 2, pushed: 0});
  assert.deepStrictEqual(ns.map(n => (n.w && n.w[0]) || ''), ['', '', 'a']);
});

test('clearLow: low close intervals open up, octaves of the bass and fifths stay', () => {
  assert.deepStrictEqual(M.clearLow([36, 43, 48]), [36, 43, 48]);          // C2 G2 C3: a fifth and the bass's octave
  assert.deepStrictEqual(M.clearLow([36, 40, 43]), [36, 43, 52]);          // C2 E2 G2: the third is too low, E goes up an octave
  assert.deepStrictEqual(M.clearLow([43, 47, 50]), [43, 50, 59]);          // G2 B2 D3: B up an octave
  assert.deepStrictEqual(M.clearLow([60, 64, 67]), [60, 64, 67]);          // middle C: as it is
  assert.deepStrictEqual(M.clearLow([40, 44, 57, 66]), [40, 56, 57, 66]);  // E2 G♯2: the third goes up an octave, next to A3
});

// G major, 4/4, an upbeat of one eighth; four bars: G | C D | Em (two bars)
function song() {
  return {title: 'Test', key: 'G', mode: 'major', time: [4, 4], tempo: 90, pickup: 2, notes: [
    {p: 62, d: 2, w: ['A']},
    {p: 67, d: 4, w: ['song'], ch: 'G'}, {p: 71, d: 4, w: ['of']}, {p: 74, d: 8, w: ['praise']},
    {p: 76, d: 8, w: ['to'], ch: 'C'}, {p: 74, d: 8, w: ['Thee'], ch: 'D'},
    {p: 71, d: 16, w: ['we'], ch: 'Em'},
    {p: 67, d: 16, w: ['bring']}]};
}
// every staff of every measure of an MEI text: its length in sixteenths
function barSums(mei) {
  return mei.split('<measure ').slice(1).map(m => m.split('<staff ').slice(1).map(s => {
    let t = 0;
    for (const e of s.split('</staff>')[0].matchAll(/<(?:note|rest|chord) xml:id="([^"]+)" dur="(\d+)"( dots="1")?/g)) if (!/k\d+$/.test(e[1])) t += 16 / +e[2] * (e[3] ? 1.5 : 1);
    return t;
  }));
}

test('chords: what a symbol means', () => {
  assert.deepStrictEqual(M.chordInfo('G').tones.map(t => t[0]), [0, 4, 7]);
  assert.deepStrictEqual(M.chordInfo('Am7').tones.map(t => t[0]), [0, 3, 7, 10]);
  assert.deepStrictEqual(M.chordInfo('Dsus4').tones.map(t => t[0]), [0, 5, 7]);
  assert.deepStrictEqual(M.chordInfo('Bdim7').tones.map(t => t[0]), [0, 3, 6, 9]);
  assert.strictEqual(M.chordInfo('G/B').bass, 11);
  assert.strictEqual(M.chordInfo('N.C.'), null);
  assert.strictEqual(M.trChord('Bb/D', 2), 'C/E');
  assert.strictEqual(M.trChord('G/B', -1, true), 'Gb/Bb');
  assert.strictEqual(M.symbolic('C#m/G#'), 'C♯m/G♯');   // the app's sheets write ♯ and ♭ (the guitar view moves the chords by them)
  assert.strictEqual(M.symbolic('Bbmaj7/Eb'), 'B♭maj7/E♭');
  assert.strictEqual(M.trChord('Eb', 7, true), 'Bb');
  assert.strictEqual(M.trChord('C', 1, false), 'C#');
});

test('the lead sheet: bars add up, upbeat first', () => {
  const mei = M.toMei(song());
  assert.deepStrictEqual(barSums(mei), [[2], [16], [16], [16], [16]]);
  assert.ok(mei.includes('<staffGrp><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/></staffGrp>'));
  assert.ok(mei.includes('<harm staff="1" place="above" tstamp="1">G</harm>'));
  assert.ok(!mei.includes('staff n="2"'));
});

test('chordSpans keeps off-beat chords at their written time', () => {
  const s = song();
  s.notes = [{p: 67, d: 14, ch: 'G'}, {p: 69, d: 2, ch: 'D/F#'}, {p: 67, d: 15, ch: 'Em'}, {p: 66, d: 1, ch: 'C'}, {p: 67, d: 16, ch: 'D'}]; s.pickup = 0;
  const sp = M.chordSpans(s);
  // D/F# sits on the last eighth of bar 1 (g=14) and plays there; C at g=31 is only a sixteenth before D on beat 1 (g=32), so D wins.
  assert.deepStrictEqual(sp.map(x => [x.ch, x.g, x.end]), [['G', 0, 14], ['D/F#', 14, 16], ['Em', 16, 32], ['D', 32, 48]]);
  // Guitar accompaniment also changes to D/F# on the "and" of beat 4 (g=14)
  s.acc = {pat: 'D - D U - U D U', shortPat: 'D - D U', rate: 2, low: 40, style: 'guitar/folk', guitar: true};
  const lh = M.accompany(s), on = M.onsets(lh.events);
  const at14 = lh.events[on.indexOf(14)];
  assert.ok(at14 && at14.p && at14.p[0] % 12 === 6, 'D/F# sounds at g=14 with F# bass: ' + JSON.stringify(at14));
});

test('patterns: text to steps', () => {
  assert.strictEqual(M.patternText(M.parsePattern('1  5 8 5')), '1 5 8 5');
  assert.strictEqual(M.patternText(M.parsePattern('1+5 - - c | c')), '1+5 - - c | c');
  assert.strictEqual(M.patternText(M.parsePattern('1 x 5 .')), '1 . 5 .');
  assert.deepStrictEqual(M.parsePattern(''), []);
  assert.deepStrictEqual(M.parsePattern('- . -'), []);
});

test('arpeggio: restarts with every chord, empty upbeat, held last bar', () => {
  const s = song(); s.acc = {pat: '1 5 8 5', rate: 2, low: 36};
  const lh = M.accompany(s);
  assert.strictEqual(show(lh.events),
    'r/2 G2/2 D3/2 G3/2 D3/2 G2/2 D3/2 G3/2 D3/2 ' +          // G
    'C2/2 G2/2 C3/2 G2/2 D2/2 A2/2 D3/2 A2/2 ' +              // C, D: half a bar each
    'E2/2 B2/2 E3/2 B2/2 E2/2 B2/2 E3/2 B2/2 ' +              // Em
    'E2+B2+E3/16');                                           // the last bar: one held chord
  s.acc.end = false;
  assert.ok(show(M.accompany(s).events).endsWith('E2/2 B2/2 E3/2 B2/2 E2/2 B2/2 E3/2 B2/2'));
  assert.deepStrictEqual(barSums(M.toMei(s, {left: lh.events})), [[2, 2], [16, 16], [16, 16], [16, 16], [16, 16]]);
});

test('hymn style: low where the chord starts, the chord higher while it lasts', () => {
  const s = song(); s.acc = {pat: '1+5 | c', rate: 0, low: 41};
  assert.strictEqual(show(M.accompany(s).events), 'r/2 G2+D3/16 C3+G3/8 D3+A3/8 E3+B3/16 G3+B3/16');
});

test('bass and chord: holds, rests and the chord in the middle', () => {
  const s = song(); s.acc = {pat: '1 - c .', rate: 4, low: 36, end: false};
  assert.strictEqual(show(M.accompany(s).events).split(' ').slice(0, 4).join(' '), 'r/2 G2/8 B3+D4/4 r/4');
});

test('the left hand stays under the melody', () => {
  const s = song(); s.acc = {pat: '1 5 8 10', rate: 4, low: 48};
  s.notes.forEach(n => { n.p -= 12; });   // a low melody: G3, B3, D4 ...
  const lh = M.accompany(s), on = M.onsets(lh.events), mon = M.onsets(s.notes);
  lh.events.forEach((e, i) => (e.p || []).forEach(p => s.notes.forEach((n, k) => {
    if (mon[k] < on[i] + e.d && mon[k] + n.d > on[i]) assert.ok(p < n.p, nm(p) + ' under ' + nm(n.p));
  })));
});

test('a change from a note on, and for one bar only', () => {
  const s = song(); s.acc = {pat: '1+5', rate: 0, low: 41};
  s.notes[4].lh = {pat: '1 5 8 5', rate: 4, low: 36, 'for': 'bar'};   // bar 3 alone
  let lh = M.accompany(s);
  assert.strictEqual(show(lh.events), 'r/2 G2+D3/16 C2/4 G2/4 D2/4 A2/4 E3+B3/16 E3+B3/16');
  assert.deepStrictEqual(lh.marks.map(m => m.t), [2, 18, 34]);   // the song's pattern, the change, the song's pattern again
  delete s.notes[4].lh['for'];                                        // from bar 3 on
  lh = M.accompany(s);
  assert.strictEqual(show(lh.events), 'r/2 G2+D3/16 C2/4 G2/4 D2/4 A2/4 E2/4 B2/4 E3/4 B2/4 E2+B2+E3/16');
  s.notes[6].lh = {pat: ''};                                          // and silent from bar 4 on
  assert.ok(show(M.accompany(s).events).endsWith('A2/4 r/32'));
});

test('every style of every time signature gives whole bars', () => {
  [[4, 4], [3, 4], [2, 4], [6, 8], [9, 8], [2, 2], [5, 4]].forEach(time => {
    const s = song(); s.time = time; s.pickup = 0;
    const bar = M.barLen(s);
    M.styles(s).forEach(f => f.kinds.forEach(k => k.rhythms.forEach(r => {
      s.acc = {pat: r.pat, rate: r.rate, low: r.low, style: f.id + '/' + k.id};
      const lh = M.accompany(s), where = time.join('/') + ' ' + f.id + '/' + k.id + '/' + r.id;
      assert.ok(M.findStyle(s, s.acc), 'found again: ' + where);
      barSums(M.toMei(s, {left: lh.events})).forEach(x => assert.deepStrictEqual(x, [bar, bar], where));
      lh.events.forEach(e => (e.p || []).forEach(p => assert.ok(p >= 24 && p <= 70, where + ' ' + nm(p))));
    })));
  });
});

test('spelling follows the chord', () => {
  const s = song(); s.key = 'F'; s.notes = [{p: 69, d: 16, ch: 'D7'}, {p: 70, d: 16, ch: 'Gm'}]; s.pickup = 0;
  s.acc = {pat: '1+3+5', rate: 0, low: 43};
  const mei = M.toMei(s, {left: M.accompany(s).events});
  assert.ok(/pname="f" oct="3" accid="s"/.test(mei), 'F sharp in D7, not G flat');
  assert.ok(/pname="b" oct="[23]" accid.ges="f"/.test(mei), 'B flat from the key signature');
});

test('the right hand: notes of the chord under the melody', () => {
  const s = song(), fills = () => (M.rightHand(s) || []).map(f => f ? f.map(nm).join('+') : '-').join(' ');
  assert.strictEqual(M.rightHand(s), null);
  s.rh = {add: 1, on: 'chord'};        // the nearest note of the chord from a third below: D4 under G4 (G), C5 under E5 (C) ...
  assert.strictEqual(fills(), '- D4 - - C5 A4 G4 -');
  s.rh = {add: 1, on: 'beat'};         // every note here starts on a beat, but the upbeat has no chord yet
  assert.strictEqual(fills(), '- D4 G4 B4 C5 A4 G4 E4');
  s.rh = {add: 2, on: 'long'};         // two beats or more
  assert.strictEqual(fills(), '- - - G4+B4 G4+C5 F#4+A4 E4+G4 B3+E4');
  s.notes[3].h = [67]; s.notes[4].h = [];   // by hand: one note, and none
  assert.strictEqual(fills(), '- - - G4 - F#4+A4 E4+G4 B3+E4');
  const mei = M.toMei(s, {right: M.rightHand(s)});
  assert.ok(mei.includes('<chord xml:id="n3" dur="2"><note xml:id="n3k0" pname="g" oct="4" type="fill"/><note xml:id="n3k1" pname="d" oct="5"/><verse n="1"><syl>praise</syl></verse></chord>'));
  assert.deepStrictEqual(barSums(mei), [[2], [16], [16], [16], [16]]);
  assert.strictEqual(M.toMei(s), M.toMei(song()));   // the lead sheet does not know of it
  assert.deepStrictEqual(M.playList(s).fill.map(f => [f.t, f.d, f.ps.length]), [[10, 8, 1], [26, 8, 2], [34, 16, 2], [50, 16, 2]]);
  // the left hand stays under the lowest added note
  s.acc = {pat: '1 5 8 10', rate: 4, low: 48, end: false};
  const lh = M.accompany(s).events, on = M.onsets(lh), mon = M.onsets(s.notes), f = M.rightHand(s);
  lh.forEach((e, i) => (e.p || []).forEach(p => s.notes.forEach((n, k) => {
    if (mon[k] < on[i] + e.d && mon[k] + n.d > on[i]) assert.ok(p < (f[k] ? f[k][0] : n.p), nm(p) + ' under the right hand');
  })));
});

test('any music, bar by bar: uneven bars, chords off the beat, the spellings of the app\'s sheets', () => {
  assert.deepStrictEqual(M.chordInfo('B°7').tones.map(t => t[0]), [0, 3, 6, 9]);
  assert.deepStrictEqual(M.chordInfo('CM7').tones.map(t => t[0]), [0, 4, 7, 11]);
  assert.deepStrictEqual(M.chordInfo('C+').tones.map(t => t[0]), [0, 4, 8]);
  assert.deepStrictEqual(M.chordInfo('C add9').tones.map(t => t[0]), [0, 4, 7]);
  assert.strictEqual(M.chordInfo('B♭m7/D♭').bass, 1);
  // an upbeat of a quarter, a bar of 4/4, a bar cut in two as at a repeat (3 quarters + 1), a last bar
  const bars = [{g: 0, len: 4, beat: 4}, {g: 4, len: 16, beat: 4}, {g: 20, len: 12, beat: 4}, {g: 32, len: 4, beat: 4}, {g: 36, len: 16, beat: 4}];
  const sound = [[0, 4], [4, 18], [18, 24], [24, 36], [36, 52]];
  const chords = M.chordsOnBeat([{g: 4, ch: 'C'}, {g: 20, ch: 'F'}, {g: 32, ch: 'G7'}, {g: 36, ch: 'C'}], bars, sound, 52);
  assert.deepStrictEqual(chords.map(c => [c.ch, c.g, c.end]), [['C', 4, 20], ['F', 20, 32], ['G7', 32, 36], ['C', 36, 52]]);
  const lh = M.accompanyOn({bars, first: 4, chords, mel: [[0, 52, 72]], last: 36, base: {pat: '1+5', rate: 0, low: 36}});
  assert.deepStrictEqual(lh.events.map(e => [e.g, e.d, e.p.map(nm).join('+')]), [[4, 16, 'C2+G2'], [20, 12, 'F2+C3'], [32, 4, 'G2+D3'], [36, 16, 'C2+G2']]);
  const arp = M.accompanyOn({bars, first: 4, chords, mel: [[0, 52, 72]], last: 36, base: {pat: '1 5 8 5', rate: 2, low: 36}});
  assert.strictEqual(arp.events.filter(e => e.g >= 20 && e.g < 32).map(e => nm(e.p[0])).join(' '), 'F2 C3 F3 C3 F2 C3');   // the short bar: the pattern cut off
  assert.strictEqual(arp.events[arp.events.length - 1].p.map(nm).join('+'), 'C2+G2+C3');                                  // the last bar held
  arp.events.forEach(e => bars.forEach(b => assert.ok(e.g >= b.g + b.len || e.g + e.d <= b.g || (e.g >= b.g && e.g + e.d <= b.g + b.len), 'no note over a bar line')));
  // one bar as MEI: three quarters in 4/4, one flat
  const mei = M.barMei({fifths: -1, time: [4, 4], len: 12, shift: 0, events: [{p: [41, 46], d: 12}], id: 'x', chordAt: () => M.chordInfo('B♭/F')});
  assert.strictEqual(mei.layer, '<chord xml:id="x0" dur="2" dots="1"><note xml:id="x0k0" pname="f" oct="2"/><note xml:id="x0k1" pname="b" oct="2" accid.ges="f"/></chord>');
});

test('chords off the beat sound where they are written', () => {
  const bars = [{g: 0, len: 16, beat: 4}, {g: 16, len: 16, beat: 4}];
  const sound = [[0, 4], [4, 8], [8, 10], [10, 12], [12, 32]];
  // A♭/C on beat 3 and E♭/B♭ an eighth later both sound, each at its place
  const c1 = M.chordsOnBeat([{g: 0, ch: 'E♭'}, {g: 8, ch: 'A♭/C'}, {g: 10, ch: 'E♭/B♭'}, {g: 16, ch: 'E♭'}], bars, sound, 32);
  assert.deepStrictEqual(c1.map(c => [c.ch, c.g, c.end]), [['E♭', 0, 8], ['A♭/C', 8, 10], ['E♭/B♭', 10, 16], ['E♭', 16, 32]]);
  // closer than an eighth: the one on the beat sounds; neither on it: the first
  const c2 = M.chordsOnBeat([{g: 0, ch: 'E♭'}, {g: 7, ch: 'B♭'}, {g: 8, ch: 'A♭'}, {g: 13, ch: 'F'}, {g: 14, ch: 'G'}], bars, sound, 32);
  assert.deepStrictEqual(c2.map(c => [c.ch, c.g]), [['E♭', 0], ['A♭', 8], ['F', 13]]);
  // the left hand: the pattern changes chord on the "and" and goes on in time with the bar
  const arp = M.accompanyOn({bars, first: 0, chords: c1, mel: [[0, 32, 76]], last: 16, base: {pat: '1 5 8 5', rate: 4, low: 36}});
  assert.deepStrictEqual(arp.events.filter(e => e.g < 16).map(e => [e.g, e.d, nm(e.p[0])]),
    [[0, 4, 'Eb2'], [4, 4, 'Bb2'], [8, 2, 'C2'], [10, 2, 'Bb2'], [12, 4, 'G3']]);
  // the chorale (bass and tenor twice a bar): the bass moves on the "and" too
  const ch = M.accompanyOn({bars, first: 0, chords: c1, mel: [[0, 32, 76]], last: 16, base: {pat: '1+t', rate: 8, low: 40}});
  assert.deepStrictEqual(ch.events.filter(e => e.g < 16).map(e => [e.g, e.d]), [[0, 8], [8, 2], [10, 6]]);
});

test('written-out left hand: cut, replace, tie', () => {
  const s = song(); s.acc = {pat: '1 5 8 5', rate: 2, low: 36};
  const gen = M.accompany(s).events;
  s.left = [{p: null, d: 2}, {p: [43, 50], d: 32}, {p: [40], d: 16}, {p: [40], d: 16, tie: true}];
  assert.strictEqual(show(M.sliceEvents(s.left, 10, 20)), 'G2+D3/10');
  assert.strictEqual(M.sliceEvents(s.left, 10, 20)[0].tie, true);
  s.left = M.replaceRange(s.left, 18, 34, M.sliceEvents(gen, 18, 34));   // bar 3 from the pattern again
  assert.strictEqual(M.total(s.left), 66);
  assert.strictEqual(show(s.left), 'r/2 G2+D3/16 C2/2 G2/2 C3/2 G2/2 D2/2 A2/2 D3/2 A2/2 E2/16 E2/16');
  assert.ok(M.leftHand(s).written);
  const mei = M.toMei(s, {left: s.left});
  assert.deepStrictEqual(barSums(mei), [[2, 2], [16, 16], [16, 16], [16, 16], [16, 16]]);
  assert.ok(/<tie startid="#l10" endid="#l11"\/>/.test(mei));
  const pl = M.playList(s);
  assert.strictEqual(pl.left[pl.left.length - 1].d, 32);   // the tied note sounds once
});

test('what is played', () => {
  const s = song(); s.acc = {pat: '1 5 8 5', rate: 2, low: 36, pedal: true};
  const pl = M.playList(s);
  assert.strictEqual(pl.mel.length, 8); assert.strictEqual(pl.total, 66);
  assert.strictEqual(pl.left[0].t, 2); assert.strictEqual(pl.left[0].d, 16);   // with the pedal the first note rings through its bar
  assert.deepStrictEqual(pl.pad.map(c => c.t), [2, 18, 26, 34]);
});

test('dynamic accompaniment: 9th, walking bass, smooth voice-leading, short chords, bassRing, adaptive fills', () => {
  // 9th token (warm add9 above octave) + bassRing
  const s = song(); s.acc = {pat: '1 5 8 9 10 - 8 5', shortPat: '1 5 8 9', rate: 2, low: 38, bassRing: true};
  const lh = M.accompany(s);
  assert.ok(lh.events[1].ring > lh.events[1].d, 'beat-1 bass rings under the arpeggio');
  // In bar 2 (G major), 9th above G3 (55) is A3 (57)
  assert.strictEqual(nm(lh.events[4].p[0]), 'A3', '9th of G is A3');
  // Walking bass: G -> C steps through B; C -> D steps through E
  const sw = song(); sw.acc = {pat: '1 5 8 w', shortPat: '1 w', rate: 4, low: 38};
  const wlh = M.accompany(sw);
  assert.strictEqual(nm(wlh.events[4].p[0]), 'B2', 'G -> C walks through B2');
  // Adaptive: calm when melody moves (bar 1 has 3 notes), blooms into fill when melody holds (bar 3 is a whole note)
  const sa = song();
  sa.acc = {pat: '1 - - - 5 - 8 -', fillPat: '1 5 8 9 10 - 8 5', shortPat: '1 5 8 5', rate: 2, low: 38, adaptive: true, bassRing: true};
  const alh = M.accompany(sa);
  const bar1 = alh.events.filter((e, i) => { const t = M.onsets(alh.events)[i]; return t >= 2 && t < 18; });
  const bar3 = alh.events.filter((e, i) => { const t = M.onsets(alh.events)[i]; return t >= 34 && t < 50; });
  assert.ok(bar1.length < bar3.length, 'adaptive plays fewer notes under moving melody (' + bar1.length + ') than under held whole note (' + bar3.length + ')');
  // Adaptive blooms from where the melody holds: bar 2 is C (beats 1-2) and D (3-4), one half note each: too short;
  // a bar of quarters then a half note blooms from beat 3 with the late fill, the calm bass held before it
  const sl = song(); sl.notes = [{p: 62, d: 2}, {p: 67, d: 4, ch: 'G'}, {p: 71, d: 4}, {p: 74, d: 8}, {p: 72, d: 16, ch: 'C'}, {p: 71, d: 16}];
  sl.acc = {pat: '1 - - - 5 - 8 -', fillPat: '1 5 8 9 10 - 8 5', latePat: '5 8 10 8', rate: 2, low: 40, adaptive: true};
  const ll = M.accompany(sl).events, lon = M.onsets(ll);
  assert.strictEqual(show(ll.filter((e, i) => lon[i] >= 2 && lon[i] < 18)), 'G2/8 D3/2 G3/2 B3/2 G3/2', 'calm to beat 3, then the late fill');
  // Chorale: the left hand is the bass and one tenor note under the right hand, the chord's third or fifth
  const sc = song(); sc.acc = {pat: '1+t', rate: 0, low: 40};
  const clh = M.accompany(sc).events;
  assert.ok(clh.filter((e) => e.p).every((e) => e.p.length === 2), 'bass and tenor: ' + show(clh));
  assert.strictEqual(show(clh.slice(1, 2)), 'G2+B3/16', 'G: the tenor is the third');
  // and walks like a hymnal's lower voices: a bass leaping a third takes the note of the key between on the last beat
  const sp = song(); sp.notes = [{p: 62, d: 2}, {p: 71, d: 16, ch: 'G'}, {p: 72, d: 16, ch: 'Em'}, {p: 67, d: 16, ch: 'G'}];
  sp.acc = {pat: '1+t', rate: 0, low: 40, passing: true};
  const pl2 = show(M.accompany(sp).events);
  assert.strictEqual(pl2, 'r/2 G2+D3/12 F#2+D3/4 E2+G3/12 F#2+G3/4 G2+B3/16', 'G to Em and back: the bass walks G F# E F# G');
  // More walking (passing: 2): halfway through a bar-long chord the bass goes to another note of it, towards the next
  // bass, and walks on from there: G B | C, and a fourth in two steps; never to a note a leap away from the next bass
  const sm = song(); sm.key = 'G'; sm.notes = [{p: 71, d: 4, ch: 'G'}, {p: 74, d: 4}, {p: 71, d: 4}, {p: 67, d: 4}, {p: 72, d: 16, ch: 'C'},
    {p: 69, d: 16, ch: 'Am'}, {p: 67, d: 16, ch: 'D'}, {p: 67, d: 16, ch: 'G'}];
  sm.pickup = 0; sm.acc = {pat: '1+t', rate: 0, low: 40, passing: 2};
  const mb = M.accompany(sm).events.map((e) => e.p[0]), ml = mb.map(nm);
  assert.deepStrictEqual(ml.slice(0, 3), ['G2', 'B2', 'C3'], 'G B | C: ' + ml);
  assert.ok(mb.every((p, i) => i === 0 || Math.abs(p - mb[i - 1]) <= 7), 'no leap wider than a fifth: ' + ml);
  // a chord of two beats moves halfway too, but only while the melody holds one note through it (a held "throne")
  const sh = song(); sh.pickup = 0; sh.notes = [{p: 71, d: 8, ch: 'G'}, {p: 72, d: 4, ch: 'C'}, {p: 72, d: 4}, {p: 67, d: 16, ch: 'G'}];
  sh.acc = {pat: '1+t', rate: 0, low: 40, passing: 2};
  const hb = M.accompany(sh).events.map((e) => nm(e.p[0]));
  assert.deepStrictEqual(hb.slice(0, 3), ['G2', 'B2', 'C3'], 'the held G walks G B C, the moving C does not: ' + hb);
});

test('Adaptive (Flowing): figures picked from a few, a beat before the bass, takes', () => {
  // 16 bars of 4/4: chords of two beats and of a bar, a melody of quarters, a half note and held notes
  const bars = [], chords = [], mel = [], names = ['G', 'C', 'D', 'Em', 'Am', 'D7'];
  for (let b = 0; b < 16; b++) bars.push({g: b * 16, len: 16, beat: 4});
  let g = 0, k = 0;
  while (g < 256) {
    const len = [8, 16, 8, 8, 16][k % 5]; chords.push({g, end: Math.min(256, g + len), info: M.chordInfo(names[k % names.length])}); g += len; k++;
  }
  const pitches = [71, 74, 72, 69, 67, 71, 72, 74];
  for (let q = 0, t = 0; t < 256; q++) { const d = q % 4 === 3 ? 8 : q % 7 === 5 ? 16 : 4; mel.push([t, Math.min(256, t + d), pitches[q % 8]]); t += d; }
  const rh = M.styles({time: [4, 4]}).find((f) => f.id === 'dynamic').kinds.find((x) => x.id === 'adaptive').rhythms[0];
  const run = (seed) => M.accompanyOn({bars, first: 0, chords, mel, last: 240, base: Object.assign({}, rh, {seed})}).events;
  const text = (ev) => show(ev);
  assert.strictEqual(text(run(0)), text(run(0)), 'the same take plays the same notes');
  assert.notStrictEqual(text(run(0)), text(run(1)), 'another take plays other notes');
  assert.notStrictEqual(text(run(1)), text(run(2)), 'and another');
  for (const seed of [0, 1, 2, 3, 4, 5]) {
    const ev = run(seed).filter((e) => e.p);
    ev.forEach((e, i) => {   // never an eighth, then a leap down of a fifth or more
      const nx = ev[i + 1];
      if (nx && nx.g - e.g <= 2) assert.ok(Math.min(...nx.p) > Math.max(...e.p) - 7, 'take ' + seed + ' at ' + e.g + ': ' + show([e, nx]));
    });
    assert.ok(ev.some((e) => e.p.length > 1 && e.g < 240), 'take ' + seed + ' presses two notes together now and then');
  }
  // in 6/8 and 9/8 a short chord is the bass alone: no fifth in eighths before the next bass
  const c68 = M.styles({time: [6, 8]}).find((f) => f.id === 'dynamic').kinds.find((x) => x.id === 'adaptive').rhythms[0];
  const lh68 = M.accompanyOn({bars: [{g: 0, len: 12, beat: 6}, {g: 12, len: 12, beat: 6}], first: 0,
    chords: [{g: 0, end: 6, info: M.chordInfo('G')}, {g: 6, end: 12, info: M.chordInfo('C')}, {g: 12, end: 24, info: M.chordInfo('G')}],
    mel: [[0, 6, 71], [6, 12, 72], [12, 24, 71]], last: 12, base: c68}).events.filter((e) => e.p);
  assert.deepStrictEqual(lh68.slice(0, 2).map((e) => e.p.length), [1, 1], 'a short chord in 6/8: the bass alone');
  assert.strictEqual(lh68[0].d, 6, '... held for the beat');
  // Smart chord pedal rings inner notes, fast-notated sheets relax to quarters, slash-chord 9th never produces a tritone
  const ev0 = run(0).filter((e) => e.p);
  assert.ok(ev0.some((e) => e.ring && e.ring > e.d && e.g % 16 !== 0), 'smart chord pedal sustains non-downbeat left-hand notes');
  assert.ok(ev0.every((e) => e.feather), 'Flowing marks events for feathered upper-note & pause dynamics');
  const fastEv = M.accompanyOn({bars, first: 0, chords, mel, last: 240, base: rh, bpm: 200}).events.filter((e) => e.p && e.g < 240);
  assert.ok(fastEv.every((e) => e.d >= 4), 'at ♩=200 Flowing relaxes to quarter-note/half-bar pacing');
  const slashV = M.voicing(M.chordInfo('C/E'), 40, [[{toks: ['8', '9']}]]);
  assert.strictEqual(slashV[9][0], slashV[8][0], 'slash chord C/E falls back to octave instead of F# tritone');
  // When looping (end: false), the last bar keeps flowing continuously instead of a closing strike-and-hold
  const loopEv = M.accompanyOn({bars, first: 0, chords, mel, last: 240, base: Object.assign({}, rh, {end: false})}).events.filter((e) => e.p && e.g >= 240);
  assert.ok(loopEv.length >= 3, 'looping last bar keeps moving into the next stanza: ' + show(loopEv));
});

test('guitar: open shapes, strums down and up, phrase-shuffled picking, plucked chords, let-ring, D alternating bass, fast half-time', () => {
  const fr = (c) => M.guitarShape(M.chordInfo(c)).map((p, i) => p == null ? 'x' : p - [40, 45, 50, 55, 59, 64][i]).join('');
  assert.deepStrictEqual(['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'G/B', 'D/F#', 'B7'].map(fr),
    ['x32010', '320003', 'xx0232', 'x02220', '022100', 'x02210', '022000', 'xx0231', 'x20003', '200232', 'x21202']);
  const st = M.styles({time: [4, 4]}).find((f) => f.id === 'guitar');
  assert.deepStrictEqual(st.kinds.map((k) => k.id), ['folk', 'ballad', 'backbeat', 'country', 'pick']);
  assert.deepStrictEqual(st.kinds.filter((k) => !k.pick).map((k) => k.id), ['folk', 'ballad', 'backbeat', 'country']);
  assert.deepStrictEqual(st.kinds.filter((k) => k.pick).map((k) => k.id), ['pick']);
  const g = (kind, chord = 'G', bpm = 100, seed = 0) => {
    const r = Object.assign({}, st.kinds.find((k) => k.id === kind).rhythms[0], seed ? {seed} : {});
    return M.accompanyOn({bars: [{g: 0, len: 16, beat: 4}, {g: 16, len: 16, beat: 4}], first: 0,
      chords: [{g: 0, end: 32, info: M.chordInfo(chord)}], mel: [[0, 32, 71]], last: 16, base: r, bpm}).events;
  };
  const folkR = st.kinds.find((k) => k.id === 'folk').rhythms[0];
  const balladR = st.kinds.find((k) => k.id === 'ballad').rhythms[0];
  assert.strictEqual(folkR.moods.length, 6, 'dynamic Folk strum weaves 6 acoustic folk moods');
  assert.ok(balladR.moods.length === 1 && balladR.moods[0].steady, 'the Ballad strum keeps to one steady strum');
  const folk = g('folk');
  assert.ok(folk.every((e) => e.inst === 'guitar' && e.strumDyn), 'dynamic Folk strum marks acoustic strum dynamics');
  assert.strictEqual(show(folk.slice(-1)), 'G2+B2+D3+G3+B3+G4/16', 'folk last bar: full open strum');
  const pickR = st.kinds.find((k) => k.id === 'pick').rhythms[0];
  assert.strictEqual(pickR.moods.length, 8, 'unified Fingerpicking weaves all 8 picking, ballad, harp and plucked-chord moods');
  // Phrase-shuffled picking, folk strum & ballad strum: deterministic per seed, different across takes
  const bars8 = [], ch8 = [], mel8 = [];
  for (let b = 0; b < 8; b++) {
    bars8.push({g: b * 16, len: 16, beat: 4});
    ch8.push({g: b * 16, end: (b + 1) * 16, info: M.chordInfo(['G', 'D', 'Em', 'C'][b % 4])});
    mel8.push([b * 16, b * 16 + 8, 71], [b * 16 + 8, (b + 1) * 16, 74]);
  }
  const runGuitar = (r, seed, bpm = 100) => M.accompanyOn({bars: bars8, first: 0, chords: ch8, mel: mel8, last: 112,
    base: Object.assign({}, r, {seed}), bpm}).events;
  const runPick = (seed, bpm = 100) => runGuitar(pickR, seed, bpm);
  assert.strictEqual(show(runGuitar(folkR, 0)), show(runGuitar(folkR, 0)), 'folk strum: same seed plays the same arrangement');
  assert.notStrictEqual(show(runGuitar(folkR, 0)), show(runGuitar(folkR, 1)), 'folk strum: another seed shuffles phrases');
  assert.strictEqual(show(runGuitar(balladR, 0)), show(runGuitar(balladR, 0)), 'ballad strum: same seed plays the same arrangement');
  assert.notStrictEqual(show(runGuitar(balladR, 0)), show(runGuitar(balladR, 1)), 'ballad strum: another seed shuffles phrases');
  const folkTakes = [0, 1, 2, 3, 4].flatMap((sd) => runGuitar(folkR, sd).filter((e) => e.p && e.g < 112));
  assert.ok(folkTakes.some((e) => e.stroke === 'D') && folkTakes.some((e) => e.stroke === 'd') && folkTakes.some((e) => e.stroke === 'U'), 'folk strum uses differentiated D, d, U strokes');
  assert.ok(folkTakes.some((e) => e.pluck && e.thumb && e.rings && e.rings[0] > e.d), 'folk bass-strum/hybrid lets plucked bass ring under treble strums');
  const balladEv = runGuitar(balladR, 0).filter((e) => e.p && e.g < 112);
  assert.ok(balladEv.every((e) => e.softStrum), 'ballad strum applies soft lyrical dynamics');
  assert.ok(balladEv.some((e) => e.stroke === 'D' && e.roll >= 0.020), 'ballad down-strums use lush slow rolls');
  const strums = (r, sd = 0) => M.leftDyn(runGuitar(r, sd).filter((e) => e.p).map((e) => ({e, pos: e.g % 16})), {nominal: 16, beat: 4}).filter((l) => l.length > 2).map((l) => l.map((x) => x.off));
  const late = Math.max(...strums(balladR).map((o) => Math.max(...o))), early = Math.min(...strums(balladR).map((o) => Math.min(...o))), slow = Math.max(...strums(balladR).map((o) => Math.max(...o) - Math.min(...o)));
  assert.ok(late <= 0.0251 && early >= -0.056 && early < -0.03 && slow > 0.06, 'a ballad strum is slow but complete on the beat: from ' + early + ' to ' + late + ' s, ' + slow);
  for (const sd of [0, 1, 2, 3, 4]) strums(folkR, sd).forEach((o) => assert.ok(Math.max(...o) <= 0.0251 && Math.min(...o) >= -0.056, 'a folk strum is complete on the beat too: ' + o));
  const backbeat = strums(st.kinds.find((k) => k.id === 'backbeat').rhythms[0]);
  assert.ok(backbeat.length && backbeat.every((o) => Math.min(...o) >= 0), 'the Backbeat strum starts on the beat, as recorded');
  // steady: a stroke on every beat while the tune moves, a chord off the beat does not shift them, upstrokes only at a held note
  const steady = (time, chords, mel, len, beat, bpm = 100) => M.accompanyOn({bars: [0, 1, 2].map((b) => ({g: b * len, len, beat})), first: 0, chords: chords.map(([g, end, c]) => ({g, end, info: M.chordInfo(c)})), mel, last: 2 * len, bpm,
    base: Object.assign({style: 'guitar/ballad'}, M.styles({time}).find((f) => f.id === 'guitar').kinds.find((k) => k.id === 'ballad').rhythms[0])}).events.filter((e) => e.p && e.g < len).map((e) => e.g + e.stroke).join(' ');
  const moving = (len) => Array.from({length: 3 * len / 4}, (x, i) => [i * 4, i * 4 + 4, 71 + i % 3]);
  assert.strictEqual(steady([4, 4], [[0, 48, 'G']], moving(16), 16, 4), '0D 4d 8d 12d');
  assert.strictEqual(steady([4, 4], [[0, 6, 'G'], [6, 48, 'C']], moving(16), 16, 4), '0D 4d 6D 12d', 'a chord on the "and" of 2');
  assert.strictEqual(steady([3, 4], [[0, 36, 'G']], moving(12), 12, 4), '0D 4d 8d');
  // a ballad is slow: from 140 every other beat
  assert.strictEqual(steady([4, 4], [[0, 48, 'G']], moving(16), 16, 4, 109), '0D 4d 8d 12d');
  // between 110 and 140: strums and picked strings in turn, two strums in a bar at most (three where the tune holds)
  const mixed = (mel, seed = 0) => { const ev = M.accompanyOn({bars: Array.from({length: 9}, (x, b) => ({g: b * 16, len: 16, beat: 4})), first: 0, chords: [{g: 0, end: 32, info: M.chordInfo('G')}, {g: 32, end: 144, info: M.chordInfo('C')}], mel, last: 128, bpm: 128, base: Object.assign({style: 'guitar/ballad'}, balladR, {seed})}).events.filter((e) => e.p);
    return Array.from({length: 8}, (x, b) => ev.filter((e) => e.g >= b * 16 && e.g < b * 16 + 16).map((e) => e.g % 16 + (e.pluck ? 'p' : 's')).join(' ')); };
  assert.deepStrictEqual(mixed(moving(48)), ['0s 8s', '0p 8p 12p', '0s 8s', '0p 4p 8p 12p', '0s 8s', '0p 8p 12p', '0s 8s', '0p 4p 8p 12p']);
  const heldMel = Array.from({length: 9}, (x, b) => [b * 16, b * 16 + 16, 71]), held = [0, 1, 2, 3].flatMap((sd) => mixed(heldMel, sd));
  assert.ok(held.some((t) => /14p$/.test(t)) && held.some((t) => /12p$/.test(t)) && held.every((t) => t.split('s').length <= 4), 'held notes: ' + held);
  assert.notDeepStrictEqual(mixed(moving(48), 1), mixed(moving(48), 0), 'Shuffle: the turn starts at another bar');
  assert.strictEqual(steady([4, 4], [[0, 48, 'G']], moving(16), 16, 4, 140), '0D 8d');
  assert.strictEqual(steady([4, 4], [[0, 48, 'G']], moving(16), 16, 4, 152), '0D 8d');
  assert.strictEqual(steady([3, 4], [[0, 36, 'G']], moving(12), 12, 4, 158), '0D 8d');
  assert.strictEqual(steady([6, 8], [[0, 36, 'G']], moving(12), 12, 6), '0D 4U 6d 10U');
  assert.ok(/^0D .*14U$/.test(steady([4, 4], [[0, 48, 'G']], [[0, 16, 71], [16, 48, 72]], 16, 4)), 'a held note: an upstroke leads on');
  const fastFolk = runGuitar(folkR, 0, 200).filter((e) => e.p && e.g < 112);
  assert.ok(fastFolk.every((e) => e.d >= 4), 'at ♩=200 folk strum relaxes to quarter-feel pacing');
  const fastBallad = runGuitar(balladR, 0, 200).filter((e) => e.p && e.g < 112);
  assert.ok(fastBallad.every((e) => e.d >= 4), 'at ♩=200 ballad strum relaxes to quarter-feel pacing');
  // "Quarters": the same relaxed strums by choice, for a sheet in long notes that is not that fast
  ['folk', 'ballad'].forEach((id) => {
    const rh = M.styles({time: [4, 4]}).find((f) => f.id === 'guitar').kinds.find((k) => k.id === id).rhythms;
    assert.deepStrictEqual(rh.map((r) => r.id + ' ' + r.name + ' ' + r.rate), ['8 Eighths 2', '4 Quarters 4'], id + ': two speeds of strum');
    const at = (r, bpm) => M.accompany({key: 'G', mode: 'major', time: [4, 4], tempo: bpm, notes: [{p: 67, d: 16, ch: 'G'}, {p: 67, d: 8, ch: 'C'}, {p: 67, d: 8, ch: 'D'}, {p: 67, d: 16, ch: 'G'}, {p: 67, d: 16}], acc: Object.assign({style: 'guitar/' + id}, r)}).events.filter((e) => e.p);
    assert.ok(at(rh[0], 100).some((e) => e.d < 4), id + ': eighths at 100');
    assert.ok(at(rh[1], 150).every((e) => e.d >= 4), id + ': no stroke shorter than a quarter at 150');
    assert.strictEqual(show(at(rh[1], 200)), show(at(rh[0], 200)), id + ': the strums a fast sheet gets by itself');
  });
  assert.ok(M.styles({time: [6, 8]}).find((f) => f.id === 'guitar').kinds.every((k) => k.rhythms.length === 1), '6/8 keeps its one strum');
  assert.strictEqual(show(runPick(0)), show(runPick(0)), 'same seed plays the same picking');
  assert.notStrictEqual(show(runPick(0)), show(runPick(1)), 'another seed shuffles phrases');
  assert.notStrictEqual(show(runPick(1)), show(runPick(2)), 'and another');
  const p0 = runPick(0).filter((e) => e.p && e.g < 112);
  assert.ok(p0.every((e) => e.pluck && e.rings && e.rings.length === e.p.length), 'every picked event rings naturally per string');
  assert.ok(p0.some((e) => e.rings[0] > e.d), 'picked strings ring past their grid step');
  // Across several takes, both 4-string simultaneous plucked chords and 1-string fingerpicking appear
  const allTakes = [0, 1, 2, 3, 4, 5].flatMap((sd) => runPick(sd).filter((e) => e.p && e.g < 112));
  assert.ok(allTakes.some((e) => e.p.length === 4), 'plucked-chord phrases pluck 4 strings simultaneously');
  assert.ok(allTakes.some((e) => e.p.length === 1), 'fingerpicking/arpeggio phrases pick individual strings');
  // 4-string D chord (xx0232): alternating thumb A drops to open A2 (45) instead of duplicating the G string (A3 = 57)
  const dVoicing = M.voicing(M.chordInfo('D'), 40, [[{toks: ['T', 'A', 'g', 'b', 'e']}]]);
  assert.deepStrictEqual([dVoicing.T[0], dVoicing.A[0], dVoicing.g[0]], [50, 45, 57], 'D chord: thumb D3, open-A2 alternating bass, G string A3');
  // Fast-notated sheet (♩=200 in 4/4, e.g. NS151): auto half-time paces picking in quarter notes instead of 150ms eighths
  const fastPick = runPick(0, 200).filter((e) => e.p && e.g < 112);
  assert.ok(fastPick.every((e) => e.d >= 4), 'at ♩=200 picking steps in quarters or longer: ' + show(fastPick.slice(0, 8)));
  assert.ok(folkTakes.some((e) => e.mute && e.softMute), 'folk pocket mood includes soft palm-damped brush k');
  assert.strictEqual(show(g('country').slice(0, 4)), 'G2/4 G2+B2+D3+G3+B3+G4/2 D3+G3+B3+G4/2 B2/4', 'boom-chick: bass, strum, up, the other bass');
  assert.strictEqual(show(g('pick').slice(-1)), 'G2+B2+D3+G3+B3+G4/16', 'the last bar: one strum');
});

test('guitar with a capo: open shapes above the capo, honoring slash basses cleanly', () => {
  const fr = (c, capo) => M.guitarShape(M.chordInfo(c), capo).map((p, i) => p == null ? 'x' : p - [40, 45, 50, 55, 59, 64][i] - capo).join('');
  // E with capo 4: C shape (x32010) above fret 4; E/G# with capo 4 keeps the slash bass as C/E (032010) above fret 4
  assert.deepStrictEqual([['E', 4], ['B', 4], ['Ab', 1], ['E/G#', 4], ['C', 0], ['Am/G', 0], ['F/G', 0], ['Dm/C', 0]].map(([c, k]) => fr(c, k)),
    ['x32010', '320003', '320003', '032010', 'x32010', '3x2210', '3x3211', 'x3x231']);
  assert.strictEqual(M.guitarShape(M.chordInfo('E'), 4)[1], 52, 'the C shape four frets higher: C3 on the A string sounds E3');
  assert.strictEqual(M.guitarShape(M.chordInfo('E/G#'), 4)[0], 44, 'E/G# capo 4: open E string at fret 4 sounds G#2');
});

// a triplet: three notes in the time of two, whole sixteenths on the grid, a real tuplet in the MEI, even in playback
function tripSong() {
  const s = song();
  s.notes.splice(4, 1, {p: 76, d: 6, w: ['to'], ch: 'C', tp: true}, {p: 77, d: 1, w: ['my']}, {p: 76, d: 1, w: ['sake']});
  return s;
}
test('triplet: the lengths are fixed up, an invalid one is dropped', () => {
  const s = tripSong(); M.fixTriplets(s.notes);
  assert.deepStrictEqual(s.notes.slice(4, 7).map(n => n.d), [3, 2, 3]);
  assert.strictEqual(M.total(s.notes), M.total(song().notes), 'the bar is still whole');
  const bad = tripSong(); bad.notes[5].d = 4; bad.notes[6].d = 7; M.fixTriplets(bad.notes);   // 3+4+... no longer 4, 8 or 16
  assert.ok(!bad.notes[4].tp, 'tp is dropped when the sum is no triplet');
  assert.deepStrictEqual(M.tripSplit(4), [1, 2, 1]); assert.deepStrictEqual(M.tripSplit(16), [5, 6, 5]);
});
test('triplet: the MEI writes a tuplet of quarters and the bars add up', () => {
  const s = tripSong(); M.fixTriplets(s.notes);
  const mei = M.toMei(s);
  assert.ok(/<tuplet num="3" numbase="2"[^>]*>(<note[^>]*dur="4"[^>]*>(<verse.*?<\/verse>)?<\/note>){3}<\/tuplet>/.test(mei.replace(/\n/g, '')), 'three quarters in a tuplet');
  assert.deepStrictEqual(barSums(mei)[2].length, 1);
  const eighths = tripSong(); eighths.notes.splice(4, 3, {p: 76, d: 2, tp: true, w: ['a']}, {p: 77, d: 1, w: ['b']}, {p: 76, d: 1, w: ['c']}, {p: 74, d: 4, w: ['d']}); M.fixTriplets(eighths.notes);
  assert.ok(/<tuplet[^>]*><beam>(<note[^>]*dur="8"[^>]*>(<verse.*?<\/verse>)?<\/note>){3}<\/beam><\/tuplet>/.test(M.toMei(eighths).replace(/\n/g, '')), 'eighth triplet beamed inside the tuplet');
});
test('triplet: played evenly', () => {
  const s = tripSong(); M.fixTriplets(s.notes);
  const mel = M.playList(s).mel, g = mel.filter(m => m.i >= 4 && m.i <= 6);
  assert.ok(Math.abs(g[1].t - g[0].t - 8 / 3) < 1e-9 && Math.abs(g[0].d - 8 / 3) < 1e-9 && Math.abs(g[2].t + g[2].d - g[0].t - 8) < 1e-9);
  assert.strictEqual(mel.find(m => m.i === 7).t, M.onsets(s.notes)[7], 'what follows is on the grid');
});

test('playList: the dynamics of the viewer (melodyVel, leftDyn)', () => {
  const s = song(); s.acc = {pat: '1 5 8 5', rate: 2, low: 48};
  const pl = M.playList(s);
  assert.strictEqual(pl.mel[0].vel, 103, 'the upbeat counts from its first note: a downbeat');
  assert.deepStrictEqual(pl.mel.slice(1, 4).map(m => m.vel), [103, 98, 98], 'beat 1, then the beats');
  assert.ok(pl.left.length && pl.left.every(l => l.notes.length && l.notes.every(x => x.vel >= 34 && x.vel <= 86 && x.dur > 0)), 'every left-hand note has its velocity');
  const bar2 = pl.left.filter(l => l.t === 2);
  assert.ok(bar2.length && bar2[0].notes[0].vel >= 72, 'a bar starts grounded');
  assert.strictEqual(M.melodyVel(0, 4, 4, 1), 103); assert.strictEqual(M.melodyVel(2, 2, 4, 2), 84);
  assert.deepStrictEqual([0, 1, 2].map(i => M.fillVel(100, 3, i)), [58, 61, 64]);
  assert.ok(!M.playList(song()).guitar && M.playList(Object.assign(song(), {acc: {pat: 'D', rate: 2, style: 'guitar/folk'}})).guitar, 'a guitar sheet plays its melody on the guitar');
});

test('Backbeat strum: two bars in turn, the slap, the next chord early, never relaxed, 4/4 only', () => {
  const kind = (time) => M.styles({time}).find((f) => f.id === 'guitar').kinds.find((k) => k.id === 'backbeat');
  assert.ok(kind([4, 4]) && !kind([3, 4]) && !kind([6, 8]) && !kind([2, 4]), 'in 4/4 only');
  const acc = Object.assign({style: 'guitar/backbeat'}, kind([4, 4]).rhythms[0]);
  const run = (chords, base = acc, first = 0, bpm = 180) => {
    const bars = [0, 16, 32, 48, 64].map((g) => ({g, len: 16, beat: 4, fifths: 1}));
    const spans = chords.map(([g, c], i) => ({g, info: M.chordInfo(c), end: i + 1 < chords.length ? chords[i + 1][0] : 80}));
    return M.accompanyOn({bars, first, chords: spans, mel: bars.map((b) => [b.g, b.g + 16, 67]), last: 64, base, bpm}).events;
  };
  const strokes = (ev, bar) => ev.filter((e) => e.p && e.g >= bar * 16 && e.g < bar * 16 + 16).map((e) => (e.g - bar * 16) / 2 + e.stroke).join(' ');
  const has = (e, c) => { const t = M.chordInfo(c); return e.p.every((p) => t.tones.some((x) => (t.root + x[0]) % 12 === p % 12)); };
  const four = [[0, 'G'], [16, 'Em'], [32, 'C'], [48, 'D'], [64, 'G']], ev = run(four), at = (g) => ev.find((e) => e.g === g);
  assert.deepStrictEqual([0, 1, 2, 3].map((b) => strokes(ev, b)), ['0D 3U 4K 5U 6D 7U', '1U 3U 4K 5U 6d 7U', '0D 3U 4K 5U 6D 7U', '1U 3U 4K 5U 6d 7U'], 'eighths at 180, two bars in turn');
  assert.ok([8, 24, 40, 56].every((g) => at(g).mute), 'the slap is muted');
  assert.ok(has(at(14), 'Em') && has(at(30), 'C') && has(at(46), 'D') && has(at(62), 'G'), 'the last upstroke is on the next chord');
  assert.ok(!has(at(14), 'G') && has(at(12), 'G'), 'and the one before it is not');
  assert.ok(at(14).ring === 4 && !at(16).p && !at(30).ring, 'it rings over a beat 1 without a stroke');
  assert.strictEqual(ev.filter((e) => e.g >= 64).length, 1, 'the last bar is one strum');
  const held = run([[0, 'G'], [64, 'G']]), mid = run([[0, 'G'], [8, 'D'], [16, 'G'], [64, 'G']]);
  assert.deepStrictEqual([0, 1, 2, 3].map((b) => strokes(held, b)), [0, 1, 2, 3].map((b) => strokes(ev, b)), 'the same with one chord throughout');
  assert.strictEqual(strokes(mid, 0), '0D 3U 4K 5U 6D 7U', 'a chord in the middle of a bar does not start it again');
  assert.ok(has(mid.find((e) => e.g === 6), 'D'), 'and comes early too');
  const saved = {pat: acc.pat, rate: 2, low: 40, style: 'guitar/backbeat'};
  assert.deepStrictEqual(run(four, saved).map((e) => [e.g, e.d, e.p]), ev.map((e) => [e.g, e.d, e.p]), 'a saved pattern knows it by its style');
  assert.strictEqual(strokes(run(four, acc, 16), 1), '0D 3U 4K 5U 6D 7U', 'after an upbeat the figure starts at its first bar');
  const slow = run(four, acc, 0, 90), first = slow.filter((e) => e.p && e.g < 32);
  assert.strictEqual(first.map((e) => e.g + e.stroke).join(' '), '0D 3U 4K 5U 6D 7U 9U 11U 12K 13U 14d 15U 16D 19U 20K 21U 22D 23U 25U 27U 28K 29U 30d 31U', 'a slow sheet: the whole figure in one bar, slaps on 2 and 4');
  assert.ok(has(slow.find((e) => e.g === 15), 'Em') && has(slow.find((e) => e.g === 14), 'G') && slow.find((e) => e.g === 7).d === 2, 'the next chord a sixteenth early, no stroke on beat 3');
  assert.deepStrictEqual(run(four, acc, 0, 120).map((e) => e.g), ev.map((e) => e.g), 'at 120 still in eighths');
  const s = {title: 'x', key: 'G', mode: 'major', time: [4, 4], tempo: 180, pickup: 0, acc: saved, notes: four.map(([, c]) => ({p: 67, d: 16, ch: c}))};
  const vel = (g) => Math.max(...M.playList(s).left.find((l) => l.t === g).notes.map((n) => n.vel));
  assert.ok(vel(22) > vel(26) && Math.abs(vel(22) - vel(28)) <= 4, 'upstrokes as strong as downstrokes, softer after the slap: ' + [22, 26, 28].map(vel));
});

test('playList: right-hand fill on a tied note at a chord change gets vels and roll', () => {
  const s = {
    title: 'Tied fill', key: 'C', mode: 'minor', time: [4, 4], tempo: 108, pickup: 0,
    rh: {add: 1, on: 'chord'},
    acc: {pat: '1 - - 5 - - c -', rate: 2, low: 40, feather: true, style: 'dynamic/adaptive'},
    notes: [
      {p: 67, d: 12, ch: 'G7'},
      {p: 62, d: 4},
      {p: 62, d: 4, tie: true, ch: 'Bb'},
      {p: 65, d: 12},
    ]
  };
  const pl = M.playList(s);
  assert.strictEqual(pl.fill.length, 2, 'fill at both chords, including the tied note');
  const tiedFill = pl.fill.find(f => f.i === 2);
  assert.ok(tiedFill && Array.isArray(tiedFill.vels) && tiedFill.vels.length === tiedFill.ps.length, 'tied fill has vels');
  assert.ok(tiedFill.vels.every(v => Number.isFinite(v) && v > 0), 'tied fill velocities are valid');
  assert.strictEqual(tiedFill.roll, 0.012, 'tied fill keeps feather roll');
});

// the app's Verovio takes it all
const vfile = path.join(__dirname, '../../app/src/main/assets/viewer/verovio-toolkit-wasm.js');
if (!fs.existsSync(vfile)) { console.log(count + ' tests passed (Verovio not found: its test is left out)'); return; }
const verovio = require(vfile);
(function ready() {
  let tk; try { tk = new verovio.toolkit(); } catch (e) { setTimeout(ready, 100); return; }
  test('Verovio reads the lead sheet and both staves', () => {
    const s = song();
    assert.ok(tk.loadData(M.toMei(s)));
    M.styles(s).forEach(f => f.kinds.forEach(k => k.rhythms.forEach(r => {
      s.acc = {pat: r.pat, rate: r.rate, low: r.low, pedal: true};
      const lh = M.accompany(s);
      assert.ok(tk.loadData(M.toMei(s, {left: lh.events, pedal: true, countLine: true, marks: [{t: 18, text: 'here'}]})), f.id + '/' + k.id);
      const svg = tk.renderToSVG(1);
      assert.ok(svg.includes('id="l1"') && svg.includes('con pedale'));
    })));
  });
  test('Verovio reads a triplet, with both staves', () => {
    const s = tripSong(); M.fixTriplets(s.notes);
    s.acc = {pat: '1 5 8 5', rate: 2, low: 48};
    assert.ok(tk.loadData(M.toMei(s)));
    assert.ok(tk.loadData(M.toMei(s, {left: M.accompany(s).events})));
    assert.ok(tk.renderToSVG(1).includes('class="tuplet'), 'the 3 is drawn');
  });
  test('voice2 emits layer 2 only in non-rest measures and works with accompaniment', () => {
    const s = song();
    // 1 bar of rest (pickup 2 + bar 1 = 18), then a low response in bar 2
    s.voice2 = [{p: null, d: 18, hide: true}, {p: 58, d: 4, w: ['(echo)']}, {p: 56, d: 4, w: ['back']}, {p: null, d: 8, hide: true}];
    s.rh = {add: 1, on: 'all'};
    s.acc = {pat: '1 5 8 5', rate: 2, low: 48};
    const rh = M.rightHand(s), lh = M.accompany(s);
    assert.ok(rh && rh[1] && rh[1].length === 1, 'bar 1 still gets right-hand fill');
    const mei = M.toMei(s, {left: lh.events, right: rh});
    assert.strictEqual(mei.split('<layer n="2">').length, 2, 'only one measure has layer 2');
    assert.ok(mei.includes('<space ') && mei.includes('id="v1"') && mei.includes('<verse n="2"><syl>(echo)</syl></verse>'), 'hidden rest emits space, v-prefixed ids and verse 2');
    assert.strictEqual(M.playList(s).v2.length, 2, 'playList includes voice2');
    const r = M.replaceRange(s.voice2, 14, 18, [{p: 60, d: 4, w: ['hi']}]);
    assert.deepStrictEqual(r[2], {p: 58, d: 4, w: ['(echo)']}, 'replaceRange preserves voice2 lyrics and scalar pitch');
    assert.strictEqual(r[0].hide, true, 'replaceRange preserves hidden rests');
    assert.ok(tk.loadData(mei), 'Verovio loads voice2 + Both hands');
    const svg = tk.renderToSVG(1);
    assert.ok(svg.includes('id="v1"') && svg.includes('id="l1"'));
  });
  test('splitNote splits at the barline when crossing one, otherwise into halves', () => {
    const s = song();
    // pickup 2 + bar 1 = 18; add a 14-sixteenth note starting at beat 4.5 of bar 2 (t=32, 2 sixteenths before bar 3)
    s.notes.splice(4, 2, {p: 76, d: 14, w: ['to']}, {p: 74, d: 14, w: ['Thee']});
    assert.strictEqual(M.splitNote(s, s.notes, 5, 'n'), true);
    assert.deepStrictEqual(s.notes[5], {p: 74, d: 2, w: ['Thee']});
    assert.deepStrictEqual(s.notes[6], {p: 74, d: 12, w: [''], tie: true});
    // in-bar single notehead splits in two halves without a tie
    assert.strictEqual(M.splitNote(s, s.notes, 3, 'n'), true);
    assert.strictEqual(s.notes[3].d, 4);
    assert.deepStrictEqual(s.notes[4], {p: 74, d: 4, w: ['']});
    // in-bar note already rendered as multiple tied pieces (e.g. 6 at beat 2.5 -> 2 + 4 across beat 3) splits on that boundary
    const sc = {title: 'C', key: 'G', mode: 'major', time: [4, 4], pickup: 0, notes: [{p: 72, d: 6, w: ['ri-']}, {p: 69, d: 6, w: ['valed']}]};
    assert.strictEqual(M.splitNote(sc, sc.notes, 1, 'n'), true);
    assert.deepStrictEqual(sc.notes[1], {p: 69, d: 2, w: ['valed']});
    assert.deepStrictEqual(sc.notes[2], {p: 69, d: 4, w: ['']});
    // rest crossing a barline splits at the barline without tie or words
    const sr = {title: 'R', key: 'C', mode: 'major', time: [4, 4], pickup: 0, notes: [{p: 60, d: 12, w: ['a']}, {p: null, d: 8, hide: true}]};
    assert.strictEqual(M.splitNote(sr, sr.notes, 1, 'n'), true);
    assert.deepStrictEqual(sr.notes[1], {p: null, d: 4, hide: true});
    assert.deepStrictEqual(sr.notes[2], {p: null, d: 4, hide: true});
    // left-hand chord crossing a barline splits at the barline and preserves tie + pitches
    const sl = {title: 'L', key: 'C', mode: 'major', time: [4, 4], pickup: 0, notes: [], left: [{p: [48, 55], d: 28}]};
    assert.strictEqual(M.splitNote(sl, sl.left, 0, 'l'), true);
    assert.deepStrictEqual(sl.left, [{p: [48, 55], d: 16}, {p: [48, 55], d: 12, tie: true}]);
  });
  test('Pure Expressive SATB Chorale: all meters, voice-led alto, tied passing notes, expressive voiced SATB', () => {
    for (const time of [[4, 4], [3, 4], [6, 8], [2, 4], [3, 2]]) {
      const ch = M.styles({time}).find(f => f.id === 'dynamic').kinds.find(k => k.id === 'chorale');
      const r = ch.rhythms.find(x => x.id === 'half');
      assert.ok(r && r.rate > 0 && r.chorale && r.chordPedal && !r.moods, 'Chorale half rhythm active in ' + time.join('/'));
    }
    // Voice-led alto moves smoothly instead of jumping in parallel
    const s = song(); s.rh = {add: 1, on: 'beat', voiceLead: true};
    const alto = (M.rightHand(s) || []).map(f => f ? nm(f[0]) : '-').join(' ');
    assert.strictEqual(alto, '- B3 D4 G4 G4 F#4 G4 E4', 'voice-led alto keeps common tone G4');
    // Stationary tenor is marked `tied` during a bass passing note
    const sp = song(); sp.notes = [{p: 62, d: 2}, {p: 71, d: 16, ch: 'G'}, {p: 72, d: 16, ch: 'Em'}];
    sp.acc = {pat: '1+t', rate: 0, low: 40, passing: true, chorale: true};
    const evs = M.accompany(sp).events.filter(e => e.p);
    assert.ok(evs[1].passWalk && evs[1].tied && evs[1].tied.includes(evs[0].p[1]), 'stationary tenor marked tied across bass passing note');
    // expressChorale on 4-part voiced SATB: repeated inner notes soften, moving independent inner voices lift, More walking adds bass passing notes
    const bars = [0, 16, 32, 48].map(g => ({g, len: 16, nominal: 16, beat: 4, fifths: 0}));
    const per = [
      [{g: 0, dg: 16, note: 67, vel: 103, hand: 'm', layer: 1, ids: []},
       {g: 0, dg: 8, note: 64, vel: 60, hand: 'l', layer: 2, ids: []}, {g: 8, dg: 8, note: 64, vel: 60, hand: 'l', layer: 2, ids: []},
       {g: 0, dg: 8, note: 60, vel: 60, hand: 'l', layer: 11, ids: []}, {g: 8, dg: 8, note: 59, vel: 60, hand: 'l', layer: 11, ids: []},
       {g: 0, dg: 16, note: 48, vel: 72, hand: 'l', layer: 12, ids: []}],
      [{g: 16, dg: 16, note: 69, vel: 103, hand: 'm', layer: 1, ids: []},
       {g: 16, dg: 16, note: 64, vel: 60, hand: 'l', layer: 2, ids: []},
       {g: 16, dg: 16, note: 60, vel: 60, hand: 'l', layer: 11, ids: []},
       {g: 16, dg: 16, note: 45, vel: 72, hand: 'l', layer: 12, ids: []}],
      [{g: 32, dg: 16, note: 72, vel: 103, hand: 'm', layer: 1, ids: []},
       {g: 32, dg: 16, note: 65, vel: 60, hand: 'l', layer: 2, ids: []},
       {g: 32, dg: 16, note: 60, vel: 60, hand: 'l', layer: 11, ids: []},
       {g: 32, dg: 16, note: 41, vel: 72, hand: 'l', layer: 12, ids: []}],
      [{g: 48, dg: 16, note: 71, vel: 103, hand: 'm', layer: 1, ids: []},
       {g: 48, dg: 16, note: 62, vel: 60, hand: 'l', layer: 2, ids: []},
       {g: 48, dg: 16, note: 59, vel: 60, hand: 'l', layer: 11, ids: []},
       {g: 48, dg: 16, note: 43, vel: 72, hand: 'l', layer: 12, ids: []}],
    ];
    M.expressChorale(bars, per, {voiced: true, walk: true, loop: false});
    const repeatedAlto = per[0].find(e => e.g === 8 && e.note === 64);
    const indepTenor = per[0].find(e => e.g === 8 && e.note === 59);
    assert.ok(indepTenor.vel > repeatedAlto.vel + 8, 'moving inner tenor under held soprano sings brighter than repeated alto');
    const finalOffs = per[3].map(e => e.off || 0);
    assert.ok(Math.max(...finalOffs) > 0.02, 'final chord rolls gently bottom-to-top');
    // Bar 1 bass C3(48) -> Bar 2 A2(45): with walk=true and no other attack at g=12, diatonic B2(47) passing note is added
    assert.ok(per[0].some(e => e.g === 12 && e.note === 47), 'More walking adds diatonic bass passing note B2 on voiced SATB');
  });
  test('Dynamic Walking: 5 phrase-shuffled moods, deterministic shuffle, stepwise diatonic bass walks, fast-tempo guard', () => {
    const bars = [], chords = [], mel = [], names = ['F', 'C', 'G', 'C', 'F', 'Dm', 'G', 'C'];
    for (let b = 0; b < 8; b++) {
      bars.push({g: b * 16, len: 16, beat: 4, fifths: 0});
      chords.push({g: b * 16, end: (b + 1) * 16, info: M.chordInfo(names[b])});
      mel.push([b * 16, (b + 1) * 16, 72]);
    }
    const wr = M.styles({time: [4, 4]}).find(f => f.id === 'dynamic').kinds.find(k => k.id === 'walking').rhythms[0];
    assert.strictEqual(wr.moods.length, 5, 'Walking has 5 phrase-shuffled moods');
    const run = (seed, bpm = 100) => M.accompanyOn({bars, first: 0, chords, mel, last: 112, base: Object.assign({}, wr, seed ? {seed} : {}), bpm}).events;
    assert.strictEqual(show(run(0)), show(run(0)), 'same seed produces identical walking line');
    assert.notStrictEqual(show(run(0)), show(run(1)), 'shuffled seed produces a fresh walking take');
    // Verify stepwise diatonic bass walk on F2(41) -> C3(48) (smooth mood)
    const smoothBase = Object.assign({}, wr, {moods: [wr.moods[0]], vary: wr.moods[0].vary});
    const smoothEvs = M.accompanyOn({bars: bars.slice(0, 2), first: 0, chords: chords.slice(0, 2), mel: mel.slice(0, 2), last: 16, base: smoothBase, bpm: 100}).events;
    assert.deepStrictEqual(smoothEvs.filter(e => e.g < 16).map(e => nm(e.p[0])), ['F2', 'G2', 'A2', 'B2'], 'F -> C walks stepwise F2 G2 A2 B2');
    // Fast tempo (>= 170 bpm) relaxes Walking into spacious half-bar steps
    const fastEvs = run(0, 185).filter(e => e.p && e.g < 112);
    assert.ok(fastEvs.some(e => e.d >= 8), 'fast tempo relaxes Walking into half-bar spacing');
  });
  test('bars, dirs, and playOrder: MEI repeats/endings/dirs and ordered playList', () => {
    const s = {
      title: 'Form Test', key: 'C', mode: 'major', time: [4, 4], tempo: 90, pickup: 0,
      notes: [
        {p: 60, d: 16, ch: 'C', w: ['One', 'Two']},
        {p: 64, d: 16, ch: 'G', w: ['Cho']},
        {p: null, d: 16},
        {p: 67, d: 16, ch: 'Am', w: ['Bri']},
      ],
      bars: {1: {rptstart: true}, 3: {ending: 1, rptend: true}, 4: {ending: 2}},
      dirs: [{bar: 1, beat: 1, text: 'Verse', box: true}, {bar: 2, beat: 1, text: 'Chorus', box: true}, {bar: 4, beat: 3, text: 'D.S.'}],
      playOrder: '1-3, 1-2, 4, 2',
    };
    assert.deepStrictEqual(M.expandPlayOrder(s.playOrder, 4), [0, 1, 2, 0, 1, 3, 1]);
    const mei = M.toMei(s);
    assert.ok(mei.includes('<identifier type="playOrder">1-3, 1-2, 4, 2</identifier>'));
    assert.ok(mei.includes('left="rptstart"') && mei.includes('right="rptend"'));
    assert.ok(mei.includes('<ending n="1" label="1.">') && mei.includes('<ending n="2" label="2.">'));
    assert.ok(mei.includes('<rend rend="box" fontweight="bold">Chorus</rend>'));
    assert.ok(tk.loadData(mei), 'Verovio loads repeats, endings, dirs, and playOrder MEI');
    const pl = M.playList(s, {ordered: true});
    assert.strictEqual(pl.total, 7 * 16);
    assert.deepStrictEqual(pl.mel.map(m => m.p), [60, 64, 60, 64, 67, 64]);
  });
  test('repeat barlines & 1st/2nd endings expand playback without playOrder (incl. volta tie)', () => {
    const s = {
      title: 'Rpt Test', key: 'D', mode: 'major', time: [4, 4], tempo: 120, pickup: 8,
      notes: [
        {p: 66, d: 8, w: ['I']},
        {p: 69, d: 16, ch: 'D', w: ['mem']},
        {p: 64, d: 16, ch: 'A', w: ['sown']},
        {p: 64, d: 8, tie: true, w: ['']},
        {p: 66, d: 8, w: ['I']},
        {p: 64, d: 8, tie: true, w: ['']},
        {p: 66, d: 8, w: ['In']},
        {p: 69, d: 16, ch: 'D', w: ['deed']},
      ],
      bars: {2: {rptstart: true}, 4: {ending: 1, rptend: true}, 5: {ending: 2}},
    };
    assert.ok(M.hasRepeats(s));
    assert.deepStrictEqual(M.expandBars(s, 6), [0, 1, 2, 3, 1, 2, 4, 5]);
    const pl = M.playList(s, {ordered: true});
    assert.strictEqual(pl.total, 8 + 7 * 16);
    // 2nd pass merges the tied E4 (64) of ending 2 onto bar 3's sown (16+8 = 24), no re-attack!
    assert.deepStrictEqual(pl.mel.map(m => [m.p, m.d]), [
      [66, 8], [69, 16], [64, 24], [66, 8], [69, 16], [64, 24], [66, 8], [69, 16]
    ]);
  });
  test('two endings: one while the apps loop, one for the end, on the same bar number; the editor plays the one for the end', () => {
    const s = {title: 'Loop Test', key: 'G', mode: 'major', time: [4, 4], tempo: 120, pickup: 0,
      notes: [{p: 71, d: 8, ch: 'G', w: ['Thee']}, {p: 67, d: 8, w: ['']}, {p: 67, d: 8, tie: true, ch: 'Am7'}, {p: null, d: 8}, {p: 67, d: 8, ch: 'G', w: ['']}, {p: null, d: 8}]};
    assert.ok(!M.hasEndings(s) && !M.toMei(s).includes('type="loop"'));
    assert.strictEqual(M.markEnding(s, 3, 'loop'), 2, 'the mark goes on the first note of the bar');
    assert.strictEqual(M.markEnding(s, 5, 'end'), 4);
    assert.strictEqual(M.noteBefore(s.notes, 4), 1, 'the second ending is held on from before the first');
    s.notes[4].tie = true;
    const mei = M.toMei(s), id = (n) => mei.split('<measure n="')[n].match(/<note xml:id="([^"]+)"/)[1];
    assert.ok(mei.includes('<measure n="2" type="loop" right="rptend">') && mei.includes('<measure n="2" type="end" right="end">') && tk.loadData(mei));
    assert.deepStrictEqual([id(2), id(3)].map(x => (mei.split('<measure n="')[1].match(new RegExp('<tie [^>]*endid="#' + x + '"', 'g')) || []).length), [1, 1], 'a tie into each');
    assert.ok(!mei.includes('Loop on') && M.toMei(s, {flags: true}).includes('Loop on') && M.toMei(s, {flags: true}).includes('Loop off'));
    assert.deepStrictEqual(M.expandBars(s, 3), [0, 2]);
    assert.strictEqual(M.playList(s, {ordered: true}).total, 32);
    M.markEnding(s, 2, 'loop'); M.markEnding(s, 4, 'end'); assert.ok(!M.hasEndings(s), 'the same button again takes the mark away');
    const h = {title: 'Held', key: 'G', mode: 'major', time: [4, 4], tempo: 120, pickup: 0, notes: [{p: 67, d: 24, w: ['Thee']}, {p: null, d: 8}]};
    assert.strictEqual(M.markEnding(h, 1, 'loop'), 1); assert.deepStrictEqual(h.notes.map(n => [n.d, !!n.tie, n.only || '']), [[16, false, ''], [8, true, 'loop'], [8, false, '']], 'a note over the bar line is split there');
  });
  test('an echo with words in the second row only has no slur over it; a printed hyphen is not drawn twice', () => {
    const s = {title: 'Echo', key: 'C', mode: 'major', time: [4, 4], tempo: 120, pickup: 0, notes: [{p: 60, d: 4, w: ['me!', '']}, {p: 62, d: 4, w: ['', '(Have']}, {p: 64, d: 4, w: ['', 'mer-']}, {p: 65, d: 4, w: ['', 'cy)']},
      {p: 60, d: 4, w: ['earth--', '']}, {p: 62, d: 4, w: ['friends', '']}, {p: 64, d: 4, w: ['', '']}, {p: null, d: 4}]}, m = M.toMei(s);
    assert.strictEqual((m.match(/<slur /g) || []).length, 1, 'only over the last syllable and its second note'); assert.ok(m.includes('<syl wordpos="i">earth-</syl>') && m.includes('con="d">mer<'));
  });
  test('Duplicate bar: notes, words, chords and left hand; an ending gets a copy for the other case', () => {
    const s = {title: 'Copy', key: 'C', mode: 'major', time: [4, 4], tempo: 120, pickup: 4, sync: [[4, 1], [20, 3]], notes: [{p: 60, d: 4, w: ['Lord']},
      {p: 64, d: 8, w: ['free'], ch: 'C', mark: 'Chorus', bpm: 90, c: 'x', bar: {rptstart: true}}, {p: 65, d: 16, w: ['now']}, {p: 62, d: 8, w: ['to'], ch: 'G'}, {p: 60, d: 12, w: ['me.'], ch: 'C'}], left: [{p: [48], d: 36}, {p: [43], d: 12}]};
    assert.strictEqual(M.copyBars(s, s.notes, 0, 0), null, 'not the upbeat'); assert.strictEqual(s.notes.length, 5);
    assert.deepStrictEqual(M.copyBars(s, s.notes, 1, 1), {t: 20, bars: 1, only: ''});
    assert.deepStrictEqual(s.notes.map(n => [n.p, n.d, !!n.tie, n.ch || '', (n.w || [''])[0]]), [[60, 4, false, '', 'Lord'], [64, 8, false, 'C', 'free'], [65, 8, false, '', 'now'], [64, 8, false, 'C', 'free'], [65, 8, false, '', 'now'], [65, 8, true, '', ''], [62, 8, false, 'G', 'to'], [60, 12, false, 'C', 'me.']]);
    assert.deepStrictEqual(Object.keys(s.notes[3]).sort(), ['ch', 'd', 'p', 'w'], 'marker, tempo, comment and repeat sign stay with the first');
    assert.deepStrictEqual(s.sync, [[4, 1], [36, 3]]); assert.strictEqual(M.total(s.left), 64);
    M.markEnding(s, 7, 'end'); assert.deepStrictEqual(M.copyBars(s, s.notes, 7, 7), {t: 68, bars: 1, only: 'loop'}, 'the last bar is filled up, its copy is for the loop');
    assert.deepStrictEqual(s.notes.slice(-4).map(n => [n.p, n.d, n.only || '']), [[60, 12, 'end'], [null, 4, ''], [60, 12, 'loop'], [null, 4, '']]);
    assert.ok(tk.loadData(M.toMei(s)) && M.toMei(s).includes('type="loop"') && M.toMei(s).includes('type="end"'));
    assert.strictEqual(M.copyBars(s, s.notes, 9, 9).only, '', 'both are there: a longer ending'); assert.strictEqual(s.notes.filter(n => n.only).length, 2);
    const h = {title: 'Held', key: 'C', mode: 'major', time: [4, 4], tempo: 120, pickup: 0, notes: [{p: 60, d: 16, w: ['a']}, {p: 60, d: 32, w: ['b'], only: 'end'}]};
    assert.deepStrictEqual(M.copyBars(h, h.notes, 1, 1), {t: 48, bars: 2, only: 'loop'}, 'a note held through two bars comes whole');
    const o = {title: 'Order', key: 'C', mode: 'major', time: [4, 4], tempo: 120, pickup: 0, playOrder: '1-2, 1, 3', notes: [60, 62, 64].map(p => ({p, d: 16, w: ['a']}))};
    M.copyBars(o, o.notes, 0, 0); assert.strictEqual(o.playOrder, '1-3, 1-2, 4'); M.markEnding(o, 3, 'end'); M.copyBars(o, o.notes, 3, 3); assert.strictEqual(o.playOrder, '1-3, 1-2, 4');
    assert.deepStrictEqual([M.expandBars(o, 5), M.expandBars(o, 5, true)], [[0, 1, 2, 0, 1, 3], [0, 1, 2, 0, 1, 4]], 'the order of the bars ends with the ending that fits');
  });
  test('Flowing on a 4/4 sheet in long notes: one figure over two written bars', () => {
  const rh = M.styles({time: [4, 4]}).find((f) => f.id === 'dynamic').kinds.find((x) => x.id === 'adaptive').rhythms[0];
  const run = (bpm) => {   // 16 bars, a chord for two bars each; onsets a second in the left hand (the ending left out)
    const bars = [], chords = [], mel = [];
    for (let i = 0; i < 16; i++) { bars.push({g: i * 16, len: 16, beat: 4}); mel.push([i * 16, i * 16 + 8, 72], [i * 16 + 8, i * 16 + 16, 74]); }
    for (let i = 0; i < 8; i++) chords.push({g: i * 32, end: i * 32 + 32, info: M.chordInfo(['G', 'C', 'D', 'Em'][i % 4])});
    const ev = M.accompanyOn({bars, first: 0, chords, mel, last: 240, bpm, base: rh}).events.filter((e) => e.p && e.g < 224);
    for (let i = 0; i < 7; i++) assert.ok(ev.some((e) => e.g === i * 32), 'a bass note where chord ' + (i + 1) + ' starts, at ' + bpm);
    return ev.length / (224 / 4 * 60 / bpm);
  };
  const slow = run(90), long = run(180);
  assert.ok(long < slow * 1.5, 'at 180 (felt at 90) about as calm as at 90: ' + long.toFixed(2) + ' and ' + slow.toFixed(2) + ' a second');
});
test('markers and tempo changes sit on their note: they move with it, are written into the sheet and set the clock', () => {
    const make = () => ({key: 'C', mode: 'major', time: [4, 4], tempo: 90, pickup: 4, notes: [
      {p: 60, d: 4, w: ['a']}, {p: 62, d: 16, w: ['b']}, {p: 64, d: 8, w: ['c']}, {p: 65, d: 8, w: ['d'], mark: 'Chorus', bpm: 180}, {p: 67, d: 16, w: ['e'], bpm: 90}]});
    const s = make(), mei = M.toMei(s), bar3 = mei.split('<measure ')[3];
    assert.ok(bar3.includes('tstamp="3"><rend rend="box" fontweight="bold">Chorus</rend></dir>'), 'the marker is over its note, in bar 3 beat 3');
    assert.ok(/<tempo [^>]*tstamp="3" midi.bpm="180">/.test(bar3) && tk.loadData(mei), 'the tempo change too, and Verovio reads it');
    s.notes.splice(1, 1);
    assert.ok(M.toMei(s).split('<measure ')[2].includes('Chorus'), 'a bar taken out before it: it goes along');
    // the clock: 28 sixteenths at 90, 8 at 180 (half as long), then 90 again
    const pl = M.playList(make()), c = M.tempoClock(pl.tempos);
    assert.deepStrictEqual(pl.tempos, [{t: 28, f: 2}, {t: 36, f: 1}]);
    assert.deepStrictEqual([0, 28, 32, 36, 40].map(c.at), [0, 28, 30, 32, 36]);
    [0, 13, 29, 35, 50].forEach(t => assert.ok(Math.abs(c.place(c.at(t)) - t) < 1e-9));
    assert.deepStrictEqual(M.playList({key: 'C', time: [4, 4], notes: [{p: 60, d: 16}]}).tempos, [], 'no change, no clock');
    // a bar keeps its own tempo when a repeat comes back to it
    const r = make(); r.pickup = 0; r.notes = [{p: 60, d: 16}, {p: 62, d: 16, bpm: 180}, {p: 64, d: 16}]; r.bars = {2: {rptend: true}};
    assert.deepStrictEqual(M.playList(r, {ordered: true}).tempos, [{t: 16, f: 2}, {t: 32, f: 1}, {t: 48, f: 2}]);
    // deleting and joining notes, moving, doubling, and an older sheet's markers by bar number
    const d = make().notes; M.handOn([d[3]], d[4]); assert.deepStrictEqual([d[4].mark, d[4].bpm], ['Chorus', 90], 'the next note takes the marker, and keeps its own tempo');
    const m = make().notes; assert.ok(M.moveMark(m, 3, -1)); assert.deepStrictEqual([m[2].mark, m[2].bpm, m[3].mark, m[3].bpm], ['Chorus', 180, undefined, undefined]);
    assert.ok(!M.moveMark(m, 0, -1) && !M.moveMark(m, 1, 1));
    const x = make(); M.scaleDurations(x, 2); assert.deepStrictEqual(x.notes.filter(n => n.bpm).map(n => n.bpm), [320, 180]); assert.strictEqual(x.notes.filter(n => n.mark).length, 1);
    const o = make(); delete o.notes[3].mark; o.dirs = [{bar: 3, beat: 3, text: 'Chorus', box: true}, {bar: 1, beat: 1, text: 'Verse', box: true}, {bar: 3, beat: 2, text: 'Bridge', box: true}, {bar: 3, beat: 3, text: 'D.S.'}];
    M.pinDirs(o);
    assert.deepStrictEqual([o.notes[3].mark, o.notes[0].mark, o.dirs.map(q => q.text)], ['Chorus', 'Verse', ['Bridge', 'D.S.']]);
  });
  test('scaleDurations: double (augmentation) and halve (diminution) with triplets, pickup, sync, voice2, left', () => {
    const base = {
      title: 'Aug Test', key: 'Eb', mode: 'major', time: [4, 4], tempo: 81, pickup: 8,
      sync: [[0, 10.0], [8, 12.5]],
      notes: [
        {p: 63, d: 2, ch: 'Bb', w: ['I']},
        {p: 70, d: 4, w: ['plant-']},
        {p: 65, d: 2, w: ['ed,']},
        {p: 63, d: 1, ch: 'Eb', w: ['caus-'], tp: true},
        {p: 63, d: 2, w: ['es']},
        {p: 65, d: 1, w: ['the']},
        {p: 67, d: 3, w: ['joy']},
        {p: 65, d: 1, w: ['ful']},
        {p: 63, d: 8, w: ['song']},
        {p: 63, d: 16, ch: 'Eb', w: ['end']},
      ],
      voice2: [{p: null, d: 8}, {p: 58, d: 16, w: ['oh']}, {p: 58, d: 16, w: ['']}],
      left: [{p: [46, 53], d: 8}, {p: [39, 46], d: 16}, {p: [39, 46], d: 16}],
    };
    // Cannot halve when 16ths / 8th-note triplets exist (must leave sheet untouched)
    const before = JSON.stringify(base);
    const badHalf = M.scaleDurations(base, 0.5);
    assert.strictEqual(badHalf.ok, false);
    assert.strictEqual(JSON.stringify(base), before, 'failed halve must not mutate sheet');

    // Double (augmentation)
    const up = M.scaleDurations(base, 2);
    assert.strictEqual(up.ok, true);
    assert.strictEqual(base.tempo, 162);
    assert.strictEqual(base.pickup, 0, '8-sixteenth pickup doubled in 4/4 wraps to full bar (0)');
    assert.deepStrictEqual(base.sync, [[0, 10.0], [16, 12.5]]);
    // Triplet [1,2,1] (S=4) became quarter-note triplet [3,2,3] (S=8)
    assert.deepStrictEqual(base.notes.slice(3, 6).map(n => n.d), [3, 2, 3]);
    assert.strictEqual(base.notes[3].tp, true);
    // Whole note d=16 doubled to 32 splits into two tied whole notes (16 + 16)
    assert.strictEqual(base.notes[base.notes.length - 2].d, 16);
    assert.strictEqual(base.notes[base.notes.length - 1].d, 16);
    assert.strictEqual(base.notes[base.notes.length - 1].tie, true);
    assert.strictEqual(M.total(base.notes), 80);
    assert.strictEqual(M.total(base.voice2), 80);
    assert.strictEqual(M.total(base.left), 80);
    const mei = M.toMei(base);
    assert.ok(!/dur="16"/.test(mei), 'no 16th notes remain after doubling');
    assert.ok(tk.loadData(mei), 'Verovio loads doubled MEI cleanly');

    // Double again: quarter-note triplet -> half-note triplet (S=16); tempo clamps at 320; 3rd double refuses cleanly
    assert.strictEqual(M.scaleDurations(base, 2).ok, true);
    assert.strictEqual(base.tempo, 320);
    assert.deepStrictEqual(base.notes.slice(3, 6).map(n => n.d), [5, 6, 5]);
    const snap = JSON.stringify(base);
    assert.strictEqual(M.scaleDurations(base, 2).ok, false, 'half-note triplet cannot be doubled further');
    assert.strictEqual(JSON.stringify(base), snap);

    // Halve twice back to original durations (and check exact single round-trip tempo 81 -> 162 -> 81)
    assert.strictEqual(M.scaleDurations(base, 0.5).ok, true);
    assert.strictEqual(M.scaleDurations(base, 0.5).ok, true);
    assert.deepStrictEqual(base.notes.slice(3, 6).map(n => n.d), [1, 2, 1]);
    assert.strictEqual(M.total(base.notes), 40);
    base.tempo = 81;
    assert.strictEqual(M.scaleDurations(base, 2).ok, true);
    assert.strictEqual(base.tempo, 162);
    assert.strictEqual(M.scaleDurations(base, 0.5).ok, true);
    assert.strictEqual(base.tempo, 81);
  });
  test('a fermata sits over its note, on the last piece of a note over a bar line', () => {
    const s = {key: 'C', mode: 'major', time: [4, 4], tempo: 100, pickup: 0, notes: [
      {p: 60, d: 12, w: ['a']}, {p: 62, d: 8, w: ['b'], fermata: true}, {p: 64, d: 12, w: ['c']}]};
    const x = M.toMei(s), f = x.match(/<fermata [^>]*>/g) || [];
    assert.strictEqual(f.length, 1);
    const id = f[0].match(/startid="#([^"]+)"/)[1], tie = x.match(/<tie startid="#[^"]+" endid="#([^"]+)"/);
    assert.strictEqual(id, tie[1]);
    delete s.notes[1].fermata;
    assert.ok(!M.toMei(s).includes('<fermata'));
  });
  console.log(count + ' tests passed');
})();
