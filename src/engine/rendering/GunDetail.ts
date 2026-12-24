import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * 13.12: two levels of detail for the procedural gun builders (ArsenalView, WeaponView,
 * OperatorVisual).
 *
 * 'game' is what the builders have always made and is what runs when no HD model is
 * loaded: every helper here returns exactly the geometry the builders made before.
 * 'hd' is only used offline by the HD export (scripts/hd-guns): the same parts, in the
 * same places and to the same outer size, but machined like a real gun: rounded box
 * edges, filleted outline corners, four-step bevels and round parts with 48 or more
 * sides and softened rims. The export then tessellates, bakes occlusion and writes one
 * GLB per gun (see HdGunModels).
 */
export type GunDetail='game'|'hd';
let current:GunDetail='game';
export const gunDetail=():GunDetail=>current;
/** 13.29: added to texture coordinates (metres) that a builder laid out itself; the HD export keeps those (see gunUVs). */
export const HD_UV_MARK=100;
export const isHdDetail=()=>current==='hd';
/** Runs `build` with the given detail level (restored afterwards, also on errors). */
export function withGunDetail<R>(detail:GunDetail,build:()=>R):R{
  const previous=current;current=detail;
  try{return build();}finally{current=previous;}
}

/** Sides of a round part. */
export const radialSegments=(n:number)=>current==='hd'?Math.max(48,n*3):n;
/** Steps of an outline's curves and of a bevel. */
export const curveSegments=(n:number)=>current==='hd'?Math.max(12,n*4):n;
export const bevelSegments=(n:number)=>current==='hd'?4:n;

/** Box; in HD its edges are rounded inside the same outer size. */
export function boxGeometry(w:number,h:number,d:number):T.BufferGeometry{
  if(current!=='hd')return new T.BoxGeometry(w,h,d);
  const r=Math.min(.0009,Math.min(w,h,d)*.3);
  const g=new RoundedBoxGeometry(w,h,d,3,r);g.userData.wearFrame='box';return g;
}

/**
 * Cylinder along Y, like THREE.CylinderGeometry(rTop, rBottom, height, n, 1).
 * In HD it is a lathe with a small rounded rim at both ends, so the light catches
 * the edges the way it does on a turned part.
 */
export function cylinderGeometry(rTop:number,rBottom:number,height:number,n:number,heightSegments=1):T.BufferGeometry{
  if(current!=='hd')return new T.CylinderGeometry(rTop,rBottom,height,n,heightSegments);
  const h=height/2,f=Math.max(1e-5,Math.min(.0006,height*.22,Math.min(rTop,rBottom)*.3));
  const points:T.Vector2[]=[new T.Vector2(0,-h)];
  const arc=(cx:number,cy:number,from:number,to:number)=>{for(let i=0;i<=3;i++){const a=from+(to-from)*i/3;points.push(new T.Vector2(cx+Math.cos(a)*f,cy+Math.sin(a)*f));}};
  arc(rBottom-f,-h+f,-Math.PI/2,0);
  arc(rTop-f,h-f,0,Math.PI/2);
  points.push(new T.Vector2(0,h));
  const g=new T.LatheGeometry(points,radialSegments(n));
  // Lathe starts at +Z and turns about Y like the cylinder, so a part's seam stays where it was.
  g.userData.wearFrame='axis';return g;
}

export function torusGeometry(radius:number,tube:number,radial:number,tubular:number):T.BufferGeometry{
  return current==='hd'?new T.TorusGeometry(radius,tube,Math.max(16,radial*2),Math.max(64,tubular*3)):new T.TorusGeometry(radius,tube,radial,tubular);
}
export function sphereGeometry(radius:number,width:number,height:number):T.BufferGeometry{
  return current==='hd'?new T.SphereGeometry(radius,Math.max(40,width*3),Math.max(28,height*3)):new T.SphereGeometry(radius,width,height);
}
export function tubeGeometry(path:T.Curve<T.Vector3>,tubular:number,radius:number,radial:number,closed:boolean):T.BufferGeometry{
  return current==='hd'?new T.TubeGeometry(path,Math.max(64,tubular*6),radius,Math.max(16,radial*2),closed):new T.TubeGeometry(path,tubular,radius,radial,closed);
}

/**
 * HD only: rounds every corner of a closed outline with an arc (radius `r`, kept under
 * 45% of the shorter neighbouring edge). Concave corners get the same small fillet.
 * In 'game' detail the outline comes back unchanged.
 */
export function filletOutline(points:[number,number][],r:number):[number,number][]{
  if(current!=='hd'||points.length<3||r<=0)return points;
  const out:[number,number][]=[],n=points.length;
  for(let i=0;i<n;i++){
    const p=points[i],a=points[(i+n-1)%n],b=points[(i+1)%n];
    const ax=a[0]-p[0],ay=a[1]-p[1],bx=b[0]-p[0],by=b[1]-p[1],la=Math.hypot(ax,ay),lb=Math.hypot(bx,by);
    if(la<1e-7||lb<1e-7){out.push(p);continue;}
    const ux=ax/la,uy=ay/la,vx=bx/lb,vy=by/lb,cos=T.MathUtils.clamp(ux*vx+uy*vy,-1,1),angle=Math.acos(cos);
    // Nearly straight (or folded back): nothing to round.
    if(angle>Math.PI-.05||angle<.05){out.push(p);continue;}
    const t=Math.min(r/Math.tan(angle/2),la*.45,lb*.45),radius=t*Math.tan(angle/2);
    const s:[number,number]=[p[0]+ux*t,p[1]+uy*t],e:[number,number]=[p[0]+vx*t,p[1]+vy*t];
    // Arc centre on the bisector.
    const bxn=ux+vx,byn=uy+vy,bl=Math.hypot(bxn,byn),d=radius/Math.sin(angle/2);
    const c:[number,number]=[p[0]+bxn/bl*d,p[1]+byn/bl*d];
    let a0=Math.atan2(s[1]-c[1],s[0]-c[0]),a1=Math.atan2(e[1]-c[1],e[0]-c[0]);
    let da=a1-a0;while(da>Math.PI)da-=Math.PI*2;while(da<-Math.PI)da+=Math.PI*2;
    const steps=Math.max(2,Math.ceil(Math.abs(da)/(Math.PI/12)));
    for(let k=0;k<=steps;k++){const t2=a0+da*k/steps;out.push([c[0]+Math.cos(t2)*radius,c[1]+Math.sin(t2)*radius]);}
  }
  return out;
}

/** Outline fillet radius by surface: furniture (wood, polymer, rubber) reads moulded or carved, metal machined. */
export function filletRadius(material:T.Material):number{
  const family=material.userData.visualMaterialId as string|undefined;
  return family==='wood'||family==='plastic'||family==='rubber'?.0035:.0012;
}

/** Marks a mesh as a gun part, the parts an HD model replaces (arms and the muzzle flash are not). */
export function tagGunPart<O extends T.Object3D>(o:O):O{o.userData.gunPart=true;return o;}
