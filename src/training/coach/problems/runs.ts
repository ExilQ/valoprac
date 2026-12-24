import type {SessionData,Settings} from '../../../engine/types';
import {selectedTraining} from '../../../app/trainingNavigation';
import {duelsOf} from '../drillGoal';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_FLASH_OPTIONS,DEFAULT_WARMUP_OPTIONS,validateExerciseOptions} from '../../exercises/types';
import type {ExposureOptions,FlashOptions,WarmupOptions} from '../../exercises/types';
import {taskSeconds,weaponTask,type WeaponTaskId} from '../../weaponTasks/conditions';
import type {Measurement,ProblemRun,ProblemStep,ProblemTest,StepId,TestId} from './types';

const range={practiceMap:'range',drill:'none',analysisWall:false} as const;
const exposure=(patch:Partial<ExposureOptions>={}):Extract<ProblemRun,{kind:'exercise'}>=>({kind:'exercise',options:{...DEFAULT_EXPOSURE_OPTIONS,...patch}});
const warmup=(patch:Partial<WarmupOptions>={}):ProblemRun=>({kind:'exercise',options:{...DEFAULT_WARMUP_OPTIONS,...patch}});
const flash=(patch:Partial<FlashOptions>={}):ProblemRun=>({kind:'exercise',options:{...DEFAULT_FLASH_OPTIONS,...patch}});
const precision=(duration:number):ProblemRun=>({kind:'mode',mode:'precision',settings:{...range,duration,targetSize:1}});
const tracking=(behavior:'random'|'strafe'|'stopGo',duration:number):ProblemRun=>
  ({kind:'mode',mode:'tracking',settings:{...range,duration,behavior,targetSpeed:1,targetSize:1}});

/** The peeking lab against armed bots, on the clock. */
const duelMap=(duration:number):ProblemRun=>({kind:'training',training:'tactical',settings:{peekingTimed:true,duration,botRespawn:true,botMovement:'off'}});

const task=(id:WeaponTaskId):Pick<ProblemStep,'title'|'run'|'how'>=>({title:weaponTask(id).title,run:{kind:'task',task:id},how:weaponTask(id).how});

/** A test keeps its conditions fixed, so two runs of it can be compared. */
export const TESTS:Readonly<Record<TestId,ProblemTest>>={
  precision:{id:'precision',title:'헤드샷 정밀도 60초',run:precision(60),how:'평소 속도로 머리만 노리세요.',
    metric:'헤드샷 비율',unit:'%',higherIsBetter:true,good:50,weak:35},
  firstShot:{id:'firstShot',title:'첫 발 정밀도 60초',run:precision(60),how:'표적마다 첫 발에 집중하세요.',
    metric:'첫 발 헤드샷 비율',unit:'%',higherIsBetter:true,good:45,weak:30},
  braking:{id:'braking',title:'멈추고 쏘기 60초',run:{kind:'mode',mode:'braking',settings:{...range,duration:60,drill:'tapAD'}},
    how:'좌우로 움직이다 멈추고 쏘기를 평소처럼 반복하세요.',metric:'멈추기 전에 쏜 비율',unit:'%',higherIsBetter:false,good:12,weak:30},
  spray:{id:'spray',title:'연사 탄착군 60초',run:{kind:'mode',mode:'spray',settings:{...range,duration:60}},
    how:'벽 중앙을 보고 탄창을 비우세요. 보정은 평소처럼 하세요.',metric:'탄착 평균 반경',unit:'m',higherIsBetter:false,good:.4,weak:.75},
  tracking:{id:'tracking',title:'이동 표적 추적 60초',run:tracking('random',60),how:'표적의 머리에 조준선을 계속 올려 두세요.',
    metric:'머리 추적 비율',unit:'%',higherIsBetter:true,good:40,weak:25},
  reaction:{id:'reaction',title:'방향 전환 반응 60초',run:tracking('random',60),how:'표적이 방향을 바꾸면 바로 따라가세요.',
    metric:'방향 전환 반응 시간',unit:'ms',higherIsBetter:false,good:330,weak:450},
  exposure:{id:'exposure',title:'노출 반응 60초',run:exposure(),how:'잠깐 나타나는 표적을 사라지기 전에 맞히세요.',
    metric:'제거한 표적 비율',unit:'%',higherIsBetter:true,good:75,weak:50},
  flick:{id:'flick',title:'넓은 노출 반응 60초',run:exposure({spread:'wide'}),how:'좌우 60도 안에서 나타나는 표적으로 크게 돌려 맞히세요.',
    metric:'제거한 표적 비율',unit:'%',higherIsBetter:true,good:65,weak:40},
  micro:{id:'micro',title:'작은 표적 노출 60초',run:exposure({size:'small'}),how:'작은 표적이 사라지기 전에 맞히세요.',
    metric:'제거한 표적 비율',unit:'%',higherIsBetter:true,good:65,weak:40},
  long:{id:'long',title:'먼 표적 노출 60초',run:exposure({distance:'long'}),how:'26~32m 거리의 표적을 한 발씩 끊어 맞히세요.',
    metric:'제거한 표적 비율',unit:'%',higherIsBetter:true,good:60,weak:35},
  close:{id:'close',title:'가까운 표적 노출 60초',run:exposure({distance:'close'}),how:'8~15m 거리의 표적을 빠르게 맞히세요.',
    metric:'제거한 표적 비율',unit:'%',higherIsBetter:true,good:80,weak:55},
  operator:{id:'operator',title:'저격총 노출 반응 60초',run:{...exposure({exposureSeconds:1.2}),weapon:'operator'},how:'오퍼레이터로 표적 하나에 한 발씩 쏘세요.',
    metric:'제거한 표적 비율',unit:'%',higherIsBetter:true,good:60,weak:35},
  flash:{id:'flash',title:'플래시 회피 60초',run:flash(),how:'신호가 보이면 시야를 크게 돌리세요.',
    metric:'회피 성공률',unit:'%',higherIsBetter:true,good:85,weak:60},
  crossing:{id:'crossing',title:'지나가는 표적 60초',run:warmup(),how:'각을 지나가는 표적을 놓치지 말고 맞히세요.',
    metric:'제거한 표적 비율',unit:'%',higherIsBetter:true,good:75,weak:50},
  hold:{id:'hold',title:'대기샷 10라운드',run:{kind:'training',training:'hold'},how:'각을 잡고 나오는 봇을 먼저 쏘세요. 10라운드를 채우고 끝내세요.',
    metric:'라운드 승률',unit:'%',higherIsBetter:true,good:60,weak:40},
  peek:{id:'peek',title:'각체크·피킹 3분',run:duelMap(180),how:'각을 하나씩 열며 3분 동안 교전하세요.',
    metric:'교전 승률',unit:'%',higherIsBetter:true,good:75,weak:50},
};

