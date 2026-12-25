import type {ReactNode} from 'react';
import type {ElementNode} from '@valoprac/ai-genui';
import {DrillConditionsText} from './DrillOutcome';
import type {CoachCard as CoachCardData} from '../training/coach/aiCoach';

// 13.18: draws the AI coach's OpenUI card (thesysdev/openui format) with the site's own
// components. The tree was already read back against the coach catalog in aiCoach.ts;
// this side only maps component names to markup. Every string is rendered as text,
// never as HTML, and a component a screen cannot act on (chat buttons on the results
// screen) is left out rather than drawn without a purpose.
//
// The card is laid out to be read at a glance: a verdict line, one aligned row per
// metric with its change against the usual as a coloured chip, one row per skill
// with its status chip, and a single next drill.

const SKILL_LABEL:Record<string,string>={headshot:'헤드샷 정밀도',firstShot:'첫 발 정확도',braking:'제동 후 사격 타이밍',
  spray:'반동(스프레이) 제어',tracking:'이동 표적 추적',reaction:'방향 전환 반응'};
const CONFIDENCE:Record<string,string>={high:'신뢰도 높음',medium:'신뢰도 보통',low:'신뢰도 낮음',insufficient:'판단 보류'};
const TREND:Record<string,string>={improving:'↗ 개선 중',flat:'→ 정체',declining:'↘ 하락 중'};
const STEP:Record<string,string>={met:'달성',missed:'미달',in_progress:'진행 중',not_started:'시작 전'};

const isNode=(v:unknown):v is ElementNode=>typeof v==='object'&&v!==null&&(v as {type?:unknown}).type==='element'&&typeof (v as {typeName?:unknown}).typeName==='string';
const nodes=(v:unknown)=>Array.isArray(v)?v.filter(isNode):[];
const str=(v:unknown)=>typeof v==='string'?v:typeof v==='number'?String(v):'';
const tone=(v:unknown)=>v==='good'||v==='warn'?v:'neutral';
const share=(value:unknown,max:unknown)=>{const m=Number(max)>0?Number(max):1;const v=Number(value);return Number.isFinite(v)?Math.round(Math.max(0,Math.min(1,v/m))*100):0;};

/** "33.8%" / "0.35 m" / "0.31 s" → number and unit; null for anything else ("첫 기록"). */
function measure(text:string):{n:number;unit:string}|null{
  const m=/^\s*(-?\d+(?:\.\d+)?)\s*(%|m|s|ms)?\s*$/.exec(text);
  return m?{n:Number(m[1]),unit:m[2]??''}:null;
}

/** The change from the usual to this session as a chip: "▲ +26.2%p", "▼ 0.05 m", "평소와 같음". */
export function changeChip(before:string,now:string,direction:string):{text:string;tone:'good'|'warn'|'neutral'}{
  const a=measure(before),b=measure(now);
  if(!a||!b||a.unit!==b.unit)return {text:before==='첫 기록'?'첫 기록':`평소 ${before}`,tone:'neutral'};
  const decimals=Math.max(...[before,now].map(t=>(/\.(\d+)/.exec(t)?.[1]?.length??0)));
  const diff=Number((b.n-a.n).toFixed(decimals));
  if(diff===0)return {text:'평소와 같음',tone:'neutral'};
  const unit=a.unit==='%'?'%p':a.unit?` ${a.unit}`:'';
  // The arrow follows the number; the colour says whether that is good (lower is better for spray and reaction).
  // 'same' comes from the session's rank among recent ones, so a value inside the usual
  // range still shows its real difference, in neutral grey (13.19).
  const text=`${diff>0?'▲ +':'▼ −'}${Math.abs(diff).toFixed(decimals)}${unit}`;
  return {text,tone:direction==='better'?'good':direction==='worse'?'warn':'neutral'};
}

function Chip({tone:t,children}:{tone:string;children:ReactNode}){
  return <span className={`coach-chip coach-chip-${t}`}>{children}</span>;
}

function Track({percent,tone:t}:{percent:number;tone:string}){
  return <span className="coach-card-track" aria-hidden="true"><span className={`coach-card-fill coach-fill-${t}`} style={{width:`${percent}%`}}/></span>;
}

/** 13.48: what the chat window can do with the buttons on a card; the results screen has no chat. */
export interface CoachCardChat {ask:(question:string)=>void;command:(commandId:string)=>void}
/** Titles that only say who is talking; the chat shows that already. */
const PLAIN_TITLES=new Set(['VALOPRAC 코치','도움말']);
interface CardProps {card:CoachCardData;onDrill:(drill:string)=>void;chat?:CoachCardChat}

