import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {EventEmitter} from 'node:events';
import http from 'node:http';
import {after,before,test} from 'node:test';
import {createApp,readTicket,signTicket} from './app.js';
import {MAX_WAITING,NEW_PLAYERS_A_DAY,network} from './limits.js';
import {Store} from './store.js';
import {encodeReplay,pack,playChallenge} from './dist/player.js';

const NOON=Date.parse('2026-12-24T03:00:00Z'),DAY=86_400_000;
const newKey=()=>randomBytes(32).toString('base64url');
/** A service on its own port with a clock the test moves. */
async function service(options={}){
 const clock={now:NOON},store=options.store??new Store();
 const app=createApp({store,secret:'test-secret',adminToken:'boss',now:()=>clock.now,log:()=>{},...options});
 const server=http.createServer((q,r)=>app.handle(q,r));await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const base=`http://127.0.0.1:${server.address().port}`;
 const call=async(method,path,{key,body,headers={},address='10.0.0.1'}={})=>{
  const raw=body instanceof Uint8Array,r=await fetch(base+path,{method,headers:{'x-real-ip':address,...(key&&{Authorization:'Bearer '+key}),...headers},body:body===undefined?undefined:raw?body:JSON.stringify(body)});
  const type=r.headers.get('content-type')??'';return {status:r.status,headers:r.headers,body:type.includes('json')?await r.json():null};};
 const join=async(name,address)=>{const key=newKey();assert.equal((await call('POST','/v1/name',{key,body:{name},address})).status,200);return key;};
 const ticket=async(key,address)=>(await call('POST','/v1/tickets',{key,address})).body;
 const send=(key,t,file,more={})=>call('POST','/v1/runs',{key,body:file,headers:{'X-Ticket':t.ticket},...more});
 const settled=async(key,run)=>{for(let i=0;i<400;i++){const {body}=await call('GET','/v1/runs?id='+run,{key,address:'10.9.9.9'+i%9});if(body.state!=='waiting')return body;await new Promise(d=>setTimeout(d,25));}throw new Error('still waiting');};
 /** Start, wait a minute, send, and wait for the answer. */
 const play=async(key,make,address)=>{const t=await ticket(key,address);const file=await make(t);clock.now+=62_000;const sent=await send(key,t,file,{address});assert.equal(sent.status,202,JSON.stringify(sent.body));return settled(key,t.run);};
 return {app,store,clock,call,join,ticket,send,settled,play,stop:()=>{app.checker.close();server.closeAllConnections();server.close();store.close();}};
}
const made=new Map();
const recordingOf=(t,options={})=>{const id=JSON.stringify([t.day,t.seed,options]);if(!made.has(id))made.set(id,playChallenge(t,t.seed,options).recording);return structuredClone(made.get(id));};
const honest=(options)=>t=>encodeReplay(recordingOf(t,options));
let s;before(async()=>{s=await service();});after(()=>s.stop());
const running=async(use,options)=>{const other=await service(options);try{await use(other);}finally{other.stop();}};

test('a real run goes on the board with the score the server worked out',async()=>{
 const key=await s.join('가을바람');const result=await s.play(key,honest({luck:1}));
 assert.equal(result.state,'counted');assert.equal(result.best.rank,1);
 const {body}=await s.call('GET','/v1/board',{key});
 assert.equal(body.board.entries[0].name,'가을바람');assert.equal(body.board.entries[0].score,result.score);assert.equal(body.board.entries[0].mine,true);assert.equal(body.me.left,2);
 assert.equal((await s.call('GET','/v1/board')).body.board.entries[0].mine,undefined);
});

