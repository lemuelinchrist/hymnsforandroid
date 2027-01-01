#!/usr/bin/env node
// The editor in a browser, on copies of a few sheets of the app (nothing of the app or of temp/ is touched):
//   PW=$(npm root -g)/playwright node tools/lead-sheet-editor/test_page.cjs [folder for pictures]
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), {spawn, execFileSync} = require('child_process'), {chromium} = require(process.env.PW || 'playwright');
const REPO = path.join(__dirname, '../..'), T = fs.mkdtempSync(path.join(os.tmpdir(), 'lead-')), PORT = 8790 + (process.pid % 100), A = 'app/src/main/assets/', U = `http://127.0.0.1:${PORT}/`, pics = process.argv[2];
for (const d of [A + 'sheetMei', A + 'sheetLyrics', 'tools/ns-polish/hard', 'tools/ns-polish/medium', 'tools/ns-polish/orig', 'root']) fs.mkdirSync(path.join(T, d), {recursive: true});
const IDS = ['NS1', 'NS10016', 'NS143', 'NS49', 'NS39', 'NS732', 'BF577', 'E12', 'BF484', 'BF163', 'BF526', 'NS42', 'NS3'];
const sheet = (i, root = T) => path.join(root, A, 'sheetMei', i + '.mei'), read = (i) => fs.readFileSync(sheet(i), 'utf8'), was = {};
// the sheets as they were in this commit: those of the app go on changing
const orig = (i) => was[i] || (was[i] = execFileSync('git', ['show', '550c9aa3a:' + A + 'sheetMei/' + i + '.mei'], {cwd: REPO, encoding: 'utf8', maxBuffer: 1e8}));
IDS.forEach((i) => fs.writeFileSync(sheet(i), orig(i)));
for (const k of ['hard', 'medium']) fs.writeFileSync(path.join(T, 'tools/ns-polish', k, 'NS49.txt'), 'x');
const srv = spawn('python3', [path.join(__dirname, 'server.py'), '--port', PORT, '--root', path.join(T, 'root')], {env: Object.assign({}, process.env, {LEAD_SHEET_APP: T}), stdio: ['ignore', 'ignore', 'inherit']});
let n = 0;
(async () => {
  for (let k = 0; k < 50; k++) { try { await fetch(U); break; } catch (e) { await new Promise((r) => setTimeout(r, 100)); } }
  const b = await chromium.launch(), p = await b.newPage({viewport: {width: 1500, height: 950}}), errors = [];
  p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  const shot = async (name) => { if (pics) await p.screenshot({path: path.join(pics, name + '.png')}); };
  const test = async (name, f) => { await f(); n++; console.log('ok  ' + name); };
  const type = async (id) => { await p.fill('#find', id); await p.press('#find', 'Enter'); };
  const opened = (id) => p.waitForFunction((i) => window.leadSheet.sheet() && document.getElementById('music').innerHTML && new URLSearchParams(location.search).get('song') === i && /From the app|draft/.test(document.getElementById('status').textContent), id);
  const saved = () => p.waitForFunction(() => /^Saved/.test(document.getElementById('status').textContent));
  const folder = (i) => path.join(T, 'root', i), toast = () => p.textContent('#toast');
  await p.goto(U);
  await test('without a song the page asks for a number', async () => { await p.waitForSelector('#blocked:not([hidden])'); assert.match(await p.textContent('#blockedText'), /number/); });
  await test('ns 10016: the sheet of the app, its recordings, and no folder before a change', async () => {
    await type('ns 10016'); await opened('NS10016'); await p.waitForTimeout(1800);
    assert.ok(!fs.existsSync(folder('NS10016')));
    const s = await p.evaluate(() => window.leadSheet.sheet()); assert.equal(s.title, 'Nothing compares to You'); assert.ok(await p.$('#music svg .harm'));
    if (fs.existsSync(path.join(REPO, '../HymnsLibrary/_state/ledger.tsv'))) {
      const recs = await p.$$eval('#recWhich option', (o) => o.map((x) => x.value)); assert.ok(recs.length > 1, 'recordings: ' + recs);
      await p.selectOption('#recWhich', recs[1]); const r = await p.evaluate(() => fetch(document.getElementById('audio').src, {headers: {Range: 'bytes=0-99'}}).then((x) => [x.status, x.headers.get('Content-Type')])); assert.equal(r[0], 206); assert.match(r[1], /^audio\//);
    }
    await shot('open');
  });
  await test('a four-part sheet (NS1, E12) is not shown, and no key or button can change it', async () => {
    for (const i of ['NS1', 'e12']) {
      await type(i); await p.waitForSelector('#blocked:not([hidden])'); assert.match(await p.textContent('#blockedText'), /four-part/); assert.equal(await p.evaluate(() => window.leadSheet.sheet()), null);
      await p.keyboard.press('ArrowUp'); await p.keyboard.press('Delete'); await p.waitForTimeout(1800);
      assert.ok(await p.isVisible('#blocked')); assert.ok(!await p.isVisible('#toappBtn')); assert.equal(read(i.toUpperCase()), orig(i.toUpperCase()));
    }
    const r = await fetch(U + 'api/sheet?song=NS1&rev=', {method: 'PUT', body: '{"notes":[]}'}); assert.equal(r.status, 403);
    const q = await fetch(U + 'api/toapp?song=NS1', {method: 'POST', body: '{"base":"","cur":"","md5":"","write":true}'}); assert.equal(q.status, 403); await shot('four');
  });
  await test('a sheet whose key changes says so; an unknown number says so and keeps the page', async () => {
    await type('NS732'); await p.waitForFunction(() => /key or the time/.test(document.getElementById('blockedText').textContent));
    await type('BF65'); await opened('NS143'); assert.match(await toast(), /BF65 is sung to NS143/);
    await type('NS99999'); await p.waitForFunction(() => /no hymn/.test(document.getElementById('toast').textContent)); assert.ok(await p.evaluate(() => !!window.leadSheet.sheet()));
  });
  await test('Save to app with nothing changed writes nothing', async () => {
    await p.click('#toappBtn'); await p.waitForFunction(() => /nothing to save/.test(document.getElementById('toast').textContent)); assert.equal(read('NS143'), orig('NS143'));
  });
  await test('a chord changed in NS49: the draft begins, the list shows it, Not now writes nothing, Save to app changes only that bar', async () => {
    await type('NS49'); await opened('NS49');
    const at = await p.evaluate(() => { const s = window.leadSheet.sheet(), i = s.notes.findIndex((x, k) => k > 8 && x.ch); window.leadSheet.select(i); return i; });
    await p.fill('#chord', 'A9'); await p.press('#chord', 'Enter'); await saved();
    assert.ok(fs.existsSync(path.join(folder('NS49'), 'leadsheet.json'))); assert.equal(fs.readdirSync(path.join(folder('NS49'), 'leadsheet.history')).length, 1); assert.ok(at > 0);
    assert.ok((await p.$$eval('#song option', (o) => o.map((x) => x.value))).includes('NS49'));
    await p.click('#toappBtn'); await p.waitForSelector('#toapp:not([hidden])'); assert.equal(await p.$$eval('#toappList div', (d) => d.length), 1); assert.match(await p.textContent('#toappList'), /chords.*→.*A9/); await shot('save');
    await p.click('#toappClose'); assert.equal(read('NS49'), orig('NS49'));
    await p.click('#toappBtn'); await p.waitForSelector('#toapp:not([hidden])'); await p.click('#toappWrite'); await p.waitForFunction(() => /^In the app/.test(document.getElementById('status').textContent));
    const bars = (t) => t.match(/<measure\b[\s\S]*?<\/measure>/g).map((m) => m.replace(/\s*<harm[^>]*type="hard"[^>]*>[^<]*<\/harm>/g, '').replace(/\s*<verse[\s\S]*?<\/verse>/g, '').replace(/><\/note>/g, '/>').replace(/\n/g, '')), x = bars(orig('NS49')), y = bars(read('NS49'));
    assert.equal(x.filter((m, k) => m !== y[k]).length, 1); assert.ok(/source">Hymns For Android</.test(read('NS49'))); assert.ok(!/type="hard"/.test(read('NS49')));
    for (const k of ['hard', 'medium']) assert.ok(!fs.existsSync(path.join(T, 'tools/ns-polish', k, 'NS49.txt')));
    assert.match(fs.readFileSync(path.join(T, 'root/app-saves.tsv'), 'utf8'), /NS49\tbars \d+\tchords/);
    await p.click('#toappBtn'); await p.waitForFunction(() => /nothing to save/.test(document.getElementById('toast').textContent));
  });
  await test('an ending for the loop, made with the buttons, goes into NS39', async () => {
    fs.writeFileSync(path.join(T, A, 'sheetLyrics/S8.json'), JSON.stringify({hymn: 'S8', parent: 'NS39', syl: Object.fromEntries([...orig('NS39').matchAll(/<note xml:id="([^"]+)"[^>]*(?<!\/)>(?:(?!<\/note>)[\s\S])*?<verse n="1"/g)].map((m) => [m[1], m[1]]))}));
    await type('NS39'); await opened('NS39');
    assert.deepEqual(await p.evaluate(() => { const n = window.leadSheet.sheet().notes, k = n.findIndex((x) => x.w && x.w[0] === 'Lamb'); return [n[k].d, n[k + 1].tie, n[k + 1].d, n[k + 1].w[0]]; }), [2, true, 4, '']);   // its word is under the second half in the app
    await p.evaluate(() => { const L = window.leadSheet, s = L.sheet(); L.select(s.notes.length - 1); L.act('endstop'); }); await saved();
    await p.evaluate(() => { const L = window.leadSheet, s = L.sheet(), k = s.notes.findIndex((n) => n.only); L.select(k); }); await shot('ending');
    await p.click('#toappBtn'); await p.waitForSelector('#toapp:not([hidden])'); assert.ok(await p.isVisible('#toappWrite'), await p.textContent('#toappMore')); await p.click('#toappWrite'); await p.waitForFunction(() => /^In the app/.test(document.getElementById('status').textContent)); assert.match(read('NS39'), /type="end"/);
    assert.match(read('NS39'), /xml:id="n14"[^>]*>\s*<verse n="1"><syl>Lamb/); const s8 = JSON.parse(fs.readFileSync(path.join(T, A, 'sheetLyrics/S8.json'))).syl; assert.equal(s8.n14, 'n15'); assert.ok(!('n15' in s8));   // the translation's words go along
  });
  await test('the app\'s sheet changed meanwhile: a warning; "Start again" opens the app\'s and keeps the draft among the versions', async () => {
    fs.writeFileSync(sheet('NS39'), read('NS39').replace(/midi\.bpm="\d+"/, 'midi.bpm="77"'));
    await p.click('#toappBtn'); await p.waitForSelector('#toapp:not([hidden])'); assert.ok(await p.isVisible('#toappNote')); assert.match(await p.textContent('#toappList'), /tempo/); await p.click('#toappClose');
    await p.click('[data-menu=versions]'); await p.click('#versions button:has-text("Start again")'); await p.waitForFunction(() => window.leadSheet.sheet() && window.leadSheet.sheet().tempo === 77);
    assert.ok(!fs.existsSync(path.join(folder('NS39'), 'leadsheet.json'))); assert.ok(fs.readdirSync(path.join(folder('NS39'), 'leadsheet.history')).length > 1);
  });
  await test('a translation that hangs its words on a note that goes: refused', async () => {
    fs.writeFileSync(path.join(T, A, 'sheetLyrics/S9.json'), JSON.stringify({hymn: 'S9', parent: 'NS10016', syl: Object.fromEntries([...orig('NS10016').matchAll(/<note xml:id="([^"]+)"[^>]*(?<!\/)>(?:(?!<\/note>)[\s\S])*?<verse n="1"/g)].map((m) => [m[1], 'x']))}));
    await type('NS10016'); await opened('NS10016'); await p.evaluate(() => { window.leadSheet.select(3); window.leadSheet.act('del'); window.leadSheet.act('before'); }); await saved();
    await p.click('#toappBtn'); await p.waitForSelector('#toapp:not([hidden])'); assert.match(await p.textContent('#toappMore'), /S9/); assert.ok(!await p.isVisible('#toappWrite')); await p.click('#toappClose'); assert.equal(read('NS10016'), orig('NS10016'));
  });
  await test('every piano part named in the app\'s sheets is taken over, and named the same again', async () => {
    const all = new Set(fs.readdirSync(path.join(REPO, A, 'sheetMei')).map((f) => fs.readFileSync(path.join(REPO, A, 'sheetMei', f), 'utf8')).filter((t) => !/type="parts">/.test(t)).map((t) => (/type="hands">([^<]*)/.exec(t) || [])[1]).filter(Boolean));
    await type('BF577'); await opened('BF577'); const t0 = read('BF577');
    for (const h of all) {
      const t = /type="hands">/.test(t0) ? t0.replace(/type="hands">[^<]*/, 'type="hands">' + h) : t0.replace('<identifier type="source">', '<identifier type="hands">' + h + '</identifier><identifier type="source">');
      fs.writeFileSync(sheet('BF577'), t); await type('NS143'); await opened('NS143'); await type('BF577'); await opened('BF577');
      await p.evaluate(() => { document.getElementById('toast').textContent = ''; }); await p.click('#toappBtn');
      await p.waitForFunction(() => /nothing to save/.test(document.getElementById('toast').textContent) || !document.getElementById('toapp').hidden); assert.ok(!await p.isVisible('#toapp'), h + ': ' + await p.textContent('#toappList'));
      if (!/^bass\/(bcc|alt)\/x$/.test(h)) assert.ok(await p.evaluate(() => !!window.leadSheet.sheet().acc), h + ' has no piano part on the page');
    }
  });
  await test('a slur whose word stands under its second note in the app (NS3, bar 15, "you") is drawn where the app has it', async () => {
    await type('NS3'); await opened('NS3'); const r = await p.evaluate(() => { const L = window.leadSheet, n = L.sheet().notes, k = n.findIndex((x) => x.w && x.w[0] === 'you'), m = L.mei(), ids = [...m.matchAll(/<(?:note|rest) xml:id="([^"]+)"/g)].map((x) => x[1]); L.select(k);
      return {here: [n[k - 1].w[0], n[k].p, n[k].d, n[k + 1].p, n[k + 1].w[0], n[k + 2].w[0]], slurs: [...m.matchAll(/<slur startid="#([^"]+)" endid="#([^"]+)"/g)].map((x) => [ids.indexOf(x[1]), ids.indexOf(x[2])]), k}; });
    assert.deepEqual(r.here, ['in', 71, 2, 69, '', 'and']); assert.ok(r.slurs.some((x) => x[0] === r.k && x[1] === r.k + 1), JSON.stringify(r)); assert.ok(!r.slurs.some((x) => x[0] === r.k - 1)); await shot('slur');
  });
  await test('a change made while the page reads the file again is kept', async () => {
    await type('NS42'); await opened('NS42'); let late = 0;
    await p.route(/api\/rev/, (r) => r.fulfill({json: {rev: 'another'}})); await p.route(/api\/sheet/, async (r) => { if (r.request().method() !== 'GET') return r.continue(); const a = await r.fetch(); late++; await new Promise((f) => setTimeout(f, 700)); await r.fulfill({response: a}).catch(() => {}); });
    for (let k = 0; k < 100 && !late; k++) await p.waitForTimeout(50);
    assert.ok(late, 'the page asks for the sheet'); const sung = () => window.leadSheet.sheet().notes.find((x) => x.p != null).p, was = await p.evaluate(sung); await p.evaluate(() => { const L = window.leadSheet; L.select(L.sheet().notes.findIndex((x) => x.p != null)); L.act('octup'); }); await p.waitForTimeout(1500);
    assert.equal(await p.evaluate(sung), was + 12); await p.unroute(/api\/rev/); await p.unroute(/api\/sheet/); await p.evaluate(() => window.leadSheet.act('undo')); await saved(); await p.waitForTimeout(900);
  });
  await test('another song opened while the last change is still being saved: nothing is lost; a button that changes nothing takes no step of Undo', async () => {
    await type('NS42'); await opened('NS42'); await saved().catch(() => {});
    await p.route(/api\/sheet/, async (r) => { if (r.request().method() === 'PUT') await new Promise((f) => setTimeout(f, 700)); await r.continue().catch(() => {}); });
    const at = () => window.leadSheet.sheet().notes.find((x) => x.p != null).p, was = await p.evaluate(at), up = () => { const L = window.leadSheet; L.select(L.sheet().notes.findIndex((x) => x.p != null)); L.act('octup'); };
    await p.evaluate(up); await p.waitForTimeout(650); await p.evaluate(() => window.leadSheet.act('sharp')); await type('NS3'); await opened('NS3'); await p.unroute(/api\/sheet/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(folder('NS42'), 'leadsheet.json'))).notes.find((x) => x.p != null).p, was + 13);
    await type('NS42'); await opened('NS42'); await p.evaluate(() => { const L = window.leadSheet, k = L.sheet().notes.findIndex((x) => x.p != null); L.select(k); L.act('octdown'); L.select(L.sheet().notes.findIndex((x) => x.p == null)); L.act('sharp'); L.act('flat'); L.act('undo'); });
    assert.equal(await p.evaluate(at), was + 13); await p.evaluate(() => { const L = window.leadSheet; L.select(L.sheet().notes.findIndex((x) => x.p != null)); L.act('octdown'); L.act('flat'); }); await saved();
  });
  await test('Save to app warns when the song no longer fills its bars', async () => {
    await p.evaluate(() => { const L = window.leadSheet; L.select(9); L.act('after'); }); await saved(); await p.click('#toappBtn'); await p.waitForSelector('#toapp:not([hidden])'); assert.match(await p.textContent('#toappNote'), /middle of a bar/); await p.click('#toappClose');
    await p.evaluate(() => window.leadSheet.act('undo')); await saved();
  });
  await test('Duplicate bar: the last bar marked Loop off, one press, and the copy is the one for Loop on; undo takes it back', async () => {
    await type('NS42'); await opened('NS42');
    const r = await p.evaluate(() => { const L = window.leadSheet, n0 = L.sheet().notes.length; L.select(n0 - 1); L.act('endstop'); const from = L.state().sel, k = n0 - from; L.select(n0 - 1);
      document.dispatchEvent(new KeyboardEvent('keydown', {key: 'd', ctrlKey: true, bubbles: true, cancelable: true})); const s = L.sheet().notes, f = (x) => x.map((y) => [y.p, y.d, y.ch || '', (y.w || [''])[0]]);
      return {k, grew: s.length - n0, a: f(s.slice(from, from + k)), b: f(s.slice(from + k)), only: [s[from].only, s[from + k].only], sel: L.state().sel - from, toast: document.getElementById('toast').textContent, boxes: (L.mei().match(/type="(loop|end)"/g) || []).length}; });
    assert.equal(r.grew, r.k); assert.deepEqual(r.a, r.b); assert.deepEqual(r.only, ['end', 'loop']); assert.equal(r.sel, r.k); assert.match(r.toast, /Loop on/); assert.equal(r.boxes, 2); await shot('duplicate');
    await p.evaluate(() => { const L = window.leadSheet; L.act('undo'); L.select(0); }); assert.equal(await p.evaluate(() => window.leadSheet.sheet().notes.filter((x) => x.only).length), 1);
    await p.click('button[data-act=copybar]'); const u = await p.evaluate(() => [window.leadSheet.sheet().pickup, document.getElementById('toast').textContent]); assert.match(u[1], u[0] ? /upbeat/ : /^Bar copied$/);
  });
  await test('Loop plays the whole song round and round as the apps do: from the chosen note, with the loop\'s ending, the same notes at the same time', async () => {
    for (const id of ['BF484', 'BF163', 'BF526', 'BF577', 'NS10016']) {   // two endings; an upbeat in a whole bar; a strum; a bar that leads back; no piano part
      await type(id); await opened(id);
      const r = await p.evaluate(async () => {
        const L = window.leadSheet, D = window.LeadSound, {scoreOf} = await import('/piano.js'), s = L.sheet(), got = [], lit = [], real = {note: D.note, guitar: D.guitar, play: D.play}; s.tempo = 400; let o = null;
        D.note = (pi, when) => got.push([pi, when]); D.guitar = (pi, when) => got.push([pi, when]); D.play = (x) => { o = x; const on = x.onEvent; x.onEvent = (e) => { lit.push(e.hand + e.i); on(e); }; return real.play(x); };
        if (!document.getElementById('loop').classList.contains('on')) L.act('loop');
        let k = s.notes.length - 1; for (let c = 0; c < 6 || s.notes[k].p == null || s.notes[k].tie; k--) if (s.notes[k].p != null) c++;
        L.select(k); got.length = 0; L.act('play'); for (let w = 0; w < 80 && !lit.some((x) => x === 'n' + s.notes.findIndex((y, j) => j > 2 && y.p != null && !y.tie)); w++) await new Promise((f) => setTimeout(f, 100)); L.act('play'); Object.assign(D, real);
        const doc = new DOMParser().parseFromString(L.mei(), 'text/xml'), h = s.acc && s.acc.style ? s.acc.style.split('/') : null, rate = s.acc && s.acc.rate;
        const kind = h && window.LeadSheet.styles(s).find((f) => f.id === h[0]).kinds.find((x) => x.id === h[1]), choice = h ? {lh: {family: h[0], kind: h[1], rhythm: kind.rhythms.find((x) => x.rate === rate).id, oct: 0, pedal: false}, rh: {add: (s.rh || {}).add || 0, on: (s.rh || {}).on || 'chord'}} : null;
        const w = scoreOf(doc, choice, {hands: !!choice, loop: true}), lap = w.loop ? w.loop.lapLen : w.length + w.loopGap, one = w.loop ? w.loop.first : w.events, two = w.loop ? w.loop.steady : w.events, q0 = w.idQ['n' + k], at = w.clock ? w.clock.at : (x) => x;
        const due = one.filter((e) => e.q >= q0 - 1e-6).map((e) => [e.note, (at(e.q) - at(q0)) * .15 + (e.off || 0)]).concat(two.map((e) => [e.note, (at(lap) - at(q0) + at(e.q)) * .15 + (e.off || 0)]));
        return {got, due, lit, n: s.notes.length, k, only: s.notes.map((x, i) => [x.only, i]).filter((x) => x[0]), ended: !D.playing()};
      });
      const t0 = r.got[0][1] - r.due[0][1], key = (x) => x[0] * 1e6 + Math.round(x[1] * 100), near = (x, l) => l.some((y) => y[0] === x[0] && Math.abs(y[1] - x[1]) < 0.02), got = r.got.map((x) => [x[0], x[1] - t0]), last = Math.max(...got.map((x) => x[1]));
      const more = got.filter((x) => !near(x, r.due)), less = r.due.filter((x) => x[1] < last - 0.05 && !near(x, got)); assert.ok(got.length > 15, id + ' played ' + got.length);
      assert.ok(!more.length && !less.length, id + ': ' + more.length + ' notes the app does not play, ' + less.length + ' it does: ' + JSON.stringify([more.slice(0, 3), less.slice(0, 3)]));
      const tune = r.lit.filter((x) => x[0] === 'n').map((x) => +x.slice(1)), turn = tune.findIndex((x, j) => j && x < tune[j - 1]); assert.equal(tune[0], r.k); assert.ok(turn > 0 && tune[turn] < 3, id + ' goes back to the first note: ' + tune);
      if (r.only.length === 2) { const [a, b] = r.only; assert.deepEqual([a[0], b[0]], ['loop', 'end']); assert.ok(!tune.some((x) => x >= b[1]), id + ' ends for the loop: ' + tune); }
      assert.ok(r.ended, id + ' still plays after stop: ' + r.lit);
    }
    await p.evaluate(() => { const L = window.leadSheet; L.select(2); L.act('loop'); });
  });
  assert.deepEqual(errors.filter((e) => !/403|404/.test(e)), []);
  console.log(n + ' tests passed'); await b.close();
})().catch((e) => { console.error('FAILED after ' + n + ':', e.message || e); process.exitCode = 1; }).finally(() => { srv.kill(); fs.rmSync(T, {recursive: true}); process.exit(); });
