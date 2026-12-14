// 13.14: writes the Unreal guns. One `.vgun` file per gun in unreal/VALOPRAC/Content/Weapons (read by
// UValopracGunComponent) and the surface textures in unreal/VALOPRAC/SourceAssets/Weapons (imported by
// Scripts/prepare_weapons.py). Both folders are generated, so they stay out of git and the source zip.
//
// The 18 procedural guns come from their HD models (public/models/arsenal-hd, `pnpm models:hd`): dense
// geometry, baked occlusion and the worn-edge frame. eXiL's rifles (Ash, Slate) come from their GLBs.
// Every part is moved into the gun's frame, grouped by what moves (magazine, action, hammer, cylinder),
// and converted to Unreal space: x'=-z, y'=x, z'=y in centimetres, with the triangle winding reversed.
// Vertex colour R holds the worn-edge mask (the web shader's formula, per vertex), G the occlusion.
//
// node scripts/export-unreal-weapons.mjs [--only=sheriff,rifleA]
import {copyFileSync,existsSync,mkdirSync,readFileSync,readdirSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createServer} from 'vite';
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';

export const VGUN_VERSION=1;
const OUT='unreal/VALOPRAC/Content/Weapons',TEXTURES='unreal/VALOPRAC/SourceAssets/Weapons',HD='public/models/arsenal-hd';
const only=process.argv.find(a=>a.startsWith('--only='))?.slice(7).split(',').filter(Boolean);

const server=await createServer({logLevel:'error',server:{middlewareMode:true,hmr:false},appType:'custom',optimizeDeps:{noDiscovery:true,include:[]}});
const stop=async code=>{await server.close();process.exit(code);};
process.on('unhandledRejection',async error=>{console.error(error);await stop(1);});
const module=path=>server.ssrLoadModule('/'+path);
const {HD_GUN_IDS,buildGunView,gunParts}=await module('src/engine/rendering/HdGunExport.ts');
const {GUN_FINISHES}=await module('src/config/gunFinishes.ts');
const {FORM_STUDY,prepareFormStudy}=await module('src/engine/rendering/FormStudyModels.ts');

// ---- Unreal space -------------------------------------------------------------------------------
const ue=(x,y,z)=>[-z*100,x*100,y*100];
const ueDir=(x,y,z)=>[-z,x,y];
const linear=hex=>{const c=new THREE.Color(hex);return [c.r,c.g,c.b];};
const round=(v,d=5)=>v.map(x=>+x.toFixed(d));

// ---- Worn edges (GunWear.ts, evaluated per vertex) ------------------------------------------------
const fract=x=>x-Math.floor(x);
function wearHash(x,y,z){x=fract(x*.3183099+.1)*17;y=fract(y*.3183099+.1)*17;z=fract(z*.3183099+.1)*17;return fract(x*y*z*(x+y+z));}
function wearNoise(x,y,z){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z);let fx=x-ix,fy=y-iy,fz=z-iz;
  fx=fx*fx*(3-2*fx);fy=fy*fy*(3-2*fy);fz=fz*fz*(3-2*fz);
  const h=(a,b,c)=>wearHash(ix+a,iy+b,iz+c),mix=(a,b,t)=>a+(b-a)*t;
  return mix(mix(mix(h(0,0,0),h(1,0,0),fx),mix(h(0,1,0),h(1,1,0),fx),fy),mix(mix(h(0,0,1),h(1,0,1),fx),mix(h(0,1,1),h(1,1,1),fx),fy),fz);
}
const smooth=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
export function wearAt(lo,hi,amount,width){
  const wd=[0,1,2].map(i=>Math.min(lo[i],hi[i]));let we=1;for(const d of wd)if(d>1e-5)we=Math.min(we,d);
  const band=1-smooth(0,width,we);
  const chips=wearNoise(lo[0]*720,lo[1]*720,lo[2]*720)*.62+wearNoise(lo[0]*2400,lo[1]*2400,lo[2]*2400)*.38;
  const rub=smooth(.2,.62,band*1.35-(1-chips)*.85);
  const scuff=smooth(.86,.97,wearNoise(lo[0]*90+hi[0]*1600,lo[1]*90+hi[1]*1600,lo[2]*1800+hi[2]*40))*.22;
  return Math.min(1,Math.max(0,rub+scuff*(Math.max(...wd)>1e-5?1:0)))*amount;
}

