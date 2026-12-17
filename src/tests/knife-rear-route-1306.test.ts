import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Simulation} from '../engine/simulation/Simulation';
import {createScenario,scenarioRoute} from '../training/scenarios/templates';
import {compileScenario,selectScenarioPlacements} from '../training/scenarios/compile';
import {validateScenario} from '../training/scenarios/validation';
import {PEEK_ZONES} from '../engine/tactical/complex';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type InputState,type Vec3} from '../engine/types';
import catalog from '../i18n/catalog.en.json';

// 13.13 (C55): bay B's Operator holds the front door 4 m inside the rear door. The route walks in with the knife: a
// stab in the back deals 75 x 2 = 150 and drops him at once, a slash deals 100 there so it takes two, a run is heard,
// and circling round to his side puts the player in his sight.
const DT=1/120,DEG=180/Math.PI;
type Attack='stab'|'slash';
function play(seed:number,difficulty:'normal'|'advanced',attack:Attack,{walk=true,side=0}={}){
 const def=createScenario('knife-rear');def.seed=seed;def.rules.difficulty=difficulty;
 const plan=compileScenario(validateScenario(def)),sim=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{scenario:def});sim.running=true;
 const step=(i:Partial<InputState>={})=>sim.step(DT,{...emptyInput(),...i});
 const live=()=>sim.targets.filter(t=>t.enabled&&t.active);const dead=()=>sim.defenders!.report.deaths>0;
 const eye=()=>new Vector3(sim.movement.position.x,sim.movement.position.y+sim.movement.eyeHeight,sim.movement.position.z);
 const go=(d:Vec3)=>{let n=0;while(Math.hypot(d.x-sim.movement.position.x,d.z-sim.movement.position.z)>.08&&n++<3000&&!dead())
  step({forward:1,walk,movementYaw:Math.atan2(-(d.x-sim.movement.position.x),-(d.z-sim.movement.position.z))});
  n=0;while(Math.hypot(sim.movement.velocity.x,sim.movement.velocity.z)>.3&&n++<60)step();};
 const route=plan.route.slice(1);
 if(side){const t=live()[0];route[route.length-1]={x:t.position.x+side,y:0,z:t.position.z+.2};}
 for(const d of route)go(d);
 const hits:number[]=[];
 for(let k=0;k<6&&!dead()&&live().length;k++){const t=live()[0];
  const body=t.headPosition(new Vector3());body.y-=.3;body.sub(eye());const gain=sim.settings.sensitivity*sim.settings.degreesPerCount;
  sim.look(-(Math.atan2(-body.x,-body.z)-sim.yaw)*DEG/gain,-(Math.atan2(body.y,Math.hypot(body.x,body.z))-sim.pitch)*DEG/gain);
  step(attack==='stab'?{scopePresses:1,scopeHeld:true}:{fire:true,firePresses:1});
  if(sim.lastMelee?.targetId!==null&&sim.lastMelee?.damage)hits.push(sim.lastMelee.damage);
  for(let n=0;n<130&&!dead();n++)step();
 }
 for(let n=0;n<240&&!dead()&&live().length;n++)step();
 const r=sim.defenders!.report;
 return {weapon:sim.weaponId,hits,eliminations:sim.stats.eliminations,deaths:r.deaths,health:r.health,enemyShots:r.enemyShots};
}
describe('C55 knife behind the sniper in research bay B',()=>{
 it('walks in through the rear door to just behind the Operator, which holds the front door, with the knife drawn',()=>{
  const route=scenarioRoute('knife-rear'),b=PEEK_ZONES.find(z=>z.id==='B')!;
  expect(route.recommended).toBe('knife');expect(route.primaryBots.map(x=>[x.id,x.weapon])).toEqual([['B-1','operator']]);
  const def=validateScenario(createScenario('knife-rear'));expect(def.player.weapon).toBe('knife');
  const plan=compileScenario(def);expect(plan.geometry.spawnThreats).toEqual([]);expect(route.spawn.z).toBeLessThan(-38);
  const sniper=route.primaryBots[0].position,end=route.route.at(-1)!;
  for(const s of selectScenarioPlacements(createScenario('knife-rear'),0)){
   expect(s.facingYaw).toBeCloseTo(Math.atan2(b.entry.x-s.position.x,b.entry.z-s.position.z),9);
   // The end of the route is behind him: on the far side of the way he faces.
   const face={x:Math.sin(s.facingYaw!),z:Math.cos(s.facingYaw!)};expect(face.x*(end.x-s.position.x)+face.z*(end.z-s.position.z)).toBeLessThan(-1);
  }
  expect(Math.hypot(end.x-sniper.x,end.z-sniper.z)).toBeLessThan(1.6);
  const en=new Map(catalog.entries.map(e=>[e.source,e.en]));
  expect(en.get(route.title)).toBe('Knife behind the sniper');expect(en.get(route.objective)).toMatch(/stab in the back drops him at once/);
  expect(en.get(route.description)).toBe('Tactical peeking lab, bay B rear door');
 });
 it('the player may start with the knife; a bot still may not carry it',()=>{
  const def=createScenario('knife-rear');def.bots[0].weapon='knife' as never;expect(()=>validateScenario(def)).toThrow();
 });
 it('walking in, one stab in the back drops him at full health',()=>{
  for(const seed of [1947,7319,42])for(const difficulty of ['normal','advanced'] as const){
   expect(play(seed,difficulty,'stab'),`${seed} ${difficulty}`).toMatchObject({weapon:'knife',hits:[150],eliminations:1,deaths:0,health:150,enemyShots:0});
  }
 },120000);
 it('a slash in the back deals 100, so it takes a second one',()=>{
  for(const seed of [1947,42])expect(play(seed,'advanced','slash'),String(seed)).toMatchObject({hits:[100,100],eliminations:1,deaths:0});
 },120000);
 it('a run is heard and he turns and fires first; from his side a stab deals only 75 and he can fire first',()=>{
  for(const seed of [1947,7319,42]){
   const run=play(seed,'advanced','stab',{walk:false});expect(run.deaths,`run ${seed}`).toBe(1);expect(run.eliminations).toBe(0);
   const side=play(seed,'advanced','stab',{side:1.3});expect(side.hits[0],`side ${seed}`).toBe(75);expect(side.enemyShots).toBeGreaterThan(0);
  }
  expect([1947,7319,42].some(seed=>play(seed,'advanced','stab',{side:1.3}).deaths===1)).toBe(true);
 },120000);
});
