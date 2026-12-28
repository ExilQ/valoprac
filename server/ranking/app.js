// The ranking service's answers. Routes and rules: README.md.
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {CHALLENGE_ATTEMPTS,CHALLENGE_SECONDS,canPlay,challengeDay,dayBefore,dayEnd,isDay,nameProblem,nameSkeleton,planDay,tidyName} from './dist/verifier.js';
import {Checker} from './checker.js';
import {ADDRESS_ATTEMPTS,NEW_PLAYERS_A_DAY,EARLY_MS,MAX_FILE_BYTES,MAX_UPLOADS,MAX_WAITING,READS_PER_MINUTE,RENAMES_A_DAY,RateWindow,TICKET_MS,WRITES_PER_MINUTE,clientAddress,hmac,sha256} from './limits.js';

const LOCAL=/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const KEY=/^Bearer ([A-Za-z0-9_-]{43})$/;
export function allowedOrigins(value=process.env.ALLOWED_ORIGINS){
 const list=(value??'').split(',').map(o=>o.trim().replace(/\/+$/,'')).filter(Boolean);
 return new Set(list.length?list:['https://valoprac.trade','https://www.valoprac.trade']);
}
class Refused extends Error {constructor(status,code,extra={}){super(code);this.status=status;this.code=code;this.extra=extra;}}
const refuse=(status,code,extra)=>{throw new Refused(status,code,extra);};
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(a,b);

/** Signs what a ticket says, so nothing in it can be changed. That it is used once is kept in the store. */
export const signTicket=(secret,data)=>{const body=Buffer.from(JSON.stringify(data)).toString('base64url');return body+'.'+hmac(secret,'ticket:'+body).toString('base64url');};
export function readTicket(secret,ticket){
 const [body,mark,more]=String(ticket??'').split('.');
 if(!body||!mark||more!==undefined||body.length>600||!equal(Buffer.from(mark,'base64url'),hmac(secret,'ticket:'+body)))return null;
 try{return JSON.parse(Buffer.from(body,'base64url').toString());}catch{return null;}
}