export const STEPS:Readonly<Record<StepId,ProblemStep>>={
  headLine:{id:'headLine',title:'머리 높이로만 이동하기',run:precision(90),how:'표적 사이를 옮길 때 조준선을 머리 높이에서 수평으로만 움직이고, 한 발씩 끊어 쏘세요.'},
  firstBullet:{id:'firstBullet',title:'첫 발만 쏘기',run:precision(120),how:'표적마다 한 발만 쏘세요. 빗나가면 연사하지 말고 다시 조준한 뒤 쏘세요.'},
  warmupStop:{id:'warmupStop',title:'멈추는 표적 맞히기',run:warmup({motion:'stop'}),how:'지나가던 표적이 멈추는 순간을 기다렸다가 한 번에 맞히세요.'},
  warmupFeint:{id:'warmupFeint',title:'되돌아가는 표적 맞히기',run:warmup({motion:'mixed'}),how:'표적의 움직임을 미리 짐작하지 말고, 바뀐 것을 본 뒤에 따라가세요.'},
  preaim:{id:'preaim',title:'프리에임 회랑',run:{kind:'training',training:'fd-preaim'},how:'모서리를 돌기 전에 적이 설 자리의 머리 높이에 조준선을 먼저 두세요.'},
  angles:{id:'angles',title:'각 체크 정원',run:{kind:'training',training:'fd-angles'},how:'한 번에 한 각만 보이도록 조금씩 옆으로 움직이며 확인하세요.'},
  flickPlaza:{id:'flickPlaza',title:'플릭 광장',run:{kind:'training',training:'fd-flick'},how:'표적 근처까지 빠르게 돌리고, 마지막은 작게 맞춘 뒤 쏘세요.'},
  microLane:{id:'microLane',title:'미세조정 레인',run:{kind:'training',training:'fd-micro'},how:'손에 힘을 빼고 조준선을 조금만 옮겨 작은 머리를 맞히세요.'},
  tapBrake:{id:'tapBrake',title:'반대 키로 멈추고 쏘기',run:{kind:'mode',mode:'braking',settings:{...range,duration:120,drill:'tapDA'}},
    how:'움직이던 방향의 반대 키를 짧게 눌러 멈춘 다음 쏘세요. 빠르기보다 순서가 먼저예요.'},
  releaseBrake:{id:'releaseBrake',title:'키를 떼고 멈춰 쏘기',run:{kind:'mode',mode:'braking',settings:{...range,duration:90,drill:'release'}},
    how:'이동 키를 떼고 완전히 멈춘 뒤 쏘는 박자를 익히세요.'},
  sprayWall:{id:'sprayWall',title:'처음 8발만 잡기',run:{kind:'mode',mode:'spray',settings:{...range,duration:120}},
    how:'8발까지만 쏘고 멈추세요. 탄착이 한곳에 모이면 조금씩 발수를 늘리세요.'},
  sprayOther:{id:'sprayOther',title:'팬텀으로 연사하기',run:{kind:'mode',mode:'spray',settings:{...range,duration:90},weapon:'rifleB'},
    how:'다른 소총으로 같은 연습을 하며 총마다 다른 반동에 익숙해지세요.'},
  trackStrafe:{id:'trackStrafe',title:'좌우로 움직이는 표적 따라가기',run:tracking('strafe',120),how:'쏘는 것보다 조준선을 머리에 붙여 두는 데 집중하세요.'},
  trackStopGo:{id:'trackStopGo',title:'멈췄다 가는 표적 따라가기',run:tracking('stopGo',120),how:'표적이 멈출 때 조준선이 앞질러 가지 않게 같이 멈추세요.'},
  peekMap:{id:'peekMap',title:'각체크·피킹 실전',run:duelMap(240),how:'엄폐에서 나와 멈추고, 쏘고, 바로 다시 숨는 순서를 지키세요.'},
  holdAngle:{id:'holdAngle',title:'대기샷 훈련',run:{kind:'training',training:'hold'},how:'모서리에서 조금 떨어진 곳에 조준선을 두고, 적이 들어오면 쏘세요.'},
  shortWindow:{id:'shortWindow',title:'짧게 나타나는 표적',run:exposure({exposureSeconds:.7}),how:'0.7초만 나타납니다. 조준선을 크게 옮기지 않아도 되는 자리에 미리 두세요.'},
  wideWindow:{id:'wideWindow',title:'넓게 흩어진 표적',run:exposure({spread:'wide',exposureSeconds:1.1}),how:'크게 돌린 뒤 한 번 멈추고 쏘세요. 돌리면서 쏘지 마세요.'},
  closeWindow:{id:'closeWindow',title:'가까운 표적 빠르게',run:exposure({distance:'close',exposureSeconds:.7}),
    how:'가까울수록 표적이 크게 움직입니다. 몸 중심보다 머리 쪽을 먼저 보세요.'},
  longWindow:{id:'longWindow',title:'먼 표적 여유 있게',run:exposure({distance:'long',exposureSeconds:1.3}),how:'한두 발씩 끊어 쏘고, 조준선이 돌아온 뒤 다시 쏘세요.'},
  operatorWindow:{id:'operatorWindow',title:'저격총 한 발',run:{...exposure({exposureSeconds:1.5}),weapon:'operator'},
    how:'조준경을 먼저 켜고, 표적이 들어온 것을 확인한 뒤 한 발만 쏘세요.'},
  flashFront:{id:'flashFront',title:'여유 있게 돌리기',run:flash({responseWindowSeconds:1}),how:'신호를 보자마자 시야를 등 쪽으로 크게 돌리세요.'},
  flashMixed:{id:'flashMixed',title:'여러 방향 신호',run:flash({cueDirection:'mixed'}),how:'신호가 온 방향의 반대쪽으로 돌리세요.'},
  vertical:{id:'vertical',title:'수직 각체크',run:{kind:'training',training:'vertical'},how:'적이 선 바닥을 먼저 보고, 그 위 머리 높이로 조준선을 맞추세요.'},
  mixedSite:{id:'mixedSite',title:'복합 전술 훈련',run:{kind:'training',training:'mixed'},how:'진입 순서를 먼저 정하고, 한 각을 끝낸 뒤 다음 각으로 가세요.'},
  sniperTask:{id:'sniperTask',...task('sniper')},
  rifleTask:{id:'rifleTask',...task('rifle')},
  sidearmTask:{id:'sidearmTask',...task('sidearm')},
  closeTask:{id:'closeTask',...task('close')},
};

