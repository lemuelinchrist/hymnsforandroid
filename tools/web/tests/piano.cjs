// The piano part ("Both hands"): first the buttons and the panel on a hymn, then the sheets themselves: every sheet,
// in several styles, must come out as whole bars that Verovio reads. Starts serve.py on a spare port and runs in Chromium.
//
//   python3 tools/web/build.py && node tools/web/tests/piano.cjs            every 12th sheet (about half a minute)
//   node tools/web/tests/piano.cjs --all                                    all of them (a few minutes)
//   node tools/web/tests/piano.cjs --only E8,NS151                          these, with what was added
//   node tools/web/tests/piano.cjs --ui                                     only the player and toolbar checks on E8 and BF528
const {spawn, execSync} = require('child_process');
const path = require('path');

function loadPlaywright() {
  try { return require('playwright'); } catch (e) { /* not installed here */ }
  if (process.env.PW) return require(process.env.PW);
  return require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const {chromium} = loadPlaywright();
const PORT = parseInt(process.env.PORT || '8798', 10), BASE = `http://127.0.0.1:${PORT}/`;
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null;
const step = args.includes('--all') || only ? 1 : 12, uiOnly = args.includes('--ui');

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE + 'data/version.json')).ok) return; } catch (e) { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('serve.py did not start');
}

