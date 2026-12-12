import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';

/**
 * 13.07 audit M35 (guard, no defect found): the sleeve is an open tube, and since M34 a hand action swings
 * the whole forearm. Its open end (the ring nearest the elbow) must stay below the frame through the bolt
 * and knob strokes at every aspect from 4:3 to 16:9. Measured: at least 1.8 screen heights below the bottom
 * edge for every gun, phase and aspect.
 */
const LEGACY=['rifleA','rifleB','sheriff','operator'];
type View={root:T.Group;animate?(...a:number[]):void;animateBolt?(p:number):void;animateAction?(p:number):void};
function lowestMargin(id:string,aspect:number){
 const v=(LEGACY.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m) as unknown as View;
 const camera=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4),holder=new T.Group();holder.add(v.root);camera.add(holder);
 let highest=-Infinity;const w=new T.Vector3();
 for(const p of [0,.1,.2,.3,.45,.6,.8]){
  poseViewmodel(id as never,0,0,0,0,0,0,0,0,holder);v.animateBolt?.(p);v.animateAction?.(p);v.animate!(0,0,0,0,0);camera.updateMatrixWorld(true);
  v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh))return;const g=o.geometry,pos=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
   const axis=o.skeleton.bones[1].position.clone().normalize(),along=(i:number)=>w.fromBufferAttribute(pos,i).dot(axis);
   const sleeve=[...Array(pos.count).keys()].filter(i=>si.getX(i)===0&&sw.getX(i)>=.99),end=Math.min(...sleeve.map(along));
   for(const i of sleeve)if(along(i)<=end+.012){o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld);highest=Math.max(highest,w.project(camera).y);}});}
 return highest;
}
describe('13.07 sleeve open end stays off screen (M35)',()=>{
 for(const id of ['operator','marshal','bucky','rifleA','spectre'])it(`${id}: through the hand action`,()=>{
  for(const aspect of [4/3,16/10,16/9])expect(lowestMargin(id,aspect),`${id} @${aspect.toFixed(2)}`).toBeLessThan(-1.5);
 },60000);
});
