// Simpler chords for the piano sheet ("Simplify" in the toolbar, two levels). Only what is shown changes: the sheet, its
// chord edits and what plays stay as they are. Pure functions on plain bars, so that it runs in node as well (tests/simplify.mjs).
//
// A bar is {unit, count, len, events: [{onset, len, pc}], chords: [[tstamp, text]], fifths}: the meter, the bar's length, its
// melody notes (pitch class, in the meter's unit from beat 1), its chords, as sheet.js scanBars reads them, and the key signature.
//
// The chords are weighed by what they do in the key (2026-11-27). The main chords, on the 1st, 2nd, 4th, 5th and 6th degrees
// (I ii IV V vi; in a minor key i ii iv V VI), carry the tune: both levels keep every one of them, at its place, so the hymn
// stays recognizable. A secondary dominant (a major chord or seventh that goes to the chord a fifth below it: E7 -> Am) is
// kept too. The other chords (iii, vii, chromatic and passing chords) are colour.
//
//   Medium   (2026-11-29) a chord for each half of a bar of four beats or more (beats 1 and 3), one for a bar of two or three beats;
//            in a window the chord that sounds longest (one root counts as one chord and a seventh wins; a tie goes to the later chord);
//            a change of the bass only (a walk) is kept where it falls; a bar left with no chord of its own gets a passing chord (the
//            chord before it in second inversion). Triads and plain sevenths with their slash bass.
//   Easy     the same places, plain triads without slash bass (a dominant seventh stays, no passing chord); each main chord and secondary
//            dominant at its place; a colour chord becomes the main chord that shares most of its notes and holds the melody best.
//
// Every sheet has one set of chords, the Original ones (polished by hand where that was done): both levels are worked out from them.

export const LEVELS = ['medium', 'easy'];

