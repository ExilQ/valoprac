import {it} from 'vitest';
import {appendFileSync,existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {HD_AO,HD_FORMAT_VERSION,HD_GUN_IDS,HD_MAX_EDGE,buildGunView,exportGun,gunParts,splitParts,writeGlb} from '../../src/engine/rendering/HdGunExport';

// 13.12: writes public/models/arsenal-hd/<gun>.glb and manifest.json. HD_GUNS=bucky,odin limits the run.
const OUT=join(process.cwd(),'public/models/arsenal-hd'),FILE_LIMIT=22*1048576;
it('exports the HD gun models',()=>{
  mkdirSync(OUT,{recursive:true});
  const only=process.env.HD_GUNS?.split(',').filter(Boolean);
  const manifestPath=join(OUT,'manifest.json');
  const manifest=existsSync(manifestPath)?JSON.parse(readFileSync(manifestPath,'utf8')):{guns:{}};
  for(const id of HD_GUN_IDS){
    if(only&&!only.includes(id))continue;
    const started=Date.now(),total=gunParts(buildGunView(id,'game')).length;
    const parts=exportGun(id,line=>console.log(line));
    // Cloudflare serves static files up to 25 MiB, so a gun larger than FILE_LIMIT is split across files.
    const files:string[]=[];let bytes=0;
    for(const group of splitParts(parts,FILE_LIMIT)){
      const file=files.length?`${id}-${files.length+1}.glb`:`${id}.glb`,glb=writeGlb(id,group,total);
      writeFileSync(join(OUT,file),glb);files.push(file);bytes+=glb.byteLength;
    }
    const triangles=parts.reduce((n,p)=>n+p.geometry.index!.count/3,0);
    manifest.guns[id]={files,bytes,parts:parts.length,triangles};
    const line=`${id}: ${parts.length} parts, ${triangles} triangles, ${(bytes/1048576).toFixed(1)} MiB in ${files.length} files`;
    console.log(line+`, ${((Date.now()-started)/1000).toFixed(0)} s`);appendFileSync(join(tmpdir(),'valoprac-hd-export.log'),line+'\n');
  }
  manifest.version=HD_FORMAT_VERSION;manifest.maxEdge=HD_MAX_EDGE;manifest.occlusion=HD_AO;
  writeFileSync(manifestPath,JSON.stringify(manifest,null,1)+'\n');
});
