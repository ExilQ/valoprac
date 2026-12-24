import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createKnifeView,KNIFE_GRIPS,KNIFE_GRIP_POSES,type KnifeAttackPose} from '../engine/rendering/KnifeView';
import {poseViewmodel} from '../engine/rendering/viewmodel';
import type {KnifeSkinId} from '../engine/types';

// The swords moved by both arms have their own rules: knife-two-handed.test.ts.
const SKINS=(Object.keys(KNIFE_GRIPS) as KnifeSkinId[]).filter(s=>!['great','iai'].includes(KNIFE_GRIPS[s]));
const knife=createKnifeView(g=>g,m=>m);
const forearm=knife.root.children.find(o=>o instanceof T.Mesh&&(o.geometry as T.CylinderGeometry).parameters?.height===1) as T.Mesh;
const pose=(attack:KnifeAttackPose|null)=>{poseViewmodel('knife',0,0,0,0,1,0,0,0,knife.root);knife.animate(1,0,attack);knife.root.updateMatrixWorld(true);};
/** Sleeve axis: wrist end (radius .028) to elbow end (radius .037). */
const sleeve=()=>{const a=new T.Vector3(0,-.5,0).applyMatrix4(forearm.matrixWorld);
 const b=new T.Vector3(0,.5,0).applyMatrix4(forearm.matrixWorld);return {a,axis:b.clone().sub(a).normalize(),length:a.distanceTo(b)};};
/** Deepest knife vertex inside the sleeve (m), skipping its first centimetre at the cuff. */
const depthInSleeve=(skin:KnifeSkinId)=>{const {a,axis,length}=sleeve(),design=knife.root.getObjectByName(`knife skin ${skin}`)!,v=new T.Vector3();let deepest=0;
 design.traverse(o=>{if(!(o instanceof T.Mesh))return;const p=o.geometry.attributes.position;
  for(let i=0;i<p.count;i++){v.fromBufferAttribute(p as T.BufferAttribute,i).applyMatrix4(o.matrixWorld).sub(a);const t=v.dot(axis);if(t<.01||t>length)continue;
   deepest=Math.max(deepest,.028+.009*t/length-v.addScaledVector(axis,-t).length());}});
 return deepest;};

describe('13.06 knife swings keep the handle out of the sleeve',()=>{
 for(const skin of SKINS)it(`${skin}: every slash and stab frame`,()=>{knife.setSkin(skin);let worst=0,at='';
  const attacks:KnifeAttackPose[]=[];
  for(let k=0;k<=50;k++){const phase=k/50;for(const combo of [0,1,2])attacks.push({kind:'slash',phase,combo});attacks.push({kind:'stab',phase});}
  for(const attack of attacks){pose(attack);const d=depthInSleeve(skin);if(d>worst){worst=d;at=`${attack.kind} ${attack.combo??''} ${attack.phase}`;}}
  // Before 13.06 the forward and saber grips drove the pommel 13-24 mm into the forearm.
  expect(worst*1000,at).toBeLessThan(1);
 });
 it('leaves the resting forearm on its grip line',()=>{
  for(const skin of SKINS){knife.setSkin(skin);pose(null);const {axis}=sleeve();
   expect(axis.angleTo(new T.Vector3(...KNIFE_GRIP_POSES[KNIFE_GRIPS[skin]].elbow).normalize()),skin).toBeLessThan(.02);}
 });
});
