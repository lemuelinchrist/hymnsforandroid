// Jianpu (簡譜, numbered notation) worked out from a sheet's melody, when it is shown: nothing is stored. The rules only; the sheet
// view (sheet.js) draws them, under the chords above the staff (Staff + Jianpu) or on their own (Jianpu).
//
// - A note is its degree in the major key of the key signature: 1 is the key's tonic ("1=♭E"), so a minor tune centres on 6, as
//   the Chinese hymnals print it. A transposed sheet keeps its digits; only "1=" changes.
// - A plain digit is a quarter note in any time signature. Shorter notes are underlined (an eighth once, a sixteenth twice), the lines
//   joined within a beat (a dotted quarter in 6/8, 9/8 and 12/8). A held note is followed by a dash a beat (a half note "5 -", a whole
//   note "5 - - -"); a dot after the digit adds half its length ("5·"). A rest is 0, written once for each beat it lasts.
// - The octave is a dot above (higher) or below (lower) the digit; the octave of the plain digits is the one most notes are in.
// - An accidental is ♯ or ♭ before the digit, from the note as it sounds against the key (an F natural in G major is ♭7); ♮ where
//   a note goes back to the key's own after an altered one in the same bar.
// - A note tied from the one before is a dash when it is a whole beat or more and starts on a beat, else its digit again (with
//   the tie's arc where the view draws arcs).
// - Only the melody: the first layer of the first staff (a sheet with its four voices has the alto beside it, and tenor and bass).
//
// Plain DOM calls only (getAttribute, childNodes, localName), so the rules also run in node (tools/web/tests/jianpu.mjs).

const MEI_NS = 'http://www.music-encoding.org/ns/mei';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';
const LETTERS = 'CDEFGAB';
const TONIC = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];   // the major key, by fifths + 7
const ACCID = {s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2, ns: 1, nf: -1, xs: 3, tf: -3};
const SIGN = {'-2': '𝄫', '-1': '♭', 0: '♮', 1: '♯', 2: '𝄪'};
const EPS = 1e-6;

