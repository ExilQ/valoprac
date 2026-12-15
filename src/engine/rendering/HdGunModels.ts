import * as T from 'three';
import {GUN_FINISHES,type GunFinishId} from '../../config/gunFinishes';
import type {Quality} from '../types';
import {applyEdgeWear,type EdgeWear} from './GunWear';
import type {WeaponVisual} from './WeaponView';

/**
 * 13.12: the HD gun models. Like eXiL's FORM STUDY rifles, every other gun has a large, dense model
 * file (public/models/arsenal-hd, made offline by HdGunExport): hundreds of thousands of triangles
 * with rounded, filleted edges, baked ambient occlusion and 1024 or 2048 px finish textures (bluing,
 * parkerizing, brushed steel, wood grain, polymer stipple...).
 *
 * The model replaces each part's geometry and material in place, so the procedural gun keeps its
 * groups, reload and bolt motion, arm grips and muzzle effects. Texture quality picks the maps:
 * Low keeps the procedural gun, Medium loads 1024 px maps and High and Ultra 2048 px maps.
 */
export const HD_GUN_DIR='models/arsenal-hd/';
export const hdTextureSize=(quality:Quality)=>quality==='low'?0:quality==='medium'?1024:2048;

/** The parts an HD model replaces, by the index the export and the game share. */
export function gunParts(view:WeaponVisual):{index:number;mesh:T.Mesh;replace:boolean}[]{
  const out:{index:number;mesh:T.Mesh;replace:boolean}[]=[];
  view.root.traverse(o=>{
    const mesh=o as T.Mesh;if(!mesh.isMesh||!mesh.userData.gunPart)return;
    const m=mesh.material as T.MeshStandardMaterial;
    const replace=mesh!==view.muzzle&&!Array.isArray(m)&&!!m.isMeshStandardMaterial&&!m.transparent;
    out.push({index:out.length,mesh,replace});
  });
  return out;
}

export interface HdGunManifest {
  guns:Record<string,{files:string[];bytes:number;parts:number;triangles:number}>;
}
export interface HdFinishManifest {
  sizes:number[];finishes:Partial<Record<GunFinishId,{albedoMean:[number,number,number];roughnessMean:number}>>;
}
export interface HdGunTemplate {id:string;total:number;parts:Map<number,T.BufferGeometry>;triangles:number}
interface GltfLike {scene:T.Object3D}

const RENAMES:Record<string,string>={_wearlo:'wearLo',_wearhi:'wearHi',_occlusion:'hdAo'};
/** Collects the `part-<index>` meshes of one gun's GLB files, with the game's attribute names. */
export function prepareHdGun(id:string,files:readonly GltfLike[]):HdGunTemplate|null{
  const parts=new Map<number,T.BufferGeometry>();let total=-1,triangles=0;
  for(const gltf of files){
    const extras=(gltf.scene.userData??{}) as {parts?:number;gun?:string};
    if(extras.gun!==undefined&&extras.gun!==id)return null;
    if(typeof extras.parts==='number')total=extras.parts;
    gltf.scene.traverse(o=>{
      const mesh=o as T.Mesh,match=/^part-(\d+)$/.exec(o.name);if(!mesh.isMesh||!match)return;
      const g=mesh.geometry;
      for(const [from,to] of Object.entries(RENAMES)){const a=g.getAttribute(from);if(a){g.setAttribute(to,a);g.deleteAttribute(from);}}
      if(!g.getAttribute('wearLo')||!g.getAttribute('hdAo'))return;
      g.name=`VALOPRAC HD ${id} ${o.name}`;parts.set(Number(match[1]),g);
      triangles+=(g.index?g.index.count:g.getAttribute('position').count)/3;
    });
  }
  return total>0&&parts.size?{id,total,parts,triangles}:null;
}

const srgbToLinear=(c:number)=>c<=.04045?c/12.92:Math.pow((c+.055)/1.055,2.4);
const NORMAL_STRENGTH:Record<string,number>={wood:.9,plastic:.85,rubber:.7};
const meanOf=(t:T.Texture|null|undefined,channels:number[],srgb:boolean)=>{
  const img=t?.image as {data?:ArrayLike<number>;width:number;height:number}|undefined;
  if(!img?.data||!img.width)return channels.map(()=>1);
  const n=img.width*img.height,stride=Math.round(img.data.length/n),sums=channels.map(()=>0);
  for(let i=0;i<n;i+=7)channels.forEach((c,k)=>{const v=img.data![i*stride+c]/255;sums[k]+=srgb?srgbToLinear(v):v;});
  return sums.map(s=>s/Math.ceil(n/7));
};

