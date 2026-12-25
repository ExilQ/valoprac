import {create} from 'zustand';
import {useApp} from '../../../app/store';
import {trainingChoice} from '../../../app/trainingNavigation';
import {holdDirection,holdMemory} from '../../hold/holdTypes';
import {runWeapon} from './runs';
import type {ProblemRun} from './types';

/** The coach training started last, so the screen after it can lead back. Light on purpose: the results load it. */
export const useProblemRun=create<{last:{title:string;run:ProblemRun;startedAt:number}|null}>(()=>({last:null}));

/** Opens a test or a routine step. The player's own settings and weapon come back afterwards. */
export function startProblemRun(title:string,run:ProblemRun){
  useProblemRun.setState({last:{title,run,startedAt:Date.now()}});
  openRun(title,run);
}
/** The same without a way back to the problem coach. */
export function openRun(title:string,run:ProblemRun){
  const app=useApp.getState();
  if(run.kind==='task'){app.startWeaponTask(run.task);return;}
  const weapon=runWeapon(run),id=`problem:${title}`;
  if(run.kind==='exercise'){
    app.startBorrowed({id,mode:'free',weapon,options:{exercise:run.options},settings:{practiceMap:'range',duration:60,targetCount:1,analysisWall:false,drill:'none'}});
    return;
  }
  if(run.kind==='mode'){app.startBorrowed({id,mode:run.mode,weapon,options:{},settings:run.settings});return;}
  const choice=trainingChoice(run.training);
  app.startBorrowed({id,mode:choice.mode,weapon,settings:{...choice.settings,...run.settings},
    options:run.training==='hold'?{hold:holdMemory(app.history,holdDirection(app.settings.holdSide))}:{}});
}
