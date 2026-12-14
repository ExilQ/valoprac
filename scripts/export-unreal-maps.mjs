// Exports every browser training map as data for the Unreal native client.
// The browser simulation stays the source of truth: the same obstacle boxes
// that drive browser collision and line of sight are written here, so the
// native client renders and collides against identical geometry.
//
// Coordinates stay in browser space (metres, +Y up, -Z = forward from spawn);
// Source/VALOPRAC/Private/ValopracNative.cpp converts them to Unreal space.
import {createServer} from 'vite';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';

const server=await createServer({logLevel:'error',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
try{
 const load=path=>server.ssrLoadModule(path);
 const {levelFor,LEVEL_IDS}=await load('/src/engine/tactical/levels.ts');
 const {MECHANICS_LEVELS}=await load('/src/engine/tactical/mechanics.ts');
 const {MAP_COURSES}=await load('/src/config/mapCourses.ts');
 const {ENVIRONMENT}=await load('/src/engine/collision/environment.ts');
 const {surfaceForObstacle}=await load('/src/config/surfaces.ts');
 const {arenaLight}=await load('/src/config/arenaAppearance.ts');
 const round=v=>Math.round(v*1e4)/1e4;
 const box=o=>({min:[round(o.box.min.x),round(o.box.min.y),round(o.box.min.z)],max:[round(o.box.max.x),round(o.box.max.y),round(o.box.max.z)],kind:o.kind,color:o.color??null,surface:surfaceForObstacle(o)});
 // The browser's comfort background tone (13.11) is a display choice; the native client keeps the reference light.
 const light=id=>{const l=arenaLight(id,'vivid');return {zenith:l.zenith,horizon:l.horizon,sun:l.sun,ambient:l.ambient,ground:l.ground,sunIntensity:l.sunIntensity??null,ambientIntensity:l.ambientIntensity??null};};
 const ids=[...new Set(['range',...LEVEL_IDS,...Object.keys(MECHANICS_LEVELS),...MAP_COURSES.map(c=>c.id),'complex'])];
 const maps={};
 for(const id of ids){
  if(id==='range'){maps.range={title:'사격장',family:'range',spawn:{x:0,y:0,z:0},obstacles:ENVIRONMENT.map(box),angles:[],bounds:null,light:light('range')};continue;}
  const level=levelFor(id);if(!level)continue;
  maps[id]={title:level.title,family:level.family,spawn:level.spawn,entryYaw:level.entryYaw??null,bounds:level.bounds?[...level.bounds]:null,
   obstacles:level.obstacles.map(box),angles:level.angles.map(a=>({id:a.id,position:a.position,radius:a.radius,facingYaw:a.facingYaw??null})),light:light(id)};
 }
 const out={schema:1,source:'browser-simulation',units:'metres, +Y up, -Z forward',generatedFrom:'src/engine/tactical/levels.ts',maps};
 const dir='unreal/VALOPRAC/Content/Data',file=`${dir}/maps.json`,text=JSON.stringify(out)+'\n';
 // --check compares with the committed file instead of writing it.
 if(process.argv.includes('--check')){if(!existsSync(file)||readFileSync(file,'utf8')!==text){console.error(`Out of date; run pnpm export:unreal:maps:\n${file}`);process.exitCode=1;}}
 else{mkdirSync(dir,{recursive:true});writeFileSync(file,text);}
 const counts=Object.values(maps).map(m=>m.obstacles.length);
 console.log(`Exported ${Object.keys(maps).length} maps, ${counts.reduce((a,b)=>a+b,0)} obstacles to ${dir}/maps.json`);
}finally{await server.close();}
