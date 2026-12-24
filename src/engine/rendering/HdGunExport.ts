import * as T from 'three';
import {toCreasedNormals} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {ARSENAL_IDS,type ArsenalId} from '../../config/arsenal';
import {GUN_FINISHES,type GunFinishId} from '../../config/gunFinishes';
import {createArsenalView} from './ArsenalView';
import {HD_UV_MARK,withGunDetail,type GunDetail} from './GunDetail';
import {gunParts} from './HdGunModels';
import {createWeaponView,type WeaponVisual} from './WeaponView';

export {gunParts};

/**
 * 13.12: offline export of the HD gun models (run by `pnpm run models:hd`, never in the game).
 *
 * Each gun is built with the procedural builders in 'hd' detail (rounded edges, fillets, fine round
 * parts), then every visible part is made dense the way a sculpted model is: creased normals, every
 * edge split down to HD_MAX_EDGE, UVs projected along the gun so brushing and grain follow the barrel,
 * and ambient occlusion baked into each vertex from the whole gun at rest. One GLB per gun holds one
 * node per part, in the order the builder makes them, so the game swaps each part's geometry in place
 * and every group, animation, arm grip and muzzle effect keeps working (see HdGunModels).
 */
export type HdGunId=ArsenalId|'sheriff'|'operator';
export const HD_GUN_IDS:readonly HdGunId[]=['sheriff','operator',...ARSENAL_IDS];
export const HD_FORMAT_VERSION=1;
/** Longest edge after splitting, in metres. */
export const HD_MAX_EDGE=.0035;
/** 13.29: the long guns are two to four times the size of a sidearm and full of small parts; at .0035 a file reached 46 MB. */
export const HD_LONG_EDGE=.0055;
const SIDEARMS:readonly HdGunId[]=['sheriff','classic','shorty','frenzy','ghost','bandit'];
export const hdEdge=(id:HdGunId)=>SIDEARMS.includes(id)?HD_MAX_EDGE:HD_LONG_EDGE;
/** Occlusion bake: voxel size, how far rays look, and how many rays each vertex casts. */
export const HD_AO={voxel:.0005,reach:.03,rays:48};

export function buildGunView(id:HdGunId,detail:GunDetail):WeaponVisual{
  return withGunDetail(detail,()=>id==='sheriff'||id==='operator'?createWeaponView(id,g=>g,m=>m):createArsenalView(id,g=>g,m=>m));
}
const ATTRS=[['position',3],['normal',3],['uv',2],['wearLo',3],['wearHi',3]] as const;
type Attr=typeof ATTRS[number][0];
interface Soup {count:number;data:Record<Attr,number[]>}

function soupOf(g:T.BufferGeometry):Soup{
  const data={} as Record<Attr,number[]>;
  const flat=g.index?g.toNonIndexed():g;
  for(const [name,size] of ATTRS){
    const a=flat.getAttribute(name);const out:number[]=[];
    for(let i=0;i<flat.getAttribute('position').count;i++)for(let c=0;c<size;c++)out.push(a?a.getComponent(i,c):0);
    data[name]=out;
  }
  return {count:flat.getAttribute('position').count,data};
}

