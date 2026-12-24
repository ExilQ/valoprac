import {create} from 'zustand';
import {challengeCodeFromHash} from '../training/challenge/challenge';
import {roomFromHash} from '../versus/protocol';
import {useApp} from './store';

/** Set once the first-visit guide was finished or skipped, or was never needed. Follows the linked account. */
export const WELCOME_KEY='valoprac-welcome-v1';
/** The one-minute trial: five still targets, measured by the coach. */
export const WELCOME_DRILL='hs-measure';
export type WelcomeStep='sensitivity'|'trial';
interface WelcomeState {
 seen:boolean;
 /** Opened again from the settings, so earlier records do not hide it. */
 reopened:boolean;
 step:WelcomeStep;
 /** The trial is on the stage now. */
 running:boolean;
 /** The session the trial left; its results page shows the last step. */
 session:string|null;
 markSeen:()=>void;setStep:(step:WelcomeStep)=>void;reopen:()=>void;close:()=>void;startTrial:()=>void;
}
/** An invitation has its own goal. Read when the page loads, because the invitation then leaves the address. */
const invited=typeof window!=='undefined'&&(challengeCodeFromHash(window.location.hash)!==null||roomFromHash(window.location.hash)!==null);
function stored(){try{return localStorage.getItem(WELCOME_KEY)!==null;}catch{return false;}}

export const useWelcome=create<WelcomeState>((set,get)=>({
 seen:stored(),reopened:false,step:'sensitivity',running:false,session:null,
 markSeen:()=>{if(get().seen)return;set({seen:true});try{localStorage.setItem(WELCOME_KEY,'1');}catch{/* Without storage it is offered again next time. */}},
 setStep:step=>set({step}),
 reopen:()=>set({reopened:true,step:'sensitivity',session:null}),
 close:()=>{get().markSeen();set({reopened:false});},
 startTrial:()=>{useApp.getState().startDrill(WELCOME_DRILL);set({running:true,session:null});},
}));

export type Home='wait'|'welcome'|'menu';
/** What a player with a mouse sees on the home page. */
export function homeFor({seen,reopened}:Pick<WelcomeState,'seen'|'reopened'>,records:'loading'|'ready'|'failed',sessions:number,byInvitation=invited):Home{
 if(reopened)return'welcome';
 if(seen||byInvitation||sessions>0||records==='failed')return'menu';
 return records==='loading'?'wait':'welcome';
}

useApp.subscribe((state,previous)=>{
 const welcome=useWelcome.getState();
 // Someone with records is not new, also after deleting them.
 if(state.history.length&&!welcome.seen)welcome.markSeen();
 if(!welcome.running||state.screen==='training'&&state.drill?.id===WELCOME_DRILL)return;
 if(state.screen==='results'&&state.result&&state.result!==previous.result){welcome.close();useWelcome.setState({running:false,session:state.result.id});}
 // Left without a result: the home page offers the trial again.
 else if(state.screen!=='training'||state.drill)useWelcome.setState({running:false});
});
