// 13.48: today's challenge as the page sees it: who the player is on the board, the run being played, and what became of it.
import {create} from 'zustand';
import {freshSeed} from '../engine/freshSeed';
import type {SessionData} from '../engine/types';
import {canPlay,challengeDay,dayEnd,planDay,type ChallengeDay} from './challenge';
import {newKey,passing,RANKING_URL,RankingApi,RankingError,type BoardAnswer,type RunAnswer,type Standing} from './api';
import {indexedPending,type PendingRun,type PendingStore} from './pending';

/** Kept in this browser only. The key is what the service knows the player by, so it is neither synced nor shown. */
export const RANKING_STORAGE_KEY='valoprac-ranking-v1';
/** Id of the borrowed training while a challenge is played (store.startBorrowed). */
export const CHALLENGE_DRILL='today-challenge';

interface Identity {key:string|null;name:string|null;/** Players whose name this browser does not show. */hidden:string[]}
/** What is being played: with a ticket it counts, without one it is practice. */
export interface ChallengeRun extends ChallengeDay {seed:number;ticket:string|null;run:string|null;expires:number}
export type OutcomeState='practice'|'stopped'|'unrecorded'|'sending'|'checking'|'counted'|'review'|'refused'|'unsent';
export interface Outcome {session:string;state:OutcomeState;reason?:RunAnswer['reason']|string;score?:number;best?:Standing|null}
export type Status='off'|'loading'|'ready'|'down';
interface RankingState extends Identity {
 status:Status;answer:BoardAnswer|null;/** Yesterday's board while it is looked at. */older:BoardAnswer|null;
 run:ChallengeRun|null;outcome:Outcome|null;
 /** The training page opens on the challenge while this is set. */
 shown:boolean;
 load:()=>Promise<void>;loadOlder:()=>Promise<void>;
 /** Each answers null, or the service's word for what went wrong. */
 join:(name:string)=>Promise<string|null>;begin:()=>Promise<string|null>;practise:()=>void;
 complete:(session:SessionData)=>void;resend:()=>void;
 report:(tag:string,kind:'name'|'score'|'hide')=>Promise<string|null>;leave:()=>Promise<string|null>;
}

export function parseIdentity(raw:string|null):Identity{
 try{const v=JSON.parse(raw??'') as Partial<Identity>,text=(x:unknown,max:number)=>typeof x==='string'&&x.length<=max?x:null;
  const key=text(v.key,43);
  if(key&&/^[A-Za-z0-9_-]{43}$/.test(key))return {key,name:text(v.name,24),hidden:(Array.isArray(v.hidden)?v.hidden:[]).filter((t):t is string=>typeof t==='string'&&t.length<=24).slice(-200)};
 }catch{/* nothing saved yet */}
 return {key:null,name:null,hidden:[]};
}
const read=()=>{try{return localStorage.getItem(RANKING_STORAGE_KEY);}catch{return null;}};
const code=(error:unknown)=>error instanceof RankingError?error.code:'offline';
const wait=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms));
/** Pauses between tries (ms): sending again, and asking for the result. */
const AGAIN=[3000,6000,12_000,25_000,45_000,60_000],ASK=[700,1000,1500,2000,3000,4000,5000,5000,8000,8000,10_000,10_000,15_000,15_000,20_000,20_000,30_000,30_000];

