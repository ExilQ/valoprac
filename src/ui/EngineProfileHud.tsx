import type {EngineProfile,PhaseStat} from '../engine/profiling/FrameProfiler';

const ms=(s:PhaseStat)=>`${s.mean.toFixed(2)} / ${s.p95.toFixed(2)}`;
const count=(n:number)=>n>=10000?`${(n/1000).toFixed(0)}k`:String(Math.round(n));

/** VWE 1 engine overlay: mean / 95th percentile milliseconds per phase of the last 240 drawn frames. */
export function EngineProfileHud({profile}:{profile:EngineProfile}){
 const gpu=profile.gpu?ms(profile.gpu):profile.gpuSupported?'…':'측정 불가';
 return <div className="performance-hud engine-profile" data-engine-profile="">
  <div>엔진 평균 / 상위 5% 밀리초 <span>·</span> 물리 {ms(profile.simulation)} <span>·</span> 준비 {ms(profile.prepare)}
   <span>·</span> 제출 {ms(profile.submit)} <span>·</span> CPU 합계 {ms(profile.cpu)} <span>·</span> GPU {gpu}</div>
  <div>그리기 호출 {profile.calls} <span>·</span> 삼각형 {count(profile.triangles)} <span>·</span> 해상도 {profile.width}×{profile.height}
   <span>·</span> 픽셀 비율 {profile.pixelRatio.toFixed(2)} <span>·</span> 동적 해상도 {Math.round(profile.resolution*100)}%
   <span>·</span> 건너뛴 프레임 {profile.skipped}</div>
 </div>;
}
