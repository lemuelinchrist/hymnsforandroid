// Tests of src/jianpu.js, the jianpu rules, and a check of them over every sheet.
//   node tools/web/tests/jianpu.mjs                the rules, on small sheets written here
//   node tools/web/tests/jianpu.mjs --tunes        also every sheet against the tune column (the digits the hymnals print): the
//                                                  hymns whose sheet starts with other digits are listed
//   node tools/web/tests/jianpu.mjs --show E1 C130 the jianpu of these sheets, bar by bar
// node has no DOM: the sheets are read by the small XML reader below (elements, attributes and text are all the rules need).
import fs from 'fs';
import assert from 'assert';
import {execFileSync} from 'child_process';
import {readJianpu, tuneDigits, shapeOf, keyText} from '../src/jianpu.js';

const ROOT = new URL('../../../', import.meta.url).pathname;
const DIR = ROOT + 'app/src/main/assets/sheetMei/';
const MEI_NS = 'http://www.music-encoding.org/ns/mei';
const XML_NS = 'http://www.w3.org/XML/1998/namespace';

// ---- a small XML reader with the DOM calls jianpu.js uses ----
class Node {
  constructor(name, attrs, parent) { this.nodeType = 1; this.localName = name.replace(/^.*:/, ''); this.attrs = attrs; this.childNodes = []; this.parentNode = parent; }
  getAttribute(n) { return n in this.attrs ? this.attrs[n] : null; }
  getAttributeNS(ns, n) { return ns === XML_NS ? this.getAttribute('xml:' + n) : this.getAttribute(n); }
  setAttribute(n, v) { this.attrs[n] = String(v); }
  get textContent() { return this.childNodes.map((c) => (c.nodeType === 3 ? c.data : c.textContent)).join(''); }
  getElementsByTagNameNS(ns, name) {
    const out = [];
    (function walk(e) { for (const c of e.childNodes) if (c.nodeType === 1) { if (name === '*' || c.localName === name) out.push(c); walk(c); } })(this);
    return out;
  }
}
const ENT = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'"};
const unescape = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] || m));
export function parseXml(xml) {
  const doc = new Node('#document', {}, null);
  let cur = doc;
  const re = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<!DOCTYPE[^>]*>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:\s+[^\s=]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(xml))) {
    if (m[2]) cur = cur.parentNode;
    else if (m[3]) {
      const attrs = {};
      for (const a of m[4].matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[a[1]] = unescape(a[2] !== undefined ? a[2] : a[3]);
      const n = new Node(m[3], attrs, cur);
      cur.childNodes.push(n);
      if (!m[5]) cur = n;
    } else if (m[6] !== undefined || m[1] !== undefined) {
      cur.childNodes.push({nodeType: 3, data: m[1] !== undefined ? m[1] : unescape(m[6])});
    }
  }
  return doc;
}

