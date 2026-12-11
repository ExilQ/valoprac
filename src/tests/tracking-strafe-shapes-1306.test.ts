import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {FACING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {emptyInput,type Behavior} from '../engine/types';

// 13.06 content: the 'long' (긴 스트레이프) and 'wide' (와이드 스윙) tracking patterns shared one
// span and one timer, so they moved identically (6.2 m runs, 61 turns a minute), and 'strafe' was
// nearly the same. From field-agent-6 a long strafe runs edge to edge, and a wide swing goes
// farther out and holds briefly at the edge before swinging back. Earlier replays keep the
// shared motion.
const DT=1/120;
function shape(behavior:Behavior,legacy=false){
 const settings={...structuredClone(DEFAULT_SETTINGS),behavior};
 const s=legacy?new Simulation('tracking','rifleA',settings,{},CURRENT_SIMULATION_RULES,FACING_FIELD_GEOMETRY):new Simulation('tracking','rifleA',settings,{});
 s.running=true;const runs:number[]=[],holds:number[]=[];let reach=0;
 const track=s.targets.map(t=>({sign:0,from:t.position.x,still:0}));
 for(let k=0;k<7200&&s.running;k++){s.step(DT,emptyInput());s.targets.forEach((t,i)=>{if(!t.enabled||!t.active)return;const q=track[i];
  if(Math.hypot(t.velocity.x,t.velocity.z)<.3)q.still+=DT;else{if(q.still>.05)holds.push(q.still);q.still=0;}
  reach=Math.max(reach,Math.abs(t.position.x-t.anchor.x));
  const v=Math.abs(t.velocity.x)>.5?Math.sign(t.velocity.x):0;
  if(v&&q.sign&&v!==q.sign){runs.push(Math.abs(t.position.x-q.from));q.from=t.position.x;}if(v)q.sign=v;});}
 const mean=(a:number[])=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
 return {run:mean(runs),reach,holds:holds.length,hold:mean(holds)};
}
describe('13.06 distinct strafe shapes in tracking',()=>{
 it('strafe, long strafe and wide swing differ in run length, reach and holds',()=>{
  const strafe=shape('strafe'),long=shape('long'),wide=shape('wide');
  expect(strafe.run).toBeLessThan(5);
  expect(long.run).toBeGreaterThan(5.8);
  expect(long.reach).toBeLessThan(3.6);
  expect(long.holds).toBe(0);
  expect(wide.reach).toBeGreaterThan(4.2);
  expect(wide.run-long.run).toBeGreaterThan(1.5);
  expect(wide.holds).toBeGreaterThan(40);
  expect(wide.hold).toBeGreaterThan(.1);
  expect(wide.hold).toBeLessThan(.4);
 },60000);
 it('replays recorded on field-agent-5 keep the shared long/wide motion',()=>{
  const long=shape('long',true),wide=shape('wide',true);
  expect(wide.run).toBeCloseTo(long.run,6);
  expect(wide.reach).toBeCloseTo(long.reach,6);
 },60000);
});
