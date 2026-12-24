import * as T from 'three';
import {VISUAL_MATERIALS,type VisualMaterialId} from '../../config/materials';
import {partGeometry} from './GunFinishMaterials';
import {bevelSegments,boxGeometry,curveSegments,cylinderGeometry,filletOutline,filletRadius,isHdDetail,sphereGeometry,tagGunPart,torusGeometry,tubeGeometry} from './GunDetail';
import type {WearFrame} from './GunWear';
import {writeWorldScaleUV} from './SurfaceMaterials';

/**
 * 13.25: shape tools for the sidearms. A slab with strips glued on is what made the old pistols look cheap, so these
 * work the way the real parts are made: outlines with cuts through them, cross-sections that change along the part,
 * and checkering that follows the surface it is cut into. Metres; -z is the muzzle, +x the right side.
 */
export type Point=[number,number];
export type Ring=[number,number,number][];
type M=T.MeshStandardMaterial;

/** Smooth curve through [t, value] keys (Catmull-Rom with flat ends), clamped outside them. */
export function spline(keys:readonly Point[]){
 return (t:number)=>{
  if(t<=keys[0][0])return keys[0][1];const last=keys.length-1;if(t>=keys[last][0])return keys[last][1];
  let i=0;while(t>keys[i+1][0])i++;
  const [t0,a]=keys[i],[t1,b]=keys[i+1],h=t1-t0,u=(t-t0)/h;
  const slope=(k:number)=>k<=0||k>=last?0:(keys[k+1][1]-keys[k-1][1])/(keys[k+1][0]-keys[k-1][0]);
  const u2=u*u,u3=u2*u;return a*(2*u3-3*u2+1)+b*(3*u2-2*u3)+slope(i)*h*(u3-2*u2+u)+slope(i+1)*h*(u3-u2);
 };
}
/** An outline's curved stretch: points along a smooth curve through `points`, both ends included. */
export function bend(points:readonly Point[],steps=isHdDetail()?7:2):Point[]{
 const c=new T.CatmullRomCurve3(points.map(([a,b])=>new T.Vector3(a,b,0)),false,'centripetal'),n=(points.length-1)*steps;
 return Array.from({length:n+1},(_,i)=>{const p=c.getPoint(i/n);return [p.x,p.y] as Point;});
}
/** Point of a rounded box outline (superellipse): n 2 is an ellipse, larger n squarer. */
export const superPoint=(angle:number,halfX:number,halfZ:number,n:number):Point=>{const c=Math.cos(angle),s=Math.sin(angle);
 return [Math.sign(c)*Math.abs(c)**(2/n)*halfX,Math.sign(s)*Math.abs(s)**(2/n)*halfZ];};

/** Skin over closed rings with the same number of points. Smooth sides, flat ends. */
function loftGeometry(rings:readonly Ring[],caps:boolean,flat:boolean){
 const n=rings[0].length,position:number[]=[],index:number[]=[];
 for(const r of rings)for(const p of r)position.push(...p);
 for(let k=0;k<rings.length-1;k++)for(let i=0;i<n;i++){const j=(i+1)%n,a=k*n+i,b=k*n+j,c=a+n,d=b+n;index.push(a,b,c,b,d,c);}
 if(caps)for(const [k,turn] of [[0,1],[rings.length-1,0]] as const){
  const r=rings[k],start=position.length/3;for(const p of r)position.push(...p);
  const mid=r.reduce((s,p)=>[s[0]+p[0]/n,s[1]+p[1]/n,s[2]+p[2]/n],[0,0,0]);position.push(mid[0],mid[1],mid[2]);
  for(let i=0;i<n;i++){const j=(i+1)%n;if(turn)index.push(start+j,start+i,start+n);else index.push(start+i,start+j,start+n);}
 }
 let g:T.BufferGeometry=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setIndex(index);
 // The winding above assumes one direction of travel; turn the skin when it came out inside out.
 g.computeBoundingBox();if(signedVolume(position,index)<0){for(let i=0;i<index.length;i+=3){const t=index[i];index[i]=index[i+1];index[i+1]=t;}g.setIndex(index);}
 if(flat)g=g.toNonIndexed();g.computeVertexNormals();return g;
}
function signedVolume(p:number[],index:number[]){let v=0;
 for(let i=0;i<index.length;i+=3){const [a,b,c]=[index[i]*3,index[i+1]*3,index[i+2]*3];
  v+=p[a]*(p[b+1]*p[c+2]-p[b+2]*p[c+1])-p[a+1]*(p[b]*p[c+2]-p[b+2]*p[c])+p[a+2]*(p[b]*p[c+1]-p[b+1]*p[c]);}
 return v;}

