/**
 * 13.10 real-time 1:1: lobby state. One player makes a room and shares its
 * code or invite link; the other joins; the host picks the rules, the guest
 * says it is ready, the host starts, and both open the duel arena with the
 * other player in the bot's place.
 *
 * Rematch: the room outlives the match. On the results page it stays open for
 * REMATCH_WINDOW_MS; once both ask for another match the host starts it.
 * Leaving the results page, or running out of time, closes the room.
 *
 * Quick match: a player can instead ask the relay for any opponent. The relay
 * pairs two waiting players; the one who waited longer hosts and starts the
 * match on a random arena after AUTO_START_MS, so both see who they meet first.
 * The search runs in the background: the player can train meanwhile (the link
 * lives in this store, not in a screen), and it keeps going across the relay's
 * queue timeout until SEARCH_LIMIT_MS. It is refused while an online 1:1 is on.
 */
import {create} from 'zustand';
import {useApp} from '../app/store';
import {setActiveVersus} from './active';
import {saveActiveTraining} from '../app/activeTraining';
import {ENDED_STATUSES,VersusLink,type LinkStatus} from './link';
import {versusOutcome,type VersusReport} from './report';
import {createRoomCode,isRoomCode,normalizeRoomCode,roomFromHash,type Role} from './protocol';
import {DEFAULT_SETUP,startingWeapon,VERSUS_MAPS,type MatchSetup,type VersusMap} from './rules';

/** Quick match: the host starts this long after the pairing (ms). */
export const AUTO_START_MS=3000;
/** Quick match: the search asks the relay again after its queue timeout, up to this long in all (ms). */
export const SEARCH_LIMIT_MS=10*60_000;
/** Quick match: pause before asking the relay again (ms). */
export const REQUEUE_DELAY_MS=500;
/** The room stays open this long on the results page (ms). */
export const REMATCH_WINDOW_MS=60_000;
export const ONLINE_BUSY_ERROR='1:1 대결 중에는 자동찾기를 할 수 없습니다.';

export interface VersusState {
  link:VersusLink|null;code:string|null;status:LinkStatus|'idle';role:Role|null;peer:boolean;started:VersusMap|null;
  /** The rules on offer in this room, and each player's word that it is ready for the next match. */
  setup:MatchSetup;ready:boolean;peerReady:boolean;
  /** The other player's page speaks this version, so a match can start. */
  compatible:boolean;
  /** Round trip to the other player (ms). */
  latency:number|null;
  /** 13.72: this page is coming back after its connection broke; the other player's broke. */
  reconnecting:boolean;peerAway:boolean;
  /** Matches won and lost in this room; void ones count for neither. */
  score:{wins:number;losses:number};
  /** After a match: when the room closes (Date.now ms). */
  rematchUntil:number|null;
  /** A room code from an invite link, waiting for the player to join. */
  invite:string|null;
  error:string;
  /** Quick match: searching or matched without a room code. */
  quick:boolean;
  /** Quick match: when the search began, and when the host starts the match (Date.now ms). */
  searchSince:number|null;startsAt:number|null;
  /** What ended the last quick match or search (not an error). */
  notice:string;
  create:()=>void;join:(code:string)=>void;findMatch:()=>void;leave:()=>void;setSetup:(patch:Partial<MatchSetup>)=>void;setReady:(ready:boolean)=>void;
  go:(map?:VersusMap)=>void;matchOver:(report:VersusReport)=>void;
}
/** `null` is quick match. */
type LinkFactory=(code:string|null)=>VersusLink;
let makeLink:LinkFactory=code=>new VersusLink(code);
/** Tests replace the socket. */
export function setVersusLinkFactory(factory:LinkFactory){makeLink=factory;}

