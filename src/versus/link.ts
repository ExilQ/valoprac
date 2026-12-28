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
 *
 * Version 2: once both players are in the room they greet each other with their
 * protocol version. The host offers rules, both say they are ready, and the host
 * starts match after match in the same room. The link also measures the round
 * trip between the players once a second and notices when the other falls silent.
 */
import {parsePeerMessage,parseRelayMessage,STATE_RATE,VERSUS_PROTOCOL,type DiedMessage,type GoMessage,type PeerMessage,type Role,type RulesMessage,
  type ShotMessage,type StateMessage,type VersusMap} from './protocol';
import {DEFAULT_SETUP,quickSetup,sameSetup,type MatchSetup} from './rules';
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
/** How often the round trip is measured (ms), and how many of the last measurements count (their median). */
export const PING_INTERVAL=1000;
const PING_SAMPLES=5;
/** Above this round trip (ms) the player is warned. */
export const LATENCY_WARNING=150;
/** Nothing at all from the other player for this long ends the match (ms). */
export const SILENCE_LIMIT=10_000;
/**
 * 13.50: longest the other player may stay paused at once during a match, and in all (ms).
 * Past either, the match ends unfinished, so a hidden tab cannot hold a match forever.
 */
export const PAUSE_LIMIT=30_000,PAUSE_TOTAL=90_000;
/** 13.50: a shot counts only with a weapon the other player's states showed this recently (ms). */
export const WIELD_WINDOW=300;
/** A page on version 1 never greets: how long to wait for the greeting (ms). */
export const GREETING_LIMIT=6000;
/** Most messages of a kind taken per second, and in one burst; the rest are dropped. */
const RATE_LIMITS:Partial<Record<PeerMessage['t'],[rate:number,burst:number]>>={h:[1,4],u:[10,20],r:[5,10],go:[2,5],e:[2,5],p:[3,6],q:[3,6]};

export type LinkStatus='connecting'|'searching'|'waiting'|'paired'|'full'|'left'|'timeout'|'closed'|'error'|'outdated';
/** Statuses that end a link for good: the lobby offers a new room or search. */
export const ENDED_STATUSES:readonly LinkStatus[]=['full','left','timeout','closed','error','outdated'];
/** Why a match stopped before its last round: the other player left it, or a connection broke. */
export type EndReason='opponent'|'connection';
export interface RemoteSample {life:number;position:Vec3;velocity:Vec3;yaw:number;pitch:number;crouch:number;alive:boolean;playing:boolean;weapon:WeaponId;
  /** Off the ground: the sender's flag, or (an older peer) a fast vertical speed. */
  air:boolean;}
/** What the simulation side of a match reads from the link. */
export interface VersusFeed {readonly role:Role;readonly setup?:MatchSetup;sample(now:number):RemoteSample|null;present(now:number):boolean;
  /** Quick match: the other player left and cannot come back. */
  gone?():boolean;
  /** This player's own connection to the relay ended. */
  lost?():boolean;
  /** Round trip to the other player (ms), or null before the first measurement. */
  latency?(now:number):number|null;
  /** 13.50: the other player is playing (not paused) and alive by its latest state; its shots count only then. */
  active?(now?:number):boolean;
  /** 13.50: the other player's recent states show it holding `weapon`. */
  wields?(weapon:WeaponId,now?:number):boolean;}