const kids = (el) => Array.prototype.filter.call(el.childNodes, (n) => n.nodeType === 1);
const xmlId = (el) => (el.getAttributeNS && el.getAttributeNS(XML_NS, 'id')) || el.getAttribute('xml:id') || '';
const ref = (v) => (v || '').trim().replace(/^#/, '');

// the alteration the key signature gives each letter
function keyAlter(fifths) {
  const a = {C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0};
  for (let i = 0; i < fifths; i++) a['FCGDAEB'[i]] = 1;
  for (let i = 0; i < -fifths; i++) a['BEADGCF'[i]] = -1;
  return a;
}

function sigFifths(el) {
  const sig = el.getAttribute('key.sig') || el.getAttribute('keysig') || el.getAttribute('sig');
  const m = sig && /^(\d+)([sf])?$/.exec(sig.trim());
  return m ? parseInt(m[1], 10) * (m[2] === 'f' ? -1 : 1) : null;
}

export function tonicOf(fifths) { return TONIC[Math.max(-7, Math.min(7, fifths)) + 7]; }

// how a length is written: {dashes, lines, dots}; q is the written length in quarters (a tuplet's notes are written as their own value)
export function shapeOf(dur, dots) {
  const q = dur === 'breve' ? 8 : dur === 'long' ? 16 : 4 / (parseInt(dur || '4', 10) || 4);
  const d = parseInt(dots || '0', 10) || 0;
  if (q >= 1) {
    const total = q * (2 - Math.pow(0.5, d)), whole = Math.floor(total + EPS), frac = total - whole;
    return {dashes: whole - 1, lines: 0, dots: frac > 0.7 ? 2 : frac > EPS ? 1 : 0};
  }
  return {dashes: 0, lines: Math.round(Math.log2(1 / q)), dots: d};
}

// the beat the underlines are joined within, in quarters
export function groupOf(count, unit) { return unit === 8 && count % 3 === 0 ? 1.5 : unit === 16 && count % 3 === 0 ? 0.75 : 1; }

// The melody of a sheet in jianpu:
// {bars: [{el, index, n, fifths, tonic, keyChange, meter: [count, unit], meterChange, left, right, ending, events}],
//  events: all of them in order, byId: {noteId: event}, slurs: [[startId, endId]], start: the key and meter the sheet starts in}
// an event: {id, el, rest, onset (quarters from the bar's start, a short first bar counted back from its end), q (its length in
// quarters, a tuplet's as it sounds), digit ('1'..'7', '0' a rest), acc ('♯', '♭', '♮' or ''), oct (dots: + above, - below),
// lines, dashes, dots, rests (how many 0s a long rest writes), join ([k] = the k+1-th underline runs on to the next event), tieIn,
// tieOut, held (tied from the note before and written as dashes: no digit), tuplet ({num, first, last}), fermata}
export function readJianpu(doc) {
  const score = doc.getElementsByTagNameNS(MEI_NS, 'score')[0];
  if (!score) return null;
  const tieEnds = new Set(), tieStarts = new Set(), fermatas = new Set(), slurs = [];
  for (const t of doc.getElementsByTagNameNS(MEI_NS, 'tie')) { tieStarts.add(ref(t.getAttribute('startid'))); tieEnds.add(ref(t.getAttribute('endid'))); }
  for (const s of doc.getElementsByTagNameNS(MEI_NS, 'slur')) slurs.push([ref(s.getAttribute('startid')), ref(s.getAttribute('endid'))]);
  for (const f of doc.getElementsByTagNameNS(MEI_NS, 'fermata')) fermatas.add(ref(f.getAttribute('startid')));

  let fifths = 0, count = 4, unit = 4, keyChange = false, meterChange = false, haveKey = false, haveMeter = false;
  const start = {fifths: 0, meter: [4, 4]};
  const bars = [], events = [], byId = {};
  let pending = null;   // an ending's label, for its first bar
  let last = null;      // the note before (for ties across the bar line)

  const readDef = (el) => {
    const f = sigFifths(el);
    if (f === null) for (const k of kids(el)) if (k.localName === 'keySig') { const g = sigFifths(k); if (g !== null) { readDefKey(g); break; } }
    if (f !== null) readDefKey(f);
    const c = el.getAttribute('meter.count'), u = el.getAttribute('meter.unit');
    if (c || u) readDefMeter(c ? parseInt(c, 10) || count : count, u ? parseInt(u, 10) || unit : unit);
    for (const k of kids(el)) {
      if (k.localName === 'meterSig') readDefMeter(parseInt(k.getAttribute('count') || count, 10), parseInt(k.getAttribute('unit') || unit, 10));
      if (k.localName === 'staffGrp' || k.localName === 'staffDef') readDef(k);
    }
  };
  function readDefKey(f) {
    if (!haveKey) { start.fifths = f; haveKey = true; } else if (f !== fifths) keyChange = true;
    fifths = f;
  }
  function readDefMeter(c, u) {
    if (!haveMeter) { start.meter = [c, u]; haveMeter = true; } else if (c !== count || u !== unit) meterChange = true;
    count = c; unit = u;
  }

  const measure = (m, endingLabel) => {
    const ka = keyAlter(fifths), tonicIx = LETTERS.indexOf(tonicOf(fifths)[0]);
    const bar = {el: m, index: bars.length, n: m.getAttribute('n') || String(bars.length + 1), fifths, tonic: tonicOf(fifths),
      keyChange, meter: [count, unit], meterChange, left: m.getAttribute('left') || '', right: m.getAttribute('right') || '',
      ending: endingLabel, events: [], len: 0};
    keyChange = meterChange = false;
    const staff = kids(m).find((c) => c.localName === 'staff');
    const layer = staff && kids(staff).find((c) => c.localName === 'layer');
    const written = {};    // the accidentals written so far in the bar (letter + octave), as the staff reads them
    const shown = {};      // the alteration shown so far in the bar for a digit (digit + octave), as jianpu reads them
    let onset = 0;
    const walk = (e, factor, tuplet) => {
      for (const c of kids(e)) {
        const name = c.localName;
        if (name === 'note' || name === 'rest' || name === 'mRest' || name === 'space' || name === 'mSpace') {
          const whole = name === 'mRest' || name === 'mSpace';
          const len = whole ? count * 4 / unit : (name === 'note' || name === 'rest' || name === 'space')
            ? (c.getAttribute('dur') === 'breve' ? 8 : 4 / (parseInt(c.getAttribute('dur') || '4', 10) || 4)) * (2 - Math.pow(0.5, parseInt(c.getAttribute('dots') || '0', 10) || 0)) * factor : 0;
          if (name === 'space' || name === 'mSpace') { onset += len; continue; }
          const ev = {id: xmlId(c), el: c, rest: name !== 'note', onset, q: len, digit: '0', acc: '', oct: 0, lines: 0, dashes: 0, dots: 0, rests: 1,
            join: [], tieIn: false, tieOut: false, held: false, tuplet: null, fermata: false, bar: bar.index};
          if (whole) {
            ev.rests = Math.max(1, Math.round(len));
          } else {
            const shape = shapeOf(c.getAttribute('dur'), c.getAttribute('dots'));
            ev.lines = shape.lines;
            ev.dots = shape.dots;
            if (ev.rest && shape.lines === 0) { ev.rests = shape.dashes + 1; } else ev.dashes = shape.dashes;
          }
          if (tuplet) {
            ev.tuplet = {num: tuplet.num, first: !tuplet.seen, last: false};
            tuplet.seen = true;
            tuplet.lastEv = ev;
          }
          if (ev.id && fermatas.has(ev.id)) ev.fermata = true;
          if (!ev.rest) {
            const letter = (c.getAttribute('pname') || 'c').toUpperCase(), oct = parseInt(c.getAttribute('oct') || '4', 10);
            const tie = c.getAttribute('tie');
            ev.tieIn = tie === 'm' || tie === 't' || tieEnds.has(ev.id);
            ev.tieOut = tie === 'i' || tie === 'm' || tieStarts.has(ev.id);
            const a = c.getAttribute('accid'), g = c.getAttribute('accid.ges');
            let alter;
            if (a && a in ACCID) { alter = ACCID[a]; written[letter + oct] = alter; }
            else if (g && g in ACCID) alter = ACCID[g];
            else if (ev.tieIn && last && last.letter === letter && last.octave === oct) alter = last.alter;
            else alter = letter + oct in written ? written[letter + oct] : ka[letter];
            const rel = LETTERS.indexOf(letter) + 7 * oct - tonicIx;
            ev.letter = letter; ev.octave = oct; ev.alter = alter;
            ev.rel = rel;
            ev.digit = String((rel % 7 + 7) % 7 + 1);
            const diff = alter - ka[letter], at = ev.digit + '@' + Math.floor(rel / 7);
            const before = shown[at] || 0;
            if (diff !== before || (diff && !ev.tieIn)) ev.acc = diff === 0 ? '♮' : SIGN[diff] || '';
            if (ev.tieIn && diff === before) ev.acc = '';
            shown[at] = diff;
            last = ev;
          }
          bar.events.push(ev);
          onset += len;
        } else if (name === 'tuplet') {
          const t = {num: parseInt(c.getAttribute('num') || '3', 10), seen: false, lastEv: null};
          walk(c, factor * parseInt(c.getAttribute('numbase') || '2', 10) / (t.num || 3), t);
          if (t.lastEv) t.lastEv.tuplet.last = true;
        } else if (name === 'beam' || name === 'beamSpan' || name === 'graceGrp') {
          walk(c, factor, tuplet);
        }
      }
    };
    if (layer) walk(layer, 1, null);
    bar.len = onset;
    // a short first bar (a pickup): its beats counted back from the bar line, so its notes join as they do at a beat's end
    const full = count * 4 / unit;
    if (!bars.length && onset < full - EPS && onset > EPS) bar.events.forEach((ev) => { ev.onset += full - onset; });
    bars.push(bar);
    for (const ev of bar.events) { events.push(ev); if (ev.id) byId[ev.id] = ev; }
  };

  (function walk(e) {
    for (const c of kids(e)) {
      const name = c.localName;
      if (name === 'scoreDef' || name === 'staffDef') readDef(c);
      else if (name === 'measure') { measure(c, pending); pending = null; }
      else if (name === 'ending') { pending = c.getAttribute('label') || ((c.getAttribute('n') || '') + '.'); walk(c); }
      else if (name === 'section') walk(c);
    }
  })(score);

  placeOctaves(events);
  joinLines(bars);
  holdTies(bars);
  return {bars, events, byId, slurs, start: {fifths: start.fifths, tonic: tonicOf(start.fifths), meter: start.meter}};
}

// the octave of the plain digits: the one most notes are in (then the fewest dots, then the lower one)
function placeOctaves(events) {
  const notes = events.filter((e) => !e.rest);
  if (!notes.length) return;
  const count = {};
  for (const e of notes) { const k = Math.floor(e.rel / 7); count[k] = (count[k] || 0) + 1; }
  let best = null, bestScore = null;
  for (const k of Object.keys(count).map(Number)) {
    const dots = notes.reduce((s, e) => s + Math.abs(Math.floor(e.rel / 7) - k), 0);
    const score = [count[k], -dots, -k];
    if (!bestScore || score[0] > bestScore[0] || (score[0] === bestScore[0] && (score[1] > bestScore[1] || (score[1] === bestScore[1] && score[2] > bestScore[2])))) {
      best = k; bestScore = score;
    }
  }
  for (const e of notes) e.oct = Math.floor(e.rel / 7) - best;
}

// underlines: notes shorter than a beat that fall in the same beat share theirs (an eighth and two sixteenths: one line over the
// three, a second one over the sixteenths)
function joinLines(bars) {
  for (const bar of bars) {
    const g = groupOf(bar.meter[0], bar.meter[1]);
    const evs = bar.events;
    for (let i = 0; i < evs.length; i++) {
      const a = evs[i], b = evs[i + 1];
      a.join = [];
      if (!b || !a.lines || !b.lines) continue;
      if (Math.floor(a.onset / g + EPS) !== Math.floor(b.onset / g + EPS)) continue;
      for (let k = 0; k < Math.min(a.lines, b.lines); k++) a.join[k] = true;
    }
  }
}

// a note tied from the one before that is a beat or more and starts on a beat: dashes, no digit (5 - | - -)
function holdTies(bars) {
  for (const bar of bars) {
    for (const e of bar.events) {
      if (e.rest || !e.tieIn || e.lines || e.dots || e.tuplet) continue;
      if (Math.abs(e.onset - Math.round(e.onset)) > EPS) continue;
      e.held = true;
    }
  }
}

// the digits of the melody as the hymnals' tune column writes them: each note once (a tied note is one note), no rests
export function tuneDigits(info) {
  return info ? info.events.filter((e) => !e.rest && !e.tieIn).map((e) => e.digit).join('') : '';
}

// "1=♭E" (the jianpu way: the accidental before the letter) and the time signature, for the sheet's heading
export const keyName = (tonic) => (tonic.length > 1 ? tonic.slice(1) : '') + tonic[0];
export function keyText(info) { return info ? '1=' + keyName(info.start.tonic) : ''; }
export function meterText(meter) { return meter ? meter[0] + '/' + meter[1] : ''; }

// ---- Staff + Jianpu: the digits under the chords, above the staff ----
// Verovio draws them as two rows of words above the staff (the digits, and an empty one above: the room for the octave dots; numbered
// after the sheet's own verses, as Verovio makes room for every verse number up to the highest), so
// it spaces the notes for them and leaves the room; once drawn (drawJianpuRow), the chords go up into the top of that room and the
// digits down under them, and the dots, lines, dashes and rests' 0s (a rest takes no words in Verovio) are drawn in.
const SVG_NS = 'http://www.w3.org/2000/svg';

export function addJianpuRow(doc, info) {
  if (!info) return;
  const notes = {};
  for (const n of doc.getElementsByTagNameNS(MEI_NS, 'note')) { const id = xmlId(n); if (id) notes[id] = n; }
  let top = 1;
  for (const v of doc.getElementsByTagNameNS(MEI_NS, 'verse')) top = Math.max(top, parseInt(v.getAttribute('n') || '1', 10) || 1);
  const ROW = String(top + 1), ROOM = String(top + 2);
  const verse = (n, id, text) => {
    const v = doc.createElementNS(MEI_NS, 'verse');
    v.setAttribute('n', n);
    v.setAttribute('place', 'above');
    v.setAttributeNS(XML_NS, 'xml:id', id);
    const syl = doc.createElementNS(MEI_NS, 'syl');
    syl.textContent = text;
    v.appendChild(syl);
    return v;
  };
  // a triplet's bracket and 3 under the notes: above, they would run into the digits
  for (const t of doc.getElementsByTagNameNS(MEI_NS, 'tuplet')) { t.setAttribute('bracket.place', 'below'); t.setAttribute('num.place', 'below'); }
  for (const e of info.events) {
    const n = !e.rest && notes[e.id];
    if (!n) continue;
    n.appendChild(verse(ROW, 'jp-' + e.id, e.held ? '–' : e.digit));
    n.appendChild(verse(ROOM, 'jq-' + e.id, ' '));
  }
}

const svg = (tag, attrs, parent, text) => {
  const e = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, typeof v === 'number' ? String(Math.round(v)) : v);
  if (text != null) e.textContent = text;
  if (parent) parent.appendChild(e);
  return e;
};
const box = (g) => { try { const b = g.getBBox(); return b.width || b.height ? b : null; } catch (e) { return null; } };

