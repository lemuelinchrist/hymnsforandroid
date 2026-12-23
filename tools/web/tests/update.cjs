// Update test: a new build (a new database name) must open on the previous database at once, fetch the new one in
// the background (~15 s later), and a slow data/version.json must fall back to the kept copy after 4 s.
// Run: python3 tools/web/build.py && node tools/web/tests/update.cjs   (Playwright as for e2e.cjs: PW=/path/to/playwright)
const http=require('http'),fs=require('fs'),path=require('path');
const {chromium}=(() => { try { return require('playwright'); } catch (e) { return require(process.env.PW); } })();
const DIST=path.join(__dirname, '..', 'dist');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.wasm':'application/wasm','.webmanifest':'application/json','.gz':'application/gzip'};
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(DIST,p);
 fs.readFile(f,(e,d)=>{if(e){r.statusCode=404;return r.end();}r.setHeader('content-type',mime[path.extname(f)]||'application/octet-stream');r.end(d);});});
let ok=true;const check=(n,c)=>{console.log((c?'PASS':'FAIL')+' '+n);if(!c)ok=false;};
(async()=>{
 await new Promise(r=>srv.listen(8099,r));
 const b=await chromium.launch();
 const ctx=await b.newContext({serviceWorkers:'block'});
 const page=await ctx.newPage();
 const url='http://localhost:8099/';
 const keys=()=>page.evaluate(()=>new Promise(res=>{const o=indexedDB.open('hymnsforweb',1);o.onsuccess=()=>{const q=o.result.transaction('files').objectStore('files').getAllKeys();q.onsuccess=()=>res(q.result);};}));
 // build A: cold visit
 await page.goto(url);await page.waitForSelector('body.db-ready',{timeout:60000});
 await page.waitForTimeout(1500);
 const kA=await keys();console.log('keys A',kA);check('A stored one db',kA.length===1&&kA[0].startsWith('db-'));
 // build B: a new database name; count requests for the db file; slow version.json first
 const real=JSON.parse(fs.readFileSync(DIST+'/data/version.json'));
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
 await b.close();srv.close();console.log(ok?'ALL OK':'FAILURES');process.exit(ok?0:1);
})().catch(e=>{console.error(e);process.exit(2);});
