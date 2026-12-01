#!/usr/bin/env python3
"""Alto notes (staff 1 layer 2) below a pitch (default 55, G3: three ledger lines and more under the treble staff), and whether the
tenor or bass sounds the same note (or the same note an octave away) at that moment (2026-12-01, LESSONS.md section 26). Where a MIDI
has fewer than four notes sounding, add_voices.py gives the alto the tenor's or bass's note, which prints far under the treble staff.
--write replaces those doubled alto notes with <space> of the same length (nothing printed, nothing played; the tenor or bass still
sounds the note) and mends a tie that led into or out of one. Low alto notes that double nothing are only listed.
usage: python3 tools/low_alto.py [--write] [--limit 55] <file.mei>..."""
import sys,re,os
sys.path.insert(0,'/home/lemuel/hfa-pilot3/tools/classicHymnsMigration/tools')
import graft_voices as G, fix_naturals as F
NAT={'c':0,'d':2,'e':4,'f':5,'g':7,'a':9,'b':11}
ACC=G.ACC
LIM=int(sys.argv[sys.argv.index('--limit')+1]) if '--limit' in sys.argv else 55
def dur(a):
    if a.get('grace'): return 0
    d=4.0/int(a.get('dur','4')); dd=d
    for _ in range(int(a.get('dots','0'))): dd/=2; d+=dd
    return d
def scan(x):
    ks=G.keys_by_bar(x); res=[]
    for i,m in enumerate(G.MEAS.findall(x)):
        alt,_=F.M.key_alters(ks[i]); V={}
        for st in re.finditer(r'<staff n="(\d)">(.*?)</staff>',m,re.S):
            for ly in re.finditer(r'<layer n="(\d)">(.*?)</layer>',st.group(2),re.S):
                v=(st.group(1),ly.group(1)); pos=0; seen={}; out=[]
                for el in re.finditer(r'<(note|rest|space|chord)\b([^>]*)>',ly.group(2)):
                    a=dict(re.findall(r'([\w.:]+)="([^"]*)"',el.group(2)))
                    if el.group(1)=='chord' or 'dur' not in a and el.group(1)!='note': continue
                    d=dur(a)
                    if el.group(1)=='note' and 'pname' in a:
                        k=(a['pname'],a['oct'])
                        if 'accid' in a: seen[k]=ACC[a['accid']]; ac=seen[k]
                        elif 'accid.ges' in a: ac=ACC[a['accid.ges']]
                        elif k in seen: ac=seen[k]
                        else: ac=alt[a['pname']]
                        p=(int(a['oct'])+1)*12+NAT[a['pname']]+ac
                        out.append((pos,pos+d,p,a.get('xml:id'),el.group(0)))
                    pos+=d
                V[v]=out
        alto=V.get(('1','2'),[]); low=[n for n in alto if n[2]<LIM]
        for s,e,p,xid,tag in low:
            dup=any(p%12==q%12 and a<=s+1e-6<b for v in (('2','1'),('2','2')) for a,b,q,_,_ in V.get(v,[]))
            res.append((i+1,s,p,xid,tag,dup))
    return res
def fix_ties(x):
    # a tie into or out of an omitted alto note has no partner any more
    els=[]
    for m in G.MEAS.finditer(x):
        st=re.search(r'<staff n="1">.*?</staff>',m.group(0),re.S)
        ly=re.search(r'<layer n="2">(.*?)</layer>',st.group(0),re.S) if st else None
        if not ly: continue
        for e in re.finditer(r'<(note|rest|space)\b[^>]*>',ly.group(1)): els.append(e.group(0))
    rep={}
    for i,t in enumerate(els):
        if not t.startswith('<note'): continue
        tie=re.search(r' tie="(\w)"',t)
        if not tie: continue
        v=tie.group(1); nxt=els[i+1] if i+1<len(els) else ''; prv=els[i-1] if i else ''
        out_ok=not nxt.startswith('<space'); in_ok=not prv.startswith('<space')
        new={'i':'i' if out_ok else '','t':'t' if in_ok else '','m':('m' if in_ok and out_ok else 'i' if out_ok else 't' if in_ok else '')}[v]
        if new!=v: rep[t]=t.replace(' tie="%s"'%v,' tie="%s"'%new if new else '',1)
    for a,b in rep.items(): x=x.replace(a,b,1)
    return x
NM=['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B']
tot=0
for f in [a for a in sys.argv[1:] if a.endswith('.mei')]:
    x=open(f).read()
    if 'type="parts"' not in x: continue
    r=scan(x)
    if not r: continue
    dup=[z for z in r if z[5]]; nod=[z for z in r if not z[5]]
    print('%s low %d doubled %d lowest %s bars %s%s'%(os.path.basename(f)[:-4],len(r),len(dup),NM[min(z[2] for z in r)%12]+str(min(z[2] for z in r)//12-1),sorted({z[0] for z in r})[:12],' NOT-doubled %d'%len(nod) if nod else ''))
    tot+=1
    if '--write' in sys.argv and dup:
        for b,s,p,xid,tag,d in dup:
            a=dict(re.findall(r'([\w.:]+)="([^"]*)"',tag))
            sp='<space xml:id="%s" dur="%s"%s/>'%(xid,a['dur'],' dots="%s"'%a['dots'] if 'dots' in a else '')
            # the note element may have children (none expected in alto); replace the self-closing tag or the open tag + </note>
            if tag.endswith('/>'): x=x.replace(tag,sp,1)
            else: x=re.sub(re.escape(tag)+r'.*?</note>',sp,x,count=1,flags=re.S)
        x=fix_ties(x)
        open(f,'w').write(x)
print(tot,'sheets')
