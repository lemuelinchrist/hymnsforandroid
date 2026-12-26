// Benchmark & verification test for live Hard chord enrichment (tools/web/src/enrich.js).
//   node tools/web/tests/enrich.mjs                   run unit checks + full corpus stats across all 1-staff lead sheets
//   node tools/web/tests/enrich.mjs BF12 BF43 NS11    side-by-side Medium | Static Hard | Live Hard view
import fs from 'fs';
import {createRequire} from 'module';
import {enrichBars, parseChord, melodyClashScore} from '../src/enrich.js';

const require = createRequire(import.meta.url);
const M = require('../../lead-sheet-editor/music.js');
const DIR = new URL('../../../app/src/main/assets/sheetMei/', import.meta.url).pathname;
const NAT = {c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11};

function readLeadSheet(xml) {
  if (/staff n="2"/.test(xml) || /<identifier type="kind">chords<\/identifier>/.test(xml)) return null;
  const sd = (/<scoreDef\b[^>]*>/.exec(xml) || [''])[0];
  let count = +(/meter\.count="(\d+)"/.exec(sd) || [0, 4])[1];
  let unit = +(/meter\.unit="(\d+)"/.exec(sd) || [0, 4])[1];
  const sig = (/key\.sig="([^"]*)"/.exec(sd) || [0, '0'])[1];
  const km = /^(\d+)([sf])?$/.exec(sig);
  const f = km ? +km[1] * (km[2] === 'f' ? -1 : 1) : 0;
  const sharp = 'fcgdaeb'.slice(0, Math.max(0, f)), flat = 'beadgcf'.slice(0, Math.max(0, -f));
  const bars = [], staticHard = [];
  for (const mm of xml.matchAll(/<measure\b[^>]*>([\s\S]*?)<\/measure>/g)) {
    const body = mm[1], events = [];
    let t = 0;
    const tune = (/<layer\b[^>]*>([\s\S]*?)<\/layer>/.exec(body) || [0, ''])[1];
    for (const e of tune.matchAll(/<(note|rest|space)\b([^>]*?)\/?>/g)) {
      const at = Object.fromEntries([...e[2].matchAll(/([\w.:]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
      if (at.grace) continue;
      const dots = +(at.dots || 0);
      const len = unit / (+at.dur || 4) * (2 - Math.pow(0.5, dots));
      let pc = null;
      if (e[1] === 'note' && at.pname) {
        const l = at.pname, a = at.accid || at['accid.ges'];
        const alt = a ? ({s: 1, f: -1, n: 0, x: 2, ss: 2, ff: -2}[a] || 0) : sharp.includes(l) ? 1 : flat.includes(l) ? -1 : 0;
        pc = ((NAT[l] + alt) % 12 + 12) % 12;
      }
      events.push({onset: 1 + t, len, pc, mel: true});
      t += len;
    }
    const med = [], hard = [];
    for (const h of body.matchAll(/<harm\b([^>]*)>([^<]*)<\/harm>/g)) {
      const ts = Math.round((+(/tstamp="([^"]*)"/.exec(h[1]) || [0, 1])[1]) * 1000) / 1000;
      const txt = h[2].trim();
      if (/type="hard"/.test(h[1])) hard.push([ts, txt]);
      else if (!/type=/.test(h[1])) med.push([ts, txt]);
    }
    med.sort((a, b) => a[0] - b[0]);
    hard.sort((a, b) => a[0] - b[0]);
    bars.push({unit, count, len: Math.round(t * 10000) / 10000, events, chords: med, fifths: f});
    staticHard.push(hard);
  }
  return {bars, staticHard};
}

const ROOT = /^[A-G][♯#♭b]?/, respelled = new Set();
const fmt = (cs) => cs.map(([t, c]) => `${t}:${c}`).join(', ') || '·';

const args = process.argv.slice(2);
if (args.length) {
  for (const id of args) {
    const xml = fs.readFileSync(DIR + id + '.mei', 'utf8');
    const data = readLeadSheet(xml);
    if (!data) { console.log(id, '(voiced or chords-only)'); continue; }
    const plan = enrichBars(data.bars);
    console.log(`=== ${id} ===`);
    data.bars.forEach((b, i) => {
      const live = plan[i] || b.chords;
      const st = data.staticHard[i];
      const mark = fmt(live) === fmt(st) ? '=' : ' ';
      console.log(`  b${String(i + 1).padStart(2)} ${mark} | M: ${fmt(b.chords).padEnd(22)} | StaticH: ${fmt(st).padEnd(24)} | LiveH: ${fmt(live)}`);
    });
  }
  process.exit(0);
}

// Unit checks
const bar4 = (chords, ...pcs) => ({
  count: 4, unit: 4, len: 4, fifths: 0,
  chords: chords.map((c, i) => [1 + 2 * i, c]),
  events: pcs.map((pc, i) => ({onset: 1 + (4 / pcs.length) * i, len: 4 / pcs.length, pc, mel: true})),
});
const check = (name, cond, detail) => {
  if (!cond) { console.error('FAIL', name, detail || ''); process.exitCode = 1; }
  else console.log('ok ', name);
};

// 1. Skip set protects edited bars
const s1 = [bar4(['C'], 0, 4, 7, 4), bar4(['Dm'], 2, 4, 5, 9), bar4(['G7'], 7, 11, 2, 5), bar4(['C'], 0)];
const p1 = enrichBars(s1, new Set([1]));
check('edited bar is left untouched (null)', p1[1] === null, JSON.stringify(p1));
check('final tonic triad stays plain root position', !p1[3], JSON.stringify(p1[3]));
// First-inversion I/3 -> IV never gets a dominant 7th added (no harsh I7/3 tritone)
const s2 = [bar4(['C'], 0), bar4(['G'], 7), bar4(['C/E', 'F'], 7, 7, 5, 4), bar4(['C'], 0)];
const p2 = enrichBars(s2);
check('I/3 -> IV keeps clean I/3 (never adds 7th to first inversion)',
  !p2[2] || p2[2][0][1] === 'C/E', JSON.stringify(p2[2]));

// 2. Corpus benchmark across ALL 1-staff lead sheets (NS, CH, BF, C, CS)
const files = fs.readdirSync(DIR).filter((f) => f.endsWith('.mei')).sort();
const t0 = Date.now();
let sheets = 0, withChords = 0, distinct = 0, exactMatchBars = 0, totalStaticBars = 0;
let medClashes = 0, staticClashes = 0, liveClashes = 0;
let slashEnds = 0;
const badSymbols = new Set();
const byGroup = {};

const countClashes = (bars, getChords) => {
  let tot = 0;
  for (let i = 0; i < bars.length; i++) {
    const cs = getChords(i);
    for (let k = 0; k < cs.length; k++) {
      const c = parseChord(cs[k][1]);
      if (!c) continue;
      const end = k + 1 < cs.length ? cs[k + 1][0] : 1 + bars[i].len;
      if (melodyClashScore(bars[i], cs[k][0], end, c) >= 1.5) tot++;
    }
  }
  return tot;
};

for (const f of files) {
  const xml = fs.readFileSync(DIR + f, 'utf8');
  const data = readLeadSheet(xml);
  if (!data) continue;
  sheets++;
  const grp = (/^[A-Z]+/.exec(f) || ['?'])[0];
  byGroup[grp] = (byGroup[grp] || 0) + 1;
  if (!data.bars.some((b) => b.chords.length)) continue;
  withChords++;

  const plan = enrichBars(data.bars);
  const live = data.bars.map((b, i) => plan[i] || b.chords);
  if (plan.some(Boolean)) distinct++;

  for (const row of live) {
    for (const [, txt] of row) if (!M.chordInfo(txt)) badSymbols.add(`${f}:${txt}`);
  }

  // The sheet's own chords keep the names it writes (A♭ in C major, not the G♯ of the key's table)
  data.bars.forEach((b, i) => {
    if (!plan[i]) return;
    for (const [, txt] of plan[i]) {
      const c = parseChord(txt), root = b.chords.filter(([, x]) => (parseChord(x) || {}).root === c.root).map(([, x]) => ROOT.exec(x)[0]);
      if (root.length && !root.includes(ROOT.exec(txt)[0])) respelled.add(`${f} bar ${i + 1}: ${root[0]} -> ${txt}`);
    }
  });

  // Final cadence check
  const mLast = [...data.bars].reverse().find((b) => b.chords.length);
  const lLast = [...live].reverse().find((r) => r.length);
  if (mLast && lLast) {
    const mc = parseChord(mLast.chords[mLast.chords.length - 1][1]);
    const lc = parseChord(lLast[lLast.length - 1][1]);
    if (lc && lc.bass != null && (!mc || mc.bass == null)) slashEnds++;
  }

  const hasStatic = data.staticHard.some((r) => r.length);
  if (hasStatic) {
    medClashes += countClashes(data.bars, (i) => data.bars[i].chords);
    staticClashes += countClashes(data.bars, (i) => data.staticHard[i]);
    liveClashes += countClashes(data.bars, (i) => live[i]);
    for (let i = 0; i < data.bars.length; i++) {
      totalStaticBars++;
      if (fmt(live[i]) === fmt(data.staticHard[i])) exactMatchBars++;
    }
  }
}

const ms = Date.now() - t0;
console.log(`\nScanned ${sheets} 1-staff lead sheets (${withChords} with chords) in ${ms} ms (${(ms / Math.max(1, withChords)).toFixed(2)} ms/sheet)`);
console.log('Groups:', byGroup);
console.log(`Distinct Live Hard vs Medium: ${distinct}/${withChords} sheets`);
console.log(`Unparsed by music.js: ${badSymbols.size}`, [...badSymbols].slice(0, 10));
console.log(`Added hanging slash on final chord: ${slashEnds}`);
console.log(`NS/CH/BF clashes (>=1.5): Medium=${medClashes}  StaticHard=${staticClashes}  LiveHard=${liveClashes}`);
console.log(`Exact bar match (LiveHard == StaticHard across NS/CH/BF): ${exactMatchBars}/${totalStaticBars} (${(100 * exactMatchBars / totalStaticBars).toFixed(1)}%)`);
check('0 unparsed chord symbols across entire corpus', badSymbols.size === 0);
check('0 added final-cadence slash chords', slashEnds === 0);
check('0 of the sheets\' own chords respelled ' + [...respelled].slice(0, 5).join('; '), respelled.size === 0);
