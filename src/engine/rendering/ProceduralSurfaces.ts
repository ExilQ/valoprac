import type {SurfacePatternStyle} from '../../config/arenaPatterns';
import {VISUAL_MATERIALS,type VisualMaterialId} from '../../config/materials';

export interface SurfacePixels {
  readonly size:number;
  readonly base:Uint8Array;
  readonly roughness:Uint8Array|null;
  readonly normal:Uint8Array|null;
}
const TAU=Math.PI*2;
const fract=(v:number)=>v-Math.floor(v);
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const smooth=(v:number)=>v*v*(3-2*v);
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
function hash(x:number,y:number,seed:number){
  let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(seed,1442695041);
  h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;
}
/** Periodic value noise, sampled in material space. Integer lattice periods make
 * all maps tile cleanly. No network, image decoder, canvas or Math.random. */
function noise(u:number,v:number,cells:number,seed:number){
  const x=u*cells,y=v*cells,ix=Math.floor(x),iy=Math.floor(y),sx=smooth(fract(x)),sy=smooth(fract(y));
  const wrap=(n:number)=>(n%cells+cells)%cells;
  return mix(mix(hash(wrap(ix),wrap(iy),seed),hash(wrap(ix+1),wrap(iy),seed),sx),mix(hash(wrap(ix),wrap(iy+1),seed),hash(wrap(ix+1),wrap(iy+1),seed),sx),sy)*2-1;
}
/** Value noise with separate integer periods per axis, for streaks along one direction. */
function streaks(u:number,v:number,cu:number,cv:number,seed:number){
  const x=u*cu,y=v*cv,ix=Math.floor(x),iy=Math.floor(y),sx=smooth(fract(x)),sy=smooth(fract(y));
  const wx=(n:number)=>(n%cu+cu)%cu,wy=(n:number)=>(n%cv+cv)%cv;
  return mix(mix(hash(wx(ix),wy(iy),seed),hash(wx(ix+1),wy(iy),seed),sx),mix(hash(wx(ix),wy(iy+1),seed),hash(wx(ix+1),wy(iy+1),seed),sx),sy)*2-1;
}
function sample(id:VisualMaterialId,u:number,v:number){
  const d=VISUAL_MATERIALS[id],s=d.seed;
  const broad=noise(u,v,4,s),middle=noise(u,v,16,s+3),fine=noise(u,v,48,s+7);
  let height=middle*.16+fine*.09,shade=broad*.012+middle*.008,rough=middle*.035+fine*.025,relief=0;
  switch(d.grain){
    case 'mineral': {
      const aggregate=smooth(clamp((fine-.19)/.72));
      const expansion=1-smooth(clamp(Math.min(u,1-u,v,1-v)/.018));
      height=middle*.18+fine*.10-aggregate*.07-expansion*.15;relief=-expansion*.15;
      shade=broad*.012+middle*.018-aggregate*.02-expansion*.06;
      rough=broad*.035+middle*.04+fine*.035+expansion*.025;
      break;
    }
    case 'plaster': {
      const brush=1-smooth(clamp((Math.min(u,1-u)+.012)/.034));
      height=middle*.072+fine*.025-brush*.048;relief=-brush*.048;
      shade=broad*.012+middle*.008-brush*.028;
      rough=broad*.018+middle*.03;
      break;
    }
    case 'stone': {
      const row=Math.floor(v*2),blockU=fract(u+(row%2)*.5),blockV=fract(v*2);
      const joint=1-smooth(clamp(Math.min(blockU,1-blockU,blockV*.5,(1-blockV)*.5)/.024));
      const strata=Math.sin(TAU*(v*2+.14*broad));
      const slabTone=(hash(row,2,s)-.5)*.048;
      height=middle*.13+fine*.045-joint*.17;relief=-joint*.17+middle*.03;
      shade=broad*.025+strata*.017+slabTone-joint*.075;
      rough=middle*.04+joint*.033;
      break;
    }
    case 'brick': {
      const row=Math.floor(v*6),x=fract(u*3+(row%2)*.5),y=fract(v*6),joint=Math.min(x*3,(1-x)*3,y,(1-y));
      const edge=smooth(clamp(joint/.08)),unit=hash(Math.floor(u*3+(row%2)*.5)%3,row%6,s);
      height=(edge-1)*.8+middle*.14+fine*.09;relief=(edge-1)*.8+middle*.03;shade=(1-edge)*.12+(unit-.5)*.045+middle*.012;rough=(1-edge)*.025+fine*.03;break;
    }
    case 'brush': {
      const line=Math.sin(TAU*v*17+middle*.17)+.3*Math.sin(TAU*v*27);
      height=line*.031+fine*.013;
      shade=line*.018+middle*.008;
      rough=line*.078+broad*.025;
      break;
    }
    case 'metal': height=fine*.045;shade=middle*.004;rough=fine*.022;break;
    case 'paint': {
      const coated=id==='painted-metal';
      const coat=coated?smooth(clamp((fine+.24)*.85)):0;
      const panel=coated?1-smooth(clamp(Math.min(u,1-u)/.028)):0;
      height=middle*.09+fine*.05+coat*.105-panel*.14;
      shade=broad*.01+middle*.008+fine*.004-coat*.02-panel*.05;
      rough=middle*.035+fine*.025-coat*.086+panel*.023;
      break;
    }
    case 'wood': {
      const rings=TAU*(u*9+.26*Math.sin(TAU*v)+.08*Math.sin(TAU*(v*2+u)));
      const band=Math.sin(rings+broad*.85);
      const vessel=smooth(clamp((band-.38)/.62));
      height=band*.095-vessel*.05+fine*.025;
      shade=band*.037-vessel*.054+broad*.034+middle*.01;
      rough=band*.045+middle*.035;
      break;
    }
    case 'rubber': height=fine*.19+middle*.04;shade=fine*.009;rough=fine*.022;break;
    case 'glass': height=fine*.005;shade=0;rough=middle*.005;break;
    case 'plastic': height=fine*.09;shade=middle*.005;rough=fine*.03;break;
    case 'weave': {const a=Math.sin(TAU*u*16),b=Math.sin(TAU*v*16),thread=(a*b)*.5+(a+b)*.25;height=thread*.24+fine*.025;shade=thread*.022;rough=thread*.035;break;}
    case 'composite': {const weave=Math.sin(TAU*(u+v)*16)*Math.sin(TAU*(u-v)*16);height=weave*.11+fine*.035;shade=weave*.014+middle*.008;rough=weave*.04;break;}
  }
  return {height,shade,rough,relief};
}

