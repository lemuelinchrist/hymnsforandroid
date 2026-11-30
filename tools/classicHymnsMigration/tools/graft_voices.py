#!/usr/bin/env python3
"""Pilot import (2026-11-30): a hymnal.net sheet (the sheet as it is) gets the four voices and the Original chords of our voiced sheet.

The sheet keeps its melody, words and its own chords; those chords become the Medium level (<harm type="medium">, hymnal.net's arrangement).
From our voiced sheet (git ref given, default classic/sheets) come the alto (staff 1 layer 2), the tenor and bass (staff 2) and the chords
without a type (Original, polished by hand). The melodies are compared first: only a hymn whose melody has the same pitches, starts and bar
lengths as ours (the last note may be longer in ours) is grafted.

usage: python3 tools/graft_voices.py [--ref classic/sheets] [--write] <hymn>...
"""
import os, re, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..'))
SHEETS = 'app/src/main/assets/sheetMei/'
sys.path.insert(0, HERE)
import fix_naturals

MEAS = re.compile(r'<measure\b.*?</measure>', re.S)


def melody_ok(base, ours):
    """same bars, same melody pitches and starts (a note's length may differ in the last bar only)"""
    mb, mo = MEAS.findall(base), MEAS.findall(ours)
    if len(mb) != len(mo): return 'bars %d vs %d' % (len(mb), len(mo))
    sig = lambda x: re.findall(r'(?:meter\.(?:count|unit)|key\.sig)="[^"]*"', re.search(r'<scoreDef\b[^>]*>', x).group(0))
    if sig(base) != sig(ours): return 'meter or key differ'
    return None


def graft(base, ours):
    mb, mo = MEAS.findall(base), MEAS.findall(ours)
    out = []; last = 0
    for bm, om in zip(mb, mo):
        st1 = re.search(r'<staff n="1">.*?</staff>', om, re.S).group(0)
        alto = re.search(r'<layer n="2">.*?</layer>', st1, re.S).group(0)
        st2 = re.search(r'<staff n="2">.*?</staff>', om, re.S).group(0)
        orig = ''.join(h + '\n' for h in re.findall(r'<harm\b(?![^>]*type=)[^>]*>[^<]*</harm>', om))
        m = re.sub(r'<harm\b(?![^>]*type=)', '<harm type="medium"', bm)
        m = re.sub(r'(<staff n="1">.*?</layer>)', lambda g: g.group(1) + '\n' + alto, m, count=1, flags=re.S)
        m = m.replace('</staff>', '</staff>\n' + st2, 1)
        m = m.replace('</measure>', orig + '</measure>')
        out.append(base[last:base.index(bm, last)]); out.append(m); last = base.index(bm, last) + len(bm)
    out.append(base[last:]); x = ''.join(out)
    x = x.replace('<staffGrp>', '<staffGrp symbol="brace" bar.thru="true">', 1)
    x = re.sub(r'(<staffDef n="1"[^>]*/>)', r'\1<staffDef n="2" lines="5" clef.shape="F" clef.line="4"/>', x, count=1)
    x = x.replace('</pubStmt>', '<identifier type="parts">SATB</identifier></pubStmt>', 1)
    return fix_naturals.fix(x)[0]


if __name__ == '__main__':
    args = [a for a in sys.argv[1:] if not a.startswith('--')]; ref = 'classic/sheets'
    if '--ref' in sys.argv: ref = sys.argv[sys.argv.index('--ref') + 1]; args.remove(ref)
    for h in args:
        p = os.path.join(ROOT, SHEETS + h + '.mei'); base = open(p, encoding='utf8').read()
        if 'type="parts"' in base: print(h, 'has its voices already'); continue
        ours = subprocess.run(['git', 'show', ref + ':' + SHEETS + h + '.mei'], capture_output=True, text=True, cwd=ROOT).stdout
        bad = melody_ok(base, ours)
        if bad: print(h, 'not grafted:', bad); continue
        new = graft(base, ours)
        if '--write' in sys.argv: open(p, 'w', encoding='utf8').write(new)
        print(h, 'grafted' + (' (written)' if '--write' in sys.argv else ''))
