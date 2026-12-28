import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type Mode,type SessionData} from '../engine/types';
import {COACH_STORAGE_KEY,coachSession,resetCoachForTests} from '../training/coach/aiCoach';

// 13.53: the coach (valoprac-ai ca39d06) compares a session only with the same mode, and reads
// headshot as a precision-mode number, so a change of training mode is not a change of skill.
const base=(()=>{const s=new Simulation('precision','rifleA',DEFAULT_SETTINGS);s.running=true;for(let i=0;i<60;i++)s.step(1/120,{...emptyInput(),fire:true});return s.snapshot();})();
function session(id:string,createdAt:number,mode:Mode,heads:number,shots=100):SessionData{
  const s=structuredClone(base);s.id=id;s.createdAt=createdAt;s.mode=mode;s.shots=[];
  s.summary={...s.summary,shots,heads,headshotAccuracy:heads/shots*100,eliminations:20,firstShotHeadshot:40};return s;
}
const store=new Map<string,string>();
beforeEach(()=>{store.clear();resetCoachForTests();
  const value={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');resetCoachForTests();});

describe('13.53 AI coach compares like with like',()=>{
  // The same player: about 45% head hits in precision, 20% in spray.
  const history=Array.from({length:12},(_,i)=>session(`h-${i}`,1_000+i,i%2?'spray':'precision',i%2?20+(i%3):45-(i%3)));
  it('reads a usual spray session as usual, not as worse than the precision sessions',()=>{
    const view=coachSession(session('spray',5_000,'spray',21),history)!;
    const head=view.metrics.find(m=>m.label.includes('헤드'))!;
    expect(head.standing).toBe('usual');
    expect(view.headline).not.toContain('헤드샷 정밀도는 평소');
  });
  it('still calls a clearly better precision session better',()=>{
    const view=coachSession(session('prec',5_000,'precision',62),history)!;
    const head=view.metrics.find(m=>m.label.includes('헤드'))!;
    expect(['better','best']).toContain(head.standing);
  });
  it('saves the coach memory on the home-mode scale',()=>{
    coachSession(session('any',5_000,'spray',20),history);
    expect(JSON.parse(store.get(COACH_STORAGE_KEY)!).scale).toBe('home');
  });
});
