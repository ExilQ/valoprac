// Writes the map pictures of the menus, public/map-pictures/<map>.webp and <map>-small.webp,
// from the game's own renderer. Run after a change to how a map looks:
//   node scripts/render-map-pictures.mjs [map,map,...]
// Needs Playwright's Chromium (`playwright` must resolve from here or from NODE_PATH).
import {createRequire} from 'node:module';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {createServer} from 'vite';
const {chromium}=createRequire(import.meta.url)('playwright');
const OUT='public/map-pictures',WORKERS=2,QUALITY=.82,SIZES={'':[1280,720],'-small':[480,270]};
const plans=JSON.parse(readFileSync('public/map-plans.json','utf8')).maps;
const wanted=process.argv[2]?.split(',')??Object.keys(plans);

/** Cameras chosen by eye; every other map is seen over its roofs from above the start. */
const VIEWS={
 range:{from:[-7,2.6,4],to:[2,1.4,-22],fov:88},
 complex:{from:[-45.5,1.8,0],to:[-21,1.7,-2],fov:88},
 duel:{from:[9,6.5,5],to:[-2,0,-7],fov:88},
 'duel-close':{from:[9,6,5],to:[-2,0,-3],fov:88},
 'duel-mid':{from:[9,6.5,5],to:[-2,0,-5],fov:88},
 'fd-flick':{from:[-16,8,5],to:[4,0,-14],fov:88},
 'fd-angles':{from:[0,8.5,3],to:[0,0,-16],fov:88},
 'fd-micro':{from:[-10,5,5],to:[2,0,-20],fov:88},
 'fd-preaim':{from:[12.8,1.7,5],to:[12.8,1.6,-20],fov:88}
};
/** Halls with a roof of beams: stand in the last room and look at its defender. */
const HALLS=['long','garage','site','mid','tower','multi','wallbang'];
/** Maps whose nearest roof would fill the picture: step back and look down more. */
const CLOSE_ROOFS=['pearl','split','corrode','fracture','abyss','bind'];
function viewOf(id){
 if(VIEWS[id])return VIEWS[id];
 const {bounds:[x,z,w,d],spawn:[sx,sz],defenders}=plans[id],cx=x+w/2,cz=z+d/2;
 if(HALLS.includes(id)){const [dx,dz]=defenders[2];return {from:[dx-4.2,2.6,z+d*(id==='garage'?.5:.6)],to:[dx-.6,1.2,dz],fov:98};}
 if(id==='bunny'||id.startsWith('hold-'))return {from:[sx,1.75,sz],to:[sx+(cx-sx)*.45,1.6,z+d*.35],fov:98};
 if(CLOSE_ROOFS.includes(id))return {from:[sx,8,sz+2.2],to:[cx,0,cz-d*.06],fov:86};
 return {from:[sx,8.2,sz-3.2],to:[cx+(sx-cx)*.1,1.4,cz-d*.06],fov:90};
}
const point=([x,y,z])=>({x,y,z});

const server=await createServer({logLevel:'error',server:{port:4199,host:'127.0.0.1',hmr:false}});
await server.listen();
const browser=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
mkdirSync(OUT,{recursive:true});
const queue=[...wanted];
async function work(){
 const page=await browser.newPage({viewport:{width:1960,height:1200}});
 // The baked wall textures are left out on software renderers, so name a graphics card.
 await page.addInitScript(()=>{const read=WebGL2RenderingContext.prototype.getParameter;
  WebGL2RenderingContext.prototype.getParameter=function(key){return key===37446?'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)':read.call(this,key);};});
 await page.goto('http://127.0.0.1:4199/dev/engine-audit.html');
 await page.waitForFunction(()=>window.engineAudit);
 await page.addStyleTag({content:'#stage{width:1920px!important;height:1080px!important}'});
 for(let id;id=queue.shift();){
  const view=viewOf(id);
  await page.evaluate(([map,camera])=>window.engineAudit.run({map,preset:'high',frames:2,stockEffects:true,camera}),
   [id,{position:point(view.from),target:point(view.to),fov:view.fov}]);
  const png=(await page.locator('#stage').screenshot()).toString('base64');
  for(const [suffix,size] of Object.entries(SIZES)){
   const webp=await page.evaluate(async([data,[width,height],quality])=>{
    const image=new Image();image.src=`data:image/png;base64,${data}`;await image.decode();
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
    const context=canvas.getContext('2d');context.imageSmoothingQuality='high';context.drawImage(image,0,0,width,height);
    return canvas.toDataURL('image/webp',quality).split(',')[1];
   },[png,size,QUALITY]);
   writeFileSync(`${OUT}/${id}${suffix}.webp`,Buffer.from(webp,'base64'));
  }
  console.log(id);
 }
}
try{await Promise.all(Array.from({length:Math.min(WORKERS,wanted.length)},work));}
finally{await browser.close();await server.close();}
