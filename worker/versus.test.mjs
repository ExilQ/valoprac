import {test} from 'node:test';import assert from 'node:assert/strict';
import worker from './cloudflare.js';
import {VersusRoom,MESSAGE_BUDGET} from './versus.js';
// 13.10 real-time 1:1 relay: routing, roles, forwarding, room size and the message budget.
class Socket{constructor(){this.sent=[];this.closed=null;this.attachment=null;}send(t){if(this.closed)throw new Error('closed');this.sent.push(t);}close(code){this.closed=code;}accept(){}
 serializeAttachment(v){this.attachment=structuredClone(v);}deserializeAttachment(){return structuredClone(this.attachment);}}
globalThis.WebSocketPair=class{constructor(){this[0]=new Socket();this[1]=new Socket();}};
const OriginalResponse=globalThis.Response;
// Node's Response rejects status 101; the Workers runtime accepts it with a webSocket.
globalThis.Response=class extends OriginalResponse{constructor(body,init={}){super(body,init.status===101?{...init,status:200}:init);this.webSocket=init.webSocket;this.upgraded=init.status===101;}};
const ctx=()=>{const sockets=[];return {sockets,acceptWebSocket(ws){sockets.push(ws);},getWebSockets(){return sockets.filter(s=>s.closed===null);}};};
const join=async room=>{const r=await room.fetch(new Request('https://valoprac.trade/api/versus?room=ABC234'));return room.ctx.sockets.at(-1);};
const upgrade={headers:{Upgrade:'websocket'}};

test('routes only websocket requests with a valid room code',async()=>{
 const seen=[];const env={ASSETS:{fetch:()=>new Response('x')},VERSUS:{idFromName:n=>{seen.push(n);return n;},get:()=>({fetch:()=>new Response('room')})}};
 assert.equal((await worker.fetch(new Request('https://valoprac.trade/api/versus?room=ABC234'),env)).status,426);
 assert.equal((await worker.fetch(new Request('https://valoprac.trade/api/versus?room=abc',upgrade),env)).status,400);
 assert.equal((await worker.fetch(new Request('https://valoprac.trade/api/versus?room=ABC234',{...upgrade,method:'POST'}),env)).status,405);
 assert.equal(await (await worker.fetch(new Request('https://valoprac.trade/api/versus?room=ABC234',upgrade),env)).text(),'room');
 assert.deepEqual(seen,['ABC234']);
 assert.equal((await worker.fetch(new Request('https://valoprac.trade/api/versus?room=ABC234',upgrade),{ASSETS:env.ASSETS})).status,404);
});
test('makes the first player host, the second guest, and turns away a third',async()=>{
 const room=new VersusRoom(ctx());
 const host=await join(room),guest=await join(room);
 assert.deepEqual(JSON.parse(host.sent[0]),{t:'hello',role:'host',peer:false});
 assert.deepEqual(JSON.parse(guest.sent[0]),{t:'hello',role:'guest',peer:true});
 assert.deepEqual(JSON.parse(host.sent[1]),{t:'peer',present:true});
 const before=room.ctx.sockets.length;const r=await room.fetch(new Request('https://valoprac.trade/api/versus?room=ABC234'));
 assert.equal(room.ctx.sockets.length,before);assert.ok(r.upgraded);
});
test('forwards text to the other player only, and tells it when a player leaves',async()=>{
 const room=new VersusRoom(ctx());const host=await join(room),guest=await join(room);
 room.webSocketMessage(host,'{"t":"s"}');assert.equal(guest.sent.at(-1),'{"t":"s"}');assert.equal(host.sent.length,2);
 room.webSocketMessage(host,'x'.repeat(2000));room.webSocketMessage(host,new ArrayBuffer(4));assert.equal(guest.sent.at(-1),'{"t":"s"}');
 room.webSocketClose(guest);assert.deepEqual(JSON.parse(host.sent.at(-1)),{t:'peer',present:false});
 const next=await join(room);assert.equal(JSON.parse(next.sent[0]).role,'guest');
});
test('drops a socket that floods the room',async()=>{
 const room=new VersusRoom(ctx());const host=await join(room),guest=await join(room);
 for(let i=0;i<=MESSAGE_BUDGET+1;i++)room.webSocketMessage(host,'{}');
 assert.equal(host.closed,4008);assert.ok(guest.sent.length<=MESSAGE_BUDGET+1);
});
