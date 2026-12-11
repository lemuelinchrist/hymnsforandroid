#!/usr/bin/env python3
"""Builds a four-part sheet (.mei) of a printed tune that has no sheet of its own (2026-12-07, multiple-tunes).

The notes are read from a photo of the printed hymnal page by eye (with tools/tune-sheets/print_heads.py as a pitch check) and written in a
spec file tools/tune-sheets/printed/<SHEET>.py; this tool turns it into sheetMei/<SHEET>.mei:
  staff 1 layer 1 = the soprano with the first verse's syllables, layer 2 = alto, staff 2 layer 1 = tenor, layer 2 = bass;
  Original chords (<harm> without a type) named from the four voices (tools/polish_auto.py's rules), Medium chords (<harm type="medium">)
  our own reduction of them (see medium_of), Easy is derived by the viewer.

Spec file (python):
  HYMN = 'E326'            the hymn whose page it is (title and number come from sheetMei/<HYMN>.mei)
  SHEET = 'E326_a1'        the sheet id
  KEY = '1f'  METER = (4, 4)  BPM = 96   key signature (MEI key.sig), meter, quarter-note tempo
  S = [bar, ...]           soprano bars: 'Bb4/2:Re- C5:-deem- A4/.5~:-er'  PITCH[/quarters][~ tie to the next][^ fermata][:syllable]
                           syllable: 'He' alone, 'Re-' starts a word, '-deem-' middle, '-er' ends; no syllable = melisma; rests 'r/2'
  A, T, B = [bar, ...]     the other voices as in tools/classicHymnsMigration/pages/voices/*.py: bar('Eb4/1.5 G4/.5 ...')
  MEDIUM = {bar: 'tstamp chord, ...'}   optional hand fixes of the Medium chords (a bar's whole list)
  ORIGINAL = {bar: 'tstamp chord, ...'}  optional hand fixes of the Original chords
  SLURS = [('A', bar, from beat, to beat)]   optional slurs of alto notes (beats counted from 1)
  LABELS = {bar: '(C)'}   optional label on the first syllable of a bar (the chorus)

usage: python3 tools/tune-sheets/make_sheet.py <spec.py> [--write]    (without --write: prints the chords and checks the bars)
"""
import os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CM = os.path.join(ROOT, 'tools/classicHymnsMigration')
sys.path.insert(0, os.path.join(CM, 'tools')); sys.path.insert(0, os.path.join(CM, 'pages'))
_argv = sys.argv; sys.argv = [_argv[0], '-', '-']
import add_voices as A, midi_to_sheet as M, polish_auto as PA
sys.argv = _argv
SHEETS = A.SHEETS
LET = 'cdefgab'; NATPC = {'c': 0, 'd': 2, 'e': 4, 'f': 5, 'g': 7, 'a': 9, 'b': 11}


class P(int):
    letter = None


def pn(name):
    """'Bb4' -> a pitch that remembers its letter"""
    L = name[0].lower(); acc = {'b': -1, '#': 1}.get(name[1], 0) if len(name) > 2 else 0
    o = int(name[-1]); p = P(NATPC[L] + acc + 12 * (o + 1)); p.letter = L; return p


_spell = M.spell


def spell(midi, alt, kind):
    l = getattr(midi, 'letter', None)
    if l is None: return _spell(midi, alt, kind)
    nat = NATPC[l]; acc = (int(midi) - nat + 6) % 12 - 6
    if acc not in (-1, 0, 1): return _spell(midi, alt, kind)
    o = (int(midi) - nat - acc) // 12 - 1
    w = {1: 's', -1: 'f', 0: 'n'}[acc]
    return (l, o, None, {1: 's', -1: 'f', 0: None}[acc]) if acc == alt[l] else (l, o, w, None)


M.spell = spell


def bar(*notes):
    out = []
    for t in ' '.join(notes).split():
        tie = t.endswith('~'); t = t.rstrip('~')
        name, d = (t.split('/') + [''])[:2]
        out.append((name, float(d) if d else 1.0, tie))
    return out


def sixteenths(q):
    n = int(round(q * 4)); assert abs(n - q * 4) < 1e-6, q; return n


def parse_sop(tok):
    m = re.match(r'^([A-Ga-gr][b#]?\d?)(?:/([\d.]+))?(~)?(\^)?(?::(.*))?$', tok)
    assert m, tok
    name, d, tie, ferm, syl = m.groups()
    return dict(name=name, q=float(d) if d else 1.0, tie=bool(tie), ferm=bool(ferm), syl=syl)


def esc(s): return s.replace('&', '&amp;').replace('<', '&lt;')


