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
import { coachAfterSave } from '../training/coach/coachHook';
export type Screen='menu'|'training'|'results';
export interface GraphicsObservation {kind:string;renderer:string;reason:string;recommendLow:boolean;}
type BorrowedSettings=Partial<Record<keyof Settings,{own:unknown;used:unknown}>>;
/** `settings` with the player's own values back in place of the borrowed ones. A setting changed during the session stays. */
export function ownSettings(settings:Settings,borrowed:BorrowedSettings):Settings{
  const own=Object.entries(borrowed).filter(([key,value])=>settings[key as keyof Settings]===value.used).map(([key,value])=>[key,value.own]);
  return own.length?{...settings,...Object.fromEntries(own)}:settings;
}
interface AppState {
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
  history:SessionData[];result:SessionData|null;notice:string;activeTab:'training'|'versus'|'maps'|'settings'|'history'|'weapons'|'aim'|'tools';
  /** Settings a one-minute task, scenario or challenge changed for its own session: the player's value and the borrowed one. */
  borrowed:BorrowedSettings;
  /** Changes settings for one session. Saved settings keep the player's values, which return with the menu. */
  borrowSettings:(patch:Partial<Settings>)=>void;
  updateSettings:(patch:Partial<Settings>)=>void;setMode:(mode:Mode)=>void;setWeapon:(weapon:WeaponId)=>void;
  setTab:(tab:AppState['activeTab'], fragment?: string)=>void;
  start:()=>void;
  startSession:(options:SimulationOptions,weapon?:WeaponId)=>void;
  finish:(session:SessionData,keepTraining?:boolean)=>Promise<void>;
  menu:()=>void;
  refreshHistory:()=>Promise<void>;
}
export const useApp=create<AppState>((set,get)=>({
  graphics:null,graphicsDismissed:false,reportGraphics:graphics=>{set({graphics});const settings={...get().settings,...automaticGraphicsPatch(get().settings,graphics.recommendLow,graphics.kind)};
    persistSettings(ownSettings(settings,get().borrowed));set({settings});},
  screen:'menu',mode:'free',weapon:'rifleA',primaryWeapon:'rifleA',secondaryWeapon:'classic',settings:loadSettingsForApplication(),sessionOptions:{},seedPinned:false,locked:false,paused:true,history:[],result:null,
    notice:'',activeTab:'training',
  updateSettings:patch=>{const settings=sanitizeSettings({...get().settings,...patch});Object.assign(settings,automaticGraphicsPatch(settings,get().graphics?.recommendLow??false,
    get().graphics?.kind));const saved=persistSettings(ownSettings(settings,get().borrowed));set({settings,...(!saved?{notice:'설정을 저장할 수 없습니다. 브라우저 저장 공간을 확인하세요.'}:{})});},
  borrowed:{},borrowSettings:patch=>{
    const {settings:before,borrowed}=get(),after=sanitizeSettings({...before,...patch}),next:BorrowedSettings={...borrowed};
    for(const key of Object.keys(patch) as (keyof Settings)[]){const loan=borrowed[key];
      if(before[key]!==after[key]||loan)next[key]={own:loan&&loan.used===before[key]?loan.own:before[key],used:after[key]};}
    set({borrowed:next});get().updateSettings(patch);},
  setMode:mode=>set({mode}),setWeapon:weapon=>set(state=>({weapon,primaryWeapon:isPrimary(weapon)?weapon:state.primaryWeapon,secondaryWeapon:isSidearm(weapon)?weapon:state.secondaryWeapon})),
    setTab:(activeTab,fragment)=>{navigate(TAB_PATHS[activeTab]+(fragment?'#'+encodeURIComponent(fragment):''));set({activeTab,screen:'menu',locked:false,paused:true,seedPinned:false});},
  start:()=>{navigate('/training.html');const {mode,settings,history}=get();
    // 13.23: hold practice starts from what worked against this player in the saved rounds; 13.25: and from one set side.
    set({screen:'training',paused:true,result:null,notice:'',sessionOptions:mode==='free'&&isHoldMap(settings.practiceMap)?{hold:holdMemory(history,holdDirection(settings.holdSide))}:{}});},
  startSession:(options,weapon)=>{const scenario=options.scenario;
    const patch:Partial<Settings>=scenario?{practiceMap:scenario.template,seed:scenario.seed,targetCount:scenario.bots.length,defenderSkill:scenario.rules.difficulty,
      combatMode:scenario.rules.combatMode,defenderWeapon:'mixed',exposureLimit:scenario.rules.exposureLimit,infiniteReserve:scenario.rules.infiniteReserve,autoReload:scenario.rules.autoReload,
        analysisWall:false,drill:'none'}:options.exercise?{practiceMap:'range',duration:60,targetCount:1,analysisWall:false,drill:'none'}:{};
    get().borrowSettings(patch);
    // The weapon also takes its slot, so keys 1 and 2 return to it and not to an earlier choice.
    get().setWeapon(scenario?.player.weapon??weapon??get().weapon);
    navigate('/training.html');
    set({screen:'training',mode:'free',sessionOptions:structuredClone(options),paused:true,locked:false,result:null,notice:''});},
  finish:async(session,keepTraining=false)=>{if(!keepTraining)navigate('/results.html');
    set({screen:keepTraining?'training':'results',result:session,locked:false,paused:true});
    void coachAfterSave(session,get().history);
    // 13.26: a linked Google account also gets the replay. Its own module, so the menu does not load it.
    if(session.replay)void import('./replayAccount').then(m=>m.autoSaveReplay(session)).catch(()=>{});
    try{await saveSession(session);
    await get().refreshHistory();}catch{set({notice:'이번 결과를 저장하지 못했습니다. 현재 결과는 화면에서 확인할 수 있습니다.'});}},
  menu:()=>{navigate('/');set({screen:'menu',activeTab:'training',locked:false,paused:true,sessionOptions:{},seedPinned:false});},
  refreshHistory:async()=>{try{set({history:await loadHistory()});}catch{set({notice:'훈련 기록을 불러오지 못했습니다. 브라우저의 로컬 저장 허용을 확인하세요.'});}}
}));
// Back in the menu, a finished or abandoned task gives the player's own settings back. The results page keeps
// them borrowed, because a challenge starts again from there.
useApp.subscribe((state,previous)=>{
  if(state.screen!=='menu'||previous.screen==='menu'||!Object.keys(state.borrowed).length)return;
  const settings=ownSettings(state.settings,state.borrowed);persistSettings(settings);useApp.setState({settings,borrowed:{}});
});
