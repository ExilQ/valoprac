import {Play} from 'lucide-react';
import {useApp} from '../app/store';
import {localeTag} from '../i18n/locale';
import {drillsFor} from '../../packages/valoprac-ai/src/coach/drills';
import {TEST_CONDITIONS,TEST_PARTS} from '../training/skillTest/conditions';
import {LEVEL_TESTS,nextPart,officialTests,openAttempt,RETEST_DAYS,retestDue,shownScore,standing,testBefore,weakestSkill,type TestRecord} from '../training/skillTest/skillTest';
import {useSkillTest} from '../training/skillTest/useSkillTest';
import {ChangeText} from './SkillTestOutcome';
import {DrillConditionsText} from './DrillOutcome';
import type {SkillId} from '../../packages/valoprac-ai/src/coach/types';
import './skillTest.css';

const day=(at:number)=>new Date(at).toLocaleDateString(localeTag(),{month:'short',day:'numeric'});
/** Official scores of one skill, evenly spaced; the shaded band is the current level. */
function SkillTrend({title,points,level}:{title:string;points:{at:number;score:number}[];level:number}){
 const W=240,H=64,PAD=6,x=(i:number)=>points.length<2?W/2:PAD+i*(W-2*PAD)/(points.length-1),y=(score:number)=>PAD+(100-score)*(H-2*PAD)/100;
 return <svg className="skill-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title} 점수 추이`}>
  <rect x="0" width={W} y={y(level*10)} height={y(level*10-10)-y(level*10)} className="skill-trend-band"/>
  <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="skill-trend-axis"/>
  {points.length>1&&<polyline points={points.map((p,i)=>`${x(i)},${y(p.score)}`).join(' ')} className="skill-trend-line"/>}
  {points.map((p,i)=><g key={i}><circle cx={x(i)} cy={y(p.score)} r="4" className="skill-trend-dot"/>
   <rect x={x(i)-10} y="0" width="20" height={H} fill="transparent"><title>{`${day(p.at)} · ${p.score}점`}</title></rect></g>)}
 </svg>;
}
/** Points shown in a trend: more would run together at this size. */
const SHOWN=20;

function SkillCard({skill,title,tests}:{skill:SkillId;title:string;tests:readonly TestRecord[]}){
 const now=standing(tests,skill),scored=tests.filter(t=>t.results[skill]),last=scored.at(-1);
 if(!now||!last)return <li className="skill-card"><h3>{title}</h3><p className="skill-note">아직 점수가 없습니다.</p></li>;
 const before=testBefore(tests,last);
 return <li className="skill-card">
  <h3>{title}</h3>
  <p className="skill-level"><b>{now.level}<small>/10단계</small></b><span>{shownScore(now.score)}<small>점</small></span></p>
  <p className="skill-margin">{`오차 ±${now.margin}단계`}</p>
  <SkillTrend title={title} level={now.level} points={scored.slice(-SHOWN).map(t=>({at:t.at,score:shownScore(t.results[skill]!.score)}))}/>
  <p className="skill-last"><span>최근 시험</span> <b>{shownScore(last.results[skill]!.score)}<small>점</small></b> <ChangeText before={before?.results[skill]} now={last.results[skill]!}/></p>
 </li>;
}

/** 13.40, history page: levels, their course, and every test. */
export function SkillTestHistory(){
 const state=useSkillTest(),{records}=state,start=useApp(s=>s.startSkillTest),startDrill=useApp(s=>s.startDrill),now=Date.now();
 const tests=officialTests(records),going=!!nextPart(openAttempt(state,now)),weakest=weakestSkill(records,now);
 const drill=weakest&&drillsFor(weakest,'core')[0],old=records.some(r=>r.conditions!==TEST_CONDITIONS);
 return <div className="skill-history">
  <div className="skill-head"><div><h2>실력 측정</h2>
   <p>{!tests.length?'아직 공식 시험이 없습니다. 약 6분이면 여섯 가지 기술의 단계가 나옵니다.':retestDue(records,now)?'마지막 시험이 2주를 넘었습니다. 다시 재면 그동안의 변화를 알 수 있습니다.'
    :<><span>2주에 한 번 다시 재는 것을 권합니다.</span> <span>다음 권장일</span> · {day(tests.at(-1)!.at+RETEST_DAYS*86_400_000)}</>}</p></div>
   <button type="button" className={tests.length&&!retestDue(records,now)&&!going?'secondary-button':'primary-button'} onClick={()=>start()}><Play size={16} fill="currentColor" aria-hidden="true"/>
    {' '}<span>{going?'이어서 측정하기':'실력 측정 시작'}</span></button></div>
  {tests.length>0&&<ul className="skill-cards">{TEST_PARTS.map(({skill,title})=><SkillCard key={skill} skill={skill} title={title} tests={tests}/>)}</ul>}
  {drill&&<section className="data-card skill-weakest" aria-labelledby="skill-weakest-title"><div>
   <h3 id="skill-weakest-title"><span>가장 낮은 항목</span> · <span>{TEST_PARTS.find(p=>p.skill===weakest)!.title}</span></h3>
   <p><span>{drill.title}</span> · <DrillConditionsText drill={drill.id}/></p></div>
   <button type="button" className="primary-button" onClick={()=>startDrill(drill.id)}><Play size={16} fill="currentColor" aria-hidden="true"/> <span>이 항목 훈련하기</span></button></section>}
  {records.length>0&&<details className="skill-table"><summary>모든 시험 기록</summary><div><table>
   <thead><tr><th scope="col">날짜</th><th scope="col">구분</th><th scope="col">시험 조건</th>{TEST_PARTS.map(p=><th scope="col" key={p.skill}>{p.title}</th>)}</tr></thead>
   <tbody>{[...records].reverse().map(r=><tr key={r.id}><th scope="row">{new Date(r.at).toLocaleDateString(localeTag())}</th><td>{r.official?'공식':'연습'}</td><td>{`${r.conditions}번`}</td>
    {TEST_PARTS.map(p=><td key={p.skill}>{r.results[p.skill]?shownScore(r.results[p.skill]!.score):'–'}</td>)}</tr>)}</tbody></table></div></details>}
  <div className="skill-about"><h3>점수를 읽는 법</h3><ul>
   <li>점수는 코치가 쓰는 하한과 목표를 0점과 100점으로 놓은 이 훈련장의 자체 기준입니다. 다른 사람과 비교한 순위가 아닙니다.</li>
   <li>{`단계는 최근 공식 시험 ${LEVEL_TESTS}번을 모아 정합니다. 시험 한 번은 오차가 커서, 오차보다 뚜렷하게 벗어날 때만 단계를 바꿉니다.`}</li>
   <li>시험 조건이 바뀌면 조건 번호도 바뀌며, 번호가 다른 점수는 서로 비교하지 않습니다.</li>
   {old&&<li>이전 조건으로 본 시험은 단계와 추이에서 뺐습니다.</li>}</ul></div>
 </div>;
}
