// Simpler chords for the piano sheet ("Simplify" in the toolbar, two levels). Only what is shown changes: the sheet, its
// chord edits and what plays stay as they are. Pure functions on plain bars, so that it runs in node as well (tests/simplify.mjs).
//
// A bar is {unit, count, len, events: [{onset, len, pc, mel}], chords: [[tstamp, text]], fifths}: the meter, the bar's length, its
// melody notes (pitch class, in the meter's unit from beat 1), its chords, as sheet.js scanBars reads them, and the key signature.
//
// Both levels keep the chords themselves: every major, minor and seventh chord is one a player knows, and the ones outside the
// key's main chords (iii, bVII, a secondary dominant) are often what a song is known by (2026-12-25; before, Easy put a main chord
// in place of iii, vii and the borrowed ones). Only a diminished or augmented chord is colour, which Easy replaces.
//
//   Medium   light touch-ups: the same chords at the same places, in a simple shape (a triad or a plain seventh) with their
//            slash bass; a chord equal to the one before it is not written again. (Until 2026-11-28 a bar had at most three
//            changes; no more.) A sheet with its four voices has hand-made Medium chords and does not use this (sheet.js levelOf).
//   Easy     plain triads and simple dominant sevenths in root position, no slash bass; a colour chord becomes the main chord that shares most of its notes
//            and holds the melody best. Since 2026-12-20 also a chord a guitar can strum (the guitar sheet opens on Easy): at most
//            one chord a bar in 2/4, at most two in 4/4 and 6/4 (the bar's first beat and its middle) and in 3/4 (beats 1 and 3,
//            since 2026-12-25: with one a bar the change on beat 3 was lost, and the chord went on under a tune that had left it).
//            Where the beat is long, a half note or a dotted quarter (2/2, 3/2, 4/2, 6/8, 9/8, 12/8), every beat may have its chord (since 2026-12-25: a bar of 3/2 lasts as long as one of 4/4, and
//            with one chord a bar the slow hymns, E21, could not be recognized: their changes are on beats 2 and 3). Each
//            slot takes, of the chords that sound in it, the one that holds its melody best (the note on the slot's first beat
//            above all; the chord that goes on from before when it holds it as well), so a chord written on the last beat of a
//            bar that goes on into the next (an anticipation: D, then A on beat 3 under the note that leads into the next bar)
//            moves to the next bar's first beat. One exception: V to I, where the I comes on a slot's first beat (or is the
//            hymn's last chord), keeps its V on the V's own beat, anywhere in the hymn (the classic hymns' cadence, an easy change
//            to strum); not an I V I inside one bar, unless the first I has the fifth in the bass (C/G G C: a cadence, where V takes
//            the I/5's beat), and one chord more than the slots at most. Every chord is on a beat (in 3/2 and 4/2 that V may be on a
//            quarter), the hymn ends on its last chord, and no chord is added that the sheet does not have. A major II or II7 resolving
//            to V on a slot start (a half cadence, e.g. G -> C in F) is kept the same way: when preceded by V/5 in the same bar
//            (C/G -> G -> C), II(7) takes V/5's beat so Easy shows II(7) | V instead of V II(7) | V; otherwise II(7) stays on its own
//            beat (not a V II(7) V neighbour in one bar). A 2-5-1 or 4-5-1 of the home key (a chord on the 2nd or 4th degree, then V
//            or V7, then I landing on a slot start or the hymn's last chord) stays whole, each chord on its beat, where the sheet has
//            the three on beats. In a full 4/4 bar whose only Easy chord is on beat 3, that chord pulls to beat 1 when beats 1-2 don't
//            clash (cadential 6/4 on beat 1, Medium starts on that chord, or beats 1-2 melody notes are chord tones or soft 6th/9th).

export const LEVELS = ['medium', 'easy'];

