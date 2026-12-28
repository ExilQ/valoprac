import {Color,type Matrix4} from 'three';
import {createBodySculpt,sample,BODY_FINISHES,type BodyVariant} from './bodySculpt';
import {surfaceNets} from './surfaceNets';
import {decimate} from './decimate';
import {encodeMesh} from './meshCodec';
import {BONE,BODY_BONE_COUNT} from './bodyRig';
import {BODY_ASSET_MAGIC,BODY_ASSET_VERSION,bodyTextureFiles,type BodyAssetHeader} from './bodyAsset';
import {buildAtlas,quantiseUv} from './bodyAtlas';
import type {FinishLooks} from './bodyTextures';
import type {Vec3} from './sdf';

/**
 * 13.11 offline bake of the sculpted body: polygonize the sculpt finely, simplify it into levels of
 * detail, skin every vertex, and pack it into public/models/field-agent-body.bin. Runs in the tests
 * (see character-body-1311.test.ts, BODY_BAKE=1 rebuilds the file); nothing here ships to the browser.
 */
/** Levels of detail (triangles): a close-up level near the camera, then three for distance. As in a game
 * character, the meshes carry the silhouette and the small relief lives in baked maps (bodyTextures.ts), one
 * atlas per textured level. The files are served as static assets on Cloudflare (25 MiB per file); the
 * ChatGPT Sites response Worker leaves /models/ out. */
/** 13.57: the two far levels, which Low draws, are a little under 10k and 3k so they keep 13.52's vertex count (the bot's
 * helmet, crest and pods split a few more atlas seams). */
export const BAKE={cell:.003,lods:[110000,36000,9500,2700],
  /** Atlas side (texels) of each level's normal map (13.57: the 36k level stays at 1024, so the lite release keeps its size). */
  textures:[4096,1024,512,256],
  /**
   * 13.57: side of each level's colour and occlusion/roughness/metalness maps. They carry finish borders and soft
   * shading, not relief, so the close-up levels keep them at half the normal map's side (a quarter of the memory);
   * the far levels, which Low draws, stay as they were in 13.52.
   */
  colorTextures:[2048,1024,512,256],
  /** Texels between atlas charts per level (filled by dilation, so mip levels do not bleed). */
  gutters:[12,8,6,4],
  /** Passes of neighbour averaging over the skin weights (about 1.5 cm of blending at this cell size). */
  weightSmoothing:31} as const;

export interface BakedLod {positions:Float32Array;normals:Float32Array;finish:Uint8Array;region:Uint8Array;bones:Uint8Array;weights:Uint8Array;indices:Uint32Array;
  /** For each vertex, its index in the level before (every level is cut down from the one before it). */
  kept:Uint32Array;
  /** Atlas texture coordinates (textured levels, after unwrapBody). */
  uv?:Float32Array;}

/** Soft share of each limb region at a point (regions' distances, softmin over ~1 cm). */
function regionShares(regions:Float64Array,out:Float64Array){
  let best=Infinity;for(const d of regions)best=Math.min(best,d);
  let sum=0;for(let r=0;r<6;r++){const w=Number.isFinite(regions[r])?Math.exp(-(regions[r]-best)/.009):0;out[r]=w<.03?0:w;sum+=out[r];}
  for(let r=0;r<6;r++)out[r]/=sum;
}
/** Share of a hinge given to its half-way helper bone (dual quaternion skinning keeps the rest of the volume). */
const HELPER=.5;
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};

/**
 * Bone weights of a rest-pose point for one region. Hinges blend through a half-turn helper over
 * `width` either side of the joint, so a bent knee or elbow keeps its volume.
 */
