import {test} from 'node:test';import assert from 'node:assert/strict';
import http from 'node:http';import {once} from 'node:events';
import {WebSocket} from 'ws';
import {attachRelay,MESSAGE_BUDGET,MAX_SOCKETS_PER_ADDRESS,allowedOrigins} from './relay.js';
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
