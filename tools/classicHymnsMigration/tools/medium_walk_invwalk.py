#!/usr/bin/env python3
# run from tools/classicHymnsMigration:  python3 tools/medium_walk_invwalk.py <hymn> ...  (rewrites medium/<hymn>.txt; see medium/README.md)
import sys,re
sys.path.insert(0,'tools'); import medium_view as V
MD=V.MD
FL=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']; SH=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']

def orig_at(S, x):
    count=S['count']; eff=[t for i,bb in enumerate(S['bars']) for t2,t in bb['O'] if i*count+t2-1<=x+1e-6]
    return MD['parse'](eff[-1]) if eff else None
def same_orig(S, a, e, c):
    """the Original holds this chord (root and kind) from a to e: no Original change inside"""
    count=S['count']
    o=orig_at(S,a)
    if not o or (o['pc'],o['kind'])!=(c['pc'],c['kind']): return False
    for i,bb in enumerate(S['bars']):
        for t2,t in bb['O']:
            p=i*count+t2-1
            if a+1e-6<p<e-1e-6:
                q=MD['parse'](t)
                if q and (q['pc'],q['kind'])!=(c['pc'],c['kind']): return False
    return True


def mel_at(S, x):
    count=S['count']; q=4.0/S['unit']; bi,t=divmod(x,count); bi=int(bi)
    if bi>=len(S['bars']) or not S['bars'][bi]['voices']: return None
    return MD['at'](S['bars'][bi]['voices'][0], t*q)


LET='CDEFGAB'; NATPC={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
def spell_from(root, pc):
    """the note pc spelled as the chord tone above root (a 3rd, 5th or 7th: letters 2, 4 or 6 up)"""
    r=root[0]; rpc=(NATPC[r]+{'♭':-1,'♯':1}.get(root[1:2],0))%12; iv=(pc-rpc)%12
    steps={3:2,4:2,6:4,7:4,8:4,10:6,11:6,9:5,2:1,1:1,5:3}.get(iv,2)
    L=LET[(LET.index(r)+steps)%7]; d=(pc-NATPC[L]+6)%12-6
    if abs(d)==2: return ['C','D♭','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][pc]   # no double sharp in a chord name
    return L+{-1:'♭',0:'',1:'♯'}[d]

def run(h, write=True):
    S=MD['load'](h); plan=V.medium(h); count=S['count']; n=len(S['bars'])
    names=SH if S['key'].endswith('s') else FL
    compound=S['unit']==8 and count%3==0
    half=3 if compound and count in (6,12) else (count/2 if count%2==0 else count)
    if count==3: half=None
    flat=sorted(((b-1)*count+ts-1,c) for b,r in plan.items() for ts,c in r)
    added=[]
    for k,(a,c) in enumerate(flat):
        if k+1>=len(flat): break
        e,nc=flat[k+1]; pc=MD['parse'](c); pn=MD['parse'](nc)
        if not pc or not pn or pc['kind'] not in 'Mm': continue
        if e-a < (count if count!=3 else 3) - 1e-6: continue   # held a bar or more
        if int(e//count) >= n-2: continue
        nb=pn['bass'] if pn['bass'] is not None else pn['pc']; cb=pc['bass'] if pc['bass'] is not None else pc['pc']
        third=(pc['pc']+(3 if pc['kind']=='m' else 4))%12
        if third==cb: continue
        step=min((nb-third)%12,(third-nb)%12)
        if step==0 or step>2: continue
        # where: the last strong place before the next chord that leaves the inversion a beat or more and is after the start
        cands=[]
        unit=half if half else count
        x=(int(a//unit)+1)*unit
        while x< e-1e-6:
            if x-a>=1-1e-6 and e-x>=1-1e-6: cands.append(x)
            x+=unit
        if not cands: continue
        cands=[y for y in cands if same_orig(S,y,e,pc) and mel_at(S,y) in (None,)+tuple(MD['tones'](pc))]
        if not cands: continue
        x=cands[-1]
        b=int(x//count)+1; ts=x%count+1
        base=c.split('/')[0]
        txt=base+'/'+spell_from(re.match(r'[A-G][♭♯]?',base).group(0),third)
        plan.setdefault(b,[]).append((ts,txt)); plan[b].sort(); added.append((b,ts,txt))
    if write and added:
        head=[l.rstrip('\n') for l in open(f'medium/{h}.txt',encoding='utf8') if l.startswith('#')]
        open(f'medium/{h}.txt','w',encoding='utf8').write('\n'.join(head+['%d: %s'%(b,', '.join('%g %s'%x for x in r)) for b,r in sorted(plan.items())])+'\n')
    return added
if __name__ == '__main__':
    for h in [x for x in sys.argv[1:] if not x.startswith("--")]:
        if 'draft from' not in open(f'medium/{h}.txt',encoding='utf8').readline(): continue   # a hand-made file is left as it is (--force does not apply here)
        a=run(h,'--dry' not in sys.argv)
        if a and h[0]=='E': print(h, a)