function regionWeights(region:number,x:number,y:number,z:number,add:(bone:number,w:number)=>void){
  const hinge=(e:number,width:number,parent:number,helper:number,child:number,w:number)=>{
    const t=smooth(-width,width,e);const mid=1-Math.abs(t*2-1);
    add(parent,w*(1-t)*(1-mid*HELPER));add(helper,w*mid*HELPER);add(child,w*t*(1-mid*HELPER));
  };
  const side=x<0?0:1;
  if(region===0){add(BONE.head,1);return;}
  if(region===1){
    const up=smooth(.86,.98,y),shoulder=smooth(.17,.25,Math.abs(x))*smooth(1.25,1.37,y)*.55;
    const hip=smooth(.86,.74,y)*smooth(.035,.11,Math.abs(x))*.55;
    add(y>1.02?BONE.chest:BONE.abdomen,up*(1-shoulder));add(side?BONE.shoulderRight:BONE.shoulderLeft,up*shoulder);
    add(BONE.pelvis,(1-up)*(1-hip));add(side?BONE.hipRight:BONE.hipLeft,(1-up)*hip);
    return;
  }
  if(region===2||region===3){
    const s=region===2?-1:1,bend=region===2?-.38:-.53,c=Math.cos(bend),n=Math.sin(bend);
    const py=y-.96,pz=z-.025,ly=c*py+n*pz;
    // Above the elbow `py` is positive, past it the forearm's own -Y grows: the bisector splits them.
    const e=(-ly-py)*.5;
    const upper=region===2?BONE.upperArmLeft:BONE.upperArmRight,fore=region===2?BONE.forearmLeft:BONE.forearmRight;
    const top=smooth(1.24,1.36,y)*smooth(.33,.24,x*s)*.6;
    hinge(e,.055,upper,region===2?BONE.elbowLeft:BONE.elbowRight,fore,1-top);
    add(region===2?BONE.shoulderLeft:BONE.shoulderRight,top);
    return;
  }
  const left=region===4,thigh=left?BONE.thighLeft:BONE.thighRight,shin=left?BONE.shinLeft:BONE.shinRight;
  const hip=smooth(.7,.8,y)*.55,foot=smooth(.19,.1,y)+(z>.05&&y<.13?smooth(.05,.09,z):0);
  const f=Math.min(1,foot);
  hinge(.42-y,.06,thigh,left?BONE.kneeLeft:BONE.kneeRight,shin,(1-hip)*(1-f));
  add(left?BONE.hipLeft:BONE.hipRight,hip*(1-f));add(left?BONE.footLeft:BONE.footRight,f);
}

/**
 * Polygonize, simplify and skin. `rest` is not needed: weights are laid out in the field rig's rest pose.
 * Finish borders are not kept as mesh edges (`finishBorders`): the colour maps draw them, so the
 * simplifier is free to spend its triangles on the shape.
 */
export function bakeBody(options:{cell?:number;lods?:readonly number[];finishBorders?:boolean;variant?:BodyVariant}={}):BakedLod[] {
  const sculpt=createBodySculpt(undefined,{variant:options.variant}),cell=options.cell??BAKE.cell;
  const net=surfaceNets((x,y,z,band)=>sculpt.evaluate(x,y,z,band),sculpt.bounds.min,sculpt.bounds.max,cell);
  const count=net.positions.length/3,finish=new Uint8Array(count),importance=new Float32Array(count);
  const bones=new Uint8Array(count*4),weights=new Uint8Array(count*4),share=new Float64Array(6),acc=new Float64Array(BODY_BONE_COUNT);
  const full=new Float32Array(count*BODY_BONE_COUNT),region=new Uint8Array(count);
  for(let i=0;i<count;i++){
    const x=net.positions[i*3],y=net.positions[i*3+1],z=net.positions[i*3+2];
    sculpt.evaluate(x,y,z);finish[i]=sample.finish;region[i]=sample.region;
    // The face keeps the most detail, the hands and boots next.
    importance[i]=y>1.56&&z>.03?14:y>1.45?4:y<.2||(y<1.0&&Math.abs(x)>.22)?2.5:1;
    regionShares(sample.regions,share);acc.fill(0);
    for(let r=0;r<6;r++)if(share[r]>0)regionWeights(r,x,y,z,(b,w)=>{acc[b]+=w*share[r];});
    let sum=0;for(let b=0;b<BODY_BONE_COUNT;b++)sum+=acc[b];
    for(let b=0;b<BODY_BONE_COUNT;b++)full[i*BODY_BONE_COUNT+b]=acc[b]/sum;
  }
  smoothWeights(full,net.indices,region,count,BAKE.weightSmoothing);
  for(let i=0;i<count;i++){for(let b=0;b<BODY_BONE_COUNT;b++)acc[b]=full[i*BODY_BONE_COUNT+b];writeInfluences(acc,bones,weights,i);}
  const lods:BakedLod[]=[];let source={positions:net.positions,normals:net.normals,finish,region,bones,weights,importance,indices:net.indices};
  for(const target of options.lods??BAKE.lods){
    const {indices,kept}=decimate({positions:source.positions,indices:source.indices,finish:source.finish,importance:source.importance,finishBorders:options.finishBorders??false},target);
    const pick=<T extends Float32Array|Uint8Array>(from:T,width:number,make:(n:number)=>T)=>{
      const out=make(kept.length*width);for(let i=0;i<kept.length;i++)for(let k=0;k<width;k++)out[i*width+k]=from[kept[i]*width+k];return out;};
    const next={positions:pick(source.positions,3,n=>new Float32Array(n)),normals:pick(source.normals,3,n=>new Float32Array(n)),
      finish:pick(source.finish,1,n=>new Uint8Array(n)),region:pick(source.region,1,n=>new Uint8Array(n)),
      bones:pick(source.bones,4,n=>new Uint8Array(n)),weights:pick(source.weights,4,n=>new Uint8Array(n)),
      importance:pick(source.importance,1,n=>new Float32Array(n)),indices};
    lods.push({positions:next.positions,normals:next.normals,finish:next.finish,region:next.region,bones:next.bones,weights:next.weights,indices,kept});
    source=next;
  }
  return lods;
}

