import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import {FACING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';
import {emptyInput} from '../engine/types';

// 13.06 content: the mixed tracking pattern (복합) switched sub-pattern at every turn and used a
// 2.4 m span for all of them, so every segment ran about 4 m and short, long and wide segments
// looked alike. From field-agent-6 each sub-pattern keeps its own span for two turns, swinging
// around where it starts (within a wide swing's reach of the anchor). Earlier replays keep the
// old motion.
const DT=1/120,SUB=['short','long','reactive','stopGo','wide','crouch'];
function segments(legacy=false){
 const settings={...structuredClone(DEFAULT_SETTINGS),behavior:'mixed' as const};
 const s=legacy?new Simulation('tracking','rifleA',settings,{},CURRENT_SIMULATION_RULES,FACING_FIELD_GEOMETRY):new Simulation('tracking','rifleA',settings,{});
 s.running=true;const by:Record<string,number[]>={};let reach=0;
 const track=s.targets.map(()=>({sign:0,from:0,sub:''}));
 for(let k=0;k<7200&&s.running;k++){s.step(DT,emptyInput());s.targets.forEach((t,i)=>{if(!t.enabled||!t.active)return;const q=track[i];
  const sub=SUB[Math.floor(t.phase)%6];reach=Math.max(reach,Math.abs(t.position.x-t.anchor.x));
  const v=Math.abs(t.velocity.x)>.5?Math.sign(t.velocity.x):0;
  if(v&&q.sign&&v!==q.sign){(by[q.sub]??=[]).push(Math.abs(t.position.x-q.from));q.from=t.position.x;q.sub=sub;}
  if(v&&!q.sign){q.from=t.position.x;q.sub=sub;}if(v)q.sign=v;});}
 const mean=(k:string)=>{const a=by[k]??[];return a.length?a.reduce((x,y)=>x+y,0)/a.length:0;};
 return {short:mean('short'),long:mean('long'),wide:mean('wide'),reach};
}
describe('13.06 mixed tracking segments',()=>{
 it('short, long and wide segments keep their own lengths',()=>{
  const m=segments();
  expect(m.short).toBeLessThan(2.6);
  expect(m.long).toBeGreaterThan(5);
  expect(m.wide).toBeGreaterThan(m.long);
  expect(m.long-m.short).toBeGreaterThan(3);
  expect(m.reach).toBeLessThan(4.9);
 },60000);
 it('replays recorded on field-agent-5 keep the shared 2.4 m span',()=>{
  const m=segments(true);
  expect(Math.abs(m.long-m.short)).toBeLessThan(1.5);
  expect(Math.abs(m.wide-m.long)).toBeLessThan(1.5);
 },60000);
});
