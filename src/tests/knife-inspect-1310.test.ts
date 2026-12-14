import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView,INSPECT_FORWARD,INSPECT_REVERSE,KNIFE_GRIP_POSES,KNIFE_GRIPS,KNIFE_INSPECT_FLOURISH,KNIFE_INSPECT_SECONDS,
  knifeInspectPhase,type KnifeAttackPose} from '../engine/rendering/KnifeView';
import {VIEWMODEL_HFOV,poseViewmodel} from '../engine/rendering/viewmodel';
import {KNIFE_INSPECT_KEY,knifeInspectKey} from '../engine/input/knifeInspect';
import {DEFAULT_SETTINGS} from '../config/settings';
import type {KnifeSkinId} from '../engine/types';

// 13.10: Y with the knife out plays an inspection: the fist brings the knife up,
// shows one flat square to the camera, turns to show the other flat, then the
// point (forward grips) or the spine and claw (reverse grips), and the karambit
// spins round the index finger / the kunai flips end over end before the return.
const SKINS=Object.keys(KNIFE_GRIPS) as KnifeSkinId[];
const FORWARD=SKINS.filter(s=>KNIFE_GRIPS[s]==='forward'||KNIFE_GRIPS[s]==='saber'),REVERSE=SKINS.filter(s=>!FORWARD.includes(s));
const knife=createKnifeView(g=>g,m=>m);
const camera=new T.PerspectiveCamera(55,16/9,.03,4);
camera.fov=2*Math.atan(Math.tan(VIEWMODEL_HFOV*Math.PI/360)/(16/9))*180/Math.PI;camera.updateProjectionMatrix();
const forearm=knife.root.children.find(o=>o instanceof T.Mesh&&(o.geometry as T.CylinderGeometry).parameters?.height===1) as T.Mesh;
const spin=knife.root.getObjectByName('knife draw flourish')!,arm=knife.root.getObjectByName('knife arm')!;
const [F0,F1]=KNIFE_INSPECT_FLOURISH;

function pose(skin:KnifeSkinId,inspect?:number,attack:KnifeAttackPose|null=null,draw=0){
  knife.setSkin(skin);poseViewmodel('knife',0,0,0,0,1,0,0,0,knife.root);knife.animate(1,0,attack,draw,inspect);knife.root.updateMatrixWorld(true);
  const q=spin.getWorldQuaternion(new T.Quaternion()),tip=knife.tip(new T.Vector3()),pommel=new T.Vector3(0,0,.12).applyMatrix4(spin.matrixWorld);
  return {blade:new T.Vector3(0,0,-1).applyQuaternion(q),face:new T.Vector3(1,0,0).applyQuaternion(q),tip,pommel,
    screen:[tip.clone().project(camera),pommel.clone().project(camera)],arm:{p:arm.position.clone(),q:arm.quaternion.clone()}};
}
/** Deepest knife vertex inside the sleeve (m), skipping its first centimetre at the cuff (as in knife-arm-swing-1306). */
function depthInSleeve(skin:KnifeSkinId){
  const a=new T.Vector3(0,-.5,0).applyMatrix4(forearm.matrixWorld),b=new T.Vector3(0,.5,0).applyMatrix4(forearm.matrixWorld),axis=b.clone().sub(a).normalize(),length=a.distanceTo(b);
  const design=knife.root.getObjectByName(`knife skin ${skin}`)!,v=new T.Vector3();let deepest=0;
  design.traverse(o=>{if(!(o instanceof T.Mesh))return;const p=o.geometry.attributes.position;
    for(let i=0;i<p.count;i++){v.fromBufferAttribute(p as T.BufferAttribute,i).applyMatrix4(o.matrixWorld).sub(a);const t=v.dot(axis);if(t<.01||t>length)continue;
      deepest=Math.max(deepest,.028+.009*t/length-v.addScaledVector(axis,-t).length());}});
  return deepest;
}
const inFlourish=(p:number)=>p>F0-.01&&p<F1+.01;

