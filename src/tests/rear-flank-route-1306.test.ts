import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {createScenario,scenarioRoute} from '../training/scenarios/templates';
import {compileScenario,selectScenarioPlacements} from '../training/scenarios/compile';
import {PEEK_ZONES} from '../engine/tactical/complex';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type InputState} from '../engine/types';

// 13.13 (C49): research-lab bay A had no route. Its rifle holds the front door and sees 80 degrees either side, so the
// rear door reaches its back. Scenario defenders faced the player's start; a route can now name the point they hold.
// The rear flank starts in the rear corridor, out of the defender's line: a walk reaches its back unheard and unseen,
// a run is heard and the defender turns and fires first.
const DT=1/120,DEG=180/Math.PI;
function play(walk:boolean,seed=1947){
 const def=createScenario('rear-flank');def.seed=seed;
 const plan=compileScenario(def),sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:def});sim.running=true;
 const step=(i:Partial<InputState>={})=>sim.step(DT,{...emptyInput(),...i}),index=sim.targets.findIndex(t=>t.enabled);
 const memory=()=>(sim.defenders as unknown as {memories:{state:string;face:{x:number;z:number}}[]}).memories[index];
 let alerted=false,count=0;
 for(const d of plan.route.slice(1))while(Math.hypot(d.x-sim.movement.position.x,d.z-sim.movement.position.z)>.08&&count++<3000){
  step({forward:1,walk,movementYaw:Math.atan2(-(d.x-sim.movement.position.x),-(d.z-sim.movement.position.z))});alerted||=memory().state!=='holding';}
 for(let n=0;n<36;n++)step();
 const face={...memory().face},state=memory().state,head=sim.targets[index].headPosition(new Vector3());
 const d=head.sub(sim.movement.position).sub(new Vector3(0,sim.movement.eyeHeight,0)),gain=sim.settings.sensitivity*sim.settings.degreesPerCount;
 sim.look(-(Math.atan2(-d.x,-d.z)-sim.yaw)*DEG/gain,-(Math.atan2(d.y,Math.hypot(d.x,d.z))-sim.pitch)*DEG/gain);
 step({fire:true,firePresses:1});for(let n=0;n<10;n++)step();
 return {alerted,face,state,report:sim.defenders!.report,eliminations:sim.stats.eliminations,hit:sim.shots.at(-1)?.hit};
}
describe('C49 rear-door flank on research bay A',()=>{
 it('starts in the rear corridor out of sight and reveals the bay A rifle through the rear door',()=>{
  const route=scenarioRoute('rear-flank'),a=PEEK_ZONES.find(z=>z.id==='A')!,plan=compileScenario(createScenario('rear-flank'));
  expect(route.primaryBots.map(b=>b.id)).toEqual(['A-1']);
  expect(route.spawn.z).toBeLessThan(-38);expect(-Math.cos(route.yaw)).toBeGreaterThan(.99);
  expect(plan.geometry.spawnThreats).toEqual([]);expect(plan.geometry.revealed).toEqual(['A-1']);
  const end=route.route.at(-1)!,bot=route.primaryBots[0].position;
  expect(end.z).toBeLessThan(bot.z);expect(Math.hypot(end.x-bot.x,end.z-bot.z)).toBeLessThan(4.5);
  // The defender holds the front door; other routes still face the player's start.
  for(const sector of selectScenarioPlacements(createScenario('rear-flank'),0))
   expect(sector.facingYaw).toBeCloseTo(Math.atan2(a.entry.x-sector.position.x,a.entry.z-sector.position.z),9);
  const jamb=createScenario('sniper-jamb'),[s]=selectScenarioPlacements(jamb,0);
  expect(s.facingYaw).toBeCloseTo(Math.atan2(jamb.player.position.x-s.position.x,jamb.player.position.z-s.position.z),9);
 });
 it('a walk reaches the defender\'s back unheard and clears it',()=>{
  for(const seed of [1947,7319]){const r=play(true,seed);
   expect(r.alerted,`seed ${seed}`).toBe(false);expect(r.face.z).toBeGreaterThan(.8);
   expect(r.report.enemyShots).toBe(0);expect(r.report.deaths).toBe(0);expect(r.hit).toBe('head');expect(r.eliminations).toBe(1);}
 },60000);
 it('a run is heard: the defender turns to the rear door and fires first',()=>{
  for(const seed of [1947,7319]){const r=play(false,seed);
   expect(r.alerted,`seed ${seed}`).toBe(true);expect(r.report.heardEvents).toBeGreaterThan(0);expect(r.face.z).toBeLessThan(-.8);
   expect(r.report.enemyShots).toBeGreaterThan(0);expect(r.report.deaths).toBe(1);expect(r.eliminations).toBe(0);}
 },60000);
});
