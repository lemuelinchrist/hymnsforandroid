// The SoundCloud bar (src/soundcloud.js) with a stand-in for SoundCloud's player, so it can be slow, deaf to a pause or
// unable to play a recording when the test says so. Needs a built dist/ (python3 tools/web/build.py) and Playwright:
//   node tools/web/tests/soundcloud.cjs          --real also plays one recording from SoundCloud itself
const {spawn, execSync} = require('child_process');
const fs = require('fs'), path = require('path');
function loadPlaywright() {
  try { return require('playwright'); } catch (e) { /* not installed here */ }
  if (process.env.PW) return require(process.env.PW);
  return require(path.join(execSync('npm root -g').toString().trim(), 'playwright'));
}
const {chromium} = loadPlaywright();
const PORT = parseInt(process.env.PORT || '8797', 10), BASE = `http://127.0.0.1:${PORT}/`;

// SC.Widget as the bar uses it. window.fake: {delay, deaf, broken: [url part], silent}; window.sounding = the address heard
const FAKE_API = `
window.fake = window.fake || {delay: 50, deaf: 0, broken: [], silent: false};
window.sounding = null;
const E = {READY: 'ready', PLAY: 'play', PAUSE: 'pause', FINISH: 'finish', ERROR: 'error', PLAY_PROGRESS: 'progress'};
window.SC = {Widget: function (frame) {
  const on = {}; let url = decodeURIComponent((/url=([^&]+)/.exec(frame.src) || [])[1] || ''), startedAt = 0;
  const fire = (ev, d) => (on[ev] || []).slice().forEach((f) => f(d));
  const w = {
    bind: (ev, f) => (on[ev] = on[ev] || []).push(f), unbind: (ev) => { delete on[ev]; },
    load: (u, o) => { url = u; window.sounding = null; if (!fake.silent) setTimeout(() => o.callback(), fake.delay); },
    play: () => { if (fake.broken.some((b) => url.includes(b))) { setTimeout(() => fire(E.ERROR), 10); return; }
      window.sounding = url; startedAt = Date.now(); setTimeout(() => { if (window.sounding) fire(E.PLAY); }, 10); },
    pause: () => { if (!window.sounding || Date.now() - startedAt < fake.deaf) return; window.sounding = null; setTimeout(() => fire(E.PAUSE), 5); },
    seekTo: () => {}, getPosition: (f) => f(0),
    getCurrentSound: (f) => f({title: 'x', permalink_url: url, user: {username: 'Someone', permalink_url: 'https://soundcloud.com/someone', avatar_url: 'https://i1.sndcdn.com/avatars-x.jpg'}}),
  };
  setInterval(() => { if (window.sounding === url) fire(E.PLAY_PROGRESS, {relativePosition: .1}); }, 100);
  if (!fake.silent) setTimeout(() => fire(E.READY), fake.delay);
  window.finish = () => { window.sounding = null; fire(E.FINISH); };
  return w;
}};
window.SC.Widget.Events = E;`;

let passed = 0, failed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log('  ✓ ' + name); } catch (e) { failed++; console.log(`  ✗ ${name}\n      ${e.message || e}`); }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(browser, hash, {api = FAKE_API, before, ready = '.links-card a[href*="soundcloud.com/"]:not([href*="/search"])'} = {}) {
  const ctx = await browser.newContext({viewport: {width: 1000, height: 800}, serviceWorkers: 'block'});
  const page = await ctx.newPage();
  if (api !== null) {
    await page.route('https://w.soundcloud.com/**', (r) => (r.request().url().includes('api.js')
      ? (api ? r.fulfill({contentType: 'text/javascript', body: api}) : r.abort())
      : r.fulfill({contentType: 'text/html', body: ''})));
  }
  if (before) await page.addInitScript(before);
  await page.goto(BASE + hash);
  await page.waitForSelector(ready, {timeout: 30000});
  await page.evaluate(() => import('./db.js').then((m) => m.whenFull()));   // the queue needs every hymn's links
  return page;
}
const tap = (page) => page.click('.links-card a[href*="soundcloud.com/"]:not([href*="/search"])');
const queue = (page) => page.$$eval('.sc-list li', (l) => l.map((x) => ({hymn: x.querySelector('.sc-hymn').textContent, name: x.querySelector('.sc-track').textContent, now: x.classList.contains('now')})));
const now = async (page) => (await queue(page)).findIndex((x) => x.now);
const sounding = (page) => page.evaluate(() => window.sounding);
// what the app's own players do when they start
const hymnPlays = (page) => page.evaluate(() => import('./soundcloud.js').then((m) => m.pause()));

