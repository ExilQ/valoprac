import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {ALL_WEAPONS,KNIFE_SKIN_IDS} from '../config/weapons';
import {createKnifeView} from '../engine/rendering/KnifeView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';
import type {KnifeSkinId} from '../engine/types';

// 13.13 model audit M68: the knife draw starts below the screen, as the gun draws do after M67. Before, part of every
// knife was on screen in the draw's first frame at 4:3 (the karambit's blade and ring, the kunai, the blade tips of the
// others) and the karambit's blade tip also at 16:9.
const knife=createKnifeView(g=>g,m=>m),holder=new T.Group();holder.add(knife.root);
/** Highest point of knife, hand and arm in front of the camera and inside the view's width, in NDC (-1 is the bottom). */
function top(skin:KnifeSkinId,aspect:number,draw:number,lift=0){
 knife.setSkin(skin);const cam=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4);cam.add(holder);
 poseViewmodel('knife',0,0,draw,0,0,0,0,0,holder);holder.position.y+=lift;knife.animate(0,0,null,draw);cam.updateMatrixWorld(true);
 let t=-Infinity;const w=new T.Vector3(),c=new T.Vector3();
 knife.root.traverseVisible(o=>{if(!(o instanceof T.Mesh))return;const g=o.geometry.attributes.position;
  for(let i=0;i<g.count;i++){o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld);
   if(c.copy(w).applyMatrix4(cam.matrixWorldInverse).z>-.03)continue;w.project(cam);if(Math.abs(w.x)<=1)t=Math.max(t,w.y);}});
 return t;
}
describe('M68 the knife draw starts below the screen',()=>{
 const frames=Math.round(ALL_WEAPONS.knife.equipTime*60);
 for(const skin of KNIFE_SKIN_IDS)it(skin,()=>{
  for(const aspect of [4/3,16/9,21/9]){
   // Hidden in the first frame, with room for the walk bob (10 mm).
   expect(top(skin,aspect,1,.01),`${skin} ${aspect.toFixed(2)} first frame`).toBeLessThan(-1);
   // It still comes into view in the first third of the draw and is fully up at the end.
   let seen=-1;for(let f=1;f<=frames&&seen<0;f++)if(top(skin,aspect,1-f/frames)>-1)seen=f/frames;
   expect(seen,`${skin} ${aspect.toFixed(2)} first seen`).toBeGreaterThan(0);
   expect(seen,`${skin} ${aspect.toFixed(2)} first seen`).toBeLessThan(.35);
  }
 },60000);
});
