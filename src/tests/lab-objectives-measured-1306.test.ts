import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {createScenario,scenarioRoute} from '../training/scenarios/templates';
import {compileScenario} from '../training/scenarios/compile';
import {COMPLEX_LEVEL} from '../engine/tactical/complex';
import {visibleBetween} from '../engine/tactical/levels';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type InputState,type Vec3} from '../engine/types';
import catalog from '../i18n/catalog.en.json';

// 13.13 (C52): research bays B and F each hold one Operator. B's objective told the player to bait a shot at the jamb
// and re-peek during the bolt; F's to check the 2.4 m angle while climbing the ramp. Measured against the Operator at
// the routes' default difficulty, the bait won 2-8 runs in 10 depending on the swing depth (a wide swing never),
// and running for the ramp drew the first shot every time (fatal on every seed here, 1 of 4 live). Stopping where the Operator first shows wins every run
// on both routes, so both objectives now teach that. The bay names also read "picking" for 피킹 in English.
const DT=1/120,DEG=180/Math.PI,SEEDS=[1947,7319,42,1,2,3,4,5,6,7];
type Plan={stopOnSight:boolean;react:number;bait?:number};
function play(id:'sniper-jamb'|'ramp-approach',seed:number,plan:Plan){
 const def=createScenario(id);def.seed=seed;const route=compileScenario(def).route;
 const sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:def});sim.running=true;
 const step=(i:Partial<InputState>={})=>sim.step(DT,{...emptyInput(),...i}),index=sim.targets.findIndex(t=>t.enabled);
 const health=()=>sim.defenders!.report.health,alive=()=>health()>0&&!sim.stats.eliminations;
 const sees=()=>{const h=sim.targets[index].headPosition(new Vector3()),p=sim.movement.position;
  return visibleBetween(COMPLEX_LEVEL.obstacles,{x:p.x,y:p.y+sim.movement.eyeHeight,z:p.z},{x:h.x,y:h.y,z:h.z});};
 const halt=()=>{let n=0;while(Math.hypot(sim.movement.velocity.x,sim.movement.velocity.z)>.3&&n++<80)step();};
 let count=0,contact=null as Vec3|null;
 const go=(d:Vec3,watch:boolean)=>{while(Math.hypot(d.x-sim.movement.position.x,d.z-sim.movement.position.z)>.08&&count++<8000&&health()>0){
  if(watch&&!contact&&sees()){contact={...sim.movement.position};return true;}
  step({forward:1,movementYaw:Math.atan2(-(d.x-sim.movement.position.x),-(d.z-sim.movement.position.z))});}return false;};
 const fight=()=>{halt();const t=sim.time;while(sim.time-t<plan.react&&health()>0)step();if(health()<=0)return;
  const head=sim.targets[index].headPosition(new Vector3()),d=head.sub(sim.movement.position).sub(new Vector3(0,sim.movement.eyeHeight,0));
  const gain=sim.settings.sensitivity*sim.settings.degreesPerCount;
  sim.look(-(Math.atan2(-d.x,-d.z)-sim.yaw)*DEG/gain,-(Math.atan2(d.y,Math.hypot(d.x,d.z))-sim.pitch)*DEG/gain);
  step({fire:true,firePresses:1});for(let k=0;k<40;k++)step();};
 if(plan.bait!==undefined){
  // Up to the jamb unseen, then swing out to the bait depth and back until the Operator fires (at most three times).
  for(const d of route.slice(1,3))go(d,false);const hide={x:-18,y:0,z:-17.6};go(hide,false);halt();
  for(let tries=0;tries<3&&!sim.defenders!.report.enemyShots&&health()>0;tries++){go({x:-18,y:0,z:plan.bait},false);go(hide,false);halt();
   for(let n=0;n<90&&!sim.defenders!.report.enemyShots;n++)step();}
  if(health()>0){go({x:-18,y:0,z:-20},false);fight();}
 }else for(const d of route.slice(1)){if(!alive())break;if(go(d,plan.stopOnSight)){fight();if(!alive())break;go(d,false);}}
 return {won:sim.stats.eliminations===1&&health()>0,died:health()<=0,contact,shots:sim.defenders!.report.enemyShots};
}
const tally=(id:'sniper-jamb'|'ramp-approach',plan:Plan)=>{const runs=SEEDS.map(s=>play(id,s,plan));
 return {wins:runs.filter(r=>r.won).length,deaths:runs.filter(r=>r.died).length,contacts:runs.map(r=>r.contact),shots:runs.map(r=>r.shots)};};
describe('C52 research bays B and F teach what wins',()=>{
 it('bay B: a stop at the jamb edge wins every run; a bait swing wins at most half',()=>{
  const stop=tally('sniper-jamb',{stopOnSight:true,react:.35});
  expect(stop.wins).toBe(10);for(const c of stop.contacts){expect(c!.z).toBeGreaterThan(-18.8);expect(c!.z).toBeLessThan(-18);}
  for(const bait of [-18.5,-19])expect(tally('sniper-jamb',{stopOnSight:false,react:.25,bait}).wins,`bait ${bait}`).toBeLessThanOrEqual(5);
  expect(tally('sniper-jamb',{stopOnSight:false,react:.25,bait:-19}).deaths).toBe(10);
  // Running straight through without stopping: the sniper fires first in every run (live, it killed 3 runs of 4).
  for(const shots of tally('sniper-jamb',{stopOnSight:false,react:.25}).shots)expect(shots).toBeGreaterThanOrEqual(1);
 },120000);
 it('bay F: the Operator shows from the floor before the ramp; stopping there wins, running for the ramp draws fire first',()=>{
  const stop=tally('ramp-approach',{stopOnSight:true,react:.35}),ramp=scenarioRoute('ramp-approach').route;
  expect(stop.wins).toBe(10);
  for(const c of stop.contacts){expect(c!.y).toBe(0);expect(c!.z).toBeLessThan(ramp.at(-3)!.z);expect(c!.x).toBeGreaterThan(-15.7);expect(c!.x).toBeLessThan(-14);}
  // Running for the ramp: the sniper fires first in every run (here it kills all ten; live it killed 1 of 4).
  const run=tally('ramp-approach',{stopOnSight:false,react:.25});for(const shots of run.shots)expect(shots).toBeGreaterThanOrEqual(1);
  expect(run.wins).toBe(0);
 },120000);
 it('the objectives say so, and 피킹 reads as peek in English',()=>{
  const b=scenarioRoute('sniper-jamb').objective,f=scenarioRoute('ramp-approach').objective;
  expect(b).toContain('문틀 끝까지만');expect(b).toContain('미끼');expect(f).toContain('멈춰');expect(f).toContain('경사로까지 뛰어가면 저격수가 먼저 쏩니다');expect(b).toContain('저격수가 먼저 쏩니다');
  const entries=(catalog as {entries:{source:string;en:string}[]}).entries;
  for(const text of [b,f])expect(entries.some(e=>e.source===text),text).toBe(true);
  for(const e of entries.filter(e=>e.source.includes('피킹'))){expect(e.en,e.source).toMatch(/peek/i);expect(e.en,e.source).not.toMatch(/picking/i);}
 });
});