/** The finish textures at one size, loaded once and shared by every HD gun. */
export class HdFinishTextures {
  private readonly sets=new Map<string,{map:T.Texture;normal:T.Texture;rough:T.Texture}>();
  constructor(private readonly url:(file:string)=>string,private size:number,private readonly anisotropy:number,
    private readonly loader:(url:string)=>T.Texture=u=>new T.TextureLoader().load(u)){}
  get(finish:GunFinishId){
    let set=this.sets.get(finish);if(set)return set;
    const load=(kind:string,srgb:boolean)=>{
      const t=this.loader(this.url(`finishes/${finish}-${kind}-${this.size}.jpg`));
      t.name=`VALOPRAC HD ${finish} ${kind} ${this.size}`;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=this.anisotropy;
      t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;return t;
    };
    set={map:load('albedo',true),normal:load('normal',false),rough:load('rough',false)};this.sets.set(finish,set);return set;
  }
  /** Changes the size; materials given to `rebind` get the new maps. */
  setSize(size:number,rebind:(finish:GunFinishId)=>void){
    if(size===this.size||!size)return;const old=[...this.sets.entries()];this.sets.clear();this.size=size;
    for(const [finish] of old)rebind(finish as GunFinishId);
    for(const [,s] of old){s.map.dispose();s.normal.dispose();s.rough.dispose();}
  }
  dispose(){for(const s of this.sets.values()){s.map.dispose();s.normal.dispose();s.rough.dispose();}this.sets.clear();}
  /** Every map handed out so far. */
  all(){return [...this.sets.values()].flatMap(s=>[s.map,s.normal,s.rough]);}
  /** 13.0.12: resolves once every map handed out has its picture (or after `limitMs`, for a file that never comes). */
  async loaded(limitMs=20000){
    const end=performance.now()+limitMs,has=(t:T.Texture)=>t.version>0||((t.image as {width?:number}|undefined)?.width??0)>0;
    while(this.all().some(t=>!has(t))&&performance.now()<end)await new Promise(resolve=>setTimeout(resolve,50));
  }
}

/**
 * The HD version of a gun-finish material: the game material with the finish's large maps, the same
 * average colour and roughness, the same worn edges, and the baked occlusion darkening crevices.
 */
export function hdMaterial(game:T.MeshStandardMaterial,textures:HdFinishTextures,finishes:HdFinishManifest):T.MeshStandardMaterial{
  const finish=game.userData.gunFinish as GunFinishId,stats=finishes.finishes[finish];
  const m=game.clone();m.name=`${game.name} HD`;
  m.userData={...game.userData,surfaceMaterialManaged:false,hdGun:true};
  bindHdMaps(m,game,textures,stats);
  m.normalScale.setScalar(NORMAL_STRENGTH[GUN_FINISHES[finish].family]??.6);
  const wear=game.userData.edgeWear as EdgeWear|undefined;
  if(wear)applyEdgeWear(m,wear);else{m.onBeforeCompile=()=>{};m.customProgramCacheKey=()=>'';}
  const wearHook=m.onBeforeCompile,wearKey=m.customProgramCacheKey();
  m.onBeforeCompile=(shader,renderer)=>{
    wearHook.call(m,shader,renderer);
    shader.vertexShader='attribute float hdAo;\nvarying float vHdAo;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvHdAo=hdAo;');
    shader.fragmentShader='varying float vHdAo;\n'+shader.fragmentShader
      .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb*=mix(1.,vHdAo,.4);')
      .replace('#include <aomap_fragment>','#include <aomap_fragment>\nreflectedLight.indirectDiffuse*=vHdAo;reflectedLight.indirectSpecular*=mix(1.,vHdAo,.85);');
  };
  m.customProgramCacheKey=()=>`${wearKey}|hd-gun-ao`;
  return m;
}
function bindHdMaps(m:T.MeshStandardMaterial,game:T.MeshStandardMaterial,textures:HdFinishTextures,stats?:{albedoMean:number[];roughnessMean:number}){
  const finish=game.userData.gunFinish as GunFinishId,set=textures.get(finish);
  // Keep what the game gun shows on average: its colour times its own map's mean, now carried by the HD map.
  const gameAlbedo=meanOf(game.map,[0,1,2],true),hdAlbedo=stats?.albedoMean??[.8,.8,.8];
  m.color.setRGB(...[game.color.r,game.color.g,game.color.b].map((c,i)=>Math.min(1,c*gameAlbedo[i]/hdAlbedo[i])) as [number,number,number]);
  const gameRough=meanOf(game.roughnessMap,[1],false)[0];
  m.roughness=Math.min(1,game.roughness*gameRough/(stats?.roughnessMean??.8));
  m.map=set.map;m.normalMap=set.normal;m.roughnessMap=set.rough;m.needsUpdate=true;
}

/**
 * Puts an HD model on a gun built by the game. Returns the game geometries it took off (for the
 * caller to free), or null when the model does not match the gun (an older or newer export).
 */
export function applyHdGun(view:WeaponVisual,template:HdGunTemplate,material:(game:T.MeshStandardMaterial)=>T.Material|null){
  const parts=gunParts(view);if(parts.length!==template.total||view.root.userData.hdGun)return null;
  view.root.userData.hdGun=template.id;
  const replaced:T.BufferGeometry[]=[];
  for(const {index,mesh,replace} of parts){
    const g=template.parts.get(index);if(!replace||!g)continue;
    const game=mesh.material as T.MeshStandardMaterial,hd=game.userData.gunFinish?material(game):null;
    replaced.push(mesh.geometry);mesh.geometry=g;if(hd)mesh.material=hd;
    // Parts without a finish (sight inserts, accents) keep their material; it ignores the extra attributes.
  }
  return replaced;
}

