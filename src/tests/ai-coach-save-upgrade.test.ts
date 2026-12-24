import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {COACH_STORAGE_KEY,COACH_UNREAD_KEY,coachSession,resetCoachForTests} from '../training/coach/aiCoach';

// The merged AI saves state version 3. Visitors come back with a version 2 save, so the
// coach must go on from it. The fixture was written by the package 13.23 shipped (67e57d5).
const V2=readFileSync('src/tests/fixtures/coach-save-v2.json','utf8');
interface Saved {version:number;sessions:{id:string}[]}

function session(id:string):SessionData{
  const sim=new Simulation('precision','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed:7});sim.running=true;
  for(let i=0;i<120*30;i++){const input=emptyInput();input.fire=i%60===0;sim.step(1/120,input);}
  const s=sim.snapshot();s.id=id;return s;
}

describe('coach saves from before the AI merge',()=>{
  const store=new Map<string,string>();
  beforeEach(()=>{store.clear();resetCoachForTests();
    const value={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value});});
  afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');resetCoachForTests();});
  it('keeps every earlier session and compares the next one with them',()=>{
    const before=JSON.parse(V2) as Saved;
    expect(before.version).toBe(2);
    store.set(COACH_STORAGE_KEY,V2);
    const view=coachSession(session('next'),[])!;
    const after=JSON.parse(store.get(COACH_STORAGE_KEY)!) as Saved;
    expect(after.version).toBe(3);
    expect(after.sessions.map(s=>s.id)).toEqual([...before.sessions.map(s=>s.id),'next']);
    expect(store.has(COACH_UNREAD_KEY)).toBe(false);
    expect(view.metrics.some(m=>m.usual!==null)).toBe(true);
  });
});
