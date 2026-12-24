import {create} from 'zustand';
import type {SessionData} from '../../engine/types';
import {enterRun,parseTaskRecords,WEAPON_TASKS_STORAGE_KEY,writeTaskRecords,type TaskOutcome,type TaskRecord} from './records';

interface WeaponTaskStore {
 records:TaskRecord[];
 /** How the last run went, for the screen after it. */
 last:{session:string;verdict:TaskOutcome['verdict'];before:TaskOutcome['before']}|null;
 complete:(session:SessionData)=>void;
 /** Takes over saved records that came from the player's account. */
 adopt:(raw:string)=>void}
const load=()=>{try{return parseTaskRecords(localStorage.getItem(WEAPON_TASKS_STORAGE_KEY));}catch{return [];}};

/** The records of the weapon tasks, saved in this browser. */
export const useWeaponTasks=create<WeaponTaskStore>((set,get)=>{
 const save=(records:TaskRecord[])=>{set({records});
  try{localStorage.setItem(WEAPON_TASKS_STORAGE_KEY,writeTaskRecords(records));}catch{/* Without storage the records last until the page closes. */}};
 return {
  records:load(),last:null,
  complete:session=>{const outcome=enterRun(get().records,session);if(!outcome)return;
   set({last:{session:session.id,verdict:outcome.verdict,before:outcome.before}});
   if(outcome.verdict!=='short'&&outcome.verdict!=='changed')save(outcome.records);},
  adopt:raw=>save(parseTaskRecords(raw)),
 };
});
