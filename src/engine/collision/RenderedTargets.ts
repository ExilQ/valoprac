import {poseInFrame,PoseHistory,type CharacterPose,type FrameProvenance,type PoseFrame} from '@vwe/physics';
import {Matrix4,Vector3} from 'three';
import type {Target} from '../targets/Target';

// VWE 11.4: the history of drawn poses is the engine's (characters/poseHistory.ts), holding three.js matrices here.
export type RenderedTargetPose=CharacterPose<Matrix4,Vector3>;
export type RenderedTargetFrame=PoseFrame<Matrix4,Vector3>;
export type RenderedFrameProvenance=FrameProvenance;
/** Bounded history of the exact instance transforms submitted for drawing. Time is the DOM monotonic clock, not
 * simulation time or a physical scanout timestamp. */
export class RenderedTargets extends PoseHistory<Matrix4,Vector3>{
  constructor(capacity=32){super(()=>new Matrix4(),()=>new Vector3(),capacity);}
}
export const poseForTarget=(target:Target,frame:RenderedTargetFrame):RenderedTargetPose|undefined=>poseInFrame(target,frame);
export function headPositionInFrame(target:Target,frame:RenderedTargetFrame|undefined,out:Vector3){
  if(!target.enabled||!target.active)return false;
  if(!frame){target.headPosition(out);return true;}
  const pose=poseForTarget(target,frame);if(!pose?.matrices[0])return false;out.setFromMatrixPosition(pose.matrices[0]);return true;
}
