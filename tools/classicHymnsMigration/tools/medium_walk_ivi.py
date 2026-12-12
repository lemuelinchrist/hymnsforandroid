#!/usr/bin/env python3
# run from tools/classicHymnsMigration:  python3 tools/medium_walk_ivi.py <hymn> ...  (rewrites medium/<hymn>.txt; see medium/README.md)
import sys,re
sys.path.insert(0,'tools'); import medium_view as V
MD=V.MD
FL=['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B']; SH=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B']
def write(h,plan):
    head=[l.rstrip('\n') for l in open(f'medium/{h}.txt',encoding='utf8') if l.startswith('#')]
    out={};cur=None
    for b in sorted(plan):
        for ts,c in sorted(plan[b]):
            if c==cur: continue
            out.setdefault(b,[]).append((ts,c)); cur=c
    open(f'medium/{h}.txt','w',encoding='utf8').write('\n'.join(head+['%d: %s'%(b,', '.join('%g %s'%x for x in r)) for b,r in sorted(out.items())])+'\n')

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

def run(h):
    S=MD['load'](h); plan=V.medium(h); count=S['count']; n=len(S['bars']); q=4.0/S['unit']
    names=SH if S['key'].endswith('s') else FL
    kn=int(re.match(r'\d+',S['key']).group(0)) if S['key']!='0' else 0
    tonic=(kn*7 if S['key'].endswith('s') else -kn*7)%12 if kn else 0; dom=(tonic+7)%12
    compound=S['unit']==8 and count%3==0
    span = count if count % 2 else count/2   # how long the V lasts: a bar in 3/4, 9/8 and other odd meters (9/8 gave beat 5.5: E458), half a bar in 4/4 and 12/8
    if compound and count==6: span=3
    flat=sorted(((b-1)*count+ts-1,c) for b,r in plan.items() for ts,c in r)
    vt={dom,(dom+4)%12,(dom+7)%12}; v7=vt|{(dom+10)%12}
    def mel(a,e):
        res=[]
        for bi in range(int(a//count),min(n,int(e//count)+1)):
            for st,d,p in (S['bars'][bi]['voices'][0] if S['bars'][bi]['voices'] else []):
                pos=bi*count+st/q
                if p is None or pos<a-1e-6 or pos>=e-1e-6: continue
                strong=abs(pos%span)<1e-6 or abs(pos%1)<1e-6 and d>=1-1e-6
                res.append((pos,p,strong or d>=2-1e-6))
        return res
    added=[]
    for k,(a,c) in enumerate(flat):
        e=flat[k+1][0] if k+1<len(flat) else n*count
        e=min(e,(n-2)*count)
        pc=MD['parse'](c)
        if not pc or (pc['pc'],pc['kind'])!=(tonic,'M') or pc['sev']: continue
        if e-a < 2*count-1e-6: continue    # the home chord for two bars or more
        best=None
        x=(int(a//span)+1)*span
        while x+span<=e-1e-6:
            if x-a>=count-1e-6 or True:
                ms=mel(x,x+span)
                if same_orig(S,x-1,x+span+1,pc) and mel_at(S,x+span) in (None,)+tuple(MD['tones'](pc)) and ms and ms[0][0]-x<1e-6 and ms[0][1] in vt and all(p in v7 for pos,p,imp in ms if imp) and e-(x+span)>=1-1e-6 and x-a>=1-1e-6:
                    mid=(a+e)/2; cost=abs(x+span/2-mid)
                    if best is None or cost<best[0]: best=(cost,x,ms)
            x+=span
        if not best: continue
        _,x,ms=best
        sev=any(p==(dom+10)%12 for pos,p,imp in ms)
        prevb=pc['bass'] if pc['bass'] is not None else pc['pc']
        # the V's bass: the tone of V nearest the I's bass (a step: D or F under E♭), its 7th only when the melody has no 7th there
        opts=[dom,(dom+4)%12,(dom+7)%12]+([(dom+10)%12] if sev else [])
        vb=min(opts,key=lambda t:(min((t-prevb)%12,(prevb-t)%12),t!=(dom+4)%12))
        txt=names[dom]+('7' if sev else '')+('' if vb==dom else '/'+spell_from(names[dom],vb))
        b=int(x//count)+1; ts=x%count+1
        plan.setdefault(b,[]).append((ts,txt))
        # back to I after it, the I's bass a step from the V's bass when one is (I/3)
        back=x+span; bb=int(back//count)+1; bts=back%count+1
        third=(tonic+4)%12
        ib=min([tonic,third],key=lambda t:min((t-vb)%12,(vb-t)%12))
        base=c.split('/')[0]
        plan.setdefault(bb,[]).append((bts, base if ib==tonic else base+'/'+spell_from(re.match(r'[A-G][♭♯]?',base).group(0),third)))
        added.append((b,ts,txt))
    if added: write(h,plan)
    return added
for h in [x for x in sys.argv[1:] if not x.startswith('--')]:
    if 'draft from' not in open(f'medium/{h}.txt',encoding='utf8').readline(): continue   # a hand-made file is left as it is (--force does not apply here)
    a=run(h)
    if a: print(h,a)
