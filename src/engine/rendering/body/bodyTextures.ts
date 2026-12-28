import {deflateSync} from 'node:zlib';
import type {BufferGeometry} from 'three';
import {rasterTriangle} from './bodyAtlas';
import type {BodyAsset} from './bodyAsset';
import {createBodySculpt,sample,type BodyVariant} from './bodySculpt';
import {BAKE} from './bodyBake';

/**
 * 13.12 texture bake for the sculpted body (bake time only, Node). Every texel of a level's atlas is
 * traced back to the sculpt: the texel's point on the level's triangles is pulled onto the sculpted
 * surface, and the sculpt's own gradient there (with its fine detail switched on) becomes the normal.
 * The mesh only has to carry the silhouette; seams, stitching, webbing, hair strands and boot treads
 * live in the maps, as in a game character:
 *  - normal: tangent-space normal (RGB, green along +v, i.e. down the image), in the frame the browser
 *    rebuilds from the same normals and tangents;
 *  - orm: R ambient occlusion, G roughness, B metalness of the finish;
 *  - albedo: one colour map per palette (the agent's own colours, the training bot's), sRGB.
 * Finish borders are sampled four times per texel so they stay smooth when magnified.
 */
export interface TextureSource {
  positions:Float32Array;normals:Float32Array;tangents:Float32Array;uv:Float32Array;indices:Uint32Array;
}
export interface FieldWithFinish {evaluate(x:number,y:number,z:number,band?:number):number;}
/** Per finish: linear colour per palette, roughness and metalness (0 to 1). */
export interface FinishLooks {palettes:readonly (readonly (readonly [number,number,number])[])[];roughness:readonly number[];metalness:readonly number[];}
export interface BakedMaps {size:number;normal:Uint8Array;orm:Uint8Array;albedo:Uint8Array[];}

/** Occlusion probe heights (m) along the normal, nearest first. */
const AO_STEPS=[.006,.017,.031,.048,.067];
const GRADIENT_STEP=.00025;
/** Sub-texel offsets (in texels, along the tangent and bitangent) where the finish is sampled. */
const SUBSAMPLES=[[-.25,-.25],[.25,-.25],[-.25,.25],[.25,.25]] as const;
const toSrgb=(c:number)=>Math.round(255*(c<=.0031308?c*12.92:1.055*Math.pow(c,1/2.4)-.055));

