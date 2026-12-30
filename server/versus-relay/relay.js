// 13.10 real-time 1:1 relay rooms, served from Railway (server.js).
// A WebSocket at /api/versus?room=CODE joins room CODE (a party code). The first
// socket is the host, the second the guest; a third is told the room is full.
// A WebSocket at /api/versus?queue=1&v=VERSION enters quick match: the relay
// pairs it with the player who has waited longest on the same protocol version
// (the earlier one hosts) in a room nobody else can join, or tells it to wait.
// The room forwards each text message to the other socket unchanged. It reads only
// the kind of each message, to drop any that pose as the relay's own (13.50); the
// players check the rest of what they receive (src/versus/protocol.ts). Rooms and
// the queue live in memory only.
// 13.72: a page that asks for it (r=1) gets a seat token in its greeting. When its
// connection breaks during a room whose players all asked, the relay keeps the seat
// for RESUME_MS and tells the other player it is away; the page comes back at
// /api/versus?resume=TOKEN into the same room and role. A page can also ask the relay
// whether its own connection still works (ALIVE), apart from the other player.
import {randomUUID} from 'node:crypto';
import {WebSocketServer} from 'ws';
import {clientAddress,limitKey,RateWindow,MAX_SOCKETS,CONNECTS_PER_MINUTE} from './limits.js';
export {clientAddress,limitKey,MAX_SOCKETS,CONNECTS_PER_MINUTE};

export const ROOM_PATTERN=/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
/** Protocol version a quick-match player speaks; only equal versions are paired. */
export const VERSION_PATTERN=/^[0-9]{1,3}$/;
export const MAX_MESSAGE_LENGTH=1024;
/** Messages a socket may send per second before the room drops it. */
export const MESSAGE_BUDGET=90;
/** Open sockets one address may hold at once. */
export const MAX_SOCKETS_PER_ADDRESS=8;
export const MAX_ROOMS=5000;
/** Quick match: players one address may have waiting at once (a shared network, two tabs). */
export const MAX_QUEUED_PER_ADDRESS=2;
/** Quick match: players waiting across the relay. */
export const MAX_QUEUE=2000;
/** Quick match: how long a player waits before the relay gives up (ms). */
export const QUEUE_TIMEOUT_MS=120000;
/** Close codes the client reads. */
export const CLOSE={full:4001,opponentLeft:4002,noOpponent:4003,noSeat:4004,flood:4008};
/** 13.72: how long the relay keeps a seat for a player whose connection broke (ms). */
export const RESUME_MS=20000;
/** 13.72: seat tokens are random UUIDs. */
export const TOKEN_PATTERN=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** 13.72: a player's check of its own connection; the relay answers the sender with the same text. */
export const ALIVE='{"t":"z"}';
export const PATHS=new Set(['/api/versus','/versus']);
export const DEFAULT_ORIGINS=['https://valoprac.trade','https://www.valoprac.trade'];
const HEARTBEAT_MS=25000;
/** 13.50: how long a party room may hold one player waiting for a friend (ms). */
export const LONE_ROOM_MS=15*60000;
/**
 * 13.50: kinds only the relay itself sends. A player's message of one of these kinds
 * is dropped: forwarded, it would read as the relay saying the opponent left, the
 * room is full or the roles changed.
 */
export const RELAY_KINDS=new Set(['hello','peer','full','queued','timeout','z']);
/** True when a player's text may be forwarded: a JSON object whose kind is not the relay's. */
export function forwardable(text){
 let m;try{m=JSON.parse(text);}catch{return false;}
 return !!m&&typeof m==='object'&&!Array.isArray(m)&&!RELAY_KINDS.has(m.t);
}

/** Origins allowed to open a room: ALLOWED_ORIGINS (comma separated) or the site's own. */
export function allowedOrigins(value=process.env.ALLOWED_ORIGINS){
 const list=(value??'').split(',').map(s=>s.trim().replace(/\/+$/,'')).filter(Boolean);
 return new Set(list.length?list:DEFAULT_ORIGINS);
}
const LOCAL=/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Attaches the relay to an http.Server. Returns {rooms, open, queued, close}.
 * options.origins: Set of allowed Origin values; options.allowLocal lets
 * localhost pages connect (development).
 */
