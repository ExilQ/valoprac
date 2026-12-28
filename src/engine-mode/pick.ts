import type {Scene,SceneObject,Triple} from '@vwe/physics';

/** The spawn marker is selected like anything else, under an id no scene can use. */
export const SPAWN='@spawn';
export interface PickHit {id:string;distance:number;}
function boxEntry(o:Triple,d:Triple,center:Triple,size:Triple,q?:readonly number[]):number{
 let x=o[0]-center[0],y=o[1]-center[1],z=o[2]-center[2],dx=d[0],dy=d[1],dz=d[2];
 if(q){[x,y,z]=unturn(q,x,y,z);[dx,dy,dz]=unturn(q,dx,dy,dz);}
 let lo=0,hi=Infinity;
 for(const [p,v,s] of [[x,dx,size[0]],[y,dy,size[1]],[z,dz,size[2]]] as const){
  if(Math.abs(v)<1e-9){if(Math.abs(p)>s/2)return -1;continue;}
  const a=(-s/2-p)/v,b=(s/2-p)/v;lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(lo>hi)return -1;}
 return lo;
}
/** Turns a vector by the inverse of a unit quaternion. */
function unturn(q:readonly number[],x:number,y:number,z:number):Triple{
 const [a,b,c,w]=[-q[0],-q[1],-q[2],q[3]],tx=2*(b*z-c*y),ty=2*(c*x-a*z),tz=2*(a*y-b*x);
 return[x+w*tx+(b*tz-c*ty),y+w*ty+(c*tx-a*tz),z+w*tz+(a*ty-b*tx)];
}
function objectEntry(o:SceneObject,from:Triple,d:Triple):number{
 if(o.type==='sphere'){const x=from[0]-o.position[0],y=from[1]-o.position[1],z=from[2]-o.position[2],b=x*d[0]+y*d[1]+z*d[2],r=o.size[0]/2,q=b*b-(x*x+y*y+z*z-r*r);
  return q<0?-1:-b-Math.sqrt(q);}
 const t=boxEntry(from,d,o.position,o.size,o.rotation);if(t<0||o.type!=='ramp'||!o.ramp)return t;
 // Walk along the ray to where it goes under the slope; the air above a ramp is not the ramp.
 const k=o.ramp.axis==='x'?0:2,bottom=o.position[1]-o.size[1]/2,slope=o.size[1]/o.size[k]*o.ramp.ascending;
 const over=(s:number)=>from[1]+d[1]*s-(bottom+o.size[1]/2+(from[k]+d[k]*s-o.position[k])*slope);if(over(t)<=1e-6)return t;
 const rate=d[1]-d[k]*slope;if(rate>=-1e-9)return -1;const s=t+over(t)/-rate,p=[0,1,2].map(i=>from[i]+d[i]*s-o.position[i]);
 return p.every((v,i)=>Math.abs(v)<=o.size[i]/2+1e-6)?s:-1;
}
/** What a click hits. Zones are see-through, so solid things behind their walls win. */
export function pickScene(scene:Scene,from:Triple,direction:Triple):PickHit|null{
 let best:PickHit|null=null;const take=(id:string,distance:number)=>{if(distance>0&&(!best||distance<best.distance))best={id,distance};};
 const floor=direction[1]<0?-from[1]/direction[1]:Infinity;
 for(const o of scene.objects)take(o.id,objectEntry(o,from,direction));
 const s=scene.spawn.position;take(SPAWN,boxEntry(from,direction,[s[0],s[1]+.925,s[2]],[.6,1.85,.6]));
 if(best)return best;
 for(const z of scene.zones){const d=boxEntry(from,direction,z.position,z.size);if(d<floor+.01)take(z.id,d);}
 return best;
}
/** The point a new thing should stand on: the surface under the ray, or a point ahead on the floor. */
export function groundPoint(scene:Scene,from:Triple,direction:Triple,reach=60):Triple{
 let t=direction[1]<0?-from[1]/direction[1]:Infinity;
 for(const o of scene.objects)if(o.motion!=='dynamic'){const d=objectEntry(o,from,direction);if(d>0&&d<t)t=d;}
 t=Math.min(t,reach);const p:Triple=[from[0]+direction[0]*t,Math.max(0,from[1]+direction[1]*t),from[2]+direction[2]*t];
 // Set it on top of whatever it landed in.
 let y=0;for(const o of scene.objects){if(o.motion==='dynamic')continue;let top=o.position[1]+o.size[1]/2;
  if(o.type==='ramp'&&o.ramp){const k=o.ramp.axis==='x'?0:2;top=o.position[1]+(p[k]-o.position[k])/o.size[k]*o.ramp.ascending*o.size[1];}
  if(Math.abs(p[0]-o.position[0])<=o.size[0]/2+1e-6&&Math.abs(p[2]-o.position[2])<=o.size[2]/2+1e-6&&top<=p[1]+.02)y=Math.max(y,top);}
 return[p[0],y,p[2]];
}