export function bakeMaps(source:TextureSource,size:number,field:FieldWithFinish,finishOf:()=>number,looks:FinishLooks,gutter:number):BakedMaps {
  const {positions:P,normals:N,tangents:Tn,uv,indices}=source,texels=size*size,palettes=looks.palettes.length;
  const normal=new Uint8Array(texels*3),orm=new Uint8Array(texels*3),albedo=looks.palettes.map(()=>new Uint8Array(texels*3)),covered=new Uint8Array(texels);
  const f=(x:number,y:number,z:number)=>field.evaluate(x,y,z,.03);
  const corner=[0,0,0],colour=new Float64Array(palettes*3);
  for(let t=0;t<indices.length;t+=3){
    const a=indices[t],b=indices[t+1],c=indices[t+2];
    // Metres per texel on this triangle (world area over atlas area).
    const ex=P[b*3]-P[a*3],ey=P[b*3+1]-P[a*3+1],ez=P[b*3+2]-P[a*3+2],fx=P[c*3]-P[a*3],fy=P[c*3+1]-P[a*3+1],fz=P[c*3+2]-P[a*3+2];
    const world=Math.hypot(ey*fz-ez*fy,ez*fx-ex*fz,ex*fy-ey*fx),texture=Math.abs((uv[b*2]-uv[a*2])*(uv[c*2+1]-uv[a*2+1])-(uv[c*2]-uv[a*2])*(uv[b*2+1]-uv[a*2+1]))*size*size;
    const texel=texture>0?Math.sqrt(world/texture):0;
    rasterTriangle(uv[a*2]*size,uv[a*2+1]*size,uv[b*2]*size,uv[b*2+1]*size,uv[c*2]*size,uv[c*2+1]*size,(x,y,wa,wb,wc)=>{
      const at=y*size+x;if(x>=size||y>=size)return;
      corner[0]=wa;corner[1]=wb;corner[2]=wc;
      let px=0,py=0,pz=0,nx=0,ny=0,nz=0,tx=0,ty=0,tz=0,bx=0,by=0,bz=0;
      for(let k=0;k<3;k++){const v=indices[t+k],w=corner[k];
        px+=P[v*3]*w;py+=P[v*3+1]*w;pz+=P[v*3+2]*w;
        const vnx=N[v*3],vny=N[v*3+1],vnz=N[v*3+2],vtx=Tn[v*4],vty=Tn[v*4+1],vtz=Tn[v*4+2],hand=Tn[v*4+3];
        nx+=vnx*w;ny+=vny*w;nz+=vnz*w;tx+=vtx*w;ty+=vty*w;tz+=vtz*w;
        bx+=(vny*vtz-vnz*vty)*hand*w;by+=(vnz*vtx-vnx*vtz)*hand*w;bz+=(vnx*vty-vny*vtx)*hand*w;}
      let l=Math.hypot(nx,ny,nz);nx/=l;ny/=l;nz/=l;l=Math.hypot(tx,ty,tz);tx/=l;ty/=l;tz/=l;l=Math.hypot(bx,by,bz);bx/=l;by/=l;bz/=l;
      // Onto the sculpt along the interpolated normal.
      for(let k=0;k<4;k++){const d=Math.max(-.01,Math.min(.01,f(px,py,pz)));px-=nx*d;py-=ny*d;pz-=nz*d;}
      const e=GRADIENT_STEP;
      const k1=f(px+e,py-e,pz-e),k2=f(px-e,py-e,pz+e),k3=f(px-e,py+e,pz-e),k4=f(px+e,py+e,pz+e);
      let gx=k1-k2-k3+k4,gy=-k1-k2+k3+k4,gz=-k1+k2-k3+k4;l=Math.hypot(gx,gy,gz)||1;gx/=l;gy/=l;gz/=l;
      // Finish: four points around the texel centre in the surface plane.
      colour.fill(0);let rough=0,metal=0;
      for(const [du,dv] of SUBSAMPLES){
        field.evaluate(px+(tx*du+bx*dv)*texel,py+(ty*du+by*dv)*texel,pz+(tz*du+bz*dv)*texel,.03);const id=finishOf();
        for(let p=0;p<palettes;p++)for(let k=0;k<3;k++)colour[p*3+k]+=looks.palettes[p][id][k]/SUBSAMPLES.length;
        rough+=looks.roughness[id]/SUBSAMPLES.length;metal+=looks.metalness[id]/SUBSAMPLES.length;
      }
      for(let p=0;p<palettes;p++)for(let k=0;k<3;k++)albedo[p][at*3+k]=toSrgb(colour[p*3+k]);
      let occlusion=0,weight=1;
      for(const h of AO_STEPS){occlusion+=(h-Math.min(h,f(px+gx*h,py+gy*h,pz+gz*h)))*weight;weight*=.75;}
      orm[at*3]=Math.round(Math.max(0,Math.min(1,1-occlusion*8))*255);orm[at*3+1]=Math.round(rough*255);orm[at*3+2]=Math.round(metal*255);
      // Tangent-space coordinates c with T*c.x + B*c.y + N*c.z along the sculpt normal (Cramer's rule).
      const det=tx*(by*nz-bz*ny)-bx*(ty*nz-tz*ny)+nx*(ty*bz-tz*by);
      let cx=(gx*(by*nz-bz*ny)-bx*(gy*nz-gz*ny)+nx*(gy*bz-gz*by))/det;
      let cy=(tx*(gy*nz-gz*ny)-gx*(ty*nz-tz*ny)+nx*(ty*gz-tz*gy))/det;
      let cz=(tx*(by*gz-bz*gy)-bx*(ty*gz-tz*gy)+gx*(ty*bz-tz*by))/det;
      l=Math.hypot(cx,cy,cz)||1;cx/=l;cy/=l;cz/=l;if(cz<.05){cz=.05;l=Math.hypot(cx,cy,cz);cx/=l;cy/=l;cz/=l;}
      normal[at*3]=Math.round((cx*.5+.5)*255);normal[at*3+1]=Math.round((cy*.5+.5)*255);normal[at*3+2]=Math.round((cz*.5+.5)*255);
      covered[at]=1;
    });
  }
  dilate([normal,orm,...albedo],covered,size,gutter);
  // Texels no chart reaches: flat normal, no occlusion.
  for(let at=0;at<texels;at++)if(!covered[at]&&normal[at*3+2]===0){normal[at*3]=128;normal[at*3+1]=128;normal[at*3+2]=255;orm[at*3]=255;}
  return {size,normal,orm,albedo};
}

/** Bakes the maps of every textured level of a decoded asset (the exact positions, normals, tangents and
 * coordinates the browser draws), from the sculpt with its fine detail on. */
