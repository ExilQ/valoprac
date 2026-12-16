import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {createScenario,scenarioRoute} from '../training/scenarios/templates';
import {compileScenario} from '../training/scenarios/compile';
import {COMPLEX_LEVEL} from '../engine/tactical/complex';
import {visibleBetween} from '../engine/tactical/levels';
import {playerVisibilitySamples} from '../engine/tactical/DefenderAI';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type InputState,type Vec3} from '../engine/types';

// 13.13 (C50): research-lab bay C had no route. Its 2.2 m box, 6-9 m short of the Sheriff, shades a 1.5 m lane; from
// the door the player crosses about 4.5 m of open floor to reach it. Running across gives the Sheriff one shot, walking
// two or three. From the lane a stopped peek past the box meets the Sheriff at under 10 m.
const DT=1/120,DEG=180/Math.PI;
function samplesSeen(at:Vec3,heads:Vec3[]){
 let worst=0;
 for(const yaw of [0,Math.PI/2,Math.PI]){
  const points=playerVisibilitySamples({position:at,velocity:{x:0,y:0,z:0},eyeHeight:1.6,crouch:0,grounded:true,yaw,pitch:0});
  for(const h of heads)worst=Math.max(worst,points.filter(q=>visibleBetween(COMPLEX_LEVEL.obstacles,h,q)).length);
 }
 return worst;
}
function play(walk:boolean,seed:number){
 const def=createScenario('crate-dash');def.seed=seed;
 const plan=compileScenario(def),sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:def});sim.running=true;
 const step=(i:Partial<InputState>={})=>sim.step(DT,{...emptyInput(),...i}),index=sim.targets.findIndex(t=>t.enabled);
 const memory=()=>(sim.defenders as unknown as {memories:{visible:number}[]}).memories[index];
 let count=0;
 const go=(d:Vec3,w:boolean)=>{while(Math.hypot(d.x-sim.movement.position.x,d.z-sim.movement.position.z)>.08&&count++<4000)
  step({forward:1,walk:w,movementYaw:Math.atan2(-(d.x-sim.movement.position.x),-(d.z-sim.movement.position.z))});};
 // The crossing is the leg from inside the door to the box's lane.
 plan.route.slice(1,-1).forEach((d,k)=>go(d,walk&&k===2));
 const crossing={shots:sim.defenders!.report.enemyShots,health:sim.defenders!.report.health};
 let hidden=true;for(let n=0;n<120;n++){step();hidden&&=memory().visible===0;}
 go(plan.route.at(-1)!,false);
 let n=0;while(Math.hypot(sim.movement.velocity.x,sim.movement.velocity.z)>.3&&n++<60)step();
 const head=sim.targets[index].headPosition(new Vector3()),d=head.sub(sim.movement.position).sub(new Vector3(0,sim.movement.eyeHeight,0));
 const gain=sim.settings.sensitivity*sim.settings.degreesPerCount;
 sim.look(-(Math.atan2(-d.x,-d.z)-sim.yaw)*DEG/gain,-(Math.atan2(d.y,Math.hypot(d.x,d.z))-sim.pitch)*DEG/gain);
 step({fire:true,firePresses:1});for(let k=0;k<30;k++)step();
 return {crossing,hidden,hit:sim.shots.at(-1)?.hit,eliminations:sim.stats.eliminations,deaths:sim.defenders!.report.deaths};
}
describe('C50 forward-crate dash on research bay C',()=>{
 it('crosses open floor into a lane the box hides, and ends past the box within 10 m of the Sheriff',()=>{
  const route=scenarioRoute('crate-dash'),plan=compileScenario(createScenario('crate-dash'));
  expect(route.primaryBots.map(b=>[b.id,b.weapon])).toEqual([['C-1','sheriff']]);
  expect(plan.geometry.spawnThreats).toEqual([]);expect(plan.geometry.revealed).toEqual(['C-1']);
  const bot=route.primaryBots[0],heads=[bot.position,...bot.alternatives].map(q=>({x:q.x,y:q.y+1.68,z:q.z}));
  const [,,inside,lane,cover,peek]=route.route;
  // Inside the door and along the lane behind the box the Sheriff sees none of the nine body samples.
  for(const at of [inside,lane,cover,{x:(lane.x+cover.x)/2,y:0,z:(lane.z+cover.z)/2}])expect(samplesSeen(at,heads)).toBe(0);
  // The crossing between them is open: its middle shows the whole body.
  expect(samplesSeen({x:(inside.x+lane.x)/2,y:0,z:inside.z},heads)).toBe(9);
  expect(Math.abs(lane.x-inside.x)).toBeGreaterThan(7);
  expect(samplesSeen(peek,heads)).toBeGreaterThan(0);expect(Math.hypot(peek.x-bot.position.x,peek.z-bot.position.z)).toBeLessThan(10);
 });
 it('a run across draws one shot; a walk draws more and costs more health',()=>{
  for(const seed of [1947,7319,42]){const run=play(false,seed),walk=play(true,seed);
   expect(run.crossing.shots,`seed ${seed}`).toBe(1);expect(run.crossing.health).toBeGreaterThanOrEqual(95);
   expect(walk.crossing.shots,`seed ${seed}`).toBeGreaterThanOrEqual(2);expect(walk.crossing.health).toBeLessThan(run.crossing.health);
   for(const r of [run,walk]){expect(r.hidden).toBe(true);expect(r.deaths).toBe(0);expect(r.hit).toBe('head');expect(r.eliminations).toBe(1);}}
 },90000);
});