/**
 * Loads HD guns for the game: the manifests once, each gun's files on request, and one HD material
 * per game material. Everything it loads is shared, so views never free it; dispose() does.
 */
export class HdGunLibrary {
  private manifests:Promise<{guns:HdGunManifest;finishes:HdFinishManifest}|null>|null=null;
  private readonly templates=new Map<string,Promise<HdGunTemplate|null>>();
  private readonly ready=new Map<string,HdGunTemplate>();
  private readonly materials=new Map<T.Material,T.MeshStandardMaterial>();
  private textures:HdFinishTextures|null=null;private finishes:HdFinishManifest|null=null;
  private disposed=false;
  constructor(private readonly base:string,private quality:Quality,private readonly anisotropy:number,
    private readonly parse:(data:ArrayBuffer)=>Promise<GltfLike>,private readonly fetcher:typeof fetch=(...a)=>fetch(...a)){}
  get enabled(){return hdTextureSize(this.quality)>0&&!this.disposed;}
  private url=(file:string)=>`${this.base}${HD_GUN_DIR}${file}`;
  private loadManifests(){
    return this.manifests??=Promise.all(['manifest.json','finishes/manifest.json'].map(f=>this.fetcher(this.url(f)).then(r=>r.ok?r.json():null)))
      .then(([guns,finishes])=>guns&&finishes?{guns:guns as HdGunManifest,finishes:finishes as HdFinishManifest}:null).catch(()=>null);
  }
  /** Starts loading a gun (once); resolves to its model, or null when it has none or loading failed. */
  load(id:string):Promise<HdGunTemplate|null>{
    if(!this.enabled)return Promise.resolve(null);
    let pending=this.templates.get(id);if(pending)return pending;
    pending=this.loadManifests().then(async manifests=>{
      const entry=manifests?.guns.guns[id];if(!manifests||!entry||this.disposed)return null;
      this.finishes=manifests.finishes;
      const files=await Promise.all(entry.files.map(f=>this.fetcher(this.url(f)).then(r=>{if(!r.ok)throw new Error(f);return r.arrayBuffer();})));
      const template=prepareHdGun(id,await Promise.all(files.map(this.parse)));
      if(template&&!this.disposed)this.ready.set(id,template);
      return template;
    }).catch(()=>null);
    this.templates.set(id,pending);return pending;
  }
  /** Puts the loaded model on `view`; returns the game geometries it replaced, or null. */
  upgrade(id:string,view:WeaponVisual){
    const template=this.ready.get(id);if(!template||!this.finishes||!this.enabled)return null;
    return applyHdGun(view,template,game=>this.hdMaterialFor(game));
  }
  private hdMaterialFor(game:T.MeshStandardMaterial){
    this.textures??=new HdFinishTextures(this.url,hdTextureSize(this.quality),this.anisotropy);
    let m=this.materials.get(game);if(!m){m=hdMaterial(game,this.textures,this.finishes!);this.materials.set(game,m);}return m;
  }
  /**
   * 13.0.12: what `upgrade` would put on each part of `view`, without changing it, so the renderer can compile the
   * shaders and upload the maps first. A gun that arrives in the middle of play then swaps in without a stall.
   */
  preview(id:string,view:WeaponVisual):{mesh:T.Mesh;geometry:T.BufferGeometry;material:T.Material}[]|null{
    const template=this.ready.get(id);if(!template||!this.finishes||!this.enabled||view.root.userData.hdGun)return null;
    const parts=gunParts(view);if(parts.length!==template.total)return null;
    const out:{mesh:T.Mesh;geometry:T.BufferGeometry;material:T.Material}[]=[];
    for(const {index,mesh,replace} of parts){
      const g=template.parts.get(index);if(!replace||!g)continue;
      const game=mesh.material as T.MeshStandardMaterial;out.push({mesh,geometry:g,material:game.userData.gunFinish?this.hdMaterialFor(game):game});
    }
    return out;
  }
  /** The finish maps in use, once their pictures have loaded. */
  async loadedTextures(){await this.textures?.loaded();return this.textures?.all()??[];}
  setQuality(quality:Quality){
    this.quality=quality;const size=hdTextureSize(quality);if(!size||!this.textures)return;
    this.textures.setSize(size,finish=>{for(const [game,m] of this.materials)
      if(game.userData.gunFinish===finish)bindHdMaps(m,game as T.MeshStandardMaterial,this.textures!,this.finishes?.finishes[finish]);});
  }
  dispose(){
    this.disposed=true;this.textures?.dispose();
    for(const m of this.materials.values())m.dispose();this.materials.clear();
    for(const t of this.ready.values())for(const g of t.parts.values())g.dispose();this.ready.clear();
  }
}
