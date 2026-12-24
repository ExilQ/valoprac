import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {solidProbe} from './helpers/solidProbe';
import {createKnifeView,KNIFE_CONTACT_PHASE,KNIFE_GRIPS,KNIFE_INSPECT_SECONDS,KNIFE_SWING_SECONDS,type KnifeAttackPose} from '../engine/rendering/KnifeView';
import {KATANA,katanaAttack,katanaIdle,katanaInspect} from '../engine/rendering/KatanaMotion';
import {GREATSWORD,GREATSWORD_REST} from '../engine/rendering/GreatswordMotion';
import {KNIFE_DESIGNS} from '../engine/rendering/KnifeDesigns';
import {VIEWMODEL_HFOV,poseViewmodel} from '../engine/rendering/viewmodel';
import type {KnifeSkinId} from '../engine/types';

// The katana is carried in its scabbard and drawn into the cut; the three swords are held in both hands, blade up.
const SKINS=Object.keys(KNIFE_GRIPS) as KnifeSkinId[],GREAT=SKINS.filter(s=>KNIFE_GRIPS[s]==='great');
const knife=createKnifeView(g=>g,m=>m);
const camera=new T.PerspectiveCamera(2*Math.atan(Math.tan(VIEWMODEL_HFOV*Math.PI/360)/(16/9))*180/Math.PI,16/9,.03,4);
const show=(skin:KnifeSkinId,attack:KnifeAttackPose|null=null,inspect?:number,since=Infinity,draw=0)=>{knife.setSkin(skin);
 poseViewmodel('knife',0,0,0,0,1,0,0,0,knife.root);knife.animate(1,0,attack,draw,inspect,since);knife.root.updateMatrixWorld(true);return knife.tip(new T.Vector3());};
const meshes=(o:T.Object3D)=>{const out:T.Mesh[]=[];o.traverse(m=>{if(m instanceof T.Mesh)out.push(m);});return out;};
const vertices=(o:T.Object3D,step=1)=>meshes(o).flatMap(m=>{const p=m.geometry.attributes.position as T.BufferAttribute,out:T.Vector3[]=[];
 for(let i=0;i<p.count;i+=step)out.push(new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld));return out;});
const get=(name:string)=>knife.root.getObjectByName(name)!;
/** Depth (mm) of the knife inside a sleeve, past its first centimetre. */
const inSleeve=(skin:KnifeSkinId,sleeve:T.Object3D,points:readonly T.Vector3[])=>{const a=new T.Vector3(0,-.5,0).applyMatrix4(sleeve.matrixWorld),b=new T.Vector3(0,.5,
  0).applyMatrix4(sleeve.matrixWorld),
 axis=b.clone().sub(a),length=axis.length(),v=new T.Vector3(),m=get(`knife skin ${skin}`).matrixWorld;axis.normalize();let deepest=0;
 for(const p of points){v.copy(p).applyMatrix4(m).sub(a);const t=v.dot(axis);if(t>.01&&t<length)deepest=Math.max(deepest,.028+.009*t/length-v.addScaledVector(axis,-t).length());}return deepest*1000;};
const right=knife.root.children.find(o=>o instanceof T.Mesh&&(o.geometry as T.CylinderGeometry).parameters?.height===1)!;
const localPoints=(skin:KnifeSkinId)=>{knife.setSkin(skin);return meshes(get(`knife skin ${skin}`)).flatMap(m=>{const p=m.geometry.attributes.position as T.BufferAttribute;
 return Array.from({length:Math.ceil(p.count/5)},(_,i)=>new T.Vector3().fromBufferAttribute(p,i*5));});};
const ATTACKS:readonly KnifeAttackPose[]=[0,1,2].map((combo):KnifeAttackPose=>({kind:'slash',phase:0,combo})).concat({kind:'stab',phase:0});