// ---- GLB reading ----------------------------------------------------------------------------------
const COMPONENTS={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
const SIZES={SCALAR:1,VEC2:2,VEC3:3,VEC4:4};
function readGlb(path){
  const b=readFileSync(path),jl=b.readUInt32LE(12),json=JSON.parse(b.subarray(20,20+jl).toString());
  const binAt=20+jl+8,bin=b.subarray(binAt,binAt+b.readUInt32LE(20+jl));
  const accessor=i=>{const a=json.accessors[i],v=json.bufferViews[a.bufferView],Type=COMPONENTS[a.componentType],n=a.count*SIZES[a.type];
    const start=bin.byteOffset+(v.byteOffset??0)+(a.byteOffset??0),copy=new Type(n);
    copy.set(new Type(bin.buffer.slice(start,start+n*Type.BYTES_PER_ELEMENT)));return copy;};
  return {json,bin,accessor};
}
/** HD parts by index, each in its own frame: position, normal, uv, wearLo, wearHi, occlusion, index. */
function hdParts(id,manifest){
  const out=new Map();
  for(const file of manifest.guns[id].files){
    const {json,accessor}=readGlb(join(HD,file));
    for(const node of json.nodes){
      const prim=json.meshes[node.mesh].primitives[0],a=prim.attributes,index=node.extras?.part??+node.name.replace('part-','');
      out.set(index,{position:accessor(a.POSITION),normal:accessor(a.NORMAL),uv:accessor(a.TEXCOORD_0),
        wearLo:a._WEARLO!==undefined?accessor(a._WEARLO):null,wearHi:a._WEARHI!==undefined?accessor(a._WEARHI):null,
        occlusion:a._OCCLUSION!==undefined?accessor(a._OCCLUSION):null,index:accessor(prim.indices)});
    }
  }
  return out;
}

// ---- Tangents in Unreal space (TangentY = cross(N, T) * sign must follow +V) ------------------------
function tangents(pos,nrm,uv,idx){
  const n=pos.length/3,tan=new Float64Array(n*3),bit=new Float64Array(n*3);
  for(let t=0;t<idx.length;t+=3){
    const [i0,i1,i2]=[idx[t],idx[t+1],idx[t+2]];
    const e1=[0,1,2].map(k=>pos[i1*3+k]-pos[i0*3+k]),e2=[0,1,2].map(k=>pos[i2*3+k]-pos[i0*3+k]);
    const du1=uv[i1*2]-uv[i0*2],dv1=uv[i1*2+1]-uv[i0*2+1],du2=uv[i2*2]-uv[i0*2],dv2=uv[i2*2+1]-uv[i0*2+1];
    const det=du1*dv2-du2*dv1;if(Math.abs(det)<1e-12)continue;const r=1/det;
    for(const i of [i0,i1,i2])for(let k=0;k<3;k++){tan[i*3+k]+=(e1[k]*dv2-e2[k]*dv1)*r;bit[i*3+k]+=(e2[k]*du1-e1[k]*du2)*r;}
  }
  const out=new Int8Array(n*4),q=v=>Math.max(-127,Math.min(127,Math.round(v*127)));
  for(let i=0;i<n;i++){
    const N=[nrm[i*3],nrm[i*3+1],nrm[i*3+2]];let T=[tan[i*3],tan[i*3+1],tan[i*3+2]];
    const d=T[0]*N[0]+T[1]*N[1]+T[2]*N[2];T=T.map((v,k)=>v-N[k]*d);let l=Math.hypot(...T);
    if(l<1e-9){T=Math.abs(N[0])<.9?[1,0,0]:[0,1,0];const e=T[0]*N[0]+T[1]*N[1]+T[2]*N[2];T=T.map((v,k)=>v-N[k]*e);l=Math.hypot(...T);}
    T=T.map(v=>v/l);
    const C=[N[1]*T[2]-N[2]*T[1],N[2]*T[0]-N[0]*T[2],N[0]*T[1]-N[1]*T[0]];
    const s=C[0]*bit[i*3]+C[1]*bit[i*3+1]+C[2]*bit[i*3+2]<0?-127:127;
    out.set([q(T[0]),q(T[1]),q(T[2]),s],i*4);
  }
  return out;
}

/**
 * One part in Unreal form. `matrix` takes the part's positions to the gun frame (metres, web axes);
 * `pivot` is its group's pivot in the gun frame; `flipV` turns three.js (bottom-up) UVs into Unreal's.
 */
function bakePart(src,matrix,pivot,flipV,wear){
  const n=src.position.length/3,pos=new Float32Array(n*3),nrm=new Float32Array(n*3),uv=new Float32Array(n*2);
  const colour=new Uint8Array(n*4),normal=new Int8Array(n*4),nm=new THREE.Matrix3().getNormalMatrix(matrix),v=new THREE.Vector3();
  for(let i=0;i<n;i++){
    v.fromArray(src.position,i*3).applyMatrix4(matrix).sub(pivot);pos.set(ue(v.x,v.y,v.z),i*3);
    v.fromArray(src.normal,i*3).applyMatrix3(nm).normalize();const d=ueDir(v.x,v.y,v.z);nrm.set(d,i*3);
    normal.set([...d.map(x=>Math.round(x*127)),0],i*4);
    uv[i*2]=src.uv?src.uv[i*2]:0;uv[i*2+1]=src.uv?(flipV?1-src.uv[i*2+1]:src.uv[i*2+1]):0;
    const w=wear&&src.wearLo?wearAt(src.wearLo.subarray(i*3,i*3+3),src.wearHi.subarray(i*3,i*3+3),wear.amount,wear.width):0;
    colour.set([Math.round(w*255),Math.round((src.occlusion?src.occlusion[i]:1)*255),0,255],i*4);
  }
  const index=new Uint32Array(src.index.length);
  for(let t=0;t<index.length;t+=3){index[t]=src.index[t];index[t+1]=src.index[t+2];index[t+2]=src.index[t+1];}
  return {vertices:n,pos,normal,tangent:tangents(pos,nrm,uv,index),uv,colour,index};
}

// ---- Materials ------------------------------------------------------------------------------------
const NORMAL_STRENGTH={wood:.9,plastic:.85,rubber:.7};
function materialKey(list,entry){
  const key=JSON.stringify(entry);let at=list.findIndex(m=>JSON.stringify(m)===key);
  if(at<0){at=list.length;list.push(entry);}return at;
}
/** An HD gun part's surface: the finish maps with the game colour, or a flat colour for accents and glass. */
function hdMaterial(m,finishStats){
  const finish=m.userData?.gunFinish,emissive=m.emissive&&m.emissiveIntensity?m.emissive.toArray().map(c=>c*m.emissiveIntensity):[0,0,0];
  if(!m.isMeshStandardMaterial)return {tint:[0,0,0],roughness:1,metallic:0,emissive:round(m.color.toArray()),opacity:m.transparent?m.opacity:1};
  if(!finish||!finishStats[finish])
    return {tint:round(m.color.toArray()),roughness:+m.roughness.toFixed(4),metallic:+m.metalness.toFixed(4),emissive:round(emissive),opacity:m.transparent?+m.opacity.toFixed(3):1};
  const f=GUN_FINISHES[finish],stats=finishStats[finish],wear=m.userData.edgeWear;
  return {albedo:`T_${finish}_albedo`,normal:`T_${finish}_normal`,rough:`T_${finish}_rough`,
    tint:round(m.color.toArray().map((c,i)=>Math.min(1,c/stats.albedoMean[i]))),roughness:+Math.min(1,m.roughness/stats.roughnessMean).toFixed(4),
    metallic:+m.metalness.toFixed(4),normalStrength:NORMAL_STRENGTH[f.family]??.6,emissive:round(emissive),
    ...(wear?{wearColor:round(linear(wear.color)),wearRoughness:wear.roughness,wearMetallic:wear.metalness}:{})};
}

// ---- Writing --------------------------------------------------------------------------------------
function writeVgun(path,header,parts){
  let offset=0;
  header.parts=parts.map(p=>{const at=offset;offset+=p.vertices*(12+4+4+8+4)+p.index.length*4;
    return {name:p.name,group:p.group,material:p.material,heat:p.heat,vertices:p.vertices,indices:p.index.length,offset:at};});
  header.triangles=parts.reduce((n,p)=>n+p.index.length/3,0);
  let text=Buffer.from(JSON.stringify(header));const pad=(4-text.length%4)%4;text=Buffer.concat([text,Buffer.alloc(pad,0x20)]);
  const head=Buffer.alloc(12);head.write('VGUN',0);head.writeUInt32LE(VGUN_VERSION,4);head.writeUInt32LE(text.length,8);
  const chunks=[head,text];
  // Per part: positions f32x3, normals i8x4, tangents i8x4 (w = bitangent sign), uv f32x2, colour u8x4, indices u32.
  for(const p of parts)for(const a of [p.pos,p.normal,p.tangent,p.uv,p.colour,p.index])chunks.push(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
  writeFileSync(path,Buffer.concat(chunks));
  return 12+text.length+offset;
}

const box=new THREE.Box3(),tmp=new THREE.Box3();
/** Pivot of a group of parts in the gun frame: a magazine turns at its top, a hammer at its lower front. */
function pivotOf(role,origin,boxes){
  if(role==='body'||role==='action')return origin.clone();
  if(role==='cylinder')return origin.clone();
  box.makeEmpty();for(const b of boxes)box.union(b);if(box.isEmpty())return origin.clone();
  const c=box.getCenter(new THREE.Vector3());
  return role==='magazine'?new THREE.Vector3(c.x,box.max.y,c.z):new THREE.Vector3(c.x,box.min.y,box.min.z);
}
const HOT=/barrel|muzzle|brake|hider|comp|suppress|choke|crown|shroud|gas/i;

function exportHd(id,manifest,finishStats){
  const view=buildGunView(id,'hd'),root=view.root;root.updateMatrixWorld(true);
  const rootInverse=root.matrixWorld.clone().invert(),hd=hdParts(id,manifest);
  // How the action moves: measured from the game's own animation at full travel.
  let action={kind:'none',travel:[0,0,0],roll:0};const actionGroup=root.getObjectByName('action')??root.getObjectByName('articulated bolt assembly');
  if(id==='sheriff')action.kind='revolver';
  else if(id==='operator')action={kind:'bolt',travel:round(ueDir(0,0,.075).map(x=>x*100)),roll:+(.6*180/Math.PI).toFixed(2)};
  else if(actionGroup&&view.animateAction){
    view.animateAction(1);const t=actionGroup.position.clone();view.animateAction(0);
    const names=[];actionGroup.traverse(o=>names.push(o.name));
    // A pump fore-end, a bolt handle (it lifts as it draws back), or a slide or charging handle that cycles each shot.
    action.kind=names.includes('pump')?'pump':t.y>0?'bolt':t.lengthSq()>0?'cycle':'none';
    action.travel=round(ue(t.x,t.y,t.z));
  }
  const muzzle=view.muzzle.getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInverse);
  const roleOf=mesh=>{for(let p=mesh.parent;p&&p!==root;p=p.parent){if(p===view.magazine)return 'magazine';if(p===view.cylinder)return 'cylinder';
    if(p===view.hammer)return 'hammer';if(p===actionGroup)return 'action';}return 'body';};
  const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true;};
  const entries=[];
  for(const {index,mesh,replace} of gunParts(view)){
    if(mesh===view.muzzle||!visible(mesh))continue;
    const toRoot=rootInverse.clone().multiply(mesh.matrixWorld),role=roleOf(mesh),m=mesh.material;
    let src=replace?hd.get(index):null;
    if(!src){const g=mesh.geometry.index?mesh.geometry:mesh.geometry.clone().setIndex([...Array(mesh.geometry.getAttribute('position').count).keys()]);
      src={position:g.getAttribute('position').array,normal:g.getAttribute('normal').array,uv:g.getAttribute('uv')?.array??null,index:g.index.array};}
    const local=new THREE.Box3();const pa=new THREE.BufferAttribute(src.position,3);
    for(let i=0;i<pa.count;i++)local.expandByPoint(new THREE.Vector3().fromBufferAttribute(pa,i).applyMatrix4(toRoot));
    entries.push({index,mesh,role,m,src,toRoot,bounds:local});
  }
  const groups=[],groupOf=new Map();
  for(const role of ['body','magazine','action','hammer','cylinder']){
    const mine=entries.filter(e=>e.role===role);if(!mine.length)continue;
    const origin=role==='body'?new THREE.Vector3():(role==='magazine'?view.magazine:role==='cylinder'?view.cylinder:role==='hammer'?view.hammer:actionGroup)
      .getWorldPosition(new THREE.Vector3()).applyMatrix4(rootInverse);
    const pivot=pivotOf(role,origin,mine.map(e=>e.bounds));groupOf.set(role,{at:groups.length,pivot});groups.push({role,pivot:round(ue(pivot.x,pivot.y,pivot.z),3)});
  }
  const materials=[],parts=[];
  for(const e of entries){
    const g=groupOf.get(e.role),wear=e.m.userData?.edgeWear;
    const baked=bakePart(e.src,e.toRoot,g.pivot,true,wear&&e.src.wearLo?{amount:wear.amount,width:wear.width??.0016}:null);
    const front=e.bounds.min.z,hot=e.role==='body'&&e.m.metalness>.3&&(HOT.test(e.mesh.name)||front<muzzle.z+.03);
    parts.push({...baked,name:e.mesh.name||`part-${e.index}`,group:g.at,material:materialKey(materials,hdMaterial(e.m,finishStats)),heat:hot});
  }
  return {header:{version:VGUN_VERSION,id,source:'VALOPRAC HD model',units:'cm',muzzle:round(ue(muzzle.x,muzzle.y,muzzle.z),3),action,groups,materials},parts};
}

