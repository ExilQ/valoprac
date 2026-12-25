import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {DEFAULT_SETTINGS,sanitizeSettings,SETTINGS_KEY} from '../config/settings';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData} from '../engine/types';
import {challengeFromSession} from '../training/challenge/challenge';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {partSettings,TEST_PARTS,TEST_SECONDS,TEST_WEAPON,testPart} from '../training/skillTest/conditions';
import {beginPart,changeBetween,completePart,joinSkillTests,levelOf,measurePart,nextPart,officialLeft,openPart,readSkillTest,retestDue,shownScore,SKILL_TEST_STORAGE_KEY,standing,tidy,weakestSkill,
 type SkillResult,type SkillTestState,type TestRecord} from '../training/skillTest/skillTest';
import type {SkillId} from '../../packages/valoprac-ai/src/coach/types';
import {PLAYERS,playToEnd} from './support/virtualPlayer';

const store=new Map<string,string>();
const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
beforeEach(()=>{store.clear();vi.resetModules();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');});

const DAY=86_400_000,NOW=new Date(2026,11,24,12).getTime(),EMPTY:SkillTestState={attempt:null,records:[],startedOn:null};
const settingsFor=(skill:SkillId,seed=7)=>sanitizeSettings({...DEFAULT_SETTINGS,...partSettings(testPart(skill)!),seed});
const simFor=(skill:SkillId,seed=7)=>new Simulation(testPart(skill)!.mode,TEST_WEAPON,settingsFor(skill,seed),{skillTest:{version:1,part:skill}});
/** A finished part without the play: its length and conditions are right, its shots are missing. */
const played=(skill:SkillId,createdAt=NOW,patch:Partial<SessionData>={}):SessionData=>({...simFor(skill).snapshot(),id:`${skill}-${createdAt}`,createdAt,duration:testPart(skill)!.seconds,...patch});
const result=(score:number,error=10):SkillResult=>({value:1,score,error});
const record=(day:number,score:number,patch:Partial<TestRecord>={}):TestRecord=>({id:`t${day}`,conditions:1,day:new Date(NOW+day*DAY).toISOString().slice(0,10),at:NOW+day*DAY,official:true,
 results:Object.fromEntries(TEST_PARTS.map(p=>[p.skill,result(score)])),...patch});

describe('skill test conditions',()=>{
 it('are complete settings the site keeps as they are, in the order asked for',()=>{
  expect(TEST_PARTS.map(p=>p.title)).toEqual(['첫 발','추적','반동','제동','반응','헤드샷']);expect(TEST_SECONDS).toBe(380);
  for(const part of TEST_PARTS){
   const saved=settingsFor(part.skill) as unknown as Record<string,unknown>;
   for(const [key,value] of Object.entries(partSettings(part)))expect(saved[key],`${part.skill} ${key}`).toBe(value);
   // The same whatever the player trained before.
   const other=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'site',targetCount:12,behavior:'crouch',targetSize:2,eliminationRule:'any',...partSettings(part),seed:7});
   const a=simFor(part.skill),b=new Simulation(part.mode,TEST_WEAPON,other,{skillTest:{version:1,part:part.skill}});
   expect(b.targets.map(t=>t.position.toArray()),part.skill).toEqual(a.targets.map(t=>t.position.toArray()));
  }
 });
 it('are accepted only as a known part',()=>{
  expect(validateSessionOptions({skillTest:{version:1,part:'spray'}})).toEqual({skillTest:{version:1,part:'spray'}});
  for(const skillTest of [{version:1,part:'x'},{version:2,part:'spray'},{version:1,part:'spray',extra:1},null])expect(()=>validateSessionOptions({skillTest})).toThrow();
  expect(()=>validateSessionOptions({skillTest:{version:1,part:'spray'},coach:{version:1,drill:'hs-core'}})).toThrow();
 });
});