export function drawJianpuRow(music, info) {
  if (!info) return;
  // one walk over the drawing for every id (an [id="…"] search per note would walk it each time)
  const byId = new Map();
  for (const g of music.querySelectorAll('g[id]')) byId.set(g.id, g);
  const at = {};
  for (const e of info.events) {
    const g = byId.get(e.rest ? e.id : 'jp-' + e.id);
    if (g) at[e.id] = {e, g, system: g.closest('g.system'), measure: g.closest('g.measure')};
  }
  // each line of music: the digits' row and the empty one above it, the chords' height
  for (const system of music.querySelectorAll('g.system')) {
    const row = system.querySelector('g.verse[id^="jp-"] text'), room = system.querySelector('g.verse[id^="jq-"] text');
    if (!row) continue;
    const sized = row.querySelector('[font-size]');
    const F = parseFloat(sized && sized.getAttribute('font-size')) || 400;
    const y9 = parseFloat(row.getAttribute('y')), y10 = room ? parseFloat(room.getAttribute('y')) : y9 - F;
    const harms = Array.from(system.querySelectorAll('g.harm'));
    const ys = harms.map((h) => parseFloat((h.querySelector('text') || {getAttribute: () => NaN}).getAttribute('y'))).filter((y) => !isNaN(y));
    const hy = ys.length ? Math.max(...ys) : y9 + (y9 - y10);
    const D = hy - 0.37 * F, C = hy - 1.42 * F;
    for (const h of harms) h.setAttribute('transform', 'translate(0 ' + Math.round(C - hy) + ')');
    for (const t of system.querySelectorAll('g.verse[id^="jp-"] text')) t.setAttribute('y', String(Math.round(D)));
    system.dataset.jpY = String(D);
    system.dataset.jpF = String(F);
  }
  // where each digit is: its middle and its width (a rest's from the rest drawn on the staff), and where its bar ends: all measured
  // before anything is drawn, so the page is laid out once
  // a bar's end: its rightmost bar line (a bar that opens a repeat has the repeat sign on its left too), else the bar's own box
  const ends = new Map();
  const barEnd = (m) => {
    if (!m) return null;
    if (!ends.has(m)) {
      let x = null;
      for (const bl of m.querySelectorAll('g.barLine')) { const b = box(bl); if (b && (x == null || b.x > x)) x = b.x; }
      if (x == null) { const b = box(m); x = b ? b.x + b.width : null; }
      ends.set(m, x);
    }
    return ends.get(m);
  };
  for (const p of Object.values(at)) {
    if (!p.system || !p.system.dataset.jpY) continue;
    p.D = +p.system.dataset.jpY; p.F = +p.system.dataset.jpF;
    const b = box(p.g);
    if (p.e.rest) { p.cx = b ? b.x + b.width / 2 : 0; p.w = 0.5 * p.F; }
    else {
      const t = p.g.querySelector('text');
      p.w = b ? b.width : 0.5 * p.F;
      p.cx = b ? b.x + b.width / 2 : parseFloat(t.getAttribute('x')) + p.w / 2;
    }
    const x = barEnd(p.measure);
    p.end = x != null && x > p.cx ? x : p.cx + 2 * p.F;
  }
  const evs = info.events;
  evs.forEach((e, i) => {
    const p = at[e.id];
    if (!p || p.D == null) return;
    const {D, F, cx} = p;
    const parent = p.g;
    const next = evs[i + 1] && at[evs[i + 1].id];
    const nextSame = next && next.system === p.system && next.measure === p.measure && next.cx != null;
    const end = nextSame ? next.cx - next.w / 2 : p.end;
    if (e.rest) svg('text', {x: cx, y: D, 'font-size': F, 'text-anchor': 'middle', class: 'jp-0'}, parent, '0');
    if (e.acc && !e.held) svg('text', {x: cx - p.w / 2 - 0.04 * F, y: D - 0.38 * F, 'font-size': 0.62 * F, 'text-anchor': 'end'}, parent, e.acc);
    for (let k = 0; k < e.dots; k++) svg('circle', {cx: cx + p.w / 2 + 0.16 * F + k * 0.2 * F, cy: D - 0.27 * F, r: 0.065 * F}, parent);
    const lines = e.held ? 0 : e.lines;
    for (let k = 0; k < lines; k++) {
      const joined = e.join[k] && nextSame;
      const x1 = cx - 0.3 * F, x2 = joined ? next.cx - 0.3 * F : cx + 0.3 * F;
      svg('rect', {x: x1, y: D + 0.13 * F + k * 0.16 * F, width: Math.max(1, x2 - x1), height: 0.05 * F}, parent);
    }
    if (!e.rest && !e.held) {
      for (let k = 0; k < -e.oct; k++) svg('circle', {cx, cy: D + (lines ? 0.13 + lines * 0.16 + 0.1 : 0.2) * F + k * 0.2 * F, r: 0.065 * F}, parent);
      for (let k = 0; k < e.oct; k++) svg('circle', {cx, cy: D - 0.84 * F - k * 0.2 * F, r: 0.065 * F}, parent);
    }
    // the beats it is held for: dashes (a rest: more 0s), spread between it and the next note
    const more = e.rest ? e.rests - 1 : e.dashes;
    for (let k = 1; k <= more; k++) {
      const x = cx + (end - cx) * k / (more + 1);
      svg('text', {x, y: D, 'font-size': F, 'text-anchor': 'middle'}, parent, e.rest ? '0' : '–');
    }
  });
}

