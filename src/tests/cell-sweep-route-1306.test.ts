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

// 13.13 (C51): bay G's three rifles hold the front apertures, backs to the rear aisle. The route walks in through the
// rear door and clears the cells from behind. Every shot is heard: the other rifles turn to the aisle for about two
// seconds and then turn back to the front. Moving on at once walks into a turned rifle; waiting out the turn finds
// the next back again.
const DT=1/120,DEG=180/Math.PI;
type Memory={state:string;face:{x:number;z:number}};
function play(seed:number,difficulty:'normal'|'advanced',pause:number){
 const def=createScenario('cell-sweep');def.seed=seed;def.rules.difficulty=difficulty;
 const plan=compileScenario(def),sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:def});sim.running=true;
 const step=(i:Partial<InputState>={})=>sim.step(DT,{...emptyInput(),...i});
 const memories=()=>(sim.defenders as unknown as {memories:Memory[]}).memories;
 const live=()=>sim.targets.map((t,i)=>({t,i})).filter(x=>x.t.enabled&&x.t.active);
 const dead=()=>sim.defenders!.report.deaths>0;
 const go=(d:Vec3)=>{let n=0;while(Math.hypot(d.x-sim.movement.position.x,d.z-sim.movement.position.z)>.08&&n++<3000&&!dead())
  step({forward:1,walk:true,movementYaw:Math.atan2(-(d.x-sim.movement.position.x),-(d.z-sim.movement.position.z))});
  n=0;while(Math.hypot(sim.movement.velocity.x,sim.movement.velocity.z)>.3&&n++<60)step();};
 // After the first kill: the faces of the other rifles 0.7 s later and at the end of the pause.
 type Facing={toward:number;front:number}[];let turned:Facing|null=null,back:Facing|null=null;
 for(const d of plan.route.slice(1)){go(d);
  // Shots are taken from inside a cell, behind the dividers (they end at z 33).
  for(let k=0;k<3&&!dead()&&d.z<33;k++){
   const eye=new Vector3(sim.movement.position.x,sim.movement.position.y+sim.movement.eyeHeight,sim.movement.position.z);
   const seen=live().filter(x=>visibleBetween(COMPLEX_LEVEL.obstacles,eye,x.t.headPosition(new Vector3())));if(!seen.length)break;
   const head=seen[0].t.headPosition(new Vector3()).sub(eye),gain=sim.settings.sensitivity*sim.settings.degreesPerCount;
   sim.look(-(Math.atan2(-head.x,-head.z)-sim.yaw)*DEG/gain,-(Math.atan2(head.y,Math.hypot(head.x,head.z))-sim.pitch)*DEG/gain);
   step({fire:true,firePresses:1});for(let n=0;n<24;n++)step();
   // How far each living rifle faces toward the player (1 = straight at the player) and toward the front (face.z -1).
   const faces=()=>live().map(x=>{const f=memories()[x.i].face,dx=sim.movement.position.x-x.t.position.x,dz=sim.movement.position.z-x.t.position.z;
    return{toward:(f.x*dx+f.z*dz)/Math.hypot(dx,dz),front:-f.z};});
   if(!turned&&sim.stats.eliminations===1){for(let n=0;n<60;n++)step();turned=faces();for(let n=60;n<pause*120;n++)step();back=faces();}
  }
  if(d.z<33&&(sim.stats.eliminations>1||!turned))for(let n=0;n<pause*120&&!dead();n++)step();
 }
 return {eliminations:sim.stats.eliminations,deaths:sim.defenders!.report.deaths,turned,back};
}
describe('C51 rear-aisle sweep of research bay G',()=>{
 it('walks in through the rear door behind three rifles that hold the front apertures',()=>{
  const route=scenarioRoute('cell-sweep'),g=PEEK_ZONES.find(z=>z.id==='G')!;
  expect(route.primaryBots.map(b=>b.id)).toEqual(['G-1','G-2','G-3']);expect(route.exposurePolicy).toBe('crossfire');
  const plan=compileScenario(validateScenario(createScenario('cell-sweep')));
  expect(plan.geometry.spawnThreats).toEqual([]);expect(plan.geometry.revealed.slice().sort()).toEqual(['G-1','G-2','G-3']);
  expect(route.spawn.z).toBeGreaterThan(38);
  // Each cell is entered from the aisle and its rifle is shot from 2.5 m behind it, behind the dividers.
  for(const point of route.route.slice(2))expect(point.z).toBeGreaterThan(32);
  for(const b of route.primaryBots)expect(route.route.some(q=>q.z<33&&Math.hypot(q.x-b.position.x,q.z-b.position.z)<3)).toBe(true);
  for(const s of selectScenarioPlacements(createScenario('cell-sweep'),0))
   expect(s.facingYaw).toBeCloseTo(Math.atan2(g.entry.x-s.position.x,g.entry.z-s.position.z),9);
 });
 it('a shot turns the other rifles to the aisle, and they turn back to the front once the alert lapses',()=>{
  const r=play(1947,'advanced',3.5);
  expect(r.turned).toHaveLength(2);for(const f of r.turned!)expect(f.toward).toBeGreaterThan(.8);
  for(const f of r.back!)expect(f.front).toBeGreaterThan(.9);
 },60000);
 it('moving on at once walks into a turned rifle; waiting out the turn clears all three',()=>{
  let rushedDeaths=0;
  for(const seed of [1947,7319,42]){
   const rushed=play(seed,'advanced',.5),waited=play(seed,'advanced',3.5);rushedDeaths+=rushed.deaths;
   expect(waited.eliminations,`seed ${seed}`).toBe(3);expect(waited.deaths,`seed ${seed}`).toBe(0);
   const normal=play(seed,'normal',3.5);expect(normal.eliminations).toBe(3);expect(normal.deaths).toBe(0);
  }
  expect(rushedDeaths).toBe(3);
 },120000);
});
