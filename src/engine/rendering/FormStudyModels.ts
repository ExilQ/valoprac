import * as T from 'three';
import type {GripSpec} from './ViewmodelArms';
import {SUPPORT_THUMB_LIE,createArms} from './ViewmodelArms';
import {createMuzzleEffect,type MuzzleEffectSpec} from './MuzzleEffects';
import {SurfaceMaterialLibrary} from './SurfaceMaterials';
import {fetchGlb} from './glbFetch';
import {sharedTextures,type SharedTextureCache} from './sharedTextures';
import type {WeaponVisual} from './WeaponView';

/**
 * 13.11: eXiL's own FORM STUDY rifles (Ash, an AK-pattern rifle, and Slate, an
 * AR-pattern rifle with a carry handle) as the Vandal and Phantom viewmodels.
 *
 * The GLB files are eXiL's work, copied unchanged from the Form Study Motion
 * package (standard variant, 1024 px textures). On load each body is prepared for
 * the game rather than edited by hand:
 *  - mirrored to the real layout: both bodies came with their right-side parts
 *    (AK charging handle and selector, AR forward assist and ejection port) on
 *    the left. The markings are flipped back so they still read forwards;
 *  - turned into the viewmodel frame (forward -Z, metres) and split into the
 *    body and the magazine, so the reload pulls the magazine out of the well;
 *  - the glove mesh is left out: the game's arms close their fingers on the
 *    real surface of these bodies (ViewmodelArms ray-casts each finger).
 * The 13 motion clips are kept. The draw uses eXiL's Equip clip and the rest
 * pose adds the Idle breathing (see sampleFormStudyClip).
 */
export type FormStudyId='rifleA'|'rifleB';
export const FORM_STUDY_IDS:readonly FormStudyId[]=['rifleA','rifleB'];
export const isFormStudyId=(id:string):id is FormStudyId=>id==='rifleA'||id==='rifleB';

interface FormStudyConfig {
  name:'Ash'|'Slate';file:string;
  /** Sight points in the viewmodel frame (z forward is negative, metres): top of the rear notch's ears
   * and the front post tip, measured by ray-casting the bodies; ADS holds them level (equal height). */
  rearSight:[y:number,z:number];frontSight:[y:number,z:number];
  muzzle:[number,number,number];muzzleSpec:MuzzleEffectSpec;
  grips:[GripSpec,GripSpec];
}
// Firing hand on the shared pistol grip: its axis leans back 12 degrees (measured on the mesh).
const FIRING:GripSpec={center:[0,-.1,.1066],axis:[0,-.977,.211],side:[.72,.18,.67],toward:[0,0,-1],radius:.02,drop:.003,wrap:[58,232],
  wrist:[.044,-.15,.172],elbow:[.11,-.36,.42],trigger:[.009,-.05,.046],thumb:{along:-.05,turn:[-35,-150]}};
const support=(y:number,z:number,radius:number,shift:number):GripSpec=>({center:[0,y,z],axis:[0,0,1],side:[-.36,-.93,0],toward:[1,0,0],radius,wrap:[52,170],
  wrist:[-.03,-.072+shift,-.19+(z+.262)],elbow:[-.34,-.3+shift,.14+(z+.262)],thumb:{along:-.03,turn:[-28,-118],lie:SUPPORT_THUMB_LIE}});
export const FORM_STUDY:Record<FormStudyId,FormStudyConfig>={
  // AKM proportions: 0.90 m long, U-notch (6 mm) and post 5.5 cm over the bore, hand on the lower wooden handguard.
  rifleA:{name:'Ash',file:'models/form-study/Ash.glb',rearSight:[.0635,-.0445],frontSight:[.0645,-.4225],
    muzzle:[0,.009,-.482],muzzleSpec:{device:'slant',caliber:'rifle',hotRadius:.0115,hotLength:.06},
    grips:[FIRING,support(-.004,-.19,.028,0)]},
  // M16A1-style carry handle: rear sight (a 14 mm gap between ears) and front post 7 cm over the bore,
  // hand mid-way on the round handguard.
  rifleB:{name:'Slate',file:'models/form-study/Slate.glb',rearSight:[.1035,.126],frontSight:[.1075,-.3815],
    muzzle:[0,.0315,-.528],muzzleSpec:{device:'hider',caliber:'rifle',hotRadius:.012,hotLength:.06},
    grips:[FIRING,support(.0305,-.22,.033,.0285)]},
};