// runs in the page: the sheets of one pack through addPiano and Verovio
async function inPage({file, step, only}) {
  const {addPiano, scoreOf} = await import('./piano.js');
  const {toMidi, parseMidi} = await import('./player.js');
  const {loadVerovio} = await import('./sheet.js');
  const {fetchGzJson} = await import('./files.js');
  const tk = await loadVerovio(), pack = await fetchGzJson(file);
  const NS = 'http://www.music-encoding.org/ns/mei';
  const kids = (e) => Array.prototype.filter.call(e.childNodes, (n) => n.nodeType === 1);
  const CHOICES = [
    ['flowing', {lh: {family: 'dynamic', kind: 'adaptive', rhythm: '8'}, rh: {add: 1, on: 'chord'}}],
    ['hymn', {lh: {family: 'strike', kind: 'hymn', rhythm: 'held'}, rh: {add: 0}}],
    ['arpeggio', {lh: {family: 'arp', kind: 'open', rhythm: '8'}, rh: {add: 1, on: 'beat'}}],
    ['bass', {lh: {family: 'bass', kind: 'alt', rhythm: ''}, rh: {add: 2, on: 'all'}}],
    ['wide', {lh: {family: 'arp', kind: 'wide', rhythm: '16', pedal: true, oct: 1}, rh: {add: 1, on: 'chord'}}],
    ['chorale', {lh: {family: 'dynamic', kind: 'chorale', rhythm: 'held'}, rh: {add: 1, on: 'beat'}}],
    ['guitar', {lh: {family: 'guitar', kind: 'folk', rhythm: '8'}, rh: {add: 0}}],
    ['picking', {lh: {family: 'guitar', kind: 'pick', rhythm: '8'}, rh: {add: 1, on: 'chord'}}],
    ['picking-shuffled', {lh: {family: 'guitar', kind: 'pick', rhythm: '8', seed: 42}, rh: {add: 0}}],
    ['country', {lh: {family: 'guitar', kind: 'country', rhythm: '8'}, rh: {add: 0}}],
    ['backbeat', {lh: {family: 'guitar', kind: 'backbeat', rhythm: '8'}, rh: {add: 0}}],
    ['pop', {lh: {family: 'guitar', kind: 'pop', rhythm: '8'}, rh: {add: 0}}],
    ['right only', {lh: null, rh: {add: 2, on: 'long'}}],
  ];
  // a layer's length in sixteenths, and the pitches sounding at each time
  function layerOf(staff, nominal) {
    let at = 0; const notes = [];
    const walk = (e, f) => kids(e).forEach((c) => {
      const n = c.localName;
      if (n === 'note' || n === 'rest' || n === 'chord' || n === 'space') {
        const d = 16 / parseInt(c.getAttribute('dur') || '4', 10) * (2 - Math.pow(0.5, parseInt(c.getAttribute('dots') || '0', 10))) * f;
        if (n !== 'rest' && n !== 'space') notes.push([at, at + d, c]);
        at += d;
      } else if (n === 'mRest') at += nominal;
      else if (n === 'tuplet') walk(c, f * parseInt(c.getAttribute('numbase') || '2', 10) / parseInt(c.getAttribute('num') || '3', 10));
      else if (n === 'beam' || n === 'layer') walk(c, f);
    });
    walk(staff, 1);
    return {len: at, notes};
  }
  const out = {sheets: 0, runs: 0, problems: [], left: 0, right: 0, noLeft: [], shown: {}, midi: 0, repeats: 0};
  const ids = Object.keys(pack).sort();
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    if (only ? !only.includes(id) : i % step) continue;
    out.sheets++;
    let xml = pack[id].replace(/<back>[\s\S]*<\/back>/, '');
    const variants = [['', xml]];
    if (only || i % (step * 6) === 0) {   // also as Verovio writes a transposed sheet
      tk.setOptions({transpose: '+1'}); tk.loadData(xml); variants.push([' +1', tk.getMEI()]); tk.setOptions({transpose: ''});
    }
    for (const [vname, text] of variants) for (const [name, choice] of CHOICES) {
      const where = id + vname + ' ' + name;
      try {
        const doc = new DOMParser().parseFromString(text, 'application/xml');
        const hasChords = doc.getElementsByTagNameNS(NS, 'harm').length > 0, kind = /type="kind">chords</.test(text);
        if (kind) continue;
        const added = addPiano(doc, choice);
        out.runs++; out.left += added.left; out.right += added.right;
        // bars with repeats and endings: the order they are played in
        if (id === 'BF465' && name === 'hymn' && !vname) {
          const sc0 = scoreOf(new DOMParser().parseFromString(text, 'application/xml'), choice, {hands: false});
          if (sc0.order.length !== 46) out.problems.push(where + ': the repeat should play 46 bars, not ' + sc0.order.length + ' of ' + sc0.bars);
        }
        if (choice.lh && hasChords && !added.left) out.noLeft.push(where);
        if (only) out.shown[where] = added;
        let unit = 4, count = 4;
        const sd = doc.getElementsByTagNameNS(NS, 'scoreDef')[0];
        if (sd) { unit = parseInt(sd.getAttribute('meter.unit') || '4', 10); count = parseInt(sd.getAttribute('meter.count') || '4', 10); }
        Array.from(doc.getElementsByTagNameNS(NS, 'measure')).forEach((m, mi) => {
          const staffs = kids(m).filter((c) => c.localName === 'staff');
          if (choice.lh && added.left && staffs.length !== 2) { out.problems.push(where + ': bar ' + (mi + 1) + ' has ' + staffs.length + ' staves'); return; }
          if (staffs.length < 2) return;
          const one = layerOf(staffs[0], count * 16 / unit), two = layerOf(staffs[1], one.len);
          if (Math.abs(one.len - two.len) > 0.01) out.problems.push(where + ': bar ' + (mi + 1) + ' is ' + one.len + ' above, ' + two.len + ' below');
        });
        if (!tk.loadData(new XMLSerializer().serializeToString(doc))) out.problems.push(where + ': Verovio does not read it');
        // what plays: finite and in order, every element it lights up is in the sheet that is drawn, and it is a MIDI file
        const hands = !!choice.lh || choice.rh.add > 0, sc = scoreOf(new DOMParser().parseFromString(text, 'application/xml'), choice, {hands});
        const have = new Set(Array.from(doc.getElementsByTagNameNS(NS, '*')).map((e) => e.getAttributeNS('http://www.w3.org/XML/1998/namespace', 'id')));
        if (!sc || !sc.events.length) out.problems.push(where + ': nothing to play');
        else {
          const badEv = sc.events.find((e, k) => !(e.q >= 0 && e.d > 0 && e.note > 20 && e.note < 110 && e.q + e.d <= sc.length + 4) || (k && e.q < sc.events[k - 1].q));
          if (badEv) out.problems.push(where + ': a note at ' + badEv.q + ' (' + badEv.note + ', ' + badEv.d + ') of ' + sc.length);
          // (a sheet with its four voices: the alto, tenor and bass are drawn at the Original level only, so they may be missing here)
          const parts = /type="parts"/.test(text) ? new Set(Array.from(text.matchAll(/xml:id="(v\d+)"/g)).map((m) => m[1])) : new Set();
          const lost = Object.keys(sc.idQ).filter((id) => !have.has(id) && !parts.has(id));
          if (lost.length) out.problems.push(where + ': ' + lost.length + ' elements to light up are not in the sheet, e.g. ' + lost[0]);
          if (hands && choice.lh && !sc.events.some((e) => e.hand === 'l') && added.left) out.problems.push(where + ': no left hand in the notes to play');
          if (sc.order.length < sc.bars) out.problems.push(where + ': ' + sc.order.length + ' bars played of ' + sc.bars);
          if (i % 7 === 0 && name === 'arpeggio') {
            const midi = parseMidi(toMidi(sc, 90, id).buffer);
            if (midi.notes.length !== sc.events.length) out.problems.push(where + ': MIDI has ' + midi.notes.length + ' notes of ' + sc.events.length);
            out.midi = (out.midi || 0) + 1;
          }
          out.repeats = (out.repeats || 0) + (sc.order.length > sc.bars ? 1 : 0);
        }
      } catch (e) {
        out.problems.push(where + ': ' + e.message);
      }
    }
  }
  return out;
}

