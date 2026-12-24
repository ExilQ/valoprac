import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {Vector3} from 'three';
import {DEFAULT_SETTINGS,sanitizeSettings,SETTINGS_KEY} from '../config/settings';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type GunId,type SessionData,type Settings,type WeaponId} from '../engine/types';
import {challengeFromSession} from '../training/challenge/challenge';
import {completeStep,composeDaily,readDaily} from '../training/daily/daily';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {fitsTask,gunFor,TASK_SECONDS,taskConditionsKept,taskFor,taskGuns,taskSettings,taskStep,WEAPON_TASKS,type WeaponTaskId} from '../training/weaponTasks/conditions';
import {beats,enterRun,joinTaskRecords,parseTaskRecords,recommendTask,sameTask,WEAPON_TASKS_STORAGE_KEY,writeTaskRecords,type TaskRecord} from '../training/weaponTasks/records';
import {RIFLE,SNIPER,type WeaponTaskReport} from '../training/weaponTasks/WeaponTaskRun';

const store=new Map<string,string>();
const storage={getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>{store.set(k,v);},removeItem:(k:string)=>{store.delete(k);}};
beforeEach(()=>{store.clear();vi.resetModules();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});});
afterEach(()=>{Reflect.deleteProperty(globalThis,'localStorage');});

const STEP=1/120,NOW=new Date(2026,11,24,12).getTime(),DAY=86_400_000;
const settingsFor=(task:WeaponTaskId,seed=5,patch:Partial<Settings>={})=>sanitizeSettings({...DEFAULT_SETTINGS,...taskSettings(task,'normal'),seed,...patch});
const simFor=(task:WeaponTaskId,weapon:GunId,seed=5,patch:Partial<Settings>={})=>{
 const sim=new Simulation('free',weapon,settingsFor(task,seed,patch),{weaponTask:{version:1,task,weapon}});sim.running=true;return sim;};
const up=(sim:Simulation)=>sim.targets.filter(t=>t.enabled&&t.active);
const idle=(sim:Simulation,seconds:number)=>{for(let i=0;i<Math.round(seconds*120)&&!sim.completed;i++)sim.step(STEP,emptyInput());};
const until=(sim:Simulation,seen:()=>boolean,limit=5)=>{for(let i=0;i<limit*120&&!seen();i++)sim.step(STEP,emptyInput());expect(seen()).toBe(true);};
/** Looks straight at a target's head, recoil taken out. */
function aim(sim:Simulation,id:number){
 const p=sim.movement.position,to=sim.targets[id].headPosition(new Vector3()),eye=p.y+sim.movement.eyeHeight,r=sim.weapon.recoil;
 sim.yaw=Math.atan2(p.x-to.x,p.z-to.z)-r.yaw*Math.PI/180;sim.pitch=Math.atan2(to.y-eye,Math.hypot(to.x-p.x,to.z-p.z))-r.pitch*Math.PI/180;}
const fire=(sim:Simulation,ads=false)=>sim.step(STEP,{...emptyInput(),ads,fire:true,firePresses:1});
const report=(sim:Simulation)=>sim.snapshot().weaponTask!;
/** One sniper target: scope in, settle, fire, and swap after `swap` seconds. */
function snipe(sim:Simulation,swap=.2){
 until(sim,()=>up(sim).length===1);aim(sim,up(sim)[0].id);
 sim.step(STEP,{...emptyInput(),ads:true,scopePresses:1});
 for(let i=0;i<60;i++)sim.step(STEP,{...emptyInput(),ads:true});
 fire(sim,true);
 for(let i=0;i<Math.round(swap*120);i++)sim.step(STEP,{...emptyInput(),ads:true});
 sim.switchWeapon('knife');sim.step(STEP,emptyInput());}

