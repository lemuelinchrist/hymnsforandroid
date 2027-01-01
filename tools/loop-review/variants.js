// The ways a sheet can go back to its beginning when the apps loop it, each as a whole sheet (MEI text), so that what is heard on the
// review page is what goes into the app. The text is changed only at its end: the last bar, and the ties into it.
//   variants(mei) -> {home, away, options: [{pick, name, text, chord, chords, mei}]}   (several with the same pick: tries, best first)
'use strict';
const FL = ['Fb', 'Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#', 'G#', 'D#', 'A#', 'E#'];
const PC = {C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11};
const plain = (c) => c.replace(/♯/g, '#').replace(/♭/g, 'b'), pretty = (c) => c.replace(/#/g, '♯').replace(/b/g, '♭');
const pc = (r) => (PC[r[0]] + (r.match(/#/g) || []).length - (r.slice(1).match(/b/g) || []).length + 12) % 12;
const root = (c) => (/^[A-G][#b]?/.exec(plain(c)) || [''])[0];
const isMinor = (c) => /^[A-G][#b]?m(?!aj)/.test(plain(c));
const attr = (tag, name) => { const m = new RegExp('(?:^|\\s)' + name.replace('.', '\\.') + '="([^"]*)"').exec(tag); return m ? m[1] : ''; };
const lenOf = (tag) => { const d = +attr(tag, 'dur'); if (!d) return 0; let l = 4 / d, x = l; for (let k = +attr(tag, 'dots') || 0; k > 0; k--) { x /= 2; l += x; } return l; };
const DUR = {4: ['1', ''], 3: ['2', '1'], 2: ['2', ''], 1.5: ['4', '1'], 1: ['4', ''], 0.5: ['8', '']};

function rests(q, id) {   // rests that fill q quarter notes, longest first
  let out = '', k = 0;
  while (q > 1e-6) { const d = [4, 3, 2, 1.5, 1, 0.5].find((x) => x <= q + 1e-6); if (!d) return null; out += `<rest xml:id="${id}r${k++}" dur="${DUR[d][0]}"${DUR[d][1] ? ' dots="1"' : ''}/>`; q -= d; }
  return out;
}

function variants(mei) {
  const all = [...mei.matchAll(/<measure\b[^>]*>[\s\S]*?<\/measure>/g)], L = all[all.length - 1], last = L[0], at = L.index, tail = mei.slice(at + last.length), before = mei.slice(0, at);
  const sig = /(?:keysig|key\.sig)="(\d)([sf])?"/.exec(mei), f = sig ? +sig[1] * (sig[2] === 'f' ? -1 : 1) : 0, K = (n) => FL[f + 8 + n];
  const mt = /meter\.count="(\d+)"[^>]*?meter\.unit="(\d+)"/.exec(mei), count = +mt[1], unit = +mt[2], bar = count * 4 / unit;
  const harms = [...mei.matchAll(/<harm\b[^>]*>([^<]*)<\/harm>/g)].map((m) => m[1]), end = harms[harms.length - 1], minor = isMinor(end) && pc(root(end)) === pc(K(3));
  const away = pc(root(end)) === pc(K(1)), home = away ? pretty(K(0)) : minor ? pretty(K(3)) + 'm' : pretty(root(end));
  const no = +attr(/<measure[^>]*>/.exec(last)[0], 'n') || all.length;
  const layer = /<layer\b[^>]*>([\s\S]*?)<\/layer>/.exec(last)[1], els = [...layer.matchAll(/<(note|rest|space|mRest)\b[^>]*>/g)];
  const full = els.length === 1 && els[0][1] === 'mRest', sum = full ? bar : els.reduce((s, e) => s + lenOf(e[0]), 0), final = els[els.length - 1], sounding = final && final[1] === 'note';
  const hasTuplet = /<tuplet/.test(layer);
  const tiedInto = [...mei.matchAll(/<tie\b[^>]*endid="#([^"]+)"/g)].map((m) => m[1]);
  const attacks = els.filter((e) => e[1] === 'note' && !tiedInto.includes(attr(e[0], 'xml:id'))).length;
  const open = (m, o) => m.replace(/<measure\b[^>]*>/, (t) => { t = t.replace(/\s(right|type)="[^"]*"/g, ''); return t.replace(/>$/, (o.type ? ` type="${o.type}"` : '') + (o.right ? ` right="${o.right}"` : '') + '>'); });
  const oldRight = attr(/<measure[^>]*>/.exec(last)[0], 'right');
  const plainLast = open(last, {right: oldRight === 'rptend' ? 'rptend' : ''});
  const out = [], put = (o) => out.push(o);

  // the last bar, filled up when it is short because the song starts with an upbeat
  const fill = bar - sum > 1e-6 && !hasTuplet ? rests(bar - sum, 'lr') : '';
  const filled = fill ? plainLast.replace(/<\/layer>/, fill + '</layer>') : plainLast;
  const lastId = sounding ? attr(final[0], 'xml:id') : '';
  // one more bar: the last note held on into it for `hold` quarter notes, then a rest
  const more = (hold, chords, o) => {
    let body = '', tie = '';
    if (hold) {
      const acc = attr(final[0], 'accid.ges') || (/<accid\b[^>]*accid(?:\.ges)?="([^"]+)"/.exec(layer.slice(final.index)) || [])[1] || attr(final[0], 'accid');
      body = `<note xml:id="lr${o.id}n" dur="${DUR[hold][0]}"${DUR[hold][1] ? ' dots="1"' : ''} pname="${attr(final[0], 'pname')}" oct="${attr(final[0], 'oct')}"${acc ? ` accid.ges="${acc}"` : ''}/>`;
      tie = `<tie startid="#${lastId}" endid="#lr${o.id}n"/>`;
    }
    const at2 = 1 + (count === 3 ? 2 : Math.ceil(count / 2));
    const h = chords.map((c, k) => `<harm staff="1" tstamp="${k ? at2 : 1}" place="above">${c}</harm>`).join('');
    return {tie, text: `\n<measure n="${no + 1}"${o.type ? ` type="${o.type}"` : ''} right="${o.right}"><staff n="1"><layer n="1">${body}${rests(bar - hold, 'lr' + o.id)}</layer></staff>${h}</measure>`};
  };
  const withTies = (m, ties) => m.replace(/<\/measure>$/, ties + '</measure>');
  const held = sounding ? lenOf(final[0]) : 0;
  const holds = sounding && !fill && held < bar * 1.5 ? [bar >= 4 ? bar / 2 : 1, 1, 0].filter((h, k, a) => a.indexOf(h) === k && (h === 0 || DUR[h])) : [0];

  put({pick: 1, name: 'Leave it', text: 'as it is now', mei});
  for (const h of holds) {
    const m = more(h, away ? [] : [home], {id: 'b', right: 'end'});
    put({pick: 2, name: 'Breathe', text: `one more bar: ${h ? 'the last note held on, then a rest' : 'a rest'}`, mei: before + withTies(filled, m.tie) + m.text + tail});
  }

  const first = harms[0], lead = minor ? [[K(4) + '7'], [K(2) + 'm'], [K(2) + 'm', K(4) + '7']] : [[K(1) + '7'], [K(2) + 'm7'], [K(2) + 'm7', K(1) + '7'], [K(-1)]];
  if (!away) {
    const cs = lead.map((c) => c.map(pretty)).sort((a, b) => (root(a[0]) === root(first)) - (root(b[0]) === root(first)));
    for (const h of holds) for (const c of cs) {
      const a = more(h, c, {id: 'l', type: 'loop', right: 'rptend'}), b = more(h, [home], {id: 'e', type: 'end', right: 'end'});
      put({pick: 3, name: 'Two endings', chord: c.join(' '), hold: h, text: `one more bar: ${c.join(' ')} with Loop on, ${home} with Loop off`, mei: before + withTies(filled, a.tie + b.tie) + a.text + b.text + tail});
    }
  } else {
    // it ends on the chord that leads back already: that stays for the loop, and the end gets the home chord
    const triad = [0, 4, 7].map((x) => (pc(K(0)) + x) % 12), AC = {s: 1, f: -1, n: 0, ss: 2, ff: -2};
    let fits = true;
    if (sounding) {
      const n = attr(final[0], 'pname').toUpperCase(), a = attr(final[0], 'accid.ges') || attr(final[0], 'accid') || (/<accid\b[^>]*accid(?:\.ges)?="([^"]+)"/.exec(layer.slice(final.index)) || [])[1];
      const sharp = ['F', 'C', 'G', 'D', 'A', 'E', 'B'], key = f > 0 && sharp.slice(0, f).includes(n) ? 1 : f < 0 && sharp.slice(7 + f).includes(n) ? -1 : 0;
      fits = triad.includes((PC[n] + (a ? AC[a] || 0 : key) + 12) % 12);
    }
    if (fits && attacks <= 1) {
      const ids = [...last.matchAll(/xml:id="([^"]+)"/g)].map((m) => m[1]);
      let copy = last.replace(/<harm\b[^>]*>[^<]*<\/harm>\s*/g, '').replace(/(xml:id="|(?:startid|endid|plist)="#)([^"]+)"/g, (t, a, id) => (ids.includes(id) ? `${a}${id}e"` : t));
      copy = open(copy, {type: 'end', right: 'end'}).replace(/<\/measure>$/, `<harm staff="1" tstamp="1" place="above">${home}</harm></measure>`);
      const twice = before.replace(/<(tie|slur)\b[^>]*endid="#([^"]+)"[^>]*\/>/g, (t, k, id) => (ids.includes(id) ? t + t.replace(`endid="#${id}"`, `endid="#${id}e"`) : t));
      put({pick: 3, name: 'Two endings', chord: end, text: `${end} stays with Loop on; with Loop off the last bar is ${home}`, mei: twice + open(last, {type: 'loop', right: 'rptend'}) + '\n' + copy + tail});
    } else {
      const m = more(0, [home], {id: 'e', type: 'end', right: 'end'});
      put({pick: 3, name: 'Two endings', chord: end, text: `the loop stays as it is; with Loop off one more bar, ${home}`, mei: before + filled + m.text + tail});
    }
  }

  // the last bar is the ending already: it stays for Loop off, and with Loop on a bar like it, with the chord that leads back, takes its place
  const shorter = () => {   // the last bar's notes with the last one a beat shorter, or null
    const h = held - 1, i = final ? final.index : 0;
    if (!sounding || held < 2 || hasTuplet || !DUR[h]) return null;
    const close = /\/>$/.test(final[0]) ? i + final[0].length : layer.indexOf('</note>', i) + 7;
    const tag = final[0].replace(/\sdots="\d"/, '').replace(/\sdur="\d+"/, ` dur="${DUR[h][0]}"${DUR[h][1] ? ' dots="1"' : ''}`);
    return layer.slice(0, i) + tag + layer.slice(i + final[0].length, close) + '<rest xml:id="lrs" dur="4"/>' + layer.slice(close);
  };
  if (!away && oldRight !== 'rptend') {
    const half = 1 + (count === 3 ? 2 : Math.ceil(count / 2)), own = (/<harm\b[^>]*>([^<]*)<\/harm>/.exec(last) || [])[1] || home;
    const whole = lead.map((c) => c.map(pretty)), split = lead.filter((c) => c.length === 1).map((c) => [own, pretty(c[0])]).filter((c) => c[0] !== c[1]);
    for (const short of [shorter(), null].filter((x, k) => x || k)) {   // the last note a beat shorter, for a breath; where that upsets the upbeat, as it is
    const text2 = (short ? last.replace(layer, () => short) : last).replace(/<harm\b[^>]*>[^<]*<\/harm>\s*/g, ''), ids = [...text2.matchAll(/xml:id="([^"]+)"/g)].map((m) => m[1]);
    const copy = text2.replace(/(xml:id="|(?:startid|endid|plist)="#)([^"]+)"/g, (t, a, id) => (ids.includes(id) ? `${a}${id}l"` : t));
    const twice = before.replace(/<(tie|slur)\b[^>]*endid="#([^"]+)"[^>]*\/>/g, (t, k, id) => (ids.includes(id) ? t.replace(`endid="#${id}"`, `endid="#${id}l"`) + t : t));
    for (const c of attacks ? split.concat(whole) : whole.concat(split)) {
      if (c.length > 1 && (half - 1) * 4 / unit >= sum - 1e-6) continue;   // the last bar is too short for a second chord
      const h = c.map((x, k) => `<harm staff="1" tstamp="${k ? half : 1}" place="above">${x}</harm>`).join('');
      put({pick: 5, name: 'Swap the last bar', hold: short ? 1 : 0, chord: c.join(' '), text: `no bar added: ${c.join(' ')} with Loop on, the last bar as it is with Loop off`,
        mei: twice + open(copy, {type: 'loop', right: 'rptend'}).replace(/<\/measure>$/, h + '</measure>') + '\n' + open(last, {type: 'end', right: 'end'}) + tail});
    }
    }
  }

  if (!attacks && all.length > 2 && oldRight !== 'rptend') put({pick: 4, name: 'Shorter', text: 'the last bar is left out while Loop is on', mei: before + open(last, {type: 'end', right: 'end'}) + tail});
  const cut = shorter();
  if (cut) put({pick: 4, name: 'Shorter', text: 'the last note stops a beat earlier', mei: before + last.replace(layer, () => cut) + tail});
  return {home, end, first, away, bar, attacks, options: out};
}
module.exports = {variants};
