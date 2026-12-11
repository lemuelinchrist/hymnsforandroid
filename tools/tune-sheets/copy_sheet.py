#!/usr/bin/env python3
"""Builds a printed-tune sheet that SHARES its music with an existing four-part sheet, with other words (2026-12-07).
Used for E501 / E1403, whose printed tune "O Glorious Christ" is the music of E554 (same notes, chords and Medium chords): the notes and chords of
sheetMei/<FROM>.mei are copied, the title block is taken from sheetMei/<HYMN>.mei and the soprano syllables are replaced by TOKENS (one per soprano
note in order: 'glo-' starts a word, '-ri-' middle, '-ous' ends, 'Sav' a whole word, None = no syllable (melisma)).
Spec: HYMN, SHEET, NAME, TUNE, FROM, TOKENS, LABELS = {token index: label text}, optional FERM (fermata length factor, default the parent's), optional NOBACK (no verses below the staff: the hymn's own sheet has them in another language).
usage: python3 tools/tune-sheets/copy_sheet.py <spec.py> [--write]"""
import os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
SH = os.path.join(ROOT, 'app/src/main/assets/sheetMei')
g = {'bar': lambda *a: None}; exec(open(sys.argv[1], encoding='utf8').read(), g)
x = open(os.path.join(SH, g['FROM'] + '.mei'), encoding='utf8').read()
par = open(os.path.join(SH, g['HYMN'] + '.mei'), encoding='utf8').read()
head = re.search(r'<meiHead>.*?</meiHead>', par, re.S).group(0)
old = re.search(r'<meiHead>.*?</meiHead>', x, re.S).group(0)
extra = ''.join(re.findall(r'<identifier type="(?:requiredFermata|parts)">.*?</identifier>', old))
if g.get('FERM'): extra = re.sub(r'(<identifier type="requiredFermata">)[^<]*', r'\g<1>%s' % g['FERM'], extra)   # FERM: how many times its written length the fermata note lasts
head = head.replace('</pubStmt>', '<identifier type="source">Hymns For Android</identifier>' + extra + '</pubStmt>', 1) if 'type="source"' not in head else head
x = x.replace(old, head, 1)
# the verses below the staff are this hymn's own (the parent's <back>), not the donor sheet's
pb = re.search(r'<back>.*?</back>', par, re.S); x = re.sub(r'<back>.*?</back>\n?', '', x, flags=re.S)
if pb and not g.get('NOBACK'): x = x.replace('</body>', '</body>\n' + pb.group(0), 1)
toks = g['TOKENS']; labels = g.get('LABELS', {}); k = [0]
def esc(s): return s.replace('&', '&amp;').replace('<', '&lt;')
def fix_note(m):
    n = m.group(0)
    n = re.sub(r'<verse n="1">.*?</verse>', '', n, flags=re.S)
    i = k[0]; k[0] += 1
    t = toks[i]
    open_tag = re.match(r'<note\b[^>]*?(?=/?>)', n).group(0)
    if t is None: return open_tag + '/>'
    lead, trail = t.startswith('-'), t.endswith('-')
    wp = ' wordpos="m" con="d"' if lead and trail else ' wordpos="i" con="d"' if trail else ' wordpos="t"' if lead else ''
    lab = '<label>%s</label>' % labels[i] if i in labels else ''
    return open_tag + '>\n<verse n="1">%s<syl%s>%s</syl></verse></note>' % (lab, wp, esc(t.strip('-')))
def fix_layer(m):
    return re.sub(r'<note\b[^>]*?(?:/>|>.*?</note>)', fix_note, m.group(0), flags=re.S)
# soprano = staff 1 layer 1 of every measure (the first layer of the first staff)
x = re.sub(r'(?<=<staff n="1">)\s*<layer n="1">.*?</layer>', fix_layer, x, flags=re.S)
assert k[0] == len(toks), ('soprano notes', k[0], 'tokens', len(toks))
if '--write' in sys.argv:
    open(os.path.join(SH, g['SHEET'] + '.mei'), 'w', encoding='utf8').write(x); print('wrote', g['SHEET'], k[0], 'soprano notes')
else: print('ok', k[0])