/**
 * Averages each vertex's bone weights with its mesh neighbours, `passes` times, so weights change
 * gradually across the surface: no ridge or dent where one hand-placed region meets the next. The two
 * legs never share weights (their surfaces touch at the crotch), nor do the two arms.
 */
function smoothWeights(full:Float32Array,indices:Uint32Array,region:Uint8Array,count:number,passes:number){
  const W=BODY_BONE_COUNT,degree=new Uint32Array(count+1);
  const apart=(a:number,b:number)=>{const ra=region[a],rb=region[b];return (ra===4&&rb===5)||(ra===5&&rb===4)||(ra===2&&rb===3)||(ra===3&&rb===2);};
  for(let t=0;t<indices.length;t+=3)for(let k=0;k<3;k++)degree[indices[t+k]+1]+=2;
  for(let i=0;i<count;i++)degree[i+1]+=degree[i];
  const next=degree.slice(0,count),links=new Uint32Array(degree[count]);
  for(let t=0;t<indices.length;t+=3)for(let k=0;k<3;k++){const a=indices[t+k],b=indices[t+(k+1)%3];links[next[a]++]=b;links[next[b]++]=a;}
  let from:Float32Array=full,to:Float32Array=new Float32Array(full.length);
  for(let pass=0;pass<passes;pass++){
    for(let i=0;i<count;i++){
      let n=0;for(let b=0;b<W;b++)to[i*W+b]=0;
      for(let l=degree[i];l<degree[i+1];l++){const j=links[l];if(apart(i,j))continue;n++;for(let b=0;b<W;b++)to[i*W+b]+=from[j*W+b];}
      for(let b=0;b<W;b++)to[i*W+b]=n?.5*from[i*W+b]+.5*to[i*W+b]/n:from[i*W+b];
    }
    [from,to]=[to,from];
  }
  if(from!==full)full.set(from);
}

/** Four strongest influences, as bytes that sum to exactly 255. */
function writeInfluences(acc:Float64Array,bones:Uint8Array,weights:Uint8Array,i:number){
  const order=[...acc.keys()].sort((a,b)=>acc[b]-acc[a]).slice(0,4);
  let sum=0;for(const b of order)sum+=acc[b];
  let used=0;
  for(let k=0;k<4;k++){
    const b=order[k],w=k<3?Math.round(acc[b]/sum*255):255-used;
    bones[i*4+k]=b;weights[i*4+k]=Math.max(0,w);used+=Math.max(0,w);
  }
  if(used!==255)weights[i*4]+=255-used;
}

/** Cuts each textured level along its atlas charts: border vertices are split, every vertex gets its texture coordinate. */
export function unwrapBody(lods:readonly BakedLod[]):BakedLod[] {
  return lods.map((lod,i)=>{
    const size=(BAKE.textures as readonly number[])[i];if(!size)return lod;
    const atlas=buildAtlas({positions:lod.positions,indices:lod.indices,region:lod.region},size,BAKE.gutters[i]),from=atlas.source,n=from.length;
    const copy=<T extends Float32Array|Uint8Array>(src:T,width:number,make:(n:number)=>T)=>{
      const out=make(n*width);for(let v=0;v<n;v++)for(let k=0;k<width;k++)out[v*width+k]=src[from[v]*width+k];return out;};
    return {positions:copy(lod.positions,3,m=>new Float32Array(m)),normals:copy(lod.normals,3,m=>new Float32Array(m)),finish:copy(lod.finish,1,m=>new Uint8Array(m)),
      region:copy(lod.region,1,m=>new Uint8Array(m)),bones:copy(lod.bones,4,m=>new Uint8Array(m)),weights:copy(lod.weights,4,m=>new Uint8Array(m)),
      indices:atlas.indices,kept:Uint32Array.from(from,v=>lod.kept[v]),uv:atlas.uv};
  });
}

