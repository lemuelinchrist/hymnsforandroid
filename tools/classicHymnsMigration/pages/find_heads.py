#!/usr/bin/env python3
"""Finds the filled noteheads on a photo of a printed hymn page and names their pitch (2026-12-02, made for E66).

The page must be flat and straight (the Hymnal Page Scanner's output). Staff lines are found near each head (the page may curve a
little), the heads by opening the dark pixels with a 9x9 square (lines, stems, beams and slurs go). Two heads that touch (a third in
one voice pair) are read as one tall blob: its upper and lower ends name two pitches, and the lower one can be a step off: look at
those, and at the half notes (hollow heads are not found), in a zoom. Pitches are named in a key with four flats (A-flat major);
the flats of the key are written into the names (Bb, Eb, Ab, Db). Accidentals in the bar are not read.

usage: python3 pages/find_heads.py <page.png> <top:name,...>   e.g. 316:T1,562:B1,730:T2,976:B2
  prints per staff: x:pitch | x:pitch/pitch (heads under one x, top to bottom as found)
"""
import sys, numpy as np
from PIL import Image, ImageFilter
from collections import deque
P=sys.argv[1]
# the staves: the y of each staff's top line near the left and a name (T = treble, B = bass), e.g. 316:T1,562:B1
TOPS=[(int(a.split(':')[0]),a.split(':')[1]) for a in sys.argv[2].split(',')]
I=np.array(Image.open(P).convert('L')); H,W=I.shape; d=(I<128)
cs=np.cumsum(np.pad(d.astype(np.int32),((0,0),(21,21))),axis=1); line=(cs[:,41:41+W]-cs[:,0:W])>=41
def staff_lines(top,x):
    for half in (60,120,200,300):
        x0=max(0,x-half); x1=min(W,x+half)
        prof=line[top-25:top+95,x0:x1].mean(1)
        rows=np.nonzero(prof>0.25)[0]
        g=[]
        for y in rows:
            if g and y-g[-1][-1]<=2: g[-1].append(y)
            else: g.append([y])
        c=[top-25+sum(k)/len(k) for k in g]
        for i in range(len(c)-4):
            s=c[i:i+5]; sp=(s[4]-s[0])/4
            if 14<sp<20 and all(abs((s[j+1]-s[j])-sp)<3 for j in range(4)): return s
    return None
m=Image.fromarray((d*255).astype(np.uint8)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MaxFilter(9)); o=np.array(m)>128
seen=np.zeros_like(o); comps=[]
for y0,x0 in zip(*np.nonzero(o)):
    if seen[y0,x0]: continue
    q=deque([(y0,x0)]); seen[y0,x0]=1; pts=[]
    while q:
        y,x=q.popleft(); pts.append((y,x))
        for dy,dx in ((1,0),(-1,0),(0,1),(0,-1)):
            yy,xx=y+dy,x+dx
            if 0<=yy<H and 0<=xx<W and o[yy,xx] and not seen[yy,xx]: seen[yy,xx]=1; q.append((yy,xx))
    a=np.array(pts); comps.append((a[:,1].mean(),a[:,0].min(),a[:,0].max(),np.ptp(a[:,1])+1,len(pts)))
L='CDEFGAB'; FL=set('BEAD')
def name(st,step):
    b=(2,4) if st[0]=='T' else (4,2); i=b[0]+step; l=L[i%7]; return l+('b' if l in FL else '')+str(b[1]+i//7)
res={}
for cx,y0,y1,w,n in sorted(comps):
    if not (16<=w<=45 and 9<=y1-y0+1<=60): continue
    cy=(y0+y1)/2
    top,st=min(TOPS,key=lambda t:abs(t[0]+33-cy))
    if abs(top+33-cy)>110: continue
    s=staff_lines(top,int(cx))
    if not s: res.setdefault(st,[]).append((round(cx),'?%d-%d'%(y0,y1))); continue
    sp=(s[4]-s[0])/4; hh=y1-y0+1
    if hh<=24: names=[name(st,round((s[4]-cy)/(sp/2)))]
    else:  # stacked heads: top head centre y0+9, bottom y1-9
        a=round((s[4]-(y0+9))/(sp/2)); b=round((s[4]-(y1-9))/(sp/2)); names=[name(st,a),name(st,b)]+(['+?'] if hh>40 else [])
    res.setdefault(st,[]).append((round(cx),'/'.join(names)))
for _,st in TOPS:
    v=res.get(st,[]); cl=[]
    for x,nm in v:
        if cl and x-cl[-1][0]<=14: cl[-1][1].append(nm)
        else: cl.append([x,[nm]])
    print(st,' | '.join('%d:%s'%(x,'/'.join(ns)) for x,ns in cl if x>120))   # (x under 120: the key signature)