def load(spec_path):
    g = {'bar': bar}
    exec(open(spec_path, encoding='utf8').read(), g)
    return g


def melody_xml(g, parent_head):
    sig = g['KEY']; alt, kind = M.key_alters(sig)
    cnt, unit = g['METER']
    out = ['<?xml version="1.0" encoding="UTF-8"?>\n<mei xmlns="http://www.music-encoding.org/ns/mei" meiversion="5.0">\n', parent_head,
           '<music><body><mdiv><score>\n<scoreDef key.sig="%s" meter.count="%d" meter.unit="%d" midi.bpm="%d"><staffGrp symbol="brace" bar.thru="true"><staffDef n="1" lines="5" clef.shape="G" clef.line="2"/><staffDef n="2" lines="5" clef.shape="F" clef.line="4"/></staffGrp></scoreDef>\n<section>\n'
           % (sig, cnt, unit, g['BPM'])]
    nid = 0; ferms = False; first_syl = True
    pending_tie = False   # a tie may cross a bar line
    for bi, btxt in enumerate(g['S']):
        toks = [parse_sop(t) for t in btxt.split()]
        total = sum(t['q'] for t in toks)
        meas = '<measure n="%d"%s><staff n="1"><layer n="1">\n' % (bi + 1, ' metcon="false"' if bi < len(g['S']) - 1 and total < cnt * 4 / unit - 1e-6 else '')
        stacc = {}; fe = []
        bar_label = g.get('LABELS', {}).get(bi + 1)   # e.g. {17: '(C)'}: a label (chorus) on the first syllable of that bar
        for t in toks:
            n16 = sixteenths(t['q'])
            parts = M.pieces(n16, 24)
            for k, v in enumerate(parts):
                d, dots = M.DUR[v]; dd = ' dots="1"' if dots else ''
                if t['name'][0] == 'r':
                    nid += 1; meas += '<rest xml:id="r%d" dur="%d"%s/>\n' % (nid, d, dd); continue
                p = pn(t['name']); l, o, w, gg = M.spell(p, alt, kind)
                key = (l, o); sounding = {'s': 1, 'f': -1, 'n': 0}.get(w, {'s': 1, 'f': -1}.get(gg, 0))
                want = stacc.get(key, alt[l]); acc = ''
                if sounding != want: acc = ' accid="%s"' % {1: 's', -1: 'f', 0: 'n'}[sounding]; stacc[key] = sounding
                elif sounding: acc = ' accid.ges="%s"' % {1: 's', -1: 'f'}[sounding]
                first = k == 0; last = k == len(parts) - 1
                tie = ''
                cont_in = pending_tie and first; cont_out = (t['tie'] and last) or not last
                if cont_in and cont_out: tie = ' tie="m"'
                elif cont_in: tie = ' tie="t"'
                elif cont_out: tie = ' tie="i"'
                if first: pending_tie = t['tie']
                nid += 1
                body = ''
                if first and t['syl']:
                    s = t['syl']; wp = ''
                    lead, trail = s.startswith('-'), s.endswith('-')
                    txt = s.strip('-')
                    if lead and trail: wp = ' wordpos="m" con="d"'
                    elif trail: wp = ' wordpos="i" con="d"'
                    elif lead: wp = ' wordpos="t"'
                    lab = '<label>1.</label>' if first_syl else ''; first_syl = False
                    if bar_label: lab = '<label>%s</label>' % bar_label; bar_label = None
                    body = '<verse n="1">%s<syl%s>%s</syl></verse>' % (lab, wp, esc(txt))
                meas += '<note xml:id="n%d" pname="%s" oct="%d" dur="%d"%s%s%s%s' % (nid, l, o, d, dd, acc, tie, '>' + body + '</note>\n' if body else '/>\n')
                if first and t['ferm']: fe.append('<fermata startid="#n%d" place="above"/>\n' % nid)
        if fe: ferms = True
        meas += '</layer></staff>\n' + ''.join(fe) + '</measure>\n'
        out.append(meas)
    pb = re.search(r'<back>.*?</back>', open(os.path.join(SHEETS, g['HYMN'] + '.mei'), encoding='utf8').read(), re.S) if os.path.exists(os.path.join(SHEETS, g['HYMN'] + '.mei')) else None
    out.append('</section></score></mdiv></body>\n' + (pb.group(0) + '\n' if pb else '') + '</music></mei>\n')
    return ''.join(out), ferms


