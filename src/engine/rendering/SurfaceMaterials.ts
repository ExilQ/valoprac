import type {ArenaPatternSpec,SurfacePatternStyle} from '../../config/arenaPatterns';
import * as T from 'three';
import {VISUAL_MATERIALS,type VisualMaterialId} from '../../config/materials';
import type {Quality} from '../types';
import {generateSurfacePixels,weathers} from './ProceduralSurfaces';
import {applyEdgeWear,type EdgeWear} from './GunWear';
import {BAKED_LARGE_SET_SHARE,BAKED_SURFACE_GPU_BUDGET,BAKED_SURFACE_ROOT,bakedSetGpuBytes,loadBakedTexture,pickBakedSet,
  type BakedSurfaceManifest,type BakedSurfaceSet,type BakedTextureLoader} from './BakedSurfaces';
export type {VisualMaterialId} from '../../config/materials';

export {SURFACE_QUALITY} from '../../config/surfaceQuality';
import {SURFACE_DETAIL_SIZE,SURFACE_QUALITY,surfaceHasNormal} from '../../config/surfaceQuality';
import {installParallaxChunks,parallaxDefine} from './ParallaxSurfaces';

installParallaxChunks();
export interface SurfaceMaterialOptions extends ArenaPatternSpec {
  tint?:T.ColorRepresentation;
  vertexColors?:boolean;
  roughness?:number;
  metalness?:number;
  normalStrength?:number;
  emissive?:T.ColorRepresentation;
  emissiveIntensity?:number;
  polygonOffset?:boolean;
  polygonOffsetFactor?:number;
  polygonOffsetUnits?:number;
  depthWrite?:boolean;
  /** Explicit sheet glass only; architectural coatings and optics stay opaque. */
  transparent?:boolean;
  opacity?:number;
  /** 13.11: a clear lacquer or polish over the base (oiled wood, polished bluing). */
  clearcoat?:number;
  clearcoatRoughness?:number;
  /** 13.11: worn edges (see GunWear); only geometry carrying wearLo/wearHi shows it. */
  wear?:EdgeWear;
}
interface TextureSet {base:T.Texture;roughness:T.Texture|null;normal:T.Texture|null;bytes:number;}
interface BakedRecord {set:BakedSurfaceSet;bytes:number;maps?:TextureSet;failed?:boolean;}
interface CachedMaterial {id:VisualMaterialId;value:T.MeshStandardMaterial;normalStrength:number;pattern?:SurfacePatternStyle;}

/** Renderer-scoped ownership. Texture sets are shared per family; tint variants
 * share programs and maps. Quality changes rebind existing materials, then free
 * the previous maps, so changing presets does not grow a historical cache. */
