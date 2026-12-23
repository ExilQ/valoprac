import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView,KNIFE_GRIP_POSES,KNIFE_GRIPS,KNIFE_INSPECTS,KNIFE_INSPECT_SECONDS,knifeInspectPhase,type KnifeAttackPose} from '../engine/rendering/KnifeView';
import {VIEWMODEL_HFOV,poseViewmodel} from '../engine/rendering/viewmodel';
import {KNIFE_INSPECT_KEY,knifeInspectKey} from '../engine/input/knifeInspect';
import {DEFAULT_SETTINGS} from '../config/settings';
import type {KnifeSkinId} from '../engine/types';

// 13.10: Y with the knife out plays an inspection. 13.21: it is longer and has more beats (a wind-up, one
// flat, the other flat, the point toward the camera, a flourish of each design's own and a settle), the
// keys run on a monotone cubic instead of stopping at each one, and the flourishes are new: field, aether
// and obsidian are tossed end over end and caught, the tanto rolls twice between the fingers, the karambit
// spins twice round the index finger and the kunai flips in the hand and is then tossed.
const SKINS=Object.keys(KNIFE_GRIPS) as KnifeSkinId[];
const FORWARD=SKINS.filter(s=>KNIFE_GRIPS[s]==='forward'||KNIFE_GRIPS[s]==='saber'),REVERSE=SKINS.filter(s=>!FORWARD.includes(s));
const knife=createKnifeView(g=>g,m=>m);
const camera=new T.PerspectiveCamera(55,16/9,.03,4);
camera.fov=2*Math.atan(Math.tan(VIEWMODEL_HFOV*Math.PI/360)/(16/9))*180/Math.PI;camera.updateProjectionMatrix();
const forearm=knife.root.children.find(o=>o instanceof T.Mesh&&(o.geometry as T.CylinderGeometry).parameters?.height===1) as T.Mesh;
const spin=knife.root.getObjectByName('knife draw flourish')!,arm=knife.root.getObjectByName('knife arm')!;

