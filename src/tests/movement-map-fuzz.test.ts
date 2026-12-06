import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {MAP_COURSES} from '../config/mapCourses';
import {emptyInput} from '../engine/types';
import {SeededRandom} from '../engine/simulation/random';
const DT=1/120;
const MAPS=['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang',...MAP_COURSES.map(c=>c.id)];
function fuzz(map:string,physics:'valorant'|'counterStrike',seed:number,seconds:number){
 const settings={...structuredClone(DEFAULT_SETTINGS),practiceMap:map as never,movementPhysics:physics,seed};
 const s=new Simulation('free','judge',settings);s.running=true;
 const m=s.movement,r=new SeededRandom(seed*131+map.length),radius=m.profile.radius,issues:string[]=[];
 let fwd=0,str=0,yaw=0,crouch=false,walk=false;
 for(let n=0;n<seconds*120;n++){
  if(r.next()<.02)fwd=[-1,0,1][Math.floor(r.next()*3)];if(r.next()<.02)str=[-1,0,1][Math.floor(r.next()*3)];
  if(r.next()<.01)yaw=r.next()*Math.PI*2;if(r.next()<.01)crouch=!crouch;if(r.next()<.005)walk=!walk;
  const jump=r.next()<.015;
  s.step(DT,{...emptyInput(),forward:fwd,strafe:str,movementYaw:yaw,crouch,walk,jump,jumpHeld:jump,jumpPresses:jump?1:0});
  const p=m.position;
  if(![p.x,p.y,p.z,m.velocity.x,m.velocity.y,m.velocity.z].every(Number.isFinite)){issues.push(`${map}/${physics}/${seed} non-finite at ${n}`);break;}
  if(p.y<-1)issues.push(`${map}/${physics}/${seed} fell through floor y=${p.y.toFixed(2)} at ${n}`);
  const h=m.crouch>.5?1.35:1.85;
  for(const o of s.obstacles){if(o.ramp)continue;const b=o.box;
   if(p.y>=b.max.y-.03||p.y+h<=b.min.y+.03)continue;
   const dx=Math.max(b.min.x-p.x,0,p.x-b.max.x),dz=Math.max(b.min.z-p.z,0,p.z-b.max.z);
   if(Math.hypot(dx,dz)<radius-.02){const f=(v:number[])=>v.map(x=>x.toFixed(2)).join(',');
    issues.push(`${map}/${physics}/${seed} inside box [${f(b.min.toArray())}..${f(b.max.toArray())}] at (${f(p.toArray())}) tick ${n}`);break;}
  }
  if(issues.length>5)break;
 }
 return issues;
}
describe('movement and collision under random input on every map',()=>{
 it('never leaves the player non-finite, under the floor or inside solid geometry',()=>{
  const issues:string[]=[];
  for(const map of MAPS)for(const physics of ['valorant','counterStrike'] as const)for(const seed of [1,2])issues.push(...fuzz(map,physics,seed,12));
  expect(issues.slice(0,20)).toEqual([]);
 },120000);
});
