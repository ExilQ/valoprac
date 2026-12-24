import * as T from 'three';

/**
 * Close-up finishes for the knives. The arena's surface library tiles over 30 cm or more, which leaves a blade a
 * hand's width from the camera one flat colour; these repeat every 1-4 cm: grinding lines, tumbled steel, folded
 * layers, leather grain, laminate and cord. Greyscale detail under a tint, made once and shared.
 */
export type KnifeFinishKind='satin'|'stonewash'|'forged'|'folded'|'leather'|'laminate'|'cord'|'matte';
export interface KnifeFinishOptions {roughness?:number;metalness?:number;relief?:number;reflect?:number}
interface Recipe {tile:number;roughness:number;metalness:number;relief:number;
  /** Height, tone and roughness share at (u, v), all repeating over 0..1. */
  at:(u:number,v:number)=>readonly [height:number,tone:number,rough:number]}
const SIZE=256,{lerp}=T.MathUtils,TAU=Math.PI*2;

const hash=(x:number,y:number,s:number)=>{let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(s,2147483647);h=Math.imul(h^h>>>13,1274126177);return ((h^h>>>16)>>>0)/4294967296;};
/** Value noise with `nx` by `ny` cells, repeating at the tile's border. */
function grain(u:number,v:number,nx:number,ny:number,seed:number){
  const x=u*nx,y=v*ny,i=Math.floor(x),j=Math.floor(y),a=x-i,b=y-j,s=a*a*(3-2*a),t=b*b*(3-2*b),w=(p:number,n:number)=>(p%n+n)%n;
  const c=(p:number,q:number)=>hash(w(p,nx),w(q,ny),seed);
  return lerp(lerp(c(i,j),c(i+1,j),s),lerp(c(i,j+1),c(i+1,j+1),s),t);
}
const RECIPES:Readonly<Record<KnifeFinishKind,Recipe>>={
  // Lines from the belt run from the spine to the edge.
  satin:{tile:.024,roughness:.27,metalness:1,relief:.05,at:(u,v)=>{const n=grain(u,v,128,3,1)*.6+grain(u,v,64,2,2)*.4;return [n,.93+n*.07,.8+n*.4];}},
  // Tumbled with stones: short scuffs at every angle over a cloudy grey.
  stonewash:{tile:.034,roughness:.44,metalness:.92,relief:.05,at:(u,v)=>{const cloud=grain(u,v,7,7,3)*.6+grain(u,v,17,17,4)*.4,p=u+v,q=u-v;
    // Sheared by whole tiles, so the scuffs run at four angles and still repeat.
    const scuff=Math.max(grain(p,q,44,9,5),grain(q,p,44,9,6),grain(u+2*v,2*u-v,26,7,7),grain(2*u-v,u+2*v,26,7,12))**7;return [cloud*.3+scuff*.7,.72+cloud*.22+scuff*.16,.82+cloud*.3-scuff*.25];}},
  forged:{tile:.03,roughness:.5,metalness:.9,relief:.5,at:(u,v)=>{const n=grain(u,v,6,6,8)*.6+grain(u,v,14,14,9)*.3+grain(u,v,60,60,10)*.1;return [n,.7+n*.36,.85+n*.3];}},
  // Folded steel: contour lines of a stretched field.
  folded:{tile:.05,roughness:.34,metalness:1,relief:.1,at:(u,v)=>{const f=v*5+grain(u,v,3,3,11)*1.5+grain(u,v,7,6,12)*.55,l=.5+.5*Math.sin(f*TAU);return [l,.58+.42*l**1.6,1.15-.35*l];}},
  leather:{tile:.02,roughness:.6,metalness:0,relief:.55,at:(u,v)=>{const a=grain(u,v,26,26,13),b=grain(u,v,52,52,14),fold=1-Math.abs(2*(a*.65+b*.35)-1);return [1-fold**4,
    .86+.14*(1-fold**4),.9+.2*fold];}},
  // Cloth laminate cut through: thin plies and a fine weave.
  laminate:{tile:.018,roughness:.62,metalness:.04,relief:.35,at:(u,v)=>{const weave=.5+.25*(Math.sin(u*TAU*24)+Math.sin(v*TAU*24)),n=grain(u,v,40,40,15);return [weave*.6+n*.4,
    .8+.14*weave+.08*n,.92+.14*n];}},
  cord:{tile:.006,roughness:.78,metalness:0,relief:.7,at:(u,v)=>{const a=Math.sin((u+v)*TAU*4),b=Math.sin((u-v)*TAU*4),h=.5+.5*Math.max(a*(b>0?1:.3),b*(a>0?.3:1));return [h,.68+.32*h,1];}},
  matte:{tile:.02,roughness:.52,metalness:.6,relief:.04,at:(u,v)=>{const n=grain(u,v,70,70,16);return [n,.95+.05*n,.92+.14*n];}},
};
interface Maps {map:T.DataTexture;normalMap:T.DataTexture;roughnessMap:T.DataTexture}
const made=new Map<KnifeFinishKind,Maps>();
function maps(kind:KnifeFinishKind):Maps{
  const known=made.get(kind);if(known)return known;
  const {at,relief}=RECIPES[kind],height=new Float32Array(SIZE*SIZE),map=new Uint8Array(SIZE*SIZE*4),rough=new Uint8Array(SIZE*SIZE*4),normal=new Uint8Array(SIZE*SIZE*4);
  const byte=(v:number)=>Math.round(Math.min(1,Math.max(0,v))*255);
  for(let y=0,i=0;y<SIZE;y++)for(let x=0;x<SIZE;x++,i++){const [h,tone,r]=at(x/SIZE,y/SIZE),c=byte(tone);height[i]=h;
    map.set([c,c,c,255],i*4);rough.set([255,byte(r/1.35),255,255],i*4);}
  for(let y=0,i=0;y<SIZE;y++)for(let x=0;x<SIZE;x++,i++){const h=(a:number,b:number)=>height[((b+SIZE)%SIZE)*SIZE+(a+SIZE)%SIZE];
    const dx=(h(x-1,y)-h(x+1,y))*relief*3,dy=(h(x,y-1)-h(x,y+1))*relief*3,l=1/Math.hypot(dx,dy,1);normal.set([byte(dx*l*.5+.5),byte(dy*l*.5+.5),byte(l*.5+.5),255],i*4);}
  const texture=(data:Uint8Array<ArrayBuffer>,name:string)=>{const t=new T.DataTexture(data,SIZE,SIZE,T.RGBAFormat,T.UnsignedByteType);t.name=`VALOPRAC knife ${kind} ${name}`;
    t.wrapS=t.wrapT=T.RepeatWrapping;
    t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=8;t.needsUpdate=true;return t;};
  const set={map:texture(map,'tone'),normalMap:texture(normal,'normal'),roughnessMap:texture(rough,'roughness')};set.map.colorSpace=T.NoColorSpace;
  made.set(kind,set);return set;
}
/** A tinted finish. Vertex colours multiply the tint, so a blade can fade along its length. */
export function knifeFinish(kind:KnifeFinishKind,tint:number,o:KnifeFinishOptions={}):T.MeshStandardMaterial{
  const r=RECIPES[kind],m=new T.MeshStandardMaterial({...maps(kind),color:tint,roughness:Math.min(1,(o.roughness??r.roughness)*1.35),metalness:o.metalness??r.metalness,vertexColors:true,
    envMapIntensity:o.reflect??1});
  m.normalScale.setScalar(o.relief??1);m.name=`knife ${kind}`;m.userData.knifeTile=r.tile;return m;
}