type OwnWeapons=Pick<ReturnType<typeof useApp.getState>,'weapon'|'primaryWeapon'|'secondaryWeapon'>;
/** The weapons the player had before a match whose rules took them away. */
let ownWeapons:OwnWeapons|null=null;
/** Both players enter the chosen duel arena (free mode), each with a weapon the rules allow. */
function enterArena(setup:MatchSetup){
  // 13.55: a training still running (quick match was found during it) is ended and saved first; it used to be dropped unrecorded.
  const saved=saveActiveTraining();
  const app=useApp.getState(),{weapon,primaryWeapon,secondaryWeapon}=app;
  if(setup.arms!=='free'){ownWeapons={weapon,primaryWeapon,secondaryWeapon};app.setWeapon(startingWeapon(setup,weapon,secondaryWeapon));}
  app.setMode('free');app.borrowSettings({practiceMap:setup.map});app.start();
  if(saved)useApp.setState({notice:SAVED_FOR_MATCH});
}
/** 13.55: what the player is told when a quick match ended its training. */
export const SAVED_FOR_MATCH='자동찾기로 상대를 찾아 하던 훈련을 여기까지 기록했습니다. 기록에서 볼 수 있습니다.';
function returnWeapons(){if(ownWeapons){useApp.setState(ownWeapons);ownWeapons=null;}}

let autoStart:ReturnType<typeof setTimeout>|null=null,requeue:ReturnType<typeof setTimeout>|null=null,closing:ReturnType<typeof setTimeout>|null=null;
const cancelAutoStart=()=>{if(autoStart){clearTimeout(autoStart);autoStart=null;}};
const keepOpen=()=>{if(closing){clearTimeout(closing);closing=null;}};
const cancelTimers=()=>{cancelAutoStart();keepOpen();if(requeue){clearTimeout(requeue);requeue=null;}};

type LinkView=Pick<VersusState,'link'|'status'|'started'|'quick'|'rematchUntil'>;
/** The link is still open (not ended or idle). */
export const linkOpen=(s:LinkView)=>!!s.link&&s.status!=='idle'&&!ENDED_STATUSES.includes(s.status);
/** An online 1:1 is on: a match has started or may be played again, or a party room is open. Quick match waits then. */
export const onlineBusy=(s:LinkView)=>linkOpen(s)&&(!!s.started||!s.quick||s.rematchUntil!==null);
/** Quick match is searching or has just found an opponent, before the match starts. */
export const quickSearching=(s:LinkView)=>linkOpen(s)&&s.quick&&!s.started&&s.rematchUntil===null;

const EMPTY_ROOM:Pick<VersusState,'setup'|'ready'|'peerReady'|'compatible'|'latency'|'reconnecting'|'peerAway'|'score'|'rematchUntil'>=
  {setup:DEFAULT_SETUP,ready:false,peerReady:false,compatible:false,latency:null,reconnecting:false,peerAway:false,score:{wins:0,losses:0},rematchUntil:null};
const randomMap=()=>VERSUS_MAPS[Math.floor(Math.random()*VERSUS_MAPS.length)];

