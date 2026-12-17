import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {createScenario,scenarioRoute} from '../training/scenarios/templates';
import {compileScenario,selectScenarioPlacements} from '../training/scenarios/compile';
import {validateScenario} from '../training/scenarios/validation';
import {COMPLEX_LEVEL,PEEK_ZONES} from '../engine/tactical/complex';
import {visibleBetween} from '../engine/tactical/levels';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type InputState,type Vec3} from '../engine/types';
import catalog from '../i18n/catalog.en.json';

// 13.13 (C53): bay H's rear ramp climbs to the 1.2 m platform behind both defenders, which hold the front door. From
// the top both are in view with nothing between them. A shot turns the other toward the player, and it fires about a
// second later, so the second kill has to follow at once (bay G's dividers let the player wait instead, C51).
const DT=1/120,DEG=180/Math.PI;
function play(seed:number,difficulty:'normal'|'advanced',order:'near'|'far',gap:number,walk=true){
 const def=createScenario('high-rear');def.seed=seed;def.rules.difficulty=difficulty;
 const plan=compileScenario(def),sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:def});sim.running=true;
 const step=(i:Partial<InputState>={})=>sim.step(DT,{...emptyInput(),...i});
 const live=()=>sim.targets.filter(t=>t.enabled&&t.active);
 const dead=()=>sim.defenders!.report.deaths>0;
 const eye=()=>new Vector3(sim.movement.position.x,sim.movement.position.y+sim.movement.eyeHeight,sim.movement.position.z);
 const go=(d:Vec3)=>{let n=0;while(Math.hypot(d.x-sim.movement.position.x,d.z-sim.movement.position.z)>.08&&n++<3000&&!dead())
  step({forward:1,walk,movementYaw:Math.atan2(-(d.x-sim.movement.position.x),-(d.z-sim.movement.position.z))});
  n=0;while(Math.hypot(sim.movement.velocity.x,sim.movement.velocity.z)>.3&&n++<60)step();};
 for(const d of plan.route.slice(1))go(d);
 const seen=()=>live().filter(t=>visibleBetween(COMPLEX_LEVEL.obstacles,eye(),t.headPosition(new Vector3())))
  .sort((a,b)=>Math.hypot(a.position.x-sim.movement.position.x,a.position.z-sim.movement.position.z)-Math.hypot(b.position.x-sim.movement.position.x,b.position.z-sim.movement.position.z));
 const inView=dead()?0:seen().length;let kills=0;
 for(let k=0;k<6&&!dead()&&live().length;k++){
  const list=seen(),t=k===0&&order==='far'?list.at(-1):list[0];if(!t){step();continue;}
  const head=t.headPosition(new Vector3()).sub(eye()),gain=sim.settings.sensitivity*sim.settings.degreesPerCount;
  sim.look(-(Math.atan2(-head.x,-head.z)-sim.yaw)*DEG/gain,-(Math.atan2(head.y,Math.hypot(head.x,head.z))-sim.pitch)*DEG/gain);
  step({fire:true,firePresses:1});
  if(sim.stats.eliminations>kills){kills=sim.stats.eliminations;for(let n=0;n<gap*120&&!dead();n++)step();}else for(let n=0;n<24;n++)step();
 }
 for(let n=0;n<240&&!dead()&&live().length;n++)step();
 const r=sim.defenders!.report;
 return {inView,eliminations:sim.stats.eliminations,deaths:r.deaths,health:r.health,enemyShots:r.enemyShots};
}
describe('C53 rear-ramp double clear of research bay H',()=>{
 it('climbs the rear ramp to the platform behind both defenders, which hold the front door',()=>{
  const route=scenarioRoute('high-rear'),h=PEEK_ZONES.find(z=>z.id==='H')!;
  expect(route.primaryBots.map(b=>b.id).sort()).toEqual(['H-1','H-2']);expect(route.exposurePolicy).toBe('crossfire');
  const plan=compileScenario(validateScenario(createScenario('high-rear')));
  expect(plan.geometry.spawnThreats).toEqual([]);expect(plan.geometry.revealed.slice().sort()).toEqual(['H-1','H-2']);
  expect(route.spawn.z).toBeGreaterThan(38);
  const end=route.route.at(-1)!,raised=route.primaryBots.find(b=>b.id==='H-1')!;
  expect(end.y).toBeCloseTo(1.2,9);expect(Math.hypot(end.x-raised.position.x,end.z-raised.position.z)).toBeLessThan(4);
  for(const s of selectScenarioPlacements(createScenario('high-rear'),0))
   expect(s.facingYaw).toBeCloseTo(Math.atan2(h.entry.x-s.position.x,h.entry.z-s.position.z),9);
  const en=new Map(catalog.entries.map(e=>[e.source,e.en]));
  expect(en.get(route.title)).toBe('Rear-ramp double clear');expect(en.get(route.objective)).toMatch(/straight onto it/);
  expect(en.get(route.description)).toBe('Tactical peeking lab, bay H rear door');
 });
 it('walking up unseen, a second kill straight after the first clears both at full health, in either order',()=>{
  for(const seed of [1947,7319,42])for(const order of ['near','far'] as const)for(const difficulty of ['normal','advanced'] as const){
   const r=play(seed,difficulty,order,.3);
   expect(r.inView,`${seed} ${order} ${difficulty}`).toBe(2);
   expect(r,`${seed} ${order} ${difficulty}`).toMatchObject({eliminations:2,deaths:0,health:150});
  }
 },120000);
 it('waiting two seconds after the first kill lets the other defender turn and win; a run up the ramp is heard',()=>{
  for(const seed of [1947,7319,42]){
   for(const order of ['near','far'] as const){const r=play(seed,'advanced',order,2);expect(r.deaths,`${seed} ${order}`).toBe(1);expect(r.eliminations).toBe(1);}
   const run=play(seed,'advanced','near',.3,false);expect(run.deaths,`run ${seed}`).toBe(1);expect(run.eliminations).toBe(0);
  }
 },120000);
});
