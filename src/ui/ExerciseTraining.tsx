import {Button,Panel} from '../components/utility/Controls';
import {useEffect,useState} from 'react';
import type {SessionData,WeaponId} from '../engine/types';
import {WEAPON_ORDER, ALL_WEAPONS} from '../config/weapons';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_FLASH_OPTIONS,DEFAULT_WARMUP_OPTIONS,type ExerciseKind,type ExposureDistance,type ExposureSpread,type ExposureMap,type FlashCueDirection,type WarmupPace,type WarmupMotion,type ExposureMotion,type FlashCue,FLASH_MINIMUM_TURN_DEGREES,type ExerciseTargetSize,type ExerciseOptions,type ExerciseReport} from '../training/exercises/types';
import {clearExerciseBests,recordExerciseBest} from '../training/exercises/personalBest';
import {LEVEL_IDS,LEVEL_SPECS} from '../config/tactical';
import {SessionReplay} from './SessionReplay';
import {EXERCISE_TITLES,SCORE_LABEL} from './exerciseLabels';
import {useLocaleState} from '../i18n/locale';
import './exerciseTraining.css';

const EXERCISE_SUMMARY:Record<ExerciseKind,string>={
 warmup:'각을 잡고 지나가는 표적을 실제 3D 조준과 사격으로 제거하세요. 점수는 제거 수 하나로 비교합니다.',
 flash:'신호가 나타나면 마우스로 시야를 돌리세요. 실제 회전 시작과 기준 각도 도달 시점을 기록합니다. 측면·위쪽·아래쪽 신호는 신호에서 멀어지는 각도로 판정합니다.',
 exposure:'사선 곳곳에 멈춘 표적이 잠깐 나타났다가 사라집니다. 노출 시간 안에 제거하세요. 넓은 배치는 표적이 좌우 60°까지 흩어져 매번 크게 돌려야 합니다. 집중 전술 맵을 고르면 고른 두 문 사이 복도 끝에서 시작하고, 표적이 왼쪽 또는 오른쪽 문 너머 방에 무작위로 나타납니다. 점수는 제거 수, 기록은 제거까지 걸린 시간입니다.'};
/** 13.06: exposure target distance bands (EXPOSURE_DISTANCES). */
const DISTANCE_LABELS:Record<ExposureDistance,string>={close:'가까이 · 8–15m',standard:'기본 · 17–28m',long:'멀리 · 26–32m'};
/** 13.06: warm-up crossing lane distances (WARMUP_DISTANCES). */
const WARMUP_DISTANCE_LABELS:Record<ExposureDistance,string>={close:'가까이 · 10m',standard:'기본 · 20m',long:'멀리 · 30m'};
/** 13.06: warm-up and exposure target sizes (EXERCISE_TARGET_SIZES). */
const SIZE_LABELS:Record<ExerciseTargetSize,string>={small:'작게 · 0.7배',standard:'기본 · 1배',large:'크게 · 1.4배'};
/** 13.07: exposure target spread (EXPOSURE_WIDE). */
const SPREAD_LABELS:Record<ExposureSpread,string>={lane:'사선 · 정면 ±23°',wide:'넓게 · 좌우 60° · 7–10m'};
/** 13.11: where an exposure run takes place: the free range or one of the focused maps (ExposureOptions.map), between
 * its first two doors or (C33, ':right') its second and third (ExposureOptions.doors). */
type ExposurePlace='range'|ExposureMap|`${ExposureMap}:right`;
const PLACE_LABELS:Record<ExposurePlace,string>={range:'사격장',...Object.fromEntries(LEVEL_IDS.flatMap(id=>[[id,`${LEVEL_SPECS[id].title} · 왼쪽 두 문 사이`],
 [`${id}:right`,`${LEVEL_SPECS[id].title} · 오른쪽 두 문 사이`]]))} as Record<ExposurePlace,string>;