/** Original textures for the three Studio-style pattern choices.
 * Use the same periodic sampling for the color, relief, and roughness seam. */
function surfaceJoint(u:number,v:number,pattern:SurfacePatternStyle){
 const x=Math.min(u,1-u),y=Math.min(v,1-v);
 const joint=pattern==='industrial'
  ? Math.min(x,Math.min(v,1-v)*1.7)
  : Math.min(x,y);
 // 12.21: thinner grooves with less darkening. Wide dark bands read as noise
 // and blur under magnification; the bevel in the normal map carries the edge.
 const width=pattern==='squares'?.011:pattern==='industrial-grid'?.016:.02;
 const groove=1-smooth(clamp(joint/width));
 const lip=1-smooth(clamp(Math.abs(joint-width*1.6)/(width*.6)));
 const inset=pattern==='squares'?0:1-smooth(clamp(Math.abs(joint-width*2.6)/(width*.75)));
 return {height:-groove*.32+lip*.05+inset*.05,shade:-groove*.17+lip*.02+inset*.015,rough:groove*.05,joint,width};
}

/** How strongly each grain shows wear. Metals, glass and soft goods stay clean. */
const WEATHER:Partial<Record<string,number>>={mineral:1,stone:.9,plaster:.75,paint:.8,brick:.7,wood:.45};
/** Families that weather; the rest keep their plain maps at the preset's own size. */
export const weathers=(id:VisualMaterialId)=>!!WEATHER[VISUAL_MATERIALS[id].grain];
/**
 * VWE 7.3: weathering for the Low and Medium maps. Soft stains, dirt that collects in
 * the joints, chipped tile edges, traffic scuffs on floors and concrete speckle, all
 * periodic so the tile still wraps. It changes texel values only: the shader, the
 * number of texture reads and the geometry stay the same.
 */
