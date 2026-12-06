import {useMemo,useState} from 'react';
import {useApp} from '../../app/store';
import type {AimPlan,AimRecord,AimSetup} from '../types';
import {createPrecisionPlan,protocolEligibility,estimatePrecisionMinutes,resumePrecisionPlan,protocolProgress} from '../precision/protocol';
import {precisionReport} from '../statistics';
type Mode='quick'|'precision'|'longitudinal';
type Stage='baseline'|'coarse'|'fine'|'heldout'|'retention';
const MODES:Record<Mode,{title:string;time:string;description:string}>={quick:{title:'빠른 보정',time:'약 5–8분',description:'정밀 클릭·미세 보정·반응형 추적 중심. 결과는 잠정 후보입니다.'},precision:{title:'정밀 보정',time:'약 20–40분',description:'일곱 중립 과제와 반복 비교. 블록 사이 휴식·여러 세션 이어하기.'},longitudinal:{title:'장기 연구',time:'여러 날에 나누어',description:'독립 세션 재측정과 24시간 이후 유지 검사. 일별 변동을 분리합니다.'}};
const STAGES:{id:Stage;name:string;description:string}[]=[{id:'baseline',name:'기준 측정',description:'현재 감도에서 개인 변동과 입력 품질 확인'},{id:'coarse',name:'범위 탐색',description:'가까운 후보를 같은 표적과 교차 순서로 비교'},{id:'fine',name:'세부 비교',description:'유망한 범위와 기준 감도를 다시 시험'},{id:'heldout',name:'보류 검증',description:'새 표적 시드로 기준 A와 후보 B 비교'},{id:'retention',name:'지연 유지',description:'24시간 이후 같은 조건의 기준 성능 확인'}];
/** Stored selection: only own MODES keys and string protocol ids survive. */
export function parsePrecisionSelection(raw:unknown):{mode:Mode;ids:Record<string,string>}{
  const v=raw&&typeof raw==='object'?raw as {mode?:unknown;ids?:unknown}:{};
  const mode=typeof v.mode==='string'&&Object.hasOwn(MODES,v.mode)?v.mode as Mode:'quick';
  const ids:Record<string,string>={};
  if(v.ids&&typeof v.ids==='object'&&!Array.isArray(v.ids))for(const [k,id] of Object.entries(v.ids))if(typeof id==='string'&&id.length<=200)ids[k]=id;
  return{mode,ids};}
function loadSelection(){try{return parsePrecisionSelection(JSON.parse(localStorage.getItem('valoprac-precision-selection-v1')??'{}'));}
  catch{return parsePrecisionSelection(null);}}
const newId=()=>globalThis.crypto?.randomUUID?.()??`precision-${Date.now()}-${Math.floor(Math.random()*1e6)}`;
export function PrecisionProtocol({setup,records,plans,onPlan,onTactical}:{setup:AimSetup;records:AimRecord[];plans:AimPlan[];onPlan?:(plan:AimPlan)=>void;onTactical?:()=>void}){
 const settings=useApp(s=>s.settings),[selection,setSelection]=useState(loadSelection),[notice,setNotice]=useState('');
 const mode=selection.mode,identity=`${mode}|${setup.base}|${setup.dpi}|${settings.fov}|${settings.degreesPerCount}|${setup.goal}`,protocolId=selection.ids[identity],eligibility=useMemo(()=>protocolEligibility(records,setup.base,mode,protocolId??'not-started'),[records,setup.base,mode,protocolId]),minutes=estimatePrecisionMinutes(mode),recommendation=useMemo(()=>precisionReport(records,setup.base,setup.goal),[records,setup.base,setup.goal]);
 const chooseMode=(mode:Mode)=>{const next={...selection,mode};
   setSelection(next);
   try{localStorage.setItem('valoprac-precision-selection-v1',JSON.stringify(next));}catch{setNotice('단계 선택을 저장하지 못했습니다. 측정 기록은 별도로 보관됩니다.');}};
 const start=(stage:Stage)=>{if(!onPlan)return;
   const id=protocolId??newId(),next={...selection,ids:{...selection.ids,[identity]:id}};
   setSelection(next);
   try{localStorage.setItem('valoprac-precision-selection-v1',JSON.stringify(next));}catch{}
   try{const experimentSetup={...setup,alternative:recommendation.recommended??setup.alternative};
   onPlan(createPrecisionPlan(experimentSetup,settings,{mode,stage,records,protocolId:id}));
   setNotice('');}catch(e){setNotice(e instanceof Error?e.message:'측정 조건을 확인하세요.');}};
 const resumable=plans.filter(p=>p.protocol===mode&&p.protocolId===protocolId).find(p=>!protocolProgress(p,records).complete),progress=resumable?protocolProgress(resumable,records):null;
 return <section className="settings-card precision-protocol"><header className="precision-section-heading"><div><small>통제된 비교</small><h2>감도 비교 실험</h2></div><span>일반 훈련 감도 유지</span></header><div className="precision-mode-options" aria-label="감도 보정 방식">{(Object.entries(MODES) as [Mode,typeof MODES[Mode]][]).map(([id,m])=><button key={id} aria-pressed={mode===id} onClick={()=>chooseMode(id)}><small>{m.time}</small><strong>{m.title}</strong><span>{m.description}</span></button>)}</div><p className="field-note">{mode==='longitudinal'?'한 번의 최고 점수 대신 서로 다른 날의 반복 결과를 확인합니다.':`권장 측정 시간 ${minutes.min}–${minutes.max}분. 표적 획득 속도와 휴식에 따라 더 걸릴 수 있습니다.`} 블록을 마치고 종료하면 저장한 단계에서 이어갈 수 있습니다. 무효·중단 블록은 다시 측정합니다.</p>
 {resumable&&progress&&<div className="precision-resume"><span>저장한 {resumable.stage??'측정'} 단계 · {progress.completedBlocks}/{progress.totalBlocks}블록 완료</span><button className="secondary-button" disabled={!onPlan} onClick={()=>onPlan?.(resumePrecisionPlan(resumable,records))}>저장한 단계 이어하기</button></div>}
 <ol className="precision-stages">{STAGES.map((stage,i)=>{const state=eligibility[stage.id];
   return <li key={stage.id}><span className="precision-stage-index">{String(i+1).padStart(2,'0')}</span><div><strong>{stage.name}</strong><p>{stage.description}</p><small>{state.reason}</small></div><button disabled={!state.allowed||!onPlan} onClick={()=>start(stage.id)}>{stage.id==='retention'?'유지 검사 시작':'측정 시작'}</button></li>;})}</ol>
 <div className="tactical-assessment-entry"><div><h3>전술 FPS · ADS 전이 평가</h3><p>실제 이동·엄폐·무기 산포를 사용하는 독립 평가입니다. 밴달·팬텀 ADS와 오퍼레이터 2.5배·5배 결과를 나누어 기록합니다.</p></div><button className="secondary-button" disabled={!onTactical} onClick={onTactical}>실제 전술·스코프 평가</button></div><p className="field-note">전술 사격의 이동·반동·산포 원인은 조준 오차와 구분합니다. 실전 평가만으로 감도를 고르거나, 중립 과제와 원점수를 단순 평균하지 않습니다.</p>{notice&&<p className="inline-notice" role="status">{notice}</p>}</section>;
}