def parent_head(hymn, ferms):
    x = open(os.path.join(SHEETS, hymn + '.mei'), encoding='utf8').read()
    h = re.search(r'<meiHead>.*?</meiHead>', x, re.S).group(0)
    h = h.replace('</pubStmt>', '<identifier type="parts">SATB</identifier></pubStmt>', 1) if 'type="parts"' not in h else h
    if ferms and 'requiredFermata' not in h: h = h.replace('<identifier type="source">', '<identifier type="requiredFermata">true</identifier><identifier type="source">', 1)
    if 'type="hands"' not in h: h = h.replace('<identifier type="parts">', '<identifier type="hands">dynamic/chorale/half rh=1:beat</identifier><identifier type="parts">', 1)
    return h + '\n'


def add_voices(x, g):
    sig = re.search(r'key\.sig="([^"]*)"', x).group(1)
    alt, kind = M.key_alters(sig)
    bars = A.sheet_bars(x, alt); balts = A.bar_alts(x, alt)
    ALTO, TENOR, BASS = g['A'], g['T'], g['B']
    assert len(bars) == len(ALTO) == len(TENOR) == len(BASS), ('bars', len(bars), len(ALTO), len(TENOR), len(BASS))
    vs = {'A': [], 'T': [], 'B': []}
    for bi, (b0, blen, notes) in enumerate(bars):
        for v, tab in (('A', ALTO), ('T', TENOR), ('B', BASS)):
            t = b0
            for name, d, tie in tab[bi]:
                n16 = sixteenths(d)
                if name[0] != 'r': vs[v].append((t, n16, pn(name)))
                t += n16
            assert t - b0 == blen, (g['SHEET'], 'bar', bi + 1, v, 'has', (t - b0) / 4, 'quarters, melody', blen / 4)
    # ties (2026-12-07): where the soprano is tied to the next note, an inner voice that holds the same pitch across that point is tied too
    # (the printed page ties all the voices; the spec only marks the soprano's tie)
    tie_at = set()
    for bi, (b0, blen, notes) in enumerate(bars):
        t = b0
        for tok in g['S'][bi].split():
            sp = parse_sop(tok); t += sixteenths(sp['q'])
            if sp['tie'] and t == b0 + blen: tie_at.add(t)   # only ties over a bar line (a split quarter in the soprano is not a tie on the page)
    for v in vs:
        seq = sorted(vs[v]); merged = []
        for n in seq:
            if merged and n[0] in tie_at and merged[-1][0] + merged[-1][1] == n[0] and merged[-1][2] == n[2]:
                merged[-1] = (merged[-1][0], merged[-1][1] + n[1], n[2])
            else: merged.append(n)
        vs[v] = merged
    ids = [100]; ms = list(re.finditer(r'<measure\b.*?</measure>', x, re.S)); out = []; last = 0
    unit = int(re.search(r'meter\.unit="(\d+)"', x).group(1))
    for bi, mm in enumerate(ms):
        m = mm.group(0); b = bars[bi]; acc1, acc2 = {}, {}
        al = A.layer_xml(b, vs['A'], balts[bi], kind, ids, acc1)
        te = A.layer_xml(b, vs['T'], balts[bi], kind, ids, acc2)
        ba = A.layer_xml(b, vs['B'], balts[bi], kind, ids, dict())
        m = re.sub(r'(<staff n="1">.*?</layer>)', lambda gg: gg.group(1) + '\n<layer n="2">' + al + '</layer>', m, count=1, flags=re.S)
        m = m.replace('</staff>', '</staff>\n<staff n="2"><layer n="1">' + te + '</layer><layer n="2">' + ba + '</layer></staff>', 1)
        for sv, sbar, sa, sb in g.get('SLURS', []):   # slur of an alto note pair (2026-12-10): ('A', bar, from beat, to beat), beats counted from 1
            if sv != 'A' or sbar != bi + 1: continue
            nts = sorted(n for n in vs['A'] if b[0] <= n[0] < b[0] + b[1]); ids_a = re.findall(r'<note xml:id="([^"]+)"', al)
            ia = [k for k, n in enumerate(nts) if n[0] == b[0] + int(round((sa - 1) * 4))]; ib = [k for k, n in enumerate(nts) if n[0] == b[0] + int(round((sb - 1) * 4))]
            assert ia and ib and len(ids_a) == len(nts), ('slur', sbar, sa, sb)
            m = m.replace('</measure>', '<slur staff="1" startid="#%s" endid="#%s"/>\n</measure>' % (ids_a[ia[0]], ids_a[ib[0]]), 1)
        out.append(x[last:mm.start()]); out.append(m); last = mm.end()
    out.append(x[last:])
    return ''.join(out), bars, kind


def fifths_of(sig):
    m = re.match(r'(\d+)([sf]?)', sig); return int(m.group(1)) * (-1 if m.group(2) == 'f' else 1)


