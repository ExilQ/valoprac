import * as T from 'three';
import {wallRelief} from './ArchitecturalBox';
import type {Obstacle} from '../collision/environment';
import type {CourseArchitecture,Side} from '../tactical/courseArchitecture';

/**
 * 13.12 course kit: the detail that turns architecture-2 collision boxes into
 * buildings, crates, barriers and props. Everything below 2.9 m stands at most
 * 3 cm proud of the solid it dresses, so what you see is what stops you; taller
 * finishes (windows, sills, railings, roof plant) sit above every reachable head.
 * Props that stand against a wall away from the route may take their real shape
 * (drums, tanks, pipes, urns); the box under them is the collision only.
 */
export interface KitMaterials {
 wall:T.Material;trim:T.Material;dark:T.Material;glass:T.Material;light:T.Material;wood:T.Material;woodDark:T.Material;
 steel:T.Material;paint:T.Material;hazard:T.Material;fabric:T.Material;seam:T.Material;stone:T.Material;mortar:T.Material;
 concrete:T.Material;plant:T.Material;soil:T.Material;
}
export interface KitContext {
 /** Adds a mesh at a position (geometry already shaped); detail 1 pieces hide at low quality and far away. */
 mesh(geometry:T.BufferGeometry,material:T.Material,x:number,y:number,z:number):T.Mesh;
 detail(level:0|1):void;
 materials:KitMaterials;
}

/** Shaped props whose box is drawn by the kit instead of the generic obstacle box. */
const SHAPED=new Set(['drums','tank','pipes','urns']);
export const kitShapesObstacle=(o:Obstacle)=>o.art?.type==='prop'&&!!o.art.design&&SHAPED.has(o.art.design);

const NORMAL:Record<Side,[number,number]>={xn:[-1,0],xp:[1,0],zn:[0,-1],zp:[0,1]};
const PROUD=.025;
/** Heads reach this far above any surface a player can stand on (ground or a solid's top). */
export const HEAD_REACH=2.9;
/** VWE 8.1: how far the deep facade parts stand out from the wall, where no head can reach them. */
export const FACADE_DEPTH={surround:.14,sill:.2,head:.18,course:.07,cornice:.26,cap:.38} as const;
/** The cornice band courseArchitecture adds to buildings from 4.8 m: 30 cm out, 46 cm tall. */
export const CORNICE_BAND={from:4.8,height:.46,depth:.3} as const;

