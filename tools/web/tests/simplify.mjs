// The chord simplifier (src/simplify.js) over the sheets: chords a bar before and after, and how much of the melody they hold.
//   node tools/web/tests/simplify.mjs [E8 E1 ...]        these sheets, shown bar by bar
//   node tools/web/tests/simplify.mjs --rank             the sheets where Medium cuts most, by meter
//   node tools/web/tests/simplify.mjs --stats            all English sheets: the numbers per level
//   node tools/web/tests/simplify.mjs                    the checks: rules that broke once, and that an edited bar leaves the bars before it alone
import fs from 'fs';
import {simplifyBars, shapeOf, LEVELS} from '../src/simplify.js';
const DIR = new URL('../../../app/src/main/assets/sheetMei/', import.meta.url).pathname;
const NAT = {c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11};

function read(xml) {
  const sd = /<scoreDef\b[^>]*>/.exec(xml)[0];
  const count = +(/meter\.count="(\d+)"/.exec(sd) || [0, 4])[1], unit = +(/meter\.unit="(\d+)"/.exec(sd) || [0, 4])[1];
  const sig = (/key\.sig="([^"]*)"/.exec(sd) || [0, '0'])[1], m = /^(\d+)([sf])?$/.exec(sig), f = m ? +m[1] * (m[2] === 'f' ? -1 : 1) : 0;
  const sharp = 'fcgdaeb'.slice(0, Math.max(0, f)), flat = 'beadgcf'.slice(0, Math.max(0, -f));
  const bars = [];
  const voiced = /<harm\b[^>]*type="medium/.test(xml);   // a four-part sheet: its Medium chords, as the viewer gives them to Simplify
  for (const mm of xml.matchAll(/<measure\b[^>]*>([\s\S]*?)<\/measure>/g)) {
    const body = mm[1], events = []; let t = 0;
    const tune = (/<layer\b[^>]*>([\s\S]*?)<\/layer>/.exec(body) || [0, ''])[1];   // the first voice: the melody
    for (const e of tune.matchAll(/<(note|rest)\b([^>]*?)\/?>/g)) {
      const at = Object.fromEntries([...e[2].matchAll(/([\w.:]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
      const len = unit / +at.dur * (at.dots === '1' ? 1.5 : 1);
      let pc = null;
      if (e[1] === 'note') {
        const l = at.pname, a = at.accid || at['accid.ges'];
        const alt = a ? ({s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2}[a] || 0) : sharp.includes(l) ? 1 : flat.includes(l) ? -1 : 0;
        pc = ((NAT[l] + alt) % 12 + 12) % 12;
      }
      if (at.grace) continue;
      events.push({onset: 1 + t, len, pc, mel: true}); t += len;
    }
    const chords = [...body.matchAll(/<harm\b([^>]*)>([^<]*)<\/harm>/g)]
      .filter((h) => (voiced ? /type="medium/ : /^(?!.*type="hard)/).test(h[1])).map((h) => [+(/tstamp="([^"]*)"/.exec(h[1]) || [0, 1])[1], h[2]]);
    bars.push({unit, count, len: t, events, chords, fifths: f});
  }
  return bars;
}
const fmt = (cs) => cs.map((c) => c[1]).join(' ') || '·';
const args = process.argv.slice(2);
if (args[0] === '--mei') {   // --mei <level> <id>: the sheet with the chords of that level (to look at it in Verovio)
  const xml = fs.readFileSync(DIR + args[2] + '.mei', 'utf8'), bars = read(xml), res = simplifyBars(bars, args[1]);
  let i = -1;
  process.stdout.write(xml.replace(/<measure\b[^>]*>[\s\S]*?<\/measure>/g, (m) => {
    i++;
    if (!res[i]) return m;
    return m.replace(/\n?<harm\b[^>]*>[^<]*<\/harm>/g, '').replace(/<\/measure>$/, res[i].map(([t, x]) => `\n<harm staff="1" tstamp="${t}" place="above">${x}</harm>`).join('') + '</measure>');
  }));
  process.exit(0);
}
if (!args.length) {   // the rules that broke once
  const bar = (chords, ...pcs) => ({count: 4, unit: 4, len: 4, chords: chords.map((c, i) => [1 + 2 * i, c]), events: pcs.map((pc, i) => ({onset: 1 + 4 / pcs.length * i, len: 4 / pcs.length, pc}))});
  const C = () => bar(['C'], 0), F = () => bar(['F'], 5);
  const shown = (bars, skip) => simplifyBars(bars, 'easy', new Set(skip)).map((r, i) => (r || bars[i].chords).map((x) => x[1]).join(' '));
  const eq = (what, got, want) => { if (got.join('|') !== want) { console.error('FAIL ' + what + ': ' + got.join('|') + ', not ' + want); process.exitCode = 1; } else console.log('ok ' + what); };
  eq('a bar after an edited one writes its chord again', shown([C(), bar(['F', 'Bb7'], 5, 10), C(), F(), C()], [1]), 'C|F Bb7|C|F|C');
  eq('a bar after N.C. writes its chord again', shown([C(), bar(['N.C.'], 0), C()], []), 'C|N.C.|C');
  // major, minor and seventh chords stay, whatever the key (iii, bVII, a seventh that goes elsewhere); a diminished one is replaced
  eq('iii stays', shown([bar(['C', 'Em7'], 0, 11), bar(['F', 'G7'], 5, 7), C()]), 'C Em|F G7|C');
  eq('bVII stays', shown([C(), bar(['Bb'], 10), F(), C()]), 'C|Bb|F|C'.replace('Bb', 'B♭'));
  const minor = (b) => Object.assign(b, {fifths: 1});
  eq('III and VII stay in a minor key', shown([bar(['Em'], 4), bar(['G', 'D'], 7, 2), bar(['B7'], 11), bar(['Em'], 4)].map(minor)), 'Em|G D|B7|Em');
  eq('a seventh that does not go down a fifth stays', shown([C(), bar(['E7'], 4), F(), C()]), 'C|E7|F|C');
  eq('a diminished chord is replaced', shown([C(), bar(['B°'], 11), C()]).map((x) => (/°/.test(x) ? x : 'plain')), 'plain|plain|plain');
  // V to I: in 3/2 the V stays on its quarter, after the tune's F; I/5 V I in one bar is a cadence, I V I is not
  const tune = (unit, count, chords, notes) => ({count, unit, len: count, chords, events: notes.map(([onset, len, pc]) => ({onset, len, pc}))});
  const half = [tune(2, 3, [[1, 'C'], [3.5, 'G']], [[1, 2, 0], [3, 0.5, 0], [3.5, 0.5, 11]]), tune(2, 3, [[1, 'C']], [[1, 3, 0]])];
  eq('3/2: the V on its quarter', (simplifyBars(half, 'easy')[0] || half[0].chords).map((x) => x.join(' ')), '1 C|3.5 G');
  const close = (first) => shown([C(), tune(4, 4, [[1, first], [2, 'G'], [3, 'C']], [[1, 1, 4], [2, 1, 2], [3, 2, 0]])]);
  eq('I/5 V I is a cadence', close('C/G'), 'C|G C');
  // a 2-5-1 of the home key stays whole (2026-12-28): the D on a last beat was lost, and the G went on through two bars
  eq('a 2-5-1 stays', shown([C(), tune(4, 4, [[1, 'G'], [2, 'Am'], [3, 'G'], [4, 'D']], [[1, 1, 2], [2, 1, 0], [3, 2, 2]]), tune(4, 4, [[1, 'G'], [4, 'C']], [[1, 3, 7], [4, 1, 7]])]), 'C|G D|G C');
  // and so does a 4-5-1: the F on the last beat was lost
  eq('a 4-5-1 stays', shown([C(), tune(4, 4, [[1, 'C'], [2, 'Am'], [3, 'C'], [4, 'F']], [[1, 1, 4], [2, 1, 0], [3, 2, 4]]), tune(4, 4, [[1, 'G'], [3, 'C']], [[1, 2, 7], [3, 2, 0]])]), 'C|F|G C');
  // a chord of a 2-5-1 that starts between beats is not moved onto one: it would cover the sheet's chord there (E788's D), be
  // shown a beat early (6/8, E1122) or sit between beats (3/2, E149); the V still goes to its I
  const late = (chords) => shown([C(), tune(4, 4, chords, [[1, 4, 4]]), C()]);
  eq('a 2 after the beat does not cover the chord there', late([[1, 'Am'], [3, 'C'], [3.5, 'D7'], [4, 'G']]).slice(1, 2).map((x) => (/D7/.test(x) ? x : 'no D7')), 'no D7');
  const six = simplifyBars([tune(8, 6, [[1, 'C'], [6, 'Dm']], [[1, 6, 4]]), tune(8, 6, [[1, 'G'], [4, 'C']], [[1, 3, 7], [4, 3, 0]])], 'easy');
  eq('6/8: a late 2 is not shown early', [String((six[0] || [[1, 'C'], [6, 'Dm']]).every(([t, x]) => x !== 'Dm' || t === 6))], 'true');
  eq('I V I is not', close('C'), 'C|');
  // II(7) to V (2026-12-30): V/5 II(7) V collapses V/5 + II(7) onto V/5's beat (C21/E24: Dm C/G G | C F -> Dm G | C F),
  // plain II(7) -> V stays on its beat (E247: C/E Am D7 | G -> Am D7 | G), V II(7) V in one bar is skipped as a neighbour
  const fKey = (b) => Object.assign(b, {fifths: -1});
  eq('V/5 II V collapses onto V/5 beat', shown([
    tune(4, 4, [[1, 'Dm'], [3, 'C/G'], [4, 'G']], [[1, 2, 2], [3, 1, 0], [4, 1, 11]]),
    tune(4, 4, [[1, 'C'], [4, 'F']], [[1, 3, 0], [4, 1, 9]]),
    tune(4, 4, [[1, 'F']], [[1, 4, 5]]),
  ].map(fKey)), 'Dm G|C F|');
  eq('plain II7 -> V stays on its beat', shown([
    C(),
    tune(4, 4, [[1, 'C/E'], [3, 'Am'], [4, 'D7']], [[1, 2, 4], [3, 1, 4], [4, 1, 6]]),
    tune(4, 4, [[1, 'G']], [[1, 4, 7]]),
    C(),
  ]), 'C|Am D7|G|C');
  eq('V II7 V in one bar is a neighbour', shown([
    C(),
    tune(4, 4, [[1, 'G'], [2, 'D7'], [3, 'G']], [[1, 1, 7], [2, 1, 6], [3, 2, 7]]),
    bar(['Em'], 4),
  ]), 'C|G|Em');
  // I/5 V I in one bar puts V on beat 1 (E134 bar 16: C/G G7 C -> 1:G7 3:C)
  const e134end = [C(), tune(4, 4, [[1, 'C/G'], [2, 'G7'], [3, 'C']], [[1, 1, 4], [2, 1, 2], [3, 2, 0]])];
  eq('I/5 V I puts V on beat 1', (simplifyBars(e134end, 'easy')[1] || e134end[1].chords).map((x) => x.join(' ')), '1 G7|3 C');
  // 2-5-1 does not rescue a weak-beat passing I (E134 bar 7: G/D D7/C G/B C -> 1:D7 3:G)
  eq('2-5-1 ignores weak-beat passing I', shown([
    C(),
    tune(4, 4, [[1, 'G/D'], [2, 'D7/C'], [3, 'G/B'], [4, 'C']], [[1, 1, 11], [2, 1, 9], [3, 1, 2], [4, 1, 0]]),
    tune(4, 4, [[1, 'G/D'], [2, 'D7'], [3, 'G']], [[1, 1, 11], [2, 1, 9], [3, 2, 7]]),
  ]), 'C|D7 G|D7 G');
  // lone beat-3 chord in 4/4 pulls to beat 1 on cadential 6/4 (E634_a1 bar 15) and soft 6th (E634_a1 bar 6)
  const ebKey = (b) => Object.assign(b, {fifths: -3});
  const e634 = [
    tune(4, 4, [[1, 'A♭']], [[1, 4, 0]]),
    tune(4, 4, [[3, 'E♭/G']], [[1, 2, 0], [3, 2, 10]]),
    tune(4, 4, [[1, 'F']], [[1, 4, 9]]),
  ].map(ebKey);
  eq('lone beat-3 pulls to beat 1 on soft 6th', (simplifyBars(e634, 'easy')[1] || e634[1].chords).map((x) => x.join(' ')), '1 E♭');
  const e634b15 = [
    tune(4, 4, [[1, 'B♭']], [[1, 4, 10]]),
    tune(4, 4, [[1, 'B♭/F'], [3, 'F'], [4, 'F7']], [[1, 2, 2], [3, 2, 0]]),
    tune(4, 4, [[1, 'B♭']], [[1, 4, 10]]),
  ].map(ebKey);
  eq('lone beat-3 pulls to beat 1 on cadential 6/4', (simplifyBars(e634b15, 'easy')[1] || e634b15[1].chords).map((x) => x.join(' ')), '1 F');
  // a long beat (a half note, a dotted quarter) may have its own chord; three quarters are beats 1 and 3
  const three = (unit, count, step, chords, pcs) => ({count, unit, len: count, chords: chords.map((c, i) => [1 + step * i, c]), events: pcs.map((pc, i) => ({onset: 1 + step * i, len: step, pc}))});
  for (const [unit, count, step, want] of [[2, 3, 1, 'C G F|C'], [8, 9, 3, 'C G F|C'], [4, 3, 1, 'C F|C']]) {
    const bars = [three(unit, count, step, ['C', 'G', 'F'], [0, 7, 5]), three(unit, count, step, ['C'], [0, 0, 0])];
    eq(count + '/' + unit, shown(bars).map((x) => x || '·'), want);
  }
  // a bar edited (here with the chords it had): the bars before it keep their Easy chords, on every English sheet. Not
  // counted: a bar where Easy shows another chord than the sheet's first one there; edited, it shows its own again, so what leads into it is another
  // change; and one where Easy writes a chord held from the bar before (the sheet's own comes later in the bar)
  let tried = 0, other = 0;
  const root = (t) => (shapeOf(t) || {}).pc; const moved = [];
  for (const f of fs.readdirSync(DIR).filter((x) => /^E\d+\.mei$/.test(x))) {
    const bars = read(fs.readFileSync(DIR + f, 'utf8')), asIs = simplifyBars(bars, 'easy');
    bars.forEach((b, i) => {
      if (!i || !b.chords.length) return;
      const first = b.chords.reduce((p, q) => (q[0] < p[0] ? q : p));
      let easy = null;
      for (let j = 0; j <= i; j++) (asIs[j] || bars[j].chords).slice().sort((p, q) => p[0] - q[0]).forEach(([t, x]) => { if (j < i || t <= first[0]) easy = x; });
      if (root(easy) !== root(first[1]) || (asIs[i] || []).some(([t]) => t < first[0])) { other++; return; }
      tried++;
      const now = simplifyBars(bars, 'easy', new Set([i]));
      for (let j = 0; j < i; j++) if (JSON.stringify(now[j]) !== JSON.stringify(asIs[j])) { moved.push(f.slice(0, -4) + ' bar ' + (i + 1) + ' edited: bar ' + (j + 1) + ' ' + fmt(asIs[j] || bars[j].chords) + ' -> ' + fmt(now[j] || bars[j].chords)); break; }
    });
  }
  console.log(tried + ' bars edited one at a time, ' + moved.length + ' change a bar before them (' + other + ' not counted)');
  if (moved.length) { console.error('FAIL an edited bar changes the bars before it:\n  ' + moved.slice(0, 12).join('\n  ')); process.exitCode = 1; }
}
if (args.includes('--stats')) {
  const ids = fs.readdirSync(DIR).filter((f) => /^E\d+\.mei$/.test(f));
  const tot = {orig: 0, light: 0, medium: 0, easy: 0, bars: 0, fit: {orig: 0, light: 0, medium: 0, easy: 0}, notes: 0};
  for (const f of ids) {
    const bars = read(fs.readFileSync(DIR + f, 'utf8'));
    tot.bars += bars.length; tot.orig += bars.reduce((x, b) => x + b.chords.length, 0);
    for (const lv of LEVELS) {
      const res = simplifyBars(bars, lv);
      tot[lv] += res.reduce((x, r, i) => x + (r || bars[i].chords).length, 0);
    }
  }
  console.log('sheets', ids.length, 'bars', tot.bars);
  console.log('chord symbols per bar:', ['orig', ...LEVELS].map((k) => k + ' ' + (tot[k] / tot.bars).toFixed(2)).join('  '));
} else if (args[0] !== '--rank') {
  for (const id of args) {
    const bars = read(fs.readFileSync(DIR + id + '.mei', 'utf8'));
    const res = LEVELS.map((lv) => simplifyBars(bars, lv));
    console.log(id, bars[0].count + '/' + bars[0].unit);
    bars.forEach((b, i) => console.log(String(i + 1).padStart(3), fmt(b.chords).padEnd(34), LEVELS.map((lv, k) => fmt(res[k][i] || b.chords).padEnd(22)).join(' ')));
  }
}
if (args[0] === '--rank') {   // the sheets where Medium cuts most (per bar), by meter
  const rows = [];
  for (const f of fs.readdirSync(DIR).filter((f) => /^E\d+\.mei$/.test(f))) {
    const bars = read(fs.readFileSync(DIR + f, 'utf8')); if (bars.length < 8) continue;
    const res = simplifyBars(bars, 'medium');
    const o = bars.reduce((x, b) => x + b.chords.length, 0), m = res.reduce((x, r, i) => x + (r || bars[i].chords).length, 0);
    rows.push([f.slice(0, -4), bars[0].count + '/' + bars[0].unit, bars.length, (o / bars.length).toFixed(1), (m / bars.length).toFixed(1), o - m]);
  }
  const by = {}; rows.forEach((r) => (by[r[1]] = by[r[1]] || []).push(r));
  for (const k of Object.keys(by).sort((a, b) => by[b].length - by[a].length).slice(0, 4)) {
    console.log(k, by[k].length, 'sheets; most cut:'); by[k].sort((a, b) => b[5] - a[5]).slice(0, 4).forEach((r) => console.log('  ', r.join(' ')));
  }
}
