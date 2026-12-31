#!/usr/bin/env node
// Makes the review of how songs loop: node tools/loop-review/build.cjs <work folder> BF336 BF497 ...   (from hymnsforandroid/)
// Needs Playwright (PW=<its folder>) and the built web app served on WEB (default http://localhost:8091/). Writes <work folder>/data.json.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), {execFileSync} = require('child_process'), {chromium} = require(process.env.PW || 'playwright'), {variants} = require('./variants.js');
const [work, ...ids] = process.argv.slice(2), WEB = process.env.WEB || 'http://localhost:8091/', SHEETS = 'app/src/main/assets/sheetMei/';
const titles = Object.fromEntries(execFileSync('sqlite3', ['-separator', '\t', 'app/src/main/assets/hymns.sqlite', `select _id, coalesce(title, first_stanza_line) from hymns where _id in (${ids.map((i) => `'${i.replace(/\W/g, '')}'`).join(',')})`]).toString().trim().split('\n').map((l) => l.split('\t')));
(async () => {
  const b = await chromium.launch(), out = [];
  let k = 0;
  const worker = async () => {
    const p = await b.newPage();
    await p.goto(WEB); await p.waitForTimeout(1500);
    while (k < ids.length) {
      const id = ids[k++], mei = fs.readFileSync(SHEETS + id + '.mei', 'utf8'), v = variants(mei);
      const r = await p.evaluate(async ([opts, bar]) => {
        const J = await import('./jukebox.js'), S = await import('./sheet.js'), {oneEnding} = await import('./piano.js');
        const tk = window.rtk = window.rtk || await S.loadVerovio();
        const NS = 'http://www.music-encoding.org/ns/mei';
        // the last bars as they are drawn, with Loop on or off (n > 0), or the first two (n < 0)
        const draw = (x, loop, n) => {
          const d = new DOMParser().parseFromString(x, 'text/xml'); oneEnding(d, loop);
          const ms = Array.from(d.getElementsByTagNameNS(NS, 'measure')), keep = n > 0 ? ms.slice(-n) : ms.slice(0, -n);
          ms.forEach((m) => { if (!keep.includes(m)) m.parentNode.removeChild(m); });
          const ids = new Set(Array.from(d.getElementsByTagNameNS(NS, 'note')).map((e) => '#' + e.getAttribute('xml:id')));
          for (const t of ['tie', 'slur']) for (const e of Array.from(d.getElementsByTagNameNS(NS, t))) if (!ids.has(e.getAttribute('startid')) || !ids.has(e.getAttribute('endid'))) e.parentNode.removeChild(e);
          tk.setOptions({pageWidth: 2300, pageHeight: 60000, adjustPageHeight: true, adjustPageWidth: true, scale: 40, breaks: 'none', header: 'none', footer: 'none', pageMarginLeft: 60, pageMarginRight: 20, pageMarginTop: 60, pageMarginBottom: 0, lyricSize: 4.5, svgViewBox: true});
          tk.loadData(new XMLSerializer().serializeToString(d)); return tk.renderToSVG(1);
        };
        const res = [], bare = (x) => x.replace(/\b(id|xlink:href|data-[\w-]+)="[^"]*"/g, '').replace(/#[\w-]+/g, '');
        for (const o of opts) {
          try {
            const on = J.jukeboxScore(o.mei, null, 'own', true), off = J.jukeboxScore(o.mei, null, 'own', false), s = on.score, L = s.loop, lap = L ? L.lapLen : s.length + (s.loopGap || 0);
            const m1 = (L ? L.first : s.events).filter((e) => e.hand === 'm'), m2 = (L ? L.steady : s.events).filter((e) => e.hand === 'm').sort((x, y) => x.q - y.q);
            const rest = lap + m2[0].q - Math.max(...m1.map((e) => e.q + e.d));
            const dOn = draw(o.mei, true, 4), dOff = draw(o.mei, false, 4);
            res.push({same: bare(dOn) === bare(dOff), lap, bars: Math.round(lap / bar * 100) / 100, sec: Math.round(rest * 600 / on.bpm) / 10, rest, bpm: on.bpm, offLen: off.score.length, on: dOn, off: dOff});
          } catch (e) { res.push({err: String(e)}); }
        }
        return {res, start: draw(opts[0].mei, true, -2)};
      }, [v.options, v.bar]);
      const base = r.res[0], options = [];
      // of the tries for one option the first with a real breath; a song that already goes round fast keeps its last bar (a shorter note instead)
      const order = v.options.map((o, i) => i), late = (i) => { const o = v.options[i], m = r.res[i]; return o.pick === 4 ? (/left out/.test(o.text) && base.sec <= 1 ? 1 : 0) : o.pick === 5 ? (m.lap > base.lap + 1e-3 ? 1 : 0) : o.pick === 1 || (o.pick === 3 && v.away) || m.sec >= 0.7 ? 0 : 10 - (m.sec || 0); };
      order.sort((a, b) => v.options[a].pick - v.options[b].pick || late(a) - late(b) || a - b);
      order.forEach((i) => {
        const o = v.options[i], m = r.res[i];
        if (m.err) { console.log(id, o.pick, o.text, m.err); return; }
        const full = Object.assign({}, o, m);
        // a try is good when it does what it says: one more bar and nothing lost, or a shorter wait or note
        const adds = o.pick === 2 || (o.pick === 3 && !v.away), good = o.pick === 1 || (adds ? [1, 2].some((n) => Math.abs(m.lap - base.lap - n * v.bar) < 1e-3) && m.rest > base.rest + 0.24 : o.pick === 3 || o.pick === 5 ? [0, 1].some((n) => Math.abs(m.lap - base.lap - n * v.bar) < 1e-3) : m.lap < base.lap - 1e-3 || (!/left out/.test(o.text) && m.lap < base.lap + 1e-3 && m.rest > base.rest + 0.24));
        if (!good) return;
        const same = options.find((x) => x.pick === o.pick);
        if (same && o.pick !== 3 && o.pick !== 5) return;
        if (same) { if (same.hold === o.hold) same.others.push(full); return; }
        options.push(Object.assign(full, {others: []}));
      });
      options.sort((x, y) => x.pick - y.pick);
      // before a first bar written out in full a bar that leads back is no longer laid under it: say so
      options.forEach((o) => { if (o.pick === 5 && o.lap > base.lap + 1e-3) [o, ...o.others].forEach((x) => { x.text = x.text.replace('no bar added', 'the last bar is heard whole before bar 1'); }); });
      const odd = ((base.lap / v.bar) % 4 + 4) % 4, has = (n) => options.some((o) => o.pick === n);
      const why = [], one = odd === 3;
      if (one) why.push(`${base.bars} bars: one short of a full phrase`);
      if (v.away) why.push(`it ends on ${v.end}, not on its home chord ${v.home}`);
      if (base.sec > 1.8) why.push(`${base.sec} seconds of waiting before it starts again`);
      if (base.sec <= 0.6) why.push(base.sec <= 0.05 ? 'no pause at all to breathe' : `only ${base.sec} seconds to breathe`);
      const suggest = v.away && has(3) ? 3 : base.sec > 1.8 && has(4) ? 4 : !v.attacks && options.some((o) => o.pick === 5 && o.sec >= 0.3) ? 5 : one && has(3) ? 3 : base.sec <= 0.05 && has(4) ? 4 : 1;
      out.push({id, title: titles[id] || '', bpm: base.bpm, bar: v.bar, why, suggest, start: r.start, options, md5: crypto.createHash('md5').update(mei).digest('hex')});
      console.log(id, `${base.bars} bars ${base.sec}s`, '->', suggest, '|', options.map((o) => `${o.pick}:${o.bars}b/${o.sec}s${o.chord ? ' ' + [o, ...o.others].map((x) => x.chord).join(',') : ''}`).join('  '));
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await b.close();
  out.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
  fs.mkdirSync(work, {recursive: true});
  fs.writeFileSync(path.join(work, 'data.json'), JSON.stringify(out));
  console.log(out.length, 'songs,', Math.round(fs.statSync(path.join(work, 'data.json')).size / 1024), 'KB');
})().catch((e) => { console.error(e); process.exit(1); });