export class SurfaceMaterialLibrary {
  private quality:Quality;
  private readonly anisotropy:number;
  private readonly maxVariants:number;
  private readonly scalarLow:boolean;
  private detail:boolean;
  private readonly textures=new Map<string,TextureSet>();
  private readonly materials=new Map<string,CachedMaterial>();
  private disposed=false;
  private baked:{manifest:BakedSurfaceManifest;load:BakedTextureLoader;root:string}|null=null;
  private readonly bakedSets=new Map<string,BakedRecord>();
  constructor(options:{quality?:Quality;anisotropy?:number;maxVariants?:number;scalarLow?:boolean;detail?:boolean}={}){
    this.detail=options.detail??false;
    this.quality=options.quality??'high';this.anisotropy=Math.max(1,options.anisotropy??4);this.maxVariants=options.maxVariants??256;this.scalarLow=options.scalarLow??false;
  }
  material(id:VisualMaterialId,tintOrOptions:T.ColorRepresentation|SurfaceMaterialOptions={}):T.MeshStandardMaterial {
    if(this.disposed)throw new Error('SurfaceMaterialLibrary has been disposed');
    const d=VISUAL_MATERIALS[id];if(!d)throw new RangeError(`Unknown visual material: ${id}`);
    const o:SurfaceMaterialOptions=typeof tintOrOptions==='object'&&!(tintOrOptions instanceof T.Color)?tintOrOptions:{tint:tintOrOptions as T.ColorRepresentation};
    const color=new T.Color(o.tint??d.color),emissive=new T.Color(o.emissive??0),roughness=T.MathUtils.clamp(o.roughness??d.roughness,0,1),metalness=T.MathUtils.clamp(o.metalness??d.metalness,0,1),normalStrength=o.normalStrength??d.normalStrength;
    const opacity=T.MathUtils.clamp(o.opacity??1,0,1);
    const wear=o.wear&&o.wear.amount>0?o.wear:undefined,coat=T.MathUtils.clamp(o.clearcoat??0,0,1);
    const key=JSON.stringify([id,color.getHex(),coat,o.clearcoatRoughness,wear,!!o.vertexColors,roughness,metalness,normalStrength,emissive.getHex(),o.emissiveIntensity??1,!!o.polygonOffset,o.polygonOffsetFactor??0,o.polygonOffsetUnits??0,o.depthWrite??true,!!o.transparent,opacity,o.surfacePattern,o.metersPerTile]);
    const cached=this.materials.get(key);if(cached)return cached.value;
    if(this.materials.size>=this.maxVariants)throw new RangeError(`Surface material variant budget (${this.maxVariants}) exceeded`);
    const params:T.MeshStandardMaterialParameters={color,roughness,metalness,vertexColors:!!o.vertexColors,emissive,emissiveIntensity:o.emissiveIntensity??1,polygonOffset:!!o.polygonOffset,polygonOffsetFactor:o.polygonOffsetFactor??0,polygonOffsetUnits:o.polygonOffsetUnits??0,depthWrite:o.depthWrite??true,transparent:!!o.transparent,opacity};
    const value=coat>0?new T.MeshPhysicalMaterial({...params,clearcoat:coat,clearcoatRoughness:o.clearcoatRoughness??.25}):new T.MeshStandardMaterial(params);
    if(wear)applyEdgeWear(value,wear);
    value.name=`VALOPRAC ${id}`;
    value.userData.visualMaterialId=id;
    value.userData.materialFamily=id;
    value.userData.surfaceMaterialManaged=true;
    value.userData.surfacePattern=o.surfacePattern;
    value.userData.surfaceMetersPerTile=o.metersPerTile??d.metersPerTile;
    // Default glass is an opaque coating/optic finish. Explicit physical sheet
    // glass can opt into standard alpha blending without transmission passes.
    const entry={id,value,normalStrength,pattern:o.surfacePattern};this.bind(entry);this.materials.set(key,entry);return value;
  }
  setQuality(quality:Quality){
    if(this.disposed||this.quality===quality)return;
    const old=[...this.textures.values()];this.textures.clear();this.quality=quality;
    // Baked sets the new quality no longer picks free their budget before rebinding. A set it still
    // picks is kept only while the kept sets fit the new budget (in material order); the rest free
    // their maps and those materials fall back to procedural maps until a set fits again.
    const keep=new Set<string>();let kept=0;
    for(const entry of this.materials.values())for(const c of this.bakedCandidates(entry)){
      const r=this.bakedSets.get(c.base);if(!r)continue;
      if(keep.has(c.base))break;
      if(r.failed){keep.add(c.base);break;}
      if(kept+r.bytes<=this.bakedLimit(c.size)){keep.add(c.base);kept+=r.bytes;break;}
    }
    for(const [key,record] of this.bakedSets)if(!keep.has(key)){this.bakedSets.delete(key);if(record.maps)old.push(record.maps);}
    for(const entry of this.materials.values())this.bind(entry);
    for(const maps of old)this.disposeTextures(maps);
  }
  /** VWE 7.3: weathered, larger Low and Medium maps. Minimum turns it off to keep its 32px maps. */
  setDetail(on:boolean){
    if(this.disposed||this.detail===on)return;
    const old=[...this.textures.values()];this.textures.clear();this.detail=on;
    for(const entry of this.materials.values())this.bind(entry);
    for(const maps of old)this.disposeTextures(maps);
  }
  /** Switches High and Ultra to baked maps as each set loads; the procedural maps stay as the fallback. */
  useBakedSurfaces(manifest:BakedSurfaceManifest,load:BakedTextureLoader=loadBakedTexture,root=BAKED_SURFACE_ROOT){
    if(this.disposed)return;
    this.baked={manifest,load,root};
    for(const entry of this.materials.values())this.bind(entry);
  }
  /** Sets this material may use at the current quality, largest first. */
  private bakedCandidates(entry:CachedMaterial){
    const best=this.baked&&pickBakedSet(this.baked.manifest,entry.id,entry.pattern,this.quality);if(!best)return [];
    return this.baked!.manifest.sets.filter(s=>s.family===best.family&&s.pattern===best.pattern&&s.size<=best.size).sort((a,b)=>b.size-a.size);
  }
  /** Budget a set of this size may fill: 2048px sets stop at a share so later families still get 1024px. */
  private bakedLimit(size:number){const budget=BAKED_SURFACE_GPU_BUDGET[this.quality];return size>1024?budget*BAKED_LARGE_SET_SHARE:budget;}
  /** The largest loaded set, or the largest one that still fits the budget (2048 falls back to 1024).
   * A set kept from a lower quality stays bound while a larger one that now fits loads in its place. */
  private bakedMaps(entry:CachedMaterial):TextureSet|null {
    const candidates=this.bakedCandidates(entry),records=candidates.map(c=>this.bakedSets.get(c.base));
    const shown=records.find(r=>r?.maps)?.maps??null,top=records.findIndex(r=>!!r);
    if(top===0)return shown;
    const current=top>0?records[top]!:null;
    // Wait while the chosen set loads; a failed set stays settled so it is not retried every rebind.
    if(current&&(!current.maps||current.failed))return shown;
    const reserved=[...this.bakedSets.values()].reduce((n,r)=>n+(r.failed?0:r.bytes),0)-(current?.bytes??0);
    const set=candidates.slice(0,current?top:undefined).find(c=>reserved+bakedSetGpuBytes(c.size)<=this.bakedLimit(c.size));
    if(!set)return shown;
    const created:BakedRecord={set,bytes:bakedSetGpuBytes(set.size)};this.bakedSets.set(set.base,created);void this.loadBaked(created);
    return shown;
  }
  private async loadBaked(record:BakedRecord){
    const b=this.baked!,{set}=record,url=(name:string)=>`${b.root}${name}?v=${b.manifest.bytes}`;
    let maps:T.Texture[]=[];
    try{maps=await Promise.all([b.load(url(set.base)),b.load(url(set.normal)),b.load(url(set.rough))]);}
    catch{record.failed=true;return;}
    const [base,normal,roughness]=maps as [T.Texture,T.Texture,T.Texture];
    if(this.disposed||this.bakedSets.get(set.base)!==record){for(const t of maps)t.dispose();return;}
    const anisotropy=Math.min(SURFACE_QUALITY[this.quality].anisotropy,this.anisotropy);
    for(const [t,space,channel] of [[base,T.SRGBColorSpace,'base'],[normal,T.NoColorSpace,'normal'],[roughness,T.NoColorSpace,'roughness']] as const){
      // The baker writes rows in the procedural maps' order (v = 0 on the first row), so no flip.
      t.name=`VALOPRAC baked ${set.family}${set.pattern?':'+set.pattern:''} ${channel} ${set.size}`;
      t.flipY=false;t.colorSpace=space;t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=anisotropy;
      t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.needsUpdate=true;
    }
    normal.userData.valopracHeight=set.height===true;
    record.maps={base,normal,roughness,bytes:record.bytes};
    for(const entry of this.materials.values())if(this.bakedCandidates(entry).includes(set))this.bind(entry);
    // A smaller set of the same family that this one replaced is freed once nothing shows it.
    const bound=new Set([...this.materials.values()].map(e=>e.value.map));
    for(const [key,r] of this.bakedSets)if(r!==record&&r.maps&&r.set.family===set.family&&r.set.pattern===set.pattern&&r.set.size<set.size&&!bound.has(r.maps.base)){
      this.bakedSets.delete(key);this.disposeTextures(r.maps);}
  }
  private bind(entry:CachedMaterial){
    const scalar=this.scalarLow&&this.quality==='low'&&!entry.pattern;
    const maps=scalar?null:this.bakedMaps(entry)??this.textureSet(entry.id,entry.pattern),m=entry.value;
    m.userData.bakedSurface=maps?.base.name.startsWith('VALOPRAC baked')?maps.base.name:undefined;
    m.map=maps?.base??null;m.roughnessMap=maps?.roughness??null;m.normalMap=maps?.normal??null;m.normalScale.setScalar(entry.normalStrength);
    // VWE 8.4: Ultra marches the baked height field (normal map alpha) on masonry, concrete and plaster.
    const pom=this.quality==='ultra'&&maps?.normal?.userData.valopracHeight?parallaxDefine(entry.id,m.userData.surfaceMetersPerTile):null;
    const defined=m as T.MeshStandardMaterial&{defines?:Record<string,unknown>};defined.defines??={};
    if(pom)defined.defines.VALOPRAC_POM=pom;else delete defined.defines.VALOPRAC_POM;
    m.userData.materialSignature=JSON.stringify([entry.id,entry.pattern,this.quality,m.roughness,m.metalness,entry.normalStrength,m.vertexColors,m.transparent,m.opacity,m.depthWrite,m.polygonOffset,m.polygonOffsetFactor,m.polygonOffsetUnits,m.emissive.getHex(),m.emissiveIntensity,m.side,(m as T.MeshPhysicalMaterial).clearcoat??0,m.userData.edgeWear??null,m.userData.bakedSurface,pom]);
    m.needsUpdate=true;
  }
  private textureSet(id:VisualMaterialId,pattern?:SurfacePatternStyle){
    const key=pattern?`${id}:${pattern}`:id;
    const cached=this.textures.get(key);if(cached)return cached;
    const detailSize=this.detail&&weathers(id)?SURFACE_DETAIL_SIZE[this.quality]:undefined;
    const q={...SURFACE_QUALITY[this.quality],size:detailSize??SURFACE_QUALITY[this.quality].size,normal:surfaceHasNormal(this.quality,id)};
    const pixels=generateSurfacePixels(id,q.size,q,pattern,!!detailSize);
    const create=(data:Uint8Array,colorSpace:T.ColorSpace,channel:string,format:T.PixelFormat=T.RGBAFormat)=>{
      const texture=new T.DataTexture(data,q.size,q.size,format,T.UnsignedByteType);
      texture.name=`VALOPRAC ${key} ${channel} ${q.size}${detailSize?' weathered':''}`;
      texture.colorSpace=colorSpace;
      texture.wrapS=texture.wrapT=T.RepeatWrapping;
      texture.magFilter=T.LinearFilter;
      texture.minFilter=T.LinearMipmapLinearFilter;
      texture.generateMipmaps=true;
      texture.anisotropy=Math.min(q.anisotropy,this.anisotropy);
      if(detailSize)texture.repeat.set(.5,.5);
      texture.needsUpdate=true;
      return texture;
    };
    const base=create(pixels.base,T.SRGBColorSpace,'base');
    const roughness=pixels.roughness?create(pixels.roughness,T.NoColorSpace,'roughness',T.RGFormat):null;
    const normal=pixels.normal?create(pixels.normal,T.NoColorSpace,'normal'):null;
    const levelBytes=pixels.base.byteLength+(pixels.roughness?.byteLength??0)+(pixels.normal?.byteLength??0);
    const maps={base,roughness,normal,bytes:Math.ceil(levelBytes*4/3)};
    this.textures.set(key,maps);return maps;
  }
  stats(){return {quality:this.quality,detail:this.detail,
    scalarLowFallback:this.scalarLow&&this.quality==='low',materialCount:this.materials.size,
    textureSets:this.textures.size,textureCount:[...this.textures.values()].reduce((n,t)=>n+1+Number(!!t.roughness)+Number(!!t.normal),0),
    estimatedTextureBytes:[...this.textures.values()].reduce((n,t)=>n+t.bytes,0),maxMaterialVariants:this.maxVariants,disposed:this.disposed,
    ...this.bakedStats()};}
  private bakedStats(){const ready=[...this.bakedSets.values()].filter(r=>r.maps);
    return {bakedTextureSets:ready.length,bakedTextureBytes:ready.reduce((n,r)=>n+r.bytes,0)};}
  private disposeTextures(maps:TextureSet){maps.base.dispose();maps.roughness?.dispose();maps.normal?.dispose();}
  dispose(){if(this.disposed)return;
    for(const entry of this.materials.values())entry.value.dispose();
    for(const maps of this.textures.values())this.disposeTextures(maps);
    for(const record of this.bakedSets.values())if(record.maps)this.disposeTextures(record.maps);
    this.bakedSets.clear();
    this.materials.clear();
    this.textures.clear();
    this.disposed=true;}
}