// ---- Jianpu: the digits on their own, with the chords above and the words below ----
// Laid out like Chords only (the lines of the words, chartData in sheet.js), a column for each note and for each beat it is held
// (a dash, which may carry the chord of that beat); a bar breaks across the width of the screen only when it is wider than a line. The underlines and dots are
// plain CSS, so the page reflows (and prints) without measuring; only the arcs (ties, slurs, triplets) are measured and drawn over it.

const div = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};
const CJK = /[　-鿿＀-￯]/;

// data: chartData(doc, true) of sheet.js: lines of events (note and rest with id, bar, onset in the meter's unit, chords with their
// tstamps, syllables) and marks; info: readJianpu of the same sheet
export function renderJianpuView(container, data, info, {scale = 1, width = 0} = {}) {
  const root = div('div', 'jp');
  root.style.fontSize = scale + 'em';
  if (width) root.style.width = width + 'px';
  let barEl = null, barNo = 0;
  const shownKey = {}, index = new Map(info.events.map((e, i) => [e, i]));
  // the piece ends with a double bar
  const marks = data.lines.flat().filter((it) => it.mark && it.cls === 'bar');
  if (marks.length && marks[marks.length - 1].mark === '|') marks[marks.length - 1].mark = '‖';
  data.lines.forEach((items) => {
    const line = div('div', 'jp-line');
    const used = [];
    items.forEach((it) => { (it.syl || []).forEach((s, v) => { if (s) used[v] = true; }); });
    const rows = [];
    for (let r = 0; r < data.verseCount; r++) if (used[r]) rows.push(r);
    if (!rows.length) rows.push(0);
    barEl = null;
    const openBar = (bar) => {
      if (barEl && barNo === bar) return;
      barEl = div('span', 'jp-bar');
      barEl.dataset.bar = String(bar);
      barNo = bar;
      line.appendChild(barEl);
      const b = info.bars[bar - 1];
      // a new key or time signature where it changes (the first is in the heading)
      if (b && !shownKey[bar] && bar > 1 && (b.keyChange || b.meterChange)) {
        shownKey[bar] = true;
        barEl.appendChild(div('span', 'jp-mark box', [b.keyChange ? '1=' + keyName(b.tonic) : '', b.meterChange ? meterText(b.meter) : ''].filter(Boolean).join(' ')));
      }
    };
    items.forEach((it) => {
      if (it.mark) {
        if (it.cls === 'bar' || it.cls === 'rpt') { line.appendChild(div('span', 'jp-barline', it.mark)); barEl = null; barNo = 0; }
        else { barEl = null; barNo = 0; line.appendChild(div('span', 'jp-mark ' + it.cls, it.mark)); }
        return;
      }
      const e = info.byId[it.id];
      if (!e) return;
      openBar(it.bar);
      const unitQ = 4 / (it.unit || 4);   // the meter's unit in quarters
      const more = e.rest ? e.rests - 1 : e.held ? Math.max(0, Math.round(e.q) - 1) : e.dashes;
      // the chords over the beats of the note: the digit's, then each dash's
      const beatChords = Array.from({length: more + 1}, () => []);
      for (const [ts, text] of it.chordAt || []) {
        const j = Math.max(0, Math.min(more, Math.floor(((ts - it.onset) * unitQ) + 1e-6)));
        beatChords[j].push(text);
      }
      for (let j = 0; j <= more; j++) {
        const col = div('span', 'jp-col');
        if (j === 0) { col.id = e.id; if (it.tags && it.tags.length) col.classList.add('tagged'); }
        const ch = div('span', 'jp-ch');
        if (j === 0) (it.tags || []).forEach((t) => ch.appendChild(div('span', 'tag', t)));
        ch.appendChild(document.createTextNode(beatChords[j].join('  ')));
        col.appendChild(ch);
        const n = div('span', 'jp-n');
        const d = div('span', 'jp-d');
        if (j === 0 && !e.held) {
          d.textContent = e.digit;
          if (e.acc) d.appendChild(div('i', 'jp-acc', e.acc));
          if (e.dots) d.appendChild(div('i', 'jp-aug', '·'.repeat(e.dots)));
          if (e.fermata) {
            const f = div('i', 'jp-ferm');
            f.style.setProperty('--o', String(Math.max(0, e.oct)));
            n.appendChild(f);
            line.classList.add('has-ferm');
          }
          for (let k = 0; k < Math.abs(e.oct); k++) {
            const dot = div('i', e.oct > 0 ? 'jp-up' : 'jp-down');
            dot.style.setProperty('--k', String(k));
            dot.style.setProperty('--l', String(e.lines));
            n.appendChild(dot);
          }
          for (let k = 0; k < e.lines; k++) {
            const u = div('i', 'jp-u');
            u.style.setProperty('--k', String(k));
            const prev = info.events[index.get(e) - 1];
            if (prev && prev.join[k] && prev.bar === e.bar) u.classList.add('from');
            if (e.join[k]) u.classList.add('to');
            n.appendChild(u);
          }
        } else d.textContent = e.rest ? '0' : '–';
        n.appendChild(d);
        col.appendChild(n);
        rows.forEach((v) => {
          const s = j === 0 ? (it.syl || [])[v] : null;
          const ly = div('span', 'jp-ly' + (s && CJK.test(s.text) ? ' cjk' : ''), s ? s.text + (s.dash ? '-' : '') : '');
          col.appendChild(ly);
        });
        barEl.appendChild(col);
      }
    });
    root.appendChild(line);
  });
  container.innerHTML = '';
  container.appendChild(root);
  drawArcs(root, info);
  return root;
}

