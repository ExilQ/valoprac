// Works through the waiting runs, one after the other. The queue itself is in the store, so a restart loses nothing.
import {Worker} from 'node:worker_threads';
import {CHECK_TIMEOUT_MS} from './limits.js';

const START_MS=20_000,IDLE_MS=60_000,TRIES=2,RETRY_MS=10_000;
const spawnWorker=()=>new Worker(new URL('./check-worker.js',import.meta.url),{resourceLimits:{maxOldGenerationSizeMb:192}});

export class Checker {
 constructor(store,seedOf,{timeout=CHECK_TIMEOUT_MS,spawn=spawnWorker,log=()=>{}}={}){Object.assign(this,{store,seedOf,timeout,spawn,log});this.busy=false;this.closed=false;this.worker=null;}
 /** Starts on the waiting runs unless it already is. */
 wake(){if(!this.busy&&!this.closed)this.work().catch(error=>this.log('check failed',error));}
 async work(){
  this.busy=true;clearTimeout(this.idle);
  try{for(let row;!this.closed&&(row=this.store.next());){
   const day=this.store.savedDay(row.day);
   if(row.tries>=TRIES||!day){this.store.refuse(row.id,'file');continue;}
   let verdict;
   // 13.56: the second try of a run that ran out of time gets twice as long (a busy machine, not a bad file).
   try{verdict=await this.check({file:row.file,day,seed:this.seedOf(row)},row.tries>0?this.timeout*2:this.timeout);}
   catch(error){
    // The worker did not start, which says nothing about the file: leave the run waiting and try again.
    this.log('check worker did not start',error);this.store.again(row.id);
    if(!this.closed)this.retry=setTimeout(()=>this.wake(),RETRY_MS);return;}
   if(this.closed)return;
   if(verdict.ok)this.store.finish(row.id,verdict.run);
   // 13.56: a run that was too slow once waits for its second try instead of being refused for good.
   else if(verdict.reason==='slow'&&row.tries+1<TRIES)continue;
   else this.store.refuse(row.id,verdict.reason);
  }}finally{this.busy=false;}
  // The simulation takes memory that is paid for; let it go when nobody is playing.
  this.idle=setTimeout(()=>this.drop(),IDLE_MS);this.idle.unref();
 }
 async ready(){
  if(this.worker)return this.worker;
  const worker=this.spawn();
  try{await answer(worker,START_MS);}catch(error){worker.terminate();throw error;}
  worker.on('error',()=>{});worker.once('exit',()=>{if(this.worker===worker)this.worker=null;});
  return this.worker=worker;
 }
 async check(job,timeout=this.timeout){
  const worker=await this.ready();
  try{const verdict=answer(worker,timeout);worker.postMessage(job);return await verdict;}
  catch(error){this.drop();return {ok:false,reason:error.message==='timeout'?'slow':'file'};}
 }
 drop(){const {worker}=this;this.worker=null;worker?.terminate();}
 close(){this.closed=true;clearTimeout(this.idle);clearTimeout(this.retry);this.drop();}
}
function answer(worker,ms){
 return new Promise((resolve,reject)=>{
  const end=(settle,value)=>{clearTimeout(timer);worker.off('message',message);worker.off('error',error);worker.off('exit',exit);settle(value);};
  const message=value=>end(resolve,value),error=e=>end(reject,e),exit=()=>end(reject,new Error('exit')),timer=setTimeout(()=>end(reject,new Error('timeout')),ms);
  worker.on('message',message);worker.on('error',error);worker.on('exit',exit);
 });
}
