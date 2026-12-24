import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {DRILLS} from '@valoprac/ai';
import {DEFAULT_SETTINGS,sanitizeSettings,SETTINGS_KEY} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {standingSpace} from '../engine/tactical/levels';
import {ReplayRecorder} from '../engine/replay/recording';
import {validateReplay} from '../engine/replay/validation';
import {emptyInput,type SessionData} from '../engine/types';
import {drillConditions} from '../training/coach/drillConditions';
import {goalLine} from '../training/coach/drillGoal';
import {judgeDrill,planDaily,resetCoachForTests} from '../training/coach/aiCoach';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {completeStep,composeDaily,DAILY_MINUTES,DAILY_STORAGE_KEY,nextStep,readDaily,runSeconds,streak,type DailyState} from '../training/daily/daily';

const store=new Map<string,string>();
const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
beforeEach(()=>{store.clear();resetCoachForTests();vi.resetModules();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');resetCoachForTests();});

const settingsFor=(id:string,seed=7)=>sanitizeSettings({...DEFAULT_SETTINGS,...drillConditions(id)!.settings,seed});
function drillSim(id:string,seed=7){const c=drillConditions(id)!;return new Simulation(c.mode,c.weapon??'rifleA',settingsFor(id,seed),{coach:{version:1,drill:id}});}
/** A finished session of a drill with the given shot figures. */
function played(id:string,createdAt:number,{shots=60,heads=30,duration=drillConditions(id)!.settings.duration!,firstShotHeadshot=40,eliminations=30}={}):SessionData{
 const s=drillSim(id).snapshot();
 return {...s,id:`${id}-${createdAt}`,createdAt,duration,summary:{...s.summary,shots,heads,headshotAccuracy:heads/shots*100,firstShotHeadshot,eliminations}};
}

describe('coach drills run with the conditions the coach names',()=>{
 it('turns every coach drill into settings the site keeps as they are',()=>{
  for(const drill of DRILLS){
   const c=drillConditions(drill.id)!,saved=settingsFor(drill.id) as unknown as Record<string,unknown>;
   for(const [key,value] of Object.entries(c.settings))expect(saved[key],`${drill.id} ${key}`).toBe(value);
   expect(c.settings.duration).toBe(drill.settings.duration);expect(c.weapon).toBe(drill.settings.weapon);
   if(drill.mode!=='free'){
    if(drill.settings.targetCount)expect(c.settings.targetCount).toBe(drill.settings.targetCount);
    if(drill.settings.targetDistance)expect(c.settings.targetDistance).toBe(drill.settings.targetDistance);
    if(drill.settings.behavior)expect(c.settings.behavior).toBe(drill.settings.behavior);
   }
  }
  expect(drillConditions('nope')).toBeNull();
 });
 it('places the targets by those settings, in free standing space',()=>{
  for(const drill of DRILLS.filter(d=>d.mode!=='free'))for(const seed of [1,2,3,4,5]){
   const sim=drillSim(drill.id,seed),{settings}=drillConditions(drill.id)!;
   expect(sim.targets,drill.id).toHaveLength(settings.targetCount!);
   for(const t of sim.targets){expect(t.behavior).toBe(settings.behavior);expect(t.speedMultiplier).toBe(settings.targetSpeed);
    expect(standingSpace(sim.obstacles,t.position,.4),`${drill.id} ${t.position.x},${t.position.z}`).toBe(true);}
  }
  const depth=(id:string)=>{const all=[1,2,3,4,5,6,7,8].flatMap(seed=>drillSim(id,seed).targets.map(t=>5-t.position.z));return all.reduce((a,b)=>a+b,0)/all.length;};
  expect(Math.abs(depth('hs-core')-15)).toBeLessThan(1.5);expect(Math.abs(depth('hs-adv')-25)).toBeLessThan(1.5);
 });
 it('ends timed drills on time, on the map with armed bots too',()=>{
  for(const id of ['hs-measure','fs-adv']){
   const sim=drillSim(id);sim.settings.duration=1;sim.settings.exposureEnabled=false;let ended=false;sim.onFinish=()=>{ended=true;};sim.running=true;
   for(let i=0;i<125&&!ended;i++)sim.step(1/120,emptyInput());
   expect(ended,id).toBe(true);
  }
  expect(drillSim('fs-adv').defenders).toBeTruthy();
 });
 it('takes appearing targets away after two seconds',()=>{
  const sim=drillSim('fs-core');sim.running=true;const first=sim.targets.map(t=>t.generation);
  for(let i=0;i<360;i++)sim.step(1/120,emptyInput());
  expect(sim.targets.every((t,i)=>t.generation>first[i])).toBe(true);expect(sim.kills).toHaveLength(0);
 });
 it('changes nothing in sessions without a coach drill',()=>{
  const plain=new Simulation('precision','rifleA',settingsFor('hs-adv'));
  expect(plain.targets).toHaveLength(5);expect(plain.targets.every(t=>t.behavior==='stationary')).toBe(true);
 });
 it('accepts only known drills as a session option',()=>{
  expect(validateSessionOptions({coach:{version:1,drill:'hs-core'}})).toEqual({coach:{version:1,drill:'hs-core'}});
  for(const coach of [{version:1,drill:'x'},{version:2,drill:'hs-core'},{version:1,drill:'hs-core',extra:1},null])expect(()=>validateSessionOptions({coach})).toThrow();
  expect(()=>validateSessionOptions({coach:{version:1,drill:'hs-core'},rangeConsole:1})).toThrow();
 });
});

describe('a drill borrows settings and gives them back',()=>{
 const load=async()=>({...(await import('../app/store')),...(await import('../training/daily/useDaily'))});
 const mine={practiceMap:'site',targetCount:9,targetDistance:11,duration:300,sensitivity:.42} as const;
 it('never saves the drill values and restores everything on the way out',async()=>{
  const {useApp,ownSettings}=await load(),app=()=>useApp.getState();
  // What the player changes during the drill is theirs, and stays.
  const changed={...mine,sensitivity:.5,targetDistance:14};
  app().updateSettings(mine);app().setWeapon('operator');app().setMode('free');
  for(const leave of [()=>app().menu(),()=>app().setTab('history'),()=>useApp.setState({screen:'menu'}),()=>app().setMode('free')]){
   app().startDrill('hs-adv');
   expect(app()).toMatchObject({screen:'training',mode:'precision',weapon:'sheriff',sessionOptions:{coach:{version:1,drill:'hs-adv'}}});
   expect(app().settings).toMatchObject({practiceMap:'range',targetCount:4,targetDistance:25,behavior:'crouch',duration:90,sensitivity:.42});
   app().updateSettings({sensitivity:.5,targetDistance:14});
   expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject(changed);expect(ownSettings(app().settings,app().borrowed)).toMatchObject(changed);
   leave();
   expect(app()).toMatchObject({drill:null,mode:'free',weapon:'operator',primaryWeapon:'operator',secondaryWeapon:'classic'});
   expect(app().settings).toMatchObject(changed);expect(app().borrowed).toEqual({});
   app().updateSettings(mine);
  }
 });
 it('lets another training started from inside a drill keep its own conditions',async()=>{
  const {useApp}=await load(),app=()=>useApp.getState();app().updateSettings(mine);
  app().startDrill('hs-core');app().setMode('free');app().updateSettings({practiceMap:'duel-pillars' as never});app().start();
  expect(app().drill).toBeNull();expect(app().mode).toBe('free');expect(app().settings.targetCount).toBe(9);
 });
 it('keeps the player’s gun when a drill names none, and never starts one with a knife',async()=>{
  const {useApp}=await load(),app=()=>useApp.getState();
  app().setWeapon('operator');app().startDrill('tr-core');expect(app().weapon).toBe('operator');app().menu();
  app().setWeapon('knife');app().startDrill('tr-core');expect(app().weapon).toBe('operator');app().menu();expect(app().weapon).toBe('knife');
 });
 it('opens the next step by itself, and stops on a step that was cut short',async()=>{
  const {useApp,useDaily}=await load(),app=()=>useApp.getState();app().updateSettings(mine);
  const run=planDaily(10,[],Date.now());useDaily.getState().setRun(run);
  app().startDrill(run.steps[0].drill,0);const stage=app().stage;
  void app().finish(played(run.steps[0].drill,Date.now(),{duration:5}));
  expect(app()).toMatchObject({screen:'results',drill:null});expect(useDaily.getState().last?.counted).toBe(false);
  for(let i=0;i<run.steps.length;i++){
   if(i===0)app().startDrill(run.steps[0].drill,0);
   expect(app().drill).toMatchObject({id:run.steps[i].drill,step:i});
   void app().finish(played(run.steps[i].drill,Date.now()+i));
  }
  expect(app().stage).toBe(stage+run.steps.length);
  expect(app()).toMatchObject({screen:'results',drill:null});expect(app().settings).toMatchObject(mine);
  expect(useDaily.getState().days).toHaveLength(1);expect(readDaily(JSON.parse(store.get(DAILY_STORAGE_KEY)!)).days).toHaveLength(1);
 });
});

describe('today’s training from the account',()=>{
 it('shows at once and is not overwritten by what this browser held',async()=>{
  const {useDaily}=await import('../training/daily/useDaily'),{applyEntries}=await import('../app/sync/entries');
  useDaily.getState().setMinutes(20);
  applyEntries({['store/'+DAILY_STORAGE_KEY]:JSON.stringify({version:1,minutes:30,run:null,days:['2026-12-22','2026-12-23']})},()=>{});
  expect(useDaily.getState()).toMatchObject({minutes:30,days:['2026-12-22','2026-12-23']});
  useDaily.getState().setMinutes(10);
  expect(readDaily(JSON.parse(store.get(DAILY_STORAGE_KEY)!))).toMatchObject({minutes:10,days:['2026-12-22','2026-12-23']});
 });
});

describe('the goal of a drill',()=>{
 const past=(heads:number)=>Array.from({length:6},(_,i)=>played('hs-core',1_000+i,{heads}));
 it('is judged against the level before the session',()=>{
  const met=judgeDrill(played('hs-core',5_000,{shots:200,heads:120}),past(18))!.goals.map(goalLine)[0];
  expect(met).toMatchObject({state:'met',label:'헤드샷 정밀도',measured:'60.0%',atLeast:true});
  expect(parseFloat(met.target!)).toBeGreaterThan(30);expect(parseFloat(met.target!)).toBeLessThan(40);
  resetCoachForTests();store.clear();
  expect(judgeDrill(played('hs-core',5_000,{shots:200,heads:20}),past(30))!.goals.map(goalLine)[0].state).toBe('below');
 });
 it('says so when there is no baseline or too little was recorded',()=>{
  expect(goalLine(judgeDrill(played('hs-core',5_000),[])!.goals[0]).state).toBe('baseline');
  expect(goalLine(judgeDrill(played('hs-measure',5_000,{shots:12,heads:3}),[])!.goals[0])).toMatchObject({state:'more',samples:12,needed:40});
 });
 it('counts bots removed and deaths as won and lost fights',()=>{
  const fight=(eliminations:number,deaths:number)=>{const s=played('fs-adv',5_000,{eliminations});s.tactical={...s.tactical!,deaths};return goalLine(judgeDrill(s,[])!.goals[0]);};
  expect(fight(14,4)).toMatchObject({state:'met',measured:'78%',target:'50%'});expect(fight(2,16).state).toBe('below');expect(fight(3,2)).toMatchObject({state:'more',samples:5,needed:10});
 });
 it('gives no verdict on ordinary sessions',()=>{const s=played('hs-core',5_000);expect(judgeDrill({...s,sessionOptions:{}},[])).toBeNull();});
});

describe('today’s training',()=>{
 it('fits a warm-up, the weakest skill and a fight into the chosen time',()=>{
  const weakFirst=[...Array(8)].map((_,i)=>played('hs-core',1_000+i,{shots:100,heads:50,firstShotHeadshot:8,eliminations:40}));
  for(const history of [[],weakFirst])for(const minutes of DAILY_MINUTES){
   resetCoachForTests();store.clear();const run=planDaily(minutes,history,Date.now());
   expect(Math.abs(runSeconds(run)/60-minutes),`${minutes} min, ${history.length}`).toBeLessThanOrEqual(2);
   const kinds=run.steps.map(s=>s.kind);expect(['warmup','measure']).toContain(kinds[0]);expect(kinds).toContain('focus');
    expect(kinds.at(-1)).toBe('transfer');expect(drillConditions(run.steps.at(-1)!.drill)!.mode).toBe('free');
   if(history.length){expect(kinds[0]).toBe('warmup');expect(run.focus).toBe('firstShot');expect(run.steps.at(-1)!.drill).toBe('fs-adv');}
  }
 });
 it('counts consecutive days up to today or yesterday, across months',()=>{
  const days=['2026-11-29','2026-11-30','2026-12-01'];
  expect(streak(days,'2026-12-01')).toBe(3);expect(streak(days,'2026-12-02')).toBe(3);expect(streak(days,'2026-12-03')).toBe(0);expect(streak([],'2026-12-03')).toBe(0);
 });
 it('books a step only for its own drill and only once enough of it was played',()=>{
  const run=composeDaily([{kind:'warmup',drill:'hs-core',skill:'headshot'},{kind:'transfer',drill:'fs-adv',skill:'firstShot'}],'firstShot',{},10,Date.now());
  const state:DailyState={minutes:10,run,days:[]};
  expect(completeStep(state,played('fs-core',Date.now()),0)).toBeNull();
  expect(completeStep(state,played('hs-core',Date.now(),{duration:10}),0)).toMatchObject({counted:false,next:null});
  const done=completeStep(state,played('hs-core',Date.now()),0)!;expect(done.next).toEqual({drill:run.steps[1].drill,step:1});expect(nextStep(done.state.run)).toBe(1);
 });
 it('reads back what it saved and drops damaged parts',()=>{
  const run=planDaily(20,[],Date.now()),state={minutes:20,run,days:['2026-12-23']} as DailyState;
  expect(readDaily(JSON.parse(JSON.stringify(state)))).toEqual(state);
  expect(readDaily({minutes:99,run:{...run,steps:[{kind:'focus',drill:'gone'}]},days:['x','2026-12-23','2026-12-23']})).toEqual({minutes:20,run:null,days:['2026-12-23']});
  expect(readDaily(null)).toEqual({minutes:20,run:null,days:[]});
 });
});

describe('the screens',()=>{
 it('are in English from end to end',async()=>{
  const locale=await import('../i18n/locale');
  await locale.setLocale('en');
  const {useApp}=await import('../app/store'),{useDaily}=await import('../training/daily/useDaily');
   const ui=await import('../ui/DailyTraining'),{GoalLines,DrillConditionsText}=await import('../ui/DrillOutcome');
  const {trainingTitle,trainingDescription}=await import('../ui/trainingPresentation');
  locale.clearMissingTranslations();
  const run=planDaily(10,[],Date.now()),session=played(run.steps[0].drill,Date.now());
  // Static markup reads the stores' initial state.
  const sync=()=>{Object.assign(useDaily.getInitialState(),useDaily.getState());Object.assign(useApp.getInitialState(),useApp.getState());};
  let html=renderToStaticMarkup(h(ui.DailyCard));
  useDaily.setState({run,days:[run.day]});useDaily.getState().complete(session,0);sync();html+=renderToStaticMarkup(h(ui.DailyCard))+renderToStaticMarkup(h(ui.DailyDone,{session}));
  useApp.getState().startDrill(run.steps[1].drill,1);sync();html+=renderToStaticMarkup(h(ui.DailyBrief));useApp.getState().menu();
  for(const drill of DRILLS){html+=renderToStaticMarkup(h(DrillConditionsText,{drill:drill.id}));
   const options={coach:{version:1 as const,drill:drill.id}};
   for(const text of [trainingTitle(drill.mode,DEFAULT_SETTINGS,options),trainingDescription(drill.mode,DEFAULT_SETTINGS,options)])
     html+=renderToStaticMarkup(h('p',null,locale.translateText(text)));
   for(const kind of ['focus','warmup'] as const)html+=renderToStaticMarkup(h(GoalLines,{verdict:judgeDrill(played(drill.id,5_000),[],{since:0,baseline:{},kind,duels:{win:9,loss:5}})!}));}
  expect(locale.missingTranslations()).toEqual([]);expect(html).not.toMatch(/[가-힣]/);
  for(const text of ['1-day streak','Continue','min left','Just finished','3 targets'])expect(html).toContain(text);
  await locale.setLocale('ko');
 });
});

it('records and validates a replay of a drill',()=>{
 const sim=drillSim('fs-core'),recorder=new ReplayRecorder(sim);sim.running=true;
 for(let i=0;i<240;i++)sim.step(1/120,emptyInput());
 const replay=recorder.finish()!;expect(replay.header.initial.options).toEqual({coach:{version:1,drill:'fs-core'}});expect(()=>validateReplay(JSON.parse(JSON.stringify(replay)))).not.toThrow();
});
