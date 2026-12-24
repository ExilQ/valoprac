// Pictures of the knives and swords for the weapon page (public/knives/*.webp), drawn from the first-person models.
// Run it after changing a design in src/engine/rendering/KnifeDesigns.ts, with the dev server up:
//   pnpm exec vite --port 4199 --strictPort
//   node scripts/render-knife-thumbnails.mjs          (all, or list ids)
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const ids=process.argv.slice(2),known=[...readFileSync('src/config/weapons.ts','utf8').matchAll(/\{id:'(\w+)',name:'[^']+',style:'/g)].map(m=>m[1]);
const url=process.env.PROBE_URL??'http://localhost:4199/tools/model-probe/knives.html';
mkdirSync('public/knives',{recursive:true});
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:360,height:120},deviceScaleFactor:2});
for(const id of ids.length?ids:known){
  await page.goto(`${url}?ids=${id}&alpha=1&az=-90&el=6`);await page.waitForFunction(()=>document.title==='ready',null,{timeout:60000});
  const data=await page.evaluate(()=>{const from=document.getElementById('c'),to=document.createElement('canvas');to.width=360;to.height=120;
    const c=to.getContext('2d');c.imageSmoothingQuality='high';c.drawImage(from,0,0,360,120);return to.toDataURL('image/webp',.9);});
  const bytes=Buffer.from(data.split(',')[1],'base64');writeFileSync(`public/knives/${id}.webp`,bytes);console.log(id,bytes.length);
}
await browser.close();