test('changed score, input, task, seed and settings are all refused',async()=>{
 await running(async v=>{
  const cases={
   score:[r=>{r.final.score+=5;},'mismatch'],
   hits:[r=>{r.final.hits+=1;r.final.shots+=1;},'mismatch'],
   input:[r=>{const i=r.commands.findIndex((c,at)=>at>2000&&c[0]===1);r.commands[i][1]+=40;},'mismatch'],
   task:[r=>{r.header.initial.options={exercise:{...r.header.initial.options.exercise,exposureSeconds:3}};},null],
   setting:[r=>{r.header.initial.settings.eliminationRule='any';},'conditions'],
   seed:[r=>{r.header.seed=5;r.header.initial.settings.seed=5;},'conditions'],
   ruleset:[r=>{r.header.simulationRules='stance-v19';},null],
  };
  for(const [name,[change,reason]]of Object.entries(cases)){
   const key=await v.join('조작 '+name,'10.1.0.1');
   const result=await v.play(key,t=>{const r=recordingOf(t,{luck:1});change(r);return pack(r);},'10.1.0.1');
   assert.equal(result.state,'refused',name);if(reason)assert.equal(result.reason,reason,name);
  }
  assert.equal((await v.call('GET','/v1/board')).body.board.entries.length,0);
 });
});

