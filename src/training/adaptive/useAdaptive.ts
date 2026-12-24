import {create} from 'zustand';
import type {SessionData,Settings} from '../../engine/types';
import type {MatchmakerState} from '../../../packages/valoprac-ai/src/bot/matchmaker';
import {ADAPTIVE_TRAININGS,firstAdaptiveState,readAdaptiveState,shifted,type AdaptiveDirection,type AdaptiveOptions,type AdaptiveTraining} from './adaptive';

export const ADAPTIVE_STORAGE_KEY='valoprac-adaptive-v1';
export type AdaptiveStates=Partial<Record<AdaptiveTraining,MatchmakerState>>;
/** Saved estimates; one that cannot be read is left out and measured again. */
export function parseAdaptive(raw:string|null):AdaptiveStates{
  try{
    const value=JSON.parse(raw??'null') as {version?:unknown;trainings?:Record<string,unknown>}|null,states:AdaptiveStates={};
    if(value?.version!==1||!value.trainings||typeof value.trainings!=='object')return states;
    for(const id of ADAPTIVE_TRAININGS){const state=Object.hasOwn(value.trainings,id)?readAdaptiveState(value.trainings[id]):null;if(state)states[id]=state;}
    return states;
  }catch{return{};}
}
export const adaptiveText=(trainings:AdaptiveStates)=>JSON.stringify({version:1,trainings});
/** Two estimates of one player cannot be added up: the one that rests on more rounds stays. */
export function mergeAdaptive(mine:AdaptiveStates,theirs:AdaptiveStates):AdaptiveStates{
  const merged={...theirs,...mine};
  for(const id of ADAPTIVE_TRAININGS){const a=mine[id],b=theirs[id];if(a&&b&&b.fights>a.fights)merged[id]=b;}
  return merged;
}

interface AdaptiveStore {
  trainings:AdaptiveStates;
  /** What a session of this training starts with. */
  options:(training:AdaptiveTraining,skill:Settings['defenderSkill'])=>AdaptiveOptions;
  shift:(training:AdaptiveTraining,skill:Settings['defenderSkill'],direction:AdaptiveDirection)=>void;
  /** Keeps what a finished session learned about the player. */
  complete:(session:SessionData)=>void;
  /** Takes over saved estimates that came from the player's account. */
  adopt:(raw:string)=>void;
}
const load=()=>{try{return parseAdaptive(localStorage.getItem(ADAPTIVE_STORAGE_KEY));}catch{return{};}};

/** 13.42: how strong the adaptive bots take this player to be, one estimate per training. */
export const useAdaptive=create<AdaptiveStore>((set,get)=>{
  const save=(trainings:AdaptiveStates)=>{
    set({trainings});
    try{localStorage.setItem(ADAPTIVE_STORAGE_KEY,adaptiveText(trainings));}catch{/* Without storage the estimate lasts until the page closes. */}
  };
  const stateOf=(training:AdaptiveTraining,skill:Settings['defenderSkill'])=>get().trainings[training]??firstAdaptiveState(skill);
  return{
    trainings:load(),
    options:(training,skill)=>({version:1,training,state:stateOf(training,skill)}),
    shift:(training,skill,direction)=>save({...get().trainings,[training]:shifted(stateOf(training,skill),direction)}),
    complete:({adaptive})=>{if(adaptive)save({...get().trainings,[adaptive.training]:adaptive.state});},
    adopt:raw=>save(parseAdaptive(raw)),
  };
});
