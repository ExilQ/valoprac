/**
 * 13.10 real-time 1:1: lobby state. One player makes a room and shares its
 * code or invite link; the other joins; the host picks an arena and starts,
 * and both open the duel arena with the other player in the bot's place.
 */
import {create} from 'zustand';
import {useApp} from '../app/store';
import {setActiveVersus} from './active';
import {VersusLink,type LinkStatus} from './link';
import {createRoomCode,isRoomCode,normalizeRoomCode,roomFromHash,type Role,type VersusMap} from './protocol';

export interface VersusState {
  link:VersusLink|null;code:string|null;status:LinkStatus|'idle';role:Role|null;peer:boolean;started:VersusMap|null;map:VersusMap;
  /** A room code from an invite link, waiting for the player to join. */
  invite:string|null;
  error:string;
  create:()=>void;join:(code:string)=>void;leave:()=>void;setMap:(map:VersusMap)=>void;go:()=>void;
}
type LinkFactory=(code:string)=>VersusLink;
let makeLink:LinkFactory=code=>new VersusLink(code);
/** Tests replace the socket. */
export function setVersusLinkFactory(factory:LinkFactory){makeLink=factory;}

/** Both players enter the chosen duel arena (free mode). */
function enterArena(map:VersusMap){
  const app=useApp.getState();app.setMode('free');app.updateSettings({practiceMap:map});app.start();
}

export const useVersus=create<VersusState>((set,get)=>{
  const connect=(code:string)=>{
    get().link?.close();
    const link=makeLink(code);setActiveVersus(link);
    const sync=()=>{if(get().link!==link)return;
      set({status:link.status,role:link.role,peer:link.peer,started:link.started,
        error:link.status==='full'?'이 방에는 이미 두 명이 있습니다.':link.status==='error'?'대결 서버에 연결하지 못했습니다. 잠시 뒤 다시 시도하세요.':''});};
    link.onChange=sync;link.onGo=m=>{set({map:m.map});enterArena(m.map);};
    set({link,code,status:link.status,role:null,peer:false,started:null,invite:null,error:''});
  };
  return {
    link:null,code:null,status:'idle',role:null,peer:false,started:null,map:'duel',invite:null,error:'',
    create:()=>connect(createRoomCode()),
    join:raw=>{const code=normalizeRoomCode(raw);if(!isRoomCode(code)){set({error:'방 코드는 6자리입니다.'});return;}connect(code);},
    leave:()=>{get().link?.close();setActiveVersus(null);set({link:null,code:null,status:'idle',role:null,peer:false,started:null,error:''});},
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