/** GLB frame (+X forward, +Y up, right side on -Z) to the viewmodel frame (-Z forward, +X right): x'=-z, z'=-x. */
export const FORM_STUDY_FRAME=new T.Matrix4().set(0,0,-1,0, 0,1,0,0, -1,0,0,0, 0,0,0,1);
const MARKINGS=new Set(['Ivory','Amber']);

export interface FormStudyPart {geometry:T.BufferGeometry;material:T.Material;magazine:boolean;name:string}
export interface FormStudyClip {duration:number;times:Float32Array;position:Float32Array;quaternion:Float32Array}
export interface FormStudyTemplate {
  id:FormStudyId;config:FormStudyConfig;parts:FormStudyPart[];clips:Map<string,FormStudyClip>;
  /** VWE 9.2: the same parts with about a third of the triangles (Minimum and Low), when the lite file loaded. */
  liteParts?:FormStudyPart[];
  /** The connected pieces near the two hands, each its own geometry: the arms close their fingers by
   * ray-casting, and one ray against a whole 10k-triangle body part took seconds per build. */
  handPieces:T.BufferGeometry[];
  /** ADS: height of the sight line over the weapon origin, and the pitch (rad) that levels it. */
  ads:{y:number;pitch:number};
}

/** Mirror-safe transform: positions, normals and tangents follow the matrix, winding and tangent sign flip with it. */
function transform(g:T.BufferGeometry,m:T.Matrix4){
  g.applyMatrix4(m);
  if(m.determinant()<0){
    const index=g.getIndex();
    if(index)for(let i=0;i<index.count;i+=3){const b=index.getX(i+1);index.setX(i+1,index.getX(i+2));index.setX(i+2,b);}
    const tangent=g.getAttribute('tangent');
    if(tangent&&tangent.itemSize===4)for(let i=0;i<tangent.count;i++)tangent.setW(i,-tangent.getW(i));
  }
  return g;
}

interface Piece {triangles:number[];box:T.Box3}
/** Connected pieces of an indexed mesh, vertices welded by position. */
export function meshPieces(g:T.BufferGeometry):Piece[]{
  const pos=g.getAttribute('position'),index=g.getIndex();if(!index)return [];
  const weld=new Int32Array(pos.count),key=new Map<string,number>();
  for(let i=0;i<pos.count;i++){const k=`${pos.getX(i).toFixed(5)} ${pos.getY(i).toFixed(5)} ${pos.getZ(i).toFixed(5)}`;
    let w=key.get(k);if(w===undefined){w=key.size;key.set(k,w);}weld[i]=w;}
  const parent=Int32Array.from({length:key.size},(_,i)=>i);
  const find=(a:number)=>{while(parent[a]!==a){parent[a]=parent[parent[a]];a=parent[a];}return a;};
  for(let t=0;t<index.count;t+=3){const a=find(weld[index.getX(t)]);parent[find(weld[index.getX(t+1)])]=a;parent[find(weld[index.getX(t+2)])]=a;}
  const pieces=new Map<number,Piece>(),v=new T.Vector3();
  for(let t=0;t<index.count;t+=3){const root=find(weld[index.getX(t)]);let p=pieces.get(root);if(!p)pieces.set(root,p={triangles:[],box:new T.Box3()});
    p.triangles.push(t/3);for(let k=0;k<3;k++)p.box.expandByPoint(v.fromBufferAttribute(pos,index.getX(t+k)));}
  return [...pieces.values()];
}

/** A copy of `g` holding only the given triangles (shares no buffers with `g`). */
function subset(g:T.BufferGeometry,triangles:number[]):T.BufferGeometry{
  const index=g.getIndex()!,out=new T.BufferGeometry(),map=new Map<number,number>(),order:number[]=[],tri:number[]=[];
  for(const t of triangles)for(let k=0;k<3;k++){const i=index.getX(t*3+k);let j=map.get(i);if(j===undefined){j=order.length;map.set(i,j);order.push(i);}tri.push(j);}
  for(const [name,attr] of Object.entries(g.attributes)){const a=attr as T.BufferAttribute,n=a.itemSize,array=new Float32Array(order.length*n);
    order.forEach((i,j)=>{for(let c=0;c<n;c++)array[j*n+c]=a.getComponent(i,c);});out.setAttribute(name,new T.BufferAttribute(array,n,a.normalized));}
  out.setIndex(tri);return out;
}

