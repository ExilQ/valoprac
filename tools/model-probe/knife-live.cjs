const {chromium}=require('playwright');const enter=require('./enter.cjs');
const [lang,skin,tag,button]=process.argv.slice(2);
(async()=>{const b=await chromium.launch({headless:false,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const ctx=await b.newContext({viewport:{width:1280,height:720}});
await ctx.addInitScript(([l,s])=>{localStorage.setItem('valoprac-locale-v1',l);localStorage.setItem('valoprac-knife-skin-v1',s);},[lang,skin]);const p=await ctx.newPage();p.on('pageerror',e=>console.log('ERR',e.message));await enter(p,lang);await p.waitForTimeout(1200);
await p.keyboard.press('3');await p.waitForTimeout(1800);
for(let combo=0;combo<2;combo++){await p.mouse.down({button:button||'left'});
for(let i=0;i<4;i++)await p.screenshot({path:`live-${tag}-${combo}-${i}.png`,clip:{x:320,y:200,width:960,height:520}});
await p.mouse.up({button:button||'left'});await p.waitForTimeout(150);}
await b.close();})();
