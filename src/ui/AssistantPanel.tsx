import {lazy,Suspense,useEffect,useRef,useState,type FormEvent,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUp,MessageCircle,Sparkles,Stethoscope,X} from 'lucide-react';
import {useApp} from '../app/store';
import {CoachCard} from './CoachCard';
import {useAssistant,type AssistantView,type ChatMessage} from './assistantStore';
import './analytics.css';

const PHONE='(max-width:700px)';
const ProblemTalk=lazy(()=>import('./ProblemCoach').then(m=>({default:m.ProblemTalk})));
const VIEWS:readonly {id:AssistantView;label:string;Icon:typeof MessageCircle}[]=[
  {id:'chat',label:'대화',Icon:MessageCircle},{id:'problems',label:'고민 상담',Icon:Stethoscope}];

interface Actions {ask:(text:string)=>void;command:(commandId:string)=>void;drill:(drillId:string)=>void}
function Answer({message,last,busy,actions}:{message:Extract<ChatMessage,{from:'coach'}>;last:boolean;busy:boolean;actions:Actions}){
  return <div className="assistant-answer">
    {message.card?<CoachCard card={message.card} onDrill={actions.drill} chat={actions}/>:<p className="assistant-text">{message.text}</p>}
    {message.examples&&<ul className="assistant-examples">{message.examples.map(({what,say})=><li key={say}>
      <button type="button" disabled={busy} onClick={()=>actions.ask(say)}><span>{what}</span><b>{say}</b></button></li>)}</ul>}
    {message.notes.map(note=><p className="assistant-note" key={note}>{note}</p>)}
    {message.link&&<a className="coach-card-link" href={message.link.href} target="_blank" rel="noopener">{message.link.label}</a>}
    {last&&!busy&&message.quick.length>0&&<div className="assistant-quick" role="group" aria-label="바로 물어보기">
      {message.quick.map(text=><button type="button" key={text} onClick={()=>actions.ask(text)}>{text}</button>)}</div>}
  </div>;
}

/**
 * 13.49: the conversation with the AI coach. It stays beside the page on a computer and covers it on a phone, where it
 * closes as soon as an answer opened another screen.
 */
export function AssistantPanel({onClose}:{onClose:()=>void}){
  const {messages,busy,greeting,view,toggle,greet,ask,press,drill}=useAssistant(),[draft,setDraft]=useState('');
  const input=useRef<HTMLInputElement>(null),log=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(view!=='chat')return;void greet();if(!matchMedia('(pointer:coarse)').matches)input.current?.focus();},[view]);
  // A long answer is read from its beginning: the question it answers goes to the top.
  useEffect(()=>{
    const box=log.current,last=box?[...box.querySelectorAll<HTMLElement>('.assistant-question')].at(-1):undefined;
    if(box)box.scrollTop=last&&messages.at(-1)?.from==='coach'&&messages.at(-2)?.from==='player'?last.offsetTop-box.offsetTop-14:box.scrollHeight;
  },[messages.length,busy,view]);
  const follow=(moved:Promise<boolean>)=>{void moved.then(yes=>{if(yes&&(useApp.getState().screen==='training'||matchMedia(PHONE).matches))toggle(false);});};
  const send=(text:string)=>{if(busy||!text.trim())return;follow(ask(text));};
  const actions:Actions={ask:send,command:id=>follow(press(id)),drill:id=>follow(drill(id))};
  const submit=(event:FormEvent)=>{event.preventDefault();if(busy)return;send(draft);setDraft('');input.current?.focus();};
  const keys=(event:KeyboardEvent)=>{
    // Enter and Escape that finish a Korean syllable belong to the keyboard, not to the window.
    if(event.nativeEvent.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'){event.stopPropagation();onClose();}
  };
  return createPortal(<section className="assistant-panel" role="dialog" aria-label="AI 코치" onKeyDown={keys}>
    <header><h2><Sparkles size={16} aria-hidden="true"/> AI 코치</h2>
      <button type="button" className="assistant-close" aria-label="AI 코치 닫기" onClick={onClose} data-sound="back"><X size={18} aria-hidden="true"/></button></header>
    {/* 13.63: one coach, two parts. Both keep their conversation while the other is shown. */}
    <div className="assistant-views" role="tablist" aria-label="AI 코치">{VIEWS.map(({id,label,Icon})=><button key={id} type="button" role="tab" id={`assistant-tab-${id}`}
      aria-selected={view===id} aria-controls={`assistant-view-${id}`} onClick={()=>toggle(true,id)}><Icon size={15} aria-hidden="true"/>{label}</button>)}</div>
    {view==='problems'?<div className="assistant-problems" id="assistant-view-problems" role="tabpanel" aria-labelledby="assistant-tab-problems">
      <p className="assistant-note">게임하면서 잘 안되는 점을 적으면 원인과 고치는 방법, 훈련 루틴과 테스트를 만들어 드려요.</p>
      <Suspense fallback={<p className="assistant-note">불러오는 중…</p>}><ProblemTalk compact/></Suspense></div>:<>
    <div id="assistant-view-chat" role="tabpanel" aria-labelledby="assistant-tab-chat" className="assistant-chat">
    <div className="assistant-log" ref={log} role="log" aria-live="polite" aria-busy={busy} tabIndex={0} aria-label="대화 내용">
      {messages.map((message,i)=>message.from==='player'?<p className="assistant-question" key={message.id}>{message.text}</p>
        :<Answer key={message.id} message={message} last={i===messages.length-1} busy={busy} actions={actions}/>)}
      {(busy||greeting)&&<p className="assistant-note">답을 준비하고 있어요…</p>}
    </div>
    <form onSubmit={submit}>
      <input ref={input} type="text" value={draft} maxLength={300} onChange={e=>setDraft(e.target.value)} placeholder="예: 감도 0.4로 바꾸고 헤드샷 2분 시작" aria-label="AI 코치에게 보낼 말"
        autoComplete="off" enterKeyHint="send"/>
      <button type="submit" className="primary-button" disabled={busy||!draft.trim()} aria-label="보내기"><ArrowUp size={18} aria-hidden="true"/></button>
    </form>
    </div></>}
    <p className="assistant-foot">대화와 기록은 이 브라우저 안에서만 처리돼요.</p>
  </section>,document.body);
}