describe('13.10 knife inspection timing',()=>{
  it('runs for KNIFE_INSPECT_SECONDS from its start on simulation time',()=>{
    expect(knifeInspectPhase(null,5)).toBeNull();
    expect(knifeInspectPhase(2,2)).toBe(0);
    expect(knifeInspectPhase(2,2+KNIFE_INSPECT_SECONDS/2)).toBeCloseTo(.5,9);
    expect(knifeInspectPhase(2,2+KNIFE_INSPECT_SECONDS)).toBeNull();
    expect(knifeInspectPhase(2,1.9)).toBeNull();
    expect(knifeInspectPhase(Number.NaN,1)).toBeNull();
    expect(KNIFE_INSPECT_SECONDS).toBeGreaterThan(2.5);expect(KNIFE_INSPECT_SECONDS).toBeLessThan(4.5);
  });
  it('starts and ends on the resting grip, so it neither jumps in nor snaps out',()=>{
    for(const skin of SKINS){const rest=pose(skin).arm;
      for(const p of [0,.9999]){const a=pose(skin,p).arm;
        expect(a.p.distanceTo(rest.p),`${skin} ${p}`).toBeLessThan(.0005);expect(a.q.angleTo(rest.q),`${skin} ${p}`).toBeLessThan(.002);}}
    for(const keys of [INSPECT_FORWARD,INSPECT_REVERSE]){expect(keys[0].t).toBe(0);expect(keys.at(-1)!.t).toBe(1);
      for(let i=1;i<keys.length;i++)expect(keys[i].t).toBeGreaterThan(keys[i-1].t);}
  });
  it('gives way to an attack or a draw',()=>{
    for(const skin of SKINS){
      const swing=pose(skin,undefined,{kind:'slash',phase:.2,combo:1}).arm,both=pose(skin,.4,{kind:'slash',phase:.2,combo:1}).arm;
      expect(both.p.distanceTo(swing.p)).toBeLessThan(1e-9);expect(both.q.angleTo(swing.q)).toBeLessThan(1e-6);
      const drawing=pose(skin,undefined,null,.5).arm,drawInspect=pose(skin,.4,null,.5).arm;
      expect(drawInspect.p.distanceTo(drawing.p)).toBeLessThan(1e-9);expect(drawInspect.q.angleTo(drawing.q)).toBeLessThan(1e-6);}
  });
});

describe('13.10 knife inspection views',()=>{
  it('forward and saber grips show one flat, then the other, then the point',()=>{
    for(const skin of FORWARD){
      // Before 13.10 the knife only ever showed one flat obliquely (|face.z| 0.79 at rest, the blade running into the screen).
      const a=pose(skin,.15),b=pose(skin,.5),c=pose(skin,.68);
      expect(a.face.z,`${skin} first flat`).toBeGreaterThan(.85);expect(Math.abs(a.blade.z),skin).toBeLessThan(.3);
      expect(b.face.z,`${skin} second flat`).toBeLessThan(-.85);expect(Math.abs(b.blade.z),skin).toBeLessThan(.3);
      expect(c.blade.z,`${skin} point toward the camera`).toBeGreaterThan(.45);
    }
  });
  it('reverse and ring grips show the flat, then the spine with the point turned toward the camera',()=>{
    for(const skin of REVERSE){const a=pose(skin,.15),b=pose(skin,.46),f=pose(skin,F0);
      expect(a.face.z,skin).toBeGreaterThan(.85);expect(Math.abs(a.blade.z),skin).toBeLessThan(.3);
      expect(b.blade.z,skin).toBeGreaterThan(.4);
      // The flourish spins about the face normal, so it reads as a wheel turned toward the camera.
      expect(f.face.z,skin).toBeGreaterThan(.5);}
  });
  it('keeps the blade tip and the pommel on screen while the knife is shown',()=>{
    for(const skin of SKINS)for(let p=.12;p<=.76;p+=.01){if(inFlourish(p))continue;const {screen}=pose(skin,p);
      for(const n of screen){expect(Math.abs(n.x),`${skin} ${p.toFixed(2)}`).toBeLessThan(.95);expect(Math.abs(n.y),`${skin} ${p.toFixed(2)}`).toBeLessThan(.95);}}
  });
  it('moves smoothly: no jump between 120 Hz frames',()=>{
    const step=1/(120*KNIFE_INSPECT_SECONDS);
    for(const skin of SKINS){let prev=pose(skin,0),worst=0,at=0;
      for(let p=step;p<1;p+=step){const cur=pose(skin,p);if(!inFlourish(p)){
        const d=Math.max(cur.tip.distanceTo(prev.tip),cur.pommel.distanceTo(prev.pommel));if(d>worst){worst=d;at=p;}}prev=cur;}
      // About 1 m/s at the fastest turn; a 10 cm jump would read as a pop.
      expect(worst*1000,`${skin} ${(worst*1000).toFixed(1)} mm at ${at.toFixed(3)}`).toBeLessThan(12);}
  });
  it('turns the forearm with the fist instead of breaking the wrist, and keeps the handle out of the sleeve',()=>{
    for(const skin of SKINS){const elbow=new T.Vector3(...KNIFE_GRIP_POSES[KNIFE_GRIPS[skin]].elbow).normalize();let worst=0,swing=0;
      for(let p=0;p<1;p+=.02){pose(skin,p);worst=Math.max(worst,depthInSleeve(skin));
        swing=Math.max(swing,new T.Vector3(0,1,0).transformDirection(forearm.matrixWorld).angleTo(elbow));}
      expect(worst*1000,skin).toBeLessThan(1);expect(swing,skin).toBeLessThan(.6);}
  });
});

