#!/usr/bin/env python3
"""Lists the staves (top and bottom line y) of a page photo: python3 tools/tune-sheets/staves.py <page.png>"""
import sys, numpy as np
from PIL import Image
D = np.array(Image.open(sys.argv[1]).convert('L')) < 128
H, W = D.shape
res = {}
for x in range(150, W - 100, 90):
    w = D[:, x - 20:x + 21]
    rows = [y for y in range(H) if w[y].mean() > 0.88]
    g = []
    for r in rows:
        if g and r - g[-1][-1] <= 2: g[-1].append(r)
        else: g.append([r])
    c = [sum(a) / len(a) for a in g]
    i = 0
    while i < len(c) - 4:
        s = c[i:i + 5]; sp = (s[4] - s[0]) / 4
        if 13 < sp < 28 and all(abs((s[k + 1] - s[k]) - sp) < 3 for k in range(4)):
            res.setdefault(round(s[0] / 40), []).append((s[0], s[4])); i += 5
        else: i += 1
for k in sorted(res):
    a = res[k]
    print('staff y %d-%d  (seen in %d columns)' % (min(t for t, b in a), max(b for t, b in a), len(a)))
