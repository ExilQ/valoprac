import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {STANCE_SIMULATION_RULES} from '../engine/simulation/rules';
import {FACING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {emptyInput,type Behavior} from '../engine/types';

// 13.06 content: a strafing target that overshot its span while braking turned back, and the
// span test (its velocity along its own direction) then flipped it again every tick, so it stood
// pinned just outside the span. In the moving-target tracking mode the targets stood still
// 84-97 % of the time. From field-agent-6 the target turns only while it heads away from its
// anchor; replays recorded on earlier versions keep the old test.
const DT=1/120;
function run(behavior:Behavior,legacy=false){
 const settings={...structuredClone(DEFAULT_SETTINGS),behavior};
 const s=legacy?new Simulation('tracking','rifleA',settings,{},STANCE_SIMULATION_RULES,FACING_FIELD_GEOMETRY):new Simulation('tracking','rifleA',settings,{});
 s.running=true;const still=s.targets.map(()=>0),seen=s.targets.map(()=>0),flips=s.targets.map(()=>0),sign=s.targets.map(()=>0);
 for(let k=0;k<7200&&s.running;k++){s.step(DT,emptyInput());s.targets.forEach((t,i)=>{if(!t.enabled||!t.active)return;seen[i]++;
  if(Math.hypot(t.velocity.x,t.velocity.z)<.3)still[i]++;
  const v=Math.abs(t.velocity.x)>.5?Math.sign(t.velocity.x):0;if(v&&sign[i]&&v!==sign[i])flips[i]++;if(v)sign[i]=v;});}
 const used=seen.map((n,i)=>[n,i]).filter(([n])=>n>0).map(([,i])=>i);
 return {still:Math.max(...used.map(i=>still[i]/seen[i])),flips:Math.min(...used.map(i=>flips[i]))};
}
describe('13.06 tracking targets return into their strafe span',()=>{
 for(const behavior of ['strafe','short','long','stopGo','crouch','reactive','wide','random','mixed'] as Behavior[])
  it(`${behavior}: every target keeps moving and turning`,()=>{
   const r=run(behavior);
   expect(r.still,`${behavior} still share`).toBeLessThan(.12);
   // A wide swing runs 9 m between turns (tracking-strafe-shapes-1306), so it turns less often. A long strafe takes
   // about 1.5 s since footwork-v20: it speeds up and brakes like a player.
   expect(r.flips,`${behavior} direction changes per minute`).toBeGreaterThan(behavior==='wide'?25:behavior==='long'?35:40);
  },60000);
 it('replays recorded on field-agent-5 keep the old span test',()=>{
  expect(run('strafe',true).still).toBeGreaterThan(.5);
 },60000);
});
