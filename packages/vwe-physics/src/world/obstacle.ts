import {Box3} from '../math/box3';
import type {SurfaceId} from '../config/surfaces';
/** Static collision volume: an axis-aligned box, or the wedge under a ramp
 * plane that rises along x or z inside the box. */
export interface Obstacle {
 box:Box3;
 kind:'cover'|'wall';
 /** Explicit ballistic material; wins over surfaceId in every ruleset. */
 material?:SurfaceId;
 /** Authored surface used from materials-v3 on. */
 surfaceId?:SurfaceId;
 groundSurfaceId?:SurfaceId;
 ramp?:{axis:'x'|'z';low:number;high:number;ascending:1|-1};
}
/** Height of the walkable top at (x, z): the box top, or the ramp plane clamped to the box. */
export function surfaceHeight(o:Obstacle,x:number,z:number){if(!o.ramp)return o.box.max.y;
 const r=o.ramp,v=r.axis==='x'?x:z,min=o.box.min[r.axis],max=o.box.max[r.axis];
 const t=Math.max(0,Math.min(1,(v-min)/(max-min)));
 return r.low+(r.high-r.low)*(r.ascending===1?t:1-t);}
/** Box obstacle from a centre and size. */
export function boxObstacle(x:number,y:number,z:number,w:number,h:number,d:number,kind:'cover'|'wall'='wall',extra:Partial<Omit<Obstacle,'box'|'kind'>>={}):Obstacle{
 return{box:Box3.fromCenter(x,y,z,w,h,d),kind,...extra};
}