describe('13.10 knife inspection flourish',()=>{
  const RAYS=[new T.Vector3(.3,.9,.31),new T.Vector3(-.7,.2,.5),new T.Vector3(.1,-.4,-.9)].map(d=>d.normalize());
  /** Deepest hand vertex inside the knife (as knife-draw-spin-1306 measures the draw). */
  function deepest(skin:KnifeSkinId,p:number){pose(skin,p);
    const hand=knife.root.getObjectByName(`knife hand ${skin}`)!,mount=knife.root.getObjectByName('knife grip mount')!;
    const parts:T.Mesh[]=[];mount.traverse(o=>{if(o instanceof T.Mesh&&o.parent!.visible&&o.parent!.parent!.visible)parts.push(o);});
    for(const m of parts)(m.material as T.Material).side=T.DoubleSide;
    const tris:T.Triangle[]=[];
    for(const m of parts){const pos=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:pos.count;
      for(let i=0;i<n;i+=3){const v=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(pos,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld));tris.push(new T.Triangle(v[0],v[1],v[2]));}}
    const ray=new T.Raycaster(),c=new T.Vector3();
    const inside=(w:T.Vector3)=>RAYS.filter(d=>{ray.set(w,d);return parts.reduce((s,m)=>s+ray.intersectObject(m,false).length,0)%2===1;}).length>=2;
    let depth=0;
    hand.traverse(o=>{if(!(o instanceof T.Mesh))return;const pos=o.geometry.attributes.position;
      for(let i=0;i<pos.count;i++){const w=o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld);
        if(inside(w))depth=Math.max(depth,tris.reduce((best,t)=>Math.min(best,t.closestPointToPoint(w,c).distanceTo(w)),1));}});
    return depth;
  }
  for(const skin of ['karambit','kunai'] as KnifeSkinId[])it(`${skin}: turns a full turn with the hand open and clear`,()=>{
    const before=pose(skin,F0-.005),after=pose(skin,F1+.005);
    // A full turn: the knife ends where it started, so the hold after the flourish is the same grip.
    const mid=pose(skin,(F0+F1)/2);expect(mid.blade.angleTo(before.blade)).toBeGreaterThan(1);
    expect(after.face.angleTo(before.face)).toBeLessThan(.15);
    let worst=0,at=0;
    for(let k=1;k<10;k++){const p=F0+(F1-F0)*k/10,d=deepest(skin,p);if(d>worst){worst=d;at=p;}}
    expect(worst,`${skin} ${(worst*1000).toFixed(1)} mm at ${at.toFixed(3)}`).toBeLessThan(.001);
  },300000);
  it('closes the hand again outside the flourish',()=>{
    for(const p of [F0-.01,F1+.01]){pose('karambit',p);
      const finger=knife.root.getObjectByName('knife hand karambit')!.getObjectByName('knife finger 1') as T.Mesh;
      expect(finger.morphTargetInfluences!.every(w=>w===0),String(p)).toBe(true);}
  });
});

describe('13.10 inspection key',()=>{
  it('is Y unless another control already uses Y',()=>{
    const s=structuredClone(DEFAULT_SETTINGS);
    expect(KNIFE_INSPECT_KEY).toBe('KeyY');
    expect(knifeInspectKey(s)).toBe('KeyY');
    // Movement tools reset on Y by default; enabled tools keep the key.
    expect(knifeInspectKey({...s,movementTools:{...s.movementTools,enabled:true}})).toBeNull();
    expect(knifeInspectKey({...s,movementTools:{...s.movementTools,enabled:true,bindings:{...s.movementTools.bindings,reset:'KeyJ'}}})).toBe('KeyY');
    expect(knifeInspectKey({...s,bindings:{...s.bindings,reload:'KeyY'}})).toBeNull();
    expect(knifeInspectKey({...s,operatorZoomBinding:'KeyY'})).toBeNull();
  });
});