/** A surface point for (u, v) and how studs lie on it. */
export type Surface=(u:number,v:number)=>T.Vector3;
export interface SidearmTools extends ReturnType<typeof createSidearmTools>{}
export function createSidearmTools(root:T.Group,geometry:(g:T.BufferGeometry)=>T.BufferGeometry){
 /** Faces that carry no worn edges: seams between parts that are one piece on the real gun. */
 const wear={off:false};
 const mesh=(g:T.BufferGeometry,m:M,parent:T.Group=root)=>{if(wear.off)g.userData.wearFrame='none';const family=m.userData.visualMaterialId as VisualMaterialId|undefined;
  if(family)writeWorldScaleUV(g,m.userData.surfaceMetersPerTile??VISUAL_MATERIALS[family].metersPerTile);
  const o=tagGunPart(new T.Mesh(geometry(partGeometry(g)),m));o.castShadow=o.receiveShadow=false;parent.add(o);return o;};
 /** Surface trim (checkering, pins, lines) stands under a millimetre proud: the hands are fitted to the part under it. */
 const trim=(o:T.Mesh)=>{o.userData.trim=true;return o;};
 const outline=(points:Point[],m:M,holes:Point[][],flip:number)=>{const r=filletRadius(m),s=new T.Shape();
  filletOutline(points,r).forEach(([a,b],i)=>i?s.lineTo(flip*a,b):s.moveTo(flip*a,b));s.closePath();
  for(const h of holes){const p=new T.Path();filletOutline(h,Math.min(r,.0006)).forEach(([a,b],i)=>i?p.lineTo(flip*a,b):p.moveTo(flip*a,b));p.closePath();s.holes.push(p);}
  return s;};
 /** Side view (z, y) cut out of a plate of `width`, centred on `x`, with `holes` cut through it. */
 const plate=(points:Point[],width:number,m:M,parent:T.Group=root,x=0,holes:Point[][]=[],bevel=.0014)=>{
  const b=Math.min(bevel,width*.3),g=new T.ExtrudeGeometry(outline(points,m,holes,-1),{depth:width-b*2,bevelEnabled:b>0,bevelSize:b,bevelOffset:-b,bevelThickness:b,
   bevelSegments:bevelSegments(1),curveSegments:curveSegments(2),steps:1});
  g.translate(0,0,-(width-b*2)/2);g.rotateY(Math.PI/2);const o=mesh(g,m,parent);o.position.x=x;return o;};
 /** Front view (x, y) drawn along the bore between two z planes. */
 const bar=(section:Point[],from:number,to:number,m:M,parent:T.Group=root,bevel=.0006,holes:Point[][]=[])=>{
  const front=Math.min(from,to),length=Math.abs(to-from),b=Math.min(bevel,length*.2);
  const g=new T.ExtrudeGeometry(outline(section,m,holes,1),{depth:length-b*2,bevelEnabled:b>0,bevelSize:b,bevelOffset:-b,bevelThickness:b,
   bevelSegments:bevelSegments(1),curveSegments:curveSegments(2),steps:1});
  g.translate(0,0,front+b);return mesh(g,m,parent);};
 const loft=(rings:Ring[],m:M,parent:T.Group=root,flat=false,wear:WearFrame='none')=>{const g=loftGeometry(rings,true,flat);g.userData.wearFrame=wear;return mesh(g,m,parent);};
 /** Tapering section along the bore: every station scales the section about (0, cy). */
 const taper=(section:Point[],stations:readonly [z:number,sx:number,sy:number][],cy:number,m:M,parent:T.Group=root)=>
  loft(stations.map(([z,sx,sy])=>section.map(([x,y])=>[x*sx,cy+(y-cy)*sy,z] as [number,number,number])),m,parent,true);
 const box=(w:number,h:number,d:number,x:number,y:number,z:number,m:M,parent:T.Group=root)=>{const o=mesh(boxGeometry(w,h,d),m,parent);o.position.set(x,y,z);return o;};
 /** Round part along the bore, `r` at the back and `front` at the muzzle end. */
 const tube=(r:number,from:number,to:number,y:number,m:M,parent:T.Group=root,x=0,n=20,front=r)=>{
  const o=mesh(cylinderGeometry(r,front,Math.abs(to-from),n,1),m,parent);o.rotation.x=Math.PI/2;o.position.set(x,y,(from+to)/2);return o;};
 /** Round part across the gun: pins, screw heads, buttons. */
 const pin=(r:number,length:number,x:number,y:number,z:number,m:M,parent:T.Group=root,n=14)=>{
  const o=trim(mesh(cylinderGeometry(r,r,length,n,1),m,parent));o.rotation.z=Math.PI/2;o.position.set(x,y,z);return o;};
 /** A slotted screw head standing `s` side out at x. */
 const screw=(r:number,x:number,y:number,z:number,head:M,slot:M,turn=.5,parent:T.Group=root)=>{const s=Math.sign(x)||1;pin(r,.0016,x,y,z,head,parent,18);
  const o=box(.0004,r*.34,r*1.7,x+s*.0007,y,z,slot,parent);o.rotation.x=turn;return o;};
 const ring=(r:number,thick:number,x:number,y:number,z:number,m:M,parent:T.Group=root)=>{const o=trim(mesh(torusGeometry(r,thick,6,16),m,parent));o.position.set(x,y,z);return o;};
 const ball=(r:number,x:number,y:number,z:number,m:M,parent:T.Group=root)=>{const o=trim(mesh(sphereGeometry(r,12,8),m,parent));o.position.set(x,y,z);return o;};
 const rod=(points:[number,number,number][],r:number,m:M,parent:T.Group=root)=>
  trim(mesh(tubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p))),10,r,5,false),m,parent));
 /** Checkering: small pyramids set edge to edge on a surface, `keep` leaves room for screws and borders. */
 const checker=(at:Surface,u:Point,v:Point,nu:number,nv:number,height:number,m:M,parent:T.Group=root,keep:(u:number,v:number)=>boolean=()=>true)=>{
  const position:number[]=[],du=(u[1]-u[0])/nu,dv=(v[1]-v[0])/nv,a=new T.Vector3(),b=new T.Vector3(),n=new T.Vector3();
  for(let i=0;i<nu;i++)for(let j=0;j<=nv-1;j++){
   const cu=u[0]+(i+.5+(j%2?.5:0))*du,cv=v[0]+(j+.5)*dv;if(cu>u[1]-du*.4||!keep((cu-u[0])/(u[1]-u[0]),(cv-v[0])/(v[1]-v[0])))continue;
   // A diamond: its corners reach the neighbours' corners, half a step sideways and one row up.
   const corners=[at(cu-du*.5,cv),at(cu,cv-dv),at(cu+du*.5,cv),at(cu,cv+dv)],centre=at(cu,cv);
   a.subVectors(corners[2],corners[0]);b.subVectors(corners[3],corners[1]);n.crossVectors(a,b).normalize();
   if(n.x*centre.x<0&&Math.abs(centre.x)>.004)n.negate();
   const top=centre.clone().addScaledVector(n,height),flip=a.clone().cross(b).dot(n)<0;
   for(let k=0;k<4;k++){const p=corners[k],q=corners[(k+1)%4];for(const c of flip?[q,p,top]:[p,q,top])position.push(c.x,c.y,c.z);}
   // The base closes the stud, so the part is solid.
   for(const c of flip?[corners[0],corners[1],corners[2],corners[0],corners[2],corners[3]]:[corners[0],corners[2],corners[1],corners[0],corners[3],corners[2]])position.push(c.x,c.y,c.z);
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.computeVertexNormals();g.userData.wearFrame='none';return trim(mesh(g,m,parent));};
 return {mesh,plate,bar,loft,taper,box,tube,pin,screw,ring,ball,rod,checker,
  /** Runs `make` with no worn edges on the parts it adds. */
  plain(make:()=>void){wear.off=true;make();wear.off=false;}};
}

