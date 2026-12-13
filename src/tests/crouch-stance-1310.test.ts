import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {CLEARING_PEEK_FIELD_GEOMETRY,CLEARING_PUSH_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY,FIELD_GEOMETRY_VERSIONS,usesCrouchStance,usesClearingPeek,usesWeaponHold,
 type CharacterGeometryVersion} from '../engine/targets/characterProfile';
import {CROUCH_STANCE,crouchStance,gaitPose} from '../engine/targets/gait';
import {heldWeaponPose,holdTilt,poseWeaponHold} from '../engine/targets/weaponHold';
import {ViewmodelMotion} from '../engine/rendering/viewmodelMotion';
import {heldSilhouette,VersusOpponent} from '../versus/opponent';
import type {RemoteSample,VersusFeed} from '../versus/link';
import type {Role} from '../versus/protocol';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';

// 13.10 (field-agent-10): the crouch was crude. Up to field-agent-8 it added fixed hip and knee angles to the gait
// and lowered the torso 0.43 m but the hips only 0.2 m. Measured on the rig: a crouched body standing still had
// both feet 5 cm under the floor, crouch-walking it never put a foot down (7-8 cm up), and the belt sank 23 cm
// below the hip joints, into the thighs. The crouch is now part of the leg solve (gait.ts crouch stance).

const SHIN=.42;
function body(geometry:CharacterGeometryVersion,crouch:number){
 const t=new Target(0,'stationary',new SeededRandom(1),geometry);t.spawn(0,0,0);t.lookYaw=0;t.bodyYaw=0;t.crouch=crouch;return t;
}
/** Lowest and highest sole height over two seconds of motion at (vx, vz), and the last pose's measurements. */
function walk(geometry:CharacterGeometryVersion,crouch:number,vx:number,vz:number){
 const t=body(geometry,crouch);let lowest=Infinity,highest=-Infinity;const sole=new T.Vector3();
 for(let i=1;i<=240;i++){t.velocity.set(vx,0,vz);t.position.x+=vx/120;t.position.z+=vz/120;t.updatePose(i/120);
  const feet=[t.leftKnee,t.rightKnee].map(k=>sole.set(0,-SHIN,0).applyMatrix4(k.matrixWorld).y);
  lowest=Math.min(lowest,...feet);highest=Math.max(highest,Math.min(...feet));}
 const hip=new T.Vector3().setFromMatrixPosition(t.leftHip.matrixWorld).y,belt=new T.Vector3().setFromMatrixPosition(t.parts[2].node.matrixWorld).y;
 const head=t.headPosition(new T.Vector3()).sub(t.position);
 return {lowest,highest,beltGap:belt-t.parts[2].size.y/2-hip,head};
}

describe('13.10 crouch stance (field-agent-10)',()=>{
 it('is the current body version and keeps field-agent-8 replays on the old crouch',()=>{
  expect(FIELD_CHARACTER_GEOMETRY).toBe('field-agent-10');expect(FIELD_GEOMETRY_VERSIONS).toContain(CLEARING_PEEK_FIELD_GEOMETRY);
  expect(usesCrouchStance(FIELD_CHARACTER_GEOMETRY)).toBe(true);expect(usesCrouchStance(CLEARING_PUSH_FIELD_GEOMETRY)).toBe(false);expect(usesCrouchStance(CLEARING_PEEK_FIELD_GEOMETRY)).toBe(false);
  // Everything field-agent-8 does still applies.
  expect(usesClearingPeek(FIELD_CHARACTER_GEOMETRY)&&usesWeaponHold(FIELD_CHARACTER_GEOMETRY)).toBe(true);
 });

 it('keeps the planted foot on the floor crouched, standing still and crouch-walking any way',()=>{
  for(const crouch of [.5,1])for(const [vx,vz] of [[0,0],[1.9,0],[0,1.9],[0,-1.9],[1.3,1.3]] as const){
   const w=walk(FIELD_CHARACTER_GEOMETRY,crouch,vx,vz),label=`crouch ${crouch} v ${vx},${vz}`;
   expect(w.lowest,label).toBeGreaterThan(-.012);expect(w.highest,label).toBeLessThan(.012);}
  // The old crouch: feet in the floor standing, never down while crouch-walking.
  expect(walk(CLEARING_PEEK_FIELD_GEOMETRY,1,0,0).lowest).toBeLessThan(-.04);
  expect(walk(CLEARING_PEEK_FIELD_GEOMETRY,1,1.9,0).highest).toBeGreaterThan(.05);
 });

 it('keeps the torso on the hips and the head where the crouched head was',()=>{
  for(const crouch of [0,.5,1]){const w=walk(FIELD_CHARACTER_GEOMETRY,crouch,0,0);expect(Math.abs(w.beltGap),`crouch ${crouch}`).toBeLessThan(.01);}
  expect(walk(CLEARING_PEEK_FIELD_GEOMETRY,1,0,0).beltGap).toBeLessThan(-.2);
  // Same crouched head height as before (the hit model's difficulty), carried a little forward over the feet.
  const now=walk(FIELD_CHARACTER_GEOMETRY,1,0,0).head,before=walk(CLEARING_PEEK_FIELD_GEOMETRY,1,0,0).head;
  expect(Math.abs(now.y-before.y)).toBeLessThan(.01);expect(now.z).toBeGreaterThan(0);expect(now.z).toBeLessThan(.12);
 });

 it('starts from the upright stance and eases into and out of the crouch',()=>{
  // The upright pose is field-agent-10's own footwork (enemy-footwork-1310); the crouch starts from it without a jump.
  for(const [vx,vz] of [[0,0],[5.4,0],[0,-3],[2,2]])for(const phase of [0,1,2.5,4])
   {const a=gaitPose(phase,vx,vz,1e-4,true),b=gaitPose(phase,vx,vz,0,true);
    for(const key of Object.keys(b) as (keyof typeof b)[])expect(Math.abs(a[key]-b[key]),key).toBeLessThan(1e-3);}
  expect(crouchStance(0)).toBe(0);expect(crouchStance(1)).toBe(1);
  // Slow at both ends: the body does not start or stop at full speed.
  expect(crouchStance(.05)).toBeLessThan(.01);expect(1-crouchStance(.95)).toBeLessThan(.01);
  expect(CROUCH_STANCE.lean).toBeGreaterThan(0);
 });

 it('aims a held gun the same way crouched as standing, and keeps it off the floor and in the hand',()=>{
  const forward=(crouch:number,pose:number)=>{const t=body(FIELD_CHARACTER_GEOMETRY,crouch);t.updatePose(0,false);poseWeaponHold(t,'rifleA',pose,.1,0);
   t.root.updateMatrixWorld(true);const gun=heldWeaponPose('rifleA',pose,.1,0,new T.Object3D(),holdTilt(t));
   return new T.Vector3(0,0,1).transformDirection(new T.Matrix4().multiplyMatrices(t.upper.matrixWorld,gun.matrix));};
  for(const pose of [.25,.6,1])expect(forward(1,pose).angleTo(forward(0,pose)),`pose ${pose}`).toBeLessThan(1e-6);
  // Without the tilt the crouched gun would point 15 degrees low.
  expect(holdTilt(body(FIELD_CHARACTER_GEOMETRY,1))).toBeCloseTo(CROUCH_STANCE.lean,9);expect(holdTilt(body(CLEARING_PEEK_FIELD_GEOMETRY,1))).toBe(0);
 });
});

