/**
 * 13.10 real-time 1:1: one player's connection to a relay room.
 *
 * The link sends this player's state STATE_RATE times a second (from a timer,
 * so it keeps going while the training is paused), keeps the other player's
 * recent states and shows them a little in the past, between two received
 * states, as most shooters do. Shots and deaths are passed on as they arrive.
 *
 * VWE 3: how far in the past follows the connection. The link tracks how often
 * states arrive and how much that wobbles, and aims the delay at 1.5 intervals
 * plus 2 wobbles (45 to 150 ms). It starts at INTERPOLATION_DELAY and glides
 * there slowly, so the other player never jumps.
 *
 * Quick match: a link made without a room code waits in the relay's line until
 * the relay pairs it with another player (status searching, then paired). A
 * quick-match room ends when either player leaves (status left), and the relay
 * gives up after a while when nobody comes (status timeout).
 */
import {parsePeerMessage,parseRelayMessage,STATE_RATE,VERSUS_PROTOCOL,type DiedMessage,type GoMessage,type PeerMessage,type Role,type ShotMessage,type StateMessage,
  type VersusMap} from './protocol';
import type {Vec3,WeaponId} from '../engine/types';

/** How far in the past the other player is shown at first (ms). */
export const INTERPOLATION_DELAY=100;
/** Bounds of the adaptive delay (ms). */
export const MIN_INTERPOLATION_DELAY=45,MAX_INTERPOLATION_DELAY=150;
/** How fast the delay may move: ms of delay per ms of time (5%, too little to notice). */
const DELAY_GLIDE=.05;
/** Weight of each new arrival in the interval and wobble averages. */
const ARRIVAL_WEIGHT=.1;
/** Gaps longer than this are a stall (tab hidden, lost network), not timing. */
const ARRIVAL_GAP_LIMIT=500;
/** Longest the last state is carried forward along its velocity (ms). */
const EXTRAPOLATION_LIMIT=100;
/** The other player counts as present while its states keep arriving. */
export const PRESENCE_TIMEOUT=1500;
const BUFFER=24;

export type LinkStatus='connecting'|'searching'|'waiting'|'paired'|'full'|'left'|'timeout'|'closed'|'error';
/** Statuses that end a link for good: the lobby offers a new room or search. */
export const ENDED_STATUSES:readonly LinkStatus[]=['full','left','timeout','closed','error'];
export interface RemoteSample {life:number;position:Vec3;velocity:Vec3;yaw:number;pitch:number;crouch:number;alive:boolean;playing:boolean;weapon:WeaponId;
  /** Off the ground: the sender's flag, or (an older peer) a fast vertical speed. */
  air:boolean;}
/** What the simulation side of a match reads from the link. */
export interface VersusFeed {readonly role:Role;sample(now:number):RemoteSample|null;present(now:number):boolean;
  /** Quick match: the other player left and cannot come back. */
  gone?():boolean;
  /** This player's own connection to the relay ended. */
  lost?():boolean;}
export interface LinkHandlers {shot?:(m:ShotMessage)=>void;died?:(m:DiedMessage)=>void;}
interface Received {at:number;state:StateMessage}
type SocketLike=Pick<WebSocket,'send'|'close'|'readyState'>&{onopen:((e:Event)=>void)|null;onmessage:((e:MessageEvent)=>void)|null;onclose:((e:CloseEvent)=>void)|null;
  onerror:((e:Event)=>void)|null};