export function bakeBodyTextures(asset:BodyAsset,looks:FinishLooks,variant:BodyVariant='agent',levels?:readonly number[]):{level:number;maps:BakedMaps}[] {
  const sculpt=createBodySculpt(undefined,{detail:true,variant}),out:{level:number;maps:BakedMaps}[]=[];
  asset.lods.forEach((geometry:BufferGeometry,level)=>{
    const texture=geometry.userData.texture as {size:number}|undefined;if(!texture||(levels&&!levels.includes(level)))return;
    const array=(name:string)=>geometry.getAttribute(name).array as Float32Array;
    const source={positions:array('position'),normals:array('normal'),tangents:array('bodyTangent'),uv:array('bodyUv'),indices:Uint32Array.from(geometry.index!.array)};
    out.push({level,maps:bakeMaps(source,texture.size,sculpt,()=>sample.finish,looks,BAKE.gutters[level])});
  });
  return out;
}

/** Grows chart edges into the gutter (averaging covered neighbours) so filtering and mip levels never blend in empty texels. */
function dilate(maps:readonly Uint8Array[],covered:Uint8Array,size:number,passes:number){
  let front=covered.slice();
  const sum=new Float64Array(maps.length*3);
  for(let pass=0;pass<passes;pass++){
    const next=front.slice();let grew=0;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const at=y*size+x;if(front[at])continue;
      let n=0;sum.fill(0);
      for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[1,-1],[-1,1]]){
        const xx=x+dx,yy=y+dy;if(xx<0||yy<0||xx>=size||yy>=size)continue;const o=yy*size+xx;if(!front[o])continue;
        n++;maps.forEach((m,i)=>{sum[i*3]+=m[o*3];sum[i*3+1]+=m[o*3+1];sum[i*3+2]+=m[o*3+2];});}
      if(!n)continue;
      maps.forEach((m,i)=>{m[at*3]=Math.round(sum[i*3]/n);m[at*3+1]=Math.round(sum[i*3+1]/n);m[at*3+2]=Math.round(sum[i*3+2]/n);});
      next[at]=1;grew++;
    }
    front=next;if(!grew)break;
  }
  covered.set(front);
}

const CRC=(()=>{const t=new Uint32Array(256);for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}return t;})();
function crc32(bytes:Uint8Array){let c=0xffffffff;for(const b of bytes)c=CRC[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}

/** Minimal PNG writer: 8-bit RGB, Paeth filter on every row, no colour profile (the bytes are data). */
export function encodePng(width:number,height:number,rgb:Uint8Array){
  const row=width*3,raw=new Uint8Array((row+1)*height);
  for(let y=0;y<height;y++){
    raw[y*(row+1)]=4;
    for(let i=0;i<row;i++){
      const x=rgb[y*row+i],a=i>=3?rgb[y*row+i-3]:0,b=y>0?rgb[(y-1)*row+i]:0,c=i>=3&&y>0?rgb[(y-1)*row+i-3]:0;
      const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);
      raw[y*(row+1)+1+i]=(x-(pa<=pb&&pa<=pc?a:pb<=pc?b:c))&255;
    }
  }
  const chunk=(type:string,data:Uint8Array)=>{
    const out=new Uint8Array(12+data.length),view=new DataView(out.buffer);view.setUint32(0,data.length);
    for(let i=0;i<4;i++)out[4+i]=type.charCodeAt(i);out.set(data,8);view.setUint32(8+data.length,crc32(out.subarray(4,8+data.length)));return out;
  };
  const ihdr=new Uint8Array(13),hv=new DataView(ihdr.buffer);hv.setUint32(0,width);hv.setUint32(4,height);ihdr[8]=8;ihdr[9]=2;
  const parts=[Uint8Array.from([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),chunk('IDAT',new Uint8Array(deflateSync(raw,{level:9}))),chunk('IEND',new Uint8Array(0))];
  const out=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let at=0;for(const p of parts){out.set(p,at);at+=p.length;}
  return out;
}

/**
 * 13.58: halves an RGB map (2x2 box filter) until it is `to` texels square; colour maps average in linear light.
 * The atlas coordinates are fractions, so the smaller map lines up with the normal map it was baked with.
 */
export function shrinkMap(rgb:Uint8Array,size:number,to:number,srgb:boolean):Uint8Array {
  const lin=new Float32Array(256);for(let i=0;i<256;i++){const c=i/255;lin[i]=srgb?(c<=.04045?c/12.92:((c+.055)/1.055)**2.4):c;}
  let src=rgb,n=size;
  while(n>to){
    const h=n/2,out=new Uint8Array(h*h*3);
    for(let y=0;y<h;y++)for(let x=0;x<h;x++)for(let k=0;k<3;k++){
      const a=((y*2)*n+x*2)*3+k,b=a+3,c=a+n*3,d=c+3,v=(lin[src[a]]+lin[src[b]]+lin[src[c]]+lin[src[d]])/4;
      out[(y*h+x)*3+k]=srgb?toSrgb(v):Math.round(v*255);
    }
    src=out;n=h;
  }
  return src;
}