class Feed implements VersusFeed {last:RemoteSample|null=null;constructor(readonly role:Role){}sample(){return this.last;}present(){return !!this.last;}}
describe('13.10 the other player in a 1:1 match',()=>{
 const sample=(weapon:RemoteSample['weapon'],crouch=0,pitch=0):RemoteSample=>({life:0,position:{x:0,y:0,z:0},velocity:{x:0,y:0,z:0},yaw:0,pitch,crouch,alive:true,
  playing:true,weapon,air:false});
 const setup=()=>{const sim=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,practiceMap:'duel-close',seed:5}),feed=new Feed('host');
  const opponent=new VersusOpponent(feed,sim.level!,()=>0);sim.attachVersus(opponent);return {sim,feed,opponent,t:sim.targets[0]};};

 it('shows each weapon as its class silhouette, and nothing for the knife',()=>{
  expect(['rifleA','rifleB','sheriff','operator'].map(w=>heldSilhouette(w as never))).toEqual(['rifleA','rifleB','sheriff','operator']);
  expect(heldSilhouette('classic')).toBe('sheriff');expect(heldSilhouette('ghost')).toBe('sheriff');expect(heldSilhouette('marshal')).toBe('operator');
 });

 it('holds its gun with both hands where it aims, crouched or not, and lets go for the knife',()=>{
  const {feed,opponent,t}=setup();
  for(const crouch of [0,1]){feed.last=sample('rifleA',crouch,.2);opponent.stepTarget([t],1);
   expect(opponent.held).toEqual({weapon:'rifleA',pose:1,pitch:.2});
   // The firing glove is on the grip of the gun the renderer draws.
   const gun=heldWeaponPose('rifleA',1,.2,0,new T.Object3D(),holdTilt(t)),world=new T.Matrix4().multiplyMatrices(t.upper.matrixWorld,gun.matrix);
   const grip=new T.Vector3(0,-.07,-.025).applyMatrix4(world),wrist=new T.Vector3().setFromMatrixPosition(t.parts[6].node.matrixWorld);
   expect(wrist.distanceTo(grip),`crouch ${crouch}`).toBeLessThan(.2);
   const aim=new T.Vector3(0,0,1).transformDirection(world);expect(Math.asin(aim.y)).toBeCloseTo(.2,6);}
  feed.last=sample('knife');opponent.stepTarget([t],2);expect(opponent.held).toBeNull();
  expect(t.parts[6].node.rotation.x).toBeCloseTo(-.53,9);expect(t.upper.rotation.y).toBe(0);expect(t.rightArm.position.z).toBe(0);
 });
});

describe('13.10 first-person weapon through a crouch',()=>{
 const frame=(m:ViewmodelMotion,crouch:number)=>m.update({dt:1/144,yaw:0,pitch:0,velocity:{x:0,y:0,z:0},grounded:true,crouch,ads:0});
 it('cants while the body goes down and settles once the crouch is complete',()=>{
  const m=new ViewmodelMotion();for(let i=0;i<60;i++)frame(m,0);let cant=0;
  for(let i=1;i<=40;i++){const o=frame(m,Math.min(1,i/(.275*144)));cant=Math.max(cant,Math.abs(o.roll));}
  expect(cant).toBeGreaterThan(.004);
  let o=frame(m,1);for(let i=0;i<300;i++)o=frame(m,1);
  expect(Math.abs(o.roll)).toBeLessThan(1e-4);expect(o.y).toBeCloseTo(-.011,4);
 });
 it('does not kick when the crouch amount jumps (a reset or a restored position)',()=>{
  const m=new ViewmodelMotion();for(let i=0;i<60;i++)frame(m,0);const o=frame(m,1);expect(Math.abs(o.roll)).toBeLessThan(1e-6);
 });
});
