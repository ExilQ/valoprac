const {chromium}=require('playwright');const enter=require('./enter.cjs');
const P={minimum:{graphicsPreset:'minimum',shadowQuality:'off',textureQuality:'low',postProcessing:false,ambientOcclusion:false,antialias:false,effectsQuality:'low',renderScale:1},
low:{graphicsPreset:'low',shadowQuality:'off',textureQuality:'low',postProcessing:false,ambientOcclusion:false,antialias:false,effectsQuality:'low',renderScale:1},
high:{graphicsPreset:'high',shadowQuality:'high',textureQuality:'high',postProcessing:false,ambientOcclusion:false,antialias:true,effectsQuality:'high',renderScale:1}};
const [preset,skin,...guns]=process.argv.slice(2);
(async()=>{const b=await chromium.launch({headless:false,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});const ctx=await b.newContext({viewport:{width:1280,height:720}});
await ctx.addInitScript(([s,k])=>{localStorage.setItem('valoprac-locale-v1','en');localStorage.setItem('valoprac-knife-skin-v1',k);localStorage.setItem('valoprac-graphics-presets-v3','1');localStorage.setItem('tactical-aim-settings-v1',JSON.stringify(s));},[{autoGraphics:false,...P[preset]},skin]);
const p=await ctx.newPage();p.on('pageerror',e=>console.log('ERR',e.message));let ok=false;for(let t=0;t<3&&!ok;t++)ok=await enter(p,'en');console.log('entered',ok);await p.waitForTimeout(2000);await p.screenshot({path:`full-${preset}.png`});
for(const gun of guns){if(gun==='knife'){await p.keyboard.press('3');await p.waitForTimeout(1800);}
 else if(gun!=='default'){await p.keyboard.press('b');await p.waitForTimeout(700);await p.locator('.buy-menu button').filter({hasText:new RegExp(gun)}).first().click();await p.waitForTimeout(300);await p.keyboard.press('b');await p.keyboard.press('1');await p.waitForTimeout(2600);}
 else await p.waitForTimeout(600);
 await p.screenshot({path:`q-${preset}-${gun}.png`,clip:{x:560,y:300,width:720,height:420}});}
console.log(preset,await p.evaluate(()=>JSON.parse(localStorage.getItem('tactical-aim-settings-v1')).graphicsPreset));
await b.close();})();