function weather(id:VisualMaterialId,u:number,v:number,tu:number,tv:number,pattern?:SurfacePatternStyle){
  const d=VISUAL_MATERIALS[id],k=WEATHER[d.grain]??0,s=d.seed;
  if(!k)return {height:0,shade:0,rough:0};
  const stainField=noise(u,v,3,s+11)*.65+noise(u,v,7,s+13)*.35;
  const stain=smooth(clamp((stainField-.12)/.55));
  const blot=smooth(clamp((noise(u,v,12,s+17)-.35)/.4))*smooth(clamp((noise(u,v,5,s+19)+.1)/.6));
  const tile=hash(Math.floor(u*2),Math.floor(v*2),s+47)-.5;
  let shade=-stain*.075-blot*.045+(pattern?tile*.06:0),rough=stain*.04+blot*.02-(pattern?tile*.03:0),height=-blot*.02;
  if(d.grain==='mineral'||d.grain==='stone'){
    const speck=smooth(clamp((noise(u,v,128,s+23)-.55)/.3));
    const pore=smooth(clamp((-noise(u,v,192,s+29)-.62)/.25));
    shade+=-speck*.06+pore*.035;height-=speck*.03;rough+=speck*.03;
  }
  if(pattern){
    const j=surfaceJoint(tu,tv,pattern),along=noise(u,v,24,s+31)*.5+.5;
    const dirt=(1-smooth(clamp((j.joint-j.width)/(j.width*3.5))))*(.55+.45*along);
    const chip=(1-smooth(clamp(Math.abs(j.joint-j.width*1.4)/(j.width*.9))))*smooth(clamp((noise(u,v,80,s+37)-.3)/.35));
    shade+=-dirt*.09+chip*.05;rough+=dirt*.05-chip*.02;height-=chip*.05;
    // Floors wear along the walking lines: long faint scuffs across the tile.
    if(pattern!=='industrial'){
      const scuff=smooth(clamp((streaks(u,v,6,80,s+41)*.6+noise(u,v,6,s+43)*.4-.25)/.45));
      shade+=scuff*.035;rough-=scuff*.035;
    }
  }
  return {height:height*k,shade:shade*k,rough:rough*k};
}

/**
 * Generate only the channels used by the preset. RG8 stores linear roughness
 * in green, which is the channel Three's standard roughness shader reads.
 */