/** Per finish: the look's colour (linear, as the vertex colours), roughness and metalness. */
export function finishLooks(variant:BodyVariant='agent'):FinishLooks {
  const bytes=finishBytes(variant);
  return {palettes:[bytes.map(b=>[b[0]/255,b[1]/255,b[2]/255] as const)],roughness:bytes.map(b=>b[3]/255),metalness:bytes.map(b=>b[4]/255)};
}

/** Linear colour bytes of each finish in a look (13.57: the training bot's are its own, not a recolour). */
export function finishBytes(variant:BodyVariant='agent'){
  return BODY_FINISHES.map(f=>{const c=new Color(variant==='trainingBot'?f.bot:f.color);return [Math.round(c.r*255),Math.round(c.g*255),Math.round(c.b*255),
    Math.round(f.roughness*255),Math.round(f.metalness*255)];});
}

/** Position step (m): a quarter millimetre. */
const STEP=1/4000;
/**
 * Packs the levels: each level's triangles and positions through meshCodec (positions in STEP units), its
 * finish and skin bytes in the same vertex order, and for textured levels the 16-bit texture coordinates
 * and the names of its maps.
 */
export function encodeBody(lods:readonly BakedLod[],sourceHash:string,variant:BodyVariant='agent'):Uint8Array {
  const chunks:Uint8Array[]=[];let offset=0;const push=(bytes:Uint8Array)=>{chunks.push(bytes);const at=offset;offset+=bytes.byteLength;return at;};
  const header:BodyAssetHeader={magic:BODY_ASSET_MAGIC,version:BODY_ASSET_VERSION,sourceHash,boneCount:BODY_BONE_COUNT,finishes:finishBytes(variant),step:STEP,lods:[]};
  for(const lod of lods){
    const n=lod.positions.length/3,q=new Int32Array(n*3);
    for(let i=0;i<n*3;i++)q[i]=Math.round((lod.positions[i]-(i%3===1?.93:0))/STEP);
    const mesh=encodeMesh(lod.indices,q),m=mesh.vertices,finish=new Uint8Array(m),bones=new Uint8Array(m*4),weights=new Uint8Array(m*4);
    mesh.order.forEach((v,i)=>{finish[i]=lod.finish[v];for(let k=0;k<4;k++){bones[i*4+k]=lod.bones[v*4+k];weights[i*4+k]=lod.weights[v*4+k];}});
    header.lods.push({vertices:m,triangles:lod.indices.length/3,edges:push(mesh.edges),codes:push(mesh.codes),positions:push(mesh.positions),
      finish:push(finish),bones:push(bones),weights:push(weights)});
    if(lod.uv){
      const quantised=quantiseUv(lod.uv),uv=new Uint16Array(m*2);mesh.order.forEach((v,i)=>{uv[i*2]=quantised[v*2];uv[i*2+1]=quantised[v*2+1];});
      const level=header.lods[header.lods.length-1];level.uv=push(new Uint8Array(uv.buffer));
      const at=header.lods.length-1;
      level.texture={size:(BAKE.textures as readonly number[])[at],colorSize:(BAKE.colorTextures as readonly number[])[at],...bodyTextureFiles(at,variant)};
    }
  }
  const json=new TextEncoder().encode(JSON.stringify(header)),out=new Uint8Array(8+json.byteLength+offset);
  const view=new DataView(out.buffer);view.setUint32(0,0x31425056,true);view.setUint32(4,json.byteLength,true);
  out.set(json,8);let at=8+json.byteLength;for(const c of chunks){out.set(c,at);at+=c.byteLength;}
  return out;
}

/** Bounds of the sculpt (for tests). */
export function sculptBounds():{min:Vec3;max:Vec3}{return createBodySculpt().bounds;}
export const restPartMatrices=(parts:readonly {node:{matrixWorld:Matrix4}}[])=>parts.map(p=>p.node.matrixWorld.clone());