/** Markings would read backwards after the mirror: flip each side's set of them (all marking colours together) along the barrel. */
function unmirrorMarkings(geometries:T.BufferGeometry[]){
  const all=geometries.map(g=>({g,pieces:meshPieces(g)}));
  for(const side of [-1,1]){
    const box=new T.Box3(),onSide=(p:Piece)=>Math.sign(p.box.getCenter(new T.Vector3()).x)===side;
    for(const {pieces} of all)for(const p of pieces)if(onSide(p))box.union(p.box);
    if(box.isEmpty())continue;const c=(box.min.z+box.max.z)/2;
    for(const {g,pieces} of all){
      const index=g.getIndex()!,pos=g.getAttribute('position'),normal=g.getAttribute('normal'),seen=new Set<number>();
      for(const p of pieces)if(onSide(p))for(const t of p.triangles){
        for(let k=0;k<3;k++){const i=index.getX(t*3+k);if(seen.has(i))continue;seen.add(i);pos.setZ(i,2*c-pos.getZ(i));if(normal)normal.setZ(i,-normal.getZ(i));}
        const b=index.getX(t*3+1);index.setX(t*3+1,index.getX(t*3+2));index.setX(t*3+2,b);}
    }
  }
  for(const g of geometries){g.attributes.position.needsUpdate=true;g.index!.needsUpdate=true;}
}

/** The magazine: every piece inside the box of the parts that hang lowest in front of the grip. */
function magazineSplit(parts:{geometry:T.BufferGeometry;pieces:Piece[]}[]){
  const well=new T.Box3();
  for(const p of parts)for(const piece of p.pieces)if(piece.box.min.y<-.1&&piece.box.getCenter(new T.Vector3()).z<.01)well.union(piece.box);
  well.expandByScalar(.002);
  return (piece:Piece)=>!well.isEmpty()&&well.containsBox(piece.box);
}

/** Pieces farther than this from a grip centre cannot stop a finger. */
const HAND_REACH=.12;
export interface GltfLike {scene:T.Object3D;animations:T.AnimationClip[]}

/** The body and magazine parts of the Body node's meshes; `index` (VWE 9.2) swaps in another index buffer per mesh. */
function bodyParts(config:FormStudyConfig,body:T.Object3D,index?:(mesh:T.Mesh,i:number)=>T.BufferAttribute|null):FormStudyPart[]{
  const meshes:T.Mesh[]=[];body.traverse(o=>{if((o as T.Mesh).isMesh)meshes.push(o as T.Mesh);});
  const placed=meshes.map((mesh,i)=>{
    const material=mesh.material as T.Material,source=mesh.geometry.clone(),swap=index?.(mesh,i);if(swap)source.setIndex(swap);
    const geometry=transform(source,new T.Matrix4().multiplyMatrices(FORM_STUDY_FRAME,mesh.matrixWorld));
    if(!geometry.getIndex())geometry.setIndex(Array.from({length:geometry.getAttribute('position').count},(_,i)=>i));
    return {geometry,material,pieces:[] as Piece[]};
  });
  unmirrorMarkings(placed.filter(p=>MARKINGS.has(p.material.name)).map(p=>p.geometry));
  for(const p of placed)p.pieces=meshPieces(p.geometry);
  const inMagazine=magazineSplit(placed),parts:FormStudyPart[]=[];
  for(const p of placed){
    const mag:number[]=[],rest:number[]=[];for(const piece of p.pieces)(inMagazine(piece)?mag:rest).push(...piece.triangles);
    if(rest.length)parts.push({geometry:mag.length?subset(p.geometry,rest):p.geometry,material:p.material,magazine:false,name:`${config.name} ${p.material.name}`});
    if(mag.length)parts.push({geometry:subset(p.geometry,mag),material:p.material,magazine:true,name:`${config.name} magazine ${p.material.name}`});
    if(mag.length&&rest.length)p.geometry.dispose();
  }
  for(const part of parts){part.geometry.computeBoundingBox();part.geometry.computeBoundingSphere();}
  return parts;
}

