// 13.48: talks to the ranking service (server/ranking). Everything here may fail: training never waits for it.
import type {ChallengeDay} from './challenge';
import type {Refusal} from './verify';

/**
 * The service's address (server/ranking, on Railway). Without one the challenge is practice only and nothing is sent.
 * A change also needs the new address in connect-src of worker/headers.js and public/_headers.
 */
export const RANKING_URL:string=import.meta.env.VITE_RANKING_URL||'https://ranking-production-5abade99.up.railway.app';

export interface BoardEntry {rank:number;tag:string;/** null while a reported name is looked at. */name:string|null;score:number;accuracy:number;mine?:true}
export interface Standing {rank:number;score:number;accuracy:number}
export interface Board extends ChallengeDay {ends:number;players:number;entries:BoardEntry[];mine:Standing|null}
export interface BoardAnswer {now:number;open:boolean;busy:boolean;yesterday:string;board:Board;me:{name:string;tag:string;masked:boolean;left:number}|null}
export interface Ticket extends ChallengeDay {ticket:string;run:string;seed:number;expires:number;left:number}
export type RunState='open'|'waiting'|'counted'|'review'|'refused'|'expired';
export interface RunAnswer {run:string;state:RunState;reason:Refusal|'copy'|'slow'|null;score?:number;accuracy?:number;best:Standing|null}

/** `code` is the service's word for what is wrong, or 'offline' when it did not answer. */
export class RankingError extends Error {constructor(readonly code:string,readonly status=0){super(code);}}
/** Worth sending again: the service is away, busy or restarting, and said nothing about the run. */
export const passing=(error:unknown)=>error instanceof RankingError&&(error.code==='offline'||error.status===429&&error.code==='rate'||error.status>=500);

export const newKey=()=>btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');

export class RankingApi {
 constructor(private readonly base:string,private readonly send:typeof fetch=(...a)=>fetch(...a)){}
 private async ask<T>(method:string,path:string,key:string|null,body?:BodyInit,headers:Record<string,string>={},patience=10_000):Promise<T>{
  let response:Response;
  try{response=await this.send(this.base+path,{method,body,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(patience),
   headers:{...headers,...(key?{Authorization:'Bearer '+key}:{})}});}
  catch{throw new RankingError('offline');}
  let answer:unknown;try{answer=await response.json();}catch{throw new RankingError('offline',response.status);}
  if(!response.ok)throw new RankingError(String((answer as {error?:unknown})?.error??'server'),response.status);
  return answer as T;
 }
 private json<T>(path:string,key:string,value:unknown){return this.ask<T>('POST',path,key,JSON.stringify(value),{'Content-Type':'application/json'});}
 board(key:string|null,day?:string){return this.ask<BoardAnswer>('GET','/v1/board'+(day?'?day='+day:''),key);}
 name(key:string,name:string){return this.json<{name:string}>('/v1/name',key,{name});}
 ticket(key:string){return this.ask<Ticket>('POST','/v1/tickets',key);}
 submit(key:string,ticket:string,file:Uint8Array){return this.ask<{run:string}>('POST','/v1/runs',key,file as BodyInit,{'X-Ticket':ticket,'Content-Type':'application/gzip'},30_000);}
 run(key:string,id:string){return this.ask<RunAnswer>('GET','/v1/runs?id='+encodeURIComponent(id),key);}
 report(key:string,tag:string,kind:'name'|'score'){return this.json<{ok:true}>('/v1/reports',key,{tag,kind});}
 leave(key:string){return this.ask<{ok:true}>('DELETE','/v1/me',key);}
}