function Block({node,card,onDrill,chat}:CardProps&{node:ElementNode}):ReactNode{
  const p=node.props;
  const children=(v:unknown)=>nodes(v).map((child,i)=><Block key={`${child.statementId??child.typeName}-${i}`} node={child} card={card} onDrill={onDrill} chat={chat}/>);
  switch(node.typeName){
    case 'Section':return <div className="coach-card-group"><p className="coach-card-eyebrow">{str(p.title)}</p>
      <div className="coach-card-rows">{children(p.children)}</div></div>;
    case 'Bars':return <div className="coach-card-group"><p className="coach-card-eyebrow">{str(p.title)}</p>
      <div className="coach-card-rows">{children(p.items)}</div></div>;
    case 'Compare':{const chip=changeChip(str(p.before),str(p.now),str(p.direction));
      return <div className="coach-card-row"><span className="coach-card-label">{str(p.label)}</span>
        <b className="coach-card-value">{str(p.now)}</b><Chip tone={chip.tone}>{chip.text}</Chip></div>;}
    case 'Bar':{const [status,detail]=str(p.display).includes(' · ')?str(p.display).split(' · ',2):['',str(p.display)];
      return <div className="coach-card-row coach-card-bar-row" role="img" aria-label={`${str(p.label)} ${str(p.display)}`}>
        <span className="coach-card-label">{str(p.label)}</span><Track percent={share(p.value,p.max)} tone={tone(p.tone)}/>
        <span className="coach-card-detail">{detail}</span>{status?<Chip tone={tone(p.tone)}>{status}</Chip>:<span/>}
      </div>;}
    case 'SkillBar':{const label=SKILL_LABEL[str(p.skill)]??'';
      const note=[CONFIDENCE[str(p.confidence)],TREND[str(p.trend)]].filter(Boolean).join(' · ');
      return <div className="coach-card-row coach-card-bar-row" role="img" aria-label={`${label} ${str(p.value)}`}>
        <span className="coach-card-label">{label}</span><Track percent={share(p.score,100)} tone="neutral"/>
        <span className="coach-card-detail">{str(p.value)}</span><Chip tone="neutral">{note}</Chip>
      </div>;}
    case 'Stats':return <div className="coach-card-rows">{children(p.items)}</div>;
    case 'Stat':return <div className="coach-card-row"><span className="coach-card-label">{str(p.label)}</span>
      <b className="coach-card-value">{str(p.value)}</b>{str(p.note)?<Chip tone={tone(p.tone)}>{str(p.note)}</Chip>:<span/>}</div>;
    case 'Text':return <p className={`coach-card-text coach-card-text-${tone(p.tone)}`}>{str(p.body)}</p>;
    case 'Note':return <p className="coach-card-note">{str(p.text)}</p>;
    case 'Finding':{const evidence=nodes(p.evidence);
      return <div className="coach-card-group"><p className="coach-card-eyebrow">{str(p.title)}</p>
        <p className="coach-card-text">{str(p.headline)}</p>
        {evidence.length>0&&<ul className="coach-card-list">{evidence.map((e,i)=><li key={i}>
          <b>{str(e.props.metric)}</b> {str(e.props.value)}{str(e.props.detail)?` · ${str(e.props.detail)}`:''}
        </li>)}</ul>}
      </div>;}
    case 'Step':{const goals=Array.isArray(p.goals)?p.goals.map(str).filter(Boolean):[];
      return <div className="coach-card-row coach-card-step"><span className="coach-card-label">{str(p.title)}</span>
        <span className="coach-card-detail">{goals[0]??''}</span><Chip tone={str(p.status)==='met'?'good':'neutral'}>{STEP[str(p.status)]??''}</Chip>
      </div>;}
    case 'Drill':{const drill=card.drills[str(p.drillId)];if(!drill)return null;
      return <div className="coach-card-next">
        <div className="coach-card-next-main">
          <p className="coach-card-eyebrow">다음 연습 · {str(p.minutes)}분</p>
          <p className="coach-card-next-title">{drill.title}</p>
          <p className="coach-card-next-reason">{str(p.reason)}</p>
          <p className="coach-card-next-reason"><DrillConditionsText drill={str(p.drillId)}/></p>
          <details className="coach-card-how"><summary>방법 보기</summary><p>{drill.instructions}</p>
            {str(p.success)&&<p>성공 기준: {str(p.success)}</p>}</details>
        </div>
        <button type="button" className="primary-button coach-card-start" onClick={()=>onDrill(str(p.drillId))}>이 조건으로 시작</button>
      </div>;}
    case 'HelpLink':{const article=card.help?.[str(p.articleId)];if(!article||!chat)return null;
      return <div className="coach-card-group"><p className="coach-card-eyebrow">{article.title}</p>
        <p className="coach-card-text coach-card-help">{article.body}</p>
        {article.href&&<a className="coach-card-link" href={article.href} target="_blank" rel="noopener">안내 문서 열기</a>}</div>;}
    case 'Buttons':return chat?<div className="coach-card-buttons">{children(p.items)}</div>:null;
    case 'CommandButton':return chat?<button type="button" className="secondary-button" onClick={()=>chat.command(str(p.commandId))}>{str(p.label)}</button>:null;
    case 'AskButton':return chat?<button type="button" className="secondary-button" onClick={()=>chat.ask(str(p.question))}>{str(p.label)}</button>:null;
    default:return null;
  }
}

/** The coach's OpenUI card. The Report's title is the verdict; its tone colours the marker beside it. */
export function CoachCard({card,onDrill,chat}:CardProps){
  const root=card.root;
  if(root.typeName!=='Report')return null;
  const title=str(root.props.title);
  return <div className="coach-card">
    {!(chat&&PLAIN_TITLES.has(title))&&<p className={`coach-card-verdict coach-card-verdict-${tone(root.props.tone)}`}>{title}</p>}
    {nodes(root.props.children).map((child,i)=><Block key={`${child.statementId??child.typeName}-${i}`} node={child} card={card} onDrill={onDrill} chat={chat}/>)}
  </div>;
}
