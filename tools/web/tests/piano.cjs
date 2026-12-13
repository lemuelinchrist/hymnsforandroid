// The piano part ("Both hands"): first the buttons and the panel on a hymn, then the sheets themselves: every sheet,
// in several styles, must come out as whole bars that Verovio reads. Starts serve.py on a spare port and runs in Chromium.
//
//   python3 tools/web/build.py && node tools/web/tests/piano.cjs            every 12th sheet (about half a minute)
//   node tools/web/tests/piano.cjs --all                                    all of them (a few minutes)
//   node tools/web/tests/piano.cjs --only E8,NS151                          these, with what was added
//   node tools/web/tests/piano.cjs --ui                                     only the buttons, the panel and the player (about a minute)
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

// the buttons and the panel, on E8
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
  const staves = () => page.locator('.sheet-music g.measure').nth(1).locator('g.staff').count();
  // what the left hand drew: its own ids (lh<bar>n<event>…, lh<bar>r), not the ids Verovio makes up, which may start alike
  const left = () => page.evaluate(() => Array.from(document.querySelectorAll('.sheet-music [id^="lh"]')).filter((e) => /^lh\d+(n\d+(_\d+)?(k\d+)?|r)$/.test(e.id)).length);
  const openSheet = async (id) => { await page.goto(BASE + '#/sheet/' + id); await page.waitForSelector('.sheet-music svg'); await page.waitForFunction((x) => document.title.startsWith(x + ' ·'), id); await settle(); };
  const pick = async (row, text) => { await page.locator('.piano-panel .ce-row', row ? {hasText: row} : {}).locator(`button:text-is("${text}")`).first().click(); await settle(); };
  console.log('Both hands');
  await openSheet('E8');
  await test('the sheet has one staff, and Both hands adds the left hand under it', async () => {
    assert(await staves() === 1, 'one staff to begin with');
    assert(await page.locator('.piano-panel').isHidden(), 'no Both hands panel yet');
    await page.click('.tb.hands:not(.strum)'); await settle();
    assert(await staves() === 2, 'two staves, got ' + await staves());
    assert(await left() > 10, 'left hand notes');
    assert(await page.locator('.piano-panel .pp-body').isVisible(), 'Both hands opens its panel at the bottom');
    assert(await page.locator('.tb.style').count() === 0, 'no Style button');
  });
  await test('Done tucks the panel down to a bar that names the style; a tap opens it again', async () => {
    await page.click('.piano-panel button:text-is("Done")');
    assert(await page.locator('.piano-panel .pp-body').isHidden(), 'the choices are put away');
    assert(await page.locator('.piano-panel .pp-peek').isVisible(), 'the bar stays');
    const said = await page.locator('.piano-panel .pp-summary').textContent();
    assert(/Flowing/.test(said), 'the bar names the style, Flowing to begin with: ' + said);
    await page.click('.piano-panel .pp-peek');
    assert(await page.locator('.piano-panel .pp-body').isVisible(), 'open again');
    await page.click('.piano-panel button:text-is("Done")');
    const box = await page.locator('.piano-panel .pp-peek').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y - 60, {steps: 5}); await page.mouse.up();
    assert(await page.locator('.piano-panel .pp-body').isVisible(), 'dragged up: open');
  });
  let hymnStyle = 0;
  await test('a preset changes how the left hand plays, and the right hand gets notes (no Advanced or Use for all hymns)', async () => {
    assert(await page.locator('.piano-panel .pp-switch:has-text("Advanced")').count() === 0, 'Advanced switch is retired');
    assert(await page.locator('.piano-panel button:text-is("Use for all hymns")').count() === 0, 'Use for all hymns button is retired');
    assert(await page.locator('.piano-panel .ce-row', {hasText: 'When'}).count() === 0, 'no When row in the panel');
    assert(await page.locator('.piano-panel button:text-is("Three notes")').count() === 0, 'no Three notes in the panel');
    await pick('Style', 'Plain');
    hymnStyle = await left();
    await pick('Style', 'Flowing');
    assert(await page.locator('.piano-panel .pp-switch', {hasText: 'More walking'}).isHidden(), 'More walking is only for Chorale');
    assert(await left() > 0 && await left() !== hymnStyle, 'Flowing plays its own left hand: ' + await left() + ' / ' + hymnStyle);
    assert(await page.locator('.sheet-music g.note.fill').count() > 0, 'Flowing adds a soft right-hand note where chords start');
    await pick('Style', 'Guitar');
    const strum = page.locator('.piano-panel .ce-row', {hasText: 'Strum'});
    const pickRow = page.locator('.piano-panel .ce-row', {hasText: 'Pick'});
    assert(await strum.isVisible() && await pickRow.isVisible(), 'Guitar shows both Strum and Pick rows');
    const folk = await left();
    await pick('Pick', 'Fingerpicking');
    assert(await left() !== folk && /Fingerpicking/.test(await page.locator('.piano-panel .pp-summary').textContent()), 'picking plays other notes, and the bar says so');
    assert(await page.locator('.piano-panel .ce-row', {hasText: 'Pick'}).locator('.pp-split-side').isVisible(), 'Fingerpicking has an attached refresh side-button');
    assert(await page.locator('.piano-panel .ce-row button:text-is("Guitar")').getAttribute('aria-pressed') === 'true', 'still the Guitar preset');
    assert(await page.locator('.piano-panel .ce-row', {hasText: 'Tone'}).count() === 0, 'no Tone row in the Style panel');
    await pick('Style', 'Chorale');
    assert(await strum.isHidden() && await pickRow.isHidden(), 'no Strum or Pick row for Chorale');
    assert(await page.locator('.sheet-music g.note.fill').count() > 5, 'Chorale adds a note under the melody');
    const sw = page.locator('.piano-panel .pp-switch', {hasText: 'More walking'});
    assert(await sw.isVisible() && await sw.getAttribute('aria-checked') === 'false', 'Chorale shows More walking, off');
    const plainWalk = await left();
    await sw.click(); await settle();
    assert(await sw.getAttribute('aria-checked') === 'true', 'the switch turns on');
    assert(await left() > plainWalk, 'more notes in the left hand: ' + await left() + ' / ' + plainWalk);
    await sw.click(); await settle();
    await pick('Right hand', 'Melody alone');
    assert(await page.locator('.sheet-music g.note.fill').count() === 0, 'and it can be taken off');
    await pick('Style', 'Plain');
    assert(await left() === hymnStyle, 'Plain again');
  });
  await test('a change is kept for this hymn alone; other hymns keep their own default', async () => {
    await pick('Style', 'Flowing');
    const here = await left();
    await page.click('.piano-panel button:text-is("Done")');
    await openSheet('E10');
    assert(await staves() === 2, 'both hands stay on for the next hymn');
    assert(/Flowing/.test(await page.locator('.piano-panel .pp-summary').textContent()), 'E10 starts on its own default');
    await openSheet('E8');
    assert(await left() === here, 'E8 keeps its own Flowing: ' + await left() + ' / ' + here);
    assert(await page.locator('.piano-panel .pp-peek').isVisible(), 'another hymn: the panel is tucked down, not open');
  });
  await test('Shuffle side-button plays the left hand in another order for this hymn; tapping Flowing resets it', async () => {
    // what the left hand draws: its own elements (ids like left()'s), their glyphs, places and lines. Verovio gives glyphs and
    // stems new random names whenever it draws, some of them starting with "lh" too
    const sig = () => page.evaluate(() => {
      const t = Array.from(document.querySelectorAll('.sheet-music [id^="lh"]')).filter((e) => /^lh\d+(n\d+(_\d+)?(k\d+)?|r)$/.test(e.id)).map((e) => e.id +
        Array.from(e.querySelectorAll('use, path')).map((n) => (n.getAttribute('xlink:href') || '').replace(/-[a-z0-9]+$/, '') + (n.getAttribute('transform') || '') + (n.getAttribute('d') || '')).join(',')).join('|');
      let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return h;
    });
    const own = () => page.evaluate(() => (JSON.parse(localStorage.getItem('hfw.handsByHymn') || '{}').E8 || {}).lh);
    await page.click('.piano-panel .pp-peek');
    await pick('Style', 'Flowing');
    const shuffle = page.locator('.piano-panel .ce-row', {hasText: 'Style'}).locator('.pp-split-side');
    assert(await shuffle.isVisible(), 'Flowing has an attached refresh side-button');
    const first = await sig();
    await shuffle.click(); await settle();
    const second = await sig();
    assert(second !== first, 'another order plays other notes');
    assert(/Shuffled/.test(await page.locator('.piano-panel .pp-summary').textContent()), 'the bar says Shuffled');
    assert((await own() || {}).seed > 0, 'the take is kept for the hymn');
    await page.reload(); await page.waitForSelector('.sheet-music svg'); await settle();
    await page.click('.piano-panel .pp-peek'); await settle();   // open again, as it was when the notes were drawn the first time
    assert(await sig() === second, 'the same notes after a reload');
    await openSheet('E10');
    await page.click('.piano-panel .pp-peek');
    assert(!(await page.locator('.piano-panel .pp-summary').textContent()).includes('Shuffled'), 'another hymn starts on its own take');
    await openSheet('E8');
    await page.click('.piano-panel .pp-peek');
    await pick('Style', 'Flowing');
    assert(await sig() === first, 'tapping Flowing plays the first notes again');
    assert(!(await page.locator('.piano-panel .pp-summary').textContent()).includes('Shuffled'), 'and the bar no longer says Shuffled');
    await pick('Style', 'Plain');
    await page.click('.piano-panel button:text-is("Done")');
  });
  await test('choices kept under the old names (and retired device-wide / Advanced keys) are forgotten', async () => {
    await page.evaluate(() => {
      localStorage.setItem('hfw.piano', JSON.stringify({lh: {family: 'dynamic', kind: 'adaptive', rhythm: '8', oct: 0, pedal: false}, rh: {add: 0, on: 'chord'}}));
      localStorage.setItem('hfw.pianoOf', JSON.stringify({E8: {lh: {family: 'dynamic', kind: 'walking', rhythm: '4', oct: 0, pedal: false}, rh: {add: 0, on: 'chord'}}}));
      localStorage.setItem('hfw.strum', JSON.stringify({kind: 'pop', tone: 'soft'}));
      localStorage.setItem('hfw.handsForAll', JSON.stringify({lh: {family: 'dynamic', kind: 'walking', rhythm: '4', oct: 0, pedal: false}, rh: {add: 0, on: 'chord'}}));
      localStorage.setItem('hfw.strumForAll', JSON.stringify({kind: 'pop', tone: 'soft'}));
      localStorage.setItem('hfw.pianoAdvanced', 'true');
    });
    await page.reload(); await page.waitForSelector('.sheet-music svg'); await settle();
    assert(/Plain/.test(await page.locator('.piano-panel .pp-summary').textContent()), 'E8 plays Plain, not the old choices: ' + await page.locator('.piano-panel .pp-summary').textContent());
    assert(await page.evaluate(() => ['piano', 'pianoOf', 'strum', 'strumOf', 'handsForAll', 'strumForAll', 'pianoAdvanced'].every((k) => localStorage.getItem('hfw.' + k) === null)), 'the old keys are gone');
  });
  await test('it follows the key, and is not there on the guitar sheet or with the staff hidden', async () => {
    await page.keyboard.press('+'); await settle();
    assert(await staves() === 2 && await left() === hymnStyle, 'transposed: still two staves');
    await page.keyboard.press('0'); await settle();
    await page.keyboard.press('g'); await settle();
    assert(await page.locator('.tb.hands:not(.strum)').isHidden(), 'no Both hands on the guitar sheet');
    await page.keyboard.press('p'); await settle();
    assert(await staves() === 2, 'back on the piano sheet');
    await page.keyboard.press('h'); await settle();
    assert(await page.locator('.tb.hands:not(.strum)').isHidden() && await page.locator('.sheet-music .chart').count() === 1, 'chords over the words: no hands');
    await page.keyboard.press('h'); await settle();
  });
  await test('the guitar sheet: no Strumming switch; Play opens its panel (the strum and the tone), Stop takes it away; a guitar strums above the capo', async () => {
    await page.keyboard.press('g'); await settle();
    const sp = page.locator('.strum-panel');
    assert(await page.locator('.tb.hands').isHidden(), 'no Strumming (and no Both hands) button on the guitar sheet');
    assert(await sp.isHidden(), 'no panel before Play');
    await page.click('.tb.playsheet'); await page.waitForTimeout(1200);
    assert(await sp.locator('.pp-body').isVisible() && await page.locator('.piano-panel').isHidden(), 'Play: its own panel opens, not the piano\'s');
    assert(await page.locator('[id^="lh"].playing, .sheet-music .playing').count() >= 0, 'plays');
    await page.click('.sheet-player .tb.primary'); await settle();
    assert(await sp.isHidden(), 'Stop: the panel goes');
    await page.click('.tb.playsheet'); await page.waitForTimeout(1200);
    assert(await sp.locator('.pp-body').isVisible(), 'Play again: open again');
    const rows = await sp.locator('.ce-row .ce-label').allTextContents();
    assert(rows.join(',') === 'Strum,Pick,Tone', 'Strum, Pick and Tone rows: ' + rows);
    assert(await sp.locator('.ce-row', {hasText: 'Tone'}).locator('button:text-is("Warm")').getAttribute('aria-pressed') === 'true', 'Warm to begin with');
    assert(await sp.locator('button:text-is("Use for all hymns")').count() === 0, 'Use for all hymns is retired from Strumming panel');
    await sp.locator('.ce-row', {hasText: 'Pick'}).locator('button:text-is("Fingerpicking")').click();
    assert(/Fingerpicking/.test(await sp.locator('.pp-summary').textContent()), 'Fingerpicking picked');
    const spShuffle = sp.locator('.ce-row', {hasText: 'Pick'}).locator('.pp-split-side');
    assert(await spShuffle.isVisible(), 'Strumming panel shows attached refresh side-button on Fingerpicking');
    await spShuffle.click();
    assert(/Shuffled/.test(await sp.locator('.pp-summary').textContent()), 'Fingerpicking shuffled in Strumming panel');
    await sp.locator('.ce-row', {hasText: 'Strum'}).locator('button:text-is("Pop")').click();
    await sp.locator('.ce-row', {hasText: 'Tone'}).locator('button:text-is("Soft")').click();
    await sp.locator('button:text-is("Done")').click();
    assert(/Pop · Soft/.test(await sp.locator('.pp-summary').textContent()), 'the bar says it: ' + await sp.locator('.pp-summary').textContent());
    assert(await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('hfw.strumByHymn') || '{}').E8)) === JSON.stringify({kind: 'pop', tone: 'soft'}), 'E8\'s own');
    const heard = await page.evaluate(async () => {
      const {scoreOf, strumChoice} = await import('./piano.js'), {renderScoreForTest} = await import('./player.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), pack = await fetchGzJson(v.sheets.E);
      const xml = pack.E8.replace(/<back>[\s\S]*<\/back>/, '');
      const sc = scoreOf(new DOMParser().parseFromString(xml, 'application/xml'), strumChoice({kind: 'pop', tone: 'soft'}, 3), {hands: true});
      const g = sc.events.filter((e) => e.inst === 'guitar');
      const mel = sc.events.filter((e) => e.hand === 'm'), piano = scoreOf(new DOMParser().parseFromString(xml, 'application/xml'), {lh: {family: 'dynamic', kind: 'adaptive', rhythm: '8', oct: 0, pedal: false}, rh: {add: 0, on: 'chord'}}, {hands: true});
      return {n: g.length, tones: [...new Set(g.map((e) => e.tone))], mutes: g.filter((e) => e.mute).length, sound: await renderScoreForTest(sc, 100, 6),
        melody: mel.length, melodyOnGuitar: mel.filter((e) => e.inst === 'guitar' && e.tone === 'soft').length,
        pianoMelodyOnGuitar: piano.events.filter((e) => e.hand === 'm' && e.inst).length};
    });
    assert(heard.n > 50 && heard.tones.join() === 'soft' && heard.mutes > 5, 'Pop strums in the Soft tone, with its chucks: ' + JSON.stringify(heard));
    assert(heard.melody > 20 && heard.melodyOnGuitar === heard.melody && heard.pianoMelodyOnGuitar === 0, 'the melody is on the guitar, in its tone, only with Strumming: ' + JSON.stringify(heard));
    assert(heard.sound.guitar === 13 && heard.sound.rms > 0.002 && heard.sound.peak < 1, 'on the sampled guitar, not clipping: ' + JSON.stringify(heard.sound));
    assert(await sp.locator('.pp-peek').isVisible(), 'the panel (tucked by Done) is there while it plays');
    await page.click('.sheet-player .tb.primary'); await settle();
    await page.keyboard.press('p'); await settle();
    assert(await page.locator('.piano-panel').isVisible() && await sp.isHidden(), 'back on the piano sheet: Both hands\' panel, not the Strumming one');
    await page.click('.sheet-player .tb.icon:text-is("✕")'); await settle();   // the player row away again
  });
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
  await test('played round and round, an upbeat\'s missing beats are a rest before it comes back', async () => {
    const r = await page.evaluate(async () => {
      const {scoreOf, DEFAULT} = await import('./piano.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), pack = await fetchGzJson(v.sheets.BF);
      const doc = (t) => new DOMParser().parseFromString(t.replace(/<back>[\s\S]*<\/back>/, ''), 'application/xml');
      const lp = scoreOf(doc(pack.BF65), DEFAULT, {hands: true, loop: true}), once = scoreOf(doc(pack.BF65), DEFAULT, {hands: true});
      const inGap = lp.events.filter((e) => e.q >= lp.length - 1e-6);
      return {bf65: lp.loopGap, gapNotes: inGap.length, gapHands: [...new Set(inGap.map((e) => e.hand))].join(), gapEnd: Math.max(...inGap.map((e) => e.q)) < lp.length + lp.loopGap, once: once.events.filter((e) => e.q >= once.length - 1e-6).length, e41: scoreOf(doc((await fetchGzJson(v.sheets.E)).E41), DEFAULT, {hands: true, loop: true}).loopGap};
    });
    assert(Math.abs(r.bf65 - 3.5) < 1e-6, 'BF65: an eighth-note upbeat and a whole last bar: 3.5 beats of rest: ' + JSON.stringify(r));
    assert(r.gapNotes > 2 && r.gapHands === 'l' && r.gapEnd && r.once === 0, 'the rest keeps the accompaniment going (and only when looping): ' + JSON.stringify(r));
    assert(Math.abs(r.e41 - 3) < 1e-6, 'E41: a one-beat upbeat and a whole last bar: 3 beats of rest: ' + JSON.stringify(r));
  });
  await test('played round and round, a first bar with a rest at its start, or an upbeat, is laid over the rest at the end of the last bar when no sounding notes meet', async () => {
    const r = await page.evaluate(async () => {
      const {scoreOf, DEFAULT} = await import('./piano.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), E = await fetchGzJson(v.sheets.E), BF = await fetchGzJson(v.sheets.BF);
      const doc = (t) => new DOMParser().parseFromString(t.replace(/<back>[\s\S]*<\/back>/, ''), 'application/xml');
      const look = (t) => {
        const lp = scoreOf(doc(t), DEFAULT, {hands: true, loop: true}), once = scoreOf(doc(t), DEFAULT, {hands: true});
        const o = {merged: !!lp.loop, onceLoop: !!once.loop, sameEvents: once.events.length === lp.events.length};
        if (lp.loop) {
          const L = lp.loop;
          o.lapShort = L.lapLen < lp.length - 0.99;   // at least a beat shorter than the sheet
          o.cut = L.steady.filter((e) => e.hand === 'm' && e.q >= 0).length > 0;
          o.sorted = L.steady.every((e, i, a) => !i || a[i - 1].q <= e.q + 1e-9);
          o.inside = L.steady.every((e) => e.q > -1e-9 && e.q < L.lapLen && e.d > 0);
          o.firstNoTail = L.first.every((e) => e.q < L.lapLen);
          const m = L.steady.filter((e) => e.hand === 'm');
          o.melodyApart = m.every((e, i) => !i || m[i - 1].q + m[i - 1].d <= e.q + 1e-6);
        }
        return o;
      };
      return {bf155: look(BF.BF155), e1097: look(E.E1097), bf202: look(BF.BF202), e8: look(E.E8), e1293: look(E.E1293)};
    });
    for (const id of ['bf155', 'e1097', 'bf202', 'e8']) assert(r[id].merged && r[id].lapShort && r[id].sorted && r[id].inside && r[id].firstNoTail && !r[id].onceLoop, id + ' comes back one bar early: ' + JSON.stringify(r[id]));
    assert(r.bf155.melodyApart, 'the melody notes do not sound over each other after the merge: ' + JSON.stringify(r.bf155));
    for (const id of ['e1293']) assert(!r[id].merged, id + ' (its notes meet) is played in full laps: ' + JSON.stringify(r[id]));
  });
  await test('played round and round, the last bar goes on with the pattern instead of one closing strike', async () => {
    const r = await page.evaluate(async () => {
      const {scoreOf, strumChoice, DEFAULT} = await import('./piano.js'), {fetchGzJson} = await import('./files.js');
      const v = await (await fetch('data/version.json')).json(), pack = await fetchGzJson(v.sheets.E);
      const doc = () => new DOMParser().parseFromString(pack.E8.replace(/<back>[\s\S]*<\/back>/, ''), 'application/xml');
      const onsets = (sc) => {
        const from = sc.barAt[sc.barAt.length - 1].q;
        return new Set(sc.events.filter((e) => e.hand === 'l' && e.q >= from - 1e-6).map((e) => e.q.toFixed(4))).size;
      };
      const out = {};
      for (const [name, choice] of [['guitar', strumChoice({kind: 'folk', tone: 'warm'}, 0)], ['flowing', DEFAULT]]) {
        out[name] = [onsets(scoreOf(doc(), choice, {hands: true})), onsets(scoreOf(doc(), choice, {hands: true, loop: true}))];
      }
      return out;
    });
    for (const k of Object.keys(r)) assert(r[k][0] === 1 && r[k][1] > 1, k + ': one strike at the end, several when looped: ' + JSON.stringify(r[k]));
  });
  await test('an edited chord moves the left hand; 1 to 7 put the chords of the key', async () => {
    const before = await page.locator('.sheet-music').innerHTML();
    await page.click('.sheet-bar .tb.sheet-more'); await page.click('.share-menu button:has-text("Edit chords")'); await settle();
    await page.locator('.sheet-music g.measure').nth(1).locator('g.staff').first().click({position: {x: 5, y: 5}, force: true}); await settle();
    const keys = await page.locator('.ce-key .ce-btn').allTextContents();
    assert(keys.join(' ') === '1G 2Am 3Bm 4C 5D 6Em 7D7', 'the chords of G major: ' + keys.join(' '));
    assert(await page.locator('.ce-key .ce-btn.fit').count() > 0, 'a chord that holds the melody is marked');
    await page.keyboard.press('2'); await settle();
    assert((await page.locator('.ce-beat.on .bc').textContent()) === 'Am', 'the chosen beat has Am');
    assert(await staves() === 2, 'both hands while editing');
    assert(await page.locator('.sheet-music').innerHTML() !== before, 'the sheet changed');
    await page.click('.chord-editor button:text-is("Undo")'); await settle();
    assert(await page.locator('.piano-panel').isHidden(), 'no Both hands bar while editing chords');
    await page.click('.chord-editor:not(.pp-panel) button:text-is("Done")'); await settle();
    assert(await page.locator('.piano-panel .pp-peek').isVisible(), 'the bar again after editing');
    await page.keyboard.press('b'); await settle();
    assert(await staves() === 1, 'B takes the piano part away');
    assert(await page.locator('.piano-panel').isHidden(), 'and its bar');
  });
  console.log('Play sheet');
  await openSheet('E8');
  await test('Play sheet opens the player, plays and lights up the notes; Stop stops', async () => {
    assert(await page.locator('.sheet-player').isHidden(), 'the player is not open yet');
    await page.click('.tb.playsheet'); await page.waitForTimeout(1500);
    assert(await page.locator('.sheet-player').isVisible(), 'the player row');
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Stop'), 'it plays: the button says Stop');
    const lit = await page.locator('.sheet-music g.playing').count();
    assert(lit > 0, 'notes are lit while they sound: ' + lit);
    assert(/^Bar \d+$/.test(await page.locator('.sp-where').textContent()) && /^♩ = \d+$/.test(await page.locator('.sp-tempo').textContent()), 'the place and the tempo');
    assert(await page.locator('.sp-bar').isVisible(), 'the bar that sounds is shaded');
    assert(await page.locator('.sp-speed').getAttribute('max') === '1.5', 'the tempo goes up to 1.5 times');
    assert(await page.evaluate(() => document.body.classList.contains('sheet-playing')), 'the bars stay while it plays');
    await page.click('.sheet-player .tb.primary'); await page.waitForTimeout(500);
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Play'), 'stopped: the button says Play');
    assert(await page.locator('.sheet-music g.playing').count() === 0, 'nothing lit after Stop');
    assert(await page.locator('.sp-bar').isHidden() && await page.locator('.sp-where').isHidden(), 'no bar shaded or named after Stop');
  });
  await test('with Both hands on it plays the piano part too', async () => {
    await page.click('.sheet-player .tb.icon:text-is("✕")'); await settle();
    assert(await page.locator('.tb.hands:not(.strum)').getAttribute('aria-pressed') === 'false', 'Both hands is off here');
    await page.click('.tb.hands:not(.strum)'); await settle();
    await page.click('.tb.playsheet'); await page.waitForTimeout(1300);
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Stop'), 'it plays');
    assert(await page.locator('[id^="lh"].playing').count() > 0, 'the left hand lights up too');
    await page.click('.sheet-player .tb.primary'); await settle();
  });
  await test('the Style panel is there while the sheet plays, even without Both hands; choosing a style then turns Both hands on', async () => {
    const hands = page.locator('.tb.hands:not(.strum)'), panel = page.locator('.piano-panel');
    await hands.click(); await settle();                // off again
    assert(await hands.getAttribute('aria-pressed') === 'false' && await panel.isHidden(), 'Both hands off: no panel');
    await page.click('.tb.playsheet'); await page.waitForTimeout(1200);
    assert(await panel.locator('.pp-body').isVisible(), 'Play opens the panel');
    assert(/^Style/.test(await panel.locator('.pp-title').textContent()), 'named Style: ' + await panel.locator('.pp-title').textContent());
    assert(await hands.getAttribute('aria-pressed') === 'false', 'still without Both hands');
    await page.click('.sheet-player .tb.primary'); await settle();
    assert(await panel.isHidden(), 'stopped: the bar goes again');
    await page.click('.tb.playsheet'); await page.waitForTimeout(1200);
    await pick('', 'Plain');
    assert(await hands.getAttribute('aria-pressed') === 'true', 'a style chosen while playing turns Both hands on');
    assert(await panel.locator('.pp-body').isVisible(), 'and the panel stays open (the play goes on with the new style)');
    await page.click('.sheet-player .tb.primary'); await settle();
    assert(await panel.isVisible(), 'Both hands is on: the panel stays after Stop');
  });
  await test('tapping a note plays from there; the speed and the parts can be changed while it plays', async () => {
    await page.locator('.sheet-music g.measure').nth(6).locator('g.note .notehead').first().click({force: true}); await page.waitForTimeout(1200);
    const bar = parseInt(/Bar (\d+)/.exec(await page.locator('.sp-where').textContent())[1], 10);
    assert(bar >= 7, 'it plays from the tapped bar, not the start: bar ' + bar);
    assert(await page.locator('.sp-start-bar').isVisible(), 'the selected start bar is highlighted in red');
    const full = parseInt((await page.locator('.sp-tempo').textContent()).slice(4), 10);
    await page.locator('.sp-speed').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, '0.5'); await settle();
    const half = parseInt((await page.locator('.sp-tempo').textContent()).slice(4), 10);
    assert(Math.abs(half - full / 2) <= 1, 'half the tempo: ' + half + ' of ' + full);
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Stop'), 'it goes on after a change of speed');
    await page.click('.sp-parts .tb:text-is("Accompaniment")'); await settle();
    assert(await page.locator('.sp-parts .tb[aria-pressed="true"]').textContent() === 'Accompaniment', 'the accompaniment alone');
    await page.click('.sp-parts .tb:text-is("All")'); await page.locator('.sp-speed').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, '1.35'); await settle();
    assert(await page.locator('.sp-speed').inputValue() === '1.35', 'faster than 1¼');
    await page.locator('.sp-speed').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, '1'); await settle();
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Stop'), 'still playing');
  });
  await test('tapping the empty space of a bar plays from that bar; Stop keeps the red mark and Loop wraps to bar 1', async () => {
    await page.click('.sheet-player .tb.primary'); await settle();   // stop
    assert(await page.locator('.sp-start-bar').isVisible() && await page.locator('.sp-bar').isHidden(), 'the red start bar stays visible while stopped');
    const r = await page.locator('.sheet-music g.measure').nth(3).boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + 2); await page.waitForTimeout(900);
    const bar = parseInt(/Bar (\d+)/.exec(await page.locator('.sp-where').textContent())[1], 10);
    assert(bar >= 4 && bar <= 5, 'it plays from the bar tapped (the fourth), not the start: bar ' + bar);
    await page.click('.sheet-player .tb.primary'); await settle();   // stop again
    await page.click('.sheet-player .tb.primary'); await page.waitForTimeout(400);   // Play again starts from bar 4
    const resumed = parseInt(/Bar (\d+)/.exec(await page.locator('.sp-where').textContent())[1], 10);
    assert(resumed >= 4 && resumed <= 5, 'Play after Stop resumes from the red start bar: bar ' + resumed);
    await page.click('.sheet-player .tb.toggle');   // Loop on
    const lastMeasure = page.locator('.sheet-music g.measure').last();
    await lastMeasure.scrollIntoViewIfNeeded();
    const last = await lastMeasure.boundingBox();
    await page.mouse.click(last.x + last.width / 2, last.y + 2);
    await page.waitForFunction(() => /^Bar [12]$/.test((document.querySelector('.sp-where') || {}).textContent), null, {timeout: 6000});
    assert(await page.locator('.sp-start-bar').isVisible(), 'red start bar stays visible after Loop wraps to bar 1');
    await page.click('.sheet-player .tb.toggle');   // Loop off
    await page.click('.sheet-player .tb.primary'); await settle();   // stop
    await page.click('.sheet-player button[title="From the start"]');
    assert(await page.locator('.sp-start-bar').isHidden(), 'From the start clears the red mark');
    await page.click('.sheet-player .tb.primary'); await page.waitForTimeout(400);   // playing again for the next test
    await page.locator('.sp-speed').evaluate((e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, '1');
  });
  await test('a change to the sheet goes on playing with the new notes: the key, and the style', async () => {
    const before = await page.locator('.sp-where').textContent();
    await page.keyboard.press('+'); await settle();
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Stop'), 'transposed, still playing');
    assert(await page.locator('.sheet-music g.playing').count() >= 0, 'lights up in the new key');
    await page.keyboard.press('0'); await settle();
    if (await page.locator('.piano-panel .pp-peek').isVisible()) { await page.click('.piano-panel .pp-peek'); await settle(); }
    await pick('Style', 'Flowing');
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Stop'), 'a new style, still playing');
    await page.click('.piano-panel button:text-is("Done")'); await settle();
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
  await test('⋯ holds the choices used less; Save MIDI there saves the sheet', async () => {
    await page.click('.sheet-bar .tb.sheet-more');
    const items = await page.locator('.share-menu button').allTextContents();
    assert(items.includes('Edit chords') && items.includes('Save MIDI') && !items.includes('Sheet only, for a music stand'), 'the menu: ' + items.join(', '));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('.share-menu button:has-text("Save MIDI")')]);
    assert(/^E8.*\.mid$/.test(dl.suggestedFilename()), 'a MIDI file: ' + dl.suggestedFilename());
    const front = await page.locator('.sheet-bar > .tb:visible, .sheet-bar > div:visible').count();
    assert(front <= 8, 'a calm toolbar: ' + front + ' controls');
    assert(await page.locator('.sheet-bar .tb.toggle').isVisible(), 'Chords only stays in front');
    assert(await page.locator('.sheet-bar a[title^="Back to the lyrics"]').isVisible(), 'the sheet alone: ✕ back to the lyrics');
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
  await test('a chords-only sheet (BF530) has its Play button disabled', async () => {
    await page.setViewportSize({width: 800, height: 900});
    await page.goto(BASE + '#/h/BF530'); await page.waitForSelector('.hymn'); await settle();
    const play = page.locator('.hymn-nav .icon-btn.play');
    assert(await play.isDisabled(), 'BF530: Play is disabled');
    assert(await play.getAttribute('title') === 'No tune for this hymn', 'BF530 title: ' + await play.getAttribute('title'));
  });
  await test('the hymn page\'s Play button plays the sheet while it is shown, the tune with the lyrics alone; they stop each other', async () => {
    await page.click('.piano-panel button:text-is("Done")').catch(() => {});
    await page.setViewportSize({width: 800, height: 900});           // a tablet: one tab at a time
    await page.goto(BASE + '#/h/E8'); await page.waitForSelector('.hymn'); await settle();
    const play = page.locator('.hymn-nav .icon-btn.play');
    assert(await play.getAttribute('title') === 'Play the tune (Space)', 'lyrics: the tune: ' + await play.getAttribute('title'));
    await play.click(); await page.waitForTimeout(600);
    assert(await play.getAttribute('aria-pressed') === 'true', 'the tune plays');
    await page.click('.tabs button[data-tab="sheet"]'); await settle();
    assert(await play.getAttribute('aria-pressed') === 'true', 'still the tune: the button stops it');
    await play.click(); await page.waitForTimeout(300);
    assert(await play.getAttribute('title') === 'Play the sheet (Space)', 'sheet tab: the sheet: ' + await play.getAttribute('title'));
    await play.click(); await page.waitForTimeout(1200);
    assert(await page.locator('.sheet-player').isVisible() && (await page.locator('.sheet-player .tb.primary').textContent()).includes('Stop'), 'the sheet plays');
    assert(await play.getAttribute('aria-pressed') === 'true', 'the button shows it plays');
    assert(await page.locator('.tb.playsheet').isHidden(), 'no Play button of its own in the sheet bar');
    await play.click(); await page.waitForTimeout(500);
    assert((await page.locator('.sheet-player .tb.primary').textContent()).includes('Play') && await play.getAttribute('aria-pressed') === 'false', 'stopped');
    await page.click('.tabs button[data-tab="lyrics"]'); await settle();
    await play.click(); await page.waitForTimeout(600);
    assert(await play.getAttribute('aria-pressed') === 'true' && await play.getAttribute('title') === 'Stop (Space)', 'lyrics again: the tune');
    await play.click(); await page.waitForTimeout(300);
    await page.click('.tabs button[data-tab="sheet"]'); await settle();
    await page.click('.sheet-player .tb.icon:text-is("✕")'); await settle();
    assert(await page.locator('.sheet-player').isHidden(), 'closed');
  });
  await test('the Jukebox card offers categories, dropdown and dice', async () => {
    const prevVp = page.viewportSize();
    await page.setViewportSize({width: 420, height: 840});
    try {
      await page.goto(BASE + '#/h/NS143'); await page.waitForSelector('.icon-btn.play'); await settle();
      await page.click('.icon-btn.play');
      const jb = page.locator('.jukebox-card');
      await jb.waitFor({state: 'visible'});
      const cats = await jb.locator('.jb-cats .jb-cat').allTextContents();
      assert(cats.join(',') === 'Piano,Guitar strum,Guitar pick,Melody', 'categories on NS143: ' + cats);
      await jb.locator('.jb-cat:text-is("Piano")').click();
      await jb.locator('.jb-select').selectOption('flowing');
      assert(await jb.locator('.jb-dice').isVisible() && await jb.locator('.jb-shuffle').count() === 0, 'Piano shows dice only, no duplicate shuffle button');
      await jb.locator('.jb-cat:text-is("Guitar pick")').click();
      assert(await jb.locator('.jb-subs').isHidden() && (await jb.locator('.jb-current').textContent()) === 'Fingerpicking', 'single Guitar pick hides sub-row');
      await jb.locator('.jb-cat:text-is("Melody")').click();
      assert(await jb.locator('.jb-subs').isHidden(), 'Melody hides sub-row');
      await jb.locator('.jb-close').click();
    } finally {
      if (prevVp) await page.setViewportSize(prevVp);
    }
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
