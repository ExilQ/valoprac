import {create} from 'zustand';
import type {SessionData} from '../../engine/types';
import {beginPart,completePart,openPart,nextPart,parseSkillTest,SKILL_TEST_STORAGE_KEY,type PartOutcome,type SkillTestState} from './skillTest';
import type {SkillId} from '../../../packages/valoprac-ai/src/coach/types';

interface SkillTestStore extends SkillTestState {
  /** The part played last, for the screen after it. */
  last:{session:string;counted:PartOutcome['counted'];finished:string|null}|null;
  /** Prepares the next part and names it. `fresh` gives up an open test. */
  open:(fresh?:boolean)=>SkillId;
  begin:()=>void;
  complete:(session:SessionData)=>PartOutcome|null;
  /** Takes over a saved state that came from the player's account. */
  adopt:(raw:string)=>void;
}
function load():SkillTestState{try{return parseSkillTest(localStorage.getItem(SKILL_TEST_STORAGE_KEY));}catch{return parseSkillTest(null);}}

/** 13.38: the skill tests of this player, saved in this browser. */
export const useSkillTest=create<SkillTestStore>((set,get)=>{
  const save=({attempt,records,startedOn}:SkillTestState)=>{
    set({attempt,records,startedOn});
    try{localStorage.setItem(SKILL_TEST_STORAGE_KEY,JSON.stringify({version:1,attempt,records,startedOn}));}catch{/* Without storage the tests last until the page closes. */}
  };
  return {
    ...load(),last:null,
    open:(fresh=false)=>{save(openPart(get(),Date.now(),fresh));return nextPart(get().attempt)!;},
    begin:()=>{const next=beginPart(get());if(next.attempt!==get().attempt)save(next);},
    complete:session=>{
      const outcome=completePart(get(),session);if(!outcome)return null;
      set({last:{session:session.id,counted:outcome.counted,finished:outcome.finished?.id??null}});save(outcome.state);
      return outcome;
    },
    adopt:raw=>save(parseSkillTest(raw)),
  };
});