// a sheet from bars of notes: 'e4/4' (pitch, octave, dur), 'e4/8.' (dotted), 'r/4' (a rest), '~' after a note ties it to the next,
// '#'/'b'/'n' after the letter writes an accidental, [3 ... ] a triplet
function sheet(bars, {sig = '0', count = 4, unit = 4} = {}) {
  let id = 0, ties = '';
  const notes = (tokens) => tokens.map((t) => {
    if (t === '[3') return '<tuplet num="3" numbase="2">';
    if (t === ']') return '</tuplet>';
    const m = /^([a-gr])([#bn]?)(\d?)\/(\d+)(\.*)(~?)$/.exec(t);
    const x = 'n' + ++id, dots = m[5].length ? ` dots="${m[5].length}"` : '';
    if (m[6]) ties += `<tie startid="#${x}" endid="#n${id + 1}"/>`;
    if (m[1] === 'r') return `<rest xml:id="${x}" dur="${m[4]}"${dots}/>`;
    const acc = m[2] ? ` accid="${{'#': 's', b: 'f', n: 'n'}[m[2]]}"` : '';
    return `<note xml:id="${x}" pname="${m[1]}" oct="${m[3]}" dur="${m[4]}"${dots}${acc}/>`;
  }).join('');
  const body = bars.map((b, i) => {
    ties = '';
    const layer = notes(b.split(/\s+/).filter(Boolean));
    return `<measure n="${i + 1}"><staff n="1"><layer n="1">${layer}</layer></staff>${ties}</measure>`;
  }).join('');
  return parseXml(`<mei xmlns="${MEI_NS}"><music><body><mdiv><score><scoreDef key.sig="${sig}" meter.count="${count}" meter.unit="${unit}"><staffGrp><staffDef n="1"/></staffGrp></scoreDef><section>${body}</section></score></mdiv></body></music></mei>`);
}
const DOT = (e) => (e.oct > 0 ? '\'' .repeat(e.oct) : e.oct < 0 ? ','.repeat(-e.oct) : '');
// a bar as text: digit, octave (' above, , below), _ per underline, . per dot, - per dash; a held tie as '-'; joined lines as '='
function text(info, sep = ' | ') {
  return info.bars.map((b) => b.events.map((e) => {
    if (e.held) return '-'.repeat(Math.max(1, Math.round(e.q)));
    const one = e.acc + e.digit + DOT(e) + '_'.repeat(e.lines) + '.'.repeat(e.dots) + (e.join.length ? '=' : '');
    return e.rest && e.rests > 1 ? Array(e.rests).fill(one).join(' ') : one + ' -'.repeat(e.dashes);
  }).join(' ')).join(sep);
}

let count = 0;
function test(name, fn) { fn(); count++; console.log('ok  ' + name); }

test('lengths: dashes for held beats, lines under short notes, dots', () => {
  assert.deepStrictEqual(shapeOf('4', '0'), {dashes: 0, lines: 0, dots: 0});
  assert.deepStrictEqual(shapeOf('2', '0'), {dashes: 1, lines: 0, dots: 0});
  assert.deepStrictEqual(shapeOf('2', '1'), {dashes: 2, lines: 0, dots: 0});    // a dotted half: three beats
  assert.deepStrictEqual(shapeOf('1', '0'), {dashes: 3, lines: 0, dots: 0});
  assert.deepStrictEqual(shapeOf('4', '1'), {dashes: 0, lines: 0, dots: 1});    // 5·
  assert.deepStrictEqual(shapeOf('8', '1'), {dashes: 0, lines: 1, dots: 1});
  assert.deepStrictEqual(shapeOf('16', '0'), {dashes: 0, lines: 2, dots: 0});
  assert.deepStrictEqual(shapeOf('2', '2'), {dashes: 2, lines: 0, dots: 1});    // three and a half beats
});

test('C major: the scale, octave dots, the 1= of the key', () => {
  const info = readJianpu(sheet(['g3/4 a3/4 b3/4 c4/4', 'd4/4 e4/4 f4/4 g4/4', 'c5/1']));
  assert.strictEqual(keyText(info), '1=C');
  assert.strictEqual(text(info), '5, 6, 7, 1 | 2 3 4 5 | 1\' - - -');
});

test('E♭ major: 1=♭E, the digits of the scale; a minor tune centres on 6', () => {
  const info = readJianpu(sheet(['e4/4 e4/4 e4/4 c5/4'], {sig: '3f'}));
  assert.strictEqual(keyText(info), '1=♭E');
  assert.strictEqual(text(info), '1 1 1 6');
  // C130 as our sheet has it (E152, F minor, four flats): F F G A♭ G F is 6 6 7 1 7 6, as the printed book
  const c130 = readJianpu(sheet(['f4/4 f4/8 g4/8 a4/4 g4/8 f4/8'], {sig: '4f'}));
  assert.strictEqual(keyText(c130), '1=♭A');
  assert.strictEqual(tuneDigits(c130), '667176');
});

test('accidentals against the key: F♮ in G major is ♭7, ♮ after an altered note in the bar', () => {
  const info = readJianpu(sheet(['fn5/4 g5/4 f5/4 g5/4', 'c#5/4 c5/4 cn5/4 d5/4'], {sig: '1s'}));
  // a written accidental lasts the bar, as on the staff: the plain f after F♮ is ♭7 again, the plain c after C♯ ♯4 again (shown
  // each time); C♮ goes back to the key's: 4 with ♮
  assert.strictEqual(text(info), '♭7 1\' ♭7 1\' | ♯4 ♯4 ♮4 5');
});

test('underlines join within a beat; dotted rhythms; rests a beat each', () => {
  const info = readJianpu(sheet(['c4/8 d4/8 e4/8. f4/16 g4/2', 'c4/16 c4/16 d4/8 e4/4 r/2']));
  assert.strictEqual(text(info), '1_= 2_ 3_.= 4__ 5 - | 1__= 1__= 2_ 3 0 0');
});

test('6/8: the lines join over three eighths; a pickup counts back from the bar line', () => {
  const info = readJianpu(sheet(['g4/8', 'c5/8 c5/8 c5/8 d5/8 e5/8 f5/8', 'g5/4. e5/4.'], {count: 6, unit: 8}));
  assert.strictEqual(text(info), '5,_ | 1_= 1_= 1_ 2_= 3_= 4_ | 5. 3.');
});

test('ties: a beat or more on the beat is dashes, else the digit again; the tune digits count a tied note once', () => {
  const info = readJianpu(sheet(['c4/2 d4/2~', 'd4/4 e4/8~ e4/8 f4/2']));
  assert.strictEqual(text(info), '1 - 2 - | - 3_= 3_ 4 -');
  assert.strictEqual(tuneDigits(info), '1234');
});

test('triplets keep their written lengths', () => {
  const info = readJianpu(sheet(['[3 c4/8 d4/8 e4/8 ] f4/4 g4/2']));
  const t = info.bars[0].events.slice(0, 3).map((e) => e.tuplet);
  assert.deepStrictEqual(t.map((x) => [x.first, x.last]), [[true, false], [false, false], [false, true]]);
  assert.strictEqual(text(info), '1_= 2_= 3_ 4 5 -');
  assert.ok(Math.abs(info.bars[0].events[3].onset - 1) < 1e-6);   // the fourth note is on beat 2
});

test('a key change in the middle: digits in the new key', () => {
  const doc = sheet(['c4/1', 'g4/1'], {sig: '0'});
  // a key signature of G major before bar 2, as the sheets write it
  const section = doc.getElementsByTagNameNS(MEI_NS, 'section')[0];
  const sd = parseXml(`<scoreDef xmlns="${MEI_NS}" key.sig="1s"/>`).childNodes[0];
  sd.parentNode = section;
  section.childNodes.splice(1, 0, sd);
  const info = readJianpu(doc);
  assert.strictEqual(info.bars[1].keyChange, true);
  assert.strictEqual(info.bars[1].tonic, 'G');
  assert.strictEqual(text(info), '1 - - - | 1 - - -');
});

// ---- over the real sheets ----
const read = (id) => readJianpu(parseXml(fs.readFileSync(DIR + id + '.mei', 'utf8')));

test('every sheet with a melody reads; chords-only sheets have no notes', () => {
  let n = 0;
  for (const f of fs.readdirSync(DIR)) {
    if (!f.endsWith('.mei')) continue;
    const xml = fs.readFileSync(DIR + f, 'utf8'), info = readJianpu(parseXml(xml));
    assert.ok(info, f);
    if (!/type="kind">chords</.test(xml)) for (const e of info.events) assert.ok(/^[0-7]$/.test(e.digit), f + ' ' + e.id);
    n++;
  }
  console.log('    ' + n + ' sheets');
});

test('the bars add up: no bar of a melody holds more than its time signature (unless the sheet marks it metcon="false")', () => {
  const over = [];
  for (const f of fs.readdirSync(DIR)) {
    if (!f.endsWith('.mei')) continue;
    const xml = fs.readFileSync(DIR + f, 'utf8');
    if (/type="kind">chords</.test(xml)) continue;
    for (const b of readJianpu(parseXml(xml)).bars) {
      if (b.el.getAttribute('metcon') !== 'false' && b.len > b.meter[0] * 4 / b.meter[1] + 1e-6) over.push(f.replace('.mei', '') + ':' + b.n + ' ' + b.len + '/' + b.meter.join('/'));
    }
  }
  if (over.length) console.log('    ' + over.length + ' bars too long: ' + over.slice(0, 12).join(', '));
  assert.equal(over.length, 0);
});

test('E1: 1=♭A, 4/4, starts 5 5 5 3 as its tune column; C130 (E152\'s sheet) 6 6 7 1 7 6', () => {
  const info = read('E1');
  assert.strictEqual(keyText(info), '1=♭A');
  assert.deepStrictEqual(info.start.meter, [4, 4]);
  assert.ok(tuneDigits(info).startsWith('5553216153222'), tuneDigits(info));
  assert.ok(tuneDigits(read('E152')).startsWith('6671767712176'));
});

const args = process.argv.slice(2);
if (args[0] === '--show') {
  for (const id of args.slice(1)) {
    const info = read(id);
    console.log(`\n${id}  ${keyText(info)}  ${info.start.meter.join('/')}\n  ` + text(info, '\n  ').replace(/=/g, ''));
  }
}

if (args[0] === '--tunes') {
  const db = ROOT + 'app/src/main/assets/hymns.sqlite';
  const rows = execFileSync('sqlite3', ['-separator', '\t', db, "select h._id, coalesce(nullif(h.tune,''), p.tune), h.parent_hymn from hymns h left join hymns p on p._id = h.parent_hymn"],
    {encoding: 'utf8', maxBuffer: 64 << 20}).trim().split('\n').map((l) => l.split('\t'));
  const sheets = new Set(fs.readdirSync(DIR).filter((f) => f.endsWith('.mei')).map((f) => f.slice(0, -4)));
  const cache = {};
  const digitsOf = (id) => (id in cache ? cache[id] : (cache[id] = tuneDigits(read(id))));
  let checked = 0, same = 0;
  const differ = {};   // sheet -> [[hymn, tune]]
  for (const [id, tune, parent] of rows) {
    const t = (tune || '').replace(/\D/g, '');
    if (t.length < 4) continue;
    const s = sheets.has(id) ? id : sheets.has(parent) ? parent : null;
    if (!s || /type="kind">chords</.test(fs.readFileSync(DIR + s + '.mei', 'utf8').slice(0, 3000))) continue;
    checked++;
    const d = digitsOf(s), n = Math.min(t.length, 12);
    if (d.slice(0, n) === t.slice(0, n)) { same++; continue; }
    (differ[s] = differ[s] || []).push([id, t]);
  }
  // how a sheet differs from a hymn's tune: one note other (a wrong note in the sheet or in the tune column: worth a look), notes
  // repeated more or fewer times (the words of another verse, or the tune column leaving out a repeat), or another tune
  const runs = (x) => x.replace(/(\d)\1+/g, '$1');
  const kindOf = (d, t) => {
    const n = Math.min(t.length, 12);
    let diff = 0;
    for (let i = 0; i < n; i++) if (d[i] !== t[i]) diff++;
    if (diff === 1) return 'one';
    const a = runs(d), b = runs(t), m = Math.min(b.length, 8);
    return a.slice(0, m) === b.slice(0, m) ? 'repeat' : 'other';
  };
  const list = Object.entries(differ).sort((a, b) => a[0].localeCompare(b[0], 'en', {numeric: true}));
  console.log(`\n${checked} hymns with a tune and a sheet: ${same} start like their tune, ${checked - same} do not (${list.length} sheets)`);
  const TITLE = {one: 'One note differs (check the sheet against the printed hymnal)', repeat: 'A note repeated more or fewer times',
    other: 'Another tune (the hymn sings a tune other than the sheet it shows)'};
  for (const kind of ['one', 'repeat', 'other']) {
    const these = list.map(([sh, hymns]) => [sh, hymns.filter(([, t]) => kindOf(digitsOf(sh), t) === kind)]).filter(([, h]) => h.length);
    console.log(`\n${TITLE[kind]}: ${these.length} sheets`);
    for (const [sh, hymns] of these) {
      console.log(`  ${sh.padEnd(10)} ${digitsOf(sh).slice(0, 16).padEnd(17)} ${hymns.slice(0, 3).map(([h, t]) => h + ' ' + t.slice(0, 16)).join('   ')}${hymns.length > 3 ? '  +' + (hymns.length - 3) : ''}`);
    }
  }
}
console.log(`\n${count} tests passed`);
