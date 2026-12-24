import {Fragment,useEffect,useState} from 'react';
import {Target} from 'lucide-react';
import {ALL_WEAPONS} from '../config/weapons';
import type {SessionData} from '../engine/types';
import {drillVerdict} from '../training/coach/coachHook';
import {drillConditions} from '../training/coach/drillConditions';
import {goalLine,type DrillVerdict,type GoalState} from '../training/coach/drillGoal';
import {trainingMapTitle} from './trainingPresentation';
import './dailyTraining.css';

const STATE:Record<GoalState,{text:string;tone:'good'|'warn'|'neutral'}>={
 met:{text:'목표 달성',tone:'good'},
 reached:{text:'목표 수치 도달',tone:'good'},
 below:{text:'아직 목표 전',tone:'warn'},
 more:{text:'기록이 더 필요함',tone:'neutral'},
 baseline:{text:'첫 기준 기록',tone:'neutral'},
};
const NOTE:Partial<Record<GoalState,string>>={
 reached:'한 번의 기록이라 우연일 수 있습니다. 한두 번 더 해서 유지되면 달성입니다.',
 baseline:'비교할 이전 기록이 없어, 이번 기록을 다음 목표의 기준으로 삼습니다.',
};

/** What a coach drill sets, as one line: gun, targets, distance, time. `targets` leaves out what the briefing lists itself. */
export function DrillConditionsText({drill,targets=false}:{drill:string;targets?:boolean}){
 const c=drillConditions(drill);if(!c)return null;
 const s=c.settings,parts:string[]=[];
 if(!targets&&c.weapon)parts.push(ALL_WEAPONS[c.weapon].name);
 if(c.mode==='free'){if(!targets)parts.push(trainingMapTitle({practiceMap:s.practiceMap!}));}
 else if(c.mode!=='spray'){parts.push(`표적 ${s.targetCount}개`);if(c.mode!=='tracking')parts.push(`${s.targetDistance}m`);}
 if(!targets)parts.push(`${s.duration}초`);
 return <>{parts.map((part,i)=><Fragment key={part}>{i>0&&' · '}<span>{part}</span></Fragment>)}</>;
}

export function useDrillVerdict(session:SessionData|undefined):DrillVerdict|null{
 const [found,setFound]=useState<{id:string;verdict:DrillVerdict|null}|null>(null),id=session?.id;
 useEffect(()=>{if(!id)return;let live=true;void drillVerdict(id).then(verdict=>{if(live)setFound({id,verdict});});return()=>{live=false;};},[id]);
 return found&&found.id===id?found.verdict:null;
}

export function GoalLines({verdict}:{verdict:DrillVerdict}){
 if(verdict.warmup)return <p className="drill-goal-note">손풀기는 점수 목표가 없습니다.</p>;
 const lines=verdict.goals.map(goalLine);
 return <><ul className="drill-goals">{lines.map((line,i)=><li key={i}>
   <span className="drill-goal-label">{line.label}</span>
   <span className="drill-goal-values">{line.measured!==null&&<b>{line.measured}</b>}
    {line.target!==null&&<span><span>목표</span> {line.target} <span>{line.atLeast?'이상':'이하'}</span></span>}
    {(line.state==='more'||line.measured===null)&&<span><span>기록</span> {line.samples}/{line.needed}</span>}</span>
   <span className={`drill-goal-state drill-goal-${STATE[line.state].tone}`}>{STATE[line.state].text}</span>
  </li>)}</ul>
  {[...new Set(lines.map(line=>NOTE[line.state]))].map(note=>note&&<p className="drill-goal-note" key={note}>{note}</p>)}</>;
}

/** 13.30, results screen: did this coach drill reach its goal? */
export function DrillOutcome({session}:{session:SessionData}){
 const verdict=useDrillVerdict(session);
 if(!verdict||!verdict.warmup&&!verdict.goals.length)return null;
 return <section className="data-card drill-outcome" aria-label="코치 훈련 목표">
  <h3><Target size={17} aria-hidden="true"/> <span>코치 훈련 목표</span></h3>
  <GoalLines verdict={verdict}/>
  <p className="drill-goal-note">훈련을 위해 바꾼 무기와 설정은 원래대로 되돌렸습니다.</p>
 </section>;
}