/** A finished run without the play. */
const run=(task:WeaponTaskId,weapon:GunId,score:number,at=NOW,patch:Partial<WeaponTaskReport>={}):SessionData=>{
 const snapshot=simFor(task,weapon).snapshot();
 return {...snapshot,id:`${task}-${weapon}-${at}`,createdAt:at,duration:60,weaponTask:{...snapshot.weaponTask!,score,completed:true,...patch}};};
const enter=(sessions:readonly SessionData[])=>sessions.reduce<TaskRecord[]>((records,s)=>enterRun(records,s)!.records,[]);

describe('weapon task conditions',()=>{
 it('are settings the site keeps as they are, whatever was trained before',()=>{
  for(const {id} of WEAPON_TASKS){
   const wild=sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'site',targetCount:12,behavior:'crouch',targetSize:2,eliminationRule:'any',botMovement:'off',...taskSettings(id,'normal')});
   expect(taskConditionsKept(id,wild),id).toBe(true);expect(taskConditionsKept(id,{...wild,targetSize:2}),id).toBe(false);}
 });
 it('give every gun but the heavy ones one task',()=>{
  expect(taskFor('operator')?.id).toBe('sniper');expect(taskFor('rifleB')?.id).toBe('rifle');expect(taskFor('sheriff')?.id).toBe('sidearm');
  expect(taskFor('bucky')?.id).toBe('close');expect(taskFor('spectre')?.id).toBe('close');expect(taskFor('odin')).toBeNull();expect(taskFor('knife')).toBeNull();
  const guns=WEAPON_TASKS.flatMap(t=>[...taskGuns(t.id)]);expect(new Set(guns).size).toBe(guns.length);
  for(const t of WEAPON_TASKS)expect(fitsTask(t.id,t.fallback),t.id).toBe(true);
  expect(gunFor('sniper','rifleA','marshal')).toBe('marshal');expect(gunFor('sniper','rifleA','knife')).toBe('operator');
 });
 it('are accepted only complete, with a gun that fits, and alone',()=>{
  const good={version:1,task:'sniper',weapon:'operator'};
  expect(validateSessionOptions({weaponTask:good})).toEqual({weaponTask:good});
  for(const weaponTask of [{...good,version:2},{...good,task:'x'},{...good,weapon:'rifleA'},{...good,weapon:'knife'},{...good,extra:1},null])expect(()=>validateSessionOptions({weaponTask})).toThrow();
  expect(()=>validateSessionOptions({weaponTask:good,skillTest:{version:1,part:'spray'}})).toThrow();
 });
});

describe('the sniper task',()=>{
 it('counts a scoped kill followed by a quick swap, and times it',()=>{
  const sim=simFor('sniper','operator');snipe(sim);
  const r=report(sim);expect(r).toMatchObject({task:'sniper',weapon:'operator',skill:null,score:1,completed:false,changed:false});
  expect(r.sniper).toMatchObject({targets:1,clean:1,scopedKills:1,shots:1,hits:1});
  expect(r.sniper!.scopeToShot!).toBeGreaterThan(.4);expect(r.sniper!.scopeToShot!).toBeLessThan(.6);
  expect(r.sniper!.exposure!).toBeGreaterThan(.6);expect(r.sniper!.exposure!).toBeLessThan(.85);
 });
 it('gives no point for a late swap',()=>{
  const sim=simFor('sniper','operator');snipe(sim,SNIPER.swap+.2);
  expect(report(sim)).toMatchObject({score:0,sniper:{scopedKills:1,clean:0}});
 });
 it('brings the next target only once the rifle is back out and unscoped',()=>{
  const sim=simFor('sniper','operator');snipe(sim);idle(sim,3);
  expect(up(sim)).toHaveLength(0);expect(sim.weaponTask!.live(sim).hint).toBe('rearm');
  sim.switchWeapon('operator');until(sim,()=>up(sim).length===1);
  const z=sim.targets[0].position.z;expect(5-z).toBeGreaterThanOrEqual(SNIPER.near);expect(5-z).toBeLessThanOrEqual(SNIPER.far);
 });
 it('lets a target go when nobody fires',()=>{
  const sim=simFor('sniper','operator');until(sim,()=>up(sim).length===1);idle(sim,SNIPER.shown+.1);
  expect(up(sim)).toHaveLength(0);expect(report(sim).sniper).toMatchObject({targets:1,clean:0});
 });
 it('allows a swap to a sidearm or knife but to no other rifle',()=>{
  const sim=simFor('sniper','operator');
  for(const [id,held] of [['rifleA','operator'],['classic','classic'],['knife','knife'],['operator','operator']] as [WeaponId,WeaponId][]){sim.switchWeapon(id);expect(sim.weaponId).toBe(held);}
 });
});

