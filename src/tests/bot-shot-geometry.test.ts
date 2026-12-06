import {describe,expect,it} from 'vitest';
import {Ray,Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {MAP_COURSES} from '../config/mapCourses';
import {emptyInput} from '../engine/types';
import {SeededRandom} from '../engine/simulation/random';
const DT=1/120;
// Every damaging bot shot is re-traced against the map boxes independently:
// the walls it crosses must equal the penetrated layers the ballistic tracer reported.
describe('bot shots respect map geometry',()=>{it('never damage the player through an unreported wall',()=>{
 const maps=['complex','tactical','site','mid','tower','multi','wallbang','garage','long',...MAP_COURSES.map(c=>c.id)];
 const issues:string[]=[];let total=0,damaging=0,through=0,mapsWithBots=0;
 for(const map of maps)for(const seed of [3,4]){
  const s=new Simulation('free','judge',{...structuredClone(DEFAULT_SETTINGS),practiceMap:map as never,seed});s.running=true;
  if(!s.defenders)continue;mapsWithBots+=seed===3?1:0;
  const r=new SeededRandom(seed*9);let fwd=0,str=0,yaw=s.yaw;
  for(let n=0;n<120*25&&s.running;n++){
   if(r.next()<.02)fwd=[-1,0,1][Math.floor(r.next()*3)];if(r.next()<.02)str=[-1,0,1][Math.floor(r.next()*3)];if(r.next()<.01)yaw=r.next()*Math.PI*2;
   const before=s.defenders.shots.at(-1)?.id??0;
   s.step(DT,{...emptyInput(),forward:fwd,strafe:str,movementYaw:yaw});
   for(const shot of s.defenders.shots)if((shot.id??0)>before){total++;
    if(!(shot.damage&&shot.damage>0))continue;damaging++;
    const o=new Vector3(shot.origin.x,shot.origin.y,shot.origin.z),hit=new Vector3(shot.impact.x,shot.impact.y,shot.impact.z),dist=o.distanceTo(hit);
    const ray=new Ray(o,hit.clone().sub(o).normalize());let crossings=0;const tmp=new Vector3();
    for(const ob of s.obstacles){const b=ob.box.clone().expandByScalar(-1e-4);if(b.containsPoint(o))continue;const p=ray.intersectBox(b,tmp);if(p&&o.distanceTo(p)<dist-1e-3)crossings++;}
    const layers=shot.penetratedLayers??0;if(layers>0)through++;
    if(crossings!==layers)issues.push(`${map}/${seed} shot ${shot.id} damage ${shot.damage} crosses ${crossings} boxes, reported ${layers}`);
   }
  }
 }
 expect(mapsWithBots).toBeGreaterThan(10);expect(damaging).toBeGreaterThan(30);expect(through).toBeGreaterThan(0);
 expect([...new Set(issues)].slice(0,20)).toEqual([]);
},300000);});