/** 13.07: flash cue directions (FlashCueDirection). */
export const CUE_DIRECTION_LABELS:Record<FlashCueDirection,string>={front:'정면',side:'측면 · 좌우 60°',above:'위쪽 · 40°',below:'아래쪽 · 40°',mixed:'무작위 · 정면·좌우·위',
 all:'전체 무작위 · 정면·좌우·위·아래',behind:'앞뒤 판단 · 정면이면 돌리고 뒤쪽이면 버티기',
 around:'전방위 · 앞·좌우·위·아래는 돌리고 뒤쪽은 버티기'};
/** 13.07: warm-up crossing speeds (WARMUP_PACES). */
const PACE_LABELS:Record<WarmupPace,string>={slow:'느리게 · 2.4m/s',standard:'기본 · 3.8m/s',fast:'빠르게 · 5.4m/s 달리기'};
/** 13.07: warm-up crossing motion (WARMUP_STOP). */
export const MOTION_LABELS:Record<WarmupMotion,string>={straight:'그대로 지나감',stop:'중간에 한 번 멈춤 · 0.35–0.6초',reverse:'중간에 한 번 되돌아감 · 0.6–1m',
 chain:'멈춤 → 되돌아감 → 잠깐 정지 연속',feint:'되돌아감 → 멈춤 연속 · 연속의 반대 순서',mixed:'섞어서 · 매번 그대로·멈춤·되돌아감·연속 중 하나',
 shuffle:'모두 섞어서 · 반대 순서 연속까지 다섯 가지 중 하나'};
/** 13.13 (C58): exposure target motion (EXPOSURE_SWING). */
export const EXPOSURE_MOTION_LABELS:Record<ExposureMotion,string>={still:'멈춰 있음',swing:'스윙 · 가운데 쪽으로 3.8m/s 달리며 나타남'};
export type ExerciseChoices={window:number;turn:number;exposure:number;distance:ExposureDistance;size:ExerciseTargetSize;cue:FlashCueDirection;spread:ExposureSpread;
 pace:WarmupPace;motion:WarmupMotion;
 /** 13.11: left out (or 'range') for the free range. */
 place?:ExposurePlace;
 /** 13.13 (C58): left out (or 'still') for still exposure targets. Only on the range's lanes. */
 exposureMotion?:ExposureMotion};
export function exerciseOptions(kind:ExerciseKind,{window,turn,exposure,distance,size,cue,spread,pace,motion,place='range',exposureMotion='still'}:ExerciseChoices):ExerciseOptions{
 // Standard distance and size are left out, as validateExerciseOptions stores them.
 const extras={...(distance==='standard'?{}:{distance}),...(size==='standard'?{}:{size})};
 if(kind==='warmup')return{...DEFAULT_WARMUP_OPTIONS,...extras,...(pace==='standard'?{}:{pace}),...(motion==='straight'?{}:{motion})};
 // The wide arc has its own distance, so it leaves the band out.
 // A map run uses the map's own rooms, so it takes neither the band nor the wide arc.
 if(kind==='exposure'&&place!=='range'){const [map,doors]=place.split(':') as [ExposureMap,string|undefined];
  return{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:exposure,...(size==='standard'?{}:{size}),map,...(doors==='right'?{doors:'right' as const}:{})};}
 if(kind==='exposure')return spread==='wide'?{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:exposure,...(size==='standard'?{}:{size}),spread}
  :{...DEFAULT_EXPOSURE_OPTIONS,exposureSeconds:exposure,...extras,...(exposureMotion==='swing'?{motion:'swing' as const}:{})};
 return{...DEFAULT_FLASH_OPTIONS,responseWindowSeconds:window,turnThresholdDegrees:turn,...(cue==='front'?{}:{cueDirection:cue})};
}