describe('the rifle task',()=>{
 it('brings three at a time, apart from each other, and times each transfer',()=>{
  const sim=simFor('rifle','rifleA');
  for(let group=0;group<3;group++){
   until(sim,()=>up(sim).length===RIFLE.group);
   const at=up(sim).map(t=>Math.atan2(t.position.x,5-t.position.z)*180/Math.PI).sort((a,b)=>a-b);
   expect(Math.min(at[1]-at[0],at[2]-at[1])).toBeGreaterThanOrEqual(RIFLE.minimumDegrees);
   while(up(sim).length){aim(sim,up(sim)[0].id);fire(sim);idle(sim,.5);}}
  const r=report(sim);expect(r.score).toBe(9);expect(r.rifle).toMatchObject({kills:9,wasted:0,transfers:6});
  expect(r.rifle!.transfer!).toBeGreaterThan(.45);expect(r.rifle!.transfer!).toBeLessThan(.6);
 });
 it('counts bullets that struck no target as wasted',()=>{
  const sim=simFor('rifle','rifleA');idle(sim,1);sim.pitch=1.2;fire(sim);idle(sim,.5);
  expect(report(sim).rifle).toMatchObject({shots:1,wasted:1,kills:0});
 });
 it('ends after a minute and marks a run whose conditions changed',()=>{
  const sim=simFor('rifle','rifleA');idle(sim,TASK_SECONDS+1);
  expect(sim.completed).toBe(true);expect(sim.time).toBeCloseTo(TASK_SECONDS,1);expect(report(sim)).toMatchObject({completed:true,changed:false});
  const other=simFor('rifle','rifleA');other.configure({...other.settings,sensitivity:.7});expect(report(other).changed).toBe(false);
  other.configure({...other.settings,targetSize:2});expect(report(other).changed).toBe(true);
 });
 it('keeps the gun of the task in hand and in the record',()=>{
  const sim=simFor('rifle','rifleA');sim.switchWeapon('operator');expect(sim.weaponId).toBe('rifleA');expect(sim.snapshot().weapon).toBe('rifleA');
 });
});

describe('the tasks against a bot',()=>{
 it('play ten rounds and count what happened in them',()=>{
  for(const [task,gun] of [['sidearm','classic'],['close','spectre']] as [WeaponTaskId,GunId][]){
   const sim=simFor(task,gun);
   // Walks at the bot, weaving, and fires twice a second: enough to win some rounds and lose others.
   for(let i=0;i<120*600&&!sim.completed;i++){if(sim.targets[0].active)aim(sim,0);
    sim.step(STEP,{...emptyInput(),forward:1,strafe:i%288<144?1:-1,fire:i%30<3,firePresses:i%30===0?1:0});}
   const r=report(sim),rounds=r.rounds!;
   expect(sim.completed,task).toBe(true);expect(r).toMatchObject({task,weapon:gun,skill:'normal',completed:true,changed:false});
   expect(rounds.rounds,task).toBe(10);expect(rounds.wins,task).toBe(r.score);expect(rounds.distance,task).toBeGreaterThan(1);
   expect(rounds.openings,task).toBeGreaterThan(0);expect(rounds.openings,task).toBeLessThanOrEqual(10);expect(rounds.openingHits).toBeLessThanOrEqual(rounds.openings);
   expect(rounds.movingShots,task).toBeGreaterThan(0);expect(rounds.movingHits).toBeLessThanOrEqual(rounds.movingShots);
   if(rounds.wins<10)expect(rounds.hitsTaken,task).toBeGreaterThan(0);}
 },120_000);
});

