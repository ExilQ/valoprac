import {LEVEL_SPECS} from '../../config/tactical';
import {LEVELS,standingSpace,visibleBetween} from '../../engine/tactical/levels';
import {CURRENT_SIMULATION_RULES} from '../../engine/simulation/rules';
import type {Vec3} from '../../engine/types';
import {EXPOSURE_ENTRIES,type ExerciseOptions,type ExposureDoors,type ExposureMap} from './types';

/** 13.11: where the player stands and where targets can show behind each of the two doors (left, right). */
export interface EntryLayout {stand:Vec3;yaw:number;entries:readonly [readonly Vec3[],readonly Vec3[]];}
const layouts=new Map<string,EntryLayout>();

/** The player stands at the back of the corridor halfway between the first two doors and looks at the wall
 * between them, so both doors lie inside the view (27-44 degrees to either side). Each of the two rooms is one
 * entry: every grid point on its floor where a standing target's head and chest can be seen from the player's
 * eye and a target fits clear of walls, cover, steps and ramps. The third room shows only a sliver far outside
 * the view (about 67 degrees), so it takes no targets. C33: `doors` 'right' stands halfway between the second and
 * third doors instead, with rooms 1 and 2 as the left and right entries. */
export function entryLayout(map:ExposureMap,doors:ExposureDoors='left'):EntryLayout{
 const key=`${map}:${doors}`,cached=layouts.get(key);if(cached)return cached;
 const level=LEVELS[map],spec=LEVEL_SPECS[map],width=spec.width,e=EXPOSURE_ENTRIES,first=doors==='right'?1:0;
 const stand={x:width/2+first*width,y:0,z:e.standZ},eye={x:stand.x,y:e.eyeHeight,z:stand.z};
 const ramps=level.obstacles.filter(o=>o.ramp);
 const room=(i:number)=>{const spots:Vec3[]=[],h=spec.heights[i];
  for(let x=i*width-width/2+e.wallMargin;x<=i*width+width/2-e.wallMargin+1e-9;x+=e.sampleMeters)
   for(let z=-e.wallMargin;z>=-spec.depth+e.wallMargin-1e-9;z-=e.sampleMeters){
    // A raised room's landing starts 6 m in; nearer than that its floor is the ground beside the ramp.
    const p={x:+x.toFixed(2),y:h>0&&z<=-6?h:0,z:+z.toFixed(2)};
    if(!standingSpace(level.obstacles,p,e.clearance))continue;
    if(ramps.some(o=>p.x+e.clearance>o.box.min.x&&p.x-e.clearance<o.box.max.x&&p.z+e.clearance>o.box.min.z&&p.z-e.clearance<o.box.max.z))continue;
    if(e.sightHeights.every(s=>visibleBetween(level.obstacles,eye,{x:p.x,y:p.y+s,z:p.z},CURRENT_SIMULATION_RULES)))spots.push(p);}
  return spots;};
 const layout:EntryLayout={stand,yaw:0,entries:[room(first),room(first+1)]};
 layouts.set(key,layout);return layout;
}
/** The entry layout of a map exposure run, or null for every other run. */
export function exerciseEntries(options:ExerciseOptions):EntryLayout|null{
 return options.kind==='exposure'&&options.map?entryLayout(options.map,options.doors):null;}
/** The map an exercise runs on: the free range, or a map exposure run's focused map. */
export function exerciseMap(options:ExerciseOptions):'range'|ExposureMap{return options.kind==='exposure'&&options.map?options.map:'range';}