export function ExerciseSetup({kind,onStart}:{kind:ExerciseKind;onStart:(options:ExerciseOptions,weapon:WeaponId)=>void}){
 const [weapon,setWeapon]=useState<WeaponId>('rifleA'),[window,setWindow]=useState(.8),[turn,setTurn]=useState(100),[message,setMessage]=useState('');
 const [exposure,setExposure]=useState(DEFAULT_EXPOSURE_OPTIONS.exposureSeconds),[distance,setDistance]=useState<ExposureDistance>('standard'),[size,setSize]=useState<ExerciseTargetSize>('standard');
 const [cue,setCue]=useState<FlashCueDirection>('front'),[spread,setSpread]=useState<ExposureSpread>('lane');
 const [place,setPlace]=useState<ExposurePlace>('range'),[exposureMotion,setExposureMotion]=useState<ExposureMotion>('still');
 const [pace,setPace]=useState<WarmupPace>('standard'),[motion,setMotion]=useState<WarmupMotion>('straight');
 // A cue away from the front starts part-way turned, so its threshold starts 20° beyond that angle.
 const minimumTurn=FLASH_MINIMUM_TURN_DEGREES[cue];
 const pickCue=(next:FlashCueDirection)=>{setCue(next);setTurn(t=>Math.max(t,FLASH_MINIMUM_TURN_DEGREES[next]));};
 return <Panel className="exercise-setup"><p className="eyebrow">60초 · 독자적인 훈련 과제</p><h2>{EXERCISE_TITLES[kind]}</h2><p>{EXERCISE_SUMMARY[kind]}</p>
  <label className="practice-select">사용 무기<select value={weapon} onChange={e=>setWeapon(e.target.value as WeaponId)}>{WEAPON_ORDER.map(id=><option value={id} key={id}>{ALL_WEAPONS[id].name}</option>)}</select></label>
  {kind==='flash'&&<div className="exercise-option-row"><label>반응 창 <strong>{window.toFixed(2)}초</strong><input aria-label="플래시 반응 창" type="range" min="0.25" max="1.5" step="0.05" value={window} onChange={e=>setWindow(+e.target.value)}/></label><label>회전 기준 <strong>{turn}°</strong><input aria-label="플래시 회전 기준" type="range" min={minimumTurn} max="150" step="5" value={turn} onChange={e=>setTurn(+e.target.value)}/></label></div>}
  {kind==='flash'&&<div className="exercise-option-row"><label>신호 방향<select aria-label="플래시 신호 방향" value={cue} onChange={e=>pickCue(e.target.value as FlashCueDirection)}>
   {(Object.keys(CUE_DIRECTION_LABELS) as FlashCueDirection[]).map(id=><option value={id} key={id}>{CUE_DIRECTION_LABELS[id]}</option>)}</select></label></div>}
  {kind==='warmup'&&<div className="exercise-option-row"><label>표적 거리<select aria-label="웜업 표적 거리" value={distance} onChange={e=>setDistance(e.target.value as ExposureDistance)}>
   {(Object.keys(WARMUP_DISTANCE_LABELS) as ExposureDistance[]).map(id=><option value={id} key={id}>{WARMUP_DISTANCE_LABELS[id]}</option>)}</select></label>
   <label>표적 속도<select aria-label="웜업 표적 속도" value={pace} onChange={e=>setPace(e.target.value as WarmupPace)}>
    {(Object.keys(PACE_LABELS) as WarmupPace[]).map(id=><option value={id} key={id}>{PACE_LABELS[id]}</option>)}</select></label>
   <label>표적 움직임<select aria-label="웜업 표적 움직임" value={motion} onChange={e=>setMotion(e.target.value as WarmupMotion)}>
    {(Object.keys(MOTION_LABELS) as WarmupMotion[]).map(id=><option value={id} key={id}>{MOTION_LABELS[id]}</option>)}</select></label></div>}
  {kind==='exposure'&&<div className="exercise-option-row"><label>노출 시간 <strong>{exposure.toFixed(2)}초</strong>
   <input aria-label="표적 노출 시간" type="range" min="0.4" max="1.6" step="0.05" value={exposure} onChange={e=>setExposure(+e.target.value)}/></label>
   <label>훈련 장소<select aria-label="노출 훈련 장소" value={place} onChange={e=>setPlace(e.target.value as ExposurePlace)}>
    {(Object.keys(PLACE_LABELS) as ExposurePlace[]).map(id=><option value={id} key={id}>{PLACE_LABELS[id]}</option>)}</select></label>
   {place==='range'&&<label>표적 배치<select aria-label="노출 표적 배치" value={spread} onChange={e=>setSpread(e.target.value as ExposureSpread)}>
    {(Object.keys(SPREAD_LABELS) as ExposureSpread[]).map(id=><option value={id} key={id}>{SPREAD_LABELS[id]}</option>)}</select></label>}
   {place==='range'&&spread==='lane'&&<label>표적 거리<select aria-label="노출 표적 거리" value={distance} onChange={e=>setDistance(e.target.value as ExposureDistance)}>
    {(Object.keys(DISTANCE_LABELS) as ExposureDistance[]).map(id=><option value={id} key={id}>{DISTANCE_LABELS[id]}</option>)}</select></label>}
   {place==='range'&&spread==='lane'&&<label>표적 움직임<select aria-label="노출 표적 움직임" value={exposureMotion}
    onChange={e=>setExposureMotion(e.target.value as ExposureMotion)}>
    {(Object.keys(EXPOSURE_MOTION_LABELS) as ExposureMotion[]).map(id=><option value={id} key={id}>{EXPOSURE_MOTION_LABELS[id]}</option>)}</select></label>}</div>}
  {kind!=='flash'&&<div className="exercise-option-row"><label>표적 크기<select aria-label="훈련 표적 크기" value={size} onChange={e=>setSize(e.target.value as ExerciseTargetSize)}>
   {(Object.keys(SIZE_LABELS) as ExerciseTargetSize[]).map(id=><option value={id} key={id}>{SIZE_LABELS[id]}</option>)}</select></label></div>}
  <Button onClick={()=>onStart(exerciseOptions(kind,{window,turn,exposure,distance,size,cue,spread,pace,motion,place,exposureMotion}),weapon)}>1분 훈련 시작</Button>
  <p className="field-note">입력과 판정은 공통 엔진·리플레이를 사용합니다. 첫 진입에는 그래픽 준비가 필요하며, 완료 후 다시 시작할 때 렌더러를 재사용합니다. 실제 게임의 능력 효과나 반응속도 검사를 그대로 복제한 과제가 아닙니다.</p>
  <button className="back-button" onClick={()=>setMessage(clearExerciseBests()?'이 브라우저의 1분 과제 최고 기록을 지웠습니다.':'최고 기록을 지우지 못했습니다.')}>1분 과제 최고 기록 지우기</button>{message&&<p role="status">{message}</p>}
 </Panel>;
}
/** 13.07: a side cue names its side; the view turns away from it. */
export function flashCueTitle(cue:Pick<FlashCue,'initialDirection'|'sourceDirection'>){const s=cue.sourceDirection;
 if(!s)return '회피 신호 · 시야를 돌리세요';
 // 13.10: a cue behind the player (more than 120° from the view; no other cue starts past 60°) is held.
 const v0=cue.initialDirection;if(s.x*v0.x+s.y*v0.y+s.z*v0.z<-.5)return '뒤쪽 신호 · 돌아보지 말고 버티세요';
 // 13.10: above, below and side are read in the start view's own frame (its right and up), not by world height:
 // a side cue beside a pitched view sits higher or lower in the world but level on the screen.
 const v=cue.initialDirection,h=Math.hypot(v.x,v.z)||1,right={x:-v.z/h,y:0,z:v.x/h};
 const up={x:right.y*v.z-right.z*v.y,y:right.z*v.x-right.x*v.z,z:right.x*v.y-right.y*v.x};
 const rise=Math.asin(Math.max(-1,Math.min(1,s.x*up.x+s.y*up.y+s.z*up.z)));
 if(rise>20*Math.PI/180)return '위쪽 신호 · 아래나 옆으로 돌리세요';
 if(rise<-20*Math.PI/180)return '아래쪽 신호 · 위나 옆으로 돌리세요';
 // Right of the start view is +x when looking down -z.
 const onRight=s.x*right.x+s.z*right.z>0;
 return onRight?'오른쪽 신호 · 왼쪽으로 돌리세요':'왼쪽 신호 · 오른쪽으로 돌리세요';}
