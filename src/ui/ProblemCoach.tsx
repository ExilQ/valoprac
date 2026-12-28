import {Fragment,useEffect,useMemo,useRef,useState,type FormEvent,type Ref} from 'react';
import {Send,Trash2} from 'lucide-react';
import {useApp} from '../app/store';
import {useLocale} from '../i18n/locale';
import {testProgress,type ProblemCase} from '../training/coach/problems/analysis';
import {problemById} from '../training/coach/problems/catalog';
import {starterChoices,type Choice,type CoachMessage} from '../training/coach/problems/chat';
import {TESTS,showMeasurement} from '../training/coach/problems/runs';
import {useProblems} from '../training/coach/problems/useProblems';
import {ProblemCard} from './ProblemCard';
import {TrainingViews} from './TrainingViews';
import {useAssistant} from './assistantStore';
import './problemCoach.css';

const GREETING:CoachMessage={from:'coach',text:'게임하면서 잘 안되는 점을 편하게 적어 주세요. 원인을 찾고, 고치는 방법과 훈련 루틴, 나아졌는지 재는 테스트를 만들어 드릴게요.'};

function Choices({choices,onPick}:{choices:readonly Choice[];onPick:(choice:Choice)=>void}){
 return <div className="problem-choices">{choices.map(choice=><button type="button" key={choice.label} onClick={()=>onPick(choice)}>{choice.label}</button>)}</div>;
}

function Message({message,latest,onPick,anchor}:{message:CoachMessage;latest:boolean;anchor?:Ref<HTMLLIElement>;onPick:(choice:Choice)=>void}){
 return <li ref={anchor} className={`problem-message problem-message-${message.from}`}>
  <p><span className="visually-hidden">{message.from==='me'?'나':'AI 코치'}: </span>{message.text}</p>
  {message.link&&<a href={message.link.href} target="_blank" rel="noreferrer">{message.link.label}</a>}
  {latest&&message.choices&&<Choices choices={message.choices} onPick={onPick}/>}
 </li>;
}

function CaseRow({c,active,onOpen,onRemove}:{c:ProblemCase;active:boolean;onOpen:()=>void;onRemove:()=>void}){
 const problem=problemById(c.problem)!,test=TESTS[problem.test],p=testProgress(c,problem.test);
 const state=!p.first?'첫 테스트 전':!p.latest?`${test.metric} ${showMeasurement(test,p.first.result)}`
  :`${test.metric} ${showMeasurement(test,p.first.result)} → ${showMeasurement(test,p.latest.result)}`;
 return <li><button type="button" className="problem-case-open" aria-current={active||undefined} onClick={onOpen}><strong>{problem.title}</strong><span>{state}</span></button>
  <button type="button" className="problem-case-remove" aria-label={`${problem.title} 삭제`} onClick={onRemove}><Trash2 size={15} aria-hidden="true"/></button></li>;
}

/** The player says what goes wrong; the coach answers with causes, fixes, a routine and a test. */
export function ProblemCoach(){
 const locale=useLocale(),openChat=useAssistant(s=>s.toggle);
 return <section className="problem-coach"><header className="view-title"><h1>훈련</h1></header>
  <TrainingViews current="coach"/>
  {locale!=='ko'?<p className="field-note">AI 코치는 아직 한국어로만 대화할 수 있습니다.</p>:<>
   {/* 13.55: one coach. This page and the "고민 상담" tab of the top-bar coach share one conversation. */}
   <p className="problem-one-coach">위쪽 <b>AI 코치</b> 창의 ‘고민 상담’과 같은 대화예요. 설정을 바꾸거나 훈련을 바로 열고 싶으면
    <button type="button" className="utility-button-quiet" onClick={()=>openChat(true,'chat')}>AI 코치와 대화하기</button></p>
   <ProblemTalk/>
  </>}
 </section>;
}

/** The conversation itself: the whole page here, a single column in the coach panel (`compact`). */
export function ProblemTalk({compact=false}:{compact?:boolean}){
 const history=useApp(s=>s.history),{cases,active,messages,say,pick,open,remove,absorb}=useProblems();
 const [draft,setDraft]=useState(''),end=useRef<HTMLLIElement>(null),shown=useRef(messages.length);
 useEffect(()=>{absorb(history);},[history,absorb]);
 useEffect(()=>{if(messages.length>shown.current)end.current?.scrollIntoView({block:'start',behavior:'smooth'});shown.current=messages.length;},[messages.length]);
 const current=cases.find(c=>c.id===active),log=useMemo(()=>[GREETING,...messages],[messages]);
 // The card sits under the newest answer about its case, so there is one card however long the talk gets.
 const cardAt=current?log.map(m=>m.caseId).lastIndexOf(current.id):-1;
 const from=log.map(m=>m.from).lastIndexOf('me');
 const send=(event:FormEvent)=>{event.preventDefault();if(!draft.trim())return;say(draft,history);setDraft('');};
 const choose=(choice:Choice)=>pick(choice,history);
 const id=compact?'problem-input-panel':'problem-input';
 return <div className={compact?'problem-layout problem-layout-compact':'problem-layout'}>
   <div className="problem-chat">
    <ol className="problem-log" role="log" aria-label="AI 코치와의 대화">{log.map((message,i)=><Fragment key={i}>
     <Message anchor={i===from?end:undefined} message={message} latest={i===log.length-1} onPick={choose}/>
     {i===cardAt&&current&&<li className="problem-card-slot"><ProblemCard c={current} history={history} onCause={(label,cause)=>choose({label,cause})}/></li>}
    </Fragment>)}</ol>
    {!messages.length&&<Choices choices={starterChoices()} onPick={choose}/>}
    <form className="problem-form" onSubmit={send}>
     <label className="visually-hidden" htmlFor={id}>고민 적기</label>
     <input id={id} value={draft} maxLength={300} autoComplete="off" placeholder="예: 각을 잡고 있어도 상대가 스윙하면 져요" onChange={event=>setDraft(event.target.value)}/>
     <button type="submit" className="primary-button" disabled={!draft.trim()}><Send size={16} aria-hidden="true"/><span>보내기</span></button>
    </form>
    <p className="field-note">분석은 이 브라우저 안에서 합니다. 구글 계정을 연동하면 고민과 테스트 결과를 그 계정에도 저장합니다.
     원인은 말씀하신 내용과 훈련 기록으로 추정한 것입니다.</p>
   </div>
   {cases.length>0&&<aside className="problem-cases" aria-labelledby={`${id}-cases`}><h2 id={`${id}-cases`}>내 고민</h2>
    <ul>{cases.map(c=><CaseRow key={c.id} c={c} active={c.id===active} onOpen={()=>open(c.id)} onRemove={()=>remove(c.id)}/>)}</ul></aside>}
  </div>;
}