describe('a played part',()=>{
 it('gives every skill a score, better players a higher one',()=>{
  for(const {skill} of TEST_PARTS){
   const [weak,strong]=(['beginner','strong'] as const).map(who=>measurePart(skill,playToEnd(simFor(skill),20,PLAYERS[who]))!);
   expect(strong.score,skill).toBeGreaterThan(weak.score);expect(strong.error,skill).toBeGreaterThan(3);
  }
 },60_000);
 it('replays exactly, and is no challenge for others',async()=>{
  const sim=simFor('firstShot'),recorder=new ReplayRecorder(sim);sim.running=true;
  for(let i=0;i<360;i++)sim.step(1/120,{...emptyInput(),fire:i%60<3,firePresses:i%60===0?1:0});
  const replay=recorder.finish()!;expect(replay.header.initial.options).toEqual({skillTest:{version:1,part:'firstShot'}});
  expect((await new ReplayPlayer(replay).verify()).passed).toBe(true);
  expect(challengeFromSession(played('firstShot'))).toBeNull();
 });
});

describe('taking the test',()=>{
 const play=(state:SkillTestState,skill:SkillId,patch={})=>completePart(beginPart(state),played(skill,NOW,patch))!;
 it('goes through six parts and makes one official record a day',()=>{
  let state=openPart(EMPTY,NOW);expect(state.attempt?.official).toBe(true);
  // Reading the briefing alone uses nothing up.
  expect(officialLeft(state,NOW)).toBe(true);
  for(const [i,{skill}] of TEST_PARTS.entries()){
   expect(nextPart(state.attempt)).toBe(skill);const out=play(state,skill);state=openPart(out.state,NOW);
   if(i<5)expect(out.next).toBe(TEST_PARTS[i+1].skill);else{expect(out.finished).toMatchObject({official:true});state=out.state;}
  }
  expect(state.attempt).toBeNull();expect(state.records).toHaveLength(1);expect(officialLeft(state,NOW)).toBe(false);
  expect(openPart(state,NOW+60_000).attempt?.official).toBe(false);expect(openPart(state,NOW+DAY).attempt?.official).toBe(true);
 });
 it('does not count a part cut short or played under other conditions',()=>{
  const state=openPart(EMPTY,NOW);
  expect(play(state,'firstShot',{duration:30}).counted).toBe('short');
  expect(play(state,'firstShot',{weapon:'sheriff'}).counted).toBe('changed');
  expect(play(state,'firstShot',{settings:{...settingsFor('firstShot'),targetSize:2}}).counted).toBe('changed');
  // The player's own sensitivity and crosshair are free.
  expect(play(state,'firstShot',{settings:{...settingsFor('firstShot'),sensitivity:.9}}).counted).toBe('yes');
  expect(completePart(beginPart(state),played('spray'))).toBeNull();
 });
 it('allows one repeat, then becomes practice; starting over the same day is practice too',()=>{
  let state=beginPart(openPart(EMPTY,NOW));
  state=openPart(state,NOW);expect(state.attempt).toMatchObject({official:true,repeats:1});
  state=openPart(beginPart(state),NOW);expect(state.attempt?.official).toBe(false);
  expect(openPart(beginPart(openPart(EMPTY,NOW)),NOW,true).attempt?.official).toBe(false);
 });
});

