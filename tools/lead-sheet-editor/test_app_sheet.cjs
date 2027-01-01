#!/usr/bin/env node
// Every one-staff sheet of the app through the editor and back:  node tools/lead-sheet-editor/test_app_sheet.cjs [NS1028 ...]   (from anywhere; about a minute)
// 1. opened (app_sheet.py read) and written by the editor (music.js toMei): the same notes, lengths, words, chords, signs and bar lines
// 2. put back unchanged (merge): the same file to the letter
// 3. changed (a chord and a note, with a bar added for the loop; two semitones up; a bar put in; a bar taken out): only those bars are written new, all ties
//    and slurs lead somewhere, and the file says what the editor shows
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), {spawn} = require('child_process'), M = require('./music.js');
const HERE = __dirname, SHEETS = path.join(HERE, '../../app/src/main/assets/sheetMei/'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'appsheet-'));
const ids = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(SHEETS).filter((f) => f.endsWith('.mei')).map((f) => f.slice(0, -4));
const N = Math.max(2, Math.min(8, os.cpus().length >> 1));
const py = (script, args) => new Promise((res, rej) => { const p = spawn('python3', ['-c', script, ...args], {cwd: HERE, stdio: ['ignore', 'inherit', 'inherit']}); p.on('exit', (c) => (c ? rej(new Error('python ' + c)) : res())); });
const inParts = (f) => Promise.all(Array.from({length: N}, (x, k) => f(ids.filter((y, i) => i % N === k), k)));
const READ = `
import sys,json,app_sheet as A
d,out=sys.argv[1],{}
for i in open(sys.argv[2]).read().split():
    try: out[i]={'sheet':A.read(open(d+i+'.mei',encoding='utf-8').read())}
    except A.NotHere as e: out[i]={'no':str(e),'kind':e.kind}
json.dump(out,open(sys.argv[3],'w'))`;
// what a sheet says, read without the code under test: per bar its notes (a tied one is the note before held on), words, chords, signs
const FACTS = `
import re,html,xml.etree.ElementTree as ET
N='{http://www.music-encoding.org/ns/mei}';X='{http://www.w3.org/XML/1998/namespace}id';PC=dict(c=0,d=2,e=4,f=5,g=7,a=9,b=11);AL=dict(s=1,f=-1,n=0)
def facts(t):
    r=ET.fromstring(t);sc=r.find('.//'+N+'score');sd=sc.find(N+'scoreDef');sig=sd.get('key.sig') or '0';k=0 if sig=='0' else int(sig[:-1])*(1 if sig[-1]=='s' else -1)
    ka={l:(1 if k>0 else -1) for i,l in enumerate('fcgdaeb' if k>0 else 'beadgcf') if i<abs(k)};per=16/int(sd.get('meter.unit'));full=int(sd.get('meter.count'))*per
    ties={}
    for x in sc.iter(N+'tie'): ties.setdefault(x.get('endid')[1:],[]).append(x.get('startid')[1:])
    ends={}
    for e in sc.iter(N+'ending'):
        for j,m in enumerate(e.findall(N+'measure')): ends[m]=(e.get('label'),j==0)
    # a slur with one word, and that not under its first note: the word is the first note's (or that of the note tied to it)
    el=list(sc.iter(N+'note'));has=lambda k:any(''.join(v.itertext()).strip() for v in el[k].iter(N+'verse'));every=[e for e in sc.iter() if e.tag in(N+'note',N+'rest',N+'mRest')]
    so={e:k for k,e in enumerate(every)};before={y:x[-1] for y,x in ties.items()};no={e.get(X):k for k,e in enumerate(el)}
    for a,b in sorted((no[s.get('startid')[1:]],no[s.get('endid')[1:]]) for s in sc.iter(N+'slur') if (s.get('startid') or '')[1:] in no and (s.get('endid') or '')[1:] in no):
        w=[k for k in range(a,b+1) if has(k)]
        if len(w)!=1 or w[0]==a or so[el[w[0]]]-so[el[a]]!=w[0]-a: continue
        while not has(a) and no.get(before.get(el[a].get(X)))==a-1 and (el[a].get('pname'),el[a].get('oct'))==(el[a-1].get('pname'),el[a-1].get('oct')): a-=1
        if has(a) or any(no.get((s.get('startid') or '')[1:],9e9)<a<=no.get((s.get('endid') or '')[1:],-1) for s in sc.iter(N+'slur')): continue
        for v in list(el[w[0]].findall(N+'verse')): el[w[0]].remove(v); el[a].append(v)
    out=[];t0=0;last={};song=[];ms=list(sc.iter(N+'measure'));info={}
    nn={x.get(X):k for k,x in enumerate(sc.iter(N+'note'))};sl=[(nn.get(s.get('startid')[1:],9e9),nn.get(s.get('endid')[1:],-1)) for s in sc.iter(N+'slur') if s.get('startid') and s.get('endid')]
    for bi,m in enumerate(ms):
        st={};pos=0.0;at={};words=[];ferm=[];spell=[]
        def go(el,q=1.0):
            nonlocal pos
            for e in el:
                g=e.tag.replace(N,'')
                if g in('note','rest','space','mRest'):
                    d=(16/int(e.get('dur'))*(1.5 if e.get('dots') else 1) if e.get('dur') else full)*q; at[e.get(X)]=round(pos,2)
                    if g=='note':
                        a=e.get('accid') or e.get('accid.ges');kk=e.get('pname')+e.get('oct')
                        if a: st[kk]=AL[a]
                        alt=st.get(kk,ka.get(e.get('pname'),0));p=12*(int(e.get('oct'))+1)+PC[e.get('pname')]+alt
                        w=[(v.get('n'),re.sub(r'\\s+',' ',''.join(v.find(N+'syl').itertext())).strip(),v.find(N+'syl').get('wordpos') in('i','m')) for v in e.iter(N+'verse') if v.find(N+'syl') is not None]
                        w=[x for x in w if x[1]]
                        src=[x for x in ties.get(e.get(X),[]) if x in last and last[x][1]==p]
                        h=last[src[-1]] if src else None
                        if w and h and h is song[-1] and abs(h[0]+h[2]-t0-pos)<.1 and not info[id(h)][2] and not any(a<info[id(h)][3]<=b for a,b in sl):   # the word of a tied note under its second half: it is the note's
                            info[id(h)][0].extend((info[id(h)][1],)+x for x in w); info[id(h)][2]=True; w=[]
                        if src and not w: last[src[-1]][2]+=d; last[e.get(X)]=last[src[-1]]
                        else: spell.append((round(pos,2),e.get('pname'),alt)); n=[round(t0+pos,2),p,d]; song.append(n); last[e.get(X)]=n; info[id(n)]=[words,round(pos,2),bool(w),nn[e.get(X)]]
                        words.extend((round(pos,2),)+x for x in w)
                    pos+=d
                elif g=='tuplet': go(e,q*int(e.get('numbase'))/int(e.get('num')))
                elif g=='beam': go(e,q)
        go(m.find('.//'+N+'layer'))
        near=lambda p: min(at.values(),key=lambda q:abs(p-q)) if at and min(abs(p-q) for q in at.values())<0.5 else p   # a triplet's place is rounded to the sixteenth
        where=lambda e: at.get(e.get('startid')[1:]) if e.get('startid') else near(round((float(e.get('tstamp') or 1)-1)*per,2))
        ha=list({where(h):(where(h),''.join(h.itertext()).strip()) for h in m.findall(N+'harm') if not h.get('type')}.values())   # of two at one place the apps play the later
        di=[(where(h),''.join(h.itertext()).strip(),h.get('place')=='below') for h in m.findall(N+'dir')]
        te=[(where(h),float(h.get('midi.bpm'))) for h in m.findall(N+'tempo') if h.get('midi.bpm')]
        fe=[last[h.get('startid')[1:]][0] if h.get('startid')[1:] in last else where(h) for h in m.findall(N+'fermata')]   # on which sounding note
        right=m.get('right') if m.get('right')!='end' and bi<len(ms)-1 or m.get('right')=='rptend' else None
        out.append(dict(words=words,chords=sorted(ha),signs=sorted(di),tempo=te,fermata=sorted(fe),spell=spell,lines=(m.get('left'),right,m.get('type'),ends.get(m))));t0+=max(pos,full) if bi else pos
    ferm=sorted(x for b in out for x in b.pop('fermata'))
    return dict(ferm=ferm,song=[(a,b,round(c,2)) for a,b,c in song],bars=out,head=(sig,sd.get('meter.count'),sd.get('meter.unit'),float(sd.get('midi.bpm') or 90)))
`;
const CHECK = `
import sys,json,re,difflib,app_sheet as A
${FACTS}
d=sys.argv[1]
for i,x in json.load(open(sys.argv[2])).items():
    t=open(d+i+'.mei',encoding='utf-8',newline='').read();bad=[]
    try:
        a,b=facts(t),facts(x['base'])
        if a['head']!=b['head']: bad.append('head %s %s'%(a['head'],b['head']))
        if a['song']!=b['song']:
            q=next((k for k,(u,v) in enumerate(zip(a['song'],b['song'])) if u!=v),-1); bad.append('notes %s %s'%(a['song'][q],b['song'][q]))
        if a['ferm']!=b['ferm']: bad.append('fermatas %s %s'%(a['ferm'],b['ferm']))
        if len(a['bars'])!=len(b['bars']): bad.append('bars %d %d'%(len(a['bars']),len(b['bars'])))
        for k,(u,v) in enumerate(zip(a['bars'],b['bars'])):
            for w in u:
                if u[w]!=v[w] and w!='spell' or w=='spell' and set(u[w])-set(v[w]): bad.append('bar %d %s: %s | %s'%(k+1,w,str(u[w])[:160],str(v[w])[:160]))
        m=A.merge(t,x['base'],x['base'])
        if m['mei']!=t or m['changes']: bad.append('not the same file when nothing changed')
        rest=lambda s:re.sub(r'<section>.*</section>|<scoreDef[^>]*>','',s,flags=re.S)
        for how,cur,touch in x['curs']:
            m=A.merge(t,x['base'],cur)
            bars=lambda s:[re.sub(r'\\s+n="[^"]*"','',y,count=1) for y in A.MEASURE.findall(s)]
            norm=lambda s:re.sub(r'\\s*<harm[^>]*type="hard"[^>]*>[^<]*</harm>|\\n','',s)
            p,q=[norm(y) for y in bars(A.words_to_start(t)[0])],[norm(y) for y in bars(m['mei'])]; same=sum(z[2] for z in difflib.SequenceMatcher(None,p,q,autojunk=False).get_matching_blocks())
            if touch is not None and len(p)-same>touch: bad.append(how+': %d bars written new, %d expected: %s'%(len(p)-same,touch,[c['bar'] for c in m['changes']]))
            f,g=facts(m['mei']),facts(cur)
            if f['song']!=g['song'] or f['ferm']!=g['ferm'] or f['head']!=g['head'] or len(f['bars'])!=len(g['bars']): bad.append(how+': notes, head or number of bars %s'%str(next(((u,v) for u,v in zip(f['song'],g['song']) if u!=v),(f['head'],g['head'],f['ferm']==g['ferm']))))
            for k,(u,v) in enumerate(zip(f['bars'],g['bars'])):
                for w in ('words','chords','signs','tempo','lines'):
                    if u[w]!=v[w]: bad.append(how+', bar %d %s: %s | %s'%(k+1,w,str(u[w])[:120],str(v[w])[:120]))
            ids=re.findall(r'xml:id="([^"]+)"',m['mei'])
            if len(ids)!=len(set(ids)): bad.append('the same id twice')
            for y in re.findall(r'(?:startid|endid)="#([^"]+)"',m['mei']):
                if y not in set(ids): bad.append('leads nowhere '+y); break
            for w in ('<label>','eol="1"'):
                if how!='bar out' and t[:t.find('<back>')].count(w)!=m['mei'][:m['mei'].find('<back>')].count(w): bad.append(how+': %s %d -> %d'%(w,t.count(w),m['mei'].count(w)))
            if rest(t)!=rest(m['mei']): bad.append('the head or the other stanzas changed')
            gone=[y for y in m['lost'] if re.search(r'xml:id="%s"[^>]*>\\s*<verse'%y,A.words_to_start(t)[0])]
            if gone and how!='bar out': bad.append(how+': ids with words lost %s'%gone[:3])
    except Exception as e: bad.append('%s %s'%(type(e).__name__,e))
    if bad: print(i,'; '.join(bad[:4]),'(%d in all)'%len(bad) if len(bad)>4 else '')
    x['bad']=bool(bad)
`;
(async () => {
  const all = {}, no = {}; let n = 0;
  await inParts(async (part, k) => { const f = path.join(tmp, 'i' + k), o = path.join(tmp, 'r' + k); fs.writeFileSync(f, part.join(' ')); await py(READ, [SHEETS, f, o]); Object.assign(all, JSON.parse(fs.readFileSync(o))); });
  for (const i of ids) if (all[i].no) { const w = all[i].kind === 'voices' ? 'four voices' : all[i].no.replace(/Bar \d+/, 'Bar N').replace(/\(beat.*?\)/, '').slice(0, 90); (no[w] = no[w] || []).push(i); }
  await inParts(async (part, k) => {
    const o = {};
    for (const i of part) {
      if (all[i].no) continue;
      n++;
      const s = all[i].sheet; M.fixTriplets(s.notes); M.pinDirs(s); const base = M.toMei(s), c = JSON.parse(JSON.stringify(s));
      const sung = c.notes.map((x, j) => j).filter((j) => c.notes[j].p != null && !c.notes[j].tie && !(c.notes[j + 1] && c.notes[j + 1].tie)), bar = M.barLen(c), off = M.gridOff(c), at = M.onsets(c.notes), barOf = (t) => Math.floor((t + off) / bar), touched = new Set();
      const a = sung[sung.length >> 1], ch = c.notes.findIndex((x, j) => j > a && x.ch);
      if (a != null) { c.notes[a].p += 12; for (let b = barOf(at[a]); b <= barOf(at[a] + c.notes[a].d - 1); b++) touched.add(b); }
      if (ch >= 0) { c.notes[ch].ch = 'F♯m7'; touched.add(barOf(at[ch])); }
      const has = M.hasEndings(c), z = c.notes.length - 1;
      if (!has && !M.hasRepeats(c) && (M.total(c.notes) + off) % bar === 0) { c.notes.push({p: null, d: bar, ch: 'A7', only: 'loop'}, {p: null, d: bar, ch: 'D', only: 'end'}); touched.add(barOf(at[z] + c.notes[z].d - 1)); }
      const curs = [['a note, a chord, an ending', M.toMei(c), touched.size]];
      const d = JSON.parse(JSON.stringify(s)), K = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'], flat = ['Db', 'Eb', 'F', 'Ab', 'Bb'];   // the whole song two semitones up
      d.key = K[(M.tonicPc(s) + 2) % 12]; d.notes.forEach((x) => { if (x.p != null) x.p += 2; delete x.e; if (x.ch) x.ch = M.trChord(x.ch, 2, M.fifths(d) < 0); });
      curs.push(['two up', M.toMei(d), null]);
      const cutAt = at.findIndex((t, k) => k > 0 && k > at.length / 3 && (t + off) % bar === 0 && !s.notes[k].tie);   // a bar put in, and one taken out, a third of the way
      if (cutAt > 0) {
        const e = JSON.parse(JSON.stringify(s)); e.notes.splice(cutAt, 0, {p: null, d: bar}); curs.push(['bar in', M.toMei(e), 1]);
        const end = at.indexOf(at[cutAt] + bar);
        if (end > 0 && !s.notes[end].tie && !(s.notes[cutAt].only || s.notes[end].only)) { const g = JSON.parse(JSON.stringify(s)); M.handOn(g.notes.slice(cutAt, end), g.notes[end]); g.notes.splice(cutAt, end - cutAt); curs.push(['bar out', M.toMei(g), 3]); }
      }
      o[i] = {base, curs};
    }
    const f = path.join(tmp, 'c' + k); fs.writeFileSync(f, JSON.stringify(o)); await py(CHECK, [SHEETS, f]);
  });
  for (const w in no) console.log(String(no[w].length).padStart(5), 'not opened:', w, no[w].length < 30 ? '  ' + no[w].join(' ') : '');
  console.log(n + ' sheets opened, changed and put back; the lines above with an id are what is wrong (none: all right)');
  fs.rmSync(tmp, {recursive: true});
})().catch((e) => { console.error(e); process.exit(1); });