const SLIVER_EDGE=8;
/** Splits every triangle along its longest edge until no edge is longer than `maxEdge` (see SLIVER_EDGE). */
export function tessellate(soup:Soup,maxEdge:number):Soup{
  const out={} as Record<Attr,number[]>;for(const [name] of ATTRS)out[name]=[];
  const vertex=(src:Soup,i:number)=>ATTRS.map(([name,size])=>src.data[name].slice(i*size,i*size+size));
  type V=number[][];
  const len=(a:V,b:V)=>Math.hypot(a[0][0]-b[0][0],a[0][1]-b[0][1],a[0][2]-b[0][2]);
  const mid=(a:V,b:V):V=>a.map((x,k)=>{const m=x.map((v,c)=>(v+b[k][c])/2);
    if(ATTRS[k][0]==='normal'){const l=Math.hypot(m[0],m[1],m[2])||1;return m.map(v=>v/l);}return m;});
  let count=0;
  for(let t=0;t<soup.count;t+=3){
    const stack:V[][]=[[vertex(soup,t),vertex(soup,t+1),vertex(soup,t+2)]];
    while(stack.length){
      const [a,b,c]=stack.pop()!;const ab=len(a,b),bc=len(b,c),ca=len(c,a),longest=Math.max(ab,bc,ca);
      // A sliver (a fan triangle of a flat side) stops splitting once it is thin: halving it further
      // only makes thinner slivers, so it keeps edges up to SLIVER_EDGE times longer instead.
      const area=Math.sqrt(Math.max(0,(ab+bc+ca)*(-ab+bc+ca)*(ab-bc+ca)*(ab+bc-ca)))/4;
      if(longest<=maxEdge||longest<=maxEdge*SLIVER_EDGE&&area<maxEdge*maxEdge*.2){for(const v of [a,b,c]){ATTRS.forEach(([name],k)=>out[name].push(...v[k]));count++;}continue;}
      if(longest===ab){const m=mid(a,b);stack.push([a,m,c],[m,b,c]);}
      else if(longest===bc){const m=mid(b,c);stack.push([a,b,m],[a,m,c]);}
      else {const m=mid(c,a);stack.push([a,b,m],[m,b,c]);}
    }
  }
  return {count,data:out};
}

/** Planar UVs chosen per triangle by its facing, with U along the gun (Z) wherever a face allows it. */
function gunUVs(soup:Soup,toRoot:T.Matrix4,metersPerTile:number){
  const p=soup.data.position,uv=soup.data.uv,a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),n=new T.Vector3();
  const put=(i:number,v:T.Vector3,axis:number)=>{
    const [u,w]=axis===0?[v.z,v.y]:axis===1?[v.z,v.x]:[v.x,v.y];
    uv[i*2]=u/metersPerTile;uv[i*2+1]=w/metersPerTile;
  };
  for(let t=0;t<soup.count;t+=3){
    if(uv[t*2]>HD_UV_MARK*.9){for(let c=t*2;c<t*2+6;c++)uv[c]=(uv[c]-HD_UV_MARK)/metersPerTile;continue;}
    a.fromArray(p,t*3).applyMatrix4(toRoot);b.fromArray(p,t*3+3).applyMatrix4(toRoot);c.fromArray(p,t*3+6).applyMatrix4(toRoot);
    n.subVectors(c,b).cross(new T.Vector3().subVectors(a,b));
    const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z),axis=ax>=ay&&ax>=az?0:ay>=az?1:2;
    put(t,a,axis);put(t+1,b,axis);put(t+2,c,axis);
  }
}

/** Solid-ish shell of every part at rest, in the gun's root frame, for the occlusion bake. */
export class OcclusionGrid {
  private readonly bits:Uint32Array;private readonly min:T.Vector3;readonly nx:number;readonly ny:number;readonly nz:number;
  constructor(readonly box:T.Box3,readonly voxel:number){
    this.min=box.min.clone().subScalar(voxel*4);const size=box.getSize(new T.Vector3()).addScalar(voxel*8);
    this.nx=Math.ceil(size.x/voxel);this.ny=Math.ceil(size.y/voxel);this.nz=Math.ceil(size.z/voxel);
    this.bits=new Uint32Array(Math.ceil(this.nx*this.ny*this.nz/32));
  }
  private cell(x:number,y:number,z:number){
    const i=Math.floor((x-this.min.x)/this.voxel),j=Math.floor((y-this.min.y)/this.voxel),k=Math.floor((z-this.min.z)/this.voxel);
    return i<0||j<0||k<0||i>=this.nx||j>=this.ny||k>=this.nz?-1:(k*this.ny+j)*this.nx+i;
  }
  mark(x:number,y:number,z:number){const c=this.cell(x,y,z);if(c>=0)this.bits[c>>>5]|=1<<(c&31);}
  filled(x:number,y:number,z:number){const c=this.cell(x,y,z);return c>=0&&(this.bits[c>>>5]&(1<<(c&31)))!==0;}
  /** Marks a triangle's surface, sampled finer than the voxels so rays cannot slip through it. */
  addTriangle(a:T.Vector3,b:T.Vector3,c:T.Vector3){
    const steps=Math.max(1,Math.ceil(Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))/(this.voxel*.35)));
    for(let i=0;i<=steps;i++)for(let j=0;j<=steps-i;j++){
      const u=i/steps,v=j/steps,w=1-u-v;
      this.mark(a.x*w+b.x*u+c.x*v,a.y*w+b.y*u+c.y*v,a.z*w+b.z*u+c.z*v);
    }
  }
}

