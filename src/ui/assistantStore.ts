import {create} from 'zustand';
import {useApp} from '../app/store';
import type {ChatAnswer} from '../training/coach/coachChat';

/** 13.49: the conversation, kept while screens change and trainings run. The assistant itself loads on first use. */
export type ChatMessage={id:number;from:'player';text:string}|({id:number;from:'coach'}&ChatAnswer);
/** `busy`: an answer is on its way. `greeting`: the first words are; a question asked meanwhile takes their place. */
/** 13.64: the one coach window has two parts: the chat that runs the site, and the problem talk of the 훈련 tab. */
export type AssistantView='chat'|'problems';
interface AssistantState {open:boolean;view:AssistantView;busy:boolean;greeting:boolean;messages:ChatMessage[];
  toggle:(open:boolean,view?:AssistantView)=>void;greet:()=>Promise<void>;ask:(text:string)=>Promise<boolean>;
  press:(commandId:string)=>Promise<boolean>;drill:(drillId:string)=>Promise<boolean>}
const KEEP=80,MAX=300;
const FAILED:ChatAnswer={text:'답을 만들지 못했어요. 다시 한 번 말해 주세요.',card:null,quick:[],notes:[],link:null,moved:false};
let nextId=1,lastSession:string|undefined;
const chat=()=>import('../training/coach/coachChat');

export const useAssistant=create<AssistantState>((set,get)=>{
  const add=(message:ChatMessage)=>set(state=>({messages:[...state.messages,message].slice(-KEEP)}));
  const answer=(more:Partial<ChatAnswer>)=>add({id:nextId++,from:'coach',...FAILED,...more});
  /** What a button did, when there is something to say about it. */
  const report=(done:Pick<ChatAnswer,'notes'|'link'|'moved'>)=>{
    if(done.notes.length||done.link)answer({...done,text:done.notes[0]??'아래에서 열 수 있어요.',notes:done.notes.slice(1)});
    return done.moved;
  };
  return{
    open:false,view:'chat',busy:false,greeting:false,messages:[],
    toggle:(open,view)=>set(view?{open,view}:{open}),
    greet:async()=>{
      // Greets once, and again when a training was finished since.
      const back=get().messages.length>0;
      if(get().busy||get().greeting||back&&useApp.getState().history[0]?.id===lastSession)return;
      const before=nextId;set({greeting:true});
      let words:Partial<ChatAnswer>;
      try{words=await(await chat()).openCoachChat(back);lastSession=useApp.getState().history[0]?.id;}
      catch{words={text:'AI 코치를 불러오지 못했어요. 인터넷 연결을 확인하고 창을 다시 열어 주세요.'};}
      set({greeting:false});
      if(nextId===before)answer(words);
    },
    /** Resolves to whether the answer opened another screen. */
    ask:async raw=>{
      const text=raw.trim().slice(0,MAX);
      if(!text||get().busy)return false;
      add({id:nextId++,from:'player',text});set({busy:true});
      try{const reply=await(await chat()).askCoach(text);answer(reply);return reply.moved;}
      catch{answer({});return false;}
      finally{set({busy:false});}
    },
    press:async commandId=>{
      if(get().busy)return false;
      const done=(await chat()).pressCoachCommand(commandId);
      return 'ask' in done?get().ask(done.ask):report(done);
    },
    drill:async drillId=>!get().busy&&report((await chat()).startCoachDrill(drillId)),
  };
});