/** Keys of a grip from its top to its bottom: height, front and back edge (z) and half width. */
export interface GripShape {readonly keys:readonly (readonly [y:number,front:number,back:number,half:number])[];readonly squareness:number;}
/** The grip's skin: `angle` 0 is the right side, -90 degrees the front strap, 90 the back strap. */
export function gripSurface(shape:GripShape){
 const flip=shape.keys.map(k=>[-k[0],k[1],k[2],k[3]] as const),front=spline(flip.map(k=>[k[0],k[1]])),back=spline(flip.map(k=>[k[0],k[2]])),half=spline(flip.map(k=>[k[0],k[3]]));
 return (angle:number,y:number,lift=0)=>{const f=front(-y),b=back(-y),[x,z]=superPoint(angle,half(-y)+lift,(b-f)/2+lift,shape.squareness);return new T.Vector3(x,y,(f+b)/2+z);};
}
/** Closed rings for a loft over a grip shape. */
export function gripRings(shape:GripShape,lift=0,from=shape.keys[0][0],to=shape.keys[shape.keys.length-1][0]):Ring[]{
 const at=gripSurface(shape),around=isHdDetail()?80:32,down=isHdDetail()?40:16;
 return Array.from({length:down+1},(_,k)=>{const y=from+(to-from)*k/down;
  return Array.from({length:around},(_,i)=>{const p=at(i/around*Math.PI*2,y,lift);return [p.x,p.y,p.z] as [number,number,number];});});
}