/** Cosine-weighted hemisphere directions around +Z (a Fibonacci spiral, the same for every vertex). */
function hemisphere(count:number){
  const out:T.Vector3[]=[];
  for(let i=0;i<count;i++){
    const r=Math.sqrt((i+.5)/count),a=i*2.399963229728653;
    out.push(new T.Vector3(r*Math.cos(a),r*Math.sin(a),Math.sqrt(Math.max(0,1-r*r))));
  }
  return out;
}

/** Ambient occlusion (1 open .. 0 closed) at a point with its normal, both in the root frame. */
export function occlusionAt(grid:OcclusionGrid,p:T.Vector3,n:T.Vector3,dirs:readonly T.Vector3[],reach:number){
  const t=Math.abs(n.z)<.9?new T.Vector3(0,0,1):new T.Vector3(1,0,0);
  const x=new T.Vector3().crossVectors(t,n).normalize(),y=new T.Vector3().crossVectors(n,x);
  const start=grid.voxel*1.6;let blocked=0;
  for(const d of dirs){
    const dx=x.x*d.x+y.x*d.y+n.x*d.z,dy=x.y*d.x+y.y*d.y+n.y*d.z,dz=x.z*d.x+y.z*d.y+n.z*d.z;
    for(let s=start;s<reach;s+=Math.max(grid.voxel*.45,s*.06)){
      if(grid.filled(p.x+n.x*start*.5+dx*s,p.y+n.y*start*.5+dy*s,p.z+n.z*start*.5+dz*s)){
        const f=s/reach;blocked+=1-f*f;break;
      }
    }
  }
  return Math.min(1,Math.max(0,1-blocked/dirs.length));
}

export interface HdPart {index:number;name:string;finish:GunFinishId|null;color:number;roughness:number;metalness:number;geometry:T.BufferGeometry}

