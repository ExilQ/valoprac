import {test} from 'node:test';import assert from 'node:assert/strict';
import http from 'node:http';import {once} from 'node:events';
import {WebSocket} from 'ws';
import {attachRelay,MESSAGE_BUDGET,MAX_SOCKETS_PER_ADDRESS,MAX_QUEUED_PER_ADDRESS,CLOSE,ROOM_PATTERN,allowedOrigins,forwardable,RELAY_KINDS} from './relay.js';
// 13.10 real-time 1:1 relay on Railway: origin and room checks, roles, forwarding,
// room size, leaving and the message budget.
const ORIGIN='https://valoprac.trade';
async function start(options={}){
 const server=http.createServer((q,r)=>{r.writeHead(404);r.end();});
 const relay=attachRelay(server,{origins:new Set([ORIGIN]),...options});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const base=`ws://127.0.0.1:${server.address().port}`;
 return {relay,base,stop:()=>{relay.close();server.close();}};
}
/** Opens a socket and collects what it receives. */
async function connect(url,origin=ORIGIN,headers={}){
 const ws=new WebSocket(url,{origin,headers});ws.received=[];
 ws.closed=new Promise(resolve=>ws.once('close',code=>resolve(code)));
 ws.on('message',d=>ws.received.push(JSON.parse(d.toString())));
 ws.next=async()=>{while(!ws.received.length)await new Promise(r=>setTimeout(r,5));return ws.received.shift();};
 await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('unexpected-response',(_,res)=>reject(Object.assign(new Error('rejected'),{status:res.statusCode})));ws.once('error',reject);});
 return ws;
}
const status=async(url,origin,headers)=>{try{const ws=await connect(url,origin,headers);ws.close();return 101;}catch(e){return e.status;}};