export function generateSurfacePixels(
  id:VisualMaterialId,
  size:number,
  channels:{roughness:boolean;normal:boolean}={roughness:true,normal:true},
  pattern?:SurfacePatternStyle,
  weathered=false
):SurfacePixels {
  if(!Number.isInteger(size)||size<16||size>256||(size&(size-1))!==0)throw new RangeError('Surface size must be a power of two from 16 to 256');
  const count=size*size;
  const base=new Uint8Array(count*4);
  const roughness=channels.roughness?new Uint8Array(count*2):null;
  // VWE 8.2: a weathered map with no normal map bakes its relief into the colour instead.
  const emboss=weathered&&!channels.normal;
  const heights=channels.normal?new Float32Array(count):null,reliefs=emboss?new Float32Array(count):null;
  const normal=heights?new Uint8Array(count*4):null;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const sampleIndex=y*size+x;
    // A weathered map spans 2x2 tiles (the material repeats it at half scale), so the
    // grain and joints repeat per tile while stains and per-tile tone repeat half as often.
    const u=x/size,v=y/size,tu=weathered?fract(u*2):u,tv=weathered?fract(v*2):v,surface=sample(id,tu,tv);
    if(pattern){
      const joint=surfaceJoint(tu,tv,pattern);
      surface.height+=joint.height;surface.shade+=joint.shade;surface.rough+=joint.rough;surface.relief+=joint.height;
    }
    if(weathered){
      const wear=weather(id,u,v,tu,tv,pattern);
      surface.height+=wear.height;surface.shade+=wear.shade;surface.rough+=wear.rough;surface.relief+=wear.height*.5;
    }
    const rgba=sampleIndex*4;
    const color=Math.round(clamp(.955+surface.shade)*255);
    base[rgba]=base[rgba+1]=base[rgba+2]=color;
    base[rgba+3]=255;
    if(roughness)roughness[sampleIndex*2+1]=Math.round(clamp(.95+surface.rough)*255);
    if(heights)heights[sampleIndex]=surface.height;
    if(reliefs)reliefs[sampleIndex]=surface.relief;
  }
  if(reliefs)bakeRelief(base,reliefs,size);
  if(heights&&normal){
    // Power-of-two textures can wrap the finite difference with a bit mask.
    const mask=size-1;
    const strength=size/128*1.8;
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const row=y*size;
      const dx=(heights[row+((x+1)&mask)]-heights[row+((x-1)&mask)])*strength;
      const dy=(heights[((y+1)&mask)*size+x]-heights[((y-1)&mask)*size+x])*strength;
      const inv=1/Math.hypot(dx,dy,1);
      const rgba=(row+x)*4;
      normal[rgba]=Math.round((-dx*inv*.5+.5)*255);
      normal[rgba+1]=Math.round((-dy*inv*.5+.5)*255);
      normal[rgba+2]=Math.round((inv*.5+.5)*255);
      normal[rgba+3]=255;
    }
  }
  return {size,base,roughness,normal};
}

/** VWE 8.2: how strongly baked relief shows in the colour of maps with no normal map. */
export const BAKED_RELIEF={light:1.1,cavity:.9} as const;
/** Box blur that wraps like the tile. */
function wrapBlur(src:Float32Array,size:number,r:number){
  const mask=size-1,rows=new Float32Array(size*size),out=new Float32Array(size*size),n=2*r+1;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){let sum=0;for(let k=-r;k<=r;k++)sum+=src[y*size+((x+k)&mask)];rows[y*size+x]=sum/n;}
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){let sum=0;for(let k=-r;k<=r;k++)sum+=rows[((y+k)&mask)*size+x];out[y*size+x]=sum/n;}
  return out;
}
/**
 * VWE 8.2: shade the colour from the height field as if lit from above (+v, which is up on
 * walls), and darken hollows against their surroundings, so joints, bricks and chips read as
 * depth without a normal map. It reads only the structure (joints, brick and block edges,
 * chips), not the fine grain, which would turn into blotches. Wraps like the
 * tile; the shader is unchanged.
 */
function bakeRelief(base:Uint8Array,heights:Float32Array,size:number){
  const mask=size-1,soft=wrapBlur(heights,size,Math.max(1,size>>7)),wide=wrapBlur(heights,size,Math.max(2,size>>5)),scale=size/128;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,up=(soft[((y+1)&mask)*size+x]-soft[((y-1)&mask)*size+x])*scale,side=(soft[y*size+((x+1)&mask)]-soft[y*size+((x-1)&mask)])*scale;
    const lit=-(up*.85+side*.2)*BAKED_RELIEF.light,cavity=Math.min(0,soft[i]-wide[i])*BAKED_RELIEF.cavity;
    const f=Math.max(.6,Math.min(1.2,1+lit+cavity));
    for(let c=0;c<3;c++)base[i*4+c]=Math.round(Math.min(255,base[i*4+c]*f));
  }
}