export function createApp({store,secret=store.secret(),adminToken='',origins=allowedOrigins(),allowLocal=false,now=()=>Date.now(),checker:options={},log=console.error,health=null,version=null}){
 // 13.56: every ticket has its own seed. One seed for the whole day was handed out with every ticket, so a run could be
 // worked out offline for as long as one liked and then sent under fresh names; now it has to be played live within the
 // ticket's ten minutes. The task stays the same for everyone. Runs whose ticket came from the service before this
 // version first started (a time kept with the data) were played on the day's seed and are checked with it.
 const daySeed=day=>hmac(secret,'seed:'+day).readUInt32BE(0)>>>1||1,runSeed=id=>hmac(secret,'run-seed:'+id).readUInt32BE(0)>>>1||1;
 const startedAt=store.ownSeedsSince(now()),seedOf=row=>row.issued<startedAt?daySeed(row.day):runSeed(row.id);
 const checker=new Checker(store,seedOf,{log,...options});
 const reads=new RateWindow(READS_PER_MINUTE,{now}),writes=new RateWindow(WRITES_PER_MINUTE,{now});
 let uploads=0,cleaned='';
 const today=()=>{
  const day=challengeDay(now()),saved=store.day(day,planDay(day));
  if(cleaned!==day){cleaned=day;store.clean(now(),day);}
  return saved;
 };
 const board=(day,me)=>({day:day.day,task:day.task,conditions:day.conditions,rules:day.rules,ends:dayEnd(day.day),players:store.count(day.day),
  entries:store.board(day.day).map(e=>({rank:e.rank,tag:e.tag,name:e.masked?null:e.name,score:e.score,accuracy:e.accuracy,...(e.player===me&&{mine:true})})),
  mine:me?store.standing(day.day,me):null});

 const routes={
  'GET /v1/board':({me,url})=>{
   const current=today(),wanted=url.searchParams.get('day');
   if(wanted!==null&&!isDay(wanted))refuse(400,'day');
   const day=!wanted||wanted===current.day?current:store.savedDay(wanted);
   if(!day||day.day>current.day)refuse(404,'day');
   const player=me&&store.player(me),waiting=store.waiting();
   return {now:now(),open:canPlay(current)&&waiting<MAX_WAITING,busy:waiting>=MAX_WAITING,yesterday:dayBefore(current.day),board:board(day,me),
    me:player?{name:player.name,tag:player.tag,masked:!!player.masked,
     left:Math.max(0,CHALLENGE_ATTEMPTS-store.started(me,current.day))}:null};
  },
  'POST /v1/name':async({me,address,body})=>{
   need(me);const {name}=await body.json();
   const problem=nameProblem(name);if(problem)refuse(422,'name-'+problem);
   const tidy=tidyName(name),{day}=today(),before=store.player(me);
   if(before&&before.name!==tidy&&before.renamed_day===day&&before.renames>=RENAMES_A_DAY)refuse(429,'renames');
   // 13.56: new players a day from one address, so names cannot be taken up in bulk (a PC room still fits).
   const result=store.setName(me,tidy,nameSkeleton(tidy),day,now(),{address:store.addressOf(day,address),limit:NEW_PLAYERS_A_DAY});
   if(result==='address')refuse(429,'new-players');
   if(!result)refuse(409,'name-taken');
   return {name:tidy};
  },
  'POST /v1/tickets':({me,address})=>{
   need(me);if(!store.player(me)?.name)refuse(409,'no-name');
   const day=today();if(!canPlay(day))refuse(409,'closed');
   if(store.waiting()>=MAX_WAITING)refuse(503,'busy');
   const id=randomBytes(12).toString('base64url'),issued=now();
   const limit=store.start({id,player:me,day:day.day,address:store.addressOf(day.day,address),now:issued,limit:CHALLENGE_ATTEMPTS,addressLimit:ADDRESS_ATTEMPTS});
   if(limit)refuse(429,limit);
   return {ticket:signTicket(secret,{id,day:day.day,task:day.task,issued,expires:issued+TICKET_MS}),run:id,...day,seed:runSeed(id),expires:issued+TICKET_MS,
    left:CHALLENGE_ATTEMPTS-store.started(me,day.day)};
  },
  'POST /v1/runs':async({me,request,body})=>{
   need(me);const ticket=readTicket(secret,request.headers['x-ticket']);
   if(!ticket)refuse(403,'ticket');
   const run=store.run(ticket.id);
   if(!run||run.player!==me)refuse(403,'ticket');
   if(run.state!=='open')refuse(409,'used');
   if(now()>ticket.expires)refuse(410,'expired');
   if(now()-run.issued<CHALLENGE_SECONDS*1000-EARLY_MS)refuse(422,'early');
   if(store.waiting()>=MAX_WAITING||uploads>=MAX_UPLOADS)refuse(503,'busy');
   uploads++;let file;try{file=await body.bytes(MAX_FILE_BYTES);}finally{uploads--;}
   if(file[0]!==31||file[1]!==139)refuse(422,'file');
   if(!store.submit(run.id,file,now()))refuse(409,'used');
   checker.wake();return [202,{run:run.id,state:'waiting'}];
  },
  'GET /v1/runs':({me,url})=>{
   need(me);const run=store.run(url.searchParams.get('id')??'');
   if(!run||run.player!==me)refuse(404,'run');
   const known=run.state==='counted'||run.state==='review';
   return {run:run.id,day:run.day,state:run.state==='hidden'?'review':run.state,reason:run.reason,
    ...(known&&{score:run.score,accuracy:run.accuracy}),best:store.standing(run.day,me)};
  },
  'POST /v1/reports':async({me,address,body})=>{
   need(me);if(!store.player(me))refuse(409,'no-name');
   const {tag,kind}=await body.json();if(typeof tag!=='string'||kind!=='name'&&kind!=='score')refuse(400,'report');
   // 13.56: only a player with a counted run may report, so made-up players cannot hide a name.
   const reported=store.report({tag,reporter:me,kind,address:store.addressOf(today().day,address),now:now()});
   if(reported==='unproven')refuse(403,'report-unproven');
   if(!reported)refuse(404,'player');
   return {ok:true};
  },
  'DELETE /v1/me':({me})=>{need(me);store.forget(me);return {ok:true};},
  'GET /v1/review':({admin})=>{admin();return store.reviewList();},
  'GET /v1/review/file':({admin,url})=>{admin();const file=store.file(url.searchParams.get('id')??'');if(!file)refuse(404,'run');return [200,Buffer.from(file)];},
  'POST /v1/review':async({admin,body})=>{
   admin();const {kind,id,keep}=await body.json();
   if(kind!=='name'&&kind!=='run'||typeof id!=='string'||typeof keep!=='boolean')refuse(400,'review');
   if(!store.decide(kind,id,keep))refuse(404,kind);
   return {ok:true};
  },
 };
 const need=me=>{if(!me)refuse(401,'key');};

 async function answer(request,url){
  const address=clientAddress(request.headers,request.socket.remoteAddress);
  if(!(request.method==='GET'?reads:writes).allow(address))refuse(429,'rate');
  const route=routes[`${request.method} ${url.pathname}`];if(!route)refuse(404,'route');
  const key=KEY.exec(request.headers.authorization??'')?.[1],body={
   bytes:limit=>readBody(request,limit),
   json:async()=>{let v;try{v=JSON.parse((await readBody(request,2000)).toString());}catch(error){if(error instanceof Refused)throw error;refuse(400,'json');}return v&&typeof v==='object'?v:refuse(400,'json');}};
  const admin=()=>{if(!adminToken||!equal(Buffer.from(sha256(request.headers.authorization??'')),Buffer.from(sha256('Bearer '+adminToken))))refuse(404,'route');};
  const result=await route({request,url,address,body,admin,me:key?sha256('player:'+key):null});
  return Array.isArray(result)?result:[200,result];
 }
 async function handle(request,response){
  const url=new URL(request.url??'/','http://ranking'),origin=(request.headers.origin??'').replace(/\/+$/,'');
  const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'",Vary:'Origin'};
  if(url.pathname==='/health'){response.writeHead(200,{...headers,'Content-Type':'text/plain'}).end(health?.()??'ok');return;}
  // 13.56: which commit is running, so a deploy can be checked from outside.
  if(url.pathname==='/version'){response.writeHead(200,{...headers,'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify({commit:version}));return;}
  let status,value;
  if(origin&&!origins.has(origin)&&!(allowLocal&&LOCAL.test(origin)))[status,value]=[403,{error:'origin'}];
  else{
   if(origin)Object.assign(headers,{'Access-Control-Allow-Origin':origin});
   if(request.method==='OPTIONS'){
    response.writeHead(204,{...headers,'Access-Control-Allow-Methods':'GET, POST, DELETE','Access-Control-Allow-Headers':'Authorization, Content-Type, X-Ticket','Access-Control-Max-Age':'86400'}).end();return;}
   try{[status,value]=await answer(request,url);}
   catch(error){
    if(error instanceof Refused)[status,value]=[error.status,{error:error.code,...error.extra}];
    else{log(error);[status,value]=[500,{error:'server'}];}
    if(status===503)headers['Retry-After']='5';
    // The rest of a refused upload is not read.
    if(!request.complete)headers.Connection='close';
   }
  }
  const file=Buffer.isBuffer(value),bytes=file?value:Buffer.from(JSON.stringify(value));
  response.writeHead(status,{...headers,'Content-Type':file?'application/gzip':'application/json; charset=utf-8','Content-Length':bytes.length}).end(bytes);
 }
 today();checker.wake();
 return {handle,checker,today,seedOf,daySeed,runSeed};
}
function readBody(request,limit){
 return new Promise((resolve,reject)=>{
  if(Number(request.headers['content-length'])>limit)return reject(new Refused(413,'size'));
  const chunks=[];let size=0;
  request.on('data',chunk=>{size+=chunk.length;if(size>limit){request.pause();reject(new Refused(413,'size'));}else chunks.push(chunk);});
  request.on('end',()=>resolve(Buffer.concat(chunks)));request.on('error',reject);request.on('close',()=>reject(new Refused(400,'cut')));
 });
}
