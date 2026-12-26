// Live Hard chord enrichment for one-staff lead sheets (Hard / Medium / Easy).
// Pure functions on plain bars (same shape as simplify.js and sheet.js scanBars), so it runs in Node as well
// (tools/web/tests/enrich.mjs). Takes Medium chords and adds Hard harmony — color extensions (m9, 9, 13, maj7,
// add9, 7sus4, m7♭5), secondary dominants, stepwise bass walks, Pachelbel bass lines, hold-breakers, and
// penultimate IV/1 -> iv/1 -> I plagal tags — guarded by a melody-clash scorer and final-cadence protection.
//
// A bar is {unit, count, len, events: [{onset, len, pc, mel}], chords: [[tstamp, text]], fifths}.
// Returns an array of length bars.length where each entry is either null (unchanged) or [[tstamp, text], ...].

const NAT = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const ALT = {'♯': 1, '#': 1, '♭': -1, b: -1, '𝄪': 2, '𝄫': -2, '': 0};
const SHARPS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLATS = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

const KEY_SPELL = {
  '-6': ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'C♭'],
  '-5': ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'],
  '-4': ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'],
  '-3': ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
  '-2': ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
  '-1': ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'],
  '0':  ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
  '1':  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'],
  '2':  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
  '3':  ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
  '4':  ['C', 'C♯', 'D', 'D♯', 'E', 'E♯', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
  '5':  ['C', 'C♯', 'D', 'D♯', 'E', 'E♯', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
  '6':  ['C', 'C♯', 'D', 'D♯', 'E', 'E♯', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'],
};

const QUALITY_IVS = {
  '': [0, 4, 7],
  m: [0, 3, 7],
  '7': [0, 4, 7, 10],
  m7: [0, 3, 7, 10],
  maj7: [0, 4, 7, 11],
  sus4: [0, 5, 7],
  sus2: [0, 2, 7],
  '7sus4': [0, 5, 7, 10],
  '6': [0, 4, 7, 9],
  m6: [0, 3, 7, 9],
  '9': [0, 2, 4, 7, 10],
  m9: [0, 2, 3, 7, 10],
  maj9: [0, 2, 4, 7, 11],
  add9: [0, 2, 4, 7],
  '11': [0, 4, 5, 7, 10],
  m11: [0, 3, 5, 7, 10],
  '13': [0, 4, 7, 9, 10],
  '°': [0, 3, 6],
  '°7': [0, 3, 6, 9],
  'm7♭5': [0, 3, 6, 10],
  '+': [0, 4, 8],
};

const CHORD_RE = /^([A-G])([♯#♭b𝄪𝄫]?)(.*?)(?:\/([A-G])([♯#♭b𝄪𝄫]?))?$/;
const mod12 = (n) => ((n % 12) + 12) % 12;
const isMinorQual = (q) => q.startsWith('m') && !q.startsWith('maj');

export function parseChord(text) {
  const s = (text || '').trim().replace(/\s+/g, '');
  if (!s || s.toUpperCase() === 'N.C.') return null;
  const m = CHORD_RE.exec(s);
  if (!m) return null;
  const root = mod12(NAT[m[1]] + (ALT[m[2]] || 0));
  let qual = m[3] || '';
  if (qual === 'Maj7' || qual === 'M7') qual = 'maj7';
  else if (qual === '2') qual = 'add9';
  else if (qual === 'dim') qual = '°';
  else if (qual === 'dim7') qual = '°7';
  else if (qual === 'm7b5' || qual === 'ø') qual = 'm7♭5';
  else if (qual === 'aug') qual = '+';
  else if (qual === 'sus') qual = 'sus4';
  if (!(qual in QUALITY_IVS)) return null;
  let bass = null;
  if (m[4]) {
    bass = mod12(NAT[m[4]] + (ALT[m[5]] || 0));
    if (bass === root) bass = null;
  }
  return {root, qual, bass};
}

export function formatChord(c, fifths) {
  const f = fifths == null ? 0 : fifths;
  const tbl = KEY_SPELL[String(f)] || (f < 0 ? FLATS : SHARPS);
  let out = tbl[mod12(c.root)] + c.qual;
  if (c.bass != null && mod12(c.bass) !== mod12(c.root)) out += '/' + tbl[mod12(c.bass)];
  return out;
}

// The chords of a bar with the names the sheet writes: A♭ stays A♭ in C major, where the table of the key says G♯. A chord
// that did not change keeps its text; of a changed one, the root and the bass keep their names.
function asWritten(row, orig) {
  return row.map(([t, text]) => {
    const c = parseChord(text);
    if (!c) return [t, text];
    const near = orig.map(([at, x]) => ({at, x, c: parseChord(x), m: CHORD_RE.exec((x || '').trim().replace(/\s+/g, ''))}))
      .filter((o) => o.c).sort((a, z) => Math.abs(a.at - t) - Math.abs(z.at - t));
    const same = near.find((o) => sameChord(o.c, c));
    if (same) return [t, same.x];
    const [, letter, sign, , bassLetter, bassSign] = CHORD_RE.exec(text);
    const root = near.find((o) => o.c.root === c.root);
    let out = (root ? root.m[1] + root.m[2] : letter + sign) + c.qual;
    if (c.bass != null) {
      const bass = near.find((o) => o.c.bass === c.bass), asRoot = near.find((o) => o.c.root === c.bass);
      out += '/' + (bass ? bass.m[4] + bass.m[5] : asRoot ? asRoot.m[1] + asRoot.m[2] : bassLetter + bassSign);
    }
    return [t, out];
  });
}

const effBass = (c) => (c.bass == null ? c.root : c.bass);
const sameChord = (a, b) => a && b && a.root === b.root && a.qual === b.qual && a.bass === b.bass;
const bassStep = (b1, b2) => { const d = mod12(b2 - b1); return d === 1 || d === 2 || d === 10 || d === 11; };

function chordTones(c) {
  const ivs = QUALITY_IVS[c.qual] || [0, 4, 7];
  const s = new Set();
  for (let i = 0; i < ivs.length; i++) s.add(mod12(c.root + ivs[i]));
  return s;
}

function triadTones(c) {
  const ivs = QUALITY_IVS[c.qual] || [0, 4, 7];
  return [mod12(c.root + ivs[0]), mod12(c.root + ivs[1]), mod12(c.root + ivs[2])];
}

function spanNotes(bar, t0, t1) {
  const out = [];
  for (const e of bar.events) {
    if (e.pc == null || e.mel === false) continue;
    const a = Math.max(e.onset, t0), z = Math.min(e.onset + e.len, t1);
    if (z - a > 1e-4) out.push([e, z - a]);
  }
  return out;
}

export function melodyClashScore(bar, t0, t1, chord) {
  const notes = spanNotes(bar, t0, t1);
  if (!notes.length) return 0;
  const tones = chordTones(chord);
  const triad = triadTones(chord);
  const isMaj7 = chord.qual === 'maj7' || chord.qual === 'maj9';
  let score = 0;
  for (let i = 0; i < notes.length; i++) {
    const [e, ov] = notes[i];
    if (!tones.has(e.pc)) {
      const startsHere = Math.abs(e.onset - t0) < 0.02;
      const isShort = e.len <= (bar.unit === 4 ? 0.51 : 1.01);
      const next = i + 1 < notes.length ? notes[i + 1][0] : null;
      const nextResolves = next && tones.has(next.pc) && [1, 2, 10, 11].includes(mod12(next.pc - e.pc));
      if (isShort && !startsHere) continue;
      if (isShort && startsHere && nextResolves && ov <= 0.51) { score += 0.35; continue; }
      const weight = startsHere ? 3.0 : ov >= 1.0 ? 2.0 : 1.0;
      const harsh = triad.some((t) => { const d = mod12(e.pc - t); return d === 1 || d === 11; });
      score += weight * ov * (harsh ? 1.8 : 1.0);
    } else if (isMaj7 && e.pc === chord.root && ov >= 1.0) {
      score += 0.6;
    }
  }
  return score;
}

const fitsCleanly = (bar, t0, t1, chord, maxClash = 0.4) => melodyClashScore(bar, t0, t1, chord) <= maxClash;

function tryUpgrade(bar, t0, t1, oldC, newC, margin = 0.05) {
  const oldSc = melodyClashScore(bar, t0, t1, oldC);
  const newSc = melodyClashScore(bar, t0, t1, newC);
  return newSc <= Math.max(oldSc + margin, 0.35) && newSc <= oldSc + 0.15;
}

function midBeat(b) {
  if (b.count === 4 && (b.unit === 4 || b.unit === 2) && b.len >= b.count - 0.05) return 3.0;
  if (b.count === 6 && (b.unit === 8 || b.unit === 4) && b.len >= b.count - 0.05) return 4.0;
  if (b.count === 12 && b.unit === 8 && b.len >= 11.95) return 7.0;
  if (b.count === 2 && b.unit === 2 && b.len >= 1.95) return 2.0;
  return null;
}

const isPickup = (b, i) => i === 0 && b.len < b.count - 0.05;

function detectKey(bars) {
  const fBar = bars.find((b) => b.fifths != null);
  const fifths = fBar ? fBar.fifths : 0;
  const majorTonic = mod12(fifths * 7);
  let last = null;
  for (let i = bars.length - 1; i >= 0; i--) {
    if (bars[i].chords.length) {
      last = parseChord(bars[i].chords[bars[i].chords.length - 1][1]);
      if (last) break;
    }
  }
  const minor = !!(last && last.root === mod12(majorTonic + 9) && isMinorQual(last.qual));
  return {tonic: minor ? mod12(majorTonic + 9) : majorTonic, minor, fifths};
}

function nextChordAfter(work, i) {
  for (let j = i + 1; j < work.length; j++) {
    if (work[j].length) return parseChord(work[j][0][1]);
  }
  return null;
}

// Enrich a sheet's Medium bars into Hard chords.
// skip: optional Set of bar indices (e.g. user-edited bars) that must stay unchanged.
export function enrichBars(bars, skip) {
  skip = skip || new Set();
  const n = bars.length;
  const out = bars.map(() => null);
  if (!n || !bars.some((b) => b.chords.length)) return out;

  const key = detectKey(bars);
  const scalePc = (semi) => mod12(key.tonic + semi);

  // Working copy of chords per bar, sorted by tstamp
  const work = bars.map((b) => b.chords.slice().sort((a, z) => a[0] - z[0]).map(([t, txt]) => [t, txt]));
  const orig = work.map((row) => row.map(([t, txt]) => [t, txt]));

  // 0. Fix genuine melody clashes on single-chord bars (same rule as arrange_ns.py Step 2)
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    if (skip.has(i) || work[i].length !== 1 || isPickup(b, i)) continue;
    const [t0, txt] = work[i][0];
    if (Math.abs(t0 - 1.0) > 0.05) continue;
    const c = parseChord(txt);
    if (!c) continue;
    const tEnd = 1.0 + b.len;
    const sc = melodyClashScore(b, 1.0, tEnd, c);
    if (sc < 1.2) continue;
    const mid = midBeat(b);
    const rel = mod12(c.root - key.tonic);
    if (rel === 7 && !isMinorQual(c.qual) && mid != null) {
      const pairs = [
        [{root: c.root, qual: '7sus4', bass: c.bass}, {root: c.root, qual: '7', bass: c.bass}],
        [{root: key.tonic, qual: key.minor ? 'm' : '', bass: c.root}, {root: c.root, qual: c.qual || '', bass: null}],
        [{root: scalePc(5), qual: '', bass: c.root}, {root: c.root, qual: '', bass: null}],
      ];
      let best = null;
      for (const [c1, c2] of pairs) {
        const s1 = melodyClashScore(b, 1.0, mid, c1) + melodyClashScore(b, mid, tEnd, c2);
        if (s1 + 0.8 < sc && (!best || s1 < best[0])) best = [s1, c1, c2];
      }
      if (best) { work[i] = [[1.0, formatChord(best[1], b.fifths)], [mid, formatChord(best[2], b.fifths)]]; continue; }
    }
    if (!key.minor && rel === 0 && c.bass === scalePc(7)) {
      const vi7 = {root: scalePc(9), qual: 'm7', bass: c.bass};
      if (melodyClashScore(b, 1.0, tEnd, vi7) + 0.8 < sc) { work[i] = [[1.0, formatChord(vi7, b.fifths)]]; continue; }
    }
    if (c.qual === '') {
      const c6 = {root: c.root, qual: '6', bass: c.bass};
      if (melodyClashScore(b, 1.0, tEnd, c6) + 0.8 < sc) { work[i] = [[1.0, formatChord(c6, b.fifths)]]; continue; }
    }
    if (c.qual === '7') {
      const c9 = {root: c.root, qual: '9', bass: c.bass}, c13 = {root: c.root, qual: '13', bass: c.bass};
      const bestC = melodyClashScore(b, 1.0, tEnd, c9) <= melodyClashScore(b, 1.0, tEnd, c13) ? c9 : c13;
      if (melodyClashScore(b, 1.0, tEnd, bestC) + 0.8 < sc) { work[i] = [[1.0, formatChord(bestC, b.fifths)]]; continue; }
    }
  }

  // 1. Break up genuine 2+ bar holds (except final cadence) where Medium still holds one chord across bars
  for (let i = 0; i < n; ) {
    if (!work[i].length) { i++; continue; }
    let j = i + 1;
    while (j < n && !work[j].length) j++;
    if (j - i >= 2 && j < n) {
      const baseC = parseChord(work[i][work[i].length - 1][1]);
      const nxtC = nextChordAfter(work, j - 1);
      if (baseC) {
        for (let k = i + 1; k < j; k++) {
          if (skip.has(k)) continue;
          const bk = bars[k];
          if (!spanNotes(bk, 1.0, 1.0 + bk.len).length) continue;
          const rel = mod12(baseC.root - key.tonic);
          const cands = [];
          if (k === j - 1 && nxtC) {
            if (baseC.qual === '' || baseC.qual === '7' || baseC.qual === 'maj7') {
              const third = mod12(baseC.root + 4), fifth = mod12(baseC.root + 7);
              if (!key.minor && rel === 0 && mod12(nxtC.root - key.tonic) === 5) {
                cands.push({root: baseC.root, qual: '', bass: third});
              }
              if (bassStep(third, effBass(nxtC))) cands.push({root: baseC.root, qual: baseC.qual, bass: third});
              if (bassStep(fifth, effBass(nxtC))) cands.push({root: baseC.root, qual: baseC.qual, bass: fifth});
            } else if (baseC.qual === 'm' || baseC.qual === 'm7') {
              const third = mod12(baseC.root + 3), fifth = mod12(baseC.root + 7), sev = mod12(baseC.root + 10);
              if (bassStep(sev, effBass(nxtC))) cands.push({root: baseC.root, qual: 'm7', bass: sev});
              if (bassStep(third, effBass(nxtC))) cands.push({root: baseC.root, qual: 'm7', bass: third});
              if (bassStep(fifth, effBass(nxtC))) cands.push({root: baseC.root, qual: 'm7', bass: fifth});
            }
          }
          if (!key.minor && rel === 0) {
            cands.push(
              {root: baseC.root, qual: 'maj7', bass: null},
              {root: baseC.root, qual: '', bass: mod12(baseC.root + 4)},
              {root: scalePc(5), qual: '', bass: key.tonic},
              {root: scalePc(9), qual: 'm7', bass: null},
            );
          } else if (rel === 7 && !isMinorQual(baseC.qual)) {
            cands.push({root: baseC.root, qual: '7', bass: null}, {root: baseC.root, qual: '7', bass: mod12(baseC.root + 4)});
          } else if (baseC.qual === 'm' || baseC.qual === 'm7') {
            cands.push(
              {root: baseC.root, qual: 'm7', bass: mod12(baseC.root + 10)},
              {root: baseC.root, qual: 'm7', bass: mod12(baseC.root + 3)},
              {root: baseC.root, qual: 'm7', bass: null},
            );
          } else if (baseC.qual === '') {
            cands.push(
              {root: baseC.root, qual: 'maj7', bass: null},
              {root: baseC.root, qual: '', bass: mod12(baseC.root + 4)},
              {root: baseC.root, qual: '', bass: mod12(baseC.root + 7)},
            );
          }
          const prevS = work[k - 1].length ? work[k - 1][work[k - 1].length - 1][1] : '';
          for (const cand of cands) {
            const s = formatChord(cand, bk.fifths);
            if (s === prevS) continue;
            if (fitsCleanly(bk, 1.0, 1.0 + bk.len, cand, 0.45)) { work[k] = [[1.0, s]]; break; }
          }
        }
      }
    }
    i = j;
  }

  // 2. Pachelbel / descending-bass scale patterns (I - V/7 - vi - iii/1 - IV - I/3)
  if (!key.minor) {
    for (let i = 0; i < n - 3; i++) {
      if (![0, 1, 2, 3].every((d) => work[i + d].length === 1)) continue;
      const cs = [0, 1, 2, 3].map((d) => parseChord(work[i + d][0][1]));
      if (cs.some((c) => !c)) continue;
      const rels = cs.map((c) => mod12(c.root - key.tonic));
      if (rels[0] === 0 && rels[1] === 7 && rels[2] === 9 && rels[3] === 4) {
        if (!skip.has(i + 1)) {
          const cv = {root: cs[1].root, qual: cs[1].qual, bass: scalePc(11)};
          if (tryUpgrade(bars[i + 1], 1.0, 1.0 + bars[i + 1].len, cs[1], cv)) work[i + 1] = [[1.0, formatChord(cv, bars[i + 1].fifths)]];
        }
        if (!skip.has(i + 3)) {
          const ciii = {root: cs[3].root, qual: cs[3].qual, bass: key.tonic};
          if (tryUpgrade(bars[i + 3], 1.0, 1.0 + bars[i + 3].len, cs[3], ciii)) work[i + 3] = [[1.0, formatChord(ciii, bars[i + 3].fifths)]];
        }
      }
      if (i + 5 < n && !skip.has(i + 5) && rels[2] === 9 && rels[3] === 4 && work[i + 4].length === 1 && work[i + 5].length === 1) {
        const c4 = parseChord(work[i + 4][0][1]), c5 = parseChord(work[i + 5][0][1]);
        if (c4 && c5 && mod12(c4.root - key.tonic) === 5 && mod12(c5.root - key.tonic) === 0) {
          const ci3 = {root: c5.root, qual: c5.qual, bass: scalePc(4)};
          if (tryUpgrade(bars[i + 5], 1.0, 1.0 + bars[i + 5].len, c5, ci3)) work[i + 5] = [[1.0, formatChord(ci3, bars[i + 5].fifths)]];
        }
      }
    }
  }

  // 3. Per-bar Hard enrichments: color extensions, secondary dominants, inversions, plagal tags, single-bar walks
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    if (skip.has(i) || isPickup(b, i) || !work[i].length) continue;
    const isFinalBar = (i === n - 1) || (i === n - 2 && !work[n - 1].length);
    const isPenultimate = (i === n - 2 && work[n - 1].length > 0);
    const tEnd = 1.0 + b.len;
    const mid = midBeat(b);
    const nxt = nextChordAfter(work, i);

    // 3a. Upgrade chord voicings & stepwise inversions on existing slots
    const upgraded = [];
    for (let idx = 0; idx < work[i].length; idx++) {
      const [t, txt] = work[i][idx];
      const c = parseChord(txt);
      if (!c || isFinalBar) { upgraded.push([t, txt]); continue; }
      const segEnd = idx + 1 < work[i].length ? work[i][idx + 1][0] : tEnd;
      const nextC = idx + 1 < work[i].length ? parseChord(work[i][idx + 1][1]) : nxt;
      const rel = mod12(c.root - key.tonic);
      const notesHere = spanNotes(b, t, segEnd);
      const notesPcs = new Set(notesHere.map(([e]) => e.pc));
      let nc = c;

      if (!key.minor) {
        // ii/ii7 -> ii9 when melody sings 9th; ii/iii/vi -> m7
        if (rel === 2 && (c.qual === 'm' || c.qual === 'm7')) {
          if (notesPcs.has(mod12(c.root + 2)) && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'm9', bass: c.bass})) {
            nc = {root: c.root, qual: 'm9', bass: c.bass};
          } else if (c.qual === 'm' && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'm7', bass: c.bass})) {
            nc = {root: c.root, qual: 'm7', bass: c.bass};
          }
        } else if ((rel === 4 || rel === 9) && c.qual === 'm') {
          if (tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'm7', bass: c.bass})) nc = {root: c.root, qual: 'm7', bass: c.bass};
        } else if (rel === 5 && c.qual === '' && c.bass == null) {
          // IV -> IVmaj7 or IVadd9
          const hasMaj7 = notesPcs.has(mod12(c.root + 11));
          const has9 = notesPcs.has(mod12(c.root + 2));
          const hasRoot = notesHere.some(([e, ov]) => e.pc === c.root && ov >= 1.0);
          if (hasMaj7 && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'maj7', bass: null})) {
            nc = {root: c.root, qual: 'maj7', bass: null};
          } else if (has9 && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'add9', bass: null})) {
            nc = {root: c.root, qual: 'add9', bass: null};
          } else if (i >= Math.floor(n / 3) && !hasRoot && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'maj7', bass: null})) {
            nc = {root: c.root, qual: 'maj7', bass: null};
          }
        } else if (rel === 0 && c.qual === '' && c.bass == null && i > 1) {
          // I -> Imaj7 / Iadd9 / I6 (when melody fits cleanly)
          const hasRoot = notesHere.some(([e, ov]) => e.pc === c.root && ov >= 1.0);
          if (notesPcs.has(mod12(c.root + 11)) && !hasRoot && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'maj7', bass: null})) {
            nc = {root: c.root, qual: 'maj7', bass: null};
          } else if (notesPcs.has(mod12(c.root + 2)) && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'add9', bass: null})) {
            nc = {root: c.root, qual: 'add9', bass: null};
          }
        } else if (rel === 7 && c.qual === 'sus4') {
          // Medium's Vsus4 -> Hard's V7sus4
          const cand = {root: c.root, qual: '7sus4', bass: c.bass};
          if (tryUpgrade(b, t, segEnd, c, cand)) nc = cand;
        } else if (rel === 7 && c.qual === '7') {
          // V7 -> V13 or V9 when melody sings 13th or 9th
          if (notesPcs.has(mod12(c.root + 9)) && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: '13', bass: c.bass})) {
            nc = {root: c.root, qual: '13', bass: c.bass};
          } else if (notesPcs.has(mod12(c.root + 2)) && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: '9', bass: c.bass})) {
            nc = {root: c.root, qual: '9', bass: c.bass};
          }
        } else if (rel === 7 && c.qual === '' && c.bass == null && nextC) {
          const nrel = mod12(nextC.root - key.tonic);
          if (nrel === 0 && work[i].length >= 2 && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: '7', bass: null})) {
            nc = {root: c.root, qual: '7', bass: null};
          } else if (nrel === 9 && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: '', bass: scalePc(11)})) {
            nc = {root: c.root, qual: '', bass: scalePc(11)};
          }
        }

        // Stepwise bass inversion on multi-chord / 3/4 bars (never add a 7th onto a 1st-inversion I/3 -> IV)
        if (nc.bass == null && nextC && (work[i].length >= 2 || b.count === 3)) {
          const nrel = mod12(nextC.root - key.tonic);
          if (rel === 0 && nrel === 5 && effBass(nextC) === scalePc(5)) {
            const cand = {root: nc.root, qual: nc.qual, bass: scalePc(4)};
            if (tryUpgrade(b, t, segEnd, nc, cand)) nc = cand;
          } else if (rel === 9 && nrel === 5 && (nc.qual === 'm' || nc.qual === 'm7') && effBass(nextC) === scalePc(5)) {
            const cand = {root: nc.root, qual: 'm7', bass: mod12(nc.root + 10)};
            if (tryUpgrade(b, t, segEnd, nc, cand)) nc = cand;
          }
        }
      } else {
        if (rel === 5 && c.qual === 'm' && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'm7', bass: c.bass})) {
          nc = {root: c.root, qual: 'm7', bass: c.bass};
        } else if (rel === 2 && (c.qual === '°' || c.qual === 'm') && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: 'm7♭5', bass: c.bass})) {
          nc = {root: c.root, qual: 'm7♭5', bass: c.bass};
        } else if (rel === 7 && c.qual === '' && tryUpgrade(b, t, segEnd, c, {root: c.root, qual: '7', bass: c.bass})) {
          nc = {root: c.root, qual: '7', bass: c.bass};
        } else if (rel === 0 && c.qual === 'm' && c.bass == null && nextC && work[i].length >= 2) {
          if (mod12(nextC.root - key.tonic) === 5 && i >= Math.floor(n / 2)) {
            const cand = {root: c.root, qual: '7', bass: scalePc(4)};
            if (tryUpgrade(b, t, segEnd, c, cand)) nc = cand;
          }
        }
      }
      upgraded.push([t, formatChord(nc, b.fifths)]);
    }
    work[i] = upgraded;

    // 3b. Final plagal gospel tag (IV/1 -> iv/1 -> I) on penultimate bar
    if (isPenultimate && mid && !key.minor) {
      const fin = work[n - 1].length ? parseChord(work[n - 1][0][1]) : null;
      if (fin && fin.root === key.tonic) {
        const c0 = parseChord(work[i][0][1]);
        if (work[i].length === 1 && c0 && mod12(c0.root - key.tonic) === 5 && c0.bass === key.tonic && c0.qual === '') {
          const ivMin = {root: c0.root, qual: 'm', bass: key.tonic};
          if (fitsCleanly(b, mid, tEnd, ivMin, 0.2)) {
            work[i] = [[1.0, formatChord(c0, b.fifths)], [mid, formatChord(ivMin, b.fifths)]];
            continue;
          }
        }
        if (work[i].length === 2 && (b.count === 3 || b.count === 4) && b.len >= b.count - 0.05) {
          const c2 = parseChord(work[i][1][1]);
          const lastBeat = b.count;
          if (c2 && mod12(c2.root - key.tonic) === 5 && c2.bass === key.tonic && c2.qual === '' && work[i][1][0] < lastBeat - 0.5) {
            const ivMin = {root: c2.root, qual: 'm', bass: key.tonic};
            if (fitsCleanly(b, lastBeat, tEnd, ivMin, 0.2)) {
              work[i].push([lastBeat, formatChord(ivMin, b.fifths)]);
              continue;
            }
          }
        }
        if (work[i].length === 1 && c0 && c0.root === key.tonic && c0.bass == null && b.count === 4 && b.len >= 3.95) {
          const ivMaj = {root: scalePc(5), qual: '', bass: key.tonic};
          const ivMin = {root: scalePc(5), qual: 'm', bass: key.tonic};
          if (fitsCleanly(b, 3.0, 4.0, ivMaj, 0.15) && fitsCleanly(b, 4.0, tEnd, ivMin, 0.15)) {
            work[i] = [[1.0, formatChord(c0, b.fifths)], [3.0, formatChord(ivMaj, b.fifths)], [4.0, formatChord(ivMin, b.fifths)]];
            continue;
          }
        }
      }
    }

    // 3c. Single-chord bar harmonic movement (secondary dominants, chromatic bass walks, 7sus4->7)
    if (work[i].length !== 1 || isFinalBar || i + 1 >= n || !work[i + 1].length) continue;
    const nxtNext = parseChord(work[i + 1][0][1]);
    if (!nxtNext) continue;
    const [t0, txt0] = work[i][0];
    if (Math.abs(t0 - 1.0) > 0.05) continue;
    const c = parseChord(txt0);
    if (!c) continue;
    const rel = mod12(c.root - key.tonic);
    const nxtRel = mod12(nxtNext.root - key.tonic);
    const split = mid != null ? mid : (b.count === 3 && b.unit === 4 && b.len >= 2.95 ? 3.0 : null);
    if (split == null) continue;

    const secondCands = [];
    let firstOverride = null;

    if (!key.minor) {
      if (rel === 0 && nxtRel === 5 && c.bass == null) {
        secondCands.push({root: c.root, qual: '', bass: scalePc(4)});
      } else if (rel === 0 && nxtRel === 9 && c.bass == null) {
        secondCands.push({root: scalePc(7), qual: '', bass: scalePc(11)}, {root: c.root, qual: 'maj7', bass: scalePc(11)});
      } else if (rel === 0 && nxtRel === 2 && c.bass == null) {
        secondCands.push({root: scalePc(9), qual: '7', bass: scalePc(1)}, {root: c.root, qual: '', bass: scalePc(4)});
      } else if (rel === 7 && nxtRel === 9 && c.bass == null) {
        secondCands.push({root: scalePc(4), qual: '7', bass: scalePc(8)});
      } else if (rel === 7 && nxtRel === 5 && c.bass == null && b.count === 4) {
        secondCands.push({root: key.tonic, qual: '7', bass: scalePc(4)});
      } else if (rel === 9 && nxtRel === 5 && (c.qual === 'm' || c.qual === 'm7') && c.bass == null) {
        secondCands.push({root: c.root, qual: 'm7', bass: mod12(c.root + 10)});
      } else if (rel === 5 && nxtRel === 7 && c.bass == null && b.count === 4) {
        secondCands.push({root: scalePc(2), qual: 'm7', bass: null}, {root: c.root, qual: '', bass: scalePc(9)});
      } else if (rel === 2 && nxtRel === 7 && (c.qual === 'm' || c.qual === 'm7' || c.qual === 'm9') && c.bass == null && b.count === 4) {
        secondCands.push({root: c.root, qual: 'm7', bass: mod12(c.root + 10)});
      } else if (rel === 7 && nxtRel === 0 && c.bass == null && b.count === 4 && effBass(nxtNext) === key.tonic) {
        const cSus = {root: c.root, qual: '7sus4', bass: null};
        const cV7 = {root: c.root, qual: '7', bass: null};
        const cV73 = {root: c.root, qual: '7', bass: scalePc(11)};
        if (fitsCleanly(b, 1.0, split, cSus, 0.35)) {
          if (fitsCleanly(b, split, tEnd, cV73, 0.35)) { firstOverride = cSus; secondCands.push(cV73); }
          else if (fitsCleanly(b, split, tEnd, cV7, 0.35)) { firstOverride = cSus; secondCands.push(cV7); }
        }
        if (!secondCands.length) {
          secondCands.push(cV73);
          if (c.qual === '') secondCands.push(cV7);
        }
      }
    } else {
      if (rel === 0 && nxtRel === 5 && c.bass == null) {
        if (i >= Math.floor(n / 2)) secondCands.push({root: key.tonic, qual: '7', bass: scalePc(4)});
        secondCands.push({root: key.tonic, qual: 'm', bass: scalePc(3)});
      } else if (rel === 0 && (nxtRel === 8 || effBass(nxtNext) === scalePc(8)) && c.bass == null) {
        secondCands.push({root: key.tonic, qual: 'm', bass: scalePc(10)});
      } else if (rel === 5 && (nxtRel === 7 || effBass(nxtNext) === scalePc(7)) && c.bass == null) {
        secondCands.push({root: c.root, qual: 'm7', bass: scalePc(8)});
      } else if (rel === 8 && nxtRel === 7 && c.bass == null) {
        secondCands.push({root: scalePc(2), qual: 'm7♭5', bass: null});
      }
    }

    for (const cand2 of secondCands) {
      const c1 = firstOverride || c;
      if (sameChord(cand2, c1)) continue;
      if (fitsCleanly(b, 1.0, split, c1, 0.4) && fitsCleanly(b, split, tEnd, cand2, 0.35)) {
        const oldSc = melodyClashScore(b, 1.0, tEnd, c);
        const newSc = melodyClashScore(b, 1.0, split, c1) + melodyClashScore(b, split, tEnd, cand2);
        if (newSc <= oldSc + 0.15) {
          work[i] = [[1.0, formatChord(c1, b.fifths)], [split, formatChord(cand2, b.fifths)]];
          break;
        }
      }
    }
  }

  // 4. Final-cadence guard: never end on an added slash bass or embellished tonic triad
  let origLast = null;
  for (let i = n - 1; i >= 0; i--) {
    if (orig[i].length) { origLast = parseChord(orig[i][orig[i].length - 1][1]); break; }
  }
  let lastI = -1;
  for (let i = n - 1; i >= 0; i--) if (work[i].length) { lastI = i; break; }
  if (lastI >= 0 && !skip.has(lastI)) {
    const [tLast, txtLast] = work[lastI][work[lastI].length - 1];
    const cLast = parseChord(txtLast);
    if (cLast) {
      let fixed = cLast;
      if ((!origLast || origLast.bass == null) && fixed.bass != null) fixed = {root: fixed.root, qual: fixed.qual, bass: null};
      if (origLast && origLast.root === key.tonic && (origLast.qual === '' || origLast.qual === 'm') && origLast.bass == null && fixed.root === key.tonic) {
        fixed = {root: key.tonic, qual: origLast.qual, bass: null};
      }
      if (!sameChord(fixed, cLast)) work[lastI][work[lastI].length - 1] = [tLast, formatChord(fixed, bars[lastI].fifths)];
    }
  }

  // Emit only bars that differ from the input Medium chords
  for (let i = 0; i < n; i++) {
    if (skip.has(i)) continue;
    const o = orig[i], w = asWritten(work[i], o);
    if (w.length !== o.length || w.some(([t, x], k) => x !== o[k][1] || Math.abs(t - o[k][0]) > 1e-6)) out[i] = w;
  }
  return out;
}