export function buildCourseKit(obstacles:readonly Obstacle[],plan:CourseArchitecture,bounds:readonly number[]|undefined,ctx:KitContext){
 const M=ctx.materials,cell=plan.cell;
 let pieces=0;
 const box=(x0:number,y0:number,z0:number,x1:number,y1:number,z1:number,mat:T.Material)=>{
  const w=Math.abs(x1-x0),h=Math.abs(y1-y0),d=Math.abs(z1-z0);if(w<1e-4||h<1e-4||d<1e-4)return;
  ctx.mesh(new T.BoxGeometry(w,h,d),mat,(x0+x1)/2,(y0+y1)/2,(z0+z1)/2);pieces++;
 };
 /**
  * VWE 8.1: true when a head could touch the space [x0,x1]×[y0,y1]×[z0,z1]: some surface a player
  * stands on (the ground, or the top of any solid within 0.6 m) lies below the top of the space
  * and less than HEAD_REACH under its bottom. Parts in reach stay within PROUD of the wall.
  */
 const inReach=(x0:number,y0:number,z0:number,x1:number,y1:number,z1:number)=>{
  if(y0<HEAD_REACH)return true;
  for(const o of obstacles){
   const t=o.box.max.y;if(t>=y1-1e-3||y0-t>=HEAD_REACH)continue;
   if(o.box.max.x<Math.min(x0,x1)-.6||o.box.min.x>Math.max(x0,x1)+.6||o.box.max.z<Math.min(z0,z1)-.6||o.box.min.z>Math.max(z0,z1)+.6)continue;
   return true;
  }
  return false;
 };
 const solids=obstacles.filter(o=>o.kind==='wall'&&o.box.max.y>=2.4);
 const blocked=(x:number,z:number)=>{
  if(bounds&&(x<bounds[0]||z<bounds[1]||x>bounds[0]+bounds[2]||z>bounds[1]+bounds[3]))return true;
  return solids.some(o=>x>o.box.min.x&&x<o.box.max.x&&z>o.box.min.z&&z<o.box.max.z&&o.box.min.y<1.5);
 };
 /** A plate on one face: u along the face, out from the face plane, y up. */
 const plate=(s:Side,plane:number,u0:number,u1:number,y0:number,y1:number,out0:number,out1:number,mat:T.Material)=>{
  const [nx,nz]=NORMAL[s],a=plane+(nx+nz)*out0,b=plane+(nx+nz)*out1;
  if(nx)box(Math.min(a,b),y0,u0,Math.max(a,b),y1,u1,mat);else box(u0,y0,Math.min(a,b),u1,y1,Math.max(a,b),mat);
 };
 /**
  * VWE 8.1: a part that stands out `out` metres where no head can reach it, and at most PROUD
  * where one can. Returns how far it actually stands out.
  */
 const relief=(s:Side,plane:number,u0:number,u1:number,y0:number,y1:number,out:number,mat:T.Material,bevel=0)=>{
  const [nx,nz]=NORMAL[s],n=nx+nz,b=plane+n*out;
  const deep=nx?!inReach(Math.min(plane,b),y0,u0,Math.max(plane,b),y1,u1):!inReach(u0,y0,Math.min(plane,b),u1,y1,Math.max(plane,b));
  const depth=deep?out:Math.min(out,PROUD);
  if(deep&&bevel>0){
   // The slab's open back lies on the wall; its local z turns to the face normal.
   const g=wallRelief(Math.abs(u1-u0),y1-y0,depth,bevel).rotateY(nx?nx*Math.PI/2:nz>0?0:Math.PI),u=(u0+u1)/2;
   ctx.mesh(g,mat,nx?plane:u,(y0+y1)/2,nx?u:plane);pieces++;
  }else plate(s,plane,u0,u1,y0,y1,0,depth,mat);
  return depth;
 };
 const faceOf=(o:Obstacle,s:Side)=>{const {min,max}=o.box,ax=s==='xn'||s==='xp';
  return {plane:s==='xn'?min.x:s==='xp'?max.x:s==='zn'?min.z:max.z,u0:ax?min.z:min.x,u1:ax?max.z:max.x};};
 const hash=(n:number,k:number)=>{let h=(n^Math.imul(k+1,0x9e3779b1))>>>0;h=Math.imul(h^h>>>16,0x45d9f3b)>>>0;return (h^h>>>16)>>>0;};

 // Buildings: plinth, ground panels, a service band and upper windows per bay.
 for(const o of obstacles){
  if(o.art?.type!=='mass')continue;
  const h=o.box.max.y,seed=o.art.seed;
  for(const s of o.art.faces??[]){
   const {plane,u0,u1}=faceOf(o,s),L=u1-u0,[nx,nz]=NORMAL[s];
   const bays=Math.max(1,Math.round(L/cell)),bw=L/bays;
   for(let i=0;i<bays;i++){
    const a=u0+i*bw,b=a+bw,mid=(a+b)/2,probe=plane+(nx+nz)*.45;
    if(nx?blocked(probe,mid):blocked(mid,probe))continue;
    const k=hash(seed,i*7+(s.charCodeAt(1)));
    ctx.detail(0);
    plate(s,plane,a,b,0,.42,0,PROUD,M.concrete);
    plate(s,plane,a,b,.42,.48,0,PROUD*.6,M.trim);
    // VWE 8.1: a stepped cornice under the roof edge. Buildings from 4.8 m already carry the
    // course's 30 cm cornice band (CORNICE_BAND); it gets a bed moulding under it and a cap
    // that overhangs it. Lower buildings get the three steps alone.
    const F=FACADE_DEPTH,e=(s==='xn'||s==='xp')?1:0,c0=(d:number)=>a-(i===0?e*d:0),c1=(d:number)=>b+(i===bays-1?e*d:0);
    if(h>=CORNICE_BAND.from){
     relief(s,plane,c0(.14),c1(.14),h-CORNICE_BAND.height-.16,h-CORNICE_BAND.height,.14,M.stone,.02);
     relief(s,plane,c0(F.cap),c1(F.cap),h-.07,h-.01,F.cap,M.stone,.02);
    }else if(h-.55>=HEAD_REACH){
     relief(s,plane,c0(.06),c1(.06),h-.55,h-.43,.06,M.trim);
     relief(s,plane,c0(.12),c1(.12),h-.43,h-.2,.12,M.stone,.02);
     relief(s,plane,c0(F.cornice),c1(F.cornice),h-.2,h-.02,F.cornice,M.stone,.03);
    }
    if(bw<cell*.8)continue;
    // Upper storey: a framed window, or a blind panel with a vent on short buildings.
    const ww=Math.min(2.3,bw*.44);
    if(h>=5.6){
     const y0=3.25,y1=Math.min(h-.85,y0+2.1),l=mid-ww/2,r=mid+ww/2;
     // VWE 8.1: the glass sits at the wall while a stone surround, sill and head stand out
     // around it, so the window reads as set into a deep reveal and casts its own shadow.
     plate(s,plane,l,r,y0,y1,0,.012,M.glass);
     for(const [p0,p1] of [[l,l+.05],[r-.05,r]])relief(s,plane,p0,p1,y0,y1,.05,M.trim);
     relief(s,plane,l+.05,r-.05,y1-.05,y1,.05,M.trim);
     for(const [p0,p1] of [[l-.13,l],[r,r+.13]])relief(s,plane,p0,p1,y0-.04,y1+.04,F.surround,M.stone,.015);
     relief(s,plane,l-.2,r+.2,y0-.14,y0-.04,F.sill,M.stone,.02);
     relief(s,plane,l-.16,r+.16,y0-.18,y0-.14,F.sill-.04,M.trim);
     relief(s,plane,l-.18,r+.18,y1+.04,y1+.2,F.head,M.stone,.02);
     relief(s,plane,l-.24,r+.24,y1+.2,y1+.25,F.head+.04,M.trim);
     ctx.detail(1);
     relief(s,plane,mid-.025,mid+.025,y0,y1,.04,M.trim);
     if(y1-y0>1.4)relief(s,plane,l,r,(y0+y1)/2-.02,(y0+y1)/2+.02,.04,M.trim);
     ctx.detail(0);
    }else{
     ctx.detail(1);
     plate(s,plane,mid-ww*.4,mid+ww*.4,3.35,3.95,0,.02,M.dark);
     for(let y=3.42;y<3.92;y+=.1)plate(s,plane,mid-ww*.38,mid+ww*.38,y,y+.035,0,.028,M.trim);
     ctx.detail(0);
    }
    // VWE 8.1: the string course stands out where no head reaches it, with a drip under it.
    if(relief(s,plane,a,b,2.98,3.1,F.course,M.trim,.012)>PROUD)relief(s,plane,a,b,2.95,2.98,F.course-.03,M.trim);
    else plate(s,plane,a,b,2.95,2.98,0,PROUD,M.trim);
    // Ground floor: a utility panel, a vent grille or a plain bay.
    ctx.detail(1);
    if(k%3===0){
     const pw=Math.min(.9,bw*.2),px=mid+((k>>>3)%2?1:-1)*bw*.22;
     plate(s,plane,px-pw/2,px+pw/2,.7,1.85,0,.018,M.paint);
     plate(s,plane,px-pw/2+.06,px+pw/2-.06,1.6,1.72,0,.024,M.light);
     plate(s,plane,px+pw/2-.12,px+pw/2-.07,1.1,1.3,0,.026,M.steel);
    }else if(k%3===1){
     const gx=mid+((k>>>3)%2?1:-1)*bw*.24;
     plate(s,plane,gx-.4,gx+.4,.62,1.12,0,.012,M.dark);
     for(let y=.66;y<1.1;y+=.075)plate(s,plane,gx-.38,gx+.38,y,y+.03,0,.02,M.steel);
    }
    // VWE 7.4: a conduit under the service band with a junction box at each bay
    // edge (flush, under 3 cm), and a wall lamp above the band on alternate bays.
    plate(s,plane,a,b,2.74,2.8,0,.026,M.steel);
    plate(s,plane,a+.04,a+.22,2.62,2.88,0,.028,M.dark);
    const lx=mid+((k>>>5)%2?1:-1)*bw*.12,lamp=plane+(nx+nz)*.28;
    // VWE 8.1: a lamp stands 28 cm out, so it goes only where no head reaches it.
    if(k%2===0&&bw>=2.4&&!(nx?inReach(Math.min(plane,lamp),3.16,lx-.16,Math.max(plane,lamp),3.5,lx+.16):inReach(lx-.16,3.16,Math.min(plane,lamp),lx+.16,3.5,Math.max(plane,lamp)))){
     plate(s,plane,lx-.05,lx+.05,3.16,3.5,0,.07,M.steel);
     plate(s,plane,lx-.16,lx+.16,3.3,3.44,.07,.28,M.dark);
     plate(s,plane,lx-.12,lx+.12,3.285,3.3,.09,.26,M.light);
    }
    ctx.detail(0);
   }
  }
  // Roof: a coping lip on every building, and plant on the wide ones.
  const {min,max}=o.box,w=max.x-min.x,d=max.z-min.z;
  ctx.detail(0);
  const rim=Math.min(.22,w/4,d/4);
  box(min.x-.03,h,min.z-.03,max.x+.03,h+.07,min.z+rim,M.trim);box(min.x-.03,h,max.z-rim,max.x+.03,h+.07,max.z+.03,M.trim);
  box(min.x-.03,h,min.z+rim,min.x+rim,h+.07,max.z-rim,M.trim);box(max.x-rim,h,min.z+rim,max.x+.03,h+.07,max.z-rim,M.trim);
  if(w>=cell*.9&&d>=cell*.9&&h>=5.6){
   ctx.detail(1);
   const k=hash(seed,99),cx=(min.x+max.x)/2+(k%2?1:-1)*w*.18,cz=(min.z+max.z)/2+((k>>>2)%2?1:-1)*d*.16;
   box(cx-.7,h+.07,cz-.45,cx+.7,h+1.05,cz+.45,M.paint);
   for(let x=cx-.6;x<cx+.6;x+=.12)box(x,h+.3,cz+.45,x+.05,h+.95,cz+.47,M.dark);
   ctx.mesh(new T.CylinderGeometry(.28,.28,.08,16),M.dark,cx,h+1.09,cz);
   const vx=(min.x+max.x)/2-(k%2?1:-1)*w*.22,vz=(min.z+max.z)/2;
   ctx.mesh(new T.CylinderGeometry(.16,.16,1.3,12),M.steel,vx,h+.72,vz);
   ctx.mesh(new T.CylinderGeometry(.26,.2,.16,12),M.steel,vx,h+1.45,vz);
   ctx.detail(0);
  }
 }

 // Piers and corners: a base and a band at the service line. Cornices get a drip lip.
 for(const o of obstacles){
  const t=o.art?.type,s=o.art?.side;if(!s||(t!=='pier'&&t!=='corner'&&t!=='cornice'))continue;
  const {min,max}=o.box;
  if(t==='cornice'){ctx.detail(1);box(min.x-.02,min.y-.06,min.z-.02,max.x+.02,min.y,max.z+.02,M.trim);ctx.detail(0);continue;}
  ctx.detail(0);
  box(min.x-.02,0,min.z-.02,max.x+.02,.5,max.z+.02,M.concrete);
  // VWE 8.1: bands and quoins stand out where no head reaches them.
  const ring=(y0:number,y1:number,grow:number,mat:T.Material)=>{
   const g=inReach(min.x-grow,y0,min.z-grow,max.x+grow,y1,max.z+grow)?.015:grow;
   box(min.x-g,y0,min.z-g,max.x+g,y1,max.z+g,mat);
  };
  ring(2.95,3.1,FACADE_DEPTH.course,M.trim);
  if(t==='corner'&&max.y>3.4)for(let y=3.4,n=0;y<max.y-.7;y+=.6,n++)ring(y,y+.28,n%2?.04:.06,M.stone);
 }

 // Doorway alcoves: a framed door on the back wall, a step, a lamp under the lintel.
 for(const a of plan.alcoves){
  const [nx,nz]=NORMAL[a.side],back=(nx?a.x:a.z)-(nx+nz)*a.depth,along=nx?a.z:a.x,dw=Math.min(1.25,a.width*.7);
  ctx.detail(0);
  plate(a.side,back,along-dw/2,along+dw/2,0,2.3,0,.016,M.paint);
  for(const [p0,p1] of [[along-dw/2-.09,along-dw/2],[along+dw/2,along+dw/2+.09]])plate(a.side,back,p0,p1,0,2.39,0,.03,M.trim);
  plate(a.side,back,along-dw/2-.09,along+dw/2+.09,2.3,2.39,0,.03,M.trim);
  ctx.detail(1);
  plate(a.side,back,along-dw/2+.05,along+dw/2-.05,.06,.34,0,.022,M.steel);
  plate(a.side,back,along+dw/2-.2,along+dw/2-.12,.98,1.12,0,.04,M.steel);
  plate(a.side,back,along-.3,along+.3,2.48,2.6,0,.05,M.light);
  const fx=nx?back+nx*a.depth/2:along,fz=nx?along:back+nz*a.depth/2;
  box(fx-(nx?a.depth/2:a.width/2-.02),0,fz-(nx?a.width/2-.02:a.depth/2),fx+(nx?a.depth/2:a.width/2-.02),.018,fz+(nx?a.width/2-.02:a.depth/2),M.concrete);
  ctx.detail(0);
 }
 // Lintels: a steel channel across the opening.
 for(const o of obstacles){
  if(o.art?.type!=='lintel'||!o.art.side)continue;
  const s=o.art.side,{plane,u0,u1}=faceOf(o,s);ctx.detail(0);
  plate(s,plane,u0,u1,o.box.min.y,o.box.min.y+.24,0,.03,M.steel);
 }
 // Bridges: railings, deck edge and two girders beneath.
 for(const o of obstacles){
  if(o.art?.type!=='bridge')continue;
  const {min,max}=o.box,alongX=o.art.side==='xp',top=max.y;ctx.detail(0);
  for(const e of [0,1]){
   const edge=alongX?(e?max.z:min.z):(e?max.x:min.x),inward=e?-1:1;
   const rail=(y0:number,y1:number,t0:number,t1:number)=>alongX?box(min.x,y0,Math.min(edge+inward*t0,edge+inward*t1),max.x,y1,Math.max(edge+inward*t0,edge+inward*t1),M.steel)
    :box(Math.min(edge+inward*t0,edge+inward*t1),y0,min.z,Math.max(edge+inward*t0,edge+inward*t1),y1,max.z,M.steel);
   rail(top+.92,top+.98,.02,.08);rail(top+.48,top+.52,.03,.07);rail(min.y-.35,min.y,.05,.25);
   const span=alongX?max.x-min.x:max.z-min.z,n=Math.max(2,Math.round(span/1.2));
   for(let i=0;i<=n;i++){const u=(alongX?min.x:min.z)+span*i/n,c=edge+inward*.05;
    alongX?box(u-.03,top,c-.03,u+.03,top+.95,c+.03,M.steel):box(c-.03,top,u-.03,c+.03,top+.95,u+.03,M.steel);}
  }
  ctx.detail(1);
  const span=alongX?max.x-min.x:max.z-min.z;
  for(let i=1;i<span/.6;i++){const u=(alongX?min.x:min.z)+i*.6;alongX?box(u-.015,top,min.z+.1,u+.015,top+.012,max.z-.1,M.dark):box(min.x+.1,top,u-.015,max.x-.1,top+.012,u+.015,M.dark);}
  ctx.detail(0);
 }

 // Cover and props: dress each part by what it is made of.
 for(const o of obstacles){
  const t=o.art?.type;if(t!=='cover'&&t!=='prop')continue;
  if(kitShapesObstacle(o)){shape(o);continue;}
  dress(o);
 }

 function faces4(o:Obstacle):Side[]{return ['xn','xp','zn','zp'];}
 function dress(o:Obstacle){
  const {min,max}=o.box,h=max.y-min.y,w=max.x-min.x,d=max.z-min.z,s=o.surfaceId,seed=o.art!.seed;
  ctx.detail(1);
  switch(s){
   case 'thickWood':case 'thinWood':{
    if(o.art!.design==='pallets'){
     for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f);for(let y=min.y+.14;y<max.y-.05;y+=.16)plate(f,plane,u0+.02,u1-.02,y,y+.03,0,.012,M.dark);}
     break;
    }
    if(o.art!.design==='bench'){box(min.x,max.y,min.z,max.x,max.y+.012,max.z,M.wood);for(const x of [min.x+.1,max.x-.18])box(x,min.y,min.z+.02,x+.08,max.y,max.z-.02,M.steel);break;}
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f),bw=.075;
     plate(f,plane,u0,u0+bw,min.y,max.y,0,.018,M.woodDark);plate(f,plane,u1-bw,u1,min.y,max.y,0,.018,M.woodDark);
     plate(f,plane,u0+bw,u1-bw,min.y,min.y+bw,0,.018,M.woodDark);plate(f,plane,u0+bw,u1-bw,max.y-bw,max.y,0,.018,M.woodDark);
     // Diagonal brace across the panel.
     const fw=u1-u0-bw*2,fh=h-bw*2,len=Math.hypot(fw,fh),ang=Math.atan2(fh,fw)*((seed>>>3)%2?1:-1),[nx,nz]=NORMAL[f];
     const g=new T.BoxGeometry(len*.97,bw*.9,.016);g.rotateZ(ang);if(nx)g.rotateY(Math.PI/2);
     ctx.mesh(g,M.woodDark,nx?plane+nx*.009:(u0+u1)/2,(min.y+max.y)/2,nx?(u0+u1)/2:plane+nz*.009);
    }
    box(min.x+.05,max.y,min.z+.05,max.x-.05,max.y+.012,min.z+.13,M.woodDark);box(min.x+.05,max.y,max.z-.13,max.x-.05,max.y+.012,max.z-.05,M.woodDark);
    break;
   }
   case 'thinMetal':case 'thickMetal':{
    const long=w>=d?['zn','zp']:['xn','xp'];
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f);
     if(long.includes(f))for(let u=u0+.12;u<u1-.1;u+=.17)plate(f,plane,u,u+.05,min.y+.08,max.y-.08,0,.013,M.steel);
     plate(f,plane,u0,u1,max.y-.06,max.y,0,.02,M.steel);plate(f,plane,u0,u1,min.y,min.y+.08,0,.02,M.dark);}
    if(o.art!.design==='dumpster'){box(min.x+.02,max.y,min.z+.02,max.x-.02,max.y+.025,max.z-.02,M.dark);}
    if(o.art!.design==='ac-unit'&&o.art!.side){
     // Fan grille on the face away from the wall the unit stands against.
     const back=o.art!.side,front:Side=back==='xn'?'xp':back==='xp'?'xn':back==='zn'?'zp':'zn',{plane,u0,u1}=faceOf(o,front),[nx,nz]=NORMAL[front],c=(u0+u1)/2,r=Math.min(.3,h*.32);
     const g=new T.CylinderGeometry(r,r,.02,20).rotateX(Math.PI/2);if(nx)g.rotateY(Math.PI/2);
     ctx.mesh(g,M.dark,nx?plane+nx*.01:c,(min.y+max.y)/2,nx?c:plane+nz*.01);
     const hub=new T.CylinderGeometry(r*.25,r*.25,.03,12).rotateX(Math.PI/2);if(nx)hub.rotateY(Math.PI/2);
     ctx.mesh(hub,M.steel,nx?plane+nx*.015:c,(min.y+max.y)/2,nx?c:plane+nz*.015);
    }
    break;
   }
   case 'paintedMetal':{
    const long=w>=d?['zn','zp']:['xn','xp'];
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f),mid=(u0+u1)/2;
     plate(f,plane,u0,u1,max.y-.05,max.y,0,.015,M.trim);plate(f,plane,u0,u1,min.y,min.y+.1,0,.015,M.dark);
     if(!long.includes(f))continue;
     plate(f,plane,mid-.01,mid+.01,min.y+.12,max.y-.08,0,.016,M.dark);
     plate(f,plane,mid+.06,mid+.1,min.y+h*.45,min.y+h*.6,0,.03,M.steel);
     for(let y=max.y-.35;y>max.y-.65&&y>min.y+.3;y-=.07)plate(f,plane,u0+.12,mid-.08,y,y+.03,0,.02,M.dark);
     plate(f,plane,u1-.36,u1-.1,max.y-.3,max.y-.18,0,.02,M.light);}
    break;
   }
   case 'composite':{
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f);
     plate(f,plane,u0,u1,min.y+h*.62,min.y+h*.74,0,.012,M.hazard);
     plate(f,plane,u0,u1,max.y-.04,max.y,0,.02,M.trim);plate(f,plane,u0+.05,u1-.05,min.y,min.y+.06,0,.025,M.dark);}
    break;
   }
   case 'concrete':{
    box(min.x-.025,max.y-.07,min.z-.025,max.x+.025,max.y,max.z+.025,M.concrete);
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f);plate(f,plane,u0,u1,min.y,min.y+.05,0,.012,M.dark);
     for(let u=u0+.9;u<u1-.3;u+=1)plate(f,plane,u,u+.02,min.y+.05,max.y-.07,0,.008,M.mortar);}
    for(const x of [min.x+w*.25,max.x-w*.25])box(x-.06,max.y,(min.z+max.z)/2-.02,x+.06,max.y+.05,(min.z+max.z)/2+.02,M.steel);
    break;
   }
   case 'fabric':{
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f);let row=0;
     for(let y=min.y+.2;y<max.y-.04;y+=.2,row++){plate(f,plane,u0,u1,y-.015,y+.015,0,.014,M.seam);
      for(let u=u0+(row%2?.25:.5);u<u1-.1;u+=.5)plate(f,plane,u-.012,u+.012,y-.2,y,0,.012,M.seam);}}
    box(min.x+.04,max.y,min.z+.04,max.x-.04,max.y+.04,max.z-.04,M.fabric);
    break;
   }
   case 'stone':{
    box(min.x-.03,max.y-.06,min.z-.03,max.x+.03,max.y,max.z+.03,M.stone);
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f);let row=0;
     for(let y=min.y+.32;y<max.y-.1;y+=.32,row++){plate(f,plane,u0,u1,y-.01,y+.01,0,.008,M.mortar);
      for(let u=u0+(row%2?.3:.6);u<u1-.1;u+=.6)plate(f,plane,u-.01,u+.01,y,Math.min(y+.32,max.y-.06),0,.008,M.mortar);}}
    if(o.art!.design==='planter'){box(min.x+.08,max.y,min.z+.08,max.x-.08,max.y+.03,max.z-.08,M.soil);
     const g=new T.IcosahedronGeometry(Math.min(.42,d*.5),1);g.scale(1.3,.8,1);ctx.mesh(g,M.plant,(min.x+max.x)/2,max.y+.25,(min.z+max.z)/2);}
    break;
   }
   case 'steel':case 'brushedMetal':default:{
    for(const f of faces4(o)){const {plane,u0,u1}=faceOf(o,f);plate(f,plane,u0,u1,max.y-.05,max.y,0,.015,M.trim);}
   }
  }
  ctx.detail(0);
 }
 function shape(o:Obstacle){
  const {min,max}=o.box,w=max.x-min.x,d=max.z-min.z,h=max.y-min.y,alongX=w>=d,long=alongX?w:d,short=alongX?d:w,cx=(min.x+max.x)/2,cz=(min.z+max.z)/2;
  const at=(t:number)=>alongX?[min.x+t,cz] as const:[cx,min.z+t] as const;
  ctx.detail(0);
  switch(o.art!.design){
   case 'drums':{
    const n=Math.max(1,Math.round(long/short)),r=Math.min(short/2,long/n/2)*.97;
    for(let i=0;i<n;i++){const [x,z]=at(long*(i+.5)/n);
     ctx.mesh(new T.CylinderGeometry(r,r,h,20),i%2?M.paint:M.hazard,x,min.y+h/2,z);
     for(const y of [h*.33,h*.66])ctx.mesh(new T.CylinderGeometry(r+.012,r+.012,.035,20),M.steel,x,min.y+y,z);
     ctx.mesh(new T.CylinderGeometry(r*.92,r*.92,.012,20),M.steel,x,max.y+.006,z);}
    break;
   }
   case 'tank':{
    const r=Math.min(w,d)/2*.98;
    ctx.mesh(new T.CylinderGeometry(r,r,h-r*.35,24),M.steel,cx,min.y+(h-r*.35)/2,cz);
    const dome=new T.SphereGeometry(r,24,8,0,Math.PI*2,0,Math.PI/2);dome.scale(1,.35,1);ctx.mesh(dome,M.steel,cx,max.y-r*.35,cz);
    for(const y of [.25,h*.5])ctx.mesh(new T.CylinderGeometry(r+.015,r+.015,.05,24),M.paint,cx,min.y+y,cz);
    ctx.mesh(new T.CylinderGeometry(.06,.06,h*.8,10),M.trim,cx+(alongX?0:r+.02),min.y+h*.45,cz+(alongX?r+.02:0));
    break;
   }
   case 'pipes':{
    const s=o.art!.side,[nx,nz]=s?NORMAL[s]:[0,0];
    for(const [t,r] of [[long*.28,.1],[long*.72,.075]] as const){const [x,z]=at(t);
     ctx.mesh(new T.CylinderGeometry(r,r,h,14),M.steel,x,min.y+h/2,z);
     for(let y=.6;y<h;y+=1.2)ctx.mesh(new T.CylinderGeometry(r+.02,r+.02,.06,14),M.dark,x,min.y+y,z);}
    // Brackets tie both pipes back to the wall behind them.
    ctx.detail(1);
    if(s)for(const t of [long*.28,long*.72])for(let y=1.1;y<h;y+=1.6){const [x,z]=at(t),len=short/2+.02;
     const g=new T.BoxGeometry(nx?len:.05,.05,nx?.05:len);ctx.mesh(g,M.dark,x+nx*len/2,min.y+y,z+nz*len/2);}
    break;
   }
   case 'urns':{
    const pts=[[0,0],[.2,0],[.24,.06],[.18,.16],[.3,.45],[.34,.68],[.26,.9],[.2,.98],[.24,1.04],[.21,1.1],[0,1.1]].map(([x,y])=>new T.Vector2(x,y));
    const n=Math.max(1,Math.round(long/short)),sc=Math.min(short/.7,long/n/.7)*.98;
    for(let i=0;i<n;i++){const [x,z]=at(long*(i+.5)/n),g=new T.LatheGeometry(pts,18);g.scale(sc,h/1.1,sc);ctx.mesh(g,i%2?M.stone:M.concrete,x,min.y,z);}
    break;
   }
  }
 }
 return {pieces};
}
