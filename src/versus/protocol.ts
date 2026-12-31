/**
 * 13.10 real-time 1:1 (versus): the messages two players exchange through the
 * relay room (server/versus-relay on Railway). The relay only forwards text between the two
 * sockets of a room; everything here is checked again on arrival, because the
 * other side is just another browser.
 *
 * Authority: the shooter decides whether its shot hit (it sees the target as
 * rendered on its own screen), the victim decides whether it died. A hit names
 * the victim's life it was aimed at, so a late hit cannot carry into the next
 * round.
 */
import type {GunId,Vec3,WeaponId} from '../engine/types';
import {ARMS,FIRST_TO,VERSUS_MAPS,type Arms,type FirstTo,type MatchSetup,type VersusMap} from './rules';
export {VERSUS_MAPS,type VersusMap} from './rules';

/**
 * 2: greeting, rules, ready, match numbers, match end and latency probes. A page still open on another
 * version is told apart by its greeting (or, for version 1, by not greeting) and is not played against.
 */
export const VERSUS_PROTOCOL=2;
/** Characters of a room code: no 0/O, 1/I/L. */
export const ROOM_ALPHABET='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH=6;
/**
 * How often a player sends its own state (Hz). VWE 3: 40 (was 20), so the other player
 * can be shown about 50 ms less in the past. With shots on top this stays far under the
 * relay's 90 messages a second, and an older 20 Hz peer still works.
 */
export const STATE_RATE=40;
/** Largest message the relay forwards (characters). */
export const MAX_MESSAGE_LENGTH=1024;
/** Largest damage one shot may report (every pellet of a shotgun on one body). */
export const MAX_SHOT_DAMAGE=400;
export type Role='host'|'guest';

/** A player's own state, sent STATE_RATE times a second. */
export interface StateMessage {t:'s';
  /** Life: increases at every respawn. */
  l:number;
  /** Feet position, velocity (m, m/s). */
  p:[number,number,number];v:[number,number,number];
  /** View yaw and pitch (rad), crouch amount 0..1. */
  y:number;x:number;c:number;
  /** 1 alive, 0 dead; 1 playing (pointer locked), 0 paused. */
  a:0|1;g:0|1;
  w:WeaponId;
  /** 1 when off the ground (13.10; an older peer leaves it out). */
  f?:0|1;}
/** A shot: the tracer and, when it struck the other player, the damage. */
export interface ShotMessage {t:'f';o:[number,number,number];i:[number,number,number];w:WeaponId;
  /** Struck zone of the other player, or miss. */
  h:'head'|'body'|'leg'|'miss';d:number;
  /** The victim's life the shooter aimed at. */
  l:number;}
/** The sender died (it was killed in its life `l`). */
export interface DiedMessage {t:'k';l:number;}
/** Greeting, sent when both players are in the room: the sender's protocol version. */
export interface HelloMessage {t:'h';v:number;}
/** Host: the rules on offer. `k` counts changes, `n` the matches started in this room. */
export interface RulesMessage {t:'u';k:number;n:number;setup:MatchSetup;}
/** Ready (or not any more) for match `n` under rules `k`. */
export interface ReadyMessage {t:'r';n:number;k:number;y:0|1;}
/** Host: match `n` starts under these rules. */
export interface GoMessage {t:'go';v:number;n:number;setup:MatchSetup;}
/** The sender's match `n` is over, at its own score. */
export interface EndMessage {t:'e';n:number;w:number;l:number;}
/** Latency probe and its echo. */
export interface PingMessage {t:'p'|'q';i:number;}
export type PeerMessage=StateMessage|ShotMessage|DiedMessage|HelloMessage|RulesMessage|ReadyMessage|GoMessage|EndMessage|PingMessage;
/**
 * From the relay itself. Quick match adds `queued` (waiting for an opponent), `timeout` (nobody
 * came) and `open` on hello (a quick-match room, which ends when either player leaves).
 */
export type RelayMessage={t:'hello';role:Role;peer:boolean;open?:boolean;
  /** 13.72: the seat token to come back with, the greeting of a resumed seat, and the other player away. */
  token?:string;resumed?:boolean;away?:boolean}
  /** 13.72: `away` is a broken connection whose seat the relay keeps; `back` is that player returning. */
  |{t:'peer';present:boolean;away?:boolean;back?:boolean}|{t:'full'}|{t:'queued'}|{t:'timeout'}
  /** 13.72: the relay's answer to this player's check of its own connection. */
  |{t:'z'};
