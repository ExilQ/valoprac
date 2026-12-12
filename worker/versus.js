// 13.10 real-time 1:1: a relay room for two players.
// GET /api/versus?room=CODE with `Upgrade: websocket` joins room CODE. The
// first socket is the host, the second the guest; a third is told the room is
// full. The room forwards each text message to the other socket unchanged and
// reads none of them: players check what they receive (src/versus/protocol.ts).
// The room uses the WebSocket hibernation API, so an idle room costs nothing,
// and keeps no storage. A plain class (not `cloudflare:workers`' DurableObject)
// so Node can import this module in tests.

export const ROOM_PATTERN=/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
export const MAX_MESSAGE_LENGTH=1024;
/** Messages a socket may send per second before the room drops it. */
export const MESSAGE_BUDGET=90;

/** Routes /api/versus to the room named by ?room=. */
export async function handleVersus(request,env,plain){
 const url=new URL(request.url),room=url.searchParams.get('room')??'';
 if(!env.VERSUS)return plain(404,'이 주소에서는 실시간 대결을 제공하지 않습니다.',request.method);
 if(request.method!=='GET')return plain(405,'허용하지 않는 요청입니다.',request.method,{Allow:'GET'});
 if((request.headers.get('upgrade')??'').toLowerCase()!=='websocket')return plain(426,'웹소켓 연결이 필요합니다.',request.method,{Upgrade:'websocket'});
 if(!ROOM_PATTERN.test(room))return plain(400,'방 코드가 올바르지 않습니다.',request.method);
 return env.VERSUS.get(env.VERSUS.idFromName(room)).fetch(request);
}

export class VersusRoom {
 constructor(ctx){this.ctx=ctx;}
 async fetch(){
  const pair=new WebSocketPair(),[client,server]=Object.values(pair),others=open(this.ctx);
  if(others.length>=2){server.accept();server.send(JSON.stringify({t:'full'}));server.close(4001,'full');return new Response(null,{status:101,webSocket:client});}
  const role=others.some(ws=>ws.deserializeAttachment()?.role==='host')?'guest':'host';
  this.ctx.acceptWebSocket(server);
  server.serializeAttachment({role,second:0,count:0});
  server.send(JSON.stringify({t:'hello',role,peer:others.length>0}));
  for(const ws of others)safeSend(ws,JSON.stringify({t:'peer',present:true}));
  return new Response(null,{status:101,webSocket:client});
 }
 webSocketMessage(ws,message){
  if(typeof message!=='string'||message.length>MAX_MESSAGE_LENGTH)return;
  const state=ws.deserializeAttachment()??{role:'guest',second:0,count:0},second=Math.floor(Date.now()/1000);
  if(state.second!==second){state.second=second;state.count=0;}
  if(++state.count>MESSAGE_BUDGET){ws.close(4008,'too many messages');return;}
  ws.serializeAttachment(state);
  for(const other of open(this.ctx))if(other!==ws)safeSend(other,message);
 }
 webSocketClose(ws){this.leave(ws);}
 webSocketError(ws){this.leave(ws);}
 leave(ws){
  for(const other of open(this.ctx))if(other!==ws)safeSend(other,JSON.stringify({t:'peer',present:false}));
  try{ws.close(1000,'left');}catch{/* already closed */}
 }
}
/** Sockets of the room that are not closing (2) or closed (3). */
function open(ctx){return ctx.getWebSockets().filter(ws=>ws.readyState!==2&&ws.readyState!==3);}
function safeSend(ws,text){try{ws.send(text);}catch{/* the socket is closing */}}
