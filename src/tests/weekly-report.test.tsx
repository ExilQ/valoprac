import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import type {Mode,SessionData,Settings,WeaponId} from '../engine/types';
import type {TestRecord} from '../training/skillTest/skillTest';
import {conditionOf,weekReport} from '../training/weekly/report';
import {lastWeekPlayed,markReportSeen,reportSeen,weekKey,weekStart} from '../training/weekly/week';

const store=new Map<string,string>();
beforeEach(()=>{store.clear();vi.resetModules();Object.defineProperty(globalThis,'localStorage',{configurable:true,
 value:{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}}});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');});

// Thursday; the reported week is Monday 14 to Sunday 20 December.
const NOW=new Date(2026,11,24,12).getTime(),FROM=weekStart(NOW,-1),at=(week:number,day:number,hour=20)=>{const d=new Date(FROM);d.setDate(d.getDate()+7*week+day);d.setHours(hour);return d.getTime();};
let count=0;const empty=new Map<Mode,SessionData>();
function played(createdAt:number,{heads=30,shots=100,mode='precision' as Mode,weapon='rifleA' as WeaponId,duration=60,settings={} as Partial<Settings>}={}):SessionData{
 if(!empty.has(mode))empty.set(mode,new Simulation(mode,'rifleA',structuredClone(DEFAULT_SETTINGS)).snapshot());
 const s=empty.get(mode)!;
 return {...s,id:`s${count++}`,createdAt,weapon,duration,settings:sanitizeSettings({...DEFAULT_SETTINGS,...settings}),
  summary:{...s.summary,shots,heads,headshotAccuracy:heads/shots*100,firstShotHeadshot:30,eliminations:30}};
}
const four=(options:Parameters<typeof played>[1])=>[-4,-3,-2,-1].flatMap(week=>[1,3].map(day=>played(at(week,day),options)));
const thisWeek=(options:Parameters<typeof played>[1])=>[0,2,6].map(day=>played(at(0,day),options));

describe('the week',()=>{
 it('starts on Monday at midnight in the player’s time zone, also from a Sunday',()=>{
  expect(new Date(FROM)).toEqual(new Date(2026,11,14));expect(weekStart(new Date(2026,11,20,23,59).getTime())).toBe(FROM);expect(weekStart(new Date(2026,11,21).getTime(),-1)).toBe(FROM);
  expect(weekKey(NOW)).toBe('2026-12-21');
 });
 it('is announced once, and only when it was played in',()=>{
  expect(lastWeekPlayed([played(at(1,1)),played(at(-1,6))],NOW)).toBe(false);expect(lastWeekPlayed([played(FROM)],NOW)).toBe(true);
  expect(reportSeen(NOW)).toBe(false);markReportSeen(NOW);expect(reportSeen(NOW)).toBe(true);expect(reportSeen(NOW+7*86_400_000)).toBe(false);
 });
});

describe('weekly report',()=>{
 it('has nothing to judge with no record or one',()=>{
  expect(weekReport([],FROM,[],NOW)).toMatchObject({sessions:0,minutes:0,days:0,comparable:false,better:null,worse:null,focus:null});
  const one=weekReport([played(FROM,{shots:5,heads:1,duration:90})],FROM,[],NOW);
  expect(one).toMatchObject({sessions:1,minutes:2,days:1,comparable:false,better:null,worse:null});expect(one.perDay).toEqual([1.5,0,0,0,0,0,0]);
 });
 it('counts the week alone, day by day',()=>{
  const r=weekReport([...four({}),...thisWeek({}),played(at(0,6,23)),played(weekStart(NOW))],FROM,[],NOW);
  expect(r).toMatchObject({sessions:4,minutes:4,days:3,previousMinutes:2,comparable:true,better:null,worse:null});expect(r.perDay).toEqual([1,0,1,0,0,0,2]);
 });
 it('names one gain and one loss, each within its own condition',()=>{
  const r=weekReport([...four({heads:20}),...thisWeek({heads:50}),...four({heads:60,weapon:'sheriff'}),...thisWeek({heads:25,weapon:'sheriff'})],FROM,[],NOW);
  expect(r.better).toMatchObject({skill:'headshot',before:'20.0%',now:'50.0%',session:{weapon:'rifleA'}});
  expect(r.worse).toMatchObject({skill:'headshot',before:'60.0%',now:'25.0%',session:{weapon:'sheriff'}});
  expect(r.focus).toMatchObject({skill:'headshot',reason:'worse',drill:'hs-core'});
 });
 it('never compares another gun or other conditions',()=>{
  expect(weekReport([...four({heads:20}),...thisWeek({heads:60,weapon:'sheriff'})],FROM,[],NOW)).toMatchObject({comparable:false,better:null,worse:null});
  expect(weekReport([...four({heads:20}),...thisWeek({heads:60,settings:{botDifficulty:'hard' as never,eliminationRule:'any'}})],FROM,[],NOW)).toMatchObject({comparable:false,better:null});
  const a=played(FROM);
  expect(conditionOf(a)).toBe(conditionOf({...a,settings:{...a.settings,seed:99,sensitivity:1,duration:120}}));
  expect(conditionOf({...a,sessionOptions:{coach:{version:1,drill:'hs-core'}}})).not.toBe(conditionOf(a));
  expect(conditionOf({...a,weaponTotals:{rifleA:{shots:3},sheriff:{shots:2}} as never})).toBeNull();
 });
 it('takes the focus from the skill test first',()=>{
  const result=(score:number)=>({value:1,score,error:5});
  const test:TestRecord={id:'t',conditions:1,day:'2026-12-23',at:NOW-86_400_000,official:true,results:{spray:result(20),headshot:result(70)}};
  expect(weekReport([...four({heads:60}),...thisWeek({heads:20})],FROM,[test],NOW).focus).toMatchObject({skill:'spray',reason:'test'});
 });
 it('reads 3,000 sessions without a stall',()=>{
  const many=Array.from({length:3000},(_,i)=>played(at(-4,0)+i*16*60_000,{heads:20+i%30,weapon:i%2?'rifleA':'sheriff'}));
  const start=performance.now(),r=weekReport(many,FROM,[],NOW);
  expect(performance.now()-start).toBeLessThan(1500);expect(r.sessions).toBeGreaterThan(100);expect(r.comparable).toBe(true);
 });
 it('shows every state in English too',async()=>{
  const locale=await import('../i18n/locale'),{useApp}=await import('../app/store'),{WeeklyReport}=await import('../ui/WeeklyReport'),{ReportNotice}=await import('../ui/ReportNotice');
  vi.useFakeTimers({now:NOW,toFake:['Date']});
  try{
   let html='';const draw=(history:SessionData[])=>{useApp.setState({history});
    Object.assign(useApp.getInitialState(),useApp.getState());html+=renderToStaticMarkup(h(ReportNotice))+renderToStaticMarkup(h(WeeklyReport));};
   draw([played(FROM,{shots:5,heads:1})]);expect(html).toContain('아직 판단하기 이릅니다');expect(html).toContain('지난주 훈련 리포트가 나왔습니다');
   await locale.setLocale('en');locale.clearMissingTranslations();html='';
   draw([]);draw([played(FROM,{shots:5,heads:1})]);draw([...four({}),...thisWeek({})]);
   draw([...four({heads:20}),...thisWeek({heads:50}),...four({heads:60,weapon:'sheriff'}),...thisWeek({heads:25,weapon:'sheriff'})]);
   expect(locale.missingTranslations()).toEqual([]);expect(html).not.toMatch(/[가-힣]/);
  }finally{vi.useRealTimers();}
 });
});