test('reads ALLOWED_ORIGINS, falling back to the site',()=>{
 assert.deepEqual([...allowedOrigins('')],['https://valoprac.trade','https://www.valoprac.trade']);
 assert.deepEqual([...allowedOrigins(' https://a.example/ ,https://b.example')],['https://a.example','https://b.example']);
});
test('accepts only allowed sites, the relay path and valid room codes',async()=>{
 const s=await start();
 try{
  assert.equal(await status(`${s.base}/api/versus?room=ABC234`,'https://evil.example'),403);
  assert.equal(await status(`${s.base}/api/versus?room=abc`),400);
  assert.equal(await status(`${s.base}/api/versus?room=ABC10I`),400);
  assert.equal(await status(`${s.base}/other?room=ABC234`),404);
  assert.equal(await status(`${s.base}/api/versus?room=ABC234`),101);
 }finally{s.stop();}
});
test('makes the first player host, the second guest, and turns away a third',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234`);
  assert.deepEqual(await host.next(),{t:'hello',role:'host',peer:false});
  const guest=await connect(`${s.base}/api/versus?room=ABC234`);
  assert.deepEqual(await guest.next(),{t:'hello',role:'guest',peer:true});
  assert.deepEqual(await host.next(),{t:'peer',present:true});
  const third=await connect(`${s.base}/api/versus?room=ABC234`);
  assert.deepEqual(await third.next(),{t:'full'});
  const [code]=await once(third,'close');assert.equal(code,4001);
  const other=await connect(`${s.base}/api/versus?room=XYZ789`);
  assert.deepEqual(await other.next(),{t:'hello',role:'host',peer:false});
  host.close();guest.close();other.close();
 }finally{s.stop();}
});
test('forwards text to the other player only, and tells it when a player leaves',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234`);await host.next();
  const guest=await connect(`${s.base}/api/versus?room=ABC234`);await guest.next();await host.next();
  host.send('x'.repeat(2000));host.send(Buffer.from([1,2,3]),{binary:true});host.send('{"t":"s"}');
  assert.deepEqual(await guest.next(),{t:'s'});
  await new Promise(r=>setTimeout(r,30));assert.equal(host.received.length,0);assert.equal(guest.received.length,0);
  guest.close();
  assert.deepEqual(await host.next(),{t:'peer',present:false});
  const next=await connect(`${s.base}/api/versus?room=ABC234`);
  assert.deepEqual(await next.next(),{t:'hello',role:'guest',peer:true});
  host.close();next.close();
  await new Promise(r=>setTimeout(r,30));assert.equal(s.relay.rooms.size,0);
 }finally{s.stop();}
});
test('drops a socket that floods the room',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234`);await host.next();
  const guest=await connect(`${s.base}/api/versus?room=ABC234`);await guest.next();await host.next();
  for(let i=0;i<=MESSAGE_BUDGET+5;i++)host.send('{}');
  const [code]=await once(host,'close');assert.equal(code,4008);
  assert.ok(guest.received.length<=MESSAGE_BUDGET+1);
  guest.close();
 }finally{s.stop();}
});

// 13.50: a player cannot speak as the relay, and dropped frames still count.
test('only JSON objects of a player kind are forwardable',()=>{
 for(const t of RELAY_KINDS)assert.equal(forwardable(JSON.stringify({t,role:'host',peer:true,present:false})),false);
 assert.equal(forwardable('{"t":"s"}'),true);assert.equal(forwardable('{"t":"f","d":20}'),true);
 assert.equal(forwardable('not json'),false);assert.equal(forwardable('[1,2]'),false);assert.equal(forwardable('null'),false);
 assert.equal(forwardable('  { "t" : "peer", "present" : false }  '),false);
});
test('a player posing as the relay is not forwarded: the other never hears a false leave, full or role',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234`);await host.next();
  const guest=await connect(`${s.base}/api/versus?room=ABC234`);await guest.next();await host.next();
  host.send('{"t":"peer","present":false}');host.send('{"t":"hello","role":"host","peer":true}');host.send('{"t":"full"}');
  host.send('{"t":"timeout"}');host.send('{"t":"queued"}');host.send('{"t":"s","l":0}');
  assert.deepEqual(await guest.next(),{t:'s',l:0});
  await new Promise(r=>setTimeout(r,30));assert.equal(guest.received.length,0);
  host.close();guest.close();
 }finally{s.stop();}
});
test('oversized and binary frames count toward the flood budget',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234`);await host.next();
  const guest=await connect(`${s.base}/api/versus?room=ABC234`);await guest.next();await host.next();
  for(let i=0;i<=MESSAGE_BUDGET+5;i++)i%2?host.send(Buffer.from([1,2,3]),{binary:true}):host.send('x'.repeat(2000));
  assert.equal(await host.closed,CLOSE.flood);assert.equal(guest.received.length,0);
  guest.close();
 }finally{s.stop();}
});
test('a party room with one player waiting too long is closed; a full room is not',async()=>{
 let now=0;const s=await start({now:()=>now,loneRoomMs:1000});
 try{
  const lone=await connect(`${s.base}/api/versus?room=ABC234`);await lone.next();
  const host=await connect(`${s.base}/api/versus?room=XYZ789`);await host.next();
  const guest=await connect(`${s.base}/api/versus?room=XYZ789`);await guest.next();await host.next();
  now=999;s.relay.closeLoneRooms();await new Promise(r=>setTimeout(r,30));assert.equal(lone.readyState,WebSocket.OPEN);
  now=1000;s.relay.closeLoneRooms();assert.equal(await lone.closed,CLOSE.noOpponent);
  assert.equal(host.readyState,WebSocket.OPEN);assert.equal(guest.readyState,WebSocket.OPEN);
  // The clock starts again when a player is left alone.
  guest.close();await host.next();now=1500;s.relay.closeLoneRooms();await new Promise(r=>setTimeout(r,30));assert.equal(host.readyState,WebSocket.OPEN);
  now=2000;s.relay.closeLoneRooms();assert.equal(await host.closed,CLOSE.noOpponent);
 }finally{s.stop();}
});

// Security limits.
test('a forged X-Forwarded-For does not get around the per-address socket limit',async()=>{
 const s=await start(),open=[];
 try{
  for(let i=0;i<MAX_SOCKETS_PER_ADDRESS;i++)open.push(await connect(`${s.base}/api/versus?room=RMAB${'ABCDEFGH'[i]}2`,ORIGIN,{'x-forwarded-for':`198.51.100.${i}`}));
  assert.equal(await status(`${s.base}/api/versus?room=RMABZ2`,ORIGIN,{'x-forwarded-for':'198.51.100.99'}),429);
 }finally{for(const ws of open)ws.close();s.stop();}
});
test('an address reconnecting in a loop is turned away for the rest of the minute',async()=>{
 const s=await start({connectsPerMinute:3});
 try{
  for(let i=0;i<3;i++)assert.equal(await status(`${s.base}/api/versus?room=ABC234`),101);
  assert.equal(await status(`${s.base}/api/versus?room=ABC234`),429);
 }finally{s.stop();}
});
test('the relay stops taking sockets at its overall limit',async()=>{
 const s=await start({maxSockets:1});
 try{
  const first=await connect(`${s.base}/api/versus?room=ABC234`);await first.next();
  assert.equal(await status(`${s.base}/api/versus?room=XYZ789`),503);
  first.close();await once(first,'close');await new Promise(r=>setTimeout(r,30));
  assert.equal(s.relay.open,0);assert.equal(await status(`${s.base}/api/versus?room=XYZ789`),101);
 }finally{s.stop();}
});

// Quick match (open rooms): the relay pairs two waiting players by itself.
const QUEUE='/api/versus?queue=1&v=1';
const from=ip=>({'x-real-ip':ip});
test('quick match pairs the two players who waited, the earlier one as host, in a room no code can reach',async()=>{
 const s=await start();
 try{
  const first=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));
  assert.deepEqual(await first.next(),{t:'queued'});assert.equal(s.relay.queued,1);
  const second=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.2'));
  assert.deepEqual(await first.next(),{t:'hello',role:'host',peer:true,open:true});
  assert.deepEqual(await second.next(),{t:'hello',role:'guest',peer:true,open:true});
  assert.equal(s.relay.queued,0);assert.equal(s.relay.rooms.size,1);
  const [code]=[...s.relay.rooms.keys()];assert.match(code,/^open:/);assert.doesNotMatch(code,ROOM_PATTERN);
  first.send('{"t":"s"}');assert.deepEqual(await second.next(),{t:'s'});
  second.send('{"t":"k","l":1}');assert.deepEqual(await first.next(),{t:'k',l:1});
  // A third player waits for someone new instead of entering the match.
  const third=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.3'));
  assert.deepEqual(await third.next(),{t:'queued'});
  first.close();second.close();third.close();
 }finally{s.stop();}
});
test('quick match never pairs a player with itself or with another protocol version',async()=>{
 const s=await start();
 try{
  const a=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));await a.next();
  const tab=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));assert.deepEqual(await tab.next(),{t:'queued'});
  const newer=await connect(`${s.base}/api/versus?queue=1&v=2`,ORIGIN,from('203.0.113.2'));assert.deepEqual(await newer.next(),{t:'queued'});
  assert.equal(s.relay.queued,3);assert.equal(s.relay.rooms.size,0);
  const b=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.3'));
  assert.deepEqual(await a.next(),{t:'hello',role:'host',peer:true,open:true});assert.equal((await b.next()).role,'guest');
  assert.equal(s.relay.queued,2);
  for(const ws of [a,tab,newer,b])ws.close();
 }finally{s.stop();}
});
test('a player who stops searching leaves the queue and is never paired',async()=>{
 const s=await start();
 try{
  const gone=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));await gone.next();
  gone.close();await gone.closed;await new Promise(r=>setTimeout(r,30));
  assert.equal(s.relay.queued,0);assert.equal(s.relay.open,0);
  const next=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.2'));assert.deepEqual(await next.next(),{t:'queued'});
  next.close();
 }finally{s.stop();}
});
test('when a quick-match opponent leaves, the match ends for the other player too',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));await host.next();
  const guest=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.2'));await host.next();await guest.next();
  guest.close();
  assert.deepEqual(await host.next(),{t:'peer',present:false});
  assert.equal(await host.closed,CLOSE.opponentLeft);
  await new Promise(r=>setTimeout(r,30));assert.equal(s.relay.rooms.size,0);assert.equal(s.relay.open,0);
 }finally{s.stop();}
});
test('a player nobody meets is told so when the wait runs out',async()=>{
 const s=await start({queueTimeout:60});
 try{
  const alone=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));assert.deepEqual(await alone.next(),{t:'queued'});
  assert.deepEqual(await alone.next(),{t:'timeout'});
  assert.equal(await alone.closed,CLOSE.noOpponent);assert.equal(s.relay.queued,0);
 }finally{s.stop();}
});
test('quick match turns away bad versions, one address filling the queue, and a full queue',async()=>{
 const s=await start({maxQueue:3}),open=[];
 try{
  assert.equal(await status(`${s.base}/api/versus?queue=1&v=x`),400);
  assert.equal(await status(`${s.base}/api/versus?queue=1`),400);
  for(let i=0;i<MAX_QUEUED_PER_ADDRESS;i++){const ws=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));await ws.next();open.push(ws);}
  assert.equal(await status(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1')),429);
  const other=await connect(`${s.base}/api/versus?queue=1&v=2`,ORIGIN,from('203.0.113.2'));await other.next();open.push(other);
  assert.equal(s.relay.queued,3);
  assert.equal(await status(`${s.base}/api/versus?queue=1&v=3`,ORIGIN,from('203.0.113.3')),503);
  // Party codes still work while the queue is full.
  assert.equal(await status(`${s.base}/api/versus?room=ABC234`,ORIGIN,from('203.0.113.3')),101);
 }finally{for(const ws of open)ws.close();s.stop();}
});
test('a waiting player is not forwarded anywhere and still may not flood',async()=>{
 const s=await start();
 try{
  const waiting=await connect(`${s.base}${QUEUE}`,ORIGIN,from('203.0.113.1'));await waiting.next();
  for(let i=0;i<=MESSAGE_BUDGET+5;i++)waiting.send('{}');
  assert.equal(await waiting.closed,CLOSE.flood);await new Promise(r=>setTimeout(r,30));assert.equal(s.relay.queued,0);
 }finally{s.stop();}
});

// 13.70: seats kept for a broken connection, and the way back into them.
const settle=(ms=30)=>new Promise(r=>setTimeout(r,ms));
test('a player who asked for it gets a seat token and comes back into the same room and role',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234&r=1`);const hello=await host.next();
  assert.equal(hello.role,'host');assert.match(hello.token,/^[0-9a-f-]{36}$/);
  const guest=await connect(`${s.base}/api/versus?room=ABC234&r=1`);const g=await guest.next();await host.next();
  assert.notEqual(g.token,hello.token);
  guest.terminate();
  assert.deepEqual(await host.next(),{t:'peer',present:false,away:true});
  // The seat is taken while it is kept: a third player is turned away.
  const third=await connect(`${s.base}/api/versus?room=ABC234`);assert.deepEqual(await third.next(),{t:'full'});
  const back=await connect(`${s.base}/api/versus?resume=${g.token}`);
  assert.deepEqual(await back.next(),{t:'hello',role:'guest',peer:true,token:g.token,resumed:true});
  assert.deepEqual(await host.next(),{t:'peer',present:true,back:true});
  host.send(JSON.stringify({t:'s',n:1}));assert.deepEqual(await back.next(),{t:'s',n:1});
  back.send(JSON.stringify({t:'s',n:2}));assert.deepEqual(await host.next(),{t:'s',n:2});
  host.close();back.close();
 }finally{s.stop();}
});
test('a kept seat lapses after the wait, and then the other player hears that it left',async()=>{
 const s=await start({resumeMs:60});
 try{
  const host=await connect(`${s.base}/api/versus?queue=1&v=2&r=1`);await host.next();
  const guest=await connect(`${s.base}/api/versus?queue=1&v=2&r=1`,ORIGIN,{'x-real-ip':'203.0.113.9'});const g=await guest.next();await host.next();
  assert.equal(g.open,true);
  guest.terminate();
  assert.deepEqual(await host.next(),{t:'peer',present:false,away:true});
  assert.deepEqual(await host.next(),{t:'peer',present:false});
  assert.equal(await host.closed,CLOSE.opponentLeft);
  const late=await connect(`${s.base}/api/versus?resume=${g.token}`);
  assert.equal(await late.closed,CLOSE.noSeat);
  assert.equal(s.relay.rooms.size,0);
 }finally{s.stop();}
});
test('no seat is kept when a player of the room did not ask, or left on purpose',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234&r=1`);await host.next();
  const old=await connect(`${s.base}/api/versus?room=ABC234`);assert.equal((await old.next()).token,undefined);await host.next();
  old.terminate();
  assert.deepEqual(await host.next(),{t:'peer',present:false});
  const guest=await connect(`${s.base}/api/versus?room=ABC234&r=1`);await guest.next();await host.next();
  guest.close(1000,'left');
  assert.deepEqual(await host.next(),{t:'peer',present:false});
  host.close();
 }finally{s.stop();}
});
test('a resume replaces a socket the relay still thinks is open, and a made-up token gets no seat',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234&r=1`);const h=await host.next();
  const guest=await connect(`${s.base}/api/versus?room=ABC234&r=1`);await guest.next();await host.next();
  const again=await connect(`${s.base}/api/versus?resume=${h.token}`);
  assert.equal((await again.next()).resumed,true);
  assert.deepEqual(await guest.next(),{t:'peer',present:true,back:true});
  await host.closed;await settle();
  // The old socket closing does not free the seat or tell the guest anything.
  assert.equal(guest.received.length,0);
  guest.send(JSON.stringify({t:'s',n:3}));assert.deepEqual(await again.next(),{t:'s',n:3});
  const forged=await connect(`${s.base}/api/versus?resume=00000000-0000-4000-8000-000000000000`);
  assert.equal(await forged.closed,CLOSE.noSeat);
  assert.equal(await status(`${s.base}/api/versus?resume=nope`),400);
  again.close();guest.close();
 }finally{s.stop();}
});
test('the relay answers a check of the connection to the sender only',async()=>{
 const s=await start();
 try{
  const host=await connect(`${s.base}/api/versus?room=ABC234&r=1`);await host.next();
  const guest=await connect(`${s.base}/api/versus?room=ABC234&r=1`);await guest.next();await host.next();
  host.send('{"t":"z"}');assert.deepEqual(await host.next(),{t:'z'});
  await settle();assert.equal(guest.received.length,0);
  assert.equal(forwardable('{"t":"z"}'),false);
  host.close();guest.close();
 }finally{s.stop();}
});