/**
 * VWE 9.2: the lighter rifles for Minimum and Low. scripts/form-study-lite.mjs writes `<name>.lite.bin`
 * beside each GLB with meshoptimizer: per Body mesh, a simplified index buffer over the GLB's own
 * vertices (about a third of the triangles). Layout, little endian: 'VLOD', u32 version 1, u32 mesh
 * count, then per mesh u32 vertex count, u32 full index count, u32 lite index count and the lite
 * indices (u16 under 65536 vertices, else u32; each list padded to 4 bytes).
 */
export interface FormStudyLiteMesh {vertices:number;fullIndices:number;indices:Uint16Array|Uint32Array}
export function parseFormStudyLite(data:ArrayBuffer):FormStudyLiteMesh[]|null{
  if(data.byteLength<12)return null;
  const view=new DataView(data);if(String.fromCharCode(...new Uint8Array(data,0,4))!=='VLOD'||view.getUint32(4,true)!==1)return null;
  const out:FormStudyLiteMesh[]=[];let o=12;
  for(let m=view.getUint32(8,true);m>0;m--){
    if(o+12>data.byteLength)return null;
    const vertices=view.getUint32(o,true),fullIndices=view.getUint32(o+4,true),count=view.getUint32(o+8,true),wide=vertices>=65536;o+=12;
    const bytes=count*(wide?4:2);if(o+bytes>data.byteLength||count%3)return null;
    const indices=wide?new Uint32Array(data.slice(o,o+bytes)):new Uint16Array(data.slice(o,o+bytes));
    for(let i=0;i<count;i++)if(indices[i]>=vertices)return null;
    out.push({vertices,fullIndices,indices});o+=Math.ceil(bytes/4)*4;
  }
  return o===data.byteLength?out:null;
}

/** Turn a loaded FORM STUDY GLB into a viewmodel template (no GPU work; runs in tests too). */
export function prepareFormStudy(id:FormStudyId,gltf:GltfLike,lite?:readonly FormStudyLiteMesh[]|null):FormStudyTemplate{
  const config=FORM_STUDY[id],body=gltf.scene.getObjectByName('Body');
  if(!body)throw new Error(`${config.name}: no Body node`);
  gltf.scene.updateMatrixWorld(true);
  const parts=bodyParts(config,body);
  // A lite file made from another version of the GLB is ignored: every mesh must match it.
  const meshes:T.Mesh[]=[];body.traverse(o=>{if((o as T.Mesh).isMesh)meshes.push(o as T.Mesh);});
  const fits=(mesh:T.Mesh,i:number)=>{const g=mesh.geometry,m=lite?.[i],n=g.getAttribute('position').count;
    return !!m&&m.vertices===n&&m.fullIndices===(g.index?.count??n);};
  const liteParts=lite&&lite.length===meshes.length&&meshes.every(fits)?bodyParts(config,body,(_,i)=>new T.BufferAttribute(lite[i].indices.slice(),1)):undefined;
  const hands=config.grips.map(g=>new T.Vector3(...g.center)),handPieces:T.BufferGeometry[]=[];
  for(const part of parts)for(const piece of meshPieces(part.geometry))if(hands.some(h=>piece.box.distanceToPoint(h)<HAND_REACH)){
    const g=subset(part.geometry,piece.triangles);for(const name of Object.keys(g.attributes))if(name!=='position'&&name!=='normal')g.deleteAttribute(name);
    g.computeBoundingSphere();handPieces.push(g);}
  const clips=new Map<string,FormStudyClip>();
  for(const clip of gltf.animations){
    const position=clip.tracks.find(t=>t.name.endsWith('.position')),quaternion=clip.tracks.find(t=>t.name.endsWith('.quaternion'));
    if(!position||!quaternion||position.times.length!==quaternion.times.length)continue;
    clips.set(clip.name,{duration:clip.duration,times:Float32Array.from(position.times),position:Float32Array.from(position.values),quaternion:Float32Array.from(quaternion.values)});
  }
  // Level the sight line at ADS: pitch about the origin until notch and post tip are at one height.
  // Rotating by +pitch about X lifts the muzzle, so a front post that sits higher needs a negative pitch.
  const [ry,rz]=config.rearSight,[fy,fz]=config.frontSight,pitch=Math.atan((fy-ry)/(fz-rz));
  const c=Math.cos(pitch),s=Math.sin(pitch),y=fy*c-fz*s;
  return {id,config,parts,liteParts,clips,handPieces,ads:{y,pitch}};
}