/** eXiL's rifles: their GLB with the images taken out (three's loader needs a browser for them). */
async function exportFormStudy(id){
  const config=FORM_STUDY[id],bytes=readFileSync(`public/${config.file}`),jl=bytes.readUInt32LE(12),json=JSON.parse(bytes.subarray(20,20+jl).toString());
  const binAt=20+jl+8,bin=bytes.subarray(binAt,binAt+bytes.readUInt32LE(20+jl)),textures={};
  const image=t=>{if(t===undefined)return null;const img=json.images[json.textures[t.index].source],name=`T_${config.name}_${img.name}`;
    const v=json.bufferViews[img.bufferView];textures[name]=bin.subarray(v.byteOffset??0,(v.byteOffset??0)+v.byteLength);return name;};
  const surfaces=Object.fromEntries((json.materials??[]).map(m=>[m.name,{albedo:image(m.pbrMetallicRoughness?.baseColorTexture),normal:image(m.normalTexture),
    normalStrength:m.normalTexture?.scale??1,tint:m.pbrMetallicRoughness?.baseColorFactor?.slice(0,3)??[1,1,1],
    roughness:m.pbrMetallicRoughness?.roughnessFactor??1,metallic:m.pbrMetallicRoughness?.metallicFactor??1}]));
  for(const m of json.materials??[]){delete m.normalTexture;if(m.pbrMetallicRoughness)delete m.pbrMetallicRoughness.baseColorTexture;}
  delete json.images;delete json.textures;delete json.samplers;
  let text=Buffer.from(JSON.stringify(json));while(text.length%4)text=Buffer.concat([text,Buffer.from(' ')]);
  const rest=bytes.subarray(20+jl),head=Buffer.alloc(20);head.write('glTF',0);head.writeUInt32LE(2,4);head.writeUInt32LE(20+text.length+rest.length,8);
  head.writeUInt32LE(text.length,12);head.write('JSON',16);
  const glb=Buffer.concat([head,text,rest]),packed=glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength);
  const gltf=await new Promise((res,rej)=>new GLTFLoader().parse(packed,'',res,rej));
  const template=prepareFormStudy(id,gltf),identity=new THREE.Matrix4();
  const magBoxes=template.parts.filter(p=>p.magazine).map(p=>{p.geometry.computeBoundingBox();return p.geometry.boundingBox;});
  const magPivot=pivotOf('magazine',new THREE.Vector3(),magBoxes);
  const groups=[{role:'body',pivot:[0,0,0]}];if(magBoxes.length)groups.push({role:'magazine',pivot:round(ue(magPivot.x,magPivot.y,magPivot.z),3)});
  const materials=[],parts=[],muzzle=new THREE.Vector3(...config.muzzle);
  for(const part of template.parts){
    const g=part.geometry,s={...surfaces[part.material.name]};for(const k of Object.keys(s))if(s[k]===null)delete s[k];
    const src={position:g.getAttribute('position').array,normal:g.getAttribute('normal').array,uv:g.getAttribute('uv')?.array??null,index:g.index.array};
    const baked=bakePart(src,identity,part.magazine?magPivot:new THREE.Vector3(),false,null);
    g.computeBoundingBox();const hot=!part.magazine&&s.metallic>.3&&g.boundingBox.min.z<muzzle.z+.03;
    parts.push({...baked,name:part.name,group:part.magazine?1:0,material:materialKey(materials,{...s,emissive:[0,0,0]}),heat:hot});
  }
  return {textures,header:{version:VGUN_VERSION,id,source:`FORM STUDY ${config.name} by eXiL`,units:'cm',muzzle:round(ue(muzzle.x,muzzle.y,muzzle.z),3),
    action:{kind:'none',travel:[0,0,0],roll:0},groups,materials},parts};
}

