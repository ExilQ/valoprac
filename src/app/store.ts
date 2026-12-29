import type {SimulationOptions} from '../training/platform/SessionOptions';
import { navigate,TAB_PATHS } from './navigation';
import {isDuelMap,isHoldMap} from '../config/mapCourses';
import {useAdaptive} from '../training/adaptive/useAdaptive';
import {activeVersusLink} from '../versus/active';
import {smokeSettings,smokeTraining,type SmokeBots,type SmokeTask} from '../training/smoke/smokeTypes';
import {siteSettings,siteTraining,type SiteTask} from '../training/site/siteTypes';
import {deathmatchSettings,deathmatchTraining,type DeathmatchBots,type DeathmatchMinutes} from '../training/deathmatch/deathmatchTypes';
import {clutchSettings,clutchTraining,type ClutchBots} from '../training/clutch/clutchTypes';
import {holdOptions} from '../training/hold/holdTypes';
import {LISTEN_DRILL,LISTEN_SETTINGS} from '../training/listen/listenTypes';
import {automaticGraphicsPatch} from '../config/graphicsPolicy';
import { create } from 'zustand';
import { loadSettingsForApplication, persistSettings, sanitizeSettings, upgradeEliminationRule } from '../config/settings';
import type { Settings, Mode, WeaponId, GunId, SessionData } from '../engine/types';
import { isPrimary,isSidearm } from '../config/weapons';
import { loadHistory, saveSession, withSession } from '../storage/history';
import {keepStorage,nearlyFull,NEARLY_FULL_NOTICE} from '../storage/persist';
import {challengeSettings,challengeTask} from '../ranking/challenge';
import {CHALLENGE_DRILL,useRanking} from '../ranking/useRanking';
import { coachAfterSave,judgeAfterSave } from '../training/coach/coachHook';
import { drillConditions } from '../training/coach/drillConditions';
import { matchAllows } from '../versus/active';
import { useDaily } from '../training/daily/useDaily';
import { partSettings,TEST_CONDITIONS,TEST_WEAPON,testPart } from '../training/skillTest/conditions';
import { useSkillTest } from '../training/skillTest/useSkillTest';
import { gunFor,taskOfStep,taskSettings,WEAPON_TASK_VERSION,type BotSkill,type WeaponTaskId } from '../training/weaponTasks/conditions';
import { gunsUsed } from '../training/weaponTasks/records';
import { useWeaponTasks } from '../training/weaponTasks/useWeaponTasks';
export type Screen='menu'|'training'|'results';
export interface GraphicsObservation {kind:string;renderer:string;reason:string;recommendLow:boolean;}
/**
 * 13.35: a coach drill runs under its own conditions. Its settings are borrowed like those of any other task;
 * `own` is the mode and the weapons the player had, which come back whichever way the training ends.
 */
