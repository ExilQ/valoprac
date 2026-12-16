import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {isArsenal} from '../config/weapons';
import type {GunId} from '../engine/types';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';

/**
 * 13.13 audit M61 (guard, no defect in play): the palm loft ends in a flat lid 82 x 34 mm across the knuckle line.
 * The finger bases (10.5 mm round) cover its back half, but its palm-side half stands 6-7 mm past them: 25-65 % of
 * the lid on every glove, seen with the gun hidden as a ledge with saw-tooth edges where the finger bases cut it.
 * It faces the grip or the fore-end. Cast from the viewmodel camera (16:9) at rest, aimed, mid-draw, mid-reload,
 * on a shot's kick and in the pump/bolt stroke, at most 1-3 mm2 of it is ever in view (a pistol support hand
 * mid-draw); live play shows none. This keeps it out of view.
 */
type Tube={start:number;end:number};
function tubes(g:T.BufferGeometry):Tube[]{
 const n=g.getAttribute('position').count,p=Array.from({length:n},(_,i)=>i);
 const root=(x:number):number=>p[x]===x?x:(p[x]=root(p[x]));const ix=g.index!;
 for(let k=0;k<ix.count;k+=3){const a=root(ix.getX(k));p[root(ix.getX(k+1))]=a;p[root(ix.getX(k+2))]=a;}
 const m=new Map<number,Tube>();for(let i=0;i<n;i++){const q=root(i),t=m.get(q);if(t)t.end=i;else m.set(q,{start:i,end:i});}
 return [...m.values()].sort((a,b)=>a.start-b.start);
}
const RING=18,SPLIT=5;
/** [ads, kick, equip, reload, action] */
const POSES:[number,number,number,number,number][]=[[0,0,1,0,0],[1,0,1,0,0],[0,0,.3,0,0],[0,0,.6,0,0],[0,0,1,.3,0],[0,1,1,0,0],[0,0,1,0,.5]];
/** Lid area (mm2) in view from the camera for each glove, and the area outside every other tube of that glove at rest. */
function lid(id:GunId){
 const v=isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id as never,x=>x,m=>m);
 const camera=new T.PerspectiveCamera(viewmodelVerticalFov(16/9),16/9,.03,4),holder=new T.Group();holder.add(v.root);camera.add(holder);
 const meshes:T.Mesh[]=[],gloves:T.SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);if(o instanceof T.SkinnedMesh)gloves.push(o);});
 const ray=new T.Raycaster(),eye=new T.Vector3(),seen:Record<string,number>={};
 for(const [ads,kick,equip,reload,action] of POSES){
  poseViewmodel(id,ads,kick,equip,reload,0,0,0,0,holder);
  if(action){v.animateAction?.(action);v.animateBolt?.(action);}else{v.animateAction?.(0);v.animateBolt?.(0);}
  v.animate!(0,0,reload,kick,ads);camera.updateMatrixWorld(true);eye.setFromMatrixPosition(camera.matrixWorld);
  for(const o of gloves){
   const g=o.geometry,palm=tubes(g)[2],last=palm.end+1-RING,at=(i:number)=>o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld);
   const a=at(last),hand=o.name.startsWith('support')?'support':'firing';let area=0;
   for(let j=1;j<RING-1;j++){const b=at(last+j).sub(a),c=at(last+j+1).sub(a),cell=b.clone().cross(c).length()/2/(SPLIT*SPLIT);
    for(let u=0;u<SPLIT;u++)for(let w=0;w<SPLIT-u;w++){const p=a.clone().addScaledVector(b,(u+1/3)/SPLIT).addScaledVector(c,(w+1/3)/SPLIT),q=p.clone().project(camera);
     if(Math.abs(q.x)>1||Math.abs(q.y)>1)continue;
     const d=p.clone().sub(eye),far=d.length();ray.set(eye,d.normalize());ray.far=far+.01;
     const hit=ray.intersectObjects(meshes,false)[0];if(hit&&hit.distance>=far-.0008)area+=cell*2;}}
   seen[hand]=Math.max(seen[hand]??0,area*1e6);}
 }
 return seen;
}
describe('13.13 the palm lid behind the finger bases stays out of view (M61)',()=>{
 for(const id of ['rifleA','operator','sheriff','shorty','spectre','odin'] as GunId[])it(id,()=>{
  const seen=lid(id);
  expect(Object.keys(seen).sort()).toEqual(['firing','support']);
  for(const [hand,area] of Object.entries(seen))expect(area,`${id} ${hand}`).toBeLessThan(5);
 },120000);
});