mkdirSync(OUT,{recursive:true});mkdirSync(TEXTURES,{recursive:true});
const manifest=JSON.parse(readFileSync(join(HD,'manifest.json'),'utf8')),finishStats=JSON.parse(readFileSync(join(HD,'finishes/manifest.json'),'utf8')).finishes;
const index={version:VGUN_VERSION,guns:{}};
if(existsSync(join(OUT,'index.json')))Object.assign(index.guns,JSON.parse(readFileSync(join(OUT,'index.json'),'utf8')).guns??{});
for(const id of ['rifleA','rifleB',...HD_GUN_IDS]){
  if(only&&!only.includes(id))continue;
  const started=Date.now();
  const gun=id==='rifleA'||id==='rifleB'?await exportFormStudy(id):exportHd(id,manifest,finishStats);
  for(const [name,data] of Object.entries(gun.textures??{}))writeFileSync(join(TEXTURES,`${name}.jpg`),data);
  const bytes=writeVgun(join(OUT,`${id}.vgun`),gun.header,gun.parts);
  index.guns[id]={file:`${id}.vgun`,bytes,parts:gun.parts.length,triangles:gun.header.triangles,action:gun.header.action.kind};
  console.log(`${id}: ${gun.parts.length} parts, ${gun.header.triangles} triangles, ${gun.header.groups.map(g=>g.role).join('/')}, `+
    `action ${gun.header.action.kind}, ${(bytes/1048576).toFixed(1)} MiB, ${((Date.now()-started)/1000).toFixed(0)} s`);
}
// The finish maps at their largest size; Unreal builds its own mips.
for(const file of readdirSync(join(HD,'finishes')).filter(f=>f.endsWith('-2048.jpg'))){
  const [finish,kind]=file.replace('-2048.jpg','').split('-');copyFileSync(join(HD,'finishes',file),join(TEXTURES,`T_${finish}_${kind}.jpg`));
}
writeFileSync(join(OUT,'index.json'),JSON.stringify(index,null,1)+'\n');
if(!only)for(const f of readdirSync(OUT))if(f.endsWith('.vgun')&&!index.guns[f.replace('.vgun','')])rmSync(join(OUT,f));
console.log(`Exported ${Object.keys(index.guns).length} Unreal guns to ${OUT}`);await stop(0);