export function attachRelay(server,{origins=allowedOrigins(),allowLocal=process.env.ALLOW_LOCAL_ORIGINS==='1',now=()=>Date.now(),maxSockets=MAX_SOCKETS,
 connectsPerMinute=CONNECTS_PER_MINUTE,queueTimeout=QUEUE_TIMEOUT_MS,maxQueue=MAX_QUEUE,loneRoomMs=LONE_ROOM_MS,resumeMs=RESUME_MS}={}){
 const rooms=new Map(),perAddress=new Map(),queuedPerAddress=new Map(),connects=new RateWindow(connectsPerMinute,{now});
 /** 13.72: seat token -> player, for players who asked to come back after a broken connection. */
 const seats=new Map();
 /** Quick-match lines, one per protocol version, oldest first; and every open socket. */
 const lines=new Map(),members=new Set();
 let open=0,queued=0;
 const wss=new WebSocketServer({noServer:true,maxPayload:MAX_MESSAGE_LENGTH*4,perMessageDeflate:false});
 const reject=(socket,status,text)=>{
  const body=Buffer.from(text,'utf8');
  socket.end(`HTTP/1.1 ${status} ${STATUS[status]}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`+body.toString('latin1'),'latin1');
 };
 server.on('upgrade',(request,socket,head)=>{
  socket.on('error',()=>{});
  let url;try{url=new URL(request.url??'/','http://relay');}catch{return reject(socket,400,'잘못된 주소입니다.');}
  if(!PATHS.has(url.pathname))return reject(socket,404,'주소를 찾을 수 없습니다.');
  if(request.method!=='GET')return reject(socket,405,'허용하지 않는 요청입니다.');
  const origin=(request.headers.origin??'').replace(/\/+$/,'');
  if(!origins.has(origin)&&!(allowLocal&&LOCAL.test(origin)))return reject(socket,403,'허용하지 않는 사이트입니다.');
  const resume=url.searchParams.get('resume');
  if(resume!==null&&!TOKEN_PATTERN.test(resume))return reject(socket,400,'재접속 정보가 올바르지 않습니다.');
  const quick=url.searchParams.has('queue'),room=url.searchParams.get('room')??'',version=url.searchParams.get('v')??'',resumable=url.searchParams.get('r')==='1';
  if(resume!==null){/* checked above */}
  else if(quick&&!VERSION_PATTERN.test(version))return reject(socket,400,'대결 버전이 올바르지 않습니다.');
  else if(!quick&&!ROOM_PATTERN.test(room))return reject(socket,400,'방 코드가 올바르지 않습니다.');
  // 13.50: limits count an IPv6 network (/64) as one address; a single line hands out millions.
  const address=limitKey(clientAddress(request.headers,request.socket.remoteAddress));
  // a bot reconnecting in a loop, or opening sockets from many rooms, is turned away here.
  if(!connects.allow(address))return reject(socket,429,'연결이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.');
  if((perAddress.get(address)??0)>=MAX_SOCKETS_PER_ADDRESS)return reject(socket,429,'연결이 너무 많습니다.');
  if(open>=maxSockets)return reject(socket,503,'지금은 연결이 많습니다. 잠시 뒤 다시 시도해 주세요.');
  if(resume!==null){/* the seat is already counted */}
  else if(quick){
   if((queuedPerAddress.get(address)??0)>=MAX_QUEUED_PER_ADDRESS)return reject(socket,429,'이 연결에서 이미 상대를 찾고 있습니다.');
   if(queued>=maxQueue||rooms.size>=MAX_ROOMS)return reject(socket,503,'지금은 자동찾기를 쓸 수 없습니다. 잠시 뒤 다시 시도해 주세요.');
  }
  else if(!rooms.has(room)&&rooms.size>=MAX_ROOMS)return reject(socket,503,'지금은 방을 더 열 수 없습니다.');
  wss.handleUpgrade(request,socket,head,ws=>{
   if(resume!==null){rejoin(ws,address,resume);return;}
   const member=track(ws,address,resumable);if(quick)enqueue(member,version);else join(member,room);});
 });

 /** A new player, with its first socket. */
 function track(ws,address,resumable){
  const member={ws:null,address,role:null,room:null,queue:null,second:0,count:0,alive:true,resumable,token:resumable?randomUUID():null,held:null};
  members.add(member);if(member.token)seats.set(member.token,member);
  bind(member,ws,address);
  return member;
 }
 /** Counts a socket and forwards what it sends to the other player of its room. A resume binds a new socket to the same player. */
 function bind(member,ws,address){
  perAddress.set(address,(perAddress.get(address)??0)+1);open++;
  member.ws=ws;member.alive=true;
  ws.on('error',()=>{});
  ws.on('pong',()=>{if(member.ws===ws)member.alive=true;});
  ws.on('message',(data,isBinary)=>{
   if(member.ws!==ws)return;
   // 13.50: every frame counts toward the budget, the ones dropped below too.
   const second=Math.floor(now()/1000);
   if(member.second!==second){member.second=second;member.count=0;}
   if(++member.count>MESSAGE_BUDGET){ws.close(CLOSE.flood,'too many messages');return;}
   if(isBinary)return;
   const text=data.toString('utf8');
   // 13.72: the player checks its own connection; only it hears the answer.
   if(text===ALIVE){safeSend(ws,ALIVE);return;}
   if(text.length>MAX_MESSAGE_LENGTH||!forwardable(text))return;
   // A player still waiting in the queue has nobody to talk to; one whose seat is kept hears nothing.
   if(member.room)for(const other of member.room.members)if(other!==member&&other.ws&&other.ws.readyState===1)safeSend(other.ws,text);
  });
  ws.on('close',code=>{
   open--;
   const n=(perAddress.get(address)??1)-1;if(n>0)perAddress.set(address,n);else perAddress.delete(address);
   // A resume already put a newer socket in this seat.
   if(member.ws!==ws)return;
   member.ws=null;dequeue(member);
   // A page that closed on purpose (1000) or flooded the room does not get its seat kept.
   if(code!==1000&&code!==CLOSE.flood&&hold(member))return;
   release(member);
  });
 }
 /** The player is gone for good. */
 function release(member){
  if(member.held){clearTimeout(member.held);member.held=null;}
  members.delete(member);if(member.token)seats.delete(member.token);leave(member);
 }
 /**
  * 13.72: keeps a broken player's seat for a while when everyone in its room can come back;
  * the other player hears that it is away, not gone. True when the seat is kept.
  */
 function hold(member){
  const room=member.room;
  if(!member.token||!room||[...room.members].some(m=>!m.resumable))return false;
  member.held=setTimeout(()=>{member.held=null;if(!member.ws)release(member);},resumeMs);
  member.held.unref?.();
  for(const other of room.members)if(other!==member)safeSend(other.ws,JSON.stringify({t:'peer',present:false,away:true}));
  return true;
 }
 /** 13.72: a player comes back with its seat token, into the same room and role. */
 function rejoin(ws,address,token){
  const member=seats.get(token);
  if(!member||!member.room){ws.on('error',()=>{});ws.close(CLOSE.noSeat,'no seat');return;}
  const old=member.ws,room=member.room;
  if(member.held){clearTimeout(member.held);member.held=null;}
  bind(member,ws,address);
  // The relay may not have seen the old connection break yet: the new one replaces it.
  if(old)try{old.terminate();}catch{/* closed */}
  const others=[...room.members].filter(m=>m!==member);
  safeSend(ws,JSON.stringify({t:'hello',role:member.role,peer:others.length>0,...(room.open?{open:true}:{}),token,resumed:true,
   ...(others.some(m=>!m.ws)?{away:true}:{})}));
  for(const other of others)safeSend(other.ws,JSON.stringify({t:'peer',present:true,back:true}));
 }

 /** Party code: joins room `code` as host or guest, or is turned away when two are in it. */
 function join(member,code){
  // 13.72: a kept seat is taken, though nobody is connected to it.
  let room=rooms.get(code);const others=room?[...room.members].filter(m=>m.held||m.ws?.readyState===1):[];
  if(others.length>=2){safeSend(member.ws,JSON.stringify({t:'full'}));member.ws.close(CLOSE.full,'full');return;}
  if(!room){room={code,members:new Set(),open:false,aloneSince:null};rooms.set(code,room);}
  member.role=others.some(m=>m.role==='host')?'guest':'host';member.room=room;room.members.add(member);
  room.aloneSince=room.members.size===1?now():null;
  safeSend(member.ws,JSON.stringify({t:'hello',role:member.role,peer:others.length>0,...(member.token?{token:member.token}:{}),...(others.some(m=>!m.ws)?{away:true}:{})}));
  for(const other of others)safeSend(other.ws,JSON.stringify({t:'peer',present:true}));
 }

 /**
  * Quick match: pairs the player with the one who has waited longest on the same
  * version, from another address (two tabs of one player never meet), or makes it wait.
  */
 function enqueue(member,version){
  const line=lines.get(version)??[];
  const partner=line.find(m=>m.address!==member.address&&m.ws.readyState===1);
  if(partner){dequeue(partner);pair(partner,member);return;}
  const entry={version,timer:null};member.queue=entry;
  line.push(member);lines.set(version,line);queued++;
  queuedPerAddress.set(member.address,(queuedPerAddress.get(member.address)??0)+1);
  entry.timer=setTimeout(()=>{
   if(member.queue!==entry)return;
   dequeue(member);safeSend(member.ws,JSON.stringify({t:'timeout'}));member.ws.close(CLOSE.noOpponent,'no opponent');
  },queueTimeout);
  entry.timer.unref?.();
  safeSend(member.ws,JSON.stringify({t:'queued'}));
 }
 function dequeue(member){
  const entry=member.queue;if(!entry)return;
  member.queue=null;clearTimeout(entry.timer);queued--;
  const line=lines.get(entry.version),i=line?line.indexOf(member):-1;
  if(i>=0)line.splice(i,1);
  if(line&&!line.length)lines.delete(entry.version);
  const n=(queuedPerAddress.get(member.address)??1)-1;if(n>0)queuedPerAddress.set(member.address,n);else queuedPerAddress.delete(member.address);
 }
 /** Opens a room for two queued players. Its name is no party code, so nobody can join it. */
 function pair(host,guest){
  let code;do code=`open:${randomUUID()}`;while(rooms.has(code));
  const room={code,members:new Set([host,guest]),open:true,aloneSince:null};rooms.set(code,room);
  host.role='host';guest.role='guest';host.room=guest.room=room;
  for(const m of [host,guest])safeSend(m.ws,JSON.stringify({t:'hello',role:m.role,peer:true,open:true,...(m.token?{token:m.token}:{})}));
 }

 /**
  * A player left its room. In a party room the other may wait for a rejoin; a quick-match
  * room cannot be rejoined, so it ends and the other player is let go.
  */
 function leave(member){
  const room=member.room;if(!room||!room.members.delete(member))return;
  member.room=null;
  for(const other of room.members){
   safeSend(other.ws,JSON.stringify({t:'peer',present:false}));
   if(room.open){other.room=null;if(other.ws)other.ws.close(CLOSE.opponentLeft,'opponent left');else release(other);}
  }
  if(room.open)room.members.clear();
  if(room.members.size===1)room.aloneSince=now();
  if(!room.members.size&&rooms.get(room.code)===room)rooms.delete(room.code);
 }

 // Drops sockets whose browser went away without closing (sleep, lost network), waiting ones too.
 const heartbeat=setInterval(()=>{
  for(const m of members){
   if(!m.ws)continue;
   if(!m.alive){m.ws.terminate();continue;}
   m.alive=false;try{m.ws.ping();}catch{/* closing */}
  }
  closeLoneRooms();
 },HEARTBEAT_MS);
 /** 13.50: a party room where one player has waited alone too long is closed, so idle seats cannot fill the relay. */
 function closeLoneRooms(){
  const t=now();
  for(const room of rooms.values())if(!room.open&&room.members.size===1&&room.aloneSince!==null&&t-room.aloneSince>=loneRoomMs)
   for(const m of room.members)if(m.ws)m.ws.close(CLOSE.noOpponent,'nobody came');
 }
 heartbeat.unref?.();
 return {rooms,closeLoneRooms,get open(){return open;},get queued(){return queued;},
  close(){clearInterval(heartbeat);for(const m of members){if(m.queue)clearTimeout(m.queue.timer);if(m.held)clearTimeout(m.held);}for(const c of wss.clients)c.terminate();wss.close();}};
}

function safeSend(ws,text){try{if(ws&&ws.readyState===1)ws.send(text);}catch{/* the socket is closing */}}
const STATUS={400:'Bad Request',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',429:'Too Many Requests',503:'Service Unavailable'};
