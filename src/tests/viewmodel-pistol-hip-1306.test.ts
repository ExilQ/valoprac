import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';
import type {ArsenalId} from '../config/arsenal';

/**
 * 13.06 pistol hip framing. Sidearms were held so low and close that at 16:9
 * only the tops of the firing knuckles reached the frame: 34–40 % of the
 * support glove was on screen, its highest point 8–9 % above the bottom edge,
 * where the in-game HUD covers it. Both gloves of the two-handed hold now show,
 * and the slide still stays below the crosshair line.
 */
const PISTOLS=['sheriff','classic','shorty','frenzy','ghost','bandit'] as const;

function framing(id:typeof PISTOLS[number],aspect:number){
 const v=id==='sheriff'?createWeaponView(id,g=>g,m=>m):createArsenalView(id as ArsenalId,g=>g,m=>m);
 const camera=new T.PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4),holder=new T.Group();
 holder.add(v.root);camera.add(holder);
 poseViewmodel(id,0,0,0,0,0,0,0,0,holder);v.animate?.(0,0,0,0,0);camera.updateMatrixWorld(true);
 const hands:Record<string,{share:number;top:number}>={};const w=new T.Vector3();
 v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh))return;const g=o.geometry,p=g.attributes.position,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;
  let n=0,on=0,top=-Infinity;
  // Palm and finger vertices (bones from the palm on), not the sleeve.
  for(let i=0;i<p.count;i++){if((sw.getX(i)>=.5?si.getX(i):si.getY(i))<2)continue;n++;o.getVertexPosition(i,w).applyMatrix4(o.matrixWorld).project(camera);
   if(Math.abs(w.x)<=1&&Math.abs(w.y)<=1)on++;top=Math.max(top,(w.y+1)/2);}
  hands[o.name.startsWith('support')?'support':'firing']={share:on/n,top};});
 let gunTop=-Infinity;
 v.root.traverse(o=>{const m=o as T.Mesh;if(!m.isMesh||o instanceof T.SkinnedMesh||!o.visible)return;const p=m.geometry.attributes.position;
  for(let i=0;i<p.count;i++){w.fromBufferAttribute(p as T.BufferAttribute,i).applyMatrix4(m.matrixWorld).project(camera);gunTop=Math.max(gunTop,(w.y+1)/2);}});
 return {hands,gunTop};
}

describe('13.06 pistol hip framing',()=>{
 for(const id of PISTOLS)it(`${id}: both gloves are on screen at 16:9 and 4:3`,()=>{
  for(const aspect of [16/9,4/3]){const {hands,gunTop}=framing(id,aspect);
   for(const side of ['firing','support'] as const){
    expect(hands[side].share,`${id} ${side} glove on screen at ${aspect.toFixed(2)}`).toBeGreaterThan(.95);
    // Above the bottom band the HUD occupies (about 13 % of the height).
    expect(hands[side].top,`${id} ${side} glove top at ${aspect.toFixed(2)}`).toBeGreaterThan(.18);
   }
   expect(gunTop,`${id} slide top at ${aspect.toFixed(2)}`).toBeLessThan(.515);
  }
 });
});