// ties and slurs (and a triplet's 3) as arcs over the digits, measured once the columns are laid out
export function drawArcs(root, info) {
  root.querySelectorAll('svg.jp-arcs').forEach((s) => s.remove());
  if (!root.offsetParent && !root.getClientRects().length) return;
  const base = root.getBoundingClientRect();
  const layer = document.createElementNS(SVG_NS, 'svg');
  layer.setAttribute('class', 'jp-arcs');
  layer.setAttribute('width', String(Math.ceil(base.width)));
  layer.setAttribute('height', String(Math.ceil(base.height)));
  const digit = (id) => { const c = id && root.querySelector('[id="' + id + '"] .jp-d'); return c ? c.getBoundingClientRect() : null; };
  const arc = (a, b, label) => {
    const lift = Math.max(4, a.height * 0.35);
    const same = Math.abs(a.top - b.top) < 2;
    const pieces = same ? [[a.left + a.width * 0.25, b.right - b.width * 0.25, a.top]]
      : [[a.left + a.width * 0.25, base.right - 2, a.top], [base.left + 2, b.right - b.width * 0.25, b.top]];
    for (const [x1, x2, top] of pieces) {
      const y = top - base.top - a.height * 0.05, X1 = x1 - base.left, X2 = x2 - base.left;
      svg('path', {d: `M${X1.toFixed(1)} ${y.toFixed(1)} Q${((X1 + X2) / 2).toFixed(1)} ${(y - lift * 2).toFixed(1)} ${X2.toFixed(1)} ${y.toFixed(1)}`}, layer);
      if (label && same) svg('text', {x: ((X1 + X2) / 2).toFixed(1), y: (y - lift * 1.1).toFixed(1), 'text-anchor': 'middle', class: 'jp-3'}, layer, label);
    }
  };
  const evs = info.events;
  evs.forEach((e, i) => {
    const next = evs[i + 1];
    if (e.tieOut && next && !next.held) { const a = digit(e.id), b = digit(next.id); if (a && b) arc(a, b); }
    if (e.tuplet && e.tuplet.first) {
      let j = i;
      while (j < evs.length - 1 && !(evs[j].tuplet && evs[j].tuplet.last)) j++;
      const a = digit(e.id), b = digit(evs[j].id);
      if (a && b) arc(a, b, String(e.tuplet.num));
    }
  });
  for (const [s, t] of info.slurs) {
    const a = digit(s), b = digit(t);
    if (a && b) arc(a, b);
  }
  root.appendChild(layer);
}
