import {validateExerciseOptions,type ExerciseOptions} from '../exercises/types';
import type {ScenarioDefinition} from '../scenarios/types';
import {validateScenario} from '../scenarios/validation';
import {HOLD_CELLS,HOLD_LEVELS,HOLD_RECENT,isHoldDrill,type HoldOptions} from '../hold/holdTypes';
import {isAdaptiveTraining,readAdaptiveState,type AdaptiveOptions} from '../adaptive/adaptive';
import {isListenStage,type ListenOptions} from '../listen/listenTypes';
import {clutchTraining,isClutchBots,type ClutchOptions} from '../clutch/clutchTypes';
import {isSiteBots,isSiteTask,siteTraining,type SiteOptions} from '../site/siteTypes';
import {isSmokeBots,isSmokeTask,smokeTraining,type SmokeOptions} from '../smoke/smokeTypes';
import {deathmatchTraining,isDeathmatchBots,isDeathmatchMinutes,type DeathmatchOptions} from '../deathmatch/deathmatchTypes';
import {isDrillId,type DrillOptions} from '../coach/drillConditions';
import {fitsTask,isWeaponTaskId,WEAPON_TASK_VERSION,type WeaponTaskOptions} from '../weaponTasks/conditions';
import {isTestSkill,TEST_CONDITIONS,type SkillTestOptions} from '../skillTest/conditions';

/** Initial, versioned session conditions. They are data, never executable hooks.
 * Interactive changes belong to explicit replay commands, not this envelope. */
export interface SimulationOptions {
 readonly exercise?:ExerciseOptions;
 readonly scenario?:ScenarioDefinition;
 /** 13.14: the free range has the shootable settings console (layout version). */
 readonly rangeConsole?:1;
 /** 13.23 hold practice: how the last rounds went, which the bot's choice of peek starts from. */
 readonly hold?:HoldOptions;
 /** 13.35 coach drill: timed modes take their targets (count, distance, behaviour, speed) from the settings. */
 readonly coach?:DrillOptions;
 /** 13.40 skill test: which part this is, under which numbered conditions. Its targets come from the settings, as in a coach drill. */
 readonly skillTest?:SkillTestOptions;
 /** Weapon task: which one, under which numbered conditions, with which gun. */
 readonly weaponTask?:WeaponTaskOptions;
 /** 13.38 hearing drill: 20 questions about where a sound came from, of one stage or of all five in order. */
 readonly listen?:ListenOptions;
 /** 13.42 adaptive bot: the estimate of the player it starts from. Its later changes are computed in the simulation. */
 readonly adaptive?:AdaptiveOptions;
 /** 13.45 clutch rounds: how many bots come looking for the player. Goes together with `adaptive` when their difficulty is automatic. */
 readonly clutch?:ClutchOptions;
 /** 13.46 site rounds: defence or retake, and how many bots. Goes together with `adaptive` as clutch rounds do. */
 readonly site?:SiteOptions;
 /** 13.47 smoke and flash: which of the three trainings, and how many bots. Goes together with `adaptive` as clutch rounds do. */
 readonly smoke?:SmokeOptions;
 /** Deathmatch: how many bots, and for how many minutes. Goes together with `adaptive` as clutch rounds do. */
 readonly deathmatch?:DeathmatchOptions;
}

const OPTION_KEYS=['exercise','scenario','rangeConsole','hold','coach','listen','skillTest','adaptive','weaponTask','clutch','site','smoke','deathmatch'];
const HOLD_KEYS=['version','recent','side','program','level','rounds','cells'];
const whole=(v:unknown,min:number,max:number)=>Number.isInteger(v)&&(v as number)>=min&&(v as number)<=max;
function object(value:unknown):value is Record<string,unknown>{
 return!!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
}
function freeze<T>(value:T):T {
 if(value&&typeof value==='object'){
  for(const item of Object.values(value))freeze(item);
  Object.freeze(value);
 }
 return value;
}

function readClutch(raw:unknown):ClutchOptions{
 if(!object(raw)||Object.keys(raw).length!==2||raw.version!==1||!isClutchBots(raw.bots))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
 return{version:1,bots:raw.bots};
}

function readSite(raw:unknown):SiteOptions{
 if(!object(raw)||Object.keys(raw).length!==3||raw.version!==1||!isSiteTask(raw.task)||!isSiteBots(raw.task,raw.bots))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
 return{version:1,task:raw.task,bots:raw.bots};
}

function readSmoke(raw:unknown):SmokeOptions{
 if(!object(raw)||Object.keys(raw).length!==3||raw.version!==1||!isSmokeTask(raw.task)||!isSmokeBots(raw.bots))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
 return{version:1,task:raw.task,bots:raw.bots};
}

function readDeathmatch(raw:unknown):DeathmatchOptions{
 if(!object(raw)||Object.keys(raw).length!==3||raw.version!==1||!isDeathmatchBots(raw.bots)||!isDeathmatchMinutes(raw.minutes))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
 return{version:1,bots:raw.bots,minutes:raw.minutes};
}

/** Validators return fresh bounded canonical data. Freezing prevents a live UI
 * object from changing already recorded conditions between simulation ticks. */