const templates=new Map<FormStudyId,FormStudyTemplate>();
export const formStudyTemplate=(id:string)=>isFormStudyId(id)?templates.get(id)??null:null;
export function registerFormStudy(template:FormStudyTemplate){templates.set(template.id,template);}
export function clearFormStudy(){templates.clear();textures.clear();}
/** VWE 5.1: Ash and Slate share six images; the build moves them into shared files and both rifles use one texture each. */
const textures:SharedTextureCache=new Map();

/** VWE 9.2: how long the prepared GLB waits for a lite file still loading (it is fetched alongside, 58-82 KB). */
export const FORM_STUDY_LITE_WAIT_MS=1500;
/** VWE 9.2: the lite indices; null (full rifle everywhere) when the file is missing or does not parse. */
async function fetchFormStudyLite(url:string):Promise<FormStudyLiteMesh[]|null>{
  try{const response=await fetch(url);return response.ok?parseFormStudyLite(await response.arrayBuffer()):null;}catch{return null;}
}
/** Fetch and prepare one rifle (browser only). Resolves to null if the file cannot be loaded. */
export async function loadFormStudy(id:FormStudyId,base='/'):Promise<FormStudyTemplate|null>{
  const known=templates.get(id);if(known)return known;
  try{
    const {GLTFLoader}=await import('three/examples/jsm/loaders/GLTFLoader.js');
    const url=base+FORM_STUDY[id].file,lite=fetchFormStudyLite(url.replace(/\.glb$/,'.lite.bin'));
    const gltf=await new GLTFLoader().register(sharedTextures(textures)).parseAsync(await fetchGlb(url),url.slice(0,url.lastIndexOf('/')+1));
    // The lite file is optional: once the GLB is in, a slow one is given up so the full rifle is never held back.
    const template=prepareFormStudy(id,gltf,await Promise.race([lite,new Promise<null>(done=>setTimeout(()=>done(null),FORM_STUDY_LITE_WAIT_MS))]));
    registerFormStudy(template);return template;
  }catch(error){console.warn(`FORM STUDY ${FORM_STUDY[id].name} not loaded; the built-in model stays.`,error);return null;}
}

/** GLB-frame clip transform to the viewmodel frame (same mirror as the mesh). */
const FRAME3=new T.Matrix3().setFromMatrix4(FORM_STUDY_FRAME),rotation=new T.Matrix4(),rotated=new T.Matrix3(),q=new T.Quaternion(),v=new T.Vector3();
/** Unit scale of the clips' translations (the GLB's ViewModel node). */
export const FORM_STUDY_CLIP_SCALE=.16;
/**
 * Pose of a clip at `time` seconds in the viewmodel frame, relative to the rest
 * pose (the Motion node rests at the origin). Linear between keys, as authored.
 */
export function sampleFormStudyClip(clip:FormStudyClip,time:number,out:{position:T.Vector3;quaternion:T.Quaternion}){
  const n=clip.times.length,t=T.MathUtils.clamp(time,clip.times[0],clip.times[n-1]);
  let i=0;while(i<n-2&&clip.times[i+1]<t)i++;
  const span=clip.times[i+1]-clip.times[i],k=span>0?(t-clip.times[i])/span:0;
  v.set(clip.position[i*3]+(clip.position[i*3+3]-clip.position[i*3])*k,clip.position[i*3+1]+(clip.position[i*3+4]-clip.position[i*3+1])*k,
    clip.position[i*3+2]+(clip.position[i*3+5]-clip.position[i*3+2])*k).multiplyScalar(FORM_STUDY_CLIP_SCALE);
  out.position.copy(v).applyMatrix3(FRAME3);
  q.fromArray(clip.quaternion,i*4).slerp(new T.Quaternion().fromArray(clip.quaternion,i*4+4),k);
  // R' = F R F^-1 (F is its own inverse).
  rotated.setFromMatrix4(rotation.makeRotationFromQuaternion(q)).premultiply(FRAME3).multiply(FRAME3);
  out.quaternion.setFromRotationMatrix(rotation.setFromMatrix3(rotated));
  return out;
}

