import type {Vec3Like} from '../math/vec3';
import type {MatrixLike} from '../math/mat4';

/**
 * VWE 11.4: the poses that were on screen. A shot is judged against what the
 * player saw when they clicked, so the last frames keep the exact matrices they
 * were drawn with. Matrices and vectors are the game's own kind; the history
 * makes them through the two functions it is given and reuses them.
 */
export interface PoseMatrix extends MatrixLike {copy(m:this):unknown;clone():this;}
export interface PoseVector extends Vec3Like {set(x:number,y:number,z:number):unknown;clone():this;}
export interface CharacterPose<M,V> {generation:number;active:boolean;position:V;matrices:M[];}
export interface PoseFrame<M,V> {id:number;submittedAt:number;targets:(CharacterPose<M,V>|undefined)[];}
/** Whose pose it is. A new `generation` is a new life: old poses no longer count. */
export interface PosedTarget {id:number;generation:number;enabled:boolean;active:boolean;position:Vec3Like;parts:{readonly length:number};}
export interface FrameProvenance {tick:number;alpha:number;}

export class PoseHistory<M extends PoseMatrix,V extends PoseVector> {
 onCapture:((frame:PoseFrame<M,V>,provenance?:FrameProvenance)=>void)|null=null;
 private frames:PoseFrame<M,V>[]=[];private cursor=-1;private count=0;private sequence=0;private attached=false;
 private readonly empty:PoseFrame<M,V>={id:0,submittedAt:0,targets:[]};
 constructor(private readonly matrix:()=>M,private readonly vector:()=>V,readonly capacity=32){
  if(!Number.isInteger(capacity)||capacity<2)throw new Error('Render history capacity must be at least two');}
 /** From now on a shot without a frame hits nobody: something is drawing, it just has not drawn yet. */
 attach(){this.attached=true;}
 get isAttached(){return this.attached;}
 clear(){this.cursor=-1;this.count=0;}
 get size(){return this.count;}
 get latest():PoseFrame<M,V>|undefined{return this.count?this.frames[this.cursor]:undefined;}
 /** Keeps one drawn frame. `submittedAt` is the display clock and may not run backwards. */
 capture(targets:readonly PosedTarget[],matrices:readonly (readonly M[])[],submittedAt:number,positions?:readonly Vec3Like[],provenance?:FrameProvenance){
  if(!Number.isFinite(submittedAt))return;
  const last=this.latest;if(last&&submittedAt<last.submittedAt)throw new Error('Render timestamps must be monotonic');
  this.attached=true;this.cursor=(this.cursor+1)%this.capacity;
  const frame=this.frames[this.cursor]??(this.frames[this.cursor]={id:0,submittedAt:0,targets:[]});
  frame.id=++this.sequence;frame.submittedAt=submittedAt;for(const pose of frame.targets)if(pose)pose.active=false;
  for(let i=0;i<targets.length;i++){
   const target=targets[i],source=matrices[i],pose=frame.targets[target.id]??(frame.targets[target.id]={generation:0,active:false,position:this.vector(),matrices:[]});
   pose.generation=target.generation;pose.active=target.enabled&&target.active&&source?.length===target.parts.length;
   const at=positions?.[i]??target.position;pose.position.set(at.x,at.y,at.z);if(!pose.active)continue;
   for(let j=0;j<source.length;j++)(pose.matrices[j]??(pose.matrices[j]=this.matrix())).copy(source[j]);
   pose.matrices.length=source.length;
  }
  this.count=Math.min(this.capacity,this.count+1);this.onCapture?.(frame,provenance);return frame;
 }
 /** The frame that was on screen at `stamp`: the newest one submitted by then. */
 at(stamp:number):PoseFrame<M,V>|undefined{
  if(!Number.isFinite(stamp))return undefined;
  for(let n=0;n<this.count;n++){const frame=this.frames[(this.cursor-n+this.capacity)%this.capacity];if(frame.submittedAt<=stamp)return frame;}
  return undefined;
 }
 forShot(stamp?:number):PoseFrame<M,V>|undefined{return (stamp===undefined?this.latest:this.at(stamp))??(this.attached?this.empty:undefined);}
 /** A click's frame, copied so later frames cannot overwrite it. */
 copyForShot(stamp:number):PoseFrame<M,V>|undefined{
  const frame=this.forShot(stamp);if(!frame)return undefined;
  return {id:frame.id,submittedAt:frame.submittedAt,targets:frame.targets.map(p=>p?{generation:p.generation,active:p.active,position:p.position.clone(),
   matrices:p.active?p.matrices.map(m=>m.clone()):[]}:undefined)};
 }
}
/** The target's pose in a frame, if it is the same life and was drawn there. */
export function poseInFrame<M,V>(target:PosedTarget,frame:PoseFrame<M,V>):CharacterPose<M,V>|undefined{
 const pose=frame.targets[target.id];return target.enabled&&target.active&&pose?.active&&pose.generation===target.generation?pose:undefined;
}