export const useVersus=create<VersusState>((set,get)=>{
  /** Time left of the countdown both players see. */
  const startsIn=()=>Math.max(0,(get().startsAt??0)-Date.now());
  const connect=(code:string|null,since?:number)=>{
    cancelTimers();get().link?.close();
    const link=makeLink(code);setActiveVersus(link);
    const sync=()=>{if(get().link!==link)return;
      const status=link.status,before=!link.started&&link.match===0,since=get().searchSince??Date.now();
      // Nobody came before the relay's queue timeout: ask again, keeping the clock, until the limit.
      if(link.quick&&before&&status==='timeout'&&Date.now()-since<SEARCH_LIMIT_MS){
        set({status:'searching',error:'',notice:''});
        if(!requeue)requeue=setTimeout(()=>{requeue=null;if(get().link===link)connect(null,since);},REQUEUE_DELAY_MS);
        return;}
      set({status,role:link.role,peer:link.peer,started:link.started,setup:link.setup,ready:link.ready,peerReady:link.peerReady,
        compatible:link.compatible,latency:link.latency(),reconnecting:link.reconnecting,peerAway:link.peerAway,
        error:status==='full'?'이 방에는 이미 두 명이 있습니다.':status==='error'?'대결 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.'
          :status==='outdated'?link.outdated==='self'?'새 버전이 나왔습니다. 이 화면을 새로고침해 주세요.'
            :'상대가 이전 버전 화면을 열어 두었습니다. 상대에게 새로고침해 달라고 한 뒤 방을 새로 만드세요.':'',
        notice:status==='timeout'?'지금은 자동찾기로 기다리는 상대가 없습니다. 다시 찾거나 방을 만들어 친구를 초대하세요.'
          :status==='left'&&before?'상대가 나갔습니다. 다시 찾을 수 있습니다.'
          :status==='closed'?'대결 서버와 연결이 끊겼습니다. 다시 찾거나 방을 새로 만드세요.':''});
      if(status!=='paired'){cancelAutoStart();if(before)set({startsAt:null});}
      // Both players see when the match starts (the guest's is the host's timer, give or take the relay).
      if(link.quick&&status==='paired'&&before&&get().startsAt===null)set({startsAt:Date.now()+AUTO_START_MS});
      // Quick match: the host starts by itself, so neither player has to agree on an arena.
      if(link.quick&&status==='paired'&&link.compatible&&link.role==='host'&&before&&!autoStart){
        autoStart=setTimeout(()=>{autoStart=null;if(get().link===link&&link.status==='paired')get().go(randomMap());},startsIn());}
      // Rematch: the host starts as soon as both have asked for it.
      if(link.ready&&link.canStart())get().go(link.quick?randomMap():undefined);
    };
    link.onChange=sync;link.onGo=m=>{keepOpen();set({rematchUntil:null});enterArena(m.setup);};
    set({link,code,status:link.status,role:null,peer:false,started:null,invite:null,...EMPTY_ROOM,error:'',notice:'',quick:code===null,
      searchSince:code===null?since??Date.now():null,startsAt:null});
  };
  return {
    link:null,code:null,status:'idle',role:null,peer:false,started:null,...EMPTY_ROOM,invite:null,error:'',quick:false,searchSince:null,startsAt:null,notice:'',
    create:()=>connect(createRoomCode()),
    join:raw=>{const code=normalizeRoomCode(raw);if(!isRoomCode(code)){set({error:'방 코드는 6자리입니다.'});return;}connect(code);},
    findMatch:()=>{const s=get();
      if(onlineBusy(s)){set({error:ONLINE_BUSY_ERROR});return;}
      if(quickSearching(s))return;
      connect(null);},
    leave:()=>{cancelTimers();get().link?.close();setActiveVersus(null);returnWeapons();
      set({link:null,code:null,status:'idle',role:null,peer:false,started:null,...EMPTY_ROOM,error:'',quick:false,searchSince:null,startsAt:null,notice:''});},
    setSetup:patch=>{const {link}=get();if(!link)return;
      const next={...link.setup,...patch};
      // The gun belongs to the same-weapon rule: the one in hand at first, none under other rules.
      const {primaryWeapon}=useApp.getState();
      link.propose({...next,gun:next.arms==='same'?next.gun??primaryWeapon:null});},
    setReady:ready=>{get().link?.setReady(ready);},
    go:map=>{const {link}=get();if(!link?.go(map))return;keepOpen();set({rematchUntil:null});enterArena(link.setup);},
    matchOver:report=>{const {link,score}=get();if(!link)return;
      const outcome=versusOutcome(report);
      keepOpen();closing=setTimeout(()=>{closing=null;if(get().link===link&&!link.started)get().leave();},REMATCH_WINDOW_MS);
      set({rematchUntil:Date.now()+REMATCH_WINDOW_MS,score:{wins:score.wins+Number(outcome==='win'),losses:score.losses+Number(outcome==='loss')}});
      link.finish(report.wins,report.losses);returnWeapons();},
  };
});

/** An invite link (#versus=CODE) on the page: keep the code for the lobby card and clear the address. */
export function readVersusInvite(){
  if(typeof window==='undefined')return null;
  const code=roomFromHash(window.location.hash);if(!code)return null;
  try{window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);}catch{/* the code is kept below anyway */}
  useVersus.setState({invite:code});return code;
}

// The result keeps the room open for a rematch; leaving a match any other way, or leaving the result, frees it.
useApp.subscribe((state,previous)=>{
  if(state.screen===previous.screen)return;
  const versus=useVersus.getState();
  if(previous.screen==='training'&&versus.started){
    const report=state.screen==='results'?state.result?.versus:undefined;
    if(report)versus.matchOver(report);else versus.leave();
  }else if(previous.screen==='results'&&versus.rematchUntil!==null&&!versus.started)versus.leave();
});
