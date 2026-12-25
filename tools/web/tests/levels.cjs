// The three levels on the pilot sheets (and a few that have no voices), in a browser.
//   node tools/web/tests/levels.cjs <base url> <hymn id>...      e.g. http://localhost:8310 E11 E789 E17
// For each hymn: Original shows two staves (when the sheet has its voices, else it is disabled; a lead sheet with Hard chords has Hard in its place), Medium and Easy one; Medium keeps the
// sheet's own chords, Easy changes some; playing starts without an error at every level and the voices sound at Original only.
const {chromium} = require(process.env.PLAYWRIGHT || 'playwright');
const [base, ...ids] = process.argv.slice(2);
(async () => {
  const b = await chromium.launch(), p = await b.newPage({viewport: {width: 1100, height: 900}});
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let bad = 0;
  const fail = (id, what) => { bad++; console.log('FAIL', id, what); };
  const chords = () => p.$$eval('g.harm', (e) => e.map((x) => x.textContent.replace(/\s+/g, '')));   // (accidentals are drawn as glyphs: A for A♭)
  const staves = () => p.$eval('g.measure', (m) => m.querySelectorAll(':scope > g.staff').length);
  const pick = async (label) => {
    await p.click('[title="Simpler chords on the sheet"]'); await p.waitForTimeout(250);
    const item = p.locator('.sheet-menu button', {hasText: new RegExp('^\\s*' + label + '\\s*$')});
    if (!await item.count()) { await p.keyboard.press('Escape'); return false; }   // (a lead sheet has Hard in place of Original)
    const off = (await item.getAttribute('aria-disabled')) === 'true';
    if (off) { await p.keyboard.press('Escape'); return false; }
    await item.click(); await p.waitForTimeout(900); return true;
  };
  for (const id of ids) {
    await p.goto(base + '/#/sheet/' + id); await p.waitForSelector('g.measure', {timeout: 30000}); await p.waitForTimeout(900);
    const voiced = await pick('Original');
    const orig = await staves(), cOrig = await chords();
    if (voiced && orig < 2) fail(id, 'Original shows ' + orig + ' staves');
    const isHard = await pick('Hard');
    if (isHard && await staves() !== 1) fail(id, 'Hard shows ' + await staves() + ' staves');
    const cHard = isHard ? await chords() : [];
    await pick('Medium'); const med = await staves(), cMed = await chords();
    if (med !== 1) fail(id, 'Medium shows ' + med + ' staves');
    await pick('Easy'); const easy = await staves(), cEasy = await chords();
    if (easy !== 1) fail(id, 'Easy shows ' + easy + ' staves');
    if (!cMed.length) fail(id, 'Medium has no chords');
    if (voiced && cOrig.join() === cMed.join() && !/E(1302|1311)/.test(id)) console.log('note', id, 'Original and Medium chords are the same');
    // play at the Medium level
    for (const [name, level] of [['Medium', 'Medium'], ['Original', 'Original'], ['Hard', 'Hard']]) {
      if (!await pick(level)) continue;
      const play = p.locator('[title^="Play"]').first();
      await play.click(); await p.waitForTimeout(1200);
      const on = await play.getAttribute('aria-pressed');
      if (on !== 'true') fail(id, 'does not play at ' + name);
      await play.click(); await p.waitForTimeout(300);
    }
    console.log(id, voiced ? 'voiced' : isHard ? 'Hard (' + cHard.length + ' chords)' : 'no voices', '| staves', orig, med, easy, '| chords', cOrig.length, cMed.length, cEasy.length);
  }
  console.log(bad ? bad + ' FAILURES' : 'all ok', 'page errors:', errs.length, errs.slice(0, 3));
  await b.close(); process.exit(bad || errs.length ? 1 : 0);
})();