/** Seconds a timed run lasts; null when the player ends it. */
export const runSeconds=(run:ProblemRun):number|null=>run.kind==='task'?taskSeconds(run.task):run.kind==='exercise'?60:run.settings?.duration??null;
/** Every test and step starts with the Vandal unless it names another weapon, so results stay comparable. */
export const runWeapon=(run:Exclude<ProblemRun,{kind:'task'}>)=>run.weapon??'rifleA';

const same=(a:unknown,b:unknown)=>{
  const x=a as Record<string,unknown>,y=b as Record<string,unknown>,keys=Object.keys(x);
  return keys.length===Object.keys(y).length&&keys.every(k=>x[k]===y[k]);
};
/** Whether a saved session is this run, played to (nearly) its end. */
export function isRun(session:SessionData,run:ProblemRun):boolean{
  if(run.kind==='task')return session.weaponTask?.task===run.task&&session.weaponTask.completed&&!session.weaponTask.changed;
  if((session.runtime??'browser')!=='browser'||session.weapon!==runWeapon(run))return false;
  const options=session.sessionOptions;
  if(run.kind==='exercise')return !!options?.exercise&&session.exercise?.completed===true&&same(validateExerciseOptions(options.exercise),validateExerciseOptions(run.options));
  if(options?.exercise||options?.scenario)return false;
  if(options?.coach||options?.skillTest||options?.weaponTask)return false;
  if(run.kind==='training'?session.mode!=='free'||selectedTraining('free',session.settings)!==run.training:session.mode!==run.mode)return false;
  if(session.duration<(run.settings?.duration===undefined?30:.8*run.settings.duration))return false;
  return Object.entries(run.settings??{}).every(([key,value])=>session.settings[key as keyof Settings]===value);
}

