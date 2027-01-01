#!/usr/bin/env node
// Which songs of a book may need another loop: node tools/loop-review/survey.cjs BF [out.json]   (from hymnsforandroid/; needs the same as build.cjs)
// Measures every sheet of the book with the web app's player. Lists those whose lap is one bar short of whole phrases of four bars, and says for each
// how long the singers can breathe, the last chord, and whether the sheet has two endings already.
'use strict';
const fs = require('fs'), {chromium} = require(process.env.PW || 'playwright'), {variants} = require('./variants.js');
const [book, file] = process.argv.slice(2), WEB = process.env.WEB || 'http://localhost:8091/', SHEETS = 'app/src/main/assets/sheetMei/';
const ids = fs.readdirSync(SHEETS).map((n) => n.replace(/\.mei$/, '')).filter((i) => i.replace(/\d.*$/, '') === book).sort((a, b) => parseInt(a.slice(book.length), 10) - parseInt(b.slice(book.length), 10) || (a < b ? -1 : 1));
(async () => {
  const b = await chromium.launch(), rows = {};
  let k = 0;
  const worker = async () => {
    const p = await b.newPage();
    await p.goto(WEB); await p.addScriptTag({url: '/music.js'}); await p.waitForTimeout(1500);
    while (k < ids.length) {
      const part = ids.slice(k, k += 20).map((id) => { const mei = fs.readFileSync(SHEETS + id + '.mei', 'utf8'); if (/type="kind">chords</.test(mei)) return {id, err: 'chords only'}; let v; try { v = variants(mei); } catch (e) { return {id, err: 'not read: ' + e.message}; } return {id, mei, bar: v.bar, home: v.home, end: v.end, away: v.away, two: /<measure\b[^>]*type="loop"/.test(mei)}; });
      const res = await p.evaluate(async (list) => {
        const J = await import('./jukebox.js');
        return list.map((o) => {
          if (o.err) return o;
          const {mei, ...r} = o;
          try {
            const on = J.jukeboxScore(mei, null, 'own', true), s = on.score, L = s.loop, lap = L ? L.lapLen : s.length + (s.loopGap || 0);
            const m1 = (L ? L.first : s.events).filter((e) => e.hand === 'm'), m2 = (L ? L.steady : s.events).filter((e) => e.hand === 'm').sort((x, y) => x.q - y.q);
            return Object.assign(r, {bars: Math.round(lap / o.bar * 100) / 100, sec: Math.round((lap + m2[0].q - Math.max(...m1.map((e) => e.q + e.d))) * 600 / on.bpm) / 10, bpm: on.bpm});
          } catch (e) { return Object.assign(r, {err: String(e)}); }
        });
      }, part);
      for (const r of res) rows[r.id] = r;
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await b.close();
  const all = ids.map((i) => rows[i]), ok = all.filter((r) => !r.err), one = ok.filter((r) => !r.two && Math.abs(((r.bars % 4) + 4) % 4 - 3) < 0.01);
  if (file) fs.writeFileSync(file, JSON.stringify(all));
  const bad = {};
  for (const r of all.filter((x) => x.err)) (bad[r.err] = bad[r.err] || []).push(r.id);
  for (const e in bad) console.log(`not measured (${e}): ${bad[e].length}, ${bad[e].slice(0, 8).join(' ')}`);
  for (const r of one) console.log(r.id, `${r.bars} bars, ${r.sec} s, ends on ${r.end}${r.away ? ' (away from ' + r.home + ')' : ''}`);
  const at = (f) => ok.filter(f).length;
  console.log(`${book}: ${ids.length} sheets, ${at((r) => r.two)} with two endings; of the others ${one.length} one bar short, ${at((r) => !r.two && r.sec <= 0.05)} with no pause, ${at((r) => !r.two && r.sec > 2.5)} waiting over 2.5 s, ${at((r) => !r.two && r.away)} ending away from home`);
  console.log(one.map((r) => r.id).join(' '));
})().catch((e) => { console.error(e); process.exit(1); });
