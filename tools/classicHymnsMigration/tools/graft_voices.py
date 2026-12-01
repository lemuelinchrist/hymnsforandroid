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
    return fix_naturals.fix(respell(x, ours))[0]


ACC = {'s': 1, 'f': -1, 'n': 0, 'ss': 2, 'x': 2, 'ff': -2}
NAME = {1: 's', -1: 'f', 0: 'n', 2: 'ss', -2: 'ff'}


def keys_by_bar(x):
    """the key signature in force in each bar: the first scoreDef's, changed by a <scoreDef key.sig=".."/> between bars"""
    out = []; cur = re.search(r'key\.sig="([^"]*)"', re.search(r'<scoreDef\b[^>]*>', x).group(0))
    cur = cur.group(1) if cur else '0'; pos = 0
    for mm in MEAS.finditer(x):
        for k in re.findall(r'<scoreDef\b[^>]*key\.sig="([^"]*)"', x[pos:mm.start()])[(1 if pos == 0 else 0):]: cur = k
        out.append(cur); pos = mm.end()
    return out


def respell(x, ours):
    """2026-12-01 (E323): where the hymnal.net sheet changes key and our voiced sheet does not (or the other way), the alto, tenor and
    bass copied from ours were written for ours' key: in those bars each of their notes keeps its sound and gets the accidental the
    hymnal.net key needs (the player and the reader carry a written accidental through the bar over every layer of a staff)"""
    kx, ko = keys_by_bar(x), keys_by_bar(ours)
    if kx == ko: return x
    out = []; last = 0
    for i, mm in enumerate(MEAS.finditer(x)):
        if kx[i] == ko[i]: continue
        ax, _ = fix_naturals.M.key_alters(kx[i]); ao, _ = fix_naturals.M.key_alters(ko[i]); m = mm.group(0)
        def staff(st):
            seg = st.group(0); state = {}
            def lay(ly):
                if 'n="1"' in ly.group(0)[:20] and 'staff n="1"' in seg[:20]:   # the hymnal.net melody: kept, its accidentals count
                    for a in re.findall(r'<note\b[^>]*>', ly.group(0)):
                        d = dict(re.findall(r'([\w.:]+)="([^"]*)"', a))
                        if 'accid' in d and 'pname' in d: state[(d['pname'], d['oct'])] = ACC[d['accid']]
                    return ly.group(0)
                own = {}   # ours' reading of the layer
                def note(t):
                    d = dict(re.findall(r'([\w.:]+)="([^"]*)"', t.group(0)))
                    if 'pname' not in d: return t.group(0)
                    k = (d['pname'], d['oct'])
                    if 'accid' in d: own[k] = ACC[d['accid']]; a = own[k]
                    elif k in own: a = own[k]
                    elif 'accid.ges' in d: a = ACC[d['accid.ges']]
                    else: a = ao[d['pname']]
                    tag = re.sub(r'\s(?:accid|accid\.ges)="[^"]*"', '', t.group(0))
                    if a == state.get(k, ax[d['pname']]):   # carried through the bar: the sound stays explicit (fix_naturals reads it)
                        return tag if a == ax[d['pname']] else tag.replace('<note ', '<note accid.ges="%s" ' % NAME[a], 1)
                    state[k] = a
                    return tag.replace('<note ', '<note accid="%s" ' % NAME[a], 1)
                return re.sub(r'<note\b[^>]*>', note, ly.group(0))
            return re.sub(r'<layer\b[^>]*>.*?</layer>', lay, seg, flags=re.S)
        new = re.sub(r'<staff\b[^>]*>.*?</staff>', staff, m, flags=re.S)
        out.append(x[last:mm.start()]); out.append(new); last = mm.end()
    out.append(x[last:])
    return ''.join(out)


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