const rate=(successes:number|undefined,trials:number|undefined,minimum:number):Measurement|null=>
  successes===undefined||!trials||trials<minimum?null:{kind:'rate',value:100*successes/trials,trials};
/** The test's result in one session, or null when there is too little in it to read. */
export function measure(test:ProblemTest,s:SessionData):Measurement|null{
  const m=s.summary;
  switch(test.id as TestId){
    case 'precision':return rate(m.heads,m.shots,15);
    case 'firstShot':{const n=s.shots.length===m.shots?s.shots.filter(x=>x.firstShot).length:m.eliminations;
      return rate(m.firstShotHeadshot/100*n,n,10);}
    case 'braking':return rate(m.earlyShots,m.brakingSamples,10);
    case 'spray':return m.spray.count>=20?{kind:'value',value:m.spray.meanRadius}:null;
    case 'tracking':return s.tracking.samples>0?{kind:'value',value:m.trackingAccuracy}:null;
    case 'reaction':{const r=[...m.reactionTimes].sort((a,b)=>a-b);
      return r.length>=5?{kind:'value',value:1000*(r[(r.length-1)>>1]+r[r.length>>1])/2}:null;}
    case 'flash':{const f=s.exercise?.flash;return rate(f?.successes,f?f.successes+f.failures:0,8);}
    case 'crossing':{const w=s.exercise?.warmup;return rate(w?.eliminations,w?w.eliminations+w.escaped:0,8);}
    case 'hold':{const r=(s.hold?.rounds??[]).filter(x=>x.result!=='draw');return rate(r.filter(x=>x.result==='win').length,r.length,8);}
    case 'peek':{const d=duelsOf(s);return rate(d.win,d.win+d.loss,8);}
    default:{const e=s.exercise?.exposure;return rate(e?.eliminations,e?e.eliminations+e.escaped:0,8);}
  }
}
export const showMeasurement=(test:ProblemTest,m:Measurement)=>
  test.unit==='%'?`${m.value.toFixed(0)}%`:test.unit==='m'?`${m.value.toFixed(2)} m`:`${Math.round(m.value)} ms`;

export type Verdict='better'|'same'|'worse';
/** A change counts only when it is larger than two runs of the same player differ by chance. */
export function compareRuns(test:ProblemTest,before:Measurement,after:Measurement):Verdict{
  const change=after.value-before.value;
  let clear:boolean;
  if(before.kind==='rate'&&after.kind==='rate'){
    const p=(before.value*before.trials+after.value*after.trials)/(before.trials+after.trials)/100;
    const error=100*Math.sqrt(p*(1-p)*(1/before.trials+1/after.trials));
    clear=Math.abs(change)>=5&&Math.abs(change)>=1.64*error;
  }else clear=Math.abs(change)>=(test.unit==='%'?6:.12*before.value);
  return !clear?'same':change>0===test.higherIsBetter?'better':'worse';
}