export function createRanking(api:RankingApi|null,{encode=async(r:NonNullable<SessionData['replay']>)=>(await import('../engine/replay/codec')).encodeReplay(r),pause=wait,now=()=>Date.now(),
 pending=null as PendingStore|null}={}){
 return create<RankingState>((set,get)=>{
  // Without a key there is nothing on the board to come back to, and a hidden name lasts for this visit.
  const keep=(patch:Partial<Identity>)=>{set(patch);const {key,name,hidden}=get();
   try{if(key)localStorage.setItem(RANKING_STORAGE_KEY,JSON.stringify({key,name,hidden}));else localStorage.removeItem(RANKING_STORAGE_KEY);}catch{/* lasts for this visit */}};
  /** The run to send again by hand after the tries ran out. */
  let unsent:PendingRun|null=null;
  const forget=(session:string)=>{void pending?.remove(session).catch(()=>{});};
  const settle=(session:string,patch:Partial<Outcome>)=>{if(get().outcome?.session===session)set({outcome:{...get().outcome!,...patch}});};
  async function follow(session:string,key:string,id:string){
   for(const ms of ASK){
    await pause(ms);
    try{const a=await api!.run(key,id);
     if(a.state!=='waiting'){settle(session,{state:a.state==='counted'||a.state==='review'?a.state:'refused',reason:a.reason,score:a.score,best:a.best});void get().load();return;}
    }catch(error){if(!passing(error)){settle(session,{state:'refused',reason:code(error)});return;}}
   }
   // It arrived, so there is nothing to send again; the board shows it once it is checked.
   settle(session,{state:'checking',reason:'slow-answer'});
  }
  /** `quiet`: one of several runs a page left on its way, not the one shown; when its tries run out it waits for the next visit. */
  async function deliver(job:PendingRun,quiet=false){
   if(!quiet)unsent=null;settle(job.session,{state:'sending',reason:undefined});
   for(const ms of [0,...AGAIN]){
    if(ms)await pause(ms);
    if(now()>job.run.expires){forget(job.session);settle(job.session,{state:'refused',reason:'expired'});return;}
    try{await api!.submit(job.key,job.run.ticket!,job.file);}
    catch(error){
     if(passing(error))continue;
     // 'used' after a try whose answer was lost: it did arrive.
     if(code(error)!=='used'){forget(job.session);settle(job.session,{state:'refused',reason:code(error)});return;}}
    forget(job.session);if(quiet)return;settle(job.session,{state:'checking'});return follow(job.session,job.key,job.run.run!);
   }
   if(quiet)return;
   unsent=job;settle(job.session,{state:'unsent'});
  }
  /** Sends a run that a closed or reloaded page left on its way, while its ticket lasts. */
  async function resume(){
   const left=await pending!.all().catch(()=>[] as PendingRun[]);
   for(const job of left)if(job.key!==get().key||now()>job.run.expires||!job.run.ticket)forget(job.session);
   const jobs=left.filter(j=>j.key===get().key&&now()<=j.run.expires&&j.run.ticket).sort((a,b)=>b.run.expires-a.run.expires);
   // 13.75: the newest is shown; every other one (two tabs, a page closed while sending) is sent too, one after another.
   const shown=get().outcome?null:jobs.shift()??null;
   if(shown){set({outcome:{session:shown.session,state:'sending'}});void deliver(shown);}
   if(jobs.length)void (async()=>{for(const job of jobs)await deliver(job,true);})();
  }
  if(api&&pending)queueMicrotask(()=>{void resume();});
  return {
   ...parseIdentity(read()),status:api?'loading':'off',answer:null,older:null,run:null,outcome:null,shown:false,
   load:async()=>{if(!api)return;
    try{const answer=await api.board(get().key);
     set({answer,status:'ready',...(get().older&&get().older!.board.day!==answer.yesterday?{older:null}:{})});
     if(answer.me&&answer.me.name!==get().name)keep({name:answer.me.name});
    }catch{set({status:'down'});}},
   loadOlder:async()=>{const day=get().answer?.yesterday;if(!api||!day)return;try{set({older:await api.board(get().key,day)});}catch(error){if(code(error)!=='day')set({status:'down'});}},
   join:async name=>{if(!api)return 'offline';const key=get().key??newKey();
    try{const answer=await api.name(key,name);keep({key,name:answer.name});await get().load();return null;}catch(error){return code(error);}},
   begin:async()=>{const {key}=get();if(!api||!key)return 'no-name';
    try{const {ticket,run,seed,expires,day,conditions,task,rules}=await api.ticket(key),plan={day,conditions,task,rules};
     if(!canPlay(plan))return 'refresh';
     set({run:{...plan,seed,ticket,run,expires},outcome:null,shown:true});return null;
    }catch(error){void get().load();return code(error);}},
   practise:()=>{const board=get().answer?.board,plan=board&&canPlay(board)&&board.ends>now()?board:planDay(challengeDay(now()));
    const {day,conditions,task,rules}=plan;set({run:{day,conditions,task,rules,seed:freshSeed(),ticket:null,run:null,expires:dayEnd(day)},outcome:null,shown:true});},
   complete:session=>{const {run,key}=get();if(!run)return;set({run:null});
    const done=session.exercise?session.exercise.completed:!!session.weaponTask&&session.duration>=59.9;
    const state:OutcomeState=!run.ticket?'practice':!done?'stopped':!session.replay?'unrecorded':'sending';
    set({outcome:{session:session.id,state}});
    if(state!=='sending'||!key||!api)return;
    void encode(session.replay!).then(async file=>{const job={session:session.id,key,run,file};
     await pending?.save(job).catch(()=>{});return deliver(job);},()=>settle(session.id,{state:'unrecorded'}));},
   resend:()=>{if(unsent)void deliver(unsent);},
   report:async(tag,kind)=>{const {key,hidden}=get();
    if(kind!=='score')keep({hidden:[...hidden.filter(t=>t!==tag),tag].slice(-200)});
    if(kind==='hide')return null;
    if(!api||!key)return 'no-name';
    try{await api.report(key,tag,kind);return null;}catch(error){return code(error);}},
   leave:async()=>{const {key}=get();if(!api||!key)return null;
    try{await api.leave(key);if(unsent)forget(unsent.session);unsent=null;keep({key:null,name:null,hidden:[]});set({outcome:null});await get().load();return null;}catch(error){return code(error);}},
  };
 });
}
export const useRanking=createRanking(RANKING_URL?new RankingApi(RANKING_URL):null,{pending:RANKING_URL?indexedPending():null});
