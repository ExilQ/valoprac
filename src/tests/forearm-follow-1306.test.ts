import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

/**
 * 13.07 audit M34: a hand action moved the wrist bone (the operator's bolt grip, the marshal's reach to the
 * knob) while the elbow stayed put, so the forearm stretched up to 21 % and bent up to 20 degrees at the glove
 * cuff, which sheared the cuff off the sleeve end. The forearm now swings toward the wrist at its own length.
 */
type View={root:T.Group;animate?(t:number,s:number,r:number,k:number,a:number):void;animateBolt?(p:number):void;animateAction?(p:number):void};
const views:Record<string,()=>View>={
 operator:()=>createWeaponView('operator',g=>g,m=>m) as unknown as View,
 marshal:()=>createArsenalView('marshal',g=>g,m=>m) as unknown as View};
const arms=(v:View)=>{const out:T.SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof T.SkinnedMesh)out.push(o);});return out;};
const measure=(v:View,rest:{length:number;axis:T.Vector3}[]|undefined)=>{v.root.updateMatrixWorld(true);
 return arms(v).map((m,i)=>{const [root,wrist]=m.skeleton.bones,elbow=root.getWorldPosition(new T.Vector3()),hand=wrist.getWorldPosition(new T.Vector3());
  const axis=rest?rest[i].axis:wrist.position.clone().normalize(),line=axis.clone().transformDirection(root.matrixWorld);
  return {length:elbow.distanceTo(hand),axis,hand,bend:Math.acos(Math.min(1,hand.clone().sub(elbow).normalize().dot(line)))*180/Math.PI};});};

describe('13.07 forearm follows a moved wrist (M34)',()=>{
 for(const [id,make] of Object.entries(views))it(`${id}: the forearm keeps its length and line through the hand action`,()=>{
  const v=make(),act=(p:number)=>id==='operator'?v.animateBolt!(p):v.animateAction!(p);
  act(0);v.animate!(0,0,0,0,0);const rest=measure(v,undefined);
  let travel=0;
  for(const p of [.1,.2,.3,.45,.6,.8]){act(p);v.animate!(0,0,0,0,0);const now=measure(v,rest);
   now.forEach((f,i)=>{
    expect(Math.abs(f.length/rest[i].length-1),`${id} ${p} arm ${i} length`).toBeLessThan(.005);
    expect(f.bend,`${id} ${p} arm ${i} bend at the cuff`).toBeLessThan(.5);
    travel=Math.max(travel,f.hand.distanceTo(rest[i].hand));});}
  // The hand still travels to the action.
  expect(travel).toBeGreaterThan(.03);
 });
});
