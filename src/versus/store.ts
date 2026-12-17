/**
 * 13.10 real-time 1:1: lobby state. One player makes a room and shares its
 * code or invite link; the other joins; the host picks an arena and starts,
 * and both open the duel arena with the other player in the bot's place.
 *
 * Quick match: a player can instead ask the relay for any opponent. The relay
 * pairs two waiting players; the one who waited longer hosts and starts the
 * match on a random arena after AUTO_START_MS, so both see who they meet first.
 */
import {create} from 'zustand';
import {useApp} from '../app/store';
import {setActiveVersus} from './active';
import {VersusLink,type LinkStatus} from './link';
import {createRoomCode,isRoomCode,normalizeRoomCode,roomFromHash,VERSUS_MAPS,type Role,type VersusMap} from './protocol';

/** Quick match: the host starts this long after the pairing (ms). */
export const AUTO_START_MS=3000;

export interface VersusState {
  link:VersusLink|null;code:string|null;status:LinkStatus|'idle';role:Role|null;peer:boolean;started:VersusMap|null;map:VersusMap;
  /** A room code from an invite link, waiting for the player to join. */
  invite:string|null;
  error:string;
  /** Quick match: searching or matched without a room code. */
  quick:boolean;
  /** Quick match: when the search began, and when the host starts the match (Date.now ms). */
  searchSince:number|null;startsAt:number|null;
  /** What ended the last quick match or search (not an error). */
  notice:string;
  create:()=>void;join:(code:string)=>void;findMatch:()=>void;leave:()=>void;setMap:(map:VersusMap)=>void;go:()=>void;
}
/** `null` is quick match. */
type LinkFactory=(code:string|null)=>VersusLink;
let makeLink:LinkFactory=code=>new VersusLink(code);
/** Tests replace the socket. */
export function setVersusLinkFactory(factory:LinkFactory){makeLink=factory;}

/** Both players enter the chosen duel arena (free mode). */
function enterArena(map:VersusMap){
  const app=useApp.getState();app.setMode('free');app.updateSettings({practiceMap:map});app.start();
}

let autoStart:ReturnType<typeof setTimeout>|null=null;
const cancelAutoStart=()=>{if(autoStart){clearTimeout(autoStart);autoStart=null;}};

export const useVersus=create<VersusState>((set,get)=>{
  const connect=(code:string|null)=>{
    cancelAutoStart();get().link?.close();
    const link=makeLink(code);setActiveVersus(link);
    const sync=()=>{if(get().link!==link)return;
      const status=link.status,before=!link.started;
      set({status,role:link.role,peer:link.peer,started:link.started,
        error:status==='full'?'이 방에는 이미 두 명이 있습니다.':status==='error'?'대결 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.':'',
        notice:status==='timeout'?'지금은 자동찾기로 기다리는 상대가 없습니다. 다시 찾거나 방을 만들어 친구를 초대하세요.'
          :status==='left'&&before?'상대가 나갔습니다. 다시 찾을 수 있습니다.':''});
      if(status!=='paired')cancelAutoStart();
      // Quick match: the host starts by itself, so neither player has to agree on an arena.
      if(link.quick&&status==='paired'&&link.role==='host'&&before&&!autoStart){
        set({startsAt:Date.now()+AUTO_START_MS});
        autoStart=setTimeout(()=>{autoStart=null;
          if(get().link!==link||link.status!=='paired'||link.started)return;
          set({map:VERSUS_MAPS[Math.floor(Math.random()*VERSUS_MAPS.length)]});get().go();},AUTO_START_MS);}
    };
    link.onChange=sync;link.onGo=m=>{set({map:m.map});enterArena(m.map);};
    set({link,code,status:link.status,role:null,peer:false,started:null,invite:null,error:'',notice:'',quick:code===null,
      searchSince:code===null?Date.now():null,startsAt:null});
  };
  return {
    link:null,code:null,status:'idle',role:null,peer:false,started:null,map:'duel',invite:null,error:'',quick:false,searchSince:null,startsAt:null,notice:'',
    create:()=>connect(createRoomCode()),
    join:raw=>{const code=normalizeRoomCode(raw);if(!isRoomCode(code)){set({error:'방 코드는 6자리입니다.'});return;}connect(code);},
    findMatch:()=>connect(null),
    leave:()=>{cancelAutoStart();get().link?.close();setActiveVersus(null);
      set({link:null,code:null,status:'idle',role:null,peer:false,started:null,error:'',quick:false,searchSince:null,startsAt:null,notice:''});},
    setMap:map=>set({map}),
    go:()=>{const {link,map}=get();if(link?.go(map))enterArena(map);},
  };
});

/** An invite link (#versus=CODE) on the page: keep the code for the lobby card and clear the address. */
export function readVersusInvite(){
  if(typeof window==='undefined')return null;
  const code=roomFromHash(window.location.hash);if(!code)return null;
  try{window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search);}catch{/* the code is kept below anyway */}
  useVersus.setState({invite:code});return code;
}

// Leaving the training (results or menu) ends the match and frees the room.
useApp.subscribe((state,previous)=>{if(previous.screen==='training'&&state.screen!=='training'&&useVersus.getState().started)useVersus.getState().leave();});
