import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {coachSession,resetCoachForTests} from '../training/coach/aiCoach';
import {CoachCard} from '../ui/CoachCard';

// 13.61: the coach card (valoprac-ai 283d17d) names what went down when a session is worse on
// every metric, says what "평소" is compared with, and gives the weakness with its long-run level.
const base=(()=>{const s=new Simulation('precision','rifleA',DEFAULT_SETTINGS);s.running=true;for(let i=0;i<60;i++)s.step(1/120,{...emptyInput(),fire:true});return s.snapshot();})();
function session(id:string,createdAt:number,heads:number,first:number,shots=100):SessionData{
  const s=structuredClone(base);s.id=id;s.createdAt=createdAt;s.shots=[];
  s.summary={...s.summary,shots,heads,headshotAccuracy:heads/shots*100,eliminations:20,firstShotHeadshot:first};return s;
}
const store=new Map<string,string>();
beforeEach(()=>{store.clear();resetCoachForTests();
  const value={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');resetCoachForTests();});

describe('13.61 coach card',()=>{
  const history=Array.from({length:10},(_,i)=>session(`h-${i}`,1_000+i,44+i%3,45+i%3));
  it('names what went down and marks the card as a weaker session',()=>{
    const view=coachSession(session('down',5_000,12,8),history)!;
    expect(view.metrics.filter(m=>m.label!=='반동(스프레이) 제어').every(m=>m.standing==='worst')).toBe(true);
    expect(view.headline).not.toContain('대체로 평소');
    expect(view.headline).toContain('아쉬웠어요');
    const html=renderToStaticMarkup(<CoachCard card={view.card!} onDrill={()=>{}}/>);
    expect(html).toContain('coach-card-verdict-warn');
  });
  it('says what the rows are compared with',()=>{
    const view=coachSession(session('ok',5_000,45,46),history)!;
    const html=renderToStaticMarkup(<CoachCard card={view.card!} onDrill={()=>{}}/>);
    expect(html).toMatch(/이번 세션 · 같은 모드(·같은 총)? 최근 10세션과 비교/);
  });
});
