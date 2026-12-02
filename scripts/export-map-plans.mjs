// 12.54: writes public/map-plans.json, the 2D outlines the home screen draws,
// from the real level definitions (see src/ui/mapPlanData.ts).
import {createServer} from 'vite';
import {writeFileSync} from 'node:fs';
const server=await createServer({logLevel:'error',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
try{
 const load=path=>server.ssrLoadModule(path);
 const {levelFor,LEVEL_IDS}=await load('/src/engine/tactical/levels.ts');
 const {MECHANICS_LEVELS}=await load('/src/engine/tactical/mechanics.ts');
 const {MAP_COURSES}=await load('/src/config/mapCourses.ts');
 const {ENVIRONMENT}=await load('/src/engine/collision/environment.ts');
 const {mapPlanFor}=await load('/src/ui/mapPlanData.ts');
 const ids=[...new Set(['range',...LEVEL_IDS,...Object.keys(MECHANICS_LEVELS),...MAP_COURSES.map(c=>c.id),'complex'])].filter(id=>id!=='tactical');
 const maps={};for(const id of ids){const level=id==='range'?null:levelFor(id);if(id!=='range'&&!level)continue;maps[id]=mapPlanFor(level,ENVIRONMENT);}
 writeFileSync('public/map-plans.json',JSON.stringify({schema:1,maps})+'\n');
 console.log(`Wrote ${Object.keys(maps).length} map plans to public/map-plans.json`);
}finally{await server.close();}
