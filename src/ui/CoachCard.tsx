import type {ReactNode} from 'react';
import type {ElementNode} from '@valoprac/ai-genui';
import type {Mode} from '../engine/types';
import type {CoachCard as CoachCardData} from '../training/coach/aiCoach';

// 13.18: draws the AI coach's OpenUI card (thesysdev/openui format) with the site's own
// components. The tree was already read back against the coach catalog in aiCoach.ts;
// this side only maps component names to markup. Every string is rendered as text,
// never as HTML, and a component this screen cannot act on (chat buttons, help
// links) is left out rather than drawn without a purpose.

const SKILL_LABEL:Record<string,string>={headshot:'헤드샷 정밀도',firstShot:'첫 발 정확도',braking:'제동 후 사격 타이밍',
  spray:'반동(스프레이) 제어',tracking:'이동 표적 추적',reaction:'방향 전환 반응'};
const CONFIDENCE:Record<string,string>={high:'신뢰도 높음',medium:'신뢰도 보통',low:'신뢰도 낮음',insufficient:'판단 보류'};
const TREND:Record<string,string>={improving:'↗ 개선 중',flat:'→ 정체',declining:'↘ 하락 중'};
const STEP:Record<string,string>={met:'달성',missed:'미달',in_progress:'진행 중',not_started:'시작 전'};
const DIRECTION:Record<string,string>={better:'좋아짐',worse:'주춤',same:'비슷'};

const isNode=(v:unknown):v is ElementNode=>typeof v==='object'&&v!==null&&(v as {type?:unknown}).type==='element'&&typeof (v as {typeName?:unknown}).typeName==='string';
const nodes=(v:unknown)=>Array.isArray(v)?v.filter(isNode):[];
const str=(v:unknown)=>typeof v==='string'?v:typeof v==='number'?String(v):'';
const toneClass=(n:ElementNode)=>n.props.tone==='good'||n.props.tone==='warn'?` coach-card-${n.props.tone}`:'';
const share=(value:unknown,max:unknown)=>{const m=Number(max)>0?Number(max):1;const v=Number(value);return Number.isFinite(v)?Math.round(Math.max(0,Math.min(1,v/m))*100):0;};

function Track({percent}:{percent:number}){
  return <span className="coach-card-track" aria-hidden="true"><span className="coach-card-fill" style={{width:`${percent}%`}}/></span>;
}

function Block({node,card,onDrill}:{node:ElementNode;card:CoachCardData;onDrill:(mode:Mode)=>void}):ReactNode{
  const p=node.props;
  const children=(v:unknown)=>nodes(v).map((child,i)=><Block key={child.statementId??`${child.typeName}-${i}`} node={child} card={card} onDrill={onDrill}/>);
  switch(node.typeName){
    case 'Section':return <div className="coach-card-section"><p className="coach-card-subtitle">{str(p.title)}</p>{children(p.children)}</div>;
    case 'Text':return <p className={`coach-card-text${toneClass(node)}`}>{str(p.body)}</p>;
    case 'Note':return <p className="field-note">{str(p.text)}</p>;
    case 'Stats':return <div className="coach-card-stats">{children(p.items)}</div>;
    case 'Stat':return <div className={`coach-card-stat${toneClass(node)}`}>
      <span>{str(p.label)}</span><b>{str(p.value)}</b>{str(p.note)&&<small>{str(p.note)}</small>}
    </div>;
    case 'Bars':return <div className="coach-card-bars" role="group" aria-label={str(p.title)}>
      <p className="coach-card-subtitle">{str(p.title)}</p>{children(p.items)}
    </div>;
    case 'Bar':{const percent=share(p.value,p.max);
      return <div className={`coach-card-bar${toneClass(node)}`} role="img" aria-label={`${str(p.label)} ${str(p.display)}`}>
        <span className="coach-card-label">{str(p.label)}</span><Track percent={percent}/>
        <span className="coach-card-value">{str(p.display)}</span>
      </div>;}
    case 'SkillBar':{const percent=share(p.score,100),label=SKILL_LABEL[str(p.skill)]??'';
      const note=[CONFIDENCE[str(p.confidence)],TREND[str(p.trend)]].filter(Boolean).join(' · ');
      return <div className="coach-card-bar" role="img" aria-label={`${label} ${str(p.value)}`}>
        <span className="coach-card-label">{label}</span><Track percent={percent}/>
        <span className="coach-card-value">{str(p.value)}</span><small>{note}</small>
      </div>;}
    case 'Compare':return <p className={`coach-card-compare coach-card-${str(p.direction)}`}>
      <span>{str(p.label)}</span> {str(p.before)} → <b>{str(p.now)}</b> <small>{DIRECTION[str(p.direction)]??''}</small>
    </p>;
    case 'Finding':{const evidence=nodes(p.evidence);
      return <div className="coach-card-box">
        <p className="coach-card-subtitle">{str(p.title)}</p><p className="coach-card-text">{str(p.headline)}</p>
        {evidence.length>0&&<ul>{evidence.map((e,i)=><li key={i}>
          <b>{str(e.props.metric)}</b> {str(e.props.value)}{str(e.props.detail)?` · ${str(e.props.detail)}`:''}
        </li>)}</ul>}
      </div>;}
    case 'Step':{const goals=Array.isArray(p.goals)?p.goals.map(str).filter(Boolean):[];
      return <div className="coach-card-box">
        <p className="coach-card-text"><span className="coach-card-badge">{STEP[str(p.status)]??''}</span> {str(p.title)}</p>
        {goals.length>0&&<ul>{goals.map(g=><li key={g}>{g}</li>)}</ul>}
      </div>;}
    case 'Drill':{const drill=card.drills[str(p.drillId)];if(!drill)return null;
      return <div className="coach-card-box coach-card-drill">
        <p className="coach-card-subtitle">{drill.title} <small>{str(p.minutes)}분</small></p>
        <p className="coach-card-text">{str(p.reason)}</p>
        <p className="coach-card-how">{drill.instructions}</p>
        {str(p.success)&&<p className="field-note">성공 기준: {str(p.success)}</p>}
        <button type="button" className="secondary-button coach-card-start" onClick={()=>onDrill(drill.mode)}>이 모드로 연습</button>
      </div>;}
    // Chat buttons and help links need the coach chat, which the results screen does not have.
    default:return null;
  }
}

/** The coach's OpenUI card. The Report's title is the card's headline. */
export function CoachCard({card,onDrill}:{card:CoachCardData;onDrill:(mode:Mode)=>void}){
  const root=card.root;
  if(root.typeName!=='Report')return null;
  return <div className={`coach-card${toneClass(root)}`}>
    <p className="coach-headline">{str(root.props.title)}</p>
    {nodes(root.props.children).map((child,i)=><Block key={child.statementId??`${child.typeName}-${i}`} node={child} card={card} onDrill={onDrill}/>)}
  </div>;
}