/** Only call for renderer-owned geometry. The transform defines meter space;
 * changing UVs never changes vertex positions, normals, indices or collisions. */
export function writeWorldScaleUV(geometry:T.BufferGeometry,metersPerTile=1,transform?:T.Matrix4):T.BufferGeometry {
  if(!(metersPerTile>0&&Number.isFinite(metersPerTile)))throw new RangeError('metersPerTile must be positive');
  const positions=geometry.getAttribute('position'),normals=geometry.getAttribute('normal');if(!positions)return geometry;
  const uv=new Float32Array(positions.count*2),p=new T.Vector3(),n=new T.Vector3(),normalMatrix=transform?new T.Matrix3().getNormalMatrix(transform):null;
  for(let i=0;i<positions.count;i++){
    p.fromBufferAttribute(positions,i);if(transform)p.applyMatrix4(transform);
    if(normals)n.fromBufferAttribute(normals,i);else n.set(0,1,0);
    if(normalMatrix)n.applyMatrix3(normalMatrix).normalize();
    const ax=Math.abs(n.x),ay=Math.abs(n.y),az=Math.abs(n.z);
    if(ay>=ax&&ay>=az){uv[i*2]=p.x/metersPerTile;uv[i*2+1]=p.z/metersPerTile;}
    else if(ax>=az){uv[i*2]=p.z/metersPerTile;uv[i*2+1]=p.y/metersPerTile;}
    else {uv[i*2]=p.x/metersPerTile;uv[i*2+1]=p.y/metersPerTile;}
  }
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geometry.userData.surfaceMetersPerTile=metersPerTile;return geometry;
}
/** Safe default for immutable/shared geometry, including canonical hit meshes. */
export function applyWorldScaleUV(geometry:T.BufferGeometry,metersPerTile=1,transform?:T.Matrix4){return writeWorldScaleUV(geometry.clone(),metersPerTile,transform);}