// the sheet's own player and toolbar, on E8 and BF528. The tests of the old Both hands panel (which became the Bottom Dock
// on 2026-11-27) were retired on 2026-12-18; the Dock's own tests are still to be written.
async function ui(page) {
  let failed = 0;
  const test = async (name, fn) => {
    try { await fn(); console.log('  ✓ ' + name); } catch (e) { failed++; console.log('  ✗ ' + name + '\n      ' + String(e.message || e).split('\n')[0]); }
  };
  const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
  // wait until the sheet has stopped being redrawn
  const settle = async () => {
    let last = -1;
    for (let i = 0; i < 40; i++) {
      await page.waitForTimeout(200);
      const now = await page.evaluate(() => (document.querySelector('.sheet-music') || {innerHTML: ''}).innerHTML.length);
      if (now === last && now > 0) return;
      last = now;
    }
  };
  const openSheet = async (id) => { await page.goto(BASE + '#/sheet/' + id); await page.waitForSelector('.sheet-music svg'); await page.waitForFunction((x) => document.title.startsWith(x + ' ·'), id); await settle(); };
  await openSheet('E8');
  await test('a fermata holds the note only in a sheet with the requiredFermata flag: the music waits as long again (or longer: a number), and what sounds with it is held', async () => {
    const r = await page.evaluate(async () => {
      const {scoreOf, DEFAULT} = await import('./piano.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), pack = await fetchGzJson(v.sheets.BF);
      const text = pack.BF421.replace(/<back>[\s\S]*<\/back>/, ''), n = (text.match(/<fermata /g) || []).length;
      const doc = (t) => new DOMParser().parseFromString(t, 'application/xml');
      const flagged = text.replace('</pubStmt>', '<identifier type="requiredFermata">true</identifier></pubStmt>');
      const withF = scoreOf(doc(flagged), DEFAULT, {hands: true}), without = scoreOf(doc(text.replace(/<fermata [^>]*\/>/g, '')), DEFAULT, {hands: true}), unflagged = scoreOf(doc(text), DEFAULT, {hands: true});
      const ids = [...text.matchAll(/<fermata startid="#([^"]+)"/g)].map((m) => m[1]);
      const held = withF.events.filter((e) => e.hand === 'm' && e.ids.some((id) => ids.includes(id)));
      const heldNo = without.events.filter((e) => e.hand === 'm' && e.ids.some((id) => ids.includes(id)));
      const thrice = scoreOf(doc(text.replace('</pubStmt>', '<identifier type="requiredFermata">3</identifier></pubStmt>')), DEFAULT, {hands: true});
      const held3 = thrice.events.filter((e) => e.hand === 'm' && e.ids.some((id) => ids.includes(id)));
      return {n, extra: withF.length - without.length, extra3: thrice.length - without.length, held: held.map((e) => e.d), held3: held3.map((e) => e.d), plain: heldNo.map((e) => e.d), ordered: withF.events.every((e, i, a) => !i || a[i - 1].q <= e.q + 1e-9), unflaggedSame: unflagged.length === without.length};
    });
    assert(r.n > 0 && r.extra >= 1 * r.n * 0.5 && r.held.length > 0 && r.held.every((d, i) => d > r.plain[i] + 0.99) && r.ordered && r.unflaggedSame, 'longer by the waits, the note held: ' + JSON.stringify(r));
    assert(r.extra3 > r.extra && r.held3.every((d, i) => d >= r.held[i] - 1e-9) && r.held3.some((d, i) => d > r.held[i] + 0.5), 'requiredFermata 3: the held notes last three times as long: ' + JSON.stringify(r));
  });
  await test('a sheet whose tempo changes on the way: the notes after it come faster, at any speed, and the MIDI file has it', async () => {
    const r = await page.evaluate(async () => {
      const {scoreOf, DEFAULT} = await import('./piano.js'), {toMidi} = await import('./player.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), text = (await fetchGzJson(v.sheets.BF)).BF609;
      const doc = (t) => new DOMParser().parseFromString(t, 'application/xml'), own = parseFloat(/midi.bpm="([\d.]+)"/.exec(text)[1]);
      let k = 0;
      const faster = text.replace(/<\/measure>/g, (m) => (++k === 5 ? '<tempo staff="1" tstamp="1" midi.bpm="' + own * 2 + '">x</tempo>' : k === 9 ? '<tempo staff="1" tstamp="1" midi.bpm="' + own + '">x</tempo>' : '') + m);
      const a = scoreOf(doc(text), DEFAULT, {hands: true}), b = scoreOf(doc(faster), DEFAULT, {hands: true});
      const q5 = b.barAt.find((x) => x.bar === 5).q, q9 = b.barAt.find((x) => x.bar === 9).q, bytes = Array.from(toMidi(b, 100));
      const set = []; bytes.forEach((x, i) => { if (x === 0xff && bytes[i + 1] === 0x51 && bytes[i + 2] === 3) set.push(Math.round(60e6 / (bytes[i + 3] * 65536 + bytes[i + 4] * 256 + bytes[i + 5]))); });
      return {plain: !a.clock && !a.tempos, same: a.events.length === b.events.length && a.length === b.length, q5, q9, end: b.length, x: [q5, q9, b.length].map(b.clock.at), set};
    });
    assert(r.plain && r.same, 'a sheet without a change is as before, and the change moves no note: ' + JSON.stringify(r));
    assert(Math.abs(r.x[0] - r.q5) < 1e-6 && Math.abs(r.x[1] - (r.q5 + (r.q9 - r.q5) / 2)) < 1e-6 && Math.abs(r.x[2] - (r.end - (r.q9 - r.q5) / 2)) < 1e-6, 'four bars in half the time: ' + JSON.stringify(r));
    assert(r.set.slice(0, 3).join() === '100,200,100', 'the MIDI file changes tempo twice: ' + r.set);
  });
  await test('a sheet that names a strum on the beat is strummed so whichever way a strum is picked', async () => {
    const r = await page.evaluate(async () => {
      const {scoreOf, strumChoice, presetChoice, PRESETS} = await import('./piano.js'), {jukeboxScore} = await import('./jukebox.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), pack = await fetchGzJson(v.sheets.BF);
      const plain = pack.BF421.replace(/<identifier type="hands">[^<]*<\/identifier>/, '').replace(/midi\.bpm="[^"]*"/, 'midi.bpm="100"');
      const sheet = (hands) => plain.replace('</pubStmt>', '<identifier type="hands">' + hands + '</identifier></pubStmt>');
      const doc = (t) => new DOMParser().parseFromString(t, 'application/xml');
      const strokes = (score) => JSON.stringify(score.events.filter((e) => e.hand === 'l').map((e) => [e.q, e.d, e.p]));
      const ways = (xml) => {
        const out = {};
        for (const k of ['folk', 'ballad', 'pick', 'country']) {
          out['jukebox ' + k] = strokes(jukeboxScore(xml, null, 'guitar-' + k, true).score);
          out['guitar sheet ' + k] = strokes(scoreOf(doc(xml), strumChoice({kind: k}, 0), {hands: true, loop: true}));
        }
        out['panel folk'] = strokes(scoreOf(doc(xml), presetChoice(PRESETS.find((p) => p.id === 'guitar')), {hands: true}));
        out['jukebox flowing'] = strokes(jukeboxScore(xml, null, 'flowing', true).score);
        return out;
      };
      const eighths = ways(sheet('guitar/folk/8')), quarters = ways(sheet('guitar/folk/4')), none = ways(plain), count = (s) => JSON.parse(s).length;
      return {bpm: /midi\.bpm="100"/.test(plain), rows: Object.keys(eighths).map((k) => ({k, n8: count(eighths[k]), n4: count(quarters[k]), same: eighths[k] === quarters[k], unmarked: eighths[k] === none[k]}))};
    });
    assert(r.bpm && r.rows.every((x) => x.n8 > 0 && x.unmarked), 'eighths unless the sheet says otherwise: ' + JSON.stringify(r));
    assert(r.rows.every((x) => (/folk|ballad/.test(x.k) ? x.n4 < x.n8 : x.same)), 'fewer strokes for the strums, the rest as it was: ' + JSON.stringify(r));
  });
  await test('an upbeat has its left hand from the second round on (BF704 laid over the last bar, and the others)', async () => {
    const rows = await page.evaluate(async () => {
      const {jukeboxScore} = await import('./jukebox.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), out = [];
      const bf = await fetchGzJson(v.sheets.BF), ns = await fetchGzJson(v.sheets.NS);
      for (const [pack, id] of [[bf, 'BF704']].concat(Object.keys(ns).filter((k, i) => i % 25 === 0).map((k) => [ns, k]))) {
        for (const style of ['flowing', 'lively', 'guitar-folk', 'guitar-pick']) {
          const s = jukeboxScore(pack[id], null, style, true).score, up = s.barAt.length > 1 ? s.barAt[1].q : 0, L = s.loop;
          const m = /meter\.count="(\d+)"[^>]*meter\.unit="(\d+)"/.exec(pack[id]), whole = m ? m[1] * 4 / m[2] : 4;
          if (!(up < whole - 0.01) || up < 1) continue;
          const left = (l, a, z) => l.filter((e) => e.hand === 'l' && e.q >= a - 1e-6 && e.q < z - 1e-6).length;
          out.push({id, style, up, first: left(s.events, 0, up), round: L ? left(L.steady, 0, up) + L.steady.filter((e) => e.hand === 'l' && e.q + e.d > L.lapLen + 0.9 * Math.min(up, 1)).length : 0,   // struck in it, or held into it
            merged: !!L && L.lapLen < s.length - 0.01,
            sorted: !!L && L.steady.every((e, i) => !i || e.q >= L.steady[i - 1].q - 1e-9), inLap: !!L && L.steady.every((e) => e.q >= 0 && e.q < L.lapLen)});
        }
      }
      return out;
    });
    const bad = rows.filter((x) => x.first || !x.round || !x.sorted || !x.inLap);
    assert(rows.length > 12 && rows.some((x) => x.id === 'BF704' && x.merged) && rows.some((x) => !x.merged) && !bad.length, rows.length + ' rows, bad: ' + JSON.stringify(bad.slice(0, 6)));
  });
  await test('of two endings the sheet plays and draws the one that fits Loop, in every key and view (BF484)', async () => {
    const r = await page.evaluate(async () => {
      const {jukeboxScore} = await import('./jukebox.js'), {SheetView} = await import('./sheet.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), xml = (await fetchGzJson(v.sheets.BF)).BF484, out = {views: []};
      for (const loop of [true, false]) {
        const s = jukeboxScore(xml, null, 'flowing', loop).score, last = s.barAt[s.barAt.length - 1], mel = s.events.filter((e) => e.hand === 'm'), low = s.events.filter((e) => e.hand === 'l').sort((a, b) => b.q - a.q || a.note - b.note)[0];
        out[loop ? 'on' : 'off'] = {bars: s.bars, last: last.bar, held: mel[mel.length - 1].d, lap: s.loop ? s.loop.lapLen : 0, bass: low.note % 12};
      }
      const host = document.createElement('div'); host.style.width = '900px'; document.body.appendChild(host);
      const view = new SheetView(host), base = {shift: 0, guitar: false, staff: true, hands: false, scale: 40, melody: false};
      await view.show('BF484', base);
      const count = () => view.meiDoc.getElementsByTagName('measure').length + '/' + (host.querySelectorAll('g.measure').length || new Set(Array.from(host.querySelectorAll('.jp-bar')).map((e) => e.dataset.bar)).size);
      for (const ch of [{}, {shift: 2}, {shift: 0, guitar: true}, {guitar: false, jianpu: 'only'}]) {
        await view.set(ch);
        view.setLoop(false); const off = count(); view.setLoop(true); const on = count(), kind = () => view.meiDoc.getElementsByTagName('measure')[31].getAttribute('type'), a = kind(); view.setLoop(false);
        out.views.push([JSON.stringify(ch), off, on, a, count(), kind()].join(' '));
      }
      view.destroy(); host.remove();
      return out;
    });
    assert(r.on.bars === 32 && r.on.last === 32 && r.on.held === 4.5 && r.on.lap === 128, 'round again with bar 32: ' + JSON.stringify(r));
    assert(r.off.bars === 32 && r.off.last === 32 && r.off.held === 4.5 && r.off.bass === 7, 'without it the song ends on its own bar 32, on G: ' + JSON.stringify(r));
    assert(r.views.length === 4 && r.views.every((t) => / 32\/32 32\/32 loop 32\/32 end$/.test(t)), 'only the one that fits is drawn: ' + JSON.stringify(r.views));
  });
  await test('a bar that leads back keeps its chord to its end: before a first bar with a chord of its own (BF577), under one with only the upbeat (BF163)', async () => {
    const r = await page.evaluate(async () => {
      const {oneEnding} = await import('./piano.js'), {jukeboxScore} = await import('./jukebox.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), all = await fetchGzJson(v.sheets.BF);
      const tryOut = (xml, chord) => {
      const doc = new DOMParser().parseFromString(xml, 'text/xml');
      oneEnding(doc, false);   // these songs have two endings by now: the one for the end alone, as a plain sheet
      const ms = Array.from(doc.getElementsByTagName('measure')), last = ms[ms.length - 1]; last.removeAttribute('type');
      const text = () => new XMLSerializer().serializeToString(doc);
      const lapOf = () => { const s = jukeboxScore(text(), null, 'guitar-folk', true).score, from = s.barAt[s.barAt.length - 1].q, L = s.loop, lap = L ? L.lapLen : s.length + s.loopGap;
        const late = (L ? L.steady.filter((e) => e.hand === 'l' && lap === from && e.q < 4) : s.events.filter((e) => e.hand === 'l' && e.q >= from)).map((e) => e.note % 12);
        return [lap, s.length, L && L.lapLen === from ? 'under' : 'before', late.every((n) => chord.includes(n))]; };
      const plain = lapOf();
      last.setAttribute('type', 'loop');
      Array.from(last.getElementsByTagName('harm')).forEach((h, k) => { if (k) h.parentNode.removeChild(h); else h.textContent = chord.name; });
      return {plain, leads: lapOf()};
      };
      return {own: tryOut(all.BF577, Object.assign([9, 1, 4, 7], {name: 'A7'})), up: tryOut(all.BF163, Object.assign([9, 0, 4, 7], {name: 'Am7'}))};
    });
    assert([r.own, r.up].every((x) => x.plain[0] === x.plain[1] - 4), 'a plain last bar goes under the first one: ' + JSON.stringify(r));
    assert(r.own.leads[0] === r.own.leads[1], 'one that leads back is played before a first bar with its own chord: ' + JSON.stringify(r));
    assert(r.up.leads[0] === r.up.leads[1] - 4 && r.up.leads[3], 'and under one with only the upbeat, its chord to the end: ' + JSON.stringify(r));
  });
  await test('the Backbeat strum is offered for four beats in the bar, and the guitar sheet starts on the sheet\'s own guitar style', async () => {
    const r = await page.evaluate(async () => {
      const {strumOfSheet} = await import('./piano.js'), {handsOf} = await import('./sheet.js'), {stylesOf, sheetInfo, jukeboxScore} = await import('./jukebox.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), xml = (await fetchGzJson(v.sheets.BF)).BF526;
      const kind = (hands) => strumOfSheet(handsOf(new DOMParser().parseFromString(xml.replace(/(type="hands">)[^<]*/, '$1' + hands), 'application/xml'))).kind;
      const offered = (x) => stylesOf('guitar', sheetInfo(x)).some((s) => s.id === 'guitar-backbeat');
      return {ballad: kind('guitar/ballad/8'), piano: kind('dynamic/adaptive/8 rh=1:chord'), four: offered(xml), three: offered(xml.replace(/meter\.count="4"/g, 'meter.count="3"')),
        slaps: jukeboxScore(xml, null, 'guitar-backbeat', true).score.events.filter((e) => e.hand === 'l' && e.mute).length};
    });
    assert(r.ballad === 'ballad' && r.piano === 'folk' && r.four && !r.three && r.slaps > 100, JSON.stringify(r));
  });
  await test('the sheet sounds: rendered without a speaker it has body and does not clip', async () => {
    const level = await page.evaluate(async () => {
      const {scoreOf} = await import('./piano.js'), {renderScoreForTest} = await import('./player.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), pack = await fetchGzJson(v.sheets.E);
      const xml = pack.E8.replace(/<back>[\s\S]*<\/back>/, ''), out = {};
      for (const [name, hands, choice] of [['lead', false, null], ['piano', true, {lh: {family: 'arp', kind: 'open', rhythm: '8'}, rh: {add: 2, on: 'beat'}}],
        ['guitar', true, {lh: {family: 'guitar', kind: 'folk', rhythm: '8'}, rh: {add: 0}}]]) {
        out[name + 'Guitar'] = scoreOf(new DOMParser().parseFromString(xml, 'application/xml'), choice, {hands}).events.filter((e) => e.inst === 'guitar').length;
        const sc = scoreOf(new DOMParser().parseFromString(xml, 'application/xml'), choice, {hands});
        out[name] = await renderScoreForTest(sc, 100, 8);
      }
      return out;
    });
    assert(level.lead.rms > 0.002 && level.lead.peak < 1, 'the lead sheet: ' + JSON.stringify(level.lead));
    assert(level.piano.rms > level.lead.rms && level.piano.peak < 1, 'the piano part is fuller and does not clip: ' + JSON.stringify(level));
    assert(level.guitarGuitar > 50 && level.pianoGuitar === 0, 'Guitar strums on the guitar, the piano part does not: ' + JSON.stringify(level));
    assert(level.guitar.rms > level.lead.rms && level.guitar.peak < 1, 'the guitar sounds and does not clip: ' + JSON.stringify(level.guitar));
  });
  await test('⋯ Print prints the sheet alone, cut into pages, and puts it back for the screen after', async () => {
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    const before = await page.locator('.sheet-music svg').count();
    await page.click('.sheet-bar .tb.sheet-more');
    await page.click('.share-menu button:has-text("Print")');
    assert(await page.evaluate(() => window.__printed) === 1, 'the print dialog opens');
    assert(await page.evaluate(() => document.documentElement.classList.contains('print-sheet')), 'only the sheet prints');
    await page.emulateMedia({media: 'print'});
    assert(await page.locator('.sheet-bar').isHidden() && await page.locator('.sheet-title').isVisible(), 'no toolbar on paper, the title is');
    const heights = await page.$$eval('.sheet-music svg', (s) => s.map((e) => e.getBoundingClientRect().height));
    assert(heights.length >= 1 && Math.max(...heights) <= 1000, 'pages that fit a sheet of paper: ' + heights.map(Math.round).join(', '));
    await page.emulateMedia({media: 'screen'});
    await page.evaluate(() => dispatchEvent(new Event('afterprint')));
    await page.waitForTimeout(200);
    assert(!await page.evaluate(() => document.documentElement.classList.contains('print-sheet') || !!document.querySelector('.print-path')), 'the page is back');
    assert(await page.locator('.sheet-music svg').count() === before, 'laid out for the screen again');
  });
  await test('a chords-only sheet (BF528) has its Play button disabled', async () => {
    await page.setViewportSize({width: 800, height: 900});
    await page.evaluate(async () => {   // as if BF528 had only chords (no such New Tune is left)
      const {host} = await import('./host.js'), mei = host.mei;
      host.mei = async (id) => { const x = await mei(id); return id === 'BF528' ? x.replace('</identifier>', '</identifier><identifier type="kind">chords</identifier>') : x; };
    });
    await page.goto(BASE + '#/h/BF528'); await page.waitForSelector('.hymn'); await settle();
    const play = page.locator('.hymn-nav .icon-btn.play');
    assert(await play.isDisabled(), 'BF528: Play is disabled');
    assert(await play.getAttribute('title') === 'No tune for this hymn', 'BF528 title: ' + await play.getAttribute('title'));
  });
  return failed;
}

(async () => {
  const server = spawn('python3', [path.join(__dirname, '..', 'serve.py'), '--port', String(PORT), '--bind', '127.0.0.1'], {stdio: 'ignore'});
  const browser = await chromium.launch(process.env.CHROME ? {executablePath: process.env.CHROME} : {});
  let bad = 0;
  try {
    await waitForServer();
    const page = await (await browser.newContext()).newPage();
    page.on('pageerror', (e) => { bad++; console.log('  page error: ' + e.message); });
    await page.goto(BASE);
    await page.waitForSelector('body.ready', {timeout: 120000});
    if (!only) bad += await ui(page);
    const version = await (await fetch(BASE + 'data/version.json')).json();
    const total = {sheets: 0, runs: 0, left: 0, right: 0, midi: 0, repeats: 0};
    for (const [group, file] of Object.entries(version.sheets)) {
      if (uiOnly) break;
      if (only && !only.some((id) => id.replace(/\d+$/, '') === group)) continue;
      const t = Date.now(), r = await page.evaluate(inPage, {file, step, only});
      for (const k of Object.keys(total)) total[k] += r[k];
      bad += r.problems.length;
      console.log(`  ${r.problems.length ? '✗' : '✓'} ${group}: ${r.sheets} sheets, ${r.runs} piano parts (${Date.now() - t} ms)` +
        (r.noLeft.length ? `; no left hand: ${r.noLeft.slice(0, 5).join(', ')}${r.noLeft.length > 5 ? ' … ' + r.noLeft.length : ''}` : ''));
      r.problems.slice(0, 12).forEach((p) => console.log('      ' + p));
      if (r.problems.length > 12) console.log('      … ' + r.problems.length + ' in all');
      if (only) console.log(JSON.stringify(r.shown, null, 1));
    }
    console.log(`${total.sheets} sheets, ${total.runs} piano parts, ${total.left} notes in the left hand, ${total.right} added to the right; ` +
      `${total.repeats} that play with repeats, ${total.midi} saved as MIDI and read back: ` +
      (bad ? bad + ' PROBLEMS' : 'all whole bars that Verovio reads'));
  } finally {
    await browser.close();
    server.kill();
  }
  process.exit(bad ? 1 : 0);
})();