/** 13.72: a seat token from the relay. */
export const SEAT_TOKEN=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isRoomCode(value:unknown):value is string{
  return typeof value==='string'&&value.length===ROOM_CODE_LENGTH&&[...value].every(c=>ROOM_ALPHABET.includes(c));
}
export function normalizeRoomCode(value:string){return value.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,ROOM_CODE_LENGTH);}
/** 13.54: what the join box keeps from typing or a paste: the code from a whole invite link, or the letters and digits typed. */
export function roomCodeFromInput(value:string){const link=/versus=([A-Za-z0-9]{6})/.exec(value);return normalizeRoomCode(link?link[1]:value);}
export function createRoomCode(random:(n:number)=>number=n=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%n;}){
  let code='';for(let i=0;i<ROOM_CODE_LENGTH;i++)code+=ROOM_ALPHABET[random(ROOM_ALPHABET.length)];return code;
}
export function inviteURL(code:string,origin='https://valoprac.trade'){return `${origin}/#versus=${code}`;}
export function roomFromHash(hash:string){const m=/(?:^#|&)versus=([A-Za-z0-9]{6})(?:&|$)/.exec(hash);if(!m)return null;
  const code=normalizeRoomCode(m[1]);return isRoomCode(code)?code:null;}

/** Every equippable id (a test keeps this in step with config/weapons, which the menu bundle does not load). */
export const WIRE_WEAPONS:readonly string[]=['rifleA','rifleB','sheriff','operator','classic','shorty','frenzy','ghost','bandit','stinger','spectre','bucky','judge','bulldog',
  'guardian','warden','marshal','outlaw','ares','odin','knife'];
const finite=(v:unknown,limit:number):v is number=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=limit;
const vec=(v:unknown,limit:number):v is [number,number,number]=>Array.isArray(v)&&v.length===3&&v.every(x=>finite(x,limit));
const life=(v:unknown):v is number=>Number.isInteger(v)&&(v as number)>=0&&(v as number)<1e6;
const weapon=(v:unknown):v is WeaponId=>typeof v==='string'&&WIRE_WEAPONS.includes(v);
const flag=(v:unknown):v is 0|1=>v===0||v===1;
const score=(v:unknown):v is number=>life(v)&&v<100;
/** Rules from the other player: only listed values, and a gun exactly when the rules name one. */
export function parseSetup(value:unknown):MatchSetup|null{
  if(!value||typeof value!=='object')return null;
  const {map,first,arms,gun,head}=value as Record<string,unknown>;
  if(!VERSUS_MAPS.includes(map as VersusMap)||!FIRST_TO.includes(first as FirstTo)||!ARMS.includes(arms as Arms)||typeof head!=='boolean')return null;
  if(arms==='same'?!weapon(gun)||gun==='knife':gun!==null)return null;
  return {map:map as VersusMap,first:first as FirstTo,arms:arms as Arms,gun:gun as GunId|null,head};
}

/** Parses a message from the other player; anything malformed is dropped (null). */
export function parsePeerMessage(raw:unknown):PeerMessage|null{
  if(typeof raw!=='string'||raw.length>MAX_MESSAGE_LENGTH)return null;
  let m:Record<string,unknown>;try{const value:unknown=JSON.parse(raw);if(!value||typeof value!=='object'||Array.isArray(value))return null;m=value as Record<string,unknown>;}catch{return null;}
  switch(m.t){
    case 's':return life(m.l)&&vec(m.p,500)&&vec(m.v,100)&&finite(m.y,1e4)&&finite(m.x,2)&&finite(m.c,1)&&m.c>=0&&flag(m.a)&&flag(m.g)&&weapon(m.w)
      &&(m.f===undefined||flag(m.f))
      ?{t:'s',l:m.l,p:m.p,v:m.v,y:m.y,x:m.x,c:m.c,a:m.a,g:m.g,w:m.w,...(m.f===undefined?{}:{f:m.f})}:null;
    case 'f':return vec(m.o,500)&&vec(m.i,1000)&&weapon(m.w)&&(m.h==='head'||m.h==='body'||m.h==='leg'||m.h==='miss')&&finite(m.d,MAX_SHOT_DAMAGE)&&m.d>=0&&life(m.l)
      ?{t:'f',o:m.o,i:m.i,w:m.w,h:m.h,d:m.h==='miss'?0:m.d,l:m.l}:null;
    case 'k':return life(m.l)?{t:'k',l:m.l}:null;
    case 'h':return life(m.v)?{t:'h',v:m.v}:null;
    case 'u':{const setup=parseSetup(m.setup);return setup&&life(m.k)&&life(m.n)?{t:'u',k:m.k,n:m.n,setup}:null;}
    case 'r':return life(m.n)&&life(m.k)&&flag(m.y)?{t:'r',n:m.n,k:m.k,y:m.y}:null;
    case 'go':{
      // A start from another version says which version it is, like a greeting.
      if(life(m.v)&&m.v!==VERSUS_PROTOCOL)return {t:'h',v:m.v};
      const setup=parseSetup(m.setup);return setup&&life(m.n)&&m.v===VERSUS_PROTOCOL?{t:'go',v:VERSUS_PROTOCOL,n:m.n,setup}:null;}
    case 'e':return life(m.n)&&score(m.w)&&score(m.l)?{t:'e',n:m.n,w:m.w,l:m.l}:null;
    case 'p':case 'q':return life(m.i)?{t:m.t,i:m.i}:null;
    default:return null;
  }
}
export function parseRelayMessage(raw:unknown):RelayMessage|null{
  if(typeof raw!=='string'||raw.length>MAX_MESSAGE_LENGTH)return null;
  try{const m=JSON.parse(raw) as Record<string,unknown>;
    if(m?.t==='hello'&&(m.role==='host'||m.role==='guest')&&typeof m.peer==='boolean')return {t:'hello',role:m.role,peer:m.peer,...(m.open===true?{open:true}:{}),
      ...(typeof m.token==='string'&&SEAT_TOKEN.test(m.token)?{token:m.token}:{}),...(m.resumed===true?{resumed:true}:{}),...(m.away===true?{away:true}:{})};
    if(m?.t==='peer'&&typeof m.present==='boolean')return {t:'peer',present:m.present,...(m.away===true&&!m.present?{away:true}:{}),...(m.back===true&&m.present?{back:true}:{})};
    if(m?.t==='z')return {t:'z'};
    if(m?.t==='full')return {t:'full'};
    if(m?.t==='queued')return {t:'queued'};
    if(m?.t==='timeout')return {t:'timeout'};}catch{/* not a relay message */}
  return null;
}
/** Hit zone names on the wire. */
export function wireZone(zone:string):ShotMessage['h']{return zone==='head'?'head':zone==='torso'||zone==='arm'?'body':zone==='leg'?'leg':'miss';}
const round=(v:number)=>Math.round(v*1000)/1000;
export const wireVec=(v:Vec3):[number,number,number]=>[round(v.x),round(v.y),round(v.z)];
