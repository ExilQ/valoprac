import { describe,it,expect,beforeAll } from 'vitest';
import { indexedDB as fakeIndexedDB } from 'fake-indexeddb';
import { loadSettings,persistSettings,DEFAULT_SETTINGS,sanitizeSettings } from '../config/settings';
import { summarize } from '../training/analytics/statistics';
import { saveSession,loadHistory,clearHistory } from '../storage/history';
import { Simulation } from '../engine/simulation/Simulation';
import { emptyInput } from '../engine/types';
const session=()=>{const s=new Simulation('precision','rifleA',DEFAULT_SETTINGS);s.running=true;for(let i=0;i<60;i++)s.step(1/120,{...emptyInput(),fire:true});return s.snapshot();};
describe('Settings persistence and invalid input handling',()=>{
  it('persists and restores sensitivity, crosshair, and graphics settings',()=>{const map=new Map<string,string>();const storage={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};const s={...DEFAULT_SETTINGS,sensitivity:0.77,crosshairColor:'#abcdef',fov:98,showPerformance:false};expect(persistSettings(s,storage)).toBe(true);expect(loadSettings(storage)).toEqual(s);});
  it('recovers from malformed JSON or unavailable storage',()=>{expect(loadSettings({getItem:()=>'{broken'})).toEqual(DEFAULT_SETTINGS);expect(loadSettings({getItem:()=>{throw new Error('blocked');}})).toEqual(DEFAULT_SETTINGS);expect(persistSettings(DEFAULT_SETTINGS,{setItem:()=>{throw new Error('quota');}})).toBe(false);});
  it('sanitizes non-finite and out-of-range settings',()=>{const s=sanitizeSettings({sensitivity:-100,fov:999,seed:0,renderScale:Infinity,crosshairColor:'url(evil)',behavior:'unknown',volume:2});expect(s.sensitivity).toBe(0.01);expect(s.fov).toBe(120);expect(s.renderScale).toBe(DEFAULT_SETTINGS.renderScale);expect(s.crosshairColor).toBe(DEFAULT_SETTINGS.crosshairColor);expect(s.volume).toBe(1);expect(s.behavior).toBe(DEFAULT_SETTINGS.behavior);});
});
describe('Training statistics correctness',()=>{
  it('handles empty sessions without NaN or fabricated successes',()=>{const s=summarize([],[],[],{samples:0,onHead:0,errorSquared:0});expect(s.headshotAccuracy).toBe(0);expect(s.eliminations).toBe(0);expect([s.headshotAccuracy,s.firstShotAccuracy,s.averageBrakeDuration,s.spray.meanRadius,s.trackingRms].every(Number.isFinite)).toBe(true);expect(s.spray.consistency).toBeNull();});
  it('calculates headshots, body frequency, first-shot accuracy and miss rate',()=>{const raw=session().shots;const shots=raw.slice(0,5).map((s,i)=>({...s,hit:(['head','torso','arm','miss','wall'] as const)[i],firstShot:i<2}));const result=summarize(shots,[{timestamp:1,targetId:0,generation:1,elapsed:0.4,firstShot:true}],[],{samples:10,onHead:3,errorSquared:40});expect(result.headshotAccuracy).toBe(20);expect(result.firstShotAccuracy).toBe(100);expect(result.firstShotHeadshot).toBe(50);expect(result.missRate).toBe(40);expect(result.bodies).toBe(1);expect(result.limbs).toBe(1);expect(result.averageEliminationTime).toBe(0.4);expect(result.trackingAccuracy).toBe(30);expect(result.trackingRms).toBe(2);});
  it('keeps neutral and opposite-input braking samples separate',()=>{const shots=session().shots.slice(0,2).map((s,i)=>({...s,releaseTime:0,brakingKind:i===0?'neutral' as const:'opposite' as const,brakingDuration:i===0?0.2:0.1,thresholdDelta:i===0?0.05:-0.02,accurate:i===0}));const r=summarize(shots,[],[],{samples:0,onHead:0,errorSquared:0});expect(r.neutral.duration).toBe(0.2);expect(r.opposite.duration).toBe(0.1);expect(r.earlyShots).toBe(1);expect(r.brakingConsistency).toBeCloseTo(0.035);});
  it('calculates actual spray center, extents and radial error',()=>{const shots=session().shots.slice(0,2).map((s,i)=>({...s,hit:'wall' as const,impact:{x:i===0?-1:1,y:1.5,z:-30},firstShot:false}));const r=summarize(shots,[],[],{samples:0,onHead:0,errorSquared:0});expect(r.spray.count).toBe(2);expect(r.spray.centerX).toBe(0);expect(r.spray.centerY).toBe(1.5);expect(r.spray.width).toBe(2);expect(r.spray.height).toBe(0);expect(r.spray.meanRadius).toBe(1);});
});
describe('IndexedDB transaction behavior and bounded retention (fake-indexeddb)',()=>{
  beforeAll(()=>{Object.defineProperty(globalThis,'indexedDB',{value:fakeIndexedDB,configurable:true});});
  it('saves and reads a complete detailed training session',async()=>{await clearHistory();const s=session();await saveSession(s);const records=await loadHistory();expect(records).toHaveLength(1);expect(records[0]).toEqual(s);});
  it('limits retained sessions and removes old details while preserving summaries',async()=>{await clearHistory();const keep={sessions:40,detailed:10};
    for(let i=0;i<43;i++){const s=session();s.id=`retention-${i}`;s.createdAt=i;await saveSession(s,keep);}
    const list=await loadHistory();expect(list).toHaveLength(40);expect(list[0].id).toBe('retention-42');expect(list[9].shots.length).toBeGreaterThan(0);expect(list[10].shots).toHaveLength(0);expect(list.at(-1)!.summary.shots).toBeGreaterThan(0);await clearHistory();expect(await loadHistory()).toHaveLength(0);});
});