export interface LinkHandlers {shot?:(m:ShotMessage)=>void;died?:(m:DiedMessage)=>void;
  /** The match cannot go on, or the other player finished it. */
  over?:(reason:EndReason)=>void;}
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
  /** Set when the host started the match (both sides); cleared when this player's match ends. */
  started:VersusMap|null=null;
  /** The rules on offer, and those of the match once it started. */
  setup:MatchSetup={...DEFAULT_SETUP};
  /** Matches started in this room. */
  match=0;
  /** Each player's word that it wants the next match under the current rules. */
  ready=false;peerReady=false;
  /** The other player greeted with this version. */
  compatible=false;
  /** Whose page is old when the versions differ. */
  outdated:'self'|'peer'|null=null;
  /** Why the running match stopped, once it did. */
  ended:EndReason|null=null;
  handlers:LinkHandlers={};
  /** Returns this player's state to send, or null to send nothing. */
  provider:(()=>StateMessage|null)|null=null;
  onChange:(()=>void)|null=null;onGo:((m:GoMessage)=>void)|null=null;
  private states:Received[]=[];
  private interval=1000/STATE_RATE;private jitter=0;private delay=INTERPOLATION_DELAY;
  private revision=0;private offered:RulesMessage|null=null;private greeting:ReturnType<typeof setTimeout>|null=null;
  private heardAt=0;private pingAt=-Infinity;private pingId=0;private readonly pings=new Map<number,number>();private trips:number[]=[];
  private readonly budgets=new Map<PeerMessage['t'],{left:number;at:number}>();
  private lastArrival:number|null=null;private lastSample:number|null=null;
  /** 13.50: the relay greets each socket once; later relay-looking messages are not believed. */
  private helloSeen=false;
  /** 13.50: when the other player's states began to say paused in this match, and its paused time before that (ms). */
  private pausedSince:number|null=null;private pausedTotal=0;
  private timer:ReturnType<typeof setInterval>|null=null;private socket:SocketLike;
  /** Quick match: no room code; the relay picks the other player. */
  readonly quick:boolean;
  constructor(readonly code:string|null,socket?:SocketLike,private readonly now:()=>number=()=>performance.now()){
    this.quick=code===null;
    this.socket=socket??new WebSocket(code===null?versusQueueURL():versusSocketURL(code));
    this.socket.onopen=()=>{this.timer??=setInterval(()=>this.tick(),1000/STATE_RATE);};
    this.socket.onmessage=e=>this.receive(e.data);
    // A browser follows a failed connection's error with a close: the error is the one to show.
    this.socket.onclose=()=>{this.stopTimer();this.end('connection');if(!ENDED_STATUSES.includes(this.status))this.set('closed');};
    this.socket.onerror=()=>{if(this.status==='connecting')this.set('error');};
  }
  receive(data:unknown){
    const relay=parseRelayMessage(data);
    if(relay){
      // 13.50: the relay drops players' messages of its kinds; this page also never believes a second
      // greeting, or a wait, timeout or full room once it is in a room.
      if(relay.t==='hello'?this.helloSeen:relay.t!=='peer'&&(this.helloSeen||(relay.t!=='full'&&!this.quick)))return;
      if(relay.t==='queued')this.set('searching');
      else if(relay.t==='timeout')this.set('timeout');
      else if(relay.t==='hello'){this.helloSeen=true;this.role=relay.role;this.peer=relay.peer;if(relay.peer)this.greet();this.set(relay.peer?'paired':'waiting');}
      else if(relay.t==='peer'){this.peer=relay.present;if(!relay.present){this.clearStates();this.forgetPeer();this.end('opponent');}
        // A quick-match room cannot be rejoined: the match is over.
        if(!relay.present&&this.quick){this.set('left');return;}
        if(relay.present)this.greet();
        this.set(relay.present?'paired':'waiting');}
      else this.set('full');
      return;}
    const m=parsePeerMessage(data);if(!m||!this.within(m.t))return;
    this.heardAt=this.now();this.handle(m);
  }
  /** Spends one message of kind `t`; false when the other player sends too many. */
  private within(t:PeerMessage['t']){
    const limit=RATE_LIMITS[t];if(!limit)return true;
    const at=this.now(),b=this.budgets.get(t)??{left:limit[1],at};
    b.left=Math.min(limit[1],b.left+Math.max(0,at-b.at)/1000*limit[0]);b.at=at;this.budgets.set(t,b);
    if(b.left<1)return false;b.left--;return true;
  }
  private handle(m:PeerMessage){
    switch(m.t){
      case 's':{const at=this.now();this.arrived(at);this.states.push({at,state:m});if(this.states.length>BUFFER)this.states.shift();this.paused(m.g===0,at);return;}
      case 'f':this.handlers.shot?.(m);return;
      case 'k':this.handlers.died?.(m);return;
      case 'p':this.send({t:'q',i:m.i});return;
      case 'q':this.echoed(m.i);return;
      case 'h':this.greeted(m.v);return;
      case 'u':if(this.role!=='guest'||this.quick)return;
        // The host may be done with a match this player is still in.
        if(this.started)this.offered=m;else this.adopt(m);return;
      case 'r':if(m.n!==this.match+1||m.k!==this.revision)return;this.peerReady=m.y===1;this.onChange?.();return;
      case 'e':if(m.n===this.match)this.end('opponent');return;
      case 'go':this.follow(m);
    }
  }
  private adopt(m:RulesMessage){
    this.setup=m.setup;this.revision=m.k;this.match=m.n;this.ready=this.peerReady=false;this.onChange?.();
  }
  /** Both players are in the room: say which version this page speaks, and offer the rules. */
  private greet(){
    this.forgetPeer();this.heardAt=this.now();
    this.send({t:'h',v:VERSUS_PROTOCOL});this.offer();
    this.greeting=setTimeout(()=>this.greeted(1),GREETING_LIMIT);
  }
  private greeted(version:number){
    this.stopGreeting();
    if(version===VERSUS_PROTOCOL){if(!this.compatible){this.compatible=true;this.onChange?.();}return;}
    this.outdated=version>VERSUS_PROTOCOL?'self':'peer';this.end('connection');this.stopTimer();this.set('outdated');
    try{this.socket.close(1000,'version');}catch{/* already closed */}
  }
  private stopGreeting(){if(this.greeting){clearTimeout(this.greeting);this.greeting=null;}}
  /** What was agreed with or measured against a player who is gone, or new. */
  private forgetPeer(){this.stopGreeting();this.compatible=this.ready=this.peerReady=false;this.offered=null;this.pings.clear();this.trips=[];this.pingAt=-Infinity;}
  private clearStates(){this.states=[];this.lastArrival=null;}
  private offer(){if(this.role==='host'&&!this.quick&&this.peer)this.send({t:'u',k:this.revision,n:this.match,setup:this.setup});}
  /** Host of a friend's room: change the rules. Both players have to say again that they are ready. */
  propose(setup:MatchSetup){
    if(this.role!=='host'||this.quick||this.started||sameSetup(setup,this.setup))return false;
    this.setup=setup;this.revision++;this.ready=this.peerReady=false;this.offer();this.onChange?.();return true;
  }
  /** This player wants the next match under the current rules, or no longer does. */
  setReady(ready:boolean){
    if(!this.peer||!this.compatible||this.started||this.ready===ready)return false;
    this.ready=ready;this.send({t:'r',n:this.match+1,k:this.revision,y:ready?1:0});this.onChange?.();return true;
  }
  /** Whether the host may start: the first quick match starts by itself, any other once the guest is ready. */
  canStart(){return this.role==='host'&&this.peer&&this.compatible&&!this.started&&(this.peerReady||this.quick&&this.match===0);}
  /** Host: start the next match for both players; a quick match may name its arena. */
  go(map?:VersusMap){
    if(!this.canStart())return false;
    if(this.quick)this.setup=quickSetup(map??this.setup.map);
    if(!this.send({t:'go',v:VERSUS_PROTOCOL,n:this.match+1,setup:this.setup}))return false;
    this.begin();this.onChange?.();return true;
  }
  /** Guest: enter the match only under the rules this player agreed to. */
  private follow(m:GoMessage){
    if(this.role!=='guest'||this.started||m.n!==this.match+1)return;
    const agreed=this.quick?sameSetup(m.setup,quickSetup(m.setup.map))&&(this.match===0||this.ready):this.ready&&sameSetup(m.setup,this.setup);
    // Not agreed (or taken back just now): the host must not wait in the arena alone.
    if(!this.compatible||!agreed){this.send({t:'e',n:m.n,w:0,l:0});return;}
    this.setup=m.setup;this.begin();this.onChange?.();this.onGo?.(m);
  }
  private begin(){this.started=this.setup.map;this.match++;this.ended=null;this.ready=this.peerReady=false;this.heardAt=this.now();this.clearStates();
    this.pausedSince=null;this.pausedTotal=0;}
  /** 13.50: counts the other player's paused time in a running match. */
  private paused(paused:boolean,at:number){
    if(!this.started)return;
    if(paused)this.pausedSince??=at;
    else if(this.pausedSince!==null){this.pausedTotal+=at-this.pausedSince;this.pausedSince=null;}
  }
  /** 13.50: how long the other player may still stay paused in this match (ms); null while it plays. */
  pauseLeft(now=this.now()):number|null{
    if(this.pausedSince===null)return null;
    const run=now-this.pausedSince;return Math.max(0,Math.min(PAUSE_LIMIT-run,PAUSE_TOTAL-this.pausedTotal-run));
  }
  /** This player's match is over, at this score; the room stays open for the next one. */
  finish(wins:number,losses:number){
    if(!this.started)return;
    this.started=null;this.send({t:'e',n:this.match,w:wins,l:losses});
    const offered=this.offered;this.offered=null;if(offered)this.adopt(offered);else this.onChange?.();
  }
  private end(reason:EndReason){if(!this.started||this.ended)return;this.ended=reason;this.handlers.over?.(reason);}
  send(m:PeerMessage){if(this.socket.readyState!==1)return false;try{this.socket.send(JSON.stringify(m));return true;}catch{return false;}}
  tick(){
    const state=this.provider?.();if(state)this.send(state);
    if(!this.peer||!this.compatible)return;
    const now=this.now();
    if(now-this.pingAt>=PING_INTERVAL){this.pingAt=now;const i=this.pingId=(this.pingId+1)%1e6;this.pings.set(i,now);
      if(this.pings.size>10)this.pings.delete(this.pings.keys().next().value!);this.send({t:'p',i});}
    if(this.started&&now-this.heardAt>SILENCE_LIMIT)this.end('connection');
    // 13.50: a pause past its limit ends the match unfinished (it does not count as a loss for anyone).
    if(this.started&&this.pauseLeft(now)===0)this.end('opponent');
  }
  private echoed(i:number){
    const sent=this.pings.get(i);if(sent===undefined)return;
    // Echoes arrive in order, so earlier probes without one are lost.
    for(const id of this.pings.keys()){this.pings.delete(id);if(id===i)break;}
    this.trips.push(this.now()-sent);if(this.trips.length>PING_SAMPLES)this.trips.shift();this.onChange?.();
  }
  /** Round trip to the other player (ms): the middle of the last few, or the wait for an echo once that is longer. */
  latency(now=this.now()):number|null{
    if(!this.trips.length)return null;
    const middle=[...this.trips].sort((a,b)=>a-b)[this.trips.length>>1],oldest=this.pings.values().next().value;
    return Math.round(oldest===undefined?middle:Math.max(middle,now-oldest));
  }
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
  active(now=this.now()){const last=this.states.at(-1);return this.peer&&!!last&&now-last.at<=PRESENCE_TIMEOUT&&last.state.g===1&&last.state.a===1;}
  wields(weapon:WeaponId,now=this.now()){
    const list=this.states;if(list.at(-1)?.state.w===weapon)return true;
    for(let i=list.length-1;i>=0&&now-list[i].at<=WIELD_WINDOW;i--)if(list[i].state.w===weapon)return true;
    return false;
  }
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
  close(){this.provider=null;this.handlers={};this.stopTimer();this.stopGreeting();try{this.socket.close(1000,'left');}catch{/* already closed */}this.set('closed');}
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
