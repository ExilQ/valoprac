import type {SimulationOptions} from '../training/platform/SessionOptions';
import { navigate,TAB_PATHS } from './navigation';
import {isHoldMap} from '../config/mapCourses';
import {holdDirection,holdMemory} from '../training/hold/holdTypes';
import {automaticGraphicsPatch} from '../config/graphicsPolicy';
import { create } from 'zustand';
import { loadSettingsForApplication, persistSettings, sanitizeSettings } from '../config/settings';
import type { Settings, Mode, WeaponId, GunId, SessionData } from '../engine/types';
import { isPrimary,isSidearm } from '../config/weapons';
import { loadHistory, saveSession } from '../storage/history';
import { coachAfterSave,judgeAfterSave } from '../training/coach/coachHook';
import { drillConditions } from '../training/coach/drillConditions';
import { useDaily } from '../training/daily/useDaily';
export type Screen='menu'|'training'|'results';
export interface GraphicsObservation {kind:string;renderer:string;reason:string;recommendLow:boolean;}
/**
 * 13.30: a coach drill borrows some settings and the weapon while it runs. `own` is what the player
 * had; it is what gets saved, and it comes back whichever way the training ends.
 */
export interface ActiveDrill {
  id:string;
  /** Step of today's training this drill is, or null when started on its own. */
  step:number|null;
  own:{settings:Partial<Settings>;mode:Mode;weapon:WeaponId;primaryWeapon:GunId;secondaryWeapon:GunId};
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
  history:SessionData[];result:SessionData|null;notice:string;activeTab:'training'|'coach'|'versus'|'maps'|'settings'|'history'|'weapons'|'aim'|'tools';
  updateSettings:(patch:Partial<Settings>)=>void;setMode:(mode:Mode)=>void;setWeapon:(weapon:WeaponId)=>void;
  setTab:(tab:AppState['activeTab'], fragment?: string)=>void;
  start:()=>void;
  startSession:(options:SimulationOptions,weapon?:WeaponId)=>void;
  finish:(session:SessionData,keepTraining?:boolean)=>Promise<void>;
  menu:()=>void;
  refreshHistory:()=>Promise<void>;
}
type Borrowing=Pick<AppState,'settings'|'drill'>;
/** The player's own settings, also while a coach drill has replaced some of them. */
export const ownSettings=({settings,drill}:Borrowing):Settings=>drill?{...settings,...drill.own.settings}:settings;
const persistOwn=(state:Borrowing)=>persistSettings(ownSettings(state));
/** State patch that ends a coach drill: everything it borrowed is as before. */
const released=(state:AppState):Partial<AppState>=>{
  if(!state.drill)return {};
  const {settings:_,...rest}=state.drill.own;
  return {settings:ownSettings(state),...rest,drill:null};
};
export const useApp=create<AppState>((set,get)=>({
  drill:null,stage:0,
  startDrill:(id,step=null)=>{
    const conditions=drillConditions(id);if(!conditions)return;
    get().startBorrowed({id,mode:conditions.mode,settings:conditions.settings,weapon:conditions.weapon,options:{coach:{version:1,drill:id}}},step);
  },
  startBorrowed:(run,step=null)=>{
    set(released(get()));
    const {settings,mode,weapon,primaryWeapon,secondaryWeapon,stage}=get();
    const own=Object.fromEntries(Object.keys(run.settings).map(key=>[key,settings[key as keyof Settings]])) as Partial<Settings>;
    // A drill needs a gun; without one of its own it keeps the player's, or the last primary when a knife is out.
    const gun=run.weapon??(weapon==='knife'?primaryWeapon:weapon);
    navigate('/training.html');
    set({drill:{id:run.id,step,own:{settings:own,mode,weapon,primaryWeapon,secondaryWeapon}},stage:stage+1,mode:run.mode,settings:sanitizeSettings({...settings,...run.settings}),
      screen:'training',sessionOptions:structuredClone(run.options),seedPinned:false,locked:false,paused:true,result:null,notice:''});
    get().setWeapon(gun);
  },
  graphics:null,graphicsDismissed:false,reportGraphics:graphics=>{set({graphics});const settings={...get().settings,...automaticGraphicsPatch(get().settings,graphics.recommendLow,graphics.kind)};
    persistOwn({settings,drill:get().drill});set({settings});},
  screen:'menu',mode:'free',weapon:'rifleA',primaryWeapon:'rifleA',secondaryWeapon:'classic',settings:loadSettingsForApplication(),sessionOptions:{},seedPinned:false,locked:false,paused:true,history:[],result:null,
    notice:'',activeTab:'training',
  updateSettings:patch=>{const settings=sanitizeSettings({...get().settings,...patch});Object.assign(settings,automaticGraphicsPatch(settings,get().graphics?.recommendLow??false,
    get().graphics?.kind));const saved=persistOwn({settings,drill:get().drill});set({settings,...(!saved?{notice:'설정을 저장할 수 없습니다. 브라우저 저장 공간을 확인하세요.'}:{})});},
  // Every other way into a training picks its mode first, so a drill's conditions never leak into it.
  setMode:mode=>set(state=>({...released(state),mode})),setWeapon:weapon=>set(state=>({weapon,primaryWeapon:isPrimary(weapon)?weapon:state.primaryWeapon,secondaryWeapon:isSidearm(weapon)?weapon:state.secondaryWeapon})),
    setTab:(activeTab,fragment)=>{navigate(TAB_PATHS[activeTab]+(fragment?'#'+encodeURIComponent(fragment):''));set({activeTab,screen:'menu',locked:false,paused:true,seedPinned:false});},
  start:()=>{navigate('/training.html');const {mode,settings,history}=get();
    // 13.23: hold practice starts from what worked against this player in the saved rounds; 13.25: and from one set side.
    set({screen:'training',paused:true,result:null,notice:'',sessionOptions:mode==='free'&&isHoldMap(settings.practiceMap)?{hold:holdMemory(history,holdDirection(settings.holdSide))}:{}});},
  startSession:(options,weapon)=>{set(released(get()));const scenario=options.scenario;
    const patch:Partial<Settings>=scenario?{practiceMap:scenario.template,seed:scenario.seed,targetCount:scenario.bots.length,defenderSkill:scenario.rules.difficulty,
      combatMode:scenario.rules.combatMode,defenderWeapon:'mixed',exposureLimit:scenario.rules.exposureLimit,infiniteReserve:scenario.rules.infiniteReserve,autoReload:scenario.rules.autoReload,
        analysisWall:false,drill:'none'}:options.exercise?{practiceMap:'range',duration:60,targetCount:1,analysisWall:false,drill:'none'}:{};
    get().updateSettings(patch);
    navigate('/training.html');
    set({screen:'training',mode:'free',weapon:scenario?.player.weapon??weapon??get().weapon,sessionOptions:structuredClone(options),paused:true,locked:false,result:null,notice:''});},
  finish:async(session,keepTraining=false)=>{
    const {drill,history}=get(),daily=drill?.step!=null?useDaily.getState().complete(session,drill.step):null;
    // The goal is judged against the estimates from before this session, so it comes before the coach learns it.
    if(drill)void judgeAfterSave(session,history,daily?.context);
    void coachAfterSave(session,history);
    if(daily?.next!=null)get().startDrill(daily.next.drill,daily.next.step);
    else{if(!keepTraining)navigate('/results.html');
      set({...released(get()),screen:keepTraining?'training':'results',result:session,locked:false,paused:true});}
    // 13.26: a linked Google account also gets the replay. Its own module, so the menu does not load it.
    if(session.replay)void import('./replayAccount').then(m=>m.autoSaveReplay(session)).catch(()=>{});
    try{await saveSession(session);
    await get().refreshHistory();}catch{set({notice:'이번 결과를 저장하지 못했습니다. 현재 결과는 화면에서 확인할 수 있습니다.'});}},
  menu:()=>{navigate('/');set({screen:'menu',activeTab:'training',locked:false,paused:true,sessionOptions:{},seedPinned:false});},
  refreshHistory:async()=>{try{set({history:await loadHistory()});}catch{set({notice:'훈련 기록을 불러오지 못했습니다. 브라우저의 로컬 저장 허용을 확인하세요.'});}}
}));
// Leaving the stage by any route (menu, another page, the browser's Back) ends the drill.
useApp.subscribe(state=>{if(state.drill&&state.screen!=='training')useApp.setState(released(state));});
