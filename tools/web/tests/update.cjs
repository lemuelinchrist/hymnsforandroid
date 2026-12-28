// Update test: a new build (a new database name) must open on the previous database at once, fetch the new one in
// the background (~15 s later), and a slow data/version.json must fall back to the kept copy after 4 s. A first visit has no
// copy and waits; a hymn the previous database lacks opens from its shard, also after the new one was stored. A previous
// database without a column the queries read (link.artist, v5.14 and older) is not opened: the new one is fetched instead.
// Run: python3 tools/web/build.py && node tools/web/tests/update.cjs   (Playwright as for e2e.cjs: PW=/path/to/playwright)
const zlib=require('zlib'),os=require('os'),{execFileSync}=require('child_process');
const http=require('http'),fs=require('fs'),path=require('path');
const {chromium}=(() => { try { return require('playwright'); } catch (e) { return require(process.env.PW); } })();
const DIST=path.join(__dirname, '..', 'dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.webmanifest':'application/json','.gz':'application/gzip'};
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(DIST,p);
 fs.readFile(f,(e,d)=>{if(e){r.statusCode=404;return r.end();}r.setHeader('content-type',mime[path.extname(f)]||'application/octet-stream');r.end(d);});});
const raw=()=>zlib.gunzipSync(fs.readFileSync(path.join(DIST,JSON.parse(fs.readFileSync(DIST+'/data/version.json')).dbFile)));
const withDb=(f)=>{const p=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'hymns-update-')),'x.sqlite');try{fs.writeFileSync(p,raw());return f(p);}finally{fs.rmSync(path.dirname(p),{recursive:true});}};
const execDb=(sql)=>withDb((p)=>execFileSync('sqlite3',[p,sql]).toString().trim());
const sqlEdit=(sql)=>withDb((p)=>{execFileSync('sqlite3',[p,sql]);return fs.readFileSync(p);});
let ok=true;const check=(n,c)=>{console.log((c?'PASS':'FAIL')+' '+n);if(!c)ok=false;};
(async()=>{
 await new Promise(r=>srv.listen(8099,r));
 const b=await chromium.launch();
 const real=JSON.parse(fs.readFileSync(DIST+'/data/version.json'));
 const newHymns=async()=>{
  // the previous build: the same database without its newest hymn
  const no=Number(execDb('select max(cast(no as integer)) from hymns where hymn_group=\'BF\''));const id='BF'+no;
  const old=zlib.gzipSync(sqlEdit(`delete from hymns where _id='${id}'; delete from stanza where parent_hymn='${id}'; delete from link where hymn_id='${id}'`),{level:1});
  const ctx=await b.newContext({serviceWorkers:'block'}),page=await ctx.newPage();
  const hasIt=async(what)=>{
   await page.goto('http://localhost:8099/#/h/'+id);await page.waitForTimeout(1500);
   check(what+': '+id+' opens',await page.evaluate(async(x)=>{const D=await import('./db.js');const h=D.hymn(x);return !!h&&h.stanzas.length>0&&!!D.neighbours(x).prev&&!document.body.innerText.includes('No hymn');},id));
  };
  let slow=6000;
  await ctx.route('**/data/version.json',async r=>{const s=slow;slow=0;await new Promise(d=>setTimeout(d,s));r.fulfill({json:{...real,db:'previous'}});});
  await ctx.route('**/'+real.dbFile.split('/').pop(),r=>r.fulfill({body:old,contentType:'application/gzip'}));
  await page.goto('http://localhost:8099/');await page.waitForSelector('body.db-ready',{timeout:60000}).catch(()=>{});
  check('first visit waits for a slow version.json',await page.evaluate(()=>document.body.classList.contains('db-ready')));
  check('the previous database lacks '+id,await page.evaluate(async(x)=>!(await import('./db.js')).exists(x),id));
  await page.waitForTimeout(1500);
  await ctx.unroute('**/data/version.json');await ctx.unroute('**/'+real.dbFile.split('/').pop());
  await page.goto('about:blank');await page.goto('http://localhost:8099/');await page.waitForSelector('body.db-ready',{timeout:60000});
  await hasIt('on the previous database');
  await page.goto('http://localhost:8099/#/');
  await page.waitForFunction(async()=>!(await import('./db.js')).hasStale(),null,{timeout:40000,polling:1000});
  await hasIt('after the new one was stored');
  await ctx.close();
 };
 const olderShape=async()=>{
  // a previous build from before link.artist and link.track
  const old=zlib.gzipSync(sqlEdit('alter table link drop column artist; alter table link drop column track'),{level:1});
  const hymn=execDb("select hymn_id from link where kind='youtube' and hymn_id like 'E%' order by id limit 1");
  const ctx=await b.newContext({serviceWorkers:'block'}),page=await ctx.newPage();
  const file='**/'+real.dbFile.split('/').pop();
  await ctx.route('**/data/version.json',r=>r.fulfill({json:{...real,db:'oldshape'}}));
  await ctx.route(file,r=>r.fulfill({body:old,contentType:'application/gzip'}));
  await page.goto('http://localhost:8099/');await page.waitForSelector('body.db-ready',{timeout:60000});await page.waitForTimeout(1500);
  await ctx.unroute('**/data/version.json');await ctx.unroute(file);
  await page.goto('about:blank');await page.goto('http://localhost:8099/#/h/'+hymn);await page.waitForSelector('body.db-ready',{timeout:60000});await page.waitForTimeout(1500);
  const seen=await page.evaluate(()=>document.body.innerText);
  check('a previous database without link.artist: '+hymn+' opens',!/Something went wrong|no such column/.test(seen));
  await ctx.close();
 };
 const first=newHymns(),second=olderShape();
 const ctx=await b.newContext({serviceWorkers:'block'});
 const page=await ctx.newPage();
 const url='http://localhost:8099/';
 const keys=()=>page.evaluate(()=>new Promise(res=>{const o=indexedDB.open('hymnsforweb',1);o.onsuccess=()=>{const q=o.result.transaction('files').objectStore('files').getAllKeys();q.onsuccess=()=>res(q.result);};}));
 // build A: cold visit
 await page.goto(url);await page.waitForSelector('body.db-ready',{timeout:60000});
 await page.waitForTimeout(1500);
 const kA=await keys();console.log('keys A',kA);check('A stored one db',kA.length===1&&kA[0].startsWith('db-'));
 // build B: a new database name; count requests for the db file; slow version.json first
 const B={...real,db:'newbuild999'};
 let dbReq=0,t0;
 await ctx.route('**/data/version.json',async r=>{await new Promise(s=>setTimeout(s,6000));r.fulfill({json:B});}); // slow: >4s
 await ctx.route('**/'+real.dbFile.split('/').pop(),r=>{dbReq++;r.continue();});
 t0=Date.now();
 await page.reload();
 await page.waitForSelector('body.db-ready',{timeout:60000});
 const dt=Date.now()-t0;
 console.log('ready after',dt,'ms');
 check('slow version.json: ready in <6s (4s timeout fallback to kept copy)',dt<6000);
 check('no db download at open',dbReq===0);
 await ctx.unroute('**/data/version.json');
 // now network fast with build B
 await ctx.route('**/data/version.json',r=>r.fulfill({json:B}));
 t0=Date.now();await page.reload();
 await page.waitForSelector('body.db-ready',{timeout:60000});
 const dt2=Date.now()-t0;console.log('B ready after',dt2,'ms');
 check('B opens at once on A database',dt2<4000);
 await page.fill('#q, input[type=search]','love').catch(()=>{});
 check('no db download in first seconds',dbReq===0);
 await page.waitForTimeout(19000);
 check('db fetched in background after ~15s',dbReq===1);
 const kB=await keys();console.log('keys B',kB);
 check('new key stored, old removed',kB.length===1&&kB[0]==='db-newbuild999');
 // next visit: no download, no stale
 dbReq=0;await page.reload();await page.waitForSelector('body.db-ready',{timeout:60000});await page.waitForTimeout(18000);
 check('next visit: no further download',dbReq===0);
 await first;await second;
 await b.close();srv.close();console.log(ok?'ALL OK':'FAILURES');process.exit(ok?0:1);
})().catch(e=>{console.error(e);process.exit(2);});
