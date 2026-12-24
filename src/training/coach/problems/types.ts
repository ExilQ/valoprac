import type {ShotPatternId,SkillId} from '@valoprac/ai';
import type {Mode,Settings,WeaponId} from '../../../engine/types';
import type {ExerciseOptions} from '../../exercises/types';
import type {WeaponTaskId} from '../../weaponTasks/conditions';
import type {trainingChoice} from '../../../app/trainingNavigation';

// The problem coach: the player says in their own words what goes wrong, and gets the likely
// causes (checked against their records), what to change, a routine, and a test to repeat.
// Everything here is data and pure functions; nothing is sent anywhere.

export type TrainingId=Parameters<typeof trainingChoice>[0];
/** What a routine step or a test opens. The same description finds its sessions in the records. */
export type ProblemRun=
  |{kind:'mode';mode:Exclude<Mode,'free'>;settings:Partial<Settings>&{duration:number};weapon?:WeaponId}
  |{kind:'training';training:TrainingId;settings?:Partial<Settings>;weapon?:WeaponId}
  |{kind:'exercise';options:ExerciseOptions;weapon?:WeaponId}
  /** With whichever gun of the player's fits the task. */
  |{kind:'task';task:WeaponTaskId;settings?:undefined};

export interface ProblemStep {id:string;title:string;run:ProblemRun;how:string}

/** One measured result. A rate carries its trials, so chance can be told from change. */
export type Measurement={kind:'rate';value:number;trials:number}|{kind:'value';value:number};
export interface ProblemTest {
  id:string;title:string;run:ProblemRun;how:string;
  metric:string;unit:'%'|'m'|'ms';higherIsBetter:boolean;
  /** At or past this value the skill is not what holds the player back. A trainer reference, not a game value. */
  good:number;
  /** At or past this value it plausibly is. */
  weak:number;
}

/** What in the player's records speaks for or against a cause. */
export type Signal={skill:SkillId}|{pattern:ShotPatternId}|{test:TestId};
export type TestId='precision'|'firstShot'|'braking'|'spray'|'tracking'|'reaction'|'exposure'|'flick'|'micro'|'long'|'close'|'operator'|'flash'|'crossing'|'hold'|'peek';
export type StepId='headLine'|'firstBullet'|'warmupStop'|'warmupFeint'|'preaim'|'angles'|'flickPlaza'|'microLane'|'tapBrake'|'releaseBrake'|'sprayWall'|'sprayOther'
  |'trackStrafe'|'trackStopGo'|'peekMap'|'holdAngle'|'shortWindow'|'wideWindow'|'closeWindow'|'longWindow'|'operatorWindow'|'flashFront'|'flashMixed'|'vertical'|'mixedSite'
  |'sniperTask'|'rifleTask'|'sidearmTask'|'closeTask';

export interface ProblemCause {
  id:string;
  /** The cause as a statement. */
  label:string;
  /** How it feels in a match: the choice shown to the player, in their voice. */
  sign:string;
  /** Other ways to say it. */
  says:readonly string[];
  /** What to change. */
  fix:string;
  signals:readonly Signal[];
  steps:readonly StepId[];
}
export interface Problem {
  id:string;title:string;
  /** How players put it. To teach the coach another way of saying it, add a line. */
  says:readonly string[];
  causes:readonly ProblemCause[];
  test:TestId;
}
/** Too broad to answer: asks which problem it is first. */
export interface BroadProblem {id:string;title:string;says:readonly string[];question:string;options:readonly {label:string;problem:string;cause?:string}[]}
