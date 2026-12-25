#!/usr/bin/env python3
"""Did a batch change what the sheets sound like? Compares every NS, CH, and BF sheet with the same sheet in an earlier version (git).

  python3 tools/ns-polish/check_sound.py [--base v5.16] [NS3 CH111 BF12 ...]  (base: HEAD unless given)

Run it after any tool that writes many sheets again (clean_notes, apply, adopt_classic_satb). A notation cleanup must leave all of
this alone:
  tempo    midi.bpm of the score (without it a sheet plays at the default 110)
  key, time
  melody   the notes as they sound: start, length and pitch, with tied notes as one (a tie turned into a slur strikes the note again)
  words    the syllables of each verse, on the same sounding note
  slurs    from and to the same sounding notes
  flips    a bar that goes from major to minor on one root (or back) in the base still does (Medium chords, one-staff sheets)
For a sheet that got four voices since the base (its notes are the classic tune's): the words of verse 1, each on its beat
(adopt_classic_satb.word_drift); its key, time and tempo are only listed. Exit code 1 when anything else than those differs.
"""
import collections
import io
import os
import re
import subprocess
import sys
import tarfile
import xml.etree.ElementTree as ET
from fractions import Fraction as F

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import adopt_classic_satb as satb  # noqa: E402
from ns_music import parse_chord  # noqa: E402

X, ID = satb.X, satb.ID
REL = 'app/src/main/assets/sheetMei'


def base_sheets(rev):
    r = subprocess.run(['git', 'archive', rev, '--', REL], capture_output=True, cwd=satb.ROOT, check=True)
    with tarfile.open(fileobj=io.BytesIO(r.stdout), mode='r:') as tf:
        return {os.path.basename(m.name)[:-4]: tf.extractfile(m).read().decode('utf8') for m in tf.getmembers()
                if re.match(r'(?:NS|CH|BF)\d.*\.mei$', os.path.basename(m.name))}


def sound(xml):
    """(facts, notes [(start, length, pitch, words)], slurs) of the first voice, tied notes as one."""
    root = ET.fromstring(xml)
    sd = root.find('.//' + X + 'scoreDef')
    facts = {'tempo': sd.get('midi.bpm'), 'key': sd.get('key.sig'), 'time': (sd.get('meter.count'), sd.get('meter.unit'))}
    notes, by, t = [], {}, F(0)
    for m in root.iter(X + 'measure'):
        pos = F(0)

        def walk(e, scale):
            nonlocal pos
            for c in e:
                g = c.tag[len(X):]
                if g == 'tuplet':
                    walk(c, scale * F(int(c.get('numbase')), int(c.get('num'))))
                elif g == 'beam':
                    walk(c, scale)
                elif g in ('note', 'rest', 'space') and not c.get('grace'):
                    ln = F(1, int(c.get('dur'))) * (2 - F(1, 2 ** int(c.get('dots', '0')))) * scale
                    if g == 'note':
                        words = [(v.get('n'), ''.join(''.join(s.itertext()) for s in v.findall(X + 'syl'))) for v in c.findall(X + 'verse')]
                        n = {'id': c.get(ID), 't': t + pos, 'len': ln, 'p': c.get('pname') + c.get('oct'), 'w': words}
                        notes.append(n)
                        by[n['id']] = n
                    pos += ln

        staff = next((s for s in m.findall(X + 'staff') if s.get('n', '1') == '1'), None)
        if staff is not None:
            walk(staff.find(X + 'layer'), F(1))
        t += pos
    nxt = {y.get('startid')[1:]: y.get('endid')[1:] for y in root.iter(X + 'tie')}
    nxt = {a: b for a, b in nxt.items() if a in by and b in by}
    held, out, owner = set(nxt.values()), [], {}
    for n in notes:
        if n['id'] in held:
            continue
        k, ln, words = n['id'], n['len'], list(n['w'])
        owner[k] = n['t']
        while k in nxt:
            k = nxt[k]
            ln += by[k]['len']
            words += by[k]['w']
            owner[k] = n['t']
        out.append((n['t'], ln, n['p'], tuple(sorted(w for w in words if w[1].strip('\u2800 _')))))
    slurs = {(owner.get((s.get('startid') or '#')[1:]), owner.get((s.get('endid') or '#')[1:])) for s in root.iter(X + 'slur')}
    return facts, out, {s for s in slurs if None not in s and s[0] != s[1]}


def flips(xml):
    """{(bar, first chord's root and mode, the next one's)} where a bar changes mode on one root."""
    found = {}
    for i, m in enumerate(re.findall(r'<measure\b.*?</measure>', xml, re.S), 1):
        cs = sorted((float((re.search(r'tstamp="([\d.]+)"', a) or [0, '1'])[1]), t) for a, t in re.findall(r'<harm\b([^>]*)>([^<]*)</harm>', m)
                    if 'type=' not in a)
        ms = [(c.root, c.qual.startswith(('m', '°', 'dim')) and not c.qual.startswith('maj')) for c in (parse_chord(t) for _, t in cs) if c]
        found[i] = (ms, [(a, b) for a, b in zip(ms, ms[1:]) if a[0] == b[0] and a[1] != b[1]])
    return found


def main():
    args = sys.argv[1:]
    base = args.pop(args.index('--base') + 1) if '--base' in args else 'HEAD'
    only = {a for a in args if not a.startswith('-')}
    was = base_sheets(base)
    bad, info, n = collections.defaultdict(list), collections.defaultdict(list), 0
    for hid, old in sorted(was.items()):
        path = os.path.join(satb.MEI_DIR, hid + '.mei')
        if (only and hid not in only) or not os.path.exists(path):
            continue
        new = open(path, encoding='utf8').read()
        if new == old:
            continue
        n += 1
        voiced = [bool(re.search(r'<staff n="2"', s)) for s in (old, new)]
        (fa, na, sa), (fb, nb, sb) = sound(old), sound(new)
        adopted = voiced == [False, True]
        for k in fa:
            if fa[k] != fb[k]:
                (info if adopted and fb[k] else bad)[k].append((hid, fa[k], fb[k]))
        if adopted:
            drift = satb.word_drift(new, old)
            if drift:
                bad['words'].append((hid, drift[:4]))
            continue
        if [x[:3] for x in na] != [x[:3] for x in nb]:
            bad['melody'].append((hid, len(na), len(nb)))
        elif [x[3] for x in na] != [x[3] for x in nb]:
            bad['words'].append(hid)
        elif sa != sb:
            bad['slurs'].append((hid, len(sa), len(sb)))
        if not any(voiced):
            x, y = flips(old), flips(new)
            lost = [b for b in x if any(p[0] not in y.get(b, ([], []))[0] or p[1] not in y[b][0] for p in x[b][1])]
            if lost:
                bad['flips'].append((hid, lost))
        b_old = re.search(r'<back>.*?</back>', old, re.S)
        b_new = re.search(r'<back>.*?</back>', new, re.S)
        if b_old and (not b_new or len(b_new.group(0)) < len(b_old.group(0))):
            bad['back'].append((hid, len(b_old.group(0)), len(b_new.group(0)) if b_new else 0))
    print(f'{n} of {len(was)} sheets differ from {base}')
    for title, d in (('four voices since then (listed only)', info), ('CHANGED', bad)):
        for k, v in d.items():
            print(f'  {title}: {k}: {len(v)}: {v[:12]}{" ..." if len(v) > 12 else ""}')
    if not bad:
        print('  the sound, the words and the slurs are the same')
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    main()