const NAT = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const ALT = {'♭': -1, '♯': 1, '𝄫': -2, '𝄪': 2, b: -1, '#': 1};
const SHAPES = {M: [0, 4, 7], m: [0, 3, 7], d: [0, 3, 6], a: [0, 4, 8], 7: [0, 4, 7, 10]};
const SUFFIX = {M: '', m: 'm', d: '°', a: '+', 7: '7'};
const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const CHORD = /^([A-G])(𝄫|𝄪|♭|♯|b|#)?(.*?)(?:\/([A-G])(𝄫|𝄪|♭|♯|b|#)?)?$/;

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
  const main = mainChords(key), mainPcs = new Set(main.map((c) => c.pc));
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
  list.forEach((x, k) => {
    if (x.unknown) return;
    const next = list.slice(k + 1).find((y) => y.c && y.c.pc !== x.c.pc);
    if (mainPcs.has(x.c.pc)) x.role = 'main';
    else if ((x.c.type === 'M' || x.c.type === '7') && next && next.c && (next.c.pc + 7) % 12 === x.c.pc) x.role = 'secondary';
    else x.role = 'colour';
  });

  // the melody under a chord: [pitch class, weight in quarters]
  const melody = (x) => {
    const b = bars[x.bar], notes = [];
    b.events.forEach((e) => {
      if (e.pc == null) return;
      const a = (e.onset - 1) * 4 / b.unit, z = a + e.len * 4 / b.unit, w = Math.min(z, x.to) - Math.max(a, x.from);
      if (w > 1e-6) notes.push([e.pc, w * (Math.abs(a - x.from) < 1e-6 ? 1.5 : 1)]);
    });
    return notes;
  };

  const nameOf = (c) => c.spell + SUFFIX[c.type] + (c.bass != null && c.bass !== c.pc ? '/' + c.bassSpell : '');

  // ---- Medium (2026-11-29): one chord for each half of a bar of four beats or more (beats 1 and 3), one for a bar of two or three
  // beats; the chord of a window is the one that sounds longest in it (the same root counts as one chord and a seventh in it wins;
  // a tie goes to the later chord, which leads on). A change of the bass only (C, C/B, C/A: a walk) is kept where it falls, and so
  // is its chord when it is the same as before. A bar left with no chord of its own gets a passing chord: the chord before it
  // in its second inversion (C/G), when the bar before it had a chord of its own.
  const compound = (b) => b.unit === 8 && b.count % 3 === 0 && b.count > 3;
  const windowsOf = (b) => {
    const lenQ = b.len * 4 / b.unit, bq = compound(b) ? 1.5 : 1, beats = lenQ / bq;
    if (beats >= 4 || (compound(b) && beats >= 2)) return [0, Math.round(beats / 2) * bq, lenQ];
    return [0, lenQ];
  };
  let carry = null, passedBefore = false;   // the chord that sounds into the bar (a shape), and whether the bar before had a passing chord
  const events = bars.map((b, i) => {
    const mine = list.filter((x) => x.bar === i);
    if (mine.some((x) => x.unknown)) { carry = null; passedBefore = false; return null; }
    const wins = windowsOf(b);
    const segs = mine.map((x) => ({from: x.from, to: x.to, x}));
    if (carry && (!segs.length || segs[0].from > 1e-6)) segs.unshift({from: 0, to: segs.length ? segs[0].from : wins[wins.length - 1], x: carry, carried: true});
    const picks = [];
    for (let w = 0; w + 1 < wins.length; w++) {
      const groups = new Map();
      segs.forEach((g) => {
        const ov = Math.min(g.to, wins[w + 1]) - Math.max(g.from, wins[w]);
        if (ov <= 1e-6) return;
        const k = g.x.c.pc, gr = groups.get(k) || {dur: 0, last: 0, seven: false, best: null, bestDur: 0};
        gr.dur += ov; gr.last = Math.max(gr.last, Math.min(g.to, wins[w + 1])); if (g.x.c.type === '7') gr.seven = true;
        if (ov > gr.bestDur + 1e-6) { gr.best = g; gr.bestDur = ov; }
        groups.set(k, gr);
      });
      let pick = null;
      groups.forEach((gr) => { if (!pick || gr.dur > pick.dur + 1e-6 || (Math.abs(gr.dur - pick.dur) < 1e-6 && gr.last >= pick.last)) pick = gr; });
      if (pick) picks.push({q: wins[w], x: pick.best.x, c: Object.assign({}, pick.best.x.c, pick.seven && pick.best.x.c.type === 'M' ? {type: '7'} : {})});
    }
    // a change of the bass only, where it falls (off the window starts too)
    const res = picks.slice();
    let cur = picks.length ? picks[0] : null;
    segs.filter((g) => !g.carried).forEach((g) => {
      const at = g.from;
      const ref = res.filter((r) => r.q <= at + 1e-6).pop() || cur;
      if (!ref || wins.some((q) => Math.abs(q - at) < 1e-6)) return;
      const same = g.x.c.pc === ref.c.pc && g.x.c.type === ref.c.type, bass = (c) => (c.bass != null ? c.bass : c.pc);
      if (same && bass(g.x.c) !== bass(ref.c)) res.push({q: at, x: g.x, c: g.x.c, walk: true});
    });
    res.sort((p, q) => p.q - q.q);
    const kept = res.filter((r, k) => k === 0 ? true : nameOf(r.c) !== nameOf(res[k - 1].c));
    const lastC = res.length ? res[res.length - 1] : null;
    // a bar whose only chord is the one that sounds into it has no chord of its own
    const ownless = !kept.some((r, k) => !(k === 0 && carry && r.q < 1e-6 && nameOf(r.c) === nameOf(carry.c)));
    const evs = ownless ? [] : kept.map((r) => ({q: r.q, x: r.x, c: r.c}));
    if (ownless && carry && !passedBefore && (carry.c.type === 'M' || carry.c.type === 'm')) {   // the passing chord
      const fifth = (carry.c.pc + 7) % 12;
      evs.push({q: wins.length > 2 ? wins[1] : 0, x: carry, c: Object.assign({}, carry.c, {bass: fifth, bassSpell: spellPc(fifth)}), passing: true});
    }
    passedBefore = ownless;
    if (lastC) carry = {c: lastC.c, role: lastC.x.role, from: 0, to: 0, bar: i};
    return evs;
  });
  carry = null;

  const kept = events.map((evs, i) => evs && ({mine: list.filter((x) => x.bar === i), res: evs.map((e) => Object.assign({}, e.x, {t: 1 + e.q * bars[i].unit / 4, c: e.c, out: nameOf(e.c), passing: e.passing, role: e.x.role}))}));

  if (level === 'easy') {
    // Easy: plain triads without slash bass, a dominant seventh stays; a colour chord is the main chord nearest to it
    kept.forEach((k) => {
      if (!k) return;
      k.res = k.res.filter((x) => !x.passing);
      k.res.forEach((x) => {
        let c = {pc: x.c.pc, type: x.c.type};
        if (x.role === 'colour') {
          const own = tones(x.c), notes = x.from == null ? [] : melody(x);
          let best = null;
          main.forEach((m) => {
            const t = tones(m);
            const score = 2 * own.filter((p) => t.includes(p)).length + notes.reduce((s, [pc, w]) => s + (t.includes(pc) ? w : 0), 0)
              + (t.includes(x.c.bass != null ? x.c.bass : x.c.pc) ? 0.5 : 0);
            if (!best || score > best.score) best = {score, c: m};
          });
          c = best.c;
        }
        x.out = (c.pc === x.c.pc ? x.c.spell : spellPc(c.pc)) + SUFFIX[c.type];
      });
    });
  }
  // (a chord equal to the one before it is not written again, across the bars too)
  let before = null;
  kept.forEach((k) => {
    if (!k) { before = null; return; }
    k.res = k.res.filter((x) => { const keep = x.out !== before; before = x.out; return keep; });
  });

  // the chords of each bar, written where they change
  kept.forEach((k, i) => {
    if (!k) return;
    const texts = k.res.map((x) => [Math.round(x.t * 1000) / 1000, x.out]);
    const orig = bars[i].chords.slice().sort((p, q) => p[0] - q[0]);
    if (texts.length !== orig.length || texts.some(([t, o], j) => o !== orig[j][1] || Math.abs(t - orig[j][0]) > 1e-3)) out[i] = texts;
  });
  return out;
}
