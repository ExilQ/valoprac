// Screenshot the model probe page: node tools/model-probe/mshot.cjs out.png "query" [out2.png "query2" ...]
// Needs the Vite dev server (pnpm exec vite --port 4199). PROBE_URL overrides the page URL;
// HEADLESS=1 runs without an X server (otherwise run under xvfb-run).
const {chromium}=require('playwright');const a=process.argv.slice(2);
const url=process.env.PROBE_URL??'http://localhost:4199/tools/model-probe/model.html';
(async()=>{const b=await chromium.launch({headless:process.env.HEADLESS==='1',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const p=await b.newPage({viewport:{width:960,height:540}});p.on('pageerror',e=>console.log('ERR',e.message));
for(let i=0;i<a.length;i+=2){await p.goto(url+'?'+a[i+1]);await p.waitForFunction(()=>document.title==='ready',null,{timeout:60000});await p.screenshot({path:a[i]});}
await b.close();})();