/**
 * The game viewmodel for a prepared FORM STUDY rifle: eXiL's body and magazine
 * (each build gets its own copies, so disposing one view leaves the template),
 * the game's arms closing on its pistol grip and handguard, and the muzzle flash,
 * smoke and heat at the real muzzle. There are no separate iron sight parts:
 * the sights are part of eXiL's body, so `sights` stays empty.
 */
export function createFormStudyVisual(template:FormStudyTemplate,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,
 material:(m:T.Material)=>T.Material,surfaceLibrary?:SurfaceMaterialLibrary):WeaponVisual{
  const surfaces=surfaceLibrary??new SurfaceMaterialLibrary(),{id,config}=template;
  const root=new T.Group(),sights=new T.Group(),magazine=new T.Group(),cylinder=new T.Group(),hammer=new T.Group();
  root.name=`VALOPRAC ${id} ${config.name} (FORM STUDY by eXiL)`;sights.name='open sight posts';magazine.name='magazine';cylinder.name='revolver cylinder';hammer.name='hammer';
  // The gun's parts sit in `gun` so an inspect can turn it while the arms keep their shoulders.
  const gun=new T.Group();gun.name='gun';root.add(gun);gun.add(sights,magazine,cylinder,hammer);
  const copies=new Map<T.Material,T.Material>();
  const place=(part:FormStudyPart)=>{
    let surface=copies.get(part.material);if(!surface){surface=material(part.material.clone());copies.set(part.material,surface);}
    const mesh=new T.Mesh(geometry(part.geometry.clone()),surface);mesh.name=part.name;(part.magazine?magazine:gun).add(mesh);return mesh;
  };
  const full=template.parts.map(place);
  const accent=material(surfaces.material('painted-metal',{tint:0x6e6a60,roughness:.49,metalness:.6})) as T.MeshStandardMaterial;accent.emissive.set(0x000000);
  // The fingers close on the real pieces near each hand: the merged body parts are hidden while the arms
  // are built and the separate hand pieces stand in for them (same surfaces, far fewer triangles per ray).
  const bodies=gun.children.filter(o=>(o as T.Mesh).isMesh),stand=new T.Group(),probe=new T.MeshBasicMaterial();
  for(const b of bodies)b.visible=false;magazine.visible=false;root.add(stand);
  for(const g of template.handPieces)stand.add(new T.Mesh(g,probe));
  const arms=createArms(root,id,geometry,material,surfaces,config.grips);
  root.remove(stand);probe.dispose();for(const b of bodies)b.visible=true;magazine.visible=true;
  // VWE 9.2: the lite parts (same surfaces) wait hidden beside the full ones until Minimum or Low asks for them.
  const lite=(template.liteParts??[]).map(part=>{const mesh=place(part);mesh.name+=' lite';mesh.visible=false;return mesh;});
  const effect=createMuzzleEffect(config.muzzleSpec,geometry,material),muzzle=effect.mesh;gun.add(muzzle);muzzle.position.set(...config.muzzle);
  return {root,sights,magazine,cylinder,hammer,muzzle,muzzleEffect:effect,accent,animate(time,speed,reload,kick,ads){arms.animate(time,speed,reload,kick,ads);},
    inspect(position,quaternion){if(!position){gun.position.set(0,0,0);gun.quaternion.identity();arms.hold(null);return;}
      gun.position.copy(position);gun.quaternion.copy(quaternion??gun.quaternion.identity());gun.updateMatrix();arms.hold(gun.matrix);},
    lite:lite.length?on=>{for(const m of full)m.visible=!on;for(const m of lite)m.visible=on;}:undefined,
    dispose(){arms.dispose();if(!surfaceLibrary)surfaces.dispose();}};
}
