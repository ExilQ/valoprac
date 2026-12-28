import { Color, DataTexture, EquirectangularReflectionMapping, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace } from 'three';

/**
 * 12.63 painted sky (equirectangular, generated once per map).
 *
 * Before: a 128×64 texture holding a linear zenith→horizon blend with one faint
 * band, so the sky read as a flat backdrop and stretched to several screen
 * pixels per texel. Now, at 1024×512:
 *  - the gradient follows elevation non-linearly: a narrow bright haze band at
 *    the horizon and a deeper zenith, like Rayleigh scattering looks;
 *  - the sun sits in the real sun direction (the one that casts the shadows),
 *    as a small disc with a tight glow and a wide warm halo;
 *  - soft stylised clouds on a cloud plane (they flatten and thin toward the
 *    horizon), lit on the side facing the sun by a two-sample density gradient;
 *  - below the horizon a darker band, so nothing bright shows under far walls.
 * Everything is deterministic per map (seeded value noise), so screenshots and
 * replays look the same every time, and it costs nothing per frame.
 */
export interface SkyOptions {
 /** Direction toward the sun (any length); omitted: no sun disc. */
 sun?:{x:number;y:number;z:number};
 sunColor?:number;
 /** Cloud cover, 0 (clear) to 1 (overcast). */
 clouds?:number;
 seed?:number;
 width?:number;
}

/** Cloud cover per map; maps not listed use DEFAULT_CLOUDS. */
export const SKY_CLOUDS:Readonly<Record<string,number>>={
 icebox:.22,summit:.2,bind:.18,breeze:.46,abyss:.55,corrode:.5,pearl:.42,lotus:.44,sunset:.36,haven:.34,
};
export const DEFAULT_CLOUDS=.34;

const fade=(t:number)=>t*t*t*(t*(t*6-15)+10);
const smooth=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

/** Seeded 2-D value noise with quintic interpolation, plus fBm. */
function noise2(seed:number){
 const SIZE=256,table=new Float32Array(SIZE*SIZE);
 let s=(seed*2654435761)>>>0||1;
 for(let i=0;i<table.length;i++){s^=s<<13;s>>>=0;s^=s>>>17;s^=s<<5;s>>>=0;table[i]=s/4294967296;}
 const at=(x:number,y:number)=>table[(y&(SIZE-1))*SIZE+(x&(SIZE-1))];
 const value=(x:number,y:number)=>{const xi=Math.floor(x),yi=Math.floor(y),u=fade(x-xi),v=fade(y-yi);
  const a=at(xi,yi),b=at(xi+1,yi),c=at(xi,yi+1),d=at(xi+1,yi+1);
  return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;};
 return (x:number,y:number,octaves:number)=>{let sum=0,amp=.5,norm=0;
  for(let o=0;o<octaves;o++){sum+=value(x,y)*amp;norm+=amp;amp*=.5;
   // Rotate between octaves so the lattice does not line up.
   const nx=x*1.6+y*1.2+17.1,ny=-x*1.2+y*1.6+3.7;x=nx;y=ny;}
  return sum/norm;};
}

/**
 * 12.64: generated skies are kept for the last few maps (pixels only; each
 * call still returns its own texture), so retrying or reopening a map skips
 * the generation. 2 MB each, 8 MB at the High and Ultra width.
 */