describe('replays',()=>{
 it('of every task repeat exactly, swaps included',async()=>{
  for(const [task,gun] of [['sniper','operator'],['rifle','rifleA'],['sidearm','classic'],['close','bucky']] as [WeaponTaskId,GunId][]){
   const sim=simFor(task,gun),recorder=new ReplayRecorder(sim);
   for(let i=0;i<1200;i++){if(task==='sniper'&&i%300===200)sim.switchWeapon('knife');if(task==='sniper'&&i%300===260)sim.switchWeapon('operator');
    sim.step(STEP,{...emptyInput(),strafe:i%80<40?1:-1,fire:i%60<3,firePresses:i%60===0?1:0});}
   const replay=recorder.finish()!;expect(replay.header.initial.options).toEqual({weaponTask:{version:1,task,weapon:gun}});
   expect((await new ReplayPlayer(replay).verify()).passed,task).toBe(true);}
 },60_000);
 it('are no challenge for others',()=>expect(challengeFromSession(run('rifle','rifleA',10))).toBeNull());
});

describe('records',()=>{
 it('stay apart by task, gun and bot skill',()=>{
  const records=enter([run('sniper','operator',9),run('sniper','marshal',4),run('sidearm','classic',6),run('sidearm','classic',3,NOW,{skill:'expert'})]);
  expect(records.map(r=>[r.weapon,r.skill,r.best.score]).sort()).toEqual([['classic','expert',3],['classic','normal',6],['marshal',null,4],['operator',null,9]].sort());
  expect(sameTask(run('sniper','operator',1),run('sniper','marshal',1))).toBe(false);expect(sameTask(run('sniper','operator',1),run('sniper','operator',2))).toBe(true);
 });
 it('keep the best run, with ties decided by the second figure',()=>{
  const first=enterRun([],run('rifle','rifleA',20,1))!,below=enterRun(first.records,run('rifle','rifleA',15,2))!,best=enterRun(below.records,run('rifle','rifleA',30,3))!;
  expect([first.verdict,below.verdict,best.verdict]).toEqual(['first','below','best']);
  expect(best.before?.score).toBe(20);expect(best.records[0].best.score).toBe(30);expect(best.records[0].recent.map(r=>r.score)).toEqual([20,15,30]);
  expect(beats({score:5,tie:.4},{score:5,tie:.5})).toBe(true);expect(beats({score:5,tie:null},{score:5,tie:.5})).toBe(false);expect(beats({score:4,tie:.1},{score:5,tie:.5})).toBe(false);
 });
 it('take in no unfinished or changed run, and none twice',()=>{
  expect(enterRun([],run('rifle','rifleA',20,1,{completed:false}))).toMatchObject({records:[],verdict:'short'});
  expect(enterRun([],run('rifle','rifleA',20,1,{changed:true}))).toMatchObject({records:[],verdict:'changed'});
  const session=run('rifle','rifleA',20,1),once=enterRun([],session)!.records;expect(enterRun(once,session)!.records).toEqual(once);
  expect(enterRun([],{...session,weaponTask:undefined})).toBeNull();
 });
 it('survive saving, leave out what is damaged, and join from two browsers',()=>{
  const mine=enter([run('rifle','rifleA',20,1),run('sniper','operator',5,2)]),theirs=enter([run('rifle','rifleA',25,3)]);
  expect(parseTaskRecords(writeTaskRecords(mine))).toEqual(mine);
  for(const raw of [null,'{','3','{"records":3}',JSON.stringify({records:[{...mine[0],weapon:'rifleA'},{...mine[0],best:null},{...mine[0],skill:'x'},null]})])expect(parseTaskRecords(raw)).toEqual([]);
  const joined=joinTaskRecords(mine,theirs),rifle=joined.find(r=>r.task==='rifle')!;
  expect(joined).toHaveLength(2);expect(rifle.best.score).toBe(25);expect(rifle.recent.map(r=>r.score)).toEqual([20,25]);expect(joinTaskRecords(joined,theirs)).toEqual(joined);
 });
 it('from the account show at once',async()=>{
  const {useWeaponTasks}=await import('../training/weaponTasks/useWeaponTasks'),{applyEntries}=await import('../app/sync/entries');
  applyEntries({['store/'+WEAPON_TASKS_STORAGE_KEY]:writeTaskRecords(enter([run('rifle','rifleA',20)]))},()=>{});
  expect(useWeaponTasks.getState().records).toHaveLength(1);
 });
});

