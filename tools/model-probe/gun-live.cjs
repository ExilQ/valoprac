const {chromium}=require('playwright');const enter=require('./enter.cjs');
const [lang,tag,...guns]=process.argv.slice(2);
(async()=>{const b=await chromium.launch({headless:false,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const ctx=await b.newContext({viewport:{width:1280,height:720}});
await ctx.addInitScript(l=>localStorage.setItem('valoprac-locale-v1',l),lang);const p=await ctx.newPage();await enter(p,lang);await p.waitForTimeout(1200);
for(const gun of guns){if(gun!=='default'){await p.keyboard.press('b');await p.waitForTimeout(700);await p.locator('.buy-menu button').filter({hasText:new RegExp(gun)}).first().click();await p.waitForTimeout(300);await p.keyboard.press('b');await p.waitForTimeout(2600);}
 await p.screenshot({path:`fp-${tag}-${lang}-${gun.replace(/\W/g,'')}.png`,clip:{x:640,y:300,width:640,height:420}});}
await b.close();})();
