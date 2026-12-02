import type {TacticalLevel} from '../engine/tactical/levels';
import type {Obstacle} from '../engine/collision/environment';

/**
 * 12.54: the 2D map plan on the home screen is drawn from precomputed outlines
 * (public/map-plans.json), so the landing page does not download Three.js just
 * to build level geometry. scripts/export-map-plans.mjs writes the file from
 * the real levels and src/tests/audit-1254.test.ts fails if it drifts.
 */
export interface MapPlan {
  title:string;bounds:[number,number,number,number];
  /** [minX, minZ, width, depth, wall(1) | cover(0)] per obstacle. */
  boxes:[number,number,number,number,0|1][];
  route:[number,number][];defenders:[number,number][];spawn:[number,number];entryYaw:number;
  transfer:[[number,number],[number,number]]|null;
}
const r=(v:number)=>Math.round(v*1000)/1000;
const RANGE_BOUNDS:[number,number,number,number]=[-13,-31,26,42];
/** Pure conversion used by the export script and the drift test. */
export function mapPlanFor(level:TacticalLevel|undefined|null,environment:readonly Obstacle[]):MapPlan{
  const obstacles=level?.obstacles??environment,b=level?.bounds??RANGE_BOUNDS,spawn=level?.spawn??{x:0,y:0,z:5};
  return {title:level?.title??'기본 사격장',bounds:[r(b[0]),r(b[1]),r(b[2]),r(b[3])],
    boxes:obstacles.map(o=>[r(o.box.min.x),r(o.box.min.z),r(Math.max(.12,o.box.max.x-o.box.min.x)),r(Math.max(.12,o.box.max.z-o.box.min.z)),o.kind==='wall'?1:0]),
    route:(level?.route??[]).map(p=>[r(p.x),r(p.z)]),defenders:(level?.angles??[]).map(a=>[r(a.position.x),r(a.position.z)]),
    spawn:[r(spawn.x),r(spawn.z)],entryYaw:r(level?.entryYaw??0),
    transfer:level?.transfer?[[r(level.transfer.entry.x),r(level.transfer.entry.z)],[r(level.transfer.exit.x),r(level.transfer.exit.z)]]:null};
}
export type MapPlans=Record<string,MapPlan>;
let plans:Promise<MapPlans|null>|null=null;
/** Fetches the plan file once per page. */
export function loadMapPlans(fetcher:typeof fetch=fetch):Promise<MapPlans|null>{
  plans??=fetcher('/map-plans.json').then(r=>r.ok?r.json() as Promise<{schema:number;maps:MapPlans}>:null).then(d=>d?.schema===1?d.maps:null).catch(()=>null);
  return plans;
}