export function validateSessionOptions(raw:unknown={}):SimulationOptions {
 if(!object(raw)||Object.keys(raw).some(key=>!OPTION_KEYS.includes(key)))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
 if(Object.hasOwn(raw,'rangeConsole')){
  if(raw.rangeConsole!==1||Object.keys(raw).length!==1)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({rangeConsole:1});
 }
 if(Object.hasOwn(raw,'hold')){
  const hold=raw.hold;
  if(!object(hold)||Object.keys(raw).length!==1||Object.keys(hold).some(key=>!HOLD_KEYS.includes(key))||hold.version!==1||
   typeof hold.recent!=='string'||!HOLD_RECENT.test(hold.recent)||Object.hasOwn(hold,'side')&&hold.side!==1&&hold.side!==-1||
   Object.hasOwn(hold,'program')&&!isHoldDrill(hold.program)||Object.hasOwn(hold,'level')&&!whole(hold.level,1,HOLD_LEVELS.length)||
   Object.hasOwn(hold,'rounds')&&!whole(hold.rounds,1,200)||
   Object.hasOwn(hold,'cells')&&(hold.program!=='weak'||typeof hold.cells!=='string'||!HOLD_CELLS.test(hold.cells)))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({hold:{version:1,recent:hold.recent,...(hold.side===1||hold.side===-1?{side:hold.side}:{}),
   ...(isHoldDrill(hold.program)?{program:hold.program}:{}),...(typeof hold.level==='number'?{level:hold.level}:{}),
   ...(typeof hold.rounds==='number'?{rounds:hold.rounds}:{}),...(typeof hold.cells==='string'?{cells:hold.cells}:{})}});
 }
 if(Object.hasOwn(raw,'coach')){
  const coach=raw.coach;
  if(!object(coach)||Object.keys(raw).length!==1||Object.keys(coach).some(key=>key!=='version'&&key!=='drill')||coach.version!==1||!isDrillId(coach.drill))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({coach:{version:1,drill:coach.drill}});
 }
 if(Object.hasOwn(raw,'adaptive')){
  const adaptive=raw.adaptive,state=object(adaptive)?readAdaptiveState(adaptive.state):null;
  const clutch=Object.hasOwn(raw,'clutch')?readClutch(raw.clutch):undefined;
  const site=Object.hasOwn(raw,'site')?readSite(raw.site):undefined,smoke=Object.hasOwn(raw,'smoke')?readSmoke(raw.smoke):undefined;
  const deathmatch=Object.hasOwn(raw,'deathmatch')?readDeathmatch(raw.deathmatch):undefined;
  const rounds=[clutch,site,smoke,deathmatch].filter(Boolean).length;
  const training=clutch?clutchTraining(clutch.bots):site?siteTraining(site.task,site.bots)
   :smoke?smokeTraining(smoke.task,smoke.bots):deathmatch?deathmatchTraining(deathmatch.bots):'duel';
  if(!object(adaptive)||!state||Object.keys(raw).length!==1+rounds||rounds>1||Object.keys(adaptive).length!==3||
   adaptive.version!==1||!isAdaptiveTraining(adaptive.training)||adaptive.training!==training)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({...(clutch?{clutch}:{}),...(site?{site}:{}),...(smoke?{smoke}:{}),...(deathmatch?{deathmatch}:{}),adaptive:{version:1,training:adaptive.training,state}});
 }
 if(Object.hasOwn(raw,'clutch')){
  const clutch=readClutch(raw.clutch);
  if(Object.keys(raw).length!==1)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({clutch});
 }
 if(Object.hasOwn(raw,'site')){
  const site=readSite(raw.site);
  if(Object.keys(raw).length!==1)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({site});
 }
 if(Object.hasOwn(raw,'smoke')){
  const smoke=readSmoke(raw.smoke);
  if(Object.keys(raw).length!==1)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({smoke});
 }
 if(Object.hasOwn(raw,'deathmatch')){
  const deathmatch=readDeathmatch(raw.deathmatch);
  if(Object.keys(raw).length!==1)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({deathmatch});
 }
 if(Object.hasOwn(raw,'skillTest')){
  const test=raw.skillTest;
  if(!object(test)||Object.keys(raw).length!==1||Object.keys(test).some(key=>key!=='version'&&key!=='part')||
   !whole(test.version,1,TEST_CONDITIONS)||!isTestSkill(test.part))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({skillTest:{version:test.version as SkillTestOptions['version'],part:test.part}});
 }
 if(Object.hasOwn(raw,'weaponTask')){
  const run=raw.weaponTask;
  if(!object(run)||Object.keys(raw).length!==1||Object.keys(run).some(key=>key!=='version'&&key!=='task'&&key!=='weapon')||
   run.version!==WEAPON_TASK_VERSION||!isWeaponTaskId(run.task)||!fitsTask(run.task,run.weapon))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({weaponTask:{version:WEAPON_TASK_VERSION,task:run.task,weapon:run.weapon}});
 }
 if(Object.hasOwn(raw,'listen')){
  const listen=raw.listen;
  if(!object(listen)||Object.keys(raw).length!==1||Object.keys(listen).some(key=>key!=='version'&&key!=='stage')||listen.version!==1||
   Object.hasOwn(listen,'stage')&&!isListenStage(listen.stage))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({listen:{version:1,...(isListenStage(listen.stage)?{stage:listen.stage}:{})}});
 }
 if(Object.hasOwn(raw,'exercise')&&Object.hasOwn(raw,'scenario'))throw new Error('워밍업·반응 과제와 사용자 시나리오를 동시에 실행할 수 없습니다.');
 const options:SimulationOptions={};
 if(Object.hasOwn(raw,'exercise'))return freeze({exercise:validateExerciseOptions(raw.exercise)});
 if(Object.hasOwn(raw,'scenario'))return freeze({scenario:validateScenario(raw.scenario)});
 return freeze(options);
}
