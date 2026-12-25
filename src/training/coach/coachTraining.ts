import type {UiAction} from '@valoprac/ai';
import type {Mode,Settings,WeaponId} from '../../engine/types';
import {trainingChoice} from '../../app/trainingNavigation';
import {isHoldMap} from '../../config/mapCourses';
import {ALL_WEAPONS} from '../../config/weapons';
import {drillConditions} from './drillConditions';

/** 13.48: a practice the assistant asked for, as a training this site has. */
export type CoachStart=Extract<UiAction,{type:'startDrill'|'startMode'}>;
export interface CoachTraining {mode:Mode;settings:Partial<Settings>;weapon:WeaponId|null;/** What differs from what was asked, in Korean. */notes:string[]}
type Condition='duration'|'targetCount'|'targetDistance'|'targetSpeed'|'behavior';
const CONDITION_NAMES:Record<Condition,string>={duration:'시간',targetCount:'표적 수',targetDistance:'거리',targetSpeed:'속도',behavior:'움직임'};
const CONDITIONS=Object.keys(CONDITION_NAMES) as Condition[];
/** The timed precision training has five still targets at fixed spots; everything else about targets is set on the free range. */
const RANGE:Pick<Settings,Exclude<Condition,'duration'>>={targetCount:5,targetDistance:20,targetSpeed:1,behavior:'stationary'};

export const spokenTime=(seconds:number)=>[seconds>=60?`${Math.floor(seconds/60)}분`:'',seconds%60?`${seconds%60}초`:''].filter(Boolean).join(' ');

const given=(wanted:CoachStart['settings'],keys:readonly Condition[])=>Object.fromEntries(keys.filter(k=>wanted[k]!==undefined).map(k=>[k,wanted[k]])) as Partial<Settings>;
const gun=(id:string|undefined)=>id&&Object.hasOwn(ALL_WEAPONS,id)?id as WeaponId:null;

/** A drill of the coach under its own conditions, with what the player asked for on top. */
export function coachDrill(action:Extract<CoachStart,{type:'startDrill'}>):CoachTraining|null{
  const own=drillConditions(action.drillId),wanted=action.settings;if(!own)return null;
  const said=CONDITIONS.filter(k=>wanted[k]!==undefined&&wanted[k]!==own.drill.settings[k]);
  return{mode:own.mode,settings:{...own.settings,...given(wanted,own.mode==='free'?said.filter(k=>k==='duration'):said)},weapon:gun(wanted.weapon)??own.weapon??null,notes:[]};
}

export function coachTraining(action:Extract<CoachStart,{type:'startMode'}>,current:Pick<Settings,'behavior'>):CoachTraining{
  const wanted=action.settings,said=CONDITIONS.filter(k=>wanted[k]!==undefined);
  const map=String(wanted.practiceMap??'range'),notes:string[]=[];
  let mode:Mode=action.mode,settings:Partial<Settings>,used:Condition[];
  const range=mode==='precision'&&(!!wanted.behavior&&wanted.behavior!=='stationary'||said.some(k=>k!=='duration'&&k!=='behavior'));
  if(range){
    mode='free';used=['targetCount','targetDistance','targetSpeed','behavior'];
    settings={...trainingChoice('free').settings,...RANGE,eliminationRule:'head',...given(wanted,used)};
    // A speed was asked for: something has to move.
    if(wanted.targetSpeed!==undefined&&settings.behavior==='stationary')settings.behavior='strafe';
    notes.push('표적 조건을 바꿀 수 있는 자유 훈련장에서 열어요.');
  }else if(mode==='precision'||mode==='tracking'){
    used=mode==='tracking'?['duration','behavior']:['duration'];
    settings={...trainingChoice('timed').settings,...given(wanted,used)};
    // A tracking target has to move.
    if(mode==='tracking'&&(settings.behavior??current.behavior)==='stationary')settings.behavior='random';
  }else if(mode==='spray'||mode==='braking'){
    used=['duration'];settings={...trainingChoice(mode).settings,...given(wanted,used)};
  }else if(map==='bunny'||map==='wallbang'){
    used=map==='wallbang'?['targetCount']:[];settings={...trainingChoice(map).settings,...given(wanted,used)};
  }else if(map.startsWith('hold')){
    used=[];settings={...trainingChoice('hold').settings,...(isHoldMap(map)?{practiceMap:map as Settings['practiceMap']}:{})};
  }else if(map!=='range'){
    used=['targetCount','duration'];settings={...trainingChoice('tactical').settings,peekingTimed:wanted.duration!==undefined,...given(wanted,used)};
  }else{
    used=['targetCount','targetDistance','targetSpeed','behavior'];settings={...trainingChoice('free').settings,...given(wanted,used)};
  }
  const fixed=said.filter(k=>k!=='duration'&&!used.includes(k)&&!(map.startsWith('hold')&&k==='targetCount'&&wanted.targetCount===1));
  if(fixed.length)notes.push(`이 훈련은 ${fixed.map(k=>CONDITION_NAMES[k]).join('·')} 조건이 정해져 있어 그대로 시작해요.`);
  if(wanted.duration!==undefined&&!used.includes('duration'))notes.push(`시간 제한이 없는 훈련이라 ${spokenTime(wanted.duration)}${wanted.duration%60?'가':'이'} 지나도 끝나지 않아요. Esc를 눌러 끝내세요.`);
  return{mode,settings,weapon:gun(wanted.weapon),notes};
}
