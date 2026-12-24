import {create} from 'zustand';
import type {SessionData} from '../../engine/types';
import {completeStep,DAILY_STORAGE_KEY,readDaily,type DailyMinutes,type DailyResult,type DailyRun,type DailyState} from './daily';

interface DailyStore extends DailyState {
  /** The session that last ran as part of the routine, for the screen shown after it. */
  last:{session:SessionData;step:number;counted:boolean}|null;
  setMinutes:(minutes:DailyMinutes)=>void;
  setRun:(run:DailyRun|null)=>void;
  complete:(session:SessionData,step:number)=>DailyResult|null;
  /** Takes over a saved state that came from the player's account. */
  adopt:(raw:string)=>void;
}
const parse=(raw:string|null):DailyState=>{try{return readDaily(JSON.parse(raw??'null'));}catch{return readDaily(null);}};
function load():DailyState{try{return parse(localStorage.getItem(DAILY_STORAGE_KEY));}catch{return readDaily(null);}}

/** 13.35: today's training and the streak, saved in this browser. */
export const useDaily=create<DailyStore>((set,get)=>{
  const save=(patch:Partial<DailyState>)=>{
    const {minutes,run,days}={...get(),...patch};
    set({minutes,run,days});
    try{localStorage.setItem(DAILY_STORAGE_KEY,JSON.stringify({version:1,minutes,run,days}));}catch{/* Without storage the routine lasts until the page closes. */}
  };
  return {
    ...load(),last:null,
    setMinutes:minutes=>save({minutes}),
    setRun:run=>{set({last:null});save({run});},
    adopt:raw=>save(parse(raw)),
    complete:(session,step)=>{
      const result=completeStep(get(),session,step);if(!result)return null;
      set({last:{session,step,counted:result.counted}});save(result.state);
      return result;
    },
  };
});