export function ExerciseHUD({report}:{report:ExerciseReport|undefined}){const cue=report?.flash?.active,en=useLocaleState().locale==='en';
  if(!cue)return null;
  // 13.13 (C39): "신호에서 42°" puts the angle after its phrase; translated piece by piece it read "From the cue 42° · 남은".
  // Each language now writes the whole line.
  const turn=cue.maximumTurnDegrees.toFixed(0),left=Math.max(0,cue.deadline-cue.cueTime-(report!.elapsedSeconds-cue.cueTime)).toFixed(2),away=cue.sourceDirection&&!cue.hold;
  const line=en?`${turn}° ${away?'from the cue':'turned'} · ${left} s left`:`${away?'신호에서 ':''}${turn}°${away?'':' 회전'} · 남은 ${left}초`;
  return <aside className="flash-turn-cue" role="status"><b>{flashCueTitle(cue)}</b><span>{line}</span></aside>;}
export function ExerciseResults({session,onRetry,onDetails,onExit}:{session:SessionData;onRetry:()=>void;onDetails?:()=>void;onExit:()=>void}){
 const english=useLocaleState().locale==='en',report=session.exercise,[best,setBest]=useState<{score:number|null;improved:boolean;saved:boolean}>({score:null,improved:false,saved:true});
 useEffect(()=>{setBest(recordExerciseBest(session));},[session.id]);if(!report)return null;
 const flash=report.flash,warmup=report.warmup,exposure=report.exposure,ms=(v:number|null)=>v===null?'—':Math.round(v*1000)+'ms';
 return <section className="exercise-results"><p className="eyebrow">{report.completed?'60초 훈련 완료':'훈련 조기 종료'}</p><h2>{EXERCISE_TITLES[report.kind]}</h2><div className="exercise-score"><strong>{report.score}</strong><span>{SCORE_LABEL[report.kind]}</span></div><p>같은 버전·시드·무기·이동 물리·과제 설정의 최고 기록 <b>{best.score??'—'}</b>{best.improved?' · 새 기록':''}</p>
  {/* 13.13 (C48): written whole per language; piece by piece it read "Fire 30 shots · accuracy 50.0% · …". */}
  {warmup&&<p>{english?`${warmup.shots} shots fired · ${warmup.hitAccuracy.toFixed(1)}% accuracy · ${warmup.escaped} targets escaped`
   :`발사 ${warmup.shots}발 · 명중률 ${warmup.hitAccuracy.toFixed(1)}% · 지나간 표적 ${warmup.escaped}개`}</p>}
  {flash&&<div className="exercise-result-metrics"><span>성공률 <b>{flash.successRate.toFixed(1)}%</b></span><span>회전 시작 평균 <b>{flash.meanOnsetSeconds===null?'—':Math.round(flash.meanOnsetSeconds*1000)+'ms'}</b></span><span>기준 도달 평균 <b>{flash.meanCompletionSeconds===null?'—':Math.round(flash.meanCompletionSeconds*1000)+'ms'}</b></span></div>}
  {exposure&&<div className="exercise-result-metrics"><span>제거 <b>{exposure.eliminations}/{exposure.appearances}</b></span>
   <span>평균 제거 시간 <b>{ms(exposure.meanKillSeconds)}</b></span><span>최단 제거 <b>{ms(exposure.fastestKillSeconds)}</b></span><span>명중률 <b>{exposure.hitAccuracy.toFixed(1)}%</b></span></div>}
  {!best.saved&&<p role="status">최고 기록을 저장하지 못했습니다. 현재 결과는 계속 확인할 수 있습니다.</p>}
  <div className="exercise-result-actions"><Button onClick={onRetry}>같은 설정으로 즉시 재시작</Button>{onDetails&&<button className="secondary-button" onClick={onDetails}>상세 결과</button>}<button className="secondary-button" onClick={onExit}>훈련장으로</button></div><SessionReplay session={session}/>
 </section>;
}