const NAT = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const ALT = {'♭': -1, '♯': 1, '𝄫': -2, '𝄪': 2, b: -1, '#': 1};
const SHAPES = {M: [0, 4, 7], m: [0, 3, 7], d: [0, 3, 6], a: [0, 4, 8], 7: [0, 4, 7, 10]};
const SUFFIX = {M: '', m: 'm', d: '°', a: '+', 7: '7'};
const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const CHORD = /^([A-G])(𝄫|𝄪|♭|♯|b|#)?(.*?)(?:\/([A-G])(𝄫|𝄪|♭|♯|b|#)?)?$/;
const MAX_MEDIUM = 3;   // chord changes in a bar of four beats or more (fewer beats: two)

// "B♭m7/E" -> {pc: 10, spell: 'B♭', type: 'm'}; null when it is not a chord (N.C., a word)
export function shapeOf(text) {
  const m = CHORD.exec((text || '').replace(/\s+/g, ''));
  if (!m) return null;
  const q = m[3] || '', pc = ((NAT[m[1]] + (ALT[m[2]] || 0)) % 12 + 12) % 12;
  let type = 'M';
  if (/^(dim|°|ø|m7♭5|m7b5)/.test(q)) type = 'd';
  else if (/^(aug|\+)/.test(q)) type = 'a';
  else if (/^(m(?!aj|a)|min)/.test(q)) type = 'm';
  else if (/^(7|9|11|13)/.test(q)) type = '7';
  const sp = (l, a) => l + (a ? ({b: '♭', '#': '♯'}[a] || a) : '');
  const out = {pc, spell: sp(m[1], m[2]), type};
  if (m[4]) { out.bass = ((NAT[m[4]] + (ALT[m[5]] || 0)) % 12 + 12) % 12; out.bassSpell = sp(m[4], m[5]); }
  return out;
}

const tones = (c) => SHAPES[c.type].map((i) => (c.pc + i) % 12);

// the key: its tonic and whether it is minor (the key signature's major key, or its relative minor when the hymn ends there)
export function keyOf(bars) {
  const all = [];
  bars.forEach((b) => b.chords.forEach(([, t]) => { const c = shapeOf(t); if (c) all.push(c); }));
  const f = bars.find((b) => b.fifths != null);
  let major = f ? ((f.fifths * 7) % 12 + 12) % 12 : null;
  const last = all.length ? all[all.length - 1] : null;
  if (major == null) {   // no key signature: the last chord is the tonic
    if (!last) return null;
    return {tonic: last.pc, minor: last.type === 'm', flats: last.spell.includes('♭') || last.spell === 'F'};
  }
  const minor = !!last && last.pc === (major + 9) % 12;
  return {tonic: minor ? (major + 9) % 12 : major, minor, flats: f.fifths < 0};
}

// the main chords of a key: [{pc, type}] on its 1st, 2nd, 4th, 5th and 6th degrees
function mainChords(key) {
  const t = key.tonic, at = (iv, type) => ({pc: (t + iv) % 12, type});
  return key.minor ? [at(0, 'm'), at(2, 'd'), at(5, 'm'), at(7, 'M'), at(8, 'M')] : [at(0, 'M'), at(2, 'm'), at(5, 'M'), at(7, 'M'), at(9, 'm')];
}

export function simplifyBars(bars, level, skip) {
  skip = skip || new Set();
  const out = bars.map(() => null);
  const key = keyOf(bars);
  if (!key) return out;
  const main = mainChords(key);
  const spellings = {};
  bars.forEach((b) => b.chords.forEach(([, t]) => { const c = shapeOf(t); if (c && !(c.pc in spellings)) spellings[c.pc] = c.spell; }));
  const spellPc = (pc) => spellings[pc] || (key.flats ? FLATS : SHARPS)[pc];

  // every chord of the hymn in order: {bar, t, text, c, from, to (in quarters from the bar's start), role}
  const list = [];
  bars.forEach((b, i) => {
    const parsed = b.chords.map(([t, text]) => [t, text, shapeOf(text)]).sort((p, q) => p[0] - q[0]);   // (a sheet may list them out of order)
    const unknown = skip.has(i) || parsed.some((p) => !p[2]);
    const lenQ = b.len * 4 / b.unit;
    parsed.forEach(([t, text, c], k) => list.push({bar: i, t, text, c, unknown,
      from: (t - 1) * 4 / b.unit, to: k + 1 < parsed.length ? (parsed[k + 1][0] - 1) * 4 / b.unit : lenQ}));
  });
  list.forEach((x) => { if (!x.unknown) x.role = x.c.type === 'd' || x.c.type === 'a' ? 'colour' : 'main'; });

  // the melody under a chord: [pitch class, weight in quarters]
  const melody = (x) => {
    const b = bars[x.bar], notes = [];
    melodyEvents(b).forEach((e) => {
      const a = (e.onset - 1) * 4 / b.unit, z = a + e.len * 4 / b.unit, w = Math.min(z, x.to) - Math.max(a, x.from);
      if (w > 1e-6) notes.push([e.pc, w * (Math.abs(a - x.from) < 1e-6 ? 1.5 : 1)]);
    });
    return notes;
  };

  list.forEach((x) => {
    if (x.unknown) return;
    x.out = x.c.spell + SUFFIX[x.c.type] + (x.c.bass != null && x.c.bass !== x.c.pc ? '/' + x.c.bassSpell : '');
  });

  // Medium: per bar, the chords where they change, at most MAX_MEDIUM changes
  let prev = null;   // the chord the bar before ended on
  const kept = bars.map((b, i) => {
    const mine = list.filter((x) => x.bar === i);
    if (!mine.length) return null;   // no chord here: the one before goes on
    if (mine.some((x) => x.unknown)) { prev = null; return null; }
    let res = [];
    mine.forEach((x) => { if ((res.length ? res[res.length - 1].out : null) !== x.out) res.push(Object.assign({}, x)); });
    // no limit on the changes since 2026-11-28 (the chords in simple shapes are simple enough); MAX_MEDIUM stays for the tools
    const max = Infinity;
    const changes = () => res.length - (res.length && res[0].out === prev ? 1 : 0);
    // what goes first: colour (the shortest first), then a change of the bass only; never the first chord of the bar,
    // a chord that changes the harmony
    const rank = (x, k) => (k === 0 ? null : x.role === 'colour' ? 0 : res[k - 1].c.pc === x.c.pc ? 1 : null);
    while (changes() > max) {
      let pick = -1;
      res.forEach((x, k) => {
        const r = rank(x, k);
        if (r == null) return;
        if (pick < 0 || r < rank(res[pick], pick) || (r === rank(res[pick], pick) && x.to - x.from < res[pick].to - res[pick].from)) pick = k;
      });
      if (pick < 0) break;
      res[pick - 1].to = res[pick].to;
      res.splice(pick, 1);
      res = res.filter((x, k) => k === 0 || x.out !== res[k - 1].out);
    }
    prev = res.length ? res[res.length - 1].out : prev;
    return {mine, res};
  });

  if (level === 'easy') {
    const flat = [];
    kept.forEach((k) => { if (k) k.res.forEach((x) => flat.push(x)); else flat.push({unknown: true}); });
    // each chord as a plain triad or simple dominant seventh (no slash bass); a colour chord as the main chord nearest to it
    flat.forEach((x) => {
      if (x.unknown) return;
      let c = {pc: x.c.pc, type: x.c.type};
      if (x.role === 'colour') {
        const own = tones(x.c), notes = melody(x);
        let best = null;
        main.filter((m) => m.type !== 'd').forEach((m) => {   // never a diminished chord in place of another: it is no easier
          const t = tones(m);
          const score = 2 * own.filter((p) => t.includes(p)).length + notes.reduce((s, [pc, w]) => s + (t.includes(pc) ? w : 0), 0)
            + (t.includes(x.c.bass != null ? x.c.bass : x.c.pc) ? 0.5 : 0);
          if (!best || score > best.score) best = {score, c: m};
        });
        c = best.c;
      }
      x.out = (c.pc === x.c.pc ? x.c.spell : spellPc(c.pc)) + SUFFIX[c.type];
      x.pcOut = c.pc;
    });
    return easyBars(bars, flat, key, skip, out);
  }

  // the chords of each bar, written where they change
  let before = null;
  kept.forEach((k, i) => {
    if (!k) return;
    const texts = [];
    k.res.forEach((x) => { if ((texts.length ? texts[texts.length - 1][1] : null) !== x.out) texts.push([x.t, x.out]); });
    const orig = bars[i].chords.slice().sort((p, q) => p[0] - q[0]);
    if (texts.length !== orig.length || texts.some(([t, o], j) => o !== orig[j][1] || t !== orig[j][0])) out[i] = texts;
    before = texts.length ? texts[texts.length - 1][1] : before;
  });
  return out;
}

// ---- Easy: a chord a slot (2026-12-20) ----

// the slots of a bar, in quarters from its start: every beat where the beat is long (a half note or a dotted quarter: 2/2, 3/2,
// 4/2, 6/8, 9/8, 12/8); else the bar's first beat and its middle in a bar of four beats or six (4/4, 6/4), beats 1 and 3 in 3/4,
// and one slot in any other (2/4); a short bar (a pickup) is one slot, or its long beats
function slotsOf(b) {
  const full = b.count * 4 / b.unit, lenQ = b.len * 4 / b.unit;
  const compound = b.unit === 8 && b.count % 3 === 0 && b.count > 3;
  if (compound || b.unit === 2) {
    const beat = pulseQ(b), res = [];
    for (let q = 0; q < lenQ - 1e-6; q += beat) res.push(q);
    return res.length ? res : [0];
  }
  if (b.unit === 4 && b.count === 3 && lenQ >= full - 1e-6) return [0, 2];
  const pulses = b.count;
  const two = pulses % 2 === 0 && full >= 3 - 1e-6 && lenQ >= full - 1e-6;
  return two ? [0, full / 2] : [0];
}
const pulseQ = (b) => (b.unit === 8 && b.count % 3 === 0 && b.count > 3 ? 1.5 : 4 / b.unit);

// the melody of the sheet: the notes of its first voice (a four-part sheet also lists the alto, tenor and bass: mel false)
const melodyEvents = (b) => b.events.filter((e) => e.pc != null && e.mel !== false);

function easyBars(bars, flat, key, skip, out) {
  // where each bar starts, in quarters from the start of the hymn
  const start = [];
  let at = 0;
  bars.forEach((b) => { start.push(at); at += b.len * 4 / b.unit; });
  const end = at;
  const barred = (i) => skip.has(i) || !bars[i].chords.every(([, t]) => shapeOf(t));   // an edited bar, or a chord this cannot read: as it is

  // the chords in Easy shape on the hymn's time line: {from, to, out, pc, bass, bassFrom}
  const line = [];
  flat.forEach((x) => {
    if (x.unknown || x.bar == null) return;
    const from = start[x.bar] + x.from;
    if (line.length && line[line.length - 1].out === x.out) {
      line[line.length - 1].bass = x.c.bass;
      line[line.length - 1].bassFrom = from;
      return;
    }   // the bass it ends on: C, then C/G (keep bassFrom so V/5 knows its own onset)
    line.push({from, out: x.out, pc: x.pcOut, bass: x.c.bass, bassFrom: from});
  });
  line.forEach((c, k) => { c.to = k + 1 < line.length ? line[k + 1].from : end; });
  if (!line.length) return out;
  const inEffect = (t) => { let c = null; for (const x of line) { if (x.from <= t + 1e-6) c = x; else break; } return c; };
  const pcsOf = (text) => { const c = shapeOf(text); return c ? tones(c) : []; };

  // the melody notes, on the same time line: {from, to, pc}
  const notes = [];
  bars.forEach((b, i) => melodyEvents(b).forEach((e) => {
    const from = start[i] + (e.onset - 1) * 4 / b.unit;
    notes.push({from, to: from + e.len * 4 / b.unit, pc: e.pc});
  }));

  // per bar, the chords of its slots: [[quarter in the bar, chord text]]
  const chosen = bars.map(() => null);
  let prev = null;   // the chord that sounds before this slot
  bars.forEach((b, i) => {
    if (barred(i)) { if (b.chords.length || skip.has(i)) prev = null; return; }   // it shows chords of its own: the next bar writes its chord again, also the one from before
    const lenQ = b.len * 4 / b.unit, pq = pulseQ(b), slots = slotsOf(b), res = [];
    slots.forEach((s0, k) => {
      const a = start[i] + s0, z = start[i] + (k + 1 < slots.length ? slots[k + 1] : lenQ);
      if (z - a < 1e-6) return;
      const cands = [];
      const cur = inEffect(a);
      if (cur) cands.push(cur.out);
      line.forEach((c) => { if (c.from > a + 1e-6 && c.from < z - 1e-6 && !cands.includes(c.out)) cands.push(c.out); });
      if (!cands.length) return;
      const score = (text) => {
        const t = pcsOf(text);
        let sc = 0;
        notes.forEach((n) => {
          const w = Math.min(n.to, z) - Math.max(n.from, a);
          if (w < 1e-6) return;
          const on = n.from - start[i];
          const weight = Math.abs(n.from - a) < 1e-6 || n.from < a ? 3 : Math.abs(on / pq - Math.round(on / pq)) < 1e-6 ? 1.5 : 1;   // the slot's first note (or the one held into it) counts most
          sc += (t.includes(n.pc) ? 1 : -1) * w * weight;
        });
        line.forEach((c) => { if (c.out === text) sc += 0.5 * Math.max(0, Math.min(c.to, z) - Math.max(c.from, a)); });   // how long it sounds here
        if (text === prev) sc += 0.75;   // a chord that goes on is no change
        if (cur && text === cur.out) sc += 0.25;
        return sc;
      };
      let best = cands[0], bestScore = score(best);
      cands.slice(1).forEach((c) => { const v = score(c); if (v > bestScore + 1e-9) { best = c; bestScore = v; } });
      if (best !== prev) res.push([s0, best]);
      prev = best;
    });
    chosen[i] = res;
  });

  const barAt = (t) => bars.findIndex((b, i) => start[i] <= t + 1e-6 && t < start[i] + b.len * 4 / b.unit - 1e-6);
  // the chord the reader sees at a time, and before a bar (from the bars worked out so far; a bar left as it is, its own last chord)
  const shownBefore = (i) => {
    for (let j = i - 1; j >= 0; j--) {
      if (chosen[j] && chosen[j].length) return chosen[j][chosen[j].length - 1][1];
      if (!chosen[j] && (bars[j].chords.length || skip.has(j))) return null;
    }
    return null;
  };
  const shownAt = (t) => {
    const i = barAt(t);
    if (i < 0 || !chosen[i]) return null;
    let c = shownBefore(i);
    chosen[i].forEach(([s0, x]) => { if (start[i] + s0 <= t + 1e-6) c = x; });
    return c;
  };

  // the bars left as they are (edited, N.C.) are not on the line, but the bars before them still lead into their chords
  const own = [];
  bars.forEach((b, i) => {
    if (!barred(i)) return;
    b.chords.forEach(([t, text]) => { const c = shapeOf(text); own.push({from: start[i] + (t - 1) * 4 / b.unit, pc: c ? c.pc : null, type: c ? c.type : null, own: true}); });
  });
  own.sort((p, q) => p.from - q.from);

  const last = line[line.length - 1];
  const lastBar = barAt(last.from);
  const lastType = (shapeOf(last.out) || {}).type;
  const ends = !own.some((c) => c.from > last.from && (c.pc !== last.pc || c.type !== lastType));   // it is the hymn's last chord, not one before a later bar left as it is

  // V to I (2026-12-20: the classic hymns' cadence, and an easy change to strum): where the I comes on a slot's first beat (a
  // bar's first beat or its middle), the V before it is shown on its own beat even where the slot did not keep it. An I that
  // comes on a weak beat and goes on into the next bar is an anticipation: it moves to the next bar as any chord does.
  const dom = (key.tonic + 7) % 12;
  const cap = (j) => slotsOf(bars[j]).length + 1;   // one chord more than the slots allow, at most (the last cadence's bar too)
  const changes = (j) => chosen[j].filter((x, i, r) => (i === 0 ? shownBefore(j) !== x[1] : x[1] !== r[i - 1][1])).length;
  for (let k = line.length - 1; k >= 0; k--) {   // from the end: the V that ends a phrase first, where two would crowd a bar
    const v = line[k], after = own.find((c) => c.from > v.from), one = after && !(k + 1 < line.length && line[k + 1].from < after.from) ? after : line[k + 1];
    if (!one || v.pc !== dom || one.pc !== key.tonic) continue;
    const ib = barAt(one.from), vb = barAt(v.from);
    if (ib < 0 || vb < 0 || !chosen[vb] || (!one.own && !chosen[ib]) || ib - vb > 1) continue;
    const arrives = one.own ? k === line.length - 1 && one === own[own.length - 1] : one === last && ends;
    if (!arrives && !slotsOf(bars[ib]).some((s0) => Math.abs(start[ib] + s0 - one.from) < 1e-6)) continue;   // the I on a weak beat (the hymn's last chord is always an arrival)
    const pcOf = (s) => { const c = shapeOf(s); return c ? c.pc : null; };
    if (one.own ? pcOf(shownBefore(ib)) === v.pc : pcOf(shownAt(one.from)) !== one.pc || pcOf(shownAt(one.from - 1e-3)) === v.pc) continue;   // the slot chose another chord there, or the V is shown
    const before = line[k - 1], sixFour = !!before && before.pc === key.tonic && before.bass === dom && barAt(before.bassFrom) === vb;   // I/5 V I in the same bar
    if (ib === vb && !sixFour && shownAt(v.from - 1e-3) === one.out) continue;   // I V I in one bar: the V is a neighbour, not a cadence
    const pq = bars[vb].unit === 2 ? 1 : pulseQ(bars[vb]);
    const rawAt = sixFour ? before.bassFrom : v.from;
    const q = Math.floor((rawAt - start[vb]) / pq + 1e-6) * pq, at = start[vb] + q;   // on its beat, where a guitar strums (a quarter where the beat is a half note: on the half it would come before the tune does)
    if (at >= one.from - 1e-6) continue;
    const saved = [chosen[vb], chosen[ib]];
    // the V from its beat up to the I, the I where it comes
    for (const j of new Set(one.own ? [vb] : [vb, ib])) chosen[j] = chosen[j].filter(([s0]) => { const t = start[j] + s0; return t < at - 1e-6 || t > one.from - 1e-6; });
    chosen[vb] = chosen[vb].concat([[q, v.out]]).sort((x, y) => x[0] - y[0]);
    if (!one.own && !chosen[ib].some(([s0]) => Math.abs(start[ib] + s0 - one.from) < 1e-6)) chosen[ib] = chosen[ib].concat([[one.from - start[ib], one.out]]).sort((x, y) => x[0] - y[0]);
    if (changes(vb) > cap(vb) || (!one.own && changes(ib) > cap(ib))) { chosen[vb] = saved[0]; chosen[ib] = saved[1]; }
  }
  // II(7) to V (2026-12-30: secondary dominant half cadence, e.g. G -> C in F major): works like V to I.
  // Type 1: preceded by cadential V/5 in the same bar (C/G -> G -> C in C21/E24, Eb/Bb -> Bb7 -> Eb in E1):
  //   II(7) replaces V/5 at V/5's beat so Easy shows II(7) | V instead of V II(7) | V.
  // Type 2: plain II(7) -> V (no V/5): II(7) stays on its own beat (only when it starts on a beat, or a quarter in 3/2 & 4/2,
  //   so a late pickup chord is never pulled back over another chord). Skips intra-bar V II(7) V neighbours.
  const two = (key.tonic + 2) % 12, four = (key.tonic + 5) % 12;
  const typeOf = (c) => (c.own ? c.type : (shapeOf(c.out) || {}).type);
  const pcOf = (s) => { const c = shapeOf(s); return c ? c.pc : null; };
  for (let k = line.length - 1; k >= 0; k--) {
    const v = line[k], after = own.find((c) => c.from > v.from);
    const one = after && !(k + 1 < line.length && line[k + 1].from < after.from) ? after : line[k + 1];
    const vt = typeOf(v), ot = one ? typeOf(one) : null;
    if (!one || v.pc !== two || (vt !== 'M' && vt !== '7') || one.pc !== dom || (ot !== 'M' && ot !== '7')) continue;
    const ib = barAt(one.from), vb = barAt(v.from);
    if (ib < 0 || vb < 0 || !chosen[vb] || (!one.own && !chosen[ib]) || ib - vb > 1) continue;
    if (!slotsOf(bars[ib]).some((s0) => Math.abs(start[ib] + s0 - one.from) < 1e-6)) continue;
    if (one.own ? pcOf(shownBefore(ib)) === v.pc : pcOf(shownAt(one.from)) !== one.pc || pcOf(shownAt(one.from - 1e-3)) === v.pc) continue;
    const before = line[k - 1];
    const sixFour = !!before && before.pc === dom && before.bass === two && barAt(before.bassFrom) === vb;
    if (ib === vb && !sixFour && shownAt(v.from - 1e-3) === one.out) continue;
    const pq = bars[vb].unit === 2 ? 1 : pulseQ(bars[vb]);
    const rawAt = sixFour ? before.bassFrom : v.from;
    const beats = (rawAt - start[vb]) / pq;
    if (!sixFour && Math.abs(beats - Math.round(beats)) > 1e-6) continue;   // Type 2: only when II(7) starts on a beat (or quarter in 3/2, 4/2)
    const q = Math.floor(beats + 1e-6) * pq, at = start[vb] + q;
    if (at >= one.from - 1e-6) continue;
    const saved = [chosen[vb], chosen[ib]];
    for (const j of new Set(one.own ? [vb] : [vb, ib])) chosen[j] = chosen[j].filter(([s0]) => { const t = start[j] + s0; return t < at - 1e-6 || t > one.from - 1e-6; });
    chosen[vb] = chosen[vb].concat([[q, v.out]]).sort((x, y) => x[0] - y[0]);
    if (!one.own && !chosen[ib].some(([s0]) => Math.abs(start[ib] + s0 - one.from) < 1e-6)) chosen[ib] = chosen[ib].concat([[one.from - start[ib], one.out]]).sort((x, y) => x[0] - y[0]);
    if (changes(vb) > cap(vb) || (!one.own && changes(ib) > cap(ib))) { chosen[vb] = saved[0]; chosen[ib] = saved[1]; }
  }
  // 2-5-1 and 4-5-1 in the home key: the three stay, each on its beat until the next; not where one of them starts between
  // beats, where it would crowd a bar (one chord more than the slots at most), nor where the I is an anticipation (on a weak
  // beat and going on into the next bar). The chords
  // of the bars left as they are count too (as for V to I), so that editing a bar does not change the bars before it
  const barEnd = (j) => start[j] + bars[j].len * 4 / bars[j].unit;
  const onSlot = (j, t) => slotsOf(bars[j]).some((s0) => Math.abs(start[j] + s0 - t) < 1e-6);
  const seen = [];   // every chord of the hymn, a chord that goes on once
  flat.filter((x) => !x.unknown && x.bar != null).map((x) => ({from: start[x.bar] + x.from, pc: x.pcOut, type: (shapeOf(x.out) || {}).type, out: x.out}))   // (not `line`, which joins a chord across an edited bar)
    .concat(own).sort((p, q) => p.from - q.from)
    .forEach((c) => { const l = seen[seen.length - 1]; if (!l || l.pc !== c.pc || l.type !== c.type) seen.push(c); });
  for (let k = seen.length - 1; k > 1; k--) {   // from the end, as above
    const seq = [seen[k - 2], seen[k - 1], seen[k]], [ii, v, one] = seq;
    if ((ii.pc !== two && ii.pc !== four) || v.pc !== dom || (v.type !== 'M' && v.type !== '7') || one.pc !== key.tonic) continue;
    const at = seq.map((c) => ({j: barAt(c.from), t: c.from, c}));
    // only where all three start on a beat (in 3/2 and 4/2 the V may be on a quarter, as above): moved back to a beat, a chord
    // was shown before it sounds, over the chord that the sheet has there
    const onBeat = (x, i) => {
      const b = bars[x.j], beats = (x.t - start[x.j]) / (i === 1 && b.unit === 2 && b.count > 2 ? 1 : pulseQ(b));
      return Math.abs(beats - Math.round(beats)) < 1e-6;
    };
    if (at.some((x) => x.j < 0) || !at.every(onBeat)) continue;
    const arrives = k === seen.length - 1;
    if (!arrives && !onSlot(at[2].j, one.from)) continue;
    const saved = chosen.slice(), written = [];
    at.forEach((x, i) => {
      if (x.c.own || !chosen[x.j]) return;   // it shows chords of its own
      const until = i < 2 ? seq[i + 1].from : x.t + 1e-3;
      for (let j = x.j; j <= (i < 2 ? at[i + 1].j : x.j); j++) {
        if (chosen[j]) chosen[j] = chosen[j].filter(([s0]) => { const t = start[j] + s0; return t < x.t - 1e-6 || t > until - 1e-6; });
      }
      chosen[x.j] = chosen[x.j].concat([[x.t - start[x.j], x.c.out]]).sort((p, q) => p[0] - q[0]);
      written.push(x.j);
    });
    if (written.some((j) => changes(j) > cap(j))) for (let j = at[0].j; j <= at[2].j; j++) chosen[j] = saved[j];
  }
  for (let j = 0; j < chosen.length; j++) if (chosen[j]) chosen[j] = chosen[j].filter((x, i, r) => (i === 0 ? shownBefore(j) !== x[1] : x[1] !== r[i - 1][1]));

  // Pull lone beat-3 chords in full 4/4 bars to beat 1 (2026-12-30): in a sparse bar where beat 1 just holds the bar before
  // and beat 3 is the bar's only Easy chord, changing on beat 1 is more natural to strum when beats 1-2 don't clash:
  //   - Tier 1: beat 1 in Medium is a cadential 6/4 over this chord's root (B♭/F -> F in E634_a1 b15), Medium already starts
  //             the bar on this chord (G/B -> C -> G in E134 b4), or every beat 1-2 melody note is a chord tone.
  //   - Tier 2: every beat 1-2 melody note is a chord tone or a gentle 6th/9th colour (C -> B♭ over E♭ in E634_a1 b6; on minor
  //             triads, 9th only, not major 6th).
  for (let i = 1; i < bars.length; i++) {
    const b = bars[i], res = chosen[i];
    if (!res || res.length !== 1 || Math.abs(res[0][0] - 2) > 1e-6) continue;
    if (b.unit !== 4 || b.count !== 4 || b.len < 4 - 1e-6) continue;
    const ch = res[0][1], c = shapeOf(ch);
    if (!c) continue;
    const t = tones(c);
    const med1 = b.chords.find(([tt]) => Math.abs(tt - 1) < 1e-6);
    const m1 = med1 ? shapeOf(med1[1]) : null;
    const isCad64 = !!m1 && m1.bass === c.pc && ((m1.pc - c.pc + 12) % 12 === 5);
    const sameMed1 = !!m1 && m1.pc === c.pc;
    const firstNotes = melodyEvents(b).filter((e) => e.onset < 3 - 1e-6);
    const softOk = firstNotes.length > 0 && firstNotes.every((n) => {
      if (t.includes(n.pc)) return true;
      const iv = ((n.pc - c.pc) % 12 + 12) % 12;
      return iv === 2 || (c.type !== 'm' && iv === 9);
    });
    if (isCad64 || sameMed1 || softOk) chosen[i] = [[0, ch]];
  }
  for (let j = 0; j < chosen.length; j++) if (chosen[j]) chosen[j] = chosen[j].filter((x, i, r) => (i === 0 ? shownBefore(j) !== x[1] : x[1] !== r[i - 1][1]));

  // the hymn ends on its last chord (its home chord), where the sheet has it
  if (ends && lastBar >= 0 && chosen[lastBar]) {
    const res = chosen[lastBar], shownLast = res.length ? res[res.length - 1][1] : shownBefore(lastBar);
    if (shownLast !== last.out) {
      const pq = pulseQ(bars[lastBar]), q = Math.floor(Math.max(0, last.from - start[lastBar]) / pq + 1e-6) * pq;   // on its beat
      chosen[lastBar] = res.filter(([s0]) => s0 < q - 1e-6).concat([[q, last.out]]);
    }
  }

  // written as tstamps; a bar is listed when its chords differ from the sheet's
  chosen.forEach((res, i) => {
    if (!res) return;
    const b = bars[i];
    const texts = res.map(([q, x]) => [Math.round((1 + q * b.unit / 4) * 1000) / 1000, x]);
    const orig = b.chords.slice().sort((p, q) => p[0] - q[0]);
    if (texts.length !== orig.length || texts.some(([t, o], j) => o !== orig[j][1] || Math.abs(t - orig[j][0]) > 1e-6)) out[i] = texts;
  });
  return out;
}