describe('the recommended task',()=>{
 const free=(weapon:WeaponId,at:number):SessionData=>{const s=new Simulation('precision','rifleA',DEFAULT_SETTINGS).snapshot();
  return {...s,id:`f${at}`,createdAt:at,weapon,summary:{...s.summary,shots:50}};};
 it('follows the guns the player uses, the one not measured for longest first',()=>{
  const history=[free('operator',5),free('rifleB',4),free('rifleB',3),free('rifleA',2)];
  expect(recommendTask([],[])).toBeNull();expect(recommendTask([free('odin',1)],[])).toBeNull();
  expect(recommendTask(history,[])).toEqual({task:'rifle',weapon:'rifleB'});
  expect(recommendTask(history,enter([run('rifle','rifleB',10)]))).toEqual({task:'sniper',weapon:'operator'});
  // The task's own sessions say nothing about the player's choice.
  expect(recommendTask([run('sidearm','classic',3)],[])).toBeNull();
 });
 it('joins today’s training once, right before the fights, and is done when played out',()=>{
  const plan=[{kind:'warmup',drill:'hs-core',skill:'headshot'},{kind:'focus',drill:'fs-core',skill:'firstShot'},{kind:'transfer',drill:'fs-adv',skill:'firstShot'}] as const;
  const made=composeDaily(plan,'firstShot',{},20,NOW,false,'rifle'),at=made.steps.findIndex(s=>s.kind==='weapon');
  expect(made.steps.filter(s=>s.kind==='weapon')).toEqual([{kind:'weapon',drill:taskStep('rifle'),done:false}]);expect(made.steps[at+1].kind).toBe('transfer');
  const state={minutes:20 as const,run:made,days:[]};expect(readDaily(JSON.parse(JSON.stringify(state))).run?.steps).toEqual(made.steps);
  expect(completeStep(state,run('rifle','rifleA',9),at)!.state.run!.steps[at].done).toBe(true);
  expect(completeStep(state,run('rifle','rifleA',9,NOW,{completed:false}),at)!.state.run!.steps[at].done).toBe(false);
  expect(completeStep(state,run('sniper','operator',9),at)).toBeNull();
 });
});

