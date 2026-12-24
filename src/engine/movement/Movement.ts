import {Vector3} from 'three';
import {Movement as EngineMovement,HOST_MATH_LIB,type MovementPose,type MovementRestoreFailure} from '@vwe/physics';
import type {MovementProfile} from '../../config/movement';
import type {InputState} from '../types';
import {CURRENT_SIMULATION_RULES,worldRulesFor,type SimulationRulesId} from '../simulation/rules';
import {ENVIRONMENT,type Obstacle} from '../collision/environment';

export type {HopEvent,HopSnapshot,TakeoffState} from '@vwe/physics';
export type MovementPracticePose=MovementPose;
export interface MovementPracticeRestore {ok:boolean;reason?:string;yaw?:number;pitch?:number;}
/** The player-facing text for each restore failure (the 12.x wording). */
const RESTORE_FAILURE_TEXT:Record<MovementRestoreFailure,string>={
 mismatch:'다른 맵·물리 버전의 위치는 복원할 수 없습니다.','invalid-values':'저장한 위치나 속도 값이 유효하지 않습니다.',
 'invalid-bounds':'맵 경계를 확인하지 못했습니다.','out-of-bounds':'맵 경계 밖의 위치는 복원할 수 없습니다.',
 'no-support':'발을 지지하는 바닥이 없는 위치입니다.','inside-support':'공중 위치가 지지면 안쪽에 있습니다.',
 blocked:'벽이나 천장 안쪽의 위치는 복원할 수 없습니다.','invalid-takeoff':'공중 이륙 상태를 확인할 수 없습니다.',
 'invalid-air-budget':'저장된 공중 속도 예산이 유효하지 않습니다.'};

/**
 * 13.13: movement runs on VWE-physics (packages/vwe-physics). This subclass
 * keeps valoprac's interface: three.js Vector3 fields, the ENVIRONMENT default
 * and the practice-pose names. HOST_MATH_LIB reads the global Math, which the
 * simulation swaps per math mode (engine/math/deterministic.ts), so every
 * recorded mode replays exactly as before.
 */
const ENGINE_ONLY_FIELDS=['m','wish','collisionOptions','hopEventTotal'] as const;

export class Movement extends EngineMovement {
 declare position:Vector3;declare previous:Vector3;declare velocity:Vector3;declare previousVelocity:Vector3;
 declare acceleration:Vector3;declare desiredDirection:Vector3;declare airAcceleration:Vector3;declare groundNormal:Vector3;
 declare obstacles:Obstacle[];
 constructor(profile?:MovementProfile,obstacles:Obstacle[]=ENVIRONMENT){
  super(profile,obstacles,HOST_MATH_LIB);
  // Replay checksums serialize a body's own enumerable fields. These four are
  // VWE's scratch, math library and event counter, which no recorded checksum
  // had, so they stay out of the enumeration (values and behaviour unchanged).
  for(const key of ENGINE_ONLY_FIELDS)Object.defineProperty(this,key,{enumerable:false});
  this.setSimulationRules(CURRENT_SIMULATION_RULES);}
 /** VWE-physics knows the rule history up to gameplay-v16; later rules move the same way. */
 override setSimulationRules(rules:SimulationRulesId){super.setSimulationRules(worldRulesFor(rules));}
 protected override vec(x=0,y=0,z=0){return new Vector3(x,y,z);}
 override step(input:InputState,yaw:number,dt:number,time:number){return super.step(input,yaw,dt,time);}
 capturePracticePose(...args:Parameters<EngineMovement['capturePose']>):MovementPracticePose{return this.capturePose(...args);}
 restorePracticePose(...args:Parameters<EngineMovement['restorePose']>):MovementPracticeRestore{
  const result=this.restorePose(...args);
  return result.reason?{ok:result.ok,reason:RESTORE_FAILURE_TEXT[result.reason]}:result;}
}