describe('two-handed swords',()=>{
 it('are held in both hands, the left one near the pommel, each touching the handle without sinking in',()=>{
  expect(GREAT).toEqual(['arming','frost','solar']);
  for(const skin of GREAT){show(skin);const {inside,distance}=solidProbe(meshes(get(`knife skin ${skin}`)));
   for(const name of [`knife hand ${skin}`,`knife left hand ${skin}`]){const parts=meshes(get(name)).filter(m=>/finger/.test(m.name));expect(parts.length,name).toBe(4);
    for(const part of parts){const near=Math.min(...vertices(part).map(v=>inside(v)?-distance(v):distance(v)));
     expect(near*1000,`${name} ${part.name}`).toBeLessThan(2);expect(near*1000,`${name} ${part.name}`).toBeGreaterThan(-1);}}
   const z=(name:string)=>{const w=new T.Vector3();for(const v of vertices(get(name),9))w.add(v);return get(`knife skin ${skin}`).worldToLocal(w.divideScalar(vertices(get(name),9).length)).z;};
   expect(z(`knife left hand ${skin}`)-z(`knife hand ${skin}`),skin).toBeCloseTo(GREATSWORD.spread,2);}
 },30000);
 it('have real two-hander proportions',()=>{
  for(const skin of GREAT){show(skin);const box=new T.Box3();for(const m of meshes(get(`knife skin ${skin}`))){m.geometry.computeBoundingBox();box.union(m.geometry.boundingBox!);}
   expect(-box.min.z,skin).toBeCloseTo(.88,2);expect(box.max.z-box.min.z,skin).toBeGreaterThan(1.1);expect(box.max.z-box.min.z,skin).toBeLessThan(1.25);
   expect(box.max.y-box.min.y,`${skin} cross`).toBeGreaterThan(.2);}
 });
 it('stand up in the middle of the screen, leaning right, with a clear view round the crosshair',()=>{
  for(const skin of GREAT){const tip=show(skin).project(camera),guard=GREATSWORD_REST.p.clone().project(camera);
   expect(Math.abs(guard.x),skin).toBeLessThan(.2);expect(guard.y,skin).toBeLessThan(-.2);expect(tip.y,skin).toBeGreaterThan(.85);expect(tip.y,skin).toBeLessThan(1.05);expect(tip.x,
     skin).toBeGreaterThan(guard.x+.15);
   // Nothing within 8% of the half width of the crosshair, nor left of it above the guard.
   for(const v of vertices(get(`knife skin ${skin}`))){v.project(camera);if(v.y>-.05)expect(v.x,skin).toBeGreaterThan(.08);}
   for(const [name,side] of [['knife left forearm',-1],['',1]] as const){const sleeve=name?get(`knife left arm ${skin}`).getObjectByName(name)!:right;
    const elbow=new T.Vector3(0,.5,0).applyMatrix4(sleeve.matrixWorld).project(camera);expect(elbow.x*side,skin).toBeGreaterThan(.5);expect(elbow.y,skin).toBeLessThan(-1);}}
 });
 it('swing without a jump and keep the handle out of both sleeves',()=>{
  for(const skin of GREAT.slice(0,1)){const points=localPoints(skin),left=get(`knife left arm ${skin}`).getObjectByName('knife left forearm')!;
   for(const a of ATTACKS){const S=KNIFE_SWING_SECONDS[a.kind]*1000,rest=show(skin);let last=rest,worst=0,at='';
    expect(show(skin,{...a,phase:0}).distanceTo(rest)).toBeLessThan(1e-9);
    for(let ms=2;ms<=S;ms+=2){const tip=show(skin,{...a,phase:ms/S});expect(tip.distanceTo(last),`${a.kind}${a.combo} ${ms} ms`).toBeLessThan(.06);last=tip;
     if(ms%8===0)for(const [n,sleeve] of [['right',right],['left',left]] as const){
      // Both arms come up from below: no sleeve drops in from above.
      const [low,high]=[.5,-.5].map(y=>new T.Vector3(0,y,0).applyMatrix4(sleeve.matrixWorld).y);expect(low,`${a.kind}${a.combo} ${n} ${ms} ms elbow`).toBeLessThan(high-.05);
     const d=inSleeve(skin,sleeve,points);if(d>worst){worst=d;at=`${n} ${ms} ms`;}}}
    expect(worst,`${a.kind}${a.combo} ${at}`).toBeLessThan(1);expect(show(skin,{...a,phase:1}).distanceTo(rest)).toBeLessThan(1e-9);}}
 });
 it('cut from right to left through the crosshair and thrust along it',()=>{
  for(const skin of GREAT){const rest=show(skin);
   for(const combo of [0,1,2]){const x=(seconds:number)=>show(skin,{kind:'slash',phase:seconds/KNIFE_SWING_SECONDS.slash,combo}).project(camera).x;
    expect(x(.017),`${skin} ${combo}`).toBeGreaterThan(.15);expect(x(.1),`${skin} ${combo}`).toBeLessThan(-.3);}
   expect(show(skin,{kind:'stab',phase:KNIFE_CONTACT_PHASE.stab}).z,skin).toBeLessThan(rest.z-.15);}
 });
 it('lie across the view when looked at: hilt up on the right, point low on the left, the flat turned both ways',()=>{
  for(const skin of ['arming','volt'] as const){const view=(p:number)=>{const tip=show(skin,null,p).project(camera),q=get('knife draw flourish').getWorldQuaternion(new T.Quaternion());
    const guard=new T.Vector3().applyMatrix4(get('knife draw flourish').matrixWorld).project(camera);return {tip,guard,face:new T.Vector3(1,0,0).applyQuaternion(q)};};
   for(const p of skin==='volt'?[.36,.46,.62]:[.25,.38,.6]){const v=view(p);expect(v.guard.x,`${skin} ${p}`).toBeGreaterThan(.35);expect(v.guard.y,`${skin} ${p}`).toBeGreaterThan(.1);
    expect(v.tip.x,`${skin} ${p}`).toBeLessThan(-.4);expect(v.tip.x,`${skin} ${p}`).toBeGreaterThan(-1);expect(v.tip.y,`${skin} ${p}`).toBeLessThan(-.4);expect(v.tip.y,
      `${skin} ${p}`).toBeGreaterThan(-1);
    expect(Math.abs(v.face.z),`${skin} ${p}`).toBeGreaterThan(.75);}
   let last=show(skin,null,0);expect(last.distanceTo(show(skin))).toBeLessThan(.004);const step=1/(120*KNIFE_INSPECT_SECONDS);
   for(let p=step;p<1;p+=step){const tip=show(skin,null,p);expect(tip.distanceTo(last),`${skin} ${p.toFixed(3)}`).toBeLessThan(.04);last=tip;}
   expect(last.distanceTo(show(skin)),skin).toBeLessThan(.004);}
 });
});