describe('a task in the app',()=>{
 const load=async()=>({...(await import('../app/store')),...(await import('../training/weaponTasks/useWeaponTasks'))});
 const mine={practiceMap:'site',targetCount:9,targetDistance:11,sensitivity:.42,fov:90} as const;
 it('borrows gun and settings, and gives both back',async()=>{
  const {useApp,useWeaponTasks}=await load(),app=()=>useApp.getState();
  app().updateSettings(mine);app().setWeapon('rifleB');app().startWeaponTask('sniper');
  expect(app()).toMatchObject({screen:'training',mode:'free',weapon:'operator',sessionOptions:{weaponTask:{version:1,task:'sniper',weapon:'operator'}}});
  expect(app().settings).toMatchObject({...taskSettings('sniper','normal'),sensitivity:.42});expect(JSON.parse(store.get(SETTINGS_KEY)!)).toMatchObject(mine);
  void app().finish(run('sniper','operator',7,Date.now()));
  expect(app()).toMatchObject({screen:'results',drill:null,weapon:'rifleB'});expect(app().settings).toMatchObject(mine);
  expect(useWeaponTasks.getState()).toMatchObject({last:{verdict:'first'},records:[{weapon:'operator',best:{score:7}}]});
  expect(parseTaskRecords(store.get(WEAPON_TASKS_STORAGE_KEY)!)).toHaveLength(1);
 });
 it('keeps a gun that fits, and one task after another still returns the player’s own',async()=>{
  const {useApp}=await load(),app=()=>useApp.getState();
  app().updateSettings(mine);app().setWeapon('rifleB');
  app().startWeaponTask('rifle');expect(app().weapon).toBe('rifleB');
  app().startDrill(taskStep('close'));expect(app().sessionOptions.weaponTask).toMatchObject({task:'close',weapon:'spectre'});
  app().startWeaponTask('sidearm',{weapon:'sheriff',skill:'expert'});expect(app()).toMatchObject({weapon:'sheriff',settings:{defenderSkill:'expert'}});
  app().menu();expect(app()).toMatchObject({weapon:'rifleB'});expect(app().settings).toMatchObject({...mine,defenderSkill:DEFAULT_SETTINGS.defenderSkill});
 });
 it('reads completely in English',async()=>{
  const locale=await import('../i18n/locale'),{useApp,useWeaponTasks}=await load();
  const [{WeaponTaskSetup},{WeaponTaskAdvice,WeaponTaskBrief,WeaponTaskHint,WeaponTaskOutcome},{trainingTitle,trainingDescription}]=await Promise.all([
   import('../ui/WeaponTaskPanel'),import('../ui/WeaponTaskOutcome'),import('../ui/trainingPresentation')]);
  await locale.setLocale('en');locale.clearMissingTranslations();
  let html='';const draw=(node:Parameters<typeof renderToStaticMarkup>[0])=>{
   Object.assign(useWeaponTasks.getInitialState(),useWeaponTasks.getState());Object.assign(useApp.getInitialState(),useApp.getState());html+=renderToStaticMarkup(node);};
  for(const {id,fallback} of WEAPON_TASKS){
   const {history}=useApp.getState();useApp.setState({history:[{...run(id,fallback,1),sessionOptions:{},weaponTask:undefined,summary:{...run(id,fallback,1).summary,shots:9}},...history]});
   draw(h(WeaponTaskSetup));useApp.getState().startWeaponTask(id,{weapon:fallback});draw(h(WeaponTaskBrief));
   for(const [i,patch] of [{completed:false},{changed:true},{},{score:1},{score:20}].entries()){
    const session=run(id,fallback,5,NOW+i,patch as Partial<WeaponTaskReport>);useWeaponTasks.getState().complete(session);draw(h(WeaponTaskOutcome,{session}));}
   draw(h(WeaponTaskBrief));draw(h(WeaponTaskSetup));
   const options={weaponTask:{version:1 as const,task:id,weapon:fallback}},settings=settingsFor(id);
   for(const text of [trainingTitle('free',settings,options),trainingDescription('free',settings,options)])draw(h('p',null,locale.translateText(text)));
   for(const createdAt of [NOW,NOW+30*DAY])draw(h(WeaponTaskAdvice,{session:{...run(id,fallback,1,createdAt),sessionOptions:{}}}));}
  for(const hint of ['return','rearm','unscope'] as const)draw(h(WeaponTaskHint,{live:{task:'sniper',score:0,hint,round:1,rounds:0}}));
  expect(locale.missingTranslations()).toEqual([]);expect(html.replace(/<[^>]*>/g,'')).not.toMatch(/[가-힣]/);
  expect(html).toContain('Weapon tasks');
 });
});
