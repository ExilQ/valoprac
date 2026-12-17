import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {createScenario,scenarioRoute,SCENARIO_ROUTES} from '../training/scenarios/templates';
import {SCENARIO_ROUTE_TITLES} from '../training/scenarios/types';
import {scenarioTitleIsLiteral} from '../ui/trainingPresentation';
import {compileScenario,selectScenarioPlacements} from '../training/scenarios/compile';
import {validateScenario} from '../training/scenarios/validation';
import {COMPLEX_LEVEL,PEEK_ZONES} from '../engine/tactical/complex';
import {visibleBetween} from '../engine/tactical/levels';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type InputState,type Vec3} from '../engine/types';
import catalog from '../i18n/catalog.en.json';

// 13.13 (C57): bay F's Operator holds the front door from its 2.4 m platform with its back to the rear ramp. From the
// foot of the ramp its head is in plain view 14 m away and about 10 degrees up: a Sheriff head shot ends it, a body
// shot turns it, a run is heard (it fires about two seconds later) and running up the ramp walks into its shot.
const DT=1/120,DEG=180/Math.PI;
function play(seed:number,difficulty:'normal'|'advanced',{walk=true,drop=0,wait=0,climb=false}={}){
 const def=createScenario('ramp-rear');def.seed=seed;def.rules.difficulty=difficulty;
 const plan=compileScenario(validateScenario(def)),sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:def});sim.running=true;
 const step=(i:Partial<InputState>={})=>sim.step(DT,{...emptyInput(),...i});
 const live=()=>sim.targets.filter(t=>t.enabled&&t.active);const dead=()=>sim.defenders!.report.deaths>0;
 const eye=()=>new Vector3(sim.movement.position.x,sim.movement.position.y+sim.movement.eyeHeight,sim.movement.position.z);
 const go=(d:Vec3)=>{let n=0;while(Math.hypot(d.x-sim.movement.position.x,d.z-sim.movement.position.z)>.08&&n++<3000&&!dead())
  step({forward:1,walk,movementYaw:Math.atan2(-(d.x-sim.movement.position.x),-(d.z-sim.movement.position.z))});
  n=0;while(Math.hypot(sim.movement.velocity.x,sim.movement.velocity.z)>.3&&n++<60)step();};
 const foot=plan.route.at(-1)!;
 for(const d of [...plan.route.slice(1),...(climb?[{x:foot.x,y:2.4,z:37.4}]:[])])go(d);
 for(let n=0;n<wait*120&&!dead();n++)step();
 const t0=live()[0],head0=t0.headPosition(new Vector3());
 const view={seen:visibleBetween(COMPLEX_LEVEL.obstacles,eye(),head0),distance:eye().distanceTo(head0),
  up:Math.atan2(head0.y-eye().y,Math.hypot(head0.x-eye().x,head0.z-eye().z))*DEG};
 for(let k=0;k<8&&!dead()&&live().length;k++){const t=live()[0];
  const aim=t.headPosition(new Vector3());aim.y-=drop;aim.sub(eye());const gain=sim.settings.sensitivity*sim.settings.degreesPerCount;
  sim.look(-(Math.atan2(-aim.x,-aim.z)-sim.yaw)*DEG/gain,-(Math.atan2(aim.y,Math.hypot(aim.x,aim.z))-sim.pitch)*DEG/gain);
  step({fire:true,firePresses:1});for(let n=0;n<30&&!dead();n++)step();}
 for(let n=0;n<240&&!dead()&&live().length;n++)step();
 const r=sim.defenders!.report;
 return {weapon:sim.weaponId,...view,eliminations:sim.stats.eliminations,deaths:r.deaths,health:r.health,enemyShots:r.enemyShots};
}
const SEEDS=[1947,7319,42,5,99,2024];
describe('C57 Sheriff up the rear ramp of research bay F',()=>{
 it('walks the rear corridor to the foot of the ramp below the Operator, which holds the front door',()=>{
  const route=scenarioRoute('ramp-rear'),f=PEEK_ZONES.find(z=>z.id==='F')!;
  expect(route.recommended).toBe('sheriff');expect(route.primaryBots.map(x=>[x.id,x.weapon])).toEqual([['F-1','operator']]);
  const def=validateScenario(createScenario('ramp-rear'));expect(def.player.weapon).toBe('sheriff');
  const plan=compileScenario(def);expect(plan.geometry.spawnThreats).toEqual([]);expect(route.spawn.z).toBeGreaterThan(38);
  const sniper=route.primaryBots[0].position,end=route.route.at(-1)!;expect(sniper.y).toBeCloseTo(2.4,9);expect(end.y).toBe(0);
  for(const s of selectScenarioPlacements(createScenario('ramp-rear'),0)){
   expect(s.facingYaw).toBeCloseTo(Math.atan2(f.entry.x-s.position.x,f.entry.z-s.position.z),9);
   const face={x:Math.sin(s.facingYaw!),z:Math.cos(s.facingYaw!)};expect(face.x*(end.x-s.position.x)+face.z*(end.z-s.position.z)).toBeLessThan(-5);
  }
  const en=new Map(catalog.entries.map(e=>[e.source,e.en]));
  expect(en.get(route.title)).toBe('Sheriff up the rear ramp');expect(en.get(route.objective)).toMatch(/one Sheriff shot into the head/);
  expect(en.get(route.description)).toBe('Tactical peeking lab, bay F rear ramp');
 });
 it('every route title matches its listed title, so the run header translates it (a mismatch reads as a custom name)',()=>{
  for(const r of SCENARIO_ROUTES){expect(SCENARIO_ROUTE_TITLES[r.id],r.id).toBe(r.title);
   expect(scenarioTitleIsLiteral({scenario:createScenario(r.id)} as never),r.id).toBe(false);}
 });
 it('from the foot of the ramp his head is in view 14 m away and 10 degrees up; one head shot ends him at full health',()=>{
  for(const seed of SEEDS)for(const difficulty of ['normal','advanced'] as const){const r=play(seed,difficulty);
   expect(r,`${seed} ${difficulty}`).toMatchObject({weapon:'sheriff',seen:true,eliminations:1,deaths:0,health:150,enemyShots:0});
   expect(r.distance).toBeGreaterThan(13.5);expect(r.distance).toBeLessThan(14.5);expect(r.up).toBeGreaterThan(9);expect(r.up).toBeLessThan(11);}
 },180000);
 it('body shots turn him, and in some seeds he fires first',()=>{
  const runs=SEEDS.flatMap(seed=>(['normal','advanced'] as const).map(d=>play(seed,d,{drop:.45})));
  expect(runs.filter(r=>r.deaths===1).length).toBeGreaterThanOrEqual(3);
  for(const r of runs)expect(r.deaths===1?r.enemyShots:1).toBeGreaterThan(0);
 },180000);
 it('a run is heard: he turns and fires within about two seconds; running up the ramp walks into his shot',()=>{
  for(const seed of [1947,7319,42]){
   expect(play(seed,'normal',{walk:false,wait:2}).enemyShots,`wait ${seed}`).toBeGreaterThan(0);
   expect(play(seed,'normal',{wait:3}).enemyShots,`walk wait ${seed}`).toBe(0);
  }
  const climbs=[1947,7319,42].flatMap(seed=>(['normal','advanced'] as const).map(d=>play(seed,d,{walk:false,climb:true})));
  expect(climbs.filter(r=>r.deaths===1).length).toBeGreaterThanOrEqual(5);
 },180000);
});