/** Builds one gun's HD parts: dense geometry in each part's own frame with `occlusion` baked in. */
export function exportGun(id:HdGunId,log:(line:string)=>void=()=>{}):HdPart[]{
  const view=buildGunView(id,'hd');view.root.updateMatrixWorld(true);
  const rootInverse=view.root.matrixWorld.clone().invert();
  const parts=gunParts(view).filter(p=>p.replace);
  const prepared=parts.map(({index,mesh})=>{
    const m=mesh.material as T.MeshStandardMaterial,finish=(m.userData.gunFinish??null) as GunFinishId|null;
    const toRoot=rootInverse.clone().multiply(mesh.matrixWorld);
    // In millimetres: three joins vertices within 0.01 units, which in metres averaged whole centimetres of a curve.
    const creased=toCreasedNormals(mesh.geometry.clone().scale(1000,1000,1000),T.MathUtils.degToRad(35)).scale(.001,.001,.001);
    const tile=(m.userData.surfaceMetersPerTile as number|undefined)??(finish?GUN_FINISHES[finish].tile:.1);
    const base=soupOf(creased);gunUVs(base,toRoot,tile);
    return {index,mesh,m,finish,toRoot,base};
  });
  const box=new T.Box3();
  for(const p of prepared){const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p.base.data.position,3));
    g.applyMatrix4(p.toRoot);g.computeBoundingBox();box.union(g.boundingBox!);}
  const grid=new OcclusionGrid(box,HD_AO.voxel),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
  for(const p of prepared){const s=p.base.data.position;
    for(let t=0;t<p.base.count;t+=3){
      a.fromArray(s,t*3).applyMatrix4(p.toRoot);b.fromArray(s,t*3+3).applyMatrix4(p.toRoot);c.fromArray(s,t*3+6).applyMatrix4(p.toRoot);
      grid.addTriangle(a,b,c);
    }}
  const dirs=hemisphere(HD_AO.rays),out:HdPart[]=[];
  for(const p of prepared){
    const dense=tessellate(p.base,hdEdge(id)),ao=new Float32Array(dense.count),normalMatrix=new T.Matrix3().getNormalMatrix(p.toRoot);
    const pos=new T.Vector3(),nrm=new T.Vector3();
    for(let i=0;i<dense.count;i++){
      pos.fromArray(dense.data.position,i*3).applyMatrix4(p.toRoot);nrm.fromArray(dense.data.normal,i*3).applyMatrix3(normalMatrix).normalize();
      ao[i]=occlusionAt(grid,pos,nrm,dirs,HD_AO.reach);
    }
    const g=new T.BufferGeometry();
    for(const [name,size] of ATTRS)g.setAttribute(name,new T.Float32BufferAttribute(dense.data[name],size));
    g.setAttribute('occlusion',new T.Float32BufferAttribute(ao,1));
    const indexed=weld(g);
    out.push({index:p.index,name:`part-${p.index}`,finish:p.finish,color:p.m.color.getHex(),roughness:p.m.roughness,metalness:p.m.metalness,geometry:indexed});
    log(`${id} part ${p.index} ${p.finish??p.m.name}: ${dense.count/3} triangles, ${indexed.getAttribute('position').count} vertices`);
  }
  return out;
}

/** Joins vertices whose every attribute matches (to 1/10 µm and 1e-5), keeping hard edges and UV seams. */
export function weld(g:T.BufferGeometry):T.BufferGeometry{
  const names=Object.keys(g.attributes),count=g.getAttribute('position').count,map=new Map<string,number>();
  const index:number[]=[],keep:number[]=[];
  for(let i=0;i<count;i++){
    const key=names.map(n=>{const a=g.getAttribute(n),q=n==='position'?1e7:1e5;const parts:number[]=[];
      for(let c=0;c<a.itemSize;c++)parts.push(Math.round(a.getComponent(i,c)*q));return parts.join(',');}).join('|');
    let at=map.get(key);if(at===undefined){at=keep.length;map.set(key,at);keep.push(i);}index.push(at);
  }
  const out=new T.BufferGeometry();
  for(const n of names){const a=g.getAttribute(n),data=new Float32Array(keep.length*a.itemSize);
    keep.forEach((src,i)=>{for(let c=0;c<a.itemSize;c++)data[i*a.itemSize+c]=a.getComponent(src,c);});out.setAttribute(n,new T.BufferAttribute(data,a.itemSize));}
  out.setIndex(new T.BufferAttribute(keep.length>65535?new Uint32Array(index):new Uint16Array(index),1));return out;
}

/** Groups parts, in order, into files of at most `limit` bytes of vertex and index data each. */
export function splitParts(parts:readonly HdPart[],limit:number):HdPart[][]{
  const groups:HdPart[][]=[[]];let size=0;
  for(const part of parts){
    const g=part.geometry,bytes=Object.values(g.attributes).reduce((n,a)=>n+(a.array as Float32Array).byteLength,0)+(g.index!.array as Uint16Array).byteLength;
    if(size+bytes>limit&&groups[groups.length-1].length){groups.push([]);size=0;}
    groups[groups.length-1].push(part);size+=bytes;
  }
  return groups;
}

