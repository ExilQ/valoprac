import {validateExerciseOptions,type ExerciseOptions} from '../exercises/types';
import type {ScenarioDefinition} from '../scenarios/types';
import {validateScenario} from '../scenarios/validation';
import {HOLD_RECENT,type HoldOptions} from '../hold/holdTypes';
import {isDrillId,type DrillOptions} from '../coach/drillConditions';

/** Initial, versioned session conditions. They are data, never executable hooks.
 * Interactive changes belong to explicit replay commands, not this envelope. */
export interface SimulationOptions {
 readonly exercise?:ExerciseOptions;
 readonly scenario?:ScenarioDefinition;
 /** 13.14: the free range has the shootable settings console (layout version). */
 readonly rangeConsole?:1;
 /** 13.23 hold practice: how the last rounds went, which the bot's choice of peek starts from. */
 readonly hold?:HoldOptions;
 /** 13.30 coach drill: timed modes take their targets (count, distance, behaviour, speed) from the settings. */
 readonly coach?:DrillOptions;
}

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

/** Validators return fresh bounded canonical data. Freezing prevents a live UI
 * object from changing already recorded conditions between simulation ticks. */
export function validateSessionOptions(raw:unknown={}):SimulationOptions {
 if(!object(raw)||Object.keys(raw).some(key=>key!=='exercise'&&key!=='scenario'&&key!=='rangeConsole'&&key!=='hold'&&key!=='coach'))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
 if(Object.hasOwn(raw,'rangeConsole')){
  if(raw.rangeConsole!==1||Object.keys(raw).length!==1)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({rangeConsole:1});
 }
 if(Object.hasOwn(raw,'hold')){
  const hold=raw.hold;
  if(!object(hold)||Object.keys(raw).length!==1||Object.keys(hold).some(key=>key!=='version'&&key!=='recent'&&key!=='side')||hold.version!==1||
   typeof hold.recent!=='string'||!HOLD_RECENT.test(hold.recent)||Object.hasOwn(hold,'side')&&hold.side!==1&&hold.side!==-1)throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({hold:{version:1,recent:hold.recent,...(hold.side===1||hold.side===-1?{side:hold.side}:{})}});
 }
 if(Object.hasOwn(raw,'coach')){
  const coach=raw.coach;
  if(!object(coach)||Object.keys(raw).length!==1||Object.keys(coach).some(key=>key!=='version'&&key!=='drill')||coach.version!==1||!isDrillId(coach.drill))throw new Error('지원하지 않는 훈련 세션 설정입니다.');
  return freeze({coach:{version:1,drill:coach.drill}});
 }
 if(Object.hasOwn(raw,'exercise')&&Object.hasOwn(raw,'scenario'))throw new Error('워밍업·반응 과제와 사용자 시나리오를 동시에 실행할 수 없습니다.');
 const options:SimulationOptions={};
 if(Object.hasOwn(raw,'exercise'))return freeze({exercise:validateExerciseOptions(raw.exercise)});
 if(Object.hasOwn(raw,'scenario'))return freeze({scenario:validateScenario(raw.scenario)});
 return freeze(options);
}
