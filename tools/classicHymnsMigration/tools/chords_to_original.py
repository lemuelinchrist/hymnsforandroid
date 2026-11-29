#!/usr/bin/env python3
"""A voiced sheet has one set of chords again (2026-11-29, the levels redesign in LESSONS.md section 9): Original, the chords of the notes.
Where the Medium chords were polished by hand (<harm type="medium">) they become the Original chords and the chords named from the voices
go; elsewhere the chords named from the voices stay and the converter's (type="medium-auto") go. Medium and Easy are worked out from the
Original chords by the viewer (tools/web/src/simplify.js).

usage: python3 tools/chords_to_original.py [--write]   (all voiced sheets; prints the numbers)"""
import os, re, sys
ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..'))
SHEETS = os.path.join(ROOT, 'app/src/main/assets/sheetMei')
HARM = re.compile(r'[ \t]*<harm\b([^>]*)>[^<]*</harm>\n?')
hand = auto = 0
for f in sorted(os.listdir(SHEETS)):
    if not f.endswith('.mei'): continue
    p = os.path.join(SHEETS, f); x = open(p, encoding='utf8').read()
    if 'type="parts"' not in x: continue
    if 'type="medium"' in x:
        x = HARM.sub(lambda m: '' if 'type=' not in m.group(1) else m.group(0), x)
        x = x.replace('<harm type="medium"', '<harm'); hand += 1
    elif 'type="medium-auto"' in x:
        x = HARM.sub(lambda m: '' if 'type="medium-auto"' in m.group(1) else m.group(0), x); auto += 1
    else: continue
    if '--write' in sys.argv: open(p, 'w', encoding='utf8').write(x)
print('hand-made chords now Original: %d sheets; converter chords dropped: %d sheets%s' % (hand, auto, ' (written)' if '--write' in sys.argv else ''))