def chord_text(rows):
    return '; '.join('%d: %s' % (i + 1, ', '.join('%g %s' % tc for tc in r)) for i, r in enumerate(rows))


def parse_fix(txt):
    return [(float(a), c) for a, c in (p.strip().split(' ', 1) for p in txt.split(',') if p.strip())]


def medium_of(rows, ts_per_bar, unit):
    """our own Medium chords from the Original ones: the same changes at the same places, minus the busy ones.
    Rules (2026-12-07): the dominant seventh stays only on the last chord change before a bar line's tonic (the cadence), a seventh
    elsewhere becomes the plain triad; a chord that is only the inversion of the chord before it (same root, other bass: a passing
    bass) is left out; at most two chord changes per bar of 4/4 and 3/4 (one in 2/4); the first chord of the bar is kept."""
    out = []
    for bi, r in enumerate(rows):
        r = list(r)
        # sevenths: keep only on the last change of the piece's phrase ends (bar before a tonic): approximated by keeping it on the
        # last chord of the bar when the next bar starts with another root
        nxt = rows[bi + 1][0][1] if bi + 1 < len(rows) and rows[bi + 1] else None
        res = []
        for k, (t, c) in enumerate(r):
            root = re.match(r'[A-G][♭♯]?', c).group(0); rest = c[len(root):]
            base, _, slash = rest.partition('/')
            seventh = base in ('7', 'm7', '7sus4')
            if seventh and not (k == len(r) - 1 and nxt is not None):
                base = {'7': '', 'm7': 'm'}.get(base, base)
            res.append((t, root + base + ('/' + slash if slash else '')))
        # drop a change that keeps the root and only moves the bass (a passing inversion) unless it is the bar's first
        ded = []
        for t, c in res:
            root = re.match(r'[A-G][♭♯]?', c).group(0)
            if ded:
                pr = re.match(r'[A-G][♭♯]?', ded[-1][1]).group(0)
                pq = ded[-1][1][len(pr):].partition('/')[0]; cq = c[len(root):].partition('/')[0]
                if pr == root and pq == cq: continue
            ded.append((t, c))
        out.append(ded)
    return out


def put_harms(x, rows, typ):
    ms = list(re.finditer(r'<measure\b.*?</measure>', x, re.S)); out = []; last = 0
    for bi, mm in enumerate(ms):
        m = mm.group(0)
        hs = ''.join('<harm%s staff="1" tstamp="%g" place="above">%s</harm>\n' % (' type="medium"' if typ else '', t, c) for t, c in rows[bi])
        m = m.replace('</measure>', hs + '</measure>')
        out.append(x[last:mm.start()]); out.append(m); last = mm.end()
    out.append(x[last:])
    return ''.join(out)


def build(spec, write):
    g = load(spec)
    ferm_probe = any('^' in t for b in g['S'] for t in b.split())
    head = parent_head(g['HYMN'], ferm_probe)
    skel, ferms = melody_xml(g, head)
    if 'A' not in g:   # melody only: the skeleton the page reader (pages/read_page.py <SHEET> <png>) needs to read the other voices
        if write: open(os.path.join(SHEETS, g['SHEET'] + '.mei'), 'w', encoding='utf8').write(skel); print('wrote skeleton', g['SHEET'])
        return skel
    x, bars, kind = add_voices(skel, g)
    sig = g['KEY']; unit = g['METER'][1]
    draft_txt, rows_full = PA.draft(x, fifths_of(sig))
    # PA.draft works on tstamps in the meter's unit already: parse the line back
    orig = []
    for part in draft_txt.split(';'):
        b, rest = part.strip().split(':', 1)
        orig.append(parse_fix(rest) if rest.strip() else [])
    for b, txt in g.get('ORIGINAL', {}).items(): orig[b - 1] = parse_fix(txt)
    med = medium_of([[(t, c) for t, c in r] for r in orig], None, unit)
    for b, txt in g.get('MEDIUM', {}).items(): med[b - 1] = parse_fix(txt)
    x = put_harms(x, orig, False); x = put_harms(x, med, True)
    n_orig = sum(len(r) for r in orig); n_med = sum(len(r) for r in med)
    print(g['SHEET'], 'bars', len(bars), 'chords: Original', n_orig, 'Medium', n_med)
    print(' orig:', chord_text(orig)); print(' med: ', chord_text(med))
    if write: open(os.path.join(SHEETS, g['SHEET'] + '.mei'), 'w', encoding='utf8').write(x); print('wrote', g['SHEET'])
    return x


if __name__ == '__main__':
    build(sys.argv[1], '--write' in sys.argv)
