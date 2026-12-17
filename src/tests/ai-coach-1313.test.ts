import {createHash} from 'node:crypto';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import {join,relative} from 'node:path';
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {COACH_STORAGE_KEY,COACH_UNREAD_KEY,coachSession,resetCoachForTests} from '../training/coach/aiCoach';
import {coachAfterSave} from '../training/coach/coachHook';

// 13.13: packages/valoprac-ai is the VALOPRAC AI (ExilQ/ai-) vendored by scripts/sync-valoprac-ai.mjs.
// Edits go to the ai- repository and come back through the script.
const root='packages/valoprac-ai';
const source=JSON.parse(readFileSync(join(root,'SOURCE.json'),'utf8')) as {repository:string;commit:string;files:Record<string,string>};

const base=(()=>{const s=new Simulation('precision','rifleA',DEFAULT_SETTINGS);s.running=true;for(let i=0;i<60;i++)s.step(1/120,{...emptyInput(),fire:true});return s.snapshot();})();
function session(id:string,createdAt:number,heads:number,shots=80):SessionData{
  const s=structuredClone(base);s.id=id;s.createdAt=createdAt;s.shots=[];
  s.summary={...s.summary,shots,heads,headshotAccuracy:heads/shots*100,eliminations:20,firstShotHeadshot:40};return s;
}
const store=new Map<string,string>();

beforeEach(()=>{store.clear();resetCoachForTests();
  const value={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');resetCoachForTests();});

describe('13.13 vendored valoprac-ai',()=>{
  it('matches SOURCE.json file for file (no hand edits)',()=>{
    const found:Record<string,string>={};
    const walk=(dir:string)=>{for(const name of readdirSync(dir).sort()){const p=join(dir,name);
      if(statSync(p).isDirectory())walk(p);
      else if(name!=='SOURCE.json')found[relative(root,p).split('\\').join('/')]=createHash('sha256').update(readFileSync(p)).digest('hex');}};
    walk(root);
    expect(source.repository).toBe('ExilQ/ai-');expect(source.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(found).toEqual(source.files);
  });
});

describe('13.13 AI coach on the results screen',()=>{
  const history=[0,1,2,3,4].map(i=>session(`old-${i}`,1_000+i,24+i));
  it('learns the saved history on first use and compares the new session with it',()=>{
    const view=coachSession(session('new',2_000,52),history)!;
    expect(view.sessionId).toBe('new');
    const head=view.metrics.find(m=>m.label.includes('헤드'))!;
    expect(head.usual).not.toBeNull();expect(head.standing).toBe('best');
    expect(view.headline).toContain('평소');
    const saved=JSON.parse(store.get(COACH_STORAGE_KEY)!) as {sessions:{id:string}[]};
    expect(saved.sessions.map(s=>s.id)).toEqual(['old-0','old-1','old-2','old-3','old-4','new']);
  });
  it('keeps its state across reloads without learning the history twice',()=>{
    coachSession(session('a',2_000,40),history);resetCoachForTests();
    coachSession(session('b',3_000,40),history);
    const saved=JSON.parse(store.get(COACH_STORAGE_KEY)!) as {sessions:{id:string}[]};
    expect(saved.sessions).toHaveLength(7);
  });
  it('never overwrites a save it cannot read',()=>{
    store.set(COACH_STORAGE_KEY,'{"version":99}');
    coachSession(session('c',2_000,40),[]);
    expect(store.get(COACH_UNREAD_KEY)).toBe('{"version":99}');
  });
  it('skips sessions with nothing to read and still works when storage is blocked',()=>{
    const unreal={...session('u',2_000,40),runtime:'unreal' as const};
    expect(coachSession(unreal,history)).toBeNull();
    expect(coachSession(session('z',2_000,0,0),history)).toBeNull();
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw new Error('blocked');}});
    expect(coachSession(session('d',2_000,40),history)?.metrics.length).toBeGreaterThan(0);
  });
  it('13.15: adds a growth outlook, plateaus first, at most two lines',()=>{
    const flat=Array.from({length:14},(_,i)=>session(`p-${i}`,1_000+i,20,80));
    const view=coachSession(session('p-new',2_000,20,80),flat)!;
    expect(view.outlook.length).toBeGreaterThan(0);expect(view.outlook.length).toBeLessThanOrEqual(2);
    expect(view.outlook[0]!.state).toBe('plateau');expect(view.outlook[0]!.text).toContain('멈춰 있어요');
    resetCoachForTests();store.clear();
    expect(coachSession(session('few',2_000,40),history)!.outlook.every(o=>o.state!=='plateau')).toBe(true);
  });
  it('runs once per session however many places ask',async()=>{
    const s=session('once',2_000,40);
    const first=coachAfterSave(s,history),second=coachAfterSave(s,history);
    expect(second).toBe(first);expect((await first)?.sessionId).toBe('once');
  });
});
