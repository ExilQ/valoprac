import {localeTag} from '../../i18n/locale';
import {useEffect,useState} from 'react';
import {number} from './AimCharts';
interface CaseResult {profile:string;
  method:string;
  runs:number;
  measurementBudget:number;
  meanRegret:number;
  withinPracticalRegionRate:number;
  inconclusiveRate:number;
  falseImprovementRate:number;
  gpLatentIntervalCoverage:number|null;
  cpuMilliseconds:number;}
interface Report {optimizer:{profiles:number;seedRuns:number;humanParticipants:number;methods:string[];results:CaseResult[]};
  coverage:{replications:number;covered:number;empirical:number;nominal:number};
  telemetry:{events:number;elapsedMs:number;bytes:number};}
const METHODS:Record<string,string>={grid:'균등 격자',random:'무작위',coarse:'단계적 국소 탐색',bayesian:'GP 상한 탐색'};
export function AimBenchReport(){
 const [report,setReport]=useState<Report|null>(null),[error,setError]=useState(false);
 useEffect(()=>{const controller=new AbortController();
   void fetch('/precision-validation.json',{signal:controller.signal}).then(r=>{if(!r.ok)throw new Error();
   return r.json();}).then(setReport).catch(e=>{if(e.name!=='AbortError')setError(true);});
   return()=>controller.abort();},[]);
 const average=(values:number[])=>values.reduce((sum,v)=>sum+v,0)/values.length;
 return <section className="settings-card precision-benchmark"><h3>동일 예산 탐색 알고리즘 검증</h3>{report?<><p>{report.optimizer.profiles}개 인공 응답 조건 × {report.optimizer.seedRuns}개 고정 난수 시드 × {report.optimizer.methods.length}개 방법 · 실제 사람 참가자 {report.optimizer.humanParticipants}명</p><p className="field-note">일반 조건은 방식별 48회 관측, 자료 부족 조건은 8회입니다. 기준 재시험과 독립 보류 측정도 예산에 포함합니다. 아래는 일반 예산 조건의 요약이며 개인 성능이 아닙니다.</p><div className="aim-table-wrap"><table className="aim-table"><thead><tr><th>방법</th><th>평균 최적값 손실 ↓</th><th>실용 영역 도달</th><th>판단 유보</th><th>실행당 CPU</th><th>GP 모형 포함률 최저</th></tr></thead><tbody>{report.optimizer.methods.map(method=>{const rows=report.optimizer.results.filter(r=>r.method===method&&r.measurementBudget===48),coverage=rows.flatMap(r=>r.gpLatentIntervalCoverage===null?[]:[r.gpLatentIntervalCoverage]);
   return rows.length?<tr key={method}><td>{METHODS[method]}</td><td>{number(average(rows.map(r=>r.meanRegret)),'',4)}</td><td>{number(average(rows.map(r=>r.withinPracticalRegionRate))*100,'%',1)}</td><td>{number(average(rows.map(r=>r.inconclusiveRate))*100,'%',1)}</td><td>{number(rows.reduce((n,r)=>n+r.cpuMilliseconds,0)/rows.reduce((n,r)=>n+r.runs,0),'ms',2)}</td><td>{coverage.length?number(Math.min(...coverage)*100,'%',1):'해당 없음'}</td></tr>:null;})}</tbody></table></div><p className="field-note">GP는 일부 합성 조건에서 손실이 작았지만 모든 조건에서 우세하지 않았습니다. 좁은 최고점·분리된 유효 영역·큰 잡음에서 모형 구간의 포함률이 낮을 수 있습니다. 기본값은 단순 탐색으로 유지합니다.</p><details><summary>구간 포함 검사와 측정 한계</summary><p>독립 Gaussian 짝 차이의 {report.coverage.replications}회 반복에서 명목 {number(report.coverage.nominal*100,'%',0)} 구간이 실제 값을 포함한 횟수는 {report.coverage.covered}회({number(report.coverage.empirical*100,'%',2)})입니다. 이 가정의 계산 검사이며 실제 사람의 포함 확률을 보장하지 않습니다.</p><p>기존 입력 버퍼 CPU 계측: {report.telemetry.events.toLocaleString(localeTag())}회 기록에 {number(report.telemetry.elapsedMs,'ms')}, 고정 버퍼 {number(report.telemetry.bytes/1024/1024,'MiB')}. 실제 마우스 지연·센서 정확도·모니터 FPS 측정이 아닙니다.</p></details></>:<p className="field-note">{error?'실행 보고서를 아직 읽지 못했습니다. 검증된 배포 빌드에서 생성합니다.':'실행된 검증 보고서를 불러옵니다…'}</p>}<div className="practice-buttons"><a href="/precision-validation.json" target="_blank" rel="noreferrer">조건별 실제 실행 수치</a><a href="/aim-methodology.html" target="_blank" rel="noreferrer">방법과 연구 근거</a></div></section>;
}