const SKY_CACHE_SIZE=2,skyCache=new Map<string,Uint8Array>();
export function arenaSky(zenith:number,horizon:number,options:SkyOptions={}) {
 const width=options.width??1024,height=width/2;
 const key=JSON.stringify([zenith,horizon,options.sun??null,options.sunColor??null,options.clouds??null,options.seed??null,width]);
 let bytes=skyCache.get(key);
 if(bytes){skyCache.delete(key);skyCache.set(key,bytes);}
 else{bytes=paintSky(zenith,horizon,options,width,height);skyCache.set(key,bytes);
  while(skyCache.size>SKY_CACHE_SIZE)skyCache.delete(skyCache.keys().next().value!);}
 const texture=new DataTexture(bytes,width,height,RGBAFormat);
 texture.name='VALOPRAC painted sky';
 texture.mapping=EquirectangularReflectionMapping;
 texture.colorSpace=SRGBColorSpace;
 texture.magFilter=LinearFilter;
 texture.minFilter=LinearMipmapLinearFilter;texture.generateMipmaps=true;
 texture.needsUpdate=true;
 return texture;
}
function paintSky(zenith:number,horizon:number,options:SkyOptions,width:number,height:number){
 const bytes=new Uint8Array(width*height*4);
 // Linear-light colours as plain triples; the inner loop stays allocation- and call-free.
 const rgb=(c:Color)=>[c.r,c.g,c.b] as [number,number,number];
 const topC=new Color(zenith),edgeC=new Color(horizon),sunC=new Color(options.sunColor??0xfff2dc);
 const top=rgb(topC),edge=rgb(edgeC),sun=rgb(sunC),white:[number,number,number]=[1,.99,.96];
 const below=rgb(edgeC.clone().multiplyScalar(.72)),haze=rgb(edgeC.clone().lerp(new Color(0xffffff),.18));
 const cloudLit=rgb(edgeC.clone().lerp(new Color(0xffffff),.72).lerp(sunC,.18)),cloudShade=rgb(topC.clone().lerp(edgeC,.55).multiplyScalar(.86));
 // Linear → sRGB byte lookup (4096 steps is finer than 8-bit output).
 const LUT=new Uint8Array(4097);for(let i=0;i<=4096;i++){const v=i/4096;LUT[i]=Math.round(255*(v<=.0031308?v*12.92:1.055*Math.pow(v,1/2.4)-.055));}
 const cover=Math.min(1,Math.max(0,options.clouds??DEFAULT_CLOUDS)),fbm=noise2(options.seed??1);
 let sx=0,sy=1,sz=0,hasSun=false;
 if(options.sun){const l=Math.hypot(options.sun.x,options.sun.y,options.sun.z);if(l>0){sx=options.sun.x/l;sy=options.sun.y/l;sz=options.sun.z/l;hasSun=true;}}
 // Sun direction on the cloud plane, for the lit-edge offset.
 const sunPlane=Math.hypot(sx,sz)||1,lx=sx/sunPlane*.06,lz=sz/sunPlane*.06;
 // 13.51: a narrower edge and one more octave give the clouds a shape; before, a wide
 // edge over four octaves left them as soft smears.
 const threshold=.64-cover*.32;
 const cosA=new Float32Array(width),sinA=new Float32Array(width);
 for(let column=0;column<width;column++){const a=((column+.5)/width-.5)*2*Math.PI;cosA[column]=Math.cos(a);sinA[column]=Math.sin(a);}
 // Clouds are soft, so their density and lighting are solved on a half-resolution
 // grid (a quarter of the noise work) and sampled bilinearly per pixel.
 const cw=width/2,ch=height/2,cloudAmount=new Float32Array(cw*ch),cloudLight=new Float32Array(cw*ch);
 if(cover>0)for(let y=0;y<ch;y++){
  const e=((y+.5)/ch-.5)*Math.PI,dy=Math.sin(e),ce=Math.cos(e);
  if(dy<=.02)continue;
  const k=1/(dy+.16),cloudFade=smooth(.03,.2,dy);
  for(let x=0;x<cw;x++){
   const a=((x+.5)/cw-.5)*2*Math.PI,dx=Math.cos(a)*ce,dz=Math.sin(a)*ce;
   // Cloud plane: coordinates grow toward the horizon, so clouds flatten and
   // shrink there; the offset in k caps that growth so the horizon does not
   // turn into sub-texel noise, and clouds fade out before it.
   const px=dx*k*.62+11.3,pz=dz*k*.62-7.9;
   // A gentle domain warp rounds the blobs into cumulus shapes (a strong one makes streaks).
   const warp=(fbm(px*.45+3.1,pz*.45-1.7,2)-.5)*.55;
   const d=fbm(px+warp,pz-warp,6),density=smooth(threshold,threshold+.13,d)*cloudFade;
   if(density<=.002)continue;
   // Thinner toward the sun means light gets through: that side is the lit edge.
   const toward=fbm(px+warp+lx*k,pz-warp+lz*k,5);
   cloudAmount[y*cw+x]=density*.88;cloudLight[y*cw+x]=Math.min(1,Math.max(0,.62+(d-toward)*5.5));
  }
 }
 const sampleCloud=(u:number,v:number,out:number[])=>{
  const x=u*cw-.5,y=Math.min(ch-1,Math.max(0,v*ch-.5)),x0=Math.floor(x),y0=Math.floor(y),fx=x-x0,fy=y-y0;
  const xa=(x0%cw+cw)%cw,xb=(xa+1)%cw,ya=y0,yb=Math.min(ch-1,y0+1);
  const i00=ya*cw+xa,i10=ya*cw+xb,i01=yb*cw+xa,i11=yb*cw+xb;
  const w00=(1-fx)*(1-fy),w10=fx*(1-fy),w01=(1-fx)*fy,w11=fx*fy;
  const t=cloudAmount[i00]*w00+cloudAmount[i10]*w10+cloudAmount[i01]*w01+cloudAmount[i11]*w11;
  // Light weighted by density so empty neighbours do not darken cloud edges.
  const lw=cloudAmount[i00]*w00*cloudLight[i00]+cloudAmount[i10]*w10*cloudLight[i10]+cloudAmount[i01]*w01*cloudLight[i01]+cloudAmount[i11]*w11*cloudLight[i11];
  out[0]=t;out[1]=t>1e-6?lw/t:0;
 };
 const cloudSample=[0,0],q=(x:number)=>LUT[Math.min(4096,Math.max(0,Math.round(x*4096)))];
 let r=0,g=0,b=0;
 const mix=(c:readonly number[],t:number)=>{r+=(c[0]-r)*t;g+=(c[1]-g)*t;b+=(c[2]-b)*t;};
 for(let row=0;row<height;row++){
  const v=(row+.5)/height,elevation=(v-.5)*Math.PI,dy=Math.sin(elevation),cosE=Math.cos(elevation);
  // Row-constant base colour: narrow horizon haze and a deeper zenith above, a darker band below.
  let br:number,bg:number,bb:number;
  if(dy>=0){const h=Math.exp(-dy*5.2),hz=Math.exp(-dy*26)*.55;
   br=top[0]+(edge[0]-top[0])*h;bg=top[1]+(edge[1]-top[1])*h;bb=top[2]+(edge[2]-top[2])*h;
   br+=(haze[0]-br)*hz;bg+=(haze[1]-bg)*hz;bb+=(haze[2]-bb)*hz;}
  else{const t=smooth(0,.12,-dy);br=edge[0]+(below[0]-edge[0])*t;bg=edge[1]+(below[1]-edge[1])*t;bb=edge[2]+(below[2]-edge[2])*t;}
  const cloudy=dy>.02&&cover>0;
  for(let column=0;column<width;column++){
   const dx=cosA[column]*cosE,dz=sinA[column]*cosE;
   r=br;g=bg;b=bb;
   if(hasSun){
    const c=dx*sx+dy*sy+dz*sz;
    if(c>0){
     const c2=c*c,c4=c2*c2,c16=c4*c4*c4*c4,halo=c16*c2*.22+(c>.97?Math.pow(c,260)*.55:0),disc=c>.9998?smooth(.99985,.99993,c):0;
     mix(sun,Math.min(1,halo*(dy>-.02?1:.3)));
     if(disc>0)mix(white,disc);
    }
   }
   if(cloudy){
    sampleCloud((column+.5)/width,v,cloudSample);
    const t=cloudSample[0];
    if(t>.002){const lit=cloudSample[1];
     const cr=cloudShade[0]+(cloudLit[0]-cloudShade[0])*lit,cg=cloudShade[1]+(cloudLit[1]-cloudShade[1])*lit,cb=cloudShade[2]+(cloudLit[2]-cloudShade[2])*lit;
     r+=(cr-r)*t;g+=(cg-g)*t;b+=(cb-b)*t;}
   }
   const offset=(row*width+column)*4;
   bytes[offset]=q(r);bytes[offset+1]=q(g);bytes[offset+2]=q(b);bytes[offset+3]=255;
  }
 }
 return bytes;
}

/** Stable small integer per map id (cloud pattern seed). */
export function skySeed(map:string){let h=2166136261;for(let i=0;i<map.length;i++){h^=map.charCodeAt(i);h=Math.imul(h,16777619)>>>0;}return h%100000+1;}
