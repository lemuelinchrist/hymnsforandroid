#!/usr/bin/env python3
"""Prepare the reviewer (review_server.py, compare mode) for Medium chord work: usage, from the repo root,
    python3 tools/classicHymnsMigration/tools/medium_review.py <out dir> [--base master] [--group "label" hymn ...] ...
Writes <out dir>/diffs.tsv (bar by bar: the base's Medium, ours, the Original) and <out dir>/order.tsv (hymn, group): the hymns
of each --group in that order first, then every other hymn whose Medium differs from the base, under "Other changes".
See medium/README.md, "How to work on Medium"."""
import os, re, subprocess, sys

D = 'app/src/main/assets/sheetMei'


def bars(x, medium):
    out = []
    for m in re.finditer(r'<measure\b.*?</measure>', x, re.S):
        hs = [(float(re.search(r'tstamp="([\d.]+)"', a).group(1)), t.strip()) for a, t in re.findall(r'<harm([^>]*)>([^<]*)</harm>', m.group(0))
              if ('type="medium"' in a) == medium]
        out.append(', '.join('%g %s' % z for z in sorted(hs)) or '(holds)')
    return out


def main():
    a = sys.argv[1:]
    if not a: sys.exit(__doc__)
    out = a.pop(0); base = 'master'; groups = []
    while a:
        x = a.pop(0)
        if x == '--base': base = a.pop(0)
        elif x == '--group': groups.append((a.pop(0), []))
        elif groups: groups[-1][1].append(x)
        else: groups.append(('To review', [x]))
    os.makedirs(out, exist_ok=True)
    ids = sorted((f[:-4] for f in os.listdir(D) if f.startswith('E') and f.endswith('.mei')), key=lambda h: (int(re.sub(r'\D', '', h.split('_')[0]) or 0), h))
    rows = []; changed = []
    for h in ids:
        new = open(f'{D}/{h}.mei', encoding='utf8').read()
        old = subprocess.run(['git', 'show', f'{base}:{D}/{h}.mei'], capture_output=True, text=True).stdout
        ob, nb, orig, oorig = bars(old, True), bars(new, True), bars(new, False), bars(old, False)
        diff = False
        for i, n in enumerate(nb):
            o = ob[i] if i < len(ob) else '(holds)'; oo = orig[i] if i < len(orig) else ''
            more = i < len(oorig) and oorig[i] != oo
            if o != n or more:
                diff = True
                rows.append(f'{h}\t{i + 1}\t–\t{o}\t{n}   [Original: {oo}{" (more chords)" if more else ""}]')
        if diff: changed.append(h)
    with open(os.path.join(out, 'diffs.tsv'), 'w', encoding='utf8') as f:
        f.write('hymn\tbar\tbeat\tbefore\tafter\n' + '\n'.join(rows) + '\n')
    seen = set(); order = []
    for label, hs in groups:
        for h in hs:
            if h not in seen: seen.add(h); order.append((h, label))
    order += [(h, 'Other changes') for h in changed if h not in seen]
    with open(os.path.join(out, 'order.tsv'), 'w', encoding='utf8') as f:
        f.write(''.join(f'{h}\t{g}\n' for h, g in order))
    print(f'{len(changed)} hymns differ from {base}; {len(order)} in the review list; {out}/diffs.tsv, {out}/order.tsv')


if __name__ == '__main__':
    main()