const lerp=(a:number,b:number,k:number)=>a+(b-a)*k;
const lerpAngle=(a:number,b:number,k:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*k;
/**
 * The relay server (server/versus-relay), hosted on Railway. VITE_VERSUS_URL overrides it,
 * for example ws://localhost:8080 with a relay running locally.
 */
export const VERSUS_RELAY_URL:string=import.meta.env.VITE_VERSUS_URL||'wss://versus-relay-production.up.railway.app';
export function versusSocketURL(code:string,base:string=VERSUS_RELAY_URL){
  return `${base.replace(/\/+$/,'')}/api/versus?room=${code}`;
}
/** Quick match: the relay's waiting line for this protocol version. */
export function versusQueueURL(base:string=VERSUS_RELAY_URL){
  return `${base.replace(/\/+$/,'')}/api/versus?queue=1&v=${VERSUS_PROTOCOL}`;
}

export class VersusLink implements VersusFeed {
  status:LinkStatus='connecting';role:Role='host';peer=false;
  /** Set when the host started the match (both sides). */
  started:VersusMap|null=null;
  handlers:LinkHandlers={};
  /** Returns this player's state to send, or null to send nothing. */
  provider:(()=>StateMessage|null)|null=null;
  onChange:(()=>void)|null=null;onGo:((m:GoMessage)=>void)|null=null;
  private states:Received[]=[];
  private interval=1000/STATE_RATE;private jitter=0;private delay=INTERPOLATION_DELAY;
  private lastArrival:number|null=null;private lastSample:number|null=null;
  private timer:ReturnType<typeof setInterval>|null=null;private socket:SocketLike;
  /** Quick match: no room code; the relay picks the other player. */
  readonly quick:boolean;
  constructor(readonly code:string|null,socket?:SocketLike,private readonly now:()=>number=()=>performance.now()){
    this.quick=code===null;
    this.socket=socket??new WebSocket(code===null?versusQueueURL():versusSocketURL(code));
    this.socket.onopen=()=>{this.timer??=setInterval(()=>this.tick(),1000/STATE_RATE);};
    this.socket.onmessage=e=>this.receive(e.data);
    // A browser follows a failed connection's error with a close: the error is the one to show.
    this.socket.onclose=()=>{if(this.status!=='full'&&this.status!=='left'&&this.status!=='timeout'&&this.status!=='error')this.set('closed');this.stopTimer();};
    this.socket.onerror=()=>{if(this.status==='connecting')this.set('error');};
  }
  receive(data:unknown){
    const relay=parseRelayMessage(data);
    if(relay){if(relay.t==='queued')this.set('searching');
      else if(relay.t==='timeout')this.set('timeout');
      else if(relay.t==='hello'){this.role=relay.role;this.peer=relay.peer;this.set(relay.peer?'paired':'waiting');}
      else if(relay.t==='peer'){this.peer=relay.present;if(!relay.present){this.states=[];this.lastArrival=null;}
        // A quick-match room cannot be rejoined: the match is over.
        if(!relay.present&&this.quick){this.set('left');return;}
        // A guest who reopens the invite during a match goes straight to the arena.
        if(relay.present&&this.role==='host'&&this.started)this.send({t:'go',map:this.started,v:VERSUS_PROTOCOL});
        this.set(relay.present?'paired':'waiting');}
      else this.set('full');
      return;}
    const m=parsePeerMessage(data);if(!m)return;
    this.handle(m);
  }
  private handle(m:PeerMessage){
    if(m.t==='s'){const at=this.now();this.arrived(at);this.states.push({at,state:m});if(this.states.length>BUFFER)this.states.shift();}
    else if(m.t==='f')this.handlers.shot?.(m);
    else if(m.t==='k')this.handlers.died?.(m);
    else if(m.t==='go'&&this.role==='guest'){this.started=m.map;this.onGo?.(m);this.onChange?.();}
  }
  /** Host: start the match on `map` for both players. */
  go(map:VersusMap){if(this.role!=='host'||!this.peer)return false;this.started=map;this.send({t:'go',map,v:VERSUS_PROTOCOL});this.onChange?.();return true;}
  send(m:PeerMessage){if(this.socket.readyState!==1)return false;try{this.socket.send(JSON.stringify(m));return true;}catch{return false;}}
  tick(){const state=this.provider?.();if(state)this.send(state);}
  /** How far in the past the other player is shown now (ms). */
  get interpolationDelay(){return this.delay;}
  /** The delay the link is gliding toward (ms). */
  targetDelay(){
    return Math.max(MIN_INTERPOLATION_DELAY,Math.min(MAX_INTERPOLATION_DELAY,1.5*this.interval+2*this.jitter));
  }
  private arrived(at:number){
    const last=this.lastArrival;this.lastArrival=at;
    if(last===null)return;
    const gap=at-last;if(gap<0||gap>ARRIVAL_GAP_LIMIT)return;
    this.interval+=(gap-this.interval)*ARRIVAL_WEIGHT;
    this.jitter+=(Math.abs(gap-this.interval)-this.jitter)*ARRIVAL_WEIGHT;
  }
  private glide(now:number){
    const last=this.lastSample;this.lastSample=now;
    if(last===null)return;
    const step=Math.max(0,Math.min(100,now-last))*DELAY_GLIDE,target=this.targetDelay();
    this.delay=this.delay<target?Math.min(target,this.delay+step):Math.max(target,this.delay-step);
  }
  gone(){return this.status==='left';}
  lost(){return this.status==='closed'||this.status==='error';}
  present(now=this.now()){const last=this.states.at(-1);return this.peer&&!!last&&now-last.at<=PRESENCE_TIMEOUT&&last.state.g===1;}
  sample(now=this.now()):RemoteSample|null{
    const list=this.states;if(!this.peer||!list.length)return null;
    this.glide(now);
    const t=now-this.delay;let i=list.length-1;
    while(i>0&&list[i-1].at>=t)i--;
    const b=list[i],a=i>0?list[i-1]:null;
    if(a&&t<b.at&&a.state.l===b.state.l){const k=Math.max(0,Math.min(1,(t-a.at)/Math.max(1,b.at-a.at)));return mix(a.state,b.state,k);}
    // Past the newest state (or before the oldest): carry it a little along its velocity.
    const s=b.state,ahead=Math.max(0,Math.min(EXTRAPOLATION_LIMIT,t-b.at))/1000,moving=s.a===1;
    return {...toSample(s),position:{x:s.p[0]+(moving?s.v[0]*ahead:0),y:s.p[1],z:s.p[2]+(moving?s.v[2]*ahead:0)}};
  }
  close(){this.provider=null;this.handlers={};this.stopTimer();try{this.socket.close(1000,'left');}catch{/* already closed */}this.set('closed');}
  private stopTimer(){if(this.timer){clearInterval(this.timer);this.timer=null;}}
  private set(status:LinkStatus){this.status=status;this.onChange?.();}
}
function toSample(s:StateMessage):RemoteSample{
  return {life:s.l,position:{x:s.p[0],y:s.p[1],z:s.p[2]},velocity:{x:s.v[0],y:s.v[1],z:s.v[2]},yaw:s.y,pitch:s.x,crouch:s.c,alive:s.a===1,playing:s.g===1,weapon:s.w,air:airborne(s)};
}
function mix(a:StateMessage,b:StateMessage,k:number):RemoteSample{
  const later=k>=.5?b:a;
  return {life:b.l,position:{x:lerp(a.p[0],b.p[0],k),y:lerp(a.p[1],b.p[1],k),z:lerp(a.p[2],b.p[2],k)},velocity:{x:lerp(a.v[0],b.v[0],k),y:lerp(a.v[1],b.v[1],k),z:lerp(a.v[2],b.v[2],k)},
    yaw:lerpAngle(a.y,b.y,k),pitch:lerp(a.x,b.x,k),crouch:lerp(a.c,b.c,k),alive:later.a===1,playing:later.g===1,weapon:later.w,air:airborne(later)};
}
function airborne(s:StateMessage){return s.f===undefined?Math.abs(s.v[1])>1:s.f===1;}
