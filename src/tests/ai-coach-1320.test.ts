import {Vector3} from 'three';
import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {aimOffset,analyzeShots,shotsFromValopracSession} from '@valoprac/ai';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {coachSession,resetCoachForTests} from '../training/coach/aiCoach';

// 13.20: the coach reads the shot log for why shots missed. These sessions come from the
// real simulation: the player aims at a target's head plus a fixed offset and fires one
// first shot every 0.75 s, so the analysis must find that offset in what VALOPRAC records.
const DEG=Math.PI/180;
function aimedSession(id:string,pitchDeg:number,yawDeg:number,seconds=45):SessionData{
  const sim=new Simulation('precision','rifleA',{...structuredClone(DEFAULT_SETTINGS),behavior:'stationary',seed:7});sim.running=true;
  const head=new Vector3();
  for(let i=0;i<120*seconds;i++){const input=emptyInput(),t=sim.targets.find(x=>x.active);
    if(t&&i%90===0){const m=sim.movement;t.headPosition(head);
      const d=head.clone().sub(new Vector3(m.position.x,m.position.y+m.eyeHeight,m.position.z));
      sim.yaw=Math.atan2(-d.x,-d.z)+yawDeg*DEG;sim.pitch=Math.atan2(d.y,Math.hypot(d.x,d.z))+pitchDeg*DEG;input.fire=true;}
    sim.step(1/120,input);}
  const s=sim.snapshot();s.id=id;return s;
}
const median=(v:number[])=>{const s=[...v].sort((a,b)=>a-b);return s[Math.floor(s.length/2)]!;};

describe('13.20 shot-by-shot analysis on real simulation shots',()=>{
  it('reads a low crosshair as low, by about the offset',()=>{
    const s=aimedSession('low',-1.2,0);
    const shots=shotsFromValopracSession(s);
    expect(shots.length).toBeGreaterThanOrEqual(40);
    const v=shots.map(aimOffset).map(o=>o?.vertical).filter((x):x is number=>typeof x==='number');
    expect(v.length).toBeGreaterThanOrEqual(20);
    expect(median(v)).toBeGreaterThan(-1.6);expect(median(v)).toBeLessThan(-0.8);
    expect(analyzeShots(shots,s.mode).patterns.map(p=>p.id)).toContain('aimLow');
  });
  it('reads a turn to the left as shots to the left',()=>{
    const s=aimedSession('left',0,1.2);
    const h=shotsFromValopracSession(s).map(aimOffset).filter(o=>o!==null).map(o=>o!.horizontal);
    expect(median(h)).toBeGreaterThan(-1.6);expect(median(h)).toBeLessThan(-0.8);
    expect(analyzeShots(shotsFromValopracSession(s),s.mode).patterns.map(p=>p.id)).toContain('sideBias');
  });
  it('names no cause when the aim sits on the head',()=>{
    const s=aimedSession('clean',0,0);
    const ids=analyzeShots(shotsFromValopracSession(s),s.mode).patterns.map(p=>p.id);
    expect(ids).not.toContain('aimLow');expect(ids).not.toContain('aimHigh');expect(ids).not.toContain('sideBias');
  });
});

describe('13.20 the results card says why shots missed',()=>{
  const store=new Map<string,string>();
  beforeEach(()=>{store.clear();resetCoachForTests();
    const value={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value});});
  afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');resetCoachForTests();});
  it('adds the cause to the card and to the plain layout',()=>{
    const view=coachSession(aimedSession('card',-1.2,0),[])!;
    expect(view.cause).toMatch(/^조준점이 머리보다 평균 [\d.]+° 낮아요/);
    const texts:string[]=[];
    const walk=(n:unknown)=>{if(!n||typeof n!=='object')return;const node=n as {typeName?:string;props?:Record<string,unknown>};
      if(node.typeName==='Text')texts.push(String(node.props?.body));
      for(const v of Object.values(node.props??{}))(Array.isArray(v)?v:[v]).forEach(walk);};
    walk(view.card?.root);
    expect(texts.some(t=>t.startsWith('빗나간 이유: 조준점이'))).toBe(true);
    const saved=JSON.parse(store.get('valoprac-ai-coach-v1')!) as {sessions:{shotPatterns?:{id:string}[]}[]};
    expect(saved.sessions[0]!.shotPatterns?.[0]?.id).toBe('aimLow');
  });
});