test('a ticket works once, for its owner, in its time, and as it was signed',async()=>{
 await running(async v=>{
  const key=await v.join('표하나'),other=await v.join('표둘'),t=await v.ticket(key),file=await honest({luck:2})(t);
  assert.equal((await v.send(key,t,file)).body.error,'early');
  v.clock.now+=62_000;
  assert.equal((await v.send(other,t,file)).status,403);
  const data=readTicket('test-secret',t.ticket);assert.equal(data.day,'2026-12-24');
  const forged=signTicket('another',{...data,expires:data.expires+DAY});assert.equal((await v.send(key,{ticket:forged},file)).status,403);
  const [body,mark]=t.ticket.split('.'),edited=Buffer.from(JSON.stringify({...data,issued:0})).toString('base64url');assert.notEqual(edited,body);
  assert.equal((await v.send(key,{ticket:edited+'.'+mark},file)).status,403);
  assert.equal((await v.send(key,{ticket:''},file)).status,403);
  const both=await Promise.all([v.send(key,t,file),v.send(key,t,file)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[202,409]);
  assert.equal((await v.settled(key,t.run)).state,'counted');
  assert.equal((await v.send(key,t,file)).status,409);
  const late=await v.ticket(key);v.clock.now+=11*60_000;assert.equal((await v.send(key,late,file)).status,410);
 });
});

test('the same play sent again, by its player or by someone else, never counts twice',async()=>{
 await running(async v=>{
  const one=await v.join('원래주인'),two=await v.join('따라쟁이');
  let first;assert.equal((await v.play(one,t=>{first=recordingOf(t,{luck:3});return pack(first);})).state,'counted');
  // 13.56: every ticket has its own seed, so another player's replay is not even played on the same targets.
  const copy=await v.play(two,()=>{const r=structuredClone(first);r.header.createdAt+=5;return pack(r);});
  assert.equal(copy.state,'refused');assert.equal(copy.reason,'conditions');
 });
});

test('three starts a day, best kept, and a day later three more',async()=>{
 await running(async v=>{
  const key=await v.join('세번만');const results=[];
  for(const luck of[1,2,3])results.push(await v.play(key,honest({luck})));
  const best=Math.max(...results.map(r=>r.score));assert.equal(results.at(-1).best.score,best);
  assert.deepEqual([(await v.call('POST','/v1/tickets',{key})).body.error],['attempts']);
  assert.equal(v.store.q('SELECT COUNT(*) AS n FROM runs WHERE file IS NOT NULL').get().n,1);
  v.clock.now+=DAY;assert.equal((await v.ticket(key)).left,2);
  const {body}=await v.call('GET','/v1/board?day=2026-12-24',{key});assert.equal(body.board.mine.score,best);
 });
});

test('a run that no hand could aim waits for a look, and the owner decides',async()=>{
 await running(async v=>{
  const key=await v.join('기계손'),result=await v.play(key,honest({aimer:'program'}));
  assert.equal(result.state,'review');assert.equal((await v.call('GET','/v1/board')).body.board.entries.length,0);
  assert.equal((await v.call('GET','/v1/review')).status,404);assert.equal((await v.call('GET','/v1/review',{key:'wrong'})).status,404);
  const list=(await v.call('GET','/v1/review',{key:'boss'})).body;assert.equal(list.runs.length,1);assert.ok(list.runs[0].signals.includes('snap'));
  await v.call('POST','/v1/review',{key:'boss',body:{kind:'run',id:list.runs[0].id,keep:true}});
  assert.equal((await v.call('GET','/v1/board')).body.board.entries.length,1);
  await v.call('POST','/v1/review',{key:'boss',body:{kind:'run',id:list.runs[0].id,keep:false}});
  assert.equal((await v.call('GET','/v1/board')).body.board.entries.length,0);
 });
});

test('names: rules, one owner each, renames, reports',async()=>{
 await running(async v=>{
  const key=newKey(),name=async(n,k=key)=>(await v.call('POST','/v1/name',{key:k,body:{name:n},address:'10.2.0.'+Math.floor(Math.random()*200)}));
  assert.equal((await name('운영자')).body.error,'name-reserved');assert.equal((await name('a.com')).body.error,'name-link');assert.equal((await name('x')).body.error,'name-length');
  assert.equal((await name('Player1')).status,200);assert.equal((await name('pIayer l',newKey())).body.error,'name-taken');
  for(const n of['둘째','셋째','넷째'])assert.equal((await name(n)).status,200);
  assert.equal((await name('다섯째')).body.error,'renames');
  await v.play(key,honest({luck:1}));
  const {tag}=(await v.call('GET','/v1/board')).body.board.entries[0];
  const report=async(who,address)=>v.call('POST','/v1/reports',{key:who,address,body:{tag,kind:'name'}});
  const people=await Promise.all(['가나','다라','마바','사아'].map(n=>v.join(n)));
  // 13.56: a player with no counted run cannot report.
  assert.equal((await report(people[0],'10.3.0.1')).body.error,'report-unproven');
  const proven=n=>v.store.q("INSERT INTO runs(id,player,day,issued,state) SELECT 'proof-'||name,id,'2026-12-01',0,'counted' FROM players WHERE name=?").run(n);
  for(const n of['가나','다라','마바','사아','자차'])proven(n);
  // Three players at one address are one voice.
  for(const p of people.slice(0,3))await report(p,'10.3.0.1');
  const shown=async()=>(await v.call('GET','/v1/board')).body.board.entries[0].name;
  assert.equal(await shown(),'넷째');
  await report(people[3],'10.3.0.2');const last=await v.join('자차');proven('자차');await report(last,'10.3.0.3');
  assert.equal(await shown(),null);
  assert.equal((await report(key,'10.3.0.9')).status,404);
 });
});

test('deleting removes the player, their runs and their reports, and starts still count for the address',async()=>{
 await running(async v=>{
  const key=await v.join('지워줘');await v.play(key,honest({luck:1}));
  assert.equal((await v.call('DELETE','/v1/me',{key})).status,200);
  for(const table of['players','runs','reports'])assert.equal(v.store.q(`SELECT COUNT(*) AS n FROM ${table}`).get().n,0,table);
  assert.equal(v.store.q('SELECT starts FROM address_use').get().starts,1);
  assert.equal((await v.call('GET','/v1/board',{key})).body.me,null);
 });
});

test('nothing kept names an address or a key; old data goes on time',async()=>{
 await running(async v=>{
  const key=await v.join('기한'),address='203.0.113.77';await v.play(key,honest({luck:1}),address);
  const rows=()=>['facts','days','players','runs','address_use','address_names','reports'].flatMap(t=>v.store.q(`SELECT * FROM ${t}`).all()).map(r=>JSON.stringify({...r,file:undefined})).join('\n');
  assert.ok(!rows().includes(address)&&!rows().includes(key));
  const count=sql=>v.store.q(sql).get().n;
  v.clock.now+=DAY;v.app.today();assert.equal(count('SELECT COUNT(*) AS n FROM address_use'),0);assert.equal(count('SELECT COUNT(*) AS n FROM address_names'),0);assert.equal(count("SELECT COUNT(*) AS n FROM days WHERE day='2026-12-24' AND salt IS NOT NULL"),0);
  assert.equal(count('SELECT COUNT(*) AS n FROM runs WHERE file IS NOT NULL'),1);
  v.clock.now+=7*DAY;v.app.today();assert.equal(count('SELECT COUNT(*) AS n FROM runs WHERE file IS NOT NULL'),0);assert.equal(count('SELECT COUNT(*) AS n FROM runs'),1);
  v.clock.now+=23*DAY;v.app.today();assert.equal(count('SELECT COUNT(*) AS n FROM runs'),0);assert.equal(count('SELECT COUNT(*) AS n FROM players'),0);
 });
});

test('the day keeps its task and ruleset when another version starts, and changes at midnight in Korea',async()=>{
 const store=new Store();store.day('2026-12-24',{conditions:1,task:'wide',rules:'footwork-v20'});
 await running(async v=>{
  const first=(await v.call('GET','/v1/board')).body.board;assert.equal(first.task,'wide');
  v.clock.now=Date.parse('2026-12-24T14:59:59Z');assert.equal((await v.call('GET','/v1/board')).body.board.day,'2026-12-24');
  v.clock.now+=1000;assert.equal((await v.call('GET','/v1/board')).body.board.day,'2026-12-25');
 },{store});
});

test('13.56: each ticket has its own seed, and a run from before that is checked on the day\'s seed',async()=>{
 await running(async v=>{
  const key=await v.join('씨앗'),a=await v.ticket(key),b=await v.ticket(key);
  assert.notEqual(a.seed,b.seed);assert.equal(a.seed,v.app.runSeed(a.run));
  const since=v.store.ownSeedsSince(0);assert.equal(since,NOON);
  assert.equal(v.app.seedOf({id:'old',day:'2026-12-24',issued:NOON-1}),v.app.daySeed('2026-12-24'));
  assert.equal(v.app.seedOf({id:a.run,day:'2026-12-24',issued:NOON}),a.seed);
 });
});

test('13.56: one address makes only so many new players a day; renames do not count',async()=>{
 await running(async v=>{
  const name=(n,key=newKey())=>v.call('POST','/v1/name',{key,body:{name:n},address:'10.7.0.1'});
  const first=newKey();assert.equal((await name('바꿀이름',first)).status,200);assert.equal((await name('바꾼이름',first)).status,200);
  for(let i=1;i<NEW_PLAYERS_A_DAY;i++){if(i%15===0)v.clock.now+=61_000;assert.equal((await name('주소'+String.fromCharCode(0xAC00+i*28))).status,200,String(i));}
  v.clock.now+=61_000;const over=await name('넘침이');assert.equal(over.status,429);assert.equal(over.body.error,'new-players');
  assert.equal((await v.call('POST','/v1/name',{key:newKey(),body:{name:'다른집'},address:'10.8.0.1'})).status,200);
  v.clock.now+=DAY;assert.equal((await name('다음날')).status,200);
 });
});

/** A check that never answers, or answers what it is told. */
class FakeWorker extends EventEmitter {constructor(reply){super();this.reply=reply;setTimeout(()=>this.emit('message','ready'));}postMessage(){if(this.reply)setTimeout(()=>this.emit('message',this.reply));}terminate(){this.stopped=true;}}

const fine={ok:true,run:{score:3,shots:3,hits:3,accuracy:1,signals:[],play:'x'}};
test('a check that takes too long is stopped and tried once more with longer, and the next one runs',async()=>{
 // 13.56: too slow once is a busy machine, so it gets a second try with twice the time.
 const workers=[],replies=[null,null,fine];
 await running(async v=>{
  const key=await v.join('느림보'),t=await v.ticket(key);v.clock.now+=62_000;await v.send(key,t,await pack({}));
  assert.equal((await v.settled(key,t.run)).reason,'slow');assert.equal(workers.length,2);assert.ok(workers[0].stopped&&workers[1].stopped);
  const again=await v.ticket(key);v.clock.now+=62_000;await v.send(key,again,await pack({}));assert.equal((await v.settled(key,again.run)).state,'counted');
 },{checker:{timeout:40,spawn:()=>{const w=new FakeWorker(workers.length<replies.length?replies[workers.length]:fine);workers.push(w);return w;}}});
 const second=[];
 await running(async v=>{
  const key=await v.join('한번느림'),t=await v.ticket(key);v.clock.now+=62_000;await v.send(key,t,await pack({}));
  assert.equal((await v.settled(key,t.run)).state,'counted');assert.equal(second.length,2);
 },{checker:{timeout:40,spawn:()=>{const w=new FakeWorker(second.length?fine:null);second.push(w);return w;}}});
});

test('a long queue and too large a file are turned away without using the ticket up',async()=>{
 await running(async v=>{
  const key=await v.join('기다림'),t=await v.ticket(key);v.clock.now+=62_000;
  const big=new Uint8Array(2*1024*1024+1);big.set([31,139]);
  assert.equal((await v.send(key,t,big).catch(()=>({status:413}))).status,413);
  assert.equal((await v.send(key,t,new Uint8Array([1,2,3]))).status,422);
  v.store.q("INSERT INTO players(id,tag,seen) VALUES('p','p',0)").run();
  for(let i=0;i<MAX_WAITING;i++)v.store.q("INSERT INTO runs(id,player,day,issued,sent,state,file) VALUES(?,'p','2026-12-24',0,0,'waiting',x'00')").run('w'+i);
  const full=await v.send(key,t,await pack({}));assert.equal(full.status,503);assert.equal(full.headers.get('retry-after'),'5');
  assert.equal((await v.call('GET','/v1/board')).body.open,false);
  v.store.q("DELETE FROM runs WHERE player='p'").run();assert.equal((await v.send(key,t,await pack({}))).status,202);
 },{checker:{spawn:()=>new FakeWorker(null)}});
});

test('other sites, missing keys and too many requests are refused',async()=>{
 await running(async v=>{
  assert.equal((await v.call('GET','/v1/board',{headers:{Origin:'https://evil.example'}})).status,403);
  assert.equal((await v.call('GET','/v1/board',{headers:{Origin:'https://valoprac.trade'}})).headers.get('access-control-allow-origin'),'https://valoprac.trade');
  assert.equal((await v.call('POST','/v1/tickets')).status,401);assert.equal((await v.call('POST','/v1/tickets',{key:newKey()})).body.error,'no-name');
  assert.equal((await v.call('POST','/v1/name',{key:newKey(),body:[]})).status,422);
  let last;for(let i=0;i<30;i++)last=await v.call('DELETE','/v1/me',{key:newKey(),address:'10.4.0.1'});assert.equal(last.status,429);
  // Many made-up players at one address share its daily starts.
  let refused=0;for(let i=0;i<12;i++){const key=await v.join('사람'+String.fromCharCode(0xAC00+i*28),'10.5.0.'+i);for(let n=0;n<3;n++){v.clock.now+=20_000;if((await v.call('POST','/v1/tickets',{key,address:'10.6.0.1'})).body.error==='address')refused++;}}
  assert.equal(refused,6);
 });
 assert.equal(network('2001:db8:1:2:3:4:5:6'),network('2001:db8:1:2::9'));assert.equal(network('::ffff:1.2.3.4'),'1.2.3.4');
});
