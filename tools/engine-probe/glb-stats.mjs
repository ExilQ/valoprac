import {readFileSync} from 'node:fs';
const SIZE={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};const CB={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
for(const f of process.argv.slice(2)){
  const b=readFileSync(f);const len=b.readUInt32LE(12);const json=JSON.parse(b.subarray(20,20+len).toString());
  let tris=0,verts=0,attrBytes={},idxBytes=0,prims=0,mats=new Set();
  for(const m of json.meshes??[])for(const p of m.primitives){prims++;mats.add(p.material);
    const pos=json.accessors[p.attributes.POSITION];verts+=pos.count;
    for(const [k,a] of Object.entries(p.attributes)){const acc=json.accessors[a];attrBytes[k]=(attrBytes[k]??0)+acc.count*SIZE[acc.type]*CB[acc.componentType];}
    if(p.indices!==undefined){const acc=json.accessors[p.indices];tris+=acc.count/3;idxBytes+=acc.count*CB[acc.componentType];}else tris+=pos.count/3;}
  const imgs=(json.images??[]).map(i=>json.bufferViews[i.bufferView]?.byteLength??0);
  const ext=json.extensionsUsed??[];
  console.log(JSON.stringify({file:f.split('/').pop(),MB:(b.length/1e6).toFixed(1),tris:Math.round(tris),verts,prims,materials:mats.size,
    vertexMB:(Object.values(attrBytes).reduce((a,b)=>a+b,0)/1e6).toFixed(1),indexMB:(idxBytes/1e6).toFixed(1),
    attrs:Object.fromEntries(Object.entries(attrBytes).map(([k,v])=>[k,(v/1e6).toFixed(2)])),images:imgs.length,imageMB:(imgs.reduce((a,b)=>a+b,0)/1e6).toFixed(1),ext}));
}