describe('levels',()=>{
 it('say more or less only beyond the error',()=>{
  expect(changeBetween(result(40),result(60)).change).toBe('same');expect(changeBetween(result(30),result(60)).change).toBe('up');
  expect(changeBetween(result(60),result(30))).toEqual({change:'down',points:-30});expect(changeBetween(result(130),result(170))).toEqual({change:'same',points:0});
  expect([shownScore(-20),shownScore(140),levelOf(0),levelOf(55),levelOf(100)]).toEqual([0,100,1,6,10]);
 });
 it('stay within one level for the same player over ten tests',()=>{
  // Spread and error of one test are the largest typical ones measured with the scripted players.
  let k=11;const u=()=>(k=k*48271%2147483647)/2147483647,normal=()=>Math.sqrt(-2*Math.log(u()+1e-12))*Math.cos(2*Math.PI*u());
  let held=0;const runs=400;
  for(let run=0;run<runs;run++){
   const truth=10+80*u(),tests:TestRecord[]=[],levels:number[]=[];
   for(let i=0;i<10;i++){tests.push(record(i,truth+10*normal()));levels.push(standing(tests,'headshot')!.level);}
   if(Math.max(...levels)-Math.min(...levels)<=1)held++;
  }
  expect(held/runs).toBeGreaterThan(.9);
 });
 it('follow a player who really improves, and ignore practice and other conditions',()=>{
  const tests=[...[0,1,2,3,4].map(i=>record(i,25)),...[5,6,7,8,9].map(i=>record(i,65))];
  expect(standing(tests.slice(0,5),'spray')!.level).toBe(3);expect(standing(tests,'spray')!.level).toBeGreaterThanOrEqual(6);
  expect(standing([...tests.slice(0,5),record(5,95,{official:false}),record(6,95,{conditions:2})],'spray')).toEqual(standing(tests.slice(0,5),'spray'));
  expect(standing([],'spray')).toBeNull();
 });
 it('name the weakest skill while the test is recent, and ask again after two weeks',()=>{
  const test=record(0,60);test.results.reaction=result(20);
  expect(weakestSkill([test],NOW+DAY)).toBe('reaction');expect(weakestSkill([test],NOW+40*DAY)).toBeNull();expect(weakestSkill([],NOW)).toBeNull();
  expect(retestDue([test],NOW+13*DAY)).toBe(false);expect(retestDue([test],NOW+14*DAY)).toBe(true);expect(retestDue([],NOW)).toBe(false);
 });
});

describe('saved tests',()=>{
 it('leave out what is damaged',()=>{
  const good=record(0,50);
  expect(readSkillTest({records:[good,{...good,id:'<b>'},{...good,id:'x',at:'y'},null],attempt:{id:1},startedOn:'soon'})).toEqual({records:[good],attempt:null,startedOn:null});
  for(const raw of [null,3,[],'x'])expect(readSkillTest(raw)).toEqual(EMPTY);
 });
 it('of two browsers join with one official test a day',()=>{
  const a=record(0,50),b=record(0,70,{id:'later',at:a.at+1000}),joined=joinSkillTests({...EMPTY,records:[b]},{...EMPTY,records:[a],startedOn:a.day});
  expect(joined.records.map(r=>[r.id,r.official])).toEqual([['t0',true],['later',false]]);expect(joined.startedOn).toBe(a.day);
  expect(tidy([...joined.records,a])).toEqual(joined.records);
 });
 it('from the account show at once',async()=>{
  const {useSkillTest}=await import('../training/skillTest/useSkillTest'),{applyEntries}=await import('../app/sync/entries');
  applyEntries({['store/'+SKILL_TEST_STORAGE_KEY]:JSON.stringify({version:1,...EMPTY,records:[record(0,50)]})},()=>{});
  expect(useSkillTest.getState().records).toHaveLength(1);
 });
});