/** glTF attribute names; three's GLTFLoader reads custom ones back lowercased (_wearlo, _wearhi, _occlusion). */
const GLTF_NAMES:Record<string,string>={position:'POSITION',normal:'NORMAL',uv:'TEXCOORD_0',wearLo:'_WEARLO',wearHi:'_WEARHI',occlusion:'_OCCLUSION'};

/** Writes the parts as a binary glTF 2.0 file: one node and mesh per part, named `part-<index>`. */
export function writeGlb(id:HdGunId,parts:readonly HdPart[],total:number):Uint8Array{
  const chunks:Uint8Array[]=[];let byteLength=0;
  const bufferViews:object[]=[],accessors:object[]=[],meshes:object[]=[],nodes:object[]=[],materials:object[]=[];
  const push=(data:ArrayBufferView,target:number)=>{
    const bytes=new Uint8Array(data.buffer,data.byteOffset,data.byteLength),pad=(4-byteLength%4)%4;
    if(pad){chunks.push(new Uint8Array(pad));byteLength+=pad;}
    bufferViews.push({buffer:0,byteOffset:byteLength,byteLength:bytes.byteLength,target});chunks.push(bytes);byteLength+=bytes.byteLength;
    return bufferViews.length-1;
  };
  const TYPES:Record<number,string>={1:'SCALAR',2:'VEC2',3:'VEC3'};
  for(const part of parts){
    const attributes:Record<string,number>={};
    for(const [name,gltf] of Object.entries(GLTF_NAMES)){
      const a=part.geometry.getAttribute(name) as T.BufferAttribute|undefined;if(!a)continue;
      const accessor:Record<string,unknown>={bufferView:push(a.array as Float32Array,34962),componentType:5126,count:a.count,type:TYPES[a.itemSize]};
      if(name==='position'){part.geometry.computeBoundingBox();const bb=part.geometry.boundingBox!;accessor.min=bb.min.toArray();accessor.max=bb.max.toArray();}
      accessors.push(accessor);attributes[gltf]=accessors.length-1;
    }
    const idx=part.geometry.index!;const wide=idx.array instanceof Uint32Array;
    accessors.push({bufferView:push(idx.array as Uint16Array,34963),componentType:wide?5125:5123,count:idx.count,type:'SCALAR'});
    const color=new T.Color(part.color);
    materials.push({name:part.finish??`part-${part.index}`,pbrMetallicRoughness:{baseColorFactor:[color.r,color.g,color.b,1],
      metallicFactor:part.metalness,roughnessFactor:part.roughness},extras:{finish:part.finish}});
    meshes.push({name:part.name,primitives:[{attributes,indices:accessors.length-1,material:materials.length-1}]});
    nodes.push({name:part.name,mesh:meshes.length-1,extras:{part:part.index}});
  }
  const json={asset:{version:'2.0',generator:'VALOPRAC HD gun export'},scene:0,scenes:[{name:id,nodes:nodes.map((_,i)=>i),
    extras:{gun:id,format:HD_FORMAT_VERSION,parts:total}}],nodes,meshes,materials,accessors,bufferViews,buffers:[{byteLength}]};
  const text=new TextEncoder().encode(JSON.stringify(json)),jsonLength=Math.ceil(text.byteLength/4)*4,binLength=Math.ceil(byteLength/4)*4;
  const out=new Uint8Array(12+8+jsonLength+8+binLength),view=new DataView(out.buffer);
  view.setUint32(0,0x46546c67,true);view.setUint32(4,2,true);view.setUint32(8,out.byteLength,true);
  view.setUint32(12,jsonLength,true);view.setUint32(16,0x4e4f534a,true);out.set(text,20);out.fill(0x20,20+text.byteLength,20+jsonLength);
  let at=20+jsonLength;view.setUint32(at,binLength,true);view.setUint32(at+4,0x004e4942,true);at+=8;
  for(const c of chunks){out.set(c,at);at+=c.byteLength;}
  return out;
}
