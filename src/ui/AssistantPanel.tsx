import {useEffect,useRef,useState,type FormEvent,type KeyboardEvent} from 'react';
import {createPortal} from 'react-dom';
import {ArrowUp,Sparkles,X} from 'lucide-react';
import {useApp} from '../app/store';
import {CoachCard} from './CoachCard';
import {useAssistant,type ChatMessage} from './assistantStore';
import './analytics.css';

const PHONE='(max-width:700px)';

interface Actions {ask:(text:string)=>void;command:(commandId:string)=>void;drill:(drillId:string)=>void}
function Answer({message,last,busy,actions}:{message:Extract<ChatMessage,{from:'coach'}>;last:boolean;busy:boolean;actions:Actions}){
  return <div className="assistant-answer">
    {message.card?<CoachCard card={message.card} onDrill={(_,drillId)=>actions.drill(drillId)} chat={actions}/>:<p className="assistant-text">{message.text}</p>}
    {message.examples&&<ul className="assistant-examples">{message.examples.map(({what,say})=><li key={say}>
      <button type="button" disabled={busy} onClick={()=>actions.ask(say)}><span>{what}</span><b>{say}</b></button></li>)}</ul>}
    {message.notes.map(note=><p className="assistant-note" key={note}>{note}</p>)}
    {message.link&&<a className="coach-card-link" href={message.link.href} target="_blank" rel="noopener">{message.link.label}</a>}
    {last&&!busy&&message.quick.length>0&&<div className="assistant-quick" role="group" aria-label="바로 물어보기">
      {message.quick.map(text=><button type="button" key={text} onClick={()=>actions.ask(text)}>{text}</button>)}</div>}
  </div>;
}

/**
 * 13.31: the conversation with the AI coach. It stays beside the page on a computer and covers it on a phone, where it
 * closes as soon as an answer opened another screen.
 */
export function AssistantPanel({onClose}:{onClose:()=>void}){
  const {messages,busy,greeting,toggle,greet,ask,press,drill}=useAssistant(),[draft,setDraft]=useState('');
  const input=useRef<HTMLInputElement>(null),log=useRef<HTMLDivElement>(null);
  useEffect(()=>{void greet();if(!matchMedia('(pointer:coarse)').matches)input.current?.focus();},[]);
  // A long answer is read from its beginning: the question it answers goes to the top.
  useEffect(()=>{
    const box=log.current,last=box?[...box.querySelectorAll<HTMLElement>('.assistant-question')].at(-1):undefined;
    if(box)box.scrollTop=last&&messages.at(-1)?.from==='coach'&&messages.at(-2)?.from==='player'?last.offsetTop-box.offsetTop-14:box.scrollHeight;
  },[messages.length,busy]);
  const follow=(moved:Promise<boolean>)=>{void moved.then(yes=>{if(yes&&(useApp.getState().screen==='training'||matchMedia(PHONE).matches))toggle(false);});};
  const send=(text:string)=>{if(busy||!text.trim())return;follow(ask(text));};
  const actions:Actions={ask:send,command:id=>follow(press(id)),drill:id=>follow(drill(id))};
  const submit=(event:FormEvent)=>{event.preventDefault();if(busy)return;send(draft);setDraft('');input.current?.focus();};
  const keys=(event:KeyboardEvent)=>{
    // Enter and Escape that finish a Korean syllable belong to the keyboard, not to the window.
    if(event.nativeEvent.isComposing||event.keyCode===229)return;
    if(event.key==='Escape'){event.stopPropagation();onClose();}
  };
  return createPortal(<section className="assistant-panel" role="dialog" aria-label="AI 코치와 대화" onKeyDown={keys}>
    <header><h2><Sparkles size={16} aria-hidden="true"/> AI 코치</h2>
      <button type="button" className="assistant-close" aria-label="대화 닫기" onClick={onClose} data-sound="back"><X size={18} aria-hidden="true"/></button></header>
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
    <p className="assistant-foot">대화와 기록은 이 브라우저 안에서만 처리돼요.</p>
  </section>,document.body);
}