function pose(skin:KnifeSkinId,inspect?:number,attack:KnifeAttackPose|null=null,draw=0){
  knife.setSkin(skin);poseViewmodel('knife',0,0,0,0,1,0,0,0,knife.root);knife.animate(1,0,attack,draw,inspect);knife.root.updateMatrixWorld(true);
  const q=spin.getWorldQuaternion(new T.Quaternion()),tip=knife.tip(new T.Vector3()),pommel=new T.Vector3(0,0,.12).applyMatrix4(spin.matrixWorld);
  return {blade:new T.Vector3(0,0,-1).applyQuaternion(q),face:new T.Vector3(1,0,0).applyQuaternion(q),tip,pommel,
    screen:[tip.clone().project(camera),pommel.clone().project(camera)],arm:{p:arm.position.clone(),q:arm.quaternion.clone()},
    knife:new T.Box3().setFromObject(knife.root.getObjectByName(`knife skin ${skin}`)!).getCenter(new T.Vector3())};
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
const inFlourish=(skin:KnifeSkinId,p:number)=>KNIFE_INSPECTS[skin].flourishes.some(f=>p>f.from-.01&&p<f.to+.01);
const finger=(skin:KnifeSkinId)=>(knife.root.getObjectByName(`knife hand ${skin}`)!.getObjectByName('knife finger 1') as T.Mesh).morphTargetInfluences!;

describe('13.21 knife inspection timing',()=>{
  it('runs for KNIFE_INSPECT_SECONDS from its start on simulation time',()=>{
    expect(knifeInspectPhase(null,5)).toBeNull();
    expect(knifeInspectPhase(2,2)).toBe(0);
    expect(knifeInspectPhase(2,2+KNIFE_INSPECT_SECONDS/2)).toBeCloseTo(.5,9);
    expect(knifeInspectPhase(2,2+KNIFE_INSPECT_SECONDS)).toBeNull();
    expect(knifeInspectPhase(2,1.9)).toBeNull();
    expect(knifeInspectPhase(Number.NaN,1)).toBeNull();
    // 13.10 ran 3.4 s with four held views; 13.21 has room for a wind-up, a flourish and a settle.
    expect(KNIFE_INSPECT_SECONDS).toBeGreaterThan(4.5);expect(KNIFE_INSPECT_SECONDS).toBeLessThan(6.5);
  });
  it('has ordered keys from rest to rest and whole-turn flourishes that do not overlap',()=>{
    for(const skin of SKINS){const {keys,flourishes}=KNIFE_INSPECTS[skin];
      expect(keys[0].t).toBe(0);expect(keys.at(-1)!.t).toBe(1);expect(keys.length,skin).toBeGreaterThanOrEqual(12);
      for(let i=1;i<keys.length;i++)expect(keys[i].t,`${skin} ${i}`).toBeGreaterThan(keys[i-1].t);
      expect(flourishes.length,skin).toBeGreaterThan(0);
      flourishes.forEach((f,i)=>{expect(f.from).toBeGreaterThan(.3);expect(f.to).toBeLessThan(.9);expect(Number.isInteger(f.turns)&&f.turns>0).toBe(true);
        if(i)expect(f.from).toBeGreaterThanOrEqual(flourishes[i-1].to);});}
    expect(new Set(['field','tanto','karambit','kunai'].map(s=>KNIFE_INSPECTS[s as KnifeSkinId].flourishes.map(f=>f.kind+f.turns).join())).size).toBe(4);
  });
  it('starts and ends on the resting grip, so it neither jumps in nor snaps out',()=>{
    for(const skin of SKINS){const rest=pose(skin).arm;
      for(const p of [0,.9999]){const a=pose(skin,p).arm;
        expect(a.p.distanceTo(rest.p),`${skin} ${p}`).toBeLessThan(.0005);expect(a.q.angleTo(rest.q),`${skin} ${p}`).toBeLessThan(.002);}}
  });
  it('cocks the wrist back before it lifts',()=>{
    for(const skin of SKINS){const rest=pose(skin).arm.p,early=pose(skin,.045).arm.p;expect(early.y,skin).toBeLessThan(rest.y-.005);}
  });
  it('gives way to an attack or a draw',()=>{
    for(const skin of SKINS){
      const swing=pose(skin,undefined,{kind:'slash',phase:.2,combo:1}).arm,both=pose(skin,.4,{kind:'slash',phase:.2,combo:1}).arm;
      expect(both.p.distanceTo(swing.p)).toBeLessThan(1e-9);expect(both.q.angleTo(swing.q)).toBeLessThan(1e-6);
      const drawing=pose(skin,undefined,null,.5).arm,drawInspect=pose(skin,.4,null,.5).arm;
      expect(drawInspect.p.distanceTo(drawing.p)).toBeLessThan(1e-9);expect(drawInspect.q.angleTo(drawing.q)).toBeLessThan(1e-6);}
  });
});

describe('13.21 knife inspection views',()=>{
  it('forward and saber grips show one flat, then the other, then the point',()=>{
    for(const skin of FORWARD){const a=pose(skin,.14),b=pose(skin,.37),c=pose(skin,.53);
      expect(a.face.z,`${skin} first flat`).toBeGreaterThan(.85);expect(Math.abs(a.blade.z),skin).toBeLessThan(.3);
      expect(b.face.z,`${skin} second flat`).toBeLessThan(-.85);expect(Math.abs(b.blade.z),skin).toBeLessThan(.3);
      expect(c.blade.z,`${skin} point toward the camera`).toBeGreaterThan(.45);}
  });
  it('reverse and ring grips show the flat, then the spine with the point toward the camera',()=>{
    for(const skin of REVERSE){const a=pose(skin,.13),b=pose(skin,.34),f=pose(skin,KNIFE_INSPECTS[skin].flourishes[0].from);
      expect(a.face.z,skin).toBeGreaterThan(.85);expect(Math.abs(a.blade.z),skin).toBeLessThan(.3);
      expect(b.blade.z,skin).toBeGreaterThan(.4);
      // The spin turns about the face normal, so it reads as a wheel turned toward the camera.
      expect(f.face.z,skin).toBeGreaterThan(.5);}
  });
  it('keeps moving through the holds instead of freezing on a key',()=>{
    for(const skin of SKINS){const a=pose(skin,.17).tip,b=pose(skin,.22).tip;expect(a.distanceTo(b),skin).toBeGreaterThan(.002);}
  });
  it('keeps the blade tip and the pommel on screen while the knife is shown, the tossed knife included',()=>{
    for(const skin of SKINS)for(let p=.12;p<=.8;p+=.005){const {screen}=pose(skin,p);
      const limit=inFlourish(skin,p)?1:.95;
      for(const n of screen){expect(Math.abs(n.x),`${skin} ${p.toFixed(3)}`).toBeLessThan(limit);expect(Math.abs(n.y),`${skin} ${p.toFixed(3)}`).toBeLessThan(limit);}}
  });
  it('moves smoothly: no jump between 120 Hz frames',()=>{
    const step=1/(120*KNIFE_INSPECT_SECONDS);
    for(const skin of SKINS){let prev=pose(skin,0),worst=0,at=0;
      for(let p=step;p<1;p+=step){const cur=pose(skin,p);if(!inFlourish(skin,p)){
        const d=Math.max(cur.tip.distanceTo(prev.tip),cur.pommel.distanceTo(prev.pommel));if(d>worst){worst=d;at=p;}}prev=cur;}
      // About 1 m/s at the fastest turn; a 10 cm jump would read as a pop.
      expect(worst*1000,`${skin} ${(worst*1000).toFixed(1)} mm at ${at.toFixed(3)}`).toBeLessThan(12);}
  });
  it('turns the forearm with the fist instead of breaking the wrist, and keeps the knife out of the sleeve',()=>{
    for(const skin of SKINS){const elbow=new T.Vector3(...KNIFE_GRIP_POSES[KNIFE_GRIPS[skin]].elbow).normalize();let worst=0,at=0,swing=0;
      for(let p=0;p<1;p+=.005){pose(skin,p);const d=depthInSleeve(skin);if(d>worst){worst=d;at=p;}
        swing=Math.max(swing,new T.Vector3(0,1,0).transformDirection(forearm.matrixWorld).angleTo(elbow));}
      // 13.21: the tanto's straight turn between the flats put its pommel 3.1 mm into the sleeve.
      expect(worst*1000,`${skin} at ${at.toFixed(3)}`).toBeLessThan(1);expect(swing,skin).toBeLessThan(.6);}
  });
});

describe('13.21 knife inspection flourishes',()=>{
  const RAYS=[new T.Vector3(.3,.9,.31),new T.Vector3(-.7,.2,.5),new T.Vector3(.1,-.4,-.9)].map(d=>d.normalize());
  /** Deepest hand vertex inside the knife (as knife-draw-spin-1306 measures the draw). */
  function deepest(skin:KnifeSkinId,p:number){pose(skin,p);
    const hand=knife.root.getObjectByName(`knife hand ${skin}`)!,mount=knife.root.getObjectByName('knife grip mount')!;
    const parts:T.Mesh[]=[];mount.traverse(o=>{if(o instanceof T.Mesh&&o.parent!.visible&&o.parent!.parent!.visible)parts.push(o);});
    for(const m of parts)(m.material as T.Material).side=T.DoubleSide;
    const tris:T.Triangle[]=[],box=new T.Box3();
    for(const m of parts){const pos=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:pos.count;
      for(let i=0;i<n;i+=3){const v=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(pos,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld));
        tris.push(new T.Triangle(v[0],v[1],v[2]));for(const x of v)box.expandByPoint(x);}}
    const ray=new T.Raycaster(),c=new T.Vector3();
    const inside=(w:T.Vector3)=>box.containsPoint(w)&&RAYS.filter(d=>{ray.set(w,d);return parts.reduce((s,m)=>s+ray.intersectObject(m,false).length,0)%2===1;}).length>=2;
    let depth=0;
    hand.traverse(o=>{if(!(o instanceof T.Mesh))return;const pos=o.geometry.attributes.position;
      for(let i=0;i<pos.count;i++){const w=o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld);
        if(inside(w))depth=Math.max(depth,tris.reduce((best,t)=>Math.min(best,t.closestPointToPoint(w,c).distanceTo(w)),1));}});
    return depth;
  }
  for(const skin of SKINS)it(`${skin}: each flourish turns whole turns with the hand open and clear of the knife`,()=>{
    for(const f of KNIFE_INSPECTS[skin].flourishes){
      const before=pose(skin,f.from-.002);let turned=0;
      for(let k=1;k<20;k++){const m=pose(skin,f.from+(f.to-f.from)*k/20);turned=Math.max(turned,m.blade.angleTo(before.blade),m.face.angleTo(before.face));}
      expect(turned,`${skin} ${f.kind} turns`).toBeGreaterThan(2);
      pose(skin,(f.from+f.to)/2);expect(finger(skin).some(w=>w>0),`${skin} ${f.kind} hand open`).toBe(f.kind!=='spin'||skin==='karambit'||skin==='kunai');
      let worst=0,at=0;
      for(let k=1;k<12;k++){const p=f.from+(f.to-f.from)*k/12,d=deepest(skin,p);if(d>worst){worst=d;at=p;}}
      expect(worst,`${skin} ${f.kind} ${(worst*1000).toFixed(1)} mm at ${at.toFixed(3)}`).toBeLessThan(.001);
      // Whole turns: the knife lands back in the same grip.
      const after=pose(skin,f.to+.002);expect(after.face.angleTo(before.face),`${skin} ${f.kind}`).toBeLessThan(.2);
      pose(skin,f.to+.01);expect(finger(skin).every(w=>w===0),`${skin} hand closed after the ${f.kind}`).toBe(true);
    }
  },300000);
  it('a tossed knife leaves the hand and comes back to it',()=>{
    for(const skin of SKINS)for(const f of KNIFE_INSPECTS[skin].flourishes.filter(x=>x.kind==='toss')){
      const grip=(p:number)=>{const s=pose(skin,p);return s.knife.distanceTo(arm.position.clone().add(knife.root.position));};
      const start=grip(f.from+.001),top=grip((f.from+f.to)/2),end=grip(f.to-.001);
      expect(top-start,`${skin} height of the toss`).toBeGreaterThan(.07);expect(Math.abs(end-start),skin).toBeLessThan(.01);}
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