describe('the test in the app',()=>{
 const load=async()=>({...(await import('../app/store')),...(await import('../training/skillTest/useSkillTest'))});
 const mine={practiceMap:'site',targetCount:9,targetDistance:11,duration:300,sensitivity:.42,fov:90} as const;
 it('opens part after part and gives the player’s settings and gun back',async()=>{
  const {useApp,useSkillTest}=await load(),app=()=>useApp.getState();
  app().updateSettings(mine);app().setWeapon('operator');app().setMode('free');
  app().startSkillTest();
  for(const [i,part] of TEST_PARTS.entries()){
   expect(app()).toMatchObject({screen:'training',mode:part.mode,weapon:TEST_WEAPON,sessionOptions:{skillTest:{version:1,part:part.skill}}});
   expect(app().settings).toMatchObject({...partSettings(part),sensitivity:.42});expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject(mine);
   useApp.setState({locked:true});expect(useSkillTest.getState().attempt?.begun).toBe(true);
   void app().finish(played(part.skill,Date.now()+i));
  }
  expect(app()).toMatchObject({screen:'results',drill:null,weapon:'operator',mode:'free'});expect(app().settings).toMatchObject(mine);
  expect(useSkillTest.getState().records).toHaveLength(1);expect(readSkillTest(JSON.parse(store.get(SKILL_TEST_STORAGE_KEY)!)).records).toHaveLength(1);
 });
 it('stops on a part that was cut short and goes on from there',async()=>{
  const {useApp,useSkillTest}=await load(),app=()=>useApp.getState();
  app().startSkillTest();useApp.setState({locked:true});void app().finish(played('firstShot',Date.now(),{duration:5}));
  expect(app().screen).toBe('results');expect(useSkillTest.getState().last?.counted).toBe('short');
  app().startSkillTest();expect(app().sessionOptions.skillTest?.part).toBe('firstShot');expect(useSkillTest.getState().attempt).toMatchObject({official:true,repeats:1});
 });
 it('reads completely in English',async()=>{
  const locale=await import('../i18n/locale'),{useApp,useSkillTest}=await load();
  const [{SkillTestSetup},{SkillTestBrief,SkillTestOutcome},{SkillTestHistory},{ReportNotice},{History},{trainingTitle,trainingDescription}]=await Promise.all([import('../ui/SkillTestPanel'),
   import('../ui/SkillTestOutcome'),import('../ui/SkillTestHistory'),import('../ui/ReportNotice'),import('../ui/History'),import('../ui/trainingPresentation')]);
  await locale.setLocale('en');locale.clearMissingTranslations();
  const sync=()=>{Object.assign(useSkillTest.getInitialState(),useSkillTest.getState());Object.assign(useApp.getInitialState(),useApp.getState());};
  let html='';const draw=(...parts:Parameters<typeof h>[0][])=>{sync();for(const part of parts)html+=renderToStaticMarkup(h(part));};
  draw(SkillTestSetup,SkillTestHistory,History);
  useApp.getState().startSkillTest();draw(SkillTestBrief);useApp.setState({locked:true});
  for(const duration of [5,80]){const session=played('firstShot',Date.now(),{duration,...(duration===80?{weapon:'sheriff' as const}:{})});
   useSkillTest.getState().complete(session);sync();html+=renderToStaticMarkup(h(SkillTestOutcome,{session}));}
  draw(SkillTestSetup);
  for(const official of [true,false]){const now=Date.now(),test={...record(0,30,{official,id:'new'}),at:now},session=played('headshot',now);
   test.results.spray=undefined;test.results.tracking=result(90);
   useSkillTest.setState({attempt:null,records:[{...record(0,60),at:now-15*DAY,day:'2026-01-01'},{...record(0,60,{conditions:9}),id:'old',at:now-16*DAY},test],
    last:{session:session.id,counted:'yes',finished:'new'}});sync();
   html+=renderToStaticMarkup(h(SkillTestOutcome,{session}));draw(SkillTestHistory,SkillTestSetup);
   useSkillTest.setState({records:useSkillTest.getState().records.slice(0,2)});draw(ReportNotice,SkillTestHistory);}
  for(const part of TEST_PARTS){const options={skillTest:{version:1 as const,part:part.skill}};
   for(const text of [trainingTitle(part.mode,DEFAULT_SETTINGS,options),trainingDescription(part.mode,DEFAULT_SETTINGS,options)])html+=renderToStaticMarkup(h('p',null,locale.translateText(text)));}
  expect(locale.missingTranslations()).toEqual([]);expect(html).not.toMatch(/[가-힣]/);
 });
});