async function main() {
  const server = spawn('python3', [path.join(__dirname, '..', 'serve.py'), '--port', String(PORT), '--bind', '127.0.0.1'], {stdio: 'ignore'});
  let browser;
  try {
    for (let i = 0; i < 50; i++) { try { if ((await fetch(BASE + 'data/version.json')).ok) break; } catch (e) { /* not up yet */ } await wait(200); }
    browser = await chromium.launch({args: ['--autoplay-policy=no-user-gesture-required']});
    await Promise.all([
      test('a recording with an album: the album is the queue', async () => {
        const page = await open(browser, '#/h/E1');
        await tap(page); await wait(400);
        assert(await page.isHidden('.sc-art'), 'no artwork: nothing, never the picture of the uploader');
        const q = await queue(page);
        assert(q.length === 12 && q[0].hymn === 'E1' && q[0].now, JSON.stringify(q));
        assert(await page.textContent('.sc-album') === 'The Triune God Has Now Become Our All', 'title');
        const albumHref = await page.getAttribute('.sc-album', 'href');
        assert(albumHref === 'https://soundcloud.com/livingstreamministry/sets/the-triune-god-has-now-become-our-all-1', 'album playlist link: ' + albumHref);
        assert(await sounding(page), 'it plays');
      }),
      test('no album: 30 of the artist, the tapped one first', async () => {
        const page = await open(browser, '#/h/E238');
        await tap(page); await wait(400);
        const q = await queue(page);
        assert(q.length === 30 && q[0].hymn === 'E238', q.length + ' ' + JSON.stringify(q[0]));
        assert(await page.textContent('.sc-album') === 'SingtotheLord' && await page.textContent('.sc-count') === '30', 'title');
      }),
      test('no album and no artist: the account, named after their hymns', async () => {
        const page = await open(browser, '#/h/E1');
        const tracks = await page.evaluate(() => import('./db.js').then((m) => m.artistTracks('https://soundcloud.com/liederstroeme/x', '')));
        assert(tracks.length > 10, 'tracks: ' + tracks.length);
        assert(tracks.every((t) => t.url.startsWith('https://soundcloud.com/liederstroeme/') && t.title), JSON.stringify(tracks[0]));
      }),
      test('paused while it loads: it does not start', async () => {
        const page = await open(browser, '#/h/E1', {before: 'window.fake = {delay: 600, deaf: 0, broken: []}'});
        await tap(page); await wait(250); await hymnPlays(page); await wait(900);
        assert(await sounding(page) === null, 'it sounds');
        await page.click('.sc-play'); await wait(200);
        assert(await sounding(page), 'Play starts it');
      }),
      test('a pause the player does not hear is said again', async () => {
        const page = await open(browser, '#/h/E1', {before: 'window.fake = {delay: 50, deaf: 700, broken: []}'});
        await tap(page); await wait(250); assert(await sounding(page), 'plays first');
        await hymnPlays(page); await wait(900);
        assert(await sounding(page) === null, 'it still sounds');
      }),
      test('a recording that cannot be played: the next one, or the one chosen meanwhile', async () => {
        const page = await open(browser, '#/h/E1');
        await tap(page); await wait(300);
        await page.evaluate(() => { window.fake.broken = ['soundcloud.com']; });
        await page.click('.sc-info'); await wait(300);
        await page.click('.sc-list li:nth-child(3) .sc-track'); await wait(300);   // fails
        await page.evaluate(() => { window.fake.broken = []; });
        await page.click('.sc-list li:nth-child(9) .sc-track'); await wait(1600);
        assert(await now(page) === 8, 'chosen: ' + await now(page));
        await page.evaluate(() => { window.fake.broken = ['soundcloud.com']; });
        await page.click('.sc-list li:nth-child(5) .sc-track'); await wait(300);
        await page.evaluate(() => { window.fake.broken = []; }); await wait(1300);
        assert(await now(page) === 5 && await sounding(page), 'skipped to: ' + await now(page));
      }),
      test('the end of a recording plays the next', async () => {
        const page = await open(browser, '#/h/E1');
        await tap(page); await wait(300); await page.evaluate(() => window.finish()); await wait(300);
        assert(await now(page) === 1 && await sounding(page), 'now ' + await now(page));
      }),
      test('offline: a message, and the bar stays where it is', async () => {
        const page = await open(browser, '#/h/E1');
        await tap(page); await wait(300); await page.context().setOffline(true);
        await page.click('.sc-btn[title="Next"]'); await wait(200);
        assert(await now(page) === 0, 'now ' + await now(page));
        assert((await page.textContent('#toast')).includes('could not be reached'), 'toast');
      }),
      test('SoundCloud blocked: a message, no bar', async () => {
        const page = await open(browser, '#/h/E1', {api: ''});
        await tap(page); await wait(500);
        assert(!(await page.$('.sc-player')), 'the bar stays');
        assert((await page.textContent('#toast')).includes('could not be reached'), 'toast');
      }),
      test('a player that never answers: a message, and Play tries again', async () => {
        const page = await open(browser, '#/h/E1', {before: 'window.fake = {delay: 50, deaf: 0, broken: [], silent: true}'});
        await tap(page); await wait(20600);
        assert((await page.textContent('#toast')).includes('could not be reached'), 'toast: ' + await page.textContent('#toast'));
        await page.evaluate(() => { window.fake.silent = false; });
        await page.click('.sc-play'); await wait(300);
        assert(await sounding(page), 'Play tries again');
      }),
      test('not printed, and no room taken from an open editor', async () => {
        const page = await open(browser, '#/h/E1');
        await tap(page); await wait(300);
        const pad = () => page.$eval('#view', (v) => parseFloat(getComputedStyle(v).paddingBottom));
        assert(await pad() >= 80, 'room for the bar: ' + await pad());
        for (const c of ['editing-chords', 'piano-open', 'piano-peek']) {
          await page.evaluate((k) => { document.documentElement.style.setProperty('--editor-h', '300px'); document.body.classList.add(k); }, c);
          assert(await pad() === 316, c + ': ' + await pad());
          await page.evaluate((k) => document.body.classList.remove(k), c);
        }
        await page.emulateMedia({media: 'print'});
        assert(await page.$eval('.sc-player', (x) => getComputedStyle(x).display) === 'none', 'printed');
      }),
      test('the credit is never cut on a phone, and the page keeps room for the bar', async () => {
        const page = await open(browser, '#/h/E1');
        await tap(page); await wait(300);
        for (const width of [320, 360, 390, 430, 600]) {
          await page.setViewportSize({width, height: 800});
          const r = await page.evaluate(() => {
            const t = document.querySelector('.sc-t2'), id = document.querySelector('.sc-id').getBoundingClientRect(), info = document.querySelector('.sc-t1').getBoundingClientRect();
            t.lastElementChild.textContent = 'Hymns For Android';
            return {cut: t.scrollWidth > t.clientWidth, id: id.right <= info.right + .5, bar: document.querySelector('.sc-bar').offsetHeight,
              room: parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sc-h'))};
          });
          assert(!r.cut && r.id && r.room >= r.bar && r.room <= r.bar + 10, width + ' px: ' + JSON.stringify(r));
        }
      }),
      test('Full-screen Search & Browse hub: merged search bar, Hymnals redirects typing to Hymns, Recordings drill-down & Batch-50 Load more', async () => {
        const page = await open(browser, '#/h/E1');
        assert(!(await page.$('#recordingsTop')), 'no extra button in toolbar');
        assert(!(await page.$('#hymnalDialog')), 'no popup dialog');
        // Clicking the main search bar opens the full-screen Search & Browse screen on Hymns tab
        await page.click('#q');
        await page.waitForSelector('.search-hub .hub-tabs [data-tab="recordings"]', {timeout: 10000});
        await page.waitForSelector('.search-hub .numbers a', {timeout: 5000});
        // Switch to Hymnals tab (browse only), then typing redirects to Hymns search!
        await page.click('.hub-tabs [data-tab="hymnals"]');
        await page.waitForSelector('#hymnalChoices .hymnal-card', {timeout: 5000});
        await page.fill('#q', 'blessings flow');
        await wait(250);
        assert((await page.getAttribute('.hub-tabs [data-tab="hymns"]', 'aria-selected')) === 'true', 'redirected to Hymns tab');
        const firstHit = await page.textContent('.search-hub .hymn-row .chip');
        assert(firstHit === 'E8', 'hymn search result: ' + firstHit);
        // Switch to Recordings tab
        await page.click('.hub-tabs [data-tab="recordings"]');
        await page.waitForSelector('.search-hub .rec-list .rec-item', {timeout: 10000});
        const firstAlbum = await page.textContent('.search-hub .rec-list .rec-title');
        assert(firstAlbum === '100 Selected Hymns', 'first album: ' + firstAlbum);
        const onlySc = await page.evaluate(() => import('./db.js').then((m) => m.soundCloudCatalog().entries.every((e) => e.url.includes('soundcloud.com') && !e.url.includes('youtube.com'))));
        assert(onlySc, 'SoundCloud only');
        // Switch to Accounts and drill into @hymnstream -> album -> Back
        await page.click('.search-hub .seg button:nth-child(2)');
        await page.waitForSelector('.search-hub .rec-icon-sc');
        // only the accounts of the list show their picture, the others an icon in several colours
        const allowed = fs.readFileSync(path.join(__dirname, '..', '..', 'youtube-monitor', 'account_pictures.txt'), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
        const accs = await page.$$eval('.search-hub .rec-list .rec-item', (l) => l.map((x) => ({handle: x.querySelector('.rec-title').textContent.slice(1),
          picture: x.querySelector('.rec-icon').classList.contains('rec-art-wrap'), color: getComputedStyle(x.querySelector('.rec-icon')).backgroundColor})));
        const wrong = accs.filter((a) => a.picture !== allowed.includes(a.handle));
        assert(accs.length > 50 && !wrong.length, 'pictures: ' + JSON.stringify(wrong.slice(0, 5)));
        assert(new Set(accs.filter((a) => !a.picture).map((a) => a.color)).size > 6, 'colours of the icons');
        const firstAcc = await page.textContent('.search-hub .rec-list .rec-title');
        assert(firstAcc === '@hymnstream', 'first account: ' + firstAcc);
        await page.click('.search-hub .rec-list .rec-row');
        await page.waitForSelector('.search-hub .rec-drill h1');
        assert((await page.textContent('.search-hub .rec-drill h1')) === '@hymnstream', 'account drill');
        assert((await page.getAttribute('.search-hub .rec-drill h1 a', 'href')) === 'https://soundcloud.com/hymnstream', 'account drill link');
        await page.click('.search-hub .rec-list .rec-row');
        await page.waitForSelector('.search-hub .rec-actions .rec-btn:nth-child(2)');
        const drillAlbumHref = await page.getAttribute('.search-hub .rec-drill h1 a', 'href');
        assert(drillAlbumHref && drillAlbumHref.startsWith('https://soundcloud.com/hymnstream/sets/'), 'album drill playlist link: ' + drillAlbumHref);
        // the link's icon never stands alone on a line, however narrow the title
        const alone = await page.$eval('.search-hub .rec-drill h1', (el) => {
          const bad = [];
          for (let w = 90; w <= 420; w += 6) {
            el.style.width = `${w}px`;
            if (el.querySelector('.icon').getBoundingClientRect().left - el.getBoundingClientRect().left < 8) bad.push(w);
          }
          el.removeAttribute('style');
          return bad;
        });
        assert(!alone.length, 'icon alone at widths ' + alone);
        await page.click('.search-hub .rec-back');
        await page.waitForSelector('.search-hub .rec-drill h1');
        assert((await page.textContent('.search-hub .rec-drill h1')) === '@hymnstream', 'back to account');
        // Live search in the MAIN #q bar finds SoundCloud albums, accounts, and recordings
        await page.fill('#q', 'something');
        await wait(250);
        const secHeads = await page.$$eval('.search-hub .rec-sec-head span:first-child', (l) => l.map((x) => x.textContent));
        assert(secHeads.includes('Albums') && secHeads.includes('SoundCloud Accounts') && secHeads.includes('Recordings'), JSON.stringify(secHeads));
        // Artwork thumbnails render in Albums & Accounts
        assert((await page.$$('.search-hub .rec-art')).length > 0, 'expected account artwork images');
        // Quick-shuffle @hymns-for-android navigates to hymn, loads 50 / N, Load 50 more -> 100 / N
        await page.click('.search-hub .rec-list .rec-icon-sc >> xpath=ancestor::li >> .rec-play');
        await wait(500);
        assert(page.url().includes('#/h/'), 'navigated to hymn: ' + page.url());
        await page.click('.sc-info'); await wait(200);
        const accHeadHref = await page.getAttribute('.sc-album', 'href');
        assert(accHeadHref === 'https://soundcloud.com/hymns-for-android', 'account queue link: ' + accHeadHref);
        const c1 = (await page.textContent('.sc-count')).trim();
        const m1 = /^50 \/ (\d+)$/.exec(c1);
        assert(m1 && Number(m1[1]) > 100, 'count: ' + c1);
        const total = m1[1];
        assert((await queue(page)).length === 50, 'loaded 50');
        await page.click('.sc-more'); await wait(150);
        assert((await page.textContent('.sc-count')).trim() === `100 / ${total}`, 'after load more: ' + await page.textContent('.sc-count'));
        assert((await queue(page)).length === 100, 'loaded 100');
      }),
      test('phone: after Recordings the search box has the number pad again', async () => {
        const ctx = await browser.newContext({viewport: {width: 390, height: 844}, hasTouch: true, isMobile: true, serviceWorkers: 'block'});
        const page = await ctx.newPage();
        const mode = () => page.$eval('#q', (q) => q.inputMode);
        await page.goto(BASE + '#/search?tab=recordings');
        await page.waitForSelector('.search-hub .rec-row', {timeout: 30000});
        assert(await mode() === 'search', 'letters in Recordings: ' + await mode());
        await page.evaluate(() => { location.hash = '#/h/E1'; });
        await page.waitForSelector('.links-card', {timeout: 30000});
        assert(await mode() === 'numeric', 'numbers on the hymn: ' + await mode());
        await ctx.close();
      }),
      test('an album is listed once, whatever tune a label names', async () => {
        const page = await open(browser, '#/search?tab=recordings', {ready: '.search-hub .rec-row'});
        const names = await page.$$eval('.search-hub .rec-item', (l) => l.map((x) => x.querySelector('.rec-title').textContent + ' | ' + x.querySelector('.rec-sub').textContent));
        const light = names.filter((n) => n.startsWith('And the Light Shines (Remastered'));
        assert(light.length === 1 && light[0].includes('18 songs'), JSON.stringify(light));
      }),
      test('the player closed while SoundCloud still loads: the reader stays where they are', async () => {
        const page = await open(browser, '#/h/E1');
        await page.route('https://w.soundcloud.com/player/api.js', async (r) => { await wait(1200); await r.fulfill({contentType: 'text/javascript', body: FAKE_API}); });
        await page.evaluate(() => { location.hash = '#/search?tab=recordings'; });
        await page.click('.rec-play'); await page.click('.sc-btn[title="Close"]');
        await page.evaluate(() => { location.hash = '#/favorites'; }); await wait(1800);
        assert(page.url().endsWith('#/favorites') && !(await page.$('.sc-player')), 'taken to ' + page.url());
      }),
      ...(process.argv.includes('--real') ? [test('SoundCloud itself plays (network)', async () => {
        const page = await open(browser, '#/h/E238', {api: null});
        await tap(page); await page.waitForFunction(() => parseFloat((document.querySelector('.sc-progress i') || {style: {}}).style.width) > 0.3, null, {timeout: 25000});
        assert((await page.textContent('.sc-t2')).includes('SingtotheLord'), 'credit');
      })] : []),
    ]);
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  console.log(`${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
