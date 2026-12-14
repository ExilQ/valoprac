// 13.10 real-time 1:1 relay rooms, served from Railway (server.js).
// A WebSocket at /api/versus?room=CODE joins room CODE. The first socket is the
// host, the second the guest; a third is told the room is full. The room
// forwards each text message to the other socket unchanged and reads none of
// them: players check what they receive (src/versus/protocol.ts). Rooms live
// in memory only and disappear when their last player leaves.
import {WebSocketServer} from 'ws';
import {clientAddress,RateWindow,MAX_SOCKETS,CONNECTS_PER_MINUTE} from './limits.js';
export {clientAddress,MAX_SOCKETS,CONNECTS_PER_MINUTE};

export const ROOM_PATTERN=/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
export const MAX_MESSAGE_LENGTH=1024;
/** Messages a socket may send per second before the room drops it. */
export const MESSAGE_BUDGET=90;
/** Open sockets one address may hold at once. */
export const MAX_SOCKETS_PER_ADDRESS=8;
export const MAX_ROOMS=5000;
export const PATHS=new Set(['/api/versus','/versus']);
export const DEFAULT_ORIGINS=['https://valoprac.trade','https://www.valoprac.trade'];
const HEARTBEAT_MS=25000;

/** Origins allowed to open a room: ALLOWED_ORIGINS (comma separated) or the site's own. */
export function allowedOrigins(value=process.env.ALLOWED_ORIGINS){
 const list=(value??'').split(',').map(s=>s.trim().replace(/\/+$/,'')).filter(Boolean);
 return new Set(list.length?list:DEFAULT_ORIGINS);
}
const LOCAL=/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

/**
 * Attaches the relay to an http.Server. Returns {rooms, close}.
 * options.origins: Set of allowed Origin values; options.allowLocal lets
 * localhost pages connect (development).
 */
export function attachRelay(server,{origins=allowedOrigins(),allowLocal=process.env.ALLOW_LOCAL_ORIGINS==='1',now=()=>Date.now(),maxSockets=MAX_SOCKETS,connectsPerMinute=CONNECTS_PER_MINUTE}={}){
 const rooms=new Map(),perAddress=new Map(),connects=new RateWindow(connectsPerMinute,{now});
 let open=0;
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
  const room=url.searchParams.get('room')??'';
  if(!ROOM_PATTERN.test(room))return reject(socket,400,'방 코드가 올바르지 않습니다.');
  const address=clientAddress(request.headers,request.socket.remoteAddress);
  // a bot reconnecting in a loop, or opening sockets from many rooms, is turned away here.
  if(!connects.allow(address))return reject(socket,429,'연결이 너무 많습니다. 잠시 뒤 다시 시도해 주세요.');
  if((perAddress.get(address)??0)>=MAX_SOCKETS_PER_ADDRESS)return reject(socket,429,'연결이 너무 많습니다.');
  if(open>=maxSockets)return reject(socket,503,'지금은 연결이 많습니다. 잠시 뒤 다시 시도해 주세요.');
  if(!rooms.has(room)&&rooms.size>=MAX_ROOMS)return reject(socket,503,'지금은 방을 더 열 수 없습니다.');
  wss.handleUpgrade(request,socket,head,ws=>join(ws,room,address));
 });

 function join(ws,code,address){
  perAddress.set(address,(perAddress.get(address)??0)+1);open++;
  ws.on('close',()=>{open--;const n=(perAddress.get(address)??1)-1;if(n>0)perAddress.set(address,n);else perAddress.delete(address);});
  ws.on('error',()=>{});
  const members=rooms.get(code)??new Set(),others=[...members].filter(m=>m.ws.readyState===1);
  if(others.length>=2){safeSend(ws,JSON.stringify({t:'full'}));ws.close(4001,'full');return;}
  const role=others.some(m=>m.role==='host')?'guest':'host';
  const member={ws,role,second:0,count:0,alive:true};
  members.add(member);rooms.set(code,members);
  safeSend(ws,JSON.stringify({t:'hello',role,peer:others.length>0}));
  for(const other of others)safeSend(other.ws,JSON.stringify({t:'peer',present:true}));
  ws.on('pong',()=>{member.alive=true;});
  ws.on('message',(data,isBinary)=>{
   if(isBinary)return;
   const text=data.toString('utf8');if(text.length>MAX_MESSAGE_LENGTH)return;
   const second=Math.floor(now()/1000);
   if(member.second!==second){member.second=second;member.count=0;}
   if(++member.count>MESSAGE_BUDGET){ws.close(4008,'too many messages');return;}
   for(const other of members)if(other!==member&&other.ws.readyState===1)safeSend(other.ws,text);
  });
  ws.on('close',()=>{
   if(!members.delete(member))return;
   for(const other of members)safeSend(other.ws,JSON.stringify({t:'peer',present:false}));
   if(!members.size&&rooms.get(code)===members)rooms.delete(code);
  });
 }

 // Drops sockets whose browser went away without closing (sleep, lost network).
 const heartbeat=setInterval(()=>{
  for(const members of rooms.values())for(const m of members){
   if(!m.alive){m.ws.terminate();continue;}
   m.alive=false;try{m.ws.ping();}catch{/* closing */}
  }
 },HEARTBEAT_MS);
 heartbeat.unref?.();
 return {rooms,get open(){return open;},close(){clearInterval(heartbeat);for(const c of wss.clients)c.terminate();wss.close();}};
}

function safeSend(ws,text){try{if(ws.readyState===1)ws.send(text);}catch{/* the socket is closing */}}
const STATUS={400:'Bad Request',403:'Forbidden',404:'Not Found',405:'Method Not Allowed',429:'Too Many Requests',503:'Service Unavailable'};