export interface ActiveDrill {
  id:string;
  /** Step of today's training this drill is, or null when started on its own. */
  step:number|null;
  own:{mode:Mode;weapon:WeaponId;primaryWeapon:GunId;secondaryWeapon:GunId};
}
type BorrowedSettings=Partial<Record<keyof Settings,{own:unknown;used:unknown}>>;
/** `settings` with the player's own values back in place of the borrowed ones. A setting changed during the session stays. */
export function ownSettings(settings:Settings,borrowed:BorrowedSettings):Settings{
  const own=Object.entries(borrowed).filter(([key,value])=>settings[key as keyof Settings]===value.used).map(([key,value])=>[key,value.own]);
  return own.length?{...settings,...Object.fromEntries(own)}:settings;
}
/** A training with its own conditions. Without a weapon it keeps the player's gun. */
export interface BorrowedRun {id:string;mode:Mode;settings:Partial<Settings>;weapon?:WeaponId;options:SimulationOptions}
interface AppState {
  drill:ActiveDrill|null;
  /** Counts drill starts: each opens a fresh training stage. */
  stage:number;
  startDrill:(id:string,step?:number|null)=>void;
  /** Starts a training under borrowed conditions; what they replace comes back when it ends. */
  startBorrowed:(run:BorrowedRun,step?:number|null)=>void;
  /** 13.40: opens the next part of the skill test, or a new test. */
  startSkillTest:(fresh?:boolean)=>void;
  /** Starts a weapon task. Without a gun or a bot skill it takes the player's own; a gun that does not fit is replaced for the task. */
  startWeaponTask:(task:WeaponTaskId,choice?:{weapon?:GunId;skill?:BotSkill},step?:number|null)=>void;
  /** 13.48 plays the challenge that useRanking holds: the day's own conditions, without a choice. */
  startChallenge:()=>void;
  graphics:GraphicsObservation|null;graphicsDismissed:boolean;reportGraphics:(observation:GraphicsObservation)=>void;
  screen:Screen;
  mode:Mode;
  weapon:WeaponId;
  primaryWeapon:GunId;
  /** Slot-2 sidearm that number key 2 returns to (Classic by default). */
  secondaryWeapon:GunId;
  settings:Settings;
  sessionOptions:SimulationOptions;
  /** 13.13: a challenge replays its sender's seed, so the next training keeps settings.seed. */
  seedPinned:boolean;
  locked:boolean;
  paused:boolean;
  /** Whether `history` is what this browser holds yet. */
  records:'loading'|'ready'|'failed';
  history:SessionData[];result:SessionData|null;notice:string;activeTab:'training'|'coach'|'versus'|'maps'|'settings'|'history'|'weapons'|'aim'|'tools';
  /** Settings a one-minute task, scenario or challenge changed for its own session: the player's value and the borrowed one. */
  borrowed:BorrowedSettings;
  /** Changes settings for one session. Saved settings keep the player's values, which return with the menu. */
  borrowSettings:(patch:Partial<Settings>)=>void;
  updateSettings:(patch:Partial<Settings>)=>void;setMode:(mode:Mode)=>void;setWeapon:(weapon:WeaponId)=>void;
  setTab:(tab:AppState['activeTab'], fragment?: string)=>void;
  start:()=>void;
  startSession:(options:SimulationOptions,weapon?:WeaponId)=>void;
  /** 13.45 clutch rounds on a map against so many bots, at the skill chosen in the settings. */
  startClutch:(map:Settings['practiceMap'],bots:ClutchBots)=>void;
  /** 13.46 site defence or retake on a map against so many bots, at the skill chosen in the settings. */
  startSite:(map:Settings['practiceMap'],task:SiteTask,bots:number)=>void;
  /** 13.47 smoke and flash: one of the three trainings on a map against so many bots, at the skill chosen in the settings. */
  startSmoke:(map:Settings['practiceMap'],task:SmokeTask,bots:SmokeBots)=>void;
  /** Deathmatch on a map against so many bots for so many minutes, at the skill chosen in the settings. */
  startDeathmatch:(map:Settings['practiceMap'],bots:DeathmatchBots,minutes:DeathmatchMinutes)=>void;
  /** `interrupted` (13.60): the training was cut short (a quick match took the screen); it is saved, but no plan step, test part or challenge counts it. */
  finish:(session:SessionData,keepTraining?:boolean,interrupted?:boolean)=>Promise<void>;
  menu:()=>void;
  refreshHistory:()=>Promise<void>;
}
/** State patch that gives every borrowed setting back. */
const returned=(state:AppState):Partial<AppState>=>({settings:ownSettings(state.settings,state.borrowed),borrowed:{}});
/** State patch that ends a coach drill: everything it borrowed is as before. */
const released=(state:AppState):Partial<AppState>=>state.drill?{...returned(state),...state.drill.own,drill:null}:{};
export const useApp=create<AppState>((set,get)=>({
  drill:null,stage:0,
  startDrill:(id,step=null)=>{
    const task=taskOfStep(id);if(task){get().startWeaponTask(task,{},step);return;}
    if(id===LISTEN_DRILL){get().startBorrowed({id,mode:'free',settings:LISTEN_SETTINGS,options:{listen:{version:1}}},step);return;}
    const conditions=drillConditions(id);if(!conditions)return;
    get().startBorrowed({id,mode:conditions.mode,settings:conditions.settings,weapon:conditions.weapon,options:{coach:{version:1,drill:id}}},step);
  },
  startSkillTest:(fresh=false)=>{
    const skill=useSkillTest.getState().open(fresh),part=testPart(skill)!;
    get().startBorrowed({id:`test:${skill}`,mode:part.mode,settings:partSettings(part),weapon:TEST_WEAPON,options:{skillTest:{version:TEST_CONDITIONS,part:skill}}});
  },
  startChallenge:()=>{
    const {run}=useRanking.getState(),task=run&&challengeTask(run.task);if(!run||!task)return;
    get().startBorrowed({id:CHALLENGE_DRILL,mode:'free',weapon:task.weapon,settings:challengeSettings(task,run.seed),options:task.options});
    set({seedPinned:true});
  },
  startWeaponTask:(task,{weapon:chosen,skill}={},step=null)=>{
    // From the player's own gun and settings, not from what the training before this one borrowed.
    set({...returned(get()),...released(get())});
    const {weapon,primaryWeapon,secondaryWeapon,history,settings}=get();
    const gun=gunFor(task,...(chosen?[chosen]:[]),weapon,primaryWeapon,secondaryWeapon,...gunsUsed(history));
    get().startBorrowed({id:`weapon-task:${task}`,mode:'free',weapon:gun,settings:taskSettings(task,skill??settings.defenderSkill),
      options:{weaponTask:{version:WEAPON_TASK_VERSION,task,weapon:gun}}},step);
  },
  startBorrowed:(run,step=null)=>{
    // Also what a challenge still holds on the results page: a drill starts from the player's own settings.
    set({...returned(get()),...released(get())});
    const {mode,weapon,primaryWeapon,secondaryWeapon,stage}=get();
    // A drill needs a gun; without one of its own it keeps the player's, or the last primary when a knife is out.
    const gun=run.weapon??(weapon==='knife'?primaryWeapon:weapon);
    get().borrowSettings(run.settings);
    navigate('/training.html');
    set({drill:{id:run.id,step,own:{mode,weapon,primaryWeapon,secondaryWeapon}},stage:stage+1,mode:run.mode,
      screen:'training',sessionOptions:structuredClone(run.options),seedPinned:false,locked:false,paused:true,result:null,notice:''});
    get().setWeapon(gun);
  },
  graphics:null,graphicsDismissed:false,reportGraphics:graphics=>{set({graphics});const settings={...get().settings,...automaticGraphicsPatch(get().settings,graphics.recommendLow,graphics.kind)};
    persistSettings(ownSettings(settings,get().borrowed));set({settings});},
  screen:'menu',mode:'free',weapon:'rifleA',primaryWeapon:'rifleA',secondaryWeapon:'classic',settings:loadSettingsForApplication(),sessionOptions:{},seedPinned:false,locked:false,paused:true,records:'loading',history:[],result:null,
    notice:'',activeTab:'training',
  updateSettings:patch=>{const settings=sanitizeSettings({...get().settings,...patch});Object.assign(settings,automaticGraphicsPatch(settings,get().graphics?.recommendLow??false,
    get().graphics?.kind));const saved=persistSettings(ownSettings(settings,get().borrowed));set({settings,...(!saved?{notice:'설정을 저장할 수 없습니다. 브라우저 저장 공간을 확인하세요.'}:{})});},
  borrowed:{},borrowSettings:patch=>{
    const {settings:before,borrowed}=get(),after=sanitizeSettings({...before,...patch}),next:BorrowedSettings={...borrowed};
    for(const key of Object.keys(patch) as (keyof Settings)[]){const loan=borrowed[key];
      if(before[key]!==after[key]||loan)next[key]={own:loan&&loan.used===before[key]?loan.own:before[key],used:after[key]};}
    set({borrowed:next});get().updateSettings(patch);},
  // Every other way into a training picks its mode first, so a drill's conditions never leak into it.
  setMode:mode=>set(state=>({...released(state),mode})),
  // A running 1:1 match keeps to its weapon rules.
  setWeapon:weapon=>matchAllows(weapon)&&set(state=>({weapon,primaryWeapon:isPrimary(weapon)?weapon:state.primaryWeapon,secondaryWeapon:isSidearm(weapon)?weapon:state.secondaryWeapon})),
    setTab:(activeTab,fragment)=>{navigate(TAB_PATHS[activeTab]+(fragment?'#'+encodeURIComponent(fragment):''));set({activeTab,screen:'menu',locked:false,paused:true,seedPinned:false});},
  start:()=>{navigate('/training.html');const {mode,settings,history,seedPinned}=get();
    // 13.42: a challenge keeps the bot its sender met.
    const adaptive=mode==='free'&&isDuelMap(settings.practiceMap)&&settings.defenderAuto&&settings.combatMode==='gunfight'&&!seedPinned&&!activeVersusLink(settings.practiceMap);
    // 13.23: hold practice starts from what worked against this player in the saved rounds; 13.25: and from one set side.
    set({screen:'training',paused:true,result:null,notice:'',sessionOptions:mode==='free'&&isHoldMap(settings.practiceMap)?{hold:holdOptions(history,settings)}
      :adaptive?{adaptive:useAdaptive.getState().options('duel',settings.defenderSkill)}:{}});},
  startSession:(options,weapon)=>{set(released(get()));const scenario=options.scenario;
    const patch:Partial<Settings>=scenario?{practiceMap:scenario.template,seed:scenario.seed,targetCount:scenario.bots.length,defenderSkill:scenario.rules.difficulty,
      combatMode:scenario.rules.combatMode,defenderWeapon:'mixed',exposureLimit:scenario.rules.exposureLimit,infiniteReserve:scenario.rules.infiniteReserve,autoReload:scenario.rules.autoReload,
        analysisWall:false,drill:'none'}:options.exercise?{practiceMap:'range',duration:60,targetCount:1,analysisWall:false,drill:'none'}:options.listen?LISTEN_SETTINGS:{};
    get().borrowSettings(patch);
    // The weapon also takes its slot, so keys 1 and 2 return to it and not to an earlier choice.
    get().setWeapon(scenario?.player.weapon??weapon??get().weapon);
    navigate('/training.html');
    set({screen:'training',mode:'free',sessionOptions:structuredClone(options),paused:true,locked:false,result:null,notice:''});},
  startClutch:(map,bots)=>{
    set(released(get()));get().borrowSettings(clutchSettings(map));
    const {defenderAuto,defenderSkill}=get().settings;
    get().startSession({clutch:{version:1,bots},...(defenderAuto?{adaptive:useAdaptive.getState().options(clutchTraining(bots),defenderSkill)}:{})});},
  startSite:(map,task,bots)=>{
    set(released(get()));get().borrowSettings(siteSettings(map));
    const {defenderAuto,defenderSkill}=get().settings;
    get().startSession({site:{version:1,task,bots},...(defenderAuto?{adaptive:useAdaptive.getState().options(siteTraining(task,bots),defenderSkill)}:{})});},
  startSmoke:(map,task,bots)=>{
    set(released(get()));get().borrowSettings(smokeSettings(map));
    const {defenderAuto,defenderSkill}=get().settings;
    get().startSession({smoke:{version:1,task,bots},...(defenderAuto?{adaptive:useAdaptive.getState().options(smokeTraining(task,bots),defenderSkill)}:{})});},
  startDeathmatch:(map,bots,minutes)=>{
    set(released(get()));get().borrowSettings(deathmatchSettings(map));
    const {defenderAuto,defenderSkill}=get().settings;
    get().startSession({deathmatch:{version:1,bots,minutes},...(defenderAuto?{adaptive:useAdaptive.getState().options(deathmatchTraining(bots),defenderSkill)}:{})});},
  finish:async(session,keepTraining=false,interrupted=false)=>{
    const {drill,history}=get(),daily=!interrupted&&drill?.step!=null?useDaily.getState().complete(session,drill.step):null;
    // The goal is judged against the estimates from before this session, so it comes before the coach learns it.
    if(drill&&!interrupted)void judgeAfterSave(session,history,daily?.context);
    void coachAfterSave(session,history);
    if(!interrupted){
      if(drill?.id===CHALLENGE_DRILL)useRanking.getState().complete(session);
      if(session.weaponTask)useWeaponTasks.getState().complete(session);
      useAdaptive.getState().complete(session);}
    const test=!interrupted&&session.sessionOptions?.skillTest?useSkillTest.getState().complete(session):null;
    if(test?.next)get().startSkillTest();
    else if(daily?.next!=null)get().startDrill(daily.next.drill,daily.next.step);
    else{if(!keepTraining)navigate('/results.html');
      // An exercise shows its result on the stage and can start again there, so its conditions stay until the player leaves.
      set({...(keepTraining?{}:released(get())),screen:keepTraining?'training':'results',result:session,locked:false,paused:true});}
    // 13.26: a linked Google account also gets the replay. Its own module, so the menu does not load it.
    if(session.replay)void import('./replayAccount').then(m=>m.autoSaveReplay(session)).catch(()=>{});
    try{await saveSession(session);
    // 13.67: the saved result joins the list in memory; the whole history is read only when it was never loaded.
    if(get().records==='ready')set({history:withSession(get().history,session)});else await get().refreshHistory();
    // 13.55: ask once to keep the records from being cleared, and warn before the space runs out.
    void keepStorage();if(await nearlyFull())set({notice:NEARLY_FULL_NOTICE});}catch{set({notice:'이번 결과를 저장하지 못했습니다. 현재 결과는 화면에서 확인할 수 있습니다.'});}},
  menu:()=>{navigate('/');set({screen:'menu',activeTab:'training',locked:false,paused:true,sessionOptions:{},seedPinned:false});},
  refreshHistory:async()=>{try{set({history:await loadHistory(),records:'ready'});}catch{set({records:'failed',notice:'훈련 기록을 불러오지 못했습니다. 브라우저의 로컬 저장 허용을 확인하세요.'});}}
}));
// The first play of a skill test part is what counts as starting it, not reading its briefing.
useApp.subscribe((state,previous)=>{if(state.locked&&!previous.locked&&state.screen==='training'&&state.sessionOptions.skillTest)useSkillTest.getState().begin();});
// Leaving the stage by any route (menu, another page, the browser's Back) ends the drill.
useApp.subscribe(state=>{if(state.drill&&state.screen!=='training')useApp.setState(released(state));});
// 13.55: headshot-only lasts for the training it was chosen for. A drill that borrows the rule keeps it on the results
// page (a challenge starts again from there), but what it gives back is damage mode too.
useApp.subscribe((state,previous)=>{
  if(previous.screen!=='training'||state.screen==='training')return;
  const {settings,borrowed}=useApp.getState(),loan=borrowed.eliminationRule;
  if(loan?.own==='head')useApp.setState({borrowed:{...borrowed,eliminationRule:{...loan,own:'damage'}}});
  if(settings.eliminationRule==='head'&&loan?.used!=='head')useApp.setState({settings:upgradeEliminationRule(settings)});
  const now=useApp.getState();if(now.settings!==settings||now.borrowed!==borrowed)persistSettings(ownSettings(now.settings,now.borrowed));
});
// Back in the menu, a finished or abandoned task gives the player's own settings back. The results page keeps
// them borrowed, because a challenge starts again from there.
useApp.subscribe((state,previous)=>{
  if(state.screen!=='menu'||previous.screen==='menu'||!Object.keys(state.borrowed).length)return;
  const settings=ownSettings(state.settings,state.borrowed);persistSettings(settings);useApp.setState({settings,borrowed:{}});
});
