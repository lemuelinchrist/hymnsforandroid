#!/usr/bin/env python3
"""Put the stanzas the sheet does not carry under the notes into its <back><div type="verses"> block.

The notes carry only verse 1 (or the verses labelled under them); the viewer draws every other stanza from the
`<back>` block alone, so a sheet without it shows one stanza. This reads each hymn's stanzas from
app/src/main/assets/hymns.sqlite's dump (sqlite/hymns.sqlite), skips those whose words already stand under the notes,
keeps the `<lg>` elements already in `<back>`, and writes the missing ones (numbered stanzas as "2.", choruses as
"Chorus") in the database's order.

  python3 tools/lead-sheet-editor/add_back_verses.py BF541 BF542     # writes the sheets
  python3 tools/lead-sheet-editor/add_back_verses.py --check BF541   # only reports what would be added

Run it from hymnsforandroid/ before a sheet is imported. A song sung straight through
(every stanza's words under the notes, as BF541) gets nothing added.
"""
import re,sqlite3,html,sys
db=sqlite3.connect('sqlite/hymns.sqlite')
def clean(s):
    s=re.sub('<[^>]*>',' ',s.replace('<br/>',' ')); return re.sub(r'[^a-z0-9]','',html.unescape(s).lower())
def hit(n,hay):
    ch=[n[i:i+8] for i in range(0,len(n)-8,8)] or [n]
    return sum(c in hay for c in ch)/len(ch)
def esc(s): return s.replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')
check='--check' in sys.argv
for id in [a for a in sys.argv[1:] if a!='--check']:
    p=f'app/src/main/assets/sheetMei/{id}.mei'; t=open(p).read()
    bi=t.find('<back>')
    body=t[:bi] if bi>=0 else t
    notes=clean(' '.join(re.findall(r'<syl[^>]*>([^<]*)',re.sub(r'\([A-G][^)]*\)','',body))))
    ex=re.findall(r'<lg label="([^"]*)">.*?</lg>',t[bi:] if bi>=0 else '',re.S)
    exx=[m.group(0) for m in re.finditer(r'<lg label="[^"]*">.*?</lg>',t[bi:] if bi>=0 else '',re.S)]
    exchor=[x for l,x in zip(ex,exx) if l.lower()=='chorus']
    lgs=[];ci=0;added=[]
    for no,tx in db.execute("select no,text from stanza where parent_hymn=? order by n_order",(id,)):
        if no=='1' or not (no.isdigit() or no=='chorus'): continue
        n=clean(tx)
        if hit(n,notes)>=0.5: continue
        if no=='chorus':
            if ci<len(exchor): lgs.append(exchor[ci]); ci+=1; continue
            label='Chorus'
        else:
            lab=no+'.'
            m=[x for l,x in zip(ex,exx) if l==lab]
            if m: lgs.append(m[0]); continue
            label=lab
        lines=[esc(re.sub('<[^>]*>','',l).strip()) for l in tx.split('<br/>')]
        lines=[l for l in lines if l]
        lgs.append(f'<lg label="{label}">'+''.join(f'<l>{l}</l>' for l in lines)+'</lg>')
        added.append(label)
    new='<back><div type="verses">\n'+'\n'.join(lgs)+'\n</div>\n</back>\n'
    if bi>=0: t2=t[:bi]+new+'</music></mei>\n' if t.rstrip().endswith('</music></mei>') else None
    else: t2=t.replace('</music></mei>',new+'</music></mei>')
    if t2 is None: print(id,'unexpected tail'); continue
    if not check: open(p,'w').write(t2)
    print(id,'would add' if check else 'added',added,'total back',len(lgs))
