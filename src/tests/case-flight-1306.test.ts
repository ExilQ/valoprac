import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {readFileSync} from 'node:fs';
import {CASE_GRAVITY,caseIntoWorld} from '../engine/rendering/shellEjection';
import {viewmodelVerticalFov} from '../engine/rendering/viewmodel';
import {cameraVerticalFov} from '../engine/rendering/projection';

// 13.13 audit M76: M75's cases moved in the viewmodel's frame, which is the view itself, so a turn during the 0.8 s
// flight carried the case with the view and gravity pulled it to the bottom of the screen whatever the pitch. A case
// now starts at the port's place on screen and flies in the world.
const DT=1/120,ASPECT=16/9;
const view=(fov:number,yaw:number,pitch:number,eye=new T.Vector3(2,1.6,-3))=>{
 const c=new T.PerspectiveCamera(fov,ASPECT,.05,180);c.rotation.order='YXZ';c.rotation.set(pitch,yaw,0);c.position.copy(eye);c.updateMatrixWorld();
 c.matrixWorldInverse.copy(c.matrixWorld).invert();return c;};
const screen=(p:T.Vector3,c:T.PerspectiveCamera)=>p.clone().project(c);
const PORTS=[new T.Vector3(.14,-.11,-.33),new T.Vector3(.1,-.09,-.42),new T.Vector3(.02,-.06,-.3)];
const THROW=new T.Vector3(1.45,1.12,.35);
describe('M76 cases fly in the world',()=>{
 it('a case starts at the port\'s place on screen, at the port\'s depth, for any view and lens',()=>{
  const weapon=new T.PerspectiveCamera(viewmodelVerticalFov(ASPECT),ASPECT,.03,4);weapon.updateMatrixWorld();weapon.matrixWorldInverse.identity();
  for(const base of [70,90,103])for(const zoom of [1,1.25])for(const [yaw,pitch] of [[0,0],[1.1,-1.05],[-2.4,.8]]){
   const main=view(cameraVerticalFov(base,zoom,ASPECT),yaw,pitch);
   for(const port of PORTS){const p=port.clone(),v=THROW.clone();caseIntoWorld(p,v,weapon.fov,main);
    const want=screen(port,weapon),got=screen(p,main);
    expect(got.x).toBeCloseTo(want.x,9);expect(got.y).toBeCloseTo(want.y,9);
    expect(p.clone().applyMatrix4(main.matrixWorldInverse).z).toBeCloseTo(port.z,9);
    // The throw turns with the view: right, up and back in the view's frame.
    const local=v.clone().applyQuaternion(main.quaternion.clone().invert());expect(local.distanceTo(THROW)).toBeLessThan(1e-9);}
  }
 });
 it('a turn during the flight leaves the case where it flies; gravity pulls down in the world at any pitch',()=>{
  const weapon=viewmodelVerticalFov(ASPECT),fov=cameraVerticalFov(103,1,ASPECT);
  for(const pitch of [0,-1.05,.8]){
   const start=view(fov,0,pitch),p=PORTS[0].clone(),v=THROW.clone();caseIntoWorld(p,v,weapon,start);
   const free=p.clone(),fv=v.clone();
   // 0.15 s into the flight the old case has left the screen to the right. The player then turns 45
   // degrees right, towards it: the old case, in the view's frame, stays off screen with the view; the world case
   // comes back into view, falling where it was thrown.
   let old=PORTS[0].clone();const ov=THROW.clone(),weaponCamera=new T.PerspectiveCamera(weapon,ASPECT,.03,4);weaponCamera.updateMatrixWorld();
   for(let t=0;t<.15-1e-9;t+=DT){v.y-=CASE_GRAVITY*DT;p.addScaledVector(v,DT);fv.y-=CASE_GRAVITY*DT;free.addScaledVector(fv,DT);
    ov.y-=9.8*DT;old.addScaledVector(ov,DT);}
   expect(p.distanceTo(free)).toBeLessThan(1e-12);
   expect(screen(old,weaponCamera).x).toBeGreaterThan(1);
   const turned=view(fov,-45*Math.PI/180,pitch),after=screen(p,turned);
   // (From a view pitched 46 degrees up the case has dropped out of the bottom of the view by then.)
   if(pitch<=0){expect(Math.abs(after.x),`pitch ${pitch}`).toBeLessThan(1);expect(Math.abs(after.y),`pitch ${pitch}`).toBeLessThan(1);expect(after.z).toBeLessThan(1);}
   // World down, not screen down: the old pull was the view's own down, which from a view pitched 60 degrees down
   // points 87 % along the floor; the case's speed now changes only in world height.
   const oldPull=new T.Vector3(0,-1,0).applyQuaternion(start.quaternion);
   if(pitch<-1)expect(Math.hypot(oldPull.x,oldPull.z)).toBeGreaterThan(.86);
   const thrown=THROW.clone().applyQuaternion(start.quaternion);
   expect(v.x).toBeCloseTo(thrown.x,12);expect(v.z).toBeCloseTo(thrown.z,12);expect(v.y).toBeCloseTo(thrown.y-CASE_GRAVITY*.15,9);
  }
 });
 it('a case keeps the shooter\'s speed it left with',()=>{
  const main=view(cameraVerticalFov(103,1,ASPECT),0,0),p=PORTS[0].clone(),v=THROW.clone();
  caseIntoWorld(p,v,viewmodelVerticalFov(ASPECT),main,{x:0,y:0,z:-5.4});expect(v.z).toBeCloseTo(.35-5.4,9);
 });
 it('the renderer keeps cases in the world scene and moves them with world gravity',()=>{
  const src=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(src).toMatch(/this\.scene\.add\(mesh\);this\.shells\.push/);expect(src).not.toMatch(/this\.weaponScene\.add\(mesh\);this\.shells\.push/);
  expect(src).toContain('caseIntoWorld(shell.mesh.position,shell.velocity,this.weaponCamera.fov,this.camera,this.simulation.movement.velocity)');
  // 13.13 audit M77: stepCase applies the same world gravity before it checks the floor and the obstacles.
  expect(src).toContain('stepCase(shell.mesh.position,shell.velocity,dt,s.obstacles,shell.radius)');
 });
});
