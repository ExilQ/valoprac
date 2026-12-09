import {describe,expect,it} from 'vitest';
import {BufferGeometry,Material,PerspectiveCamera,SkinnedMesh,Vector3} from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseViewmodel,viewmodelVerticalFov} from '../engine/rendering/viewmodel';
import type {WeaponId} from '../engine/types';

/** 12.46 first-person framing: both hands on screen at the hip and wrapped
 * around what they hold (docs/VIEWMODEL_12.46.md). */
const GUNS:WeaponId[]=['rifleA','rifleB','sheriff','operator'];
function view(id:WeaponId,aspect=16/9){
 const geometries=new Set<BufferGeometry>(),materials=new Set<Material>();
 const v=createWeaponView(id,g=>{geometries.add(g);return g;},m=>{materials.add(m);return m;});
 const camera=new PerspectiveCamera(viewmodelVerticalFov(aspect),aspect,.03,4);
 camera.add(v.root);poseViewmodel(id,0,0,0,0,0,0,0,0,v.root);v.animate?.(0,0,0,0,0);camera.updateMatrixWorld(true);
 const rigs:SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof SkinnedMesh)rigs.push(o);});
 return {v,camera,rigs,dispose(){for(const r of rigs)r.skeleton.dispose();for(const g of geometries)g.dispose();for(const m of materials)m.dispose();}};
}
const ndc=(camera:PerspectiveCamera,world:Vector3)=>world.clone().project(camera);

describe('12.46 viewmodel hands',()=>{
 for(const id of GUNS)it(`${id}: both hands are on screen at the hip (16:10, 16:9, 21:9)`,()=>{
  for(const aspect of [16/10,16/9,21/9]){
   const {camera,rigs,dispose}=view(id,aspect);
   try{
    expect(rigs.map(r=>r.name).sort()).toEqual(['dominant arm · articulated glove','support arm · articulated glove']);
    const on=(rig:SkinnedMesh,bone:number)=>{const p=ndc(camera,rig.skeleton.bones[bone].getWorldPosition(new Vector3()));return Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z<1;};
    const support=rigs.find(r=>r.name.startsWith('support'))!,dominant=rigs.find(r=>r.name.startsWith('dominant'))!;
    // Each hand shows its knuckles and thumb; a palm may sit at the bottom
    // edge, as in most shooters' hip framing (the two-handed revolver hold).
    expect(on(support,3),`${id} support knuckles @${aspect.toFixed(2)}`).toBe(true);
    expect(on(support,12),`${id} support thumb @${aspect.toFixed(2)}`).toBe(true);
    if(id!=='sheriff')expect(on(support,2),`${id} support palm @${aspect.toFixed(2)}`).toBe(true);
    expect(on(dominant,4),`${id} index @${aspect.toFixed(2)}`).toBe(true);
    // 13.06: the firing thumb wraps the grip below the receiver instead of
    // sinking into the stock, so on rifles it sits at the bottom edge with the
    // palm: across the screen and no more than a tenth below the palm.
    const thumb=ndc(camera,dominant.skeleton.bones[12].getWorldPosition(new Vector3())),palm=ndc(camera,dominant.skeleton.bones[2].getWorldPosition(new Vector3()));
    expect(Math.abs(thumb.x)<1&&thumb.y<1&&thumb.y>palm.y-.1,`${id} thumb @${aspect.toFixed(2)}`).toBe(true);
   }finally{dispose();}
  }
 });
 for(const id of ['rifleA','rifleB','operator'] as WeaponId[])it(`${id}: the support hand wraps the fore-end from below`,()=>{
  const {v,rigs,dispose}=view(id);
  try{
   const support=rigs.find(r=>r.name.startsWith('support'))!,toLocal=(b:number)=>v.root.worldToLocal(support.skeleton.bones[b].getWorldPosition(new Vector3()));
   const palm=toLocal(2);
   // Palm under the fore-end centre line, within the hand's reach of the barrel axis.
   expect(palm.y).toBeLessThan(-.02);expect(Math.abs(palm.x)).toBeLessThan(.04);
   // Finger joints (bones 4,6,8,10: second joint of each finger) sit beside the fore-end, not floating away.
   for(const b of [6,8,10]){const joint=toLocal(b);expect(Math.hypot(joint.x,joint.y-.003),`${id} joint ${b}`).toBeLessThan(.06);}
  }finally{dispose();}
 });
 it('keeps the sights clear at the hip: the gun stays in the lower-right of the screen',()=>{
  for(const id of GUNS){
   const {v,camera,dispose}=view(id);
   try{
    const muzzle=ndc(camera,v.root.localToWorld(new Vector3(0,.01,id==='sheriff'?-.3:-.6)));
    expect(muzzle.x,id).toBeGreaterThan(0);expect(muzzle.y,id).toBeLessThan(0);
   }finally{dispose();}
  }
 });
});