describe('katana',()=>{
 it('rests in its scabbard at the lower left, a hand on the handle and a hand on the scabbard',()=>{
  const {knife:k,sheath,out}=katanaIdle(Infinity);expect(out).toBe(0);expect(k.p.distanceTo(sheath.p)).toBe(0);
  show('volt');const guard=k.p.clone().project(camera),pommel=new T.Vector3(0,0,KATANA.handle).applyQuaternion(k.q).add(k.p).project(camera),end=new T.Vector3(0,0,-.2).applyQuaternion(k.q).add(k.p);
  expect(guard.x).toBeLessThan(-.5);expect(guard.y).toBeLessThan(-.4);expect(pommel.x).toBeGreaterThan(guard.x+.2);expect(pommel.y).toBeGreaterThan(guard.y+.2);
  expect(pommel.x).toBeLessThan(-.15);expect(pommel.y).toBeLessThan(-.1);end.project(camera);expect(end.x).toBeLessThan(guard.x);expect(end.y).toBeLessThan(guard.y);
  const {inside,distance}=solidProbe(meshes(get('knife scabbard')));for(const part of meshes(get('knife left hand volt')).filter(m=>/finger/.test(m.name))){
   const near=Math.min(...vertices(part).map(v=>inside(v)?-distance(v):distance(v)));expect(near*1000,part.name).toBeLessThan(2);expect(near*1000,part.name).toBeGreaterThan(-1);}
 });
 it('fits the blade inside the scabbard and is as long as a real one',()=>{
  show('volt');const [z]=KNIFE_DESIGNS.volt.tip;expect(-z).toBeGreaterThan(.65);expect(-z).toBeLessThan(.75);
  const at=(name:string)=>new T.Box3().setFromPoints(meshes(get(name)).flatMap(m=>{const p=m.geometry.attributes.position as T.BufferAttribute;
   return Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i)).filter(v=>v.z<-.2&&v.z>-.69);}));
  const blade=at('knife skin volt'),cover=at('knife scabbard');
  expect(cover.min.y).toBeLessThan(blade.min.y-.001);expect(cover.max.y).toBeGreaterThan(blade.max.y+.001);expect(cover.max.x).toBeGreaterThan(blade.max.x+.002);
 });
 it('draws into the cut and has the point on the crosshair a tenth of a second after the press',()=>{
  for(const kind of ['slash','stab'] as const)for(const [since,contact] of [[Infinity,KATANA.contact],[.2,KATANA.outContact]] as const)for(const combo of [0,1,2]){
   const p=show('volt',{kind,combo,phase:contact[kind]/KNIFE_SWING_SECONDS[kind]},undefined,since).project(camera);expect(Math.hypot(p.x,p.y),`${kind} ${since}`).toBeLessThan(.005);}
  expect(KATANA.contact.slash).toBeLessThan(.1);expect(KATANA.release).toBeLessThan(KATANA.contact.slash);
 });
 it('moves without a jump from the press to the sheathed rest, whenever the next attack comes',()=>{
  const gap=(a:ReturnType<typeof katanaIdle>,b:typeof a)=>Math.max(...[[a.knife,b.knife],[a.sheath,b.sheath]].map(([m,n])=>m.p.distanceTo(n.p)+m.q.angleTo(n.q)*.1));
  for(const kind of ['slash','stab'] as const)for(const since of [Infinity,0,.3,.6,.9,1.1,1.4,1.7])for(const combo of [0,1,2]){
   expect(gap(katanaAttack(kind,combo,0,since),katanaIdle(since)),`${kind} ${since} press`).toBeLessThan(1e-6);
   let last=katanaIdle(since);for(let ms=1;ms<=KATANA.swing[kind]*1000;ms++){const now=katanaAttack(kind,combo,ms/1000,since);expect(gap(now,last),
     `${kind} ${since} ${ms} ms`).toBeLessThan(.055);last=now;}
   expect(gap(last,katanaIdle(0)),`${kind} ${since} end`).toBeLessThan(1e-6);}
  let last=katanaIdle(0);for(let ms=1;ms<1800;ms++){const now=katanaIdle(ms/1000);expect(gap(now,last),`idle ${ms}`).toBeLessThan(.01);last=now;}
  expect(gap(last,katanaIdle(Infinity))).toBeLessThan(1e-6);
  last=katanaInspect(0);expect(gap(last,katanaIdle(Infinity))).toBeLessThan(1e-6);for(let i=1;i<=1000;i++){const now=katanaInspect(i/1000);expect(gap(now,last),
    `inspect ${i}`).toBeLessThan(.015);last=now;}
  expect(gap(last,katanaIdle(Infinity))).toBeLessThan(1e-6);
 });
 it('keeps the handle and the blade out of the sleeves',()=>{
  const points=localPoints('volt');show('volt');const left=get('knife scabbard volt').getObjectByName('knife left forearm')!,worst:Record<string,string>={};let most=0;
  const check=(name:string)=>{for(const [n,s] of [['right',right],['left',left]] as const){const d=inSleeve('volt',s,points);if(d>1){most=Math.max(most,d);worst[`${name} ${n}`]=d.toFixed(1);}}};
  for(const since of [Infinity,.2])for(const a of ATTACKS)for(let k=0;k<=24;k++){show('volt',{...a,phase:k/24},undefined,since);check(`${a.kind}${a.combo} ${since} ${k}`);}
  for(let t=0;t<1.8;t+=.05){show('volt',null,undefined,t);check(`idle ${t.toFixed(2)}`);}
  for(let p=0;p<1;p+=.02){show('volt',null,p);check(`inspect ${p.toFixed(2)}`);}
  expect(most,JSON.stringify(worst)).toBeLessThan(1);
 });
});
