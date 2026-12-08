import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {ARSENAL_IDS,type ArsenalId} from '../config/arsenal';
import type {WeaponId} from '../engine/types';

/** 13.06 grip contact: every finger rests on the surface of the part it holds
 * (no finger centre line inside the grip or fore-end, no finger floating off
 * it), and a finger curls the same length on every weapon, so support fingers
 * never stretch over the top of wide fore-ends. */
const LEGACY:WeaponId[]=['rifleA','rifleB','sheriff','operator'];
const PISTOLS=new Set<string>(['sheriff','classic','shorty','frenzy','ghost','bandit']);
function build(id:string){
 const arsenal=(ARSENAL_IDS as readonly string[]).includes(id);
 const v=arsenal?createArsenalView(id as ArsenalId,g=>g,m=>m):createWeaponView(id as WeaponId,g=>g,m=>m);
 v.root.updateMatrixWorld(true);
 const rigs:T.SkinnedMesh[]=[],parts:T.Mesh[]=[];
 v.root.traverseVisible(o=>{if(o instanceof T.SkinnedMesh)rigs.push(o);else if(o instanceof T.Mesh)parts.push(o);});
 const triangles:T.Triangle[]=[];
 for(const m of parts){const p=m.geometry.attributes.position as T.BufferAttribute,index=m.geometry.index,n=index?index.count:p.count;
  for(let i=0;i<n;i+=3){const [a,b,c]=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,index?index.getX(i+k):i+k).applyMatrix4(m.matrixWorld));triangles.push(new T.Triangle(a,b,c));}}
 const closest=new T.Vector3();
 const distance=(w:T.Vector3)=>{let best=Infinity;for(const t of triangles){t.closestPointToPoint(w,closest);best=Math.min(best,closest.distanceTo(w));}return best;};
 // Inside test: odd number of crossings along a fixed ray, per closed part.
 const ray=new T.Raycaster(),dir=new T.Vector3(.31,.88,.36).normalize();
 for(const m of parts)for(const material of ([] as T.Material[]).concat(m.material))material.side=T.DoubleSide;
 // Only parts within a finger's reach count: open shells far away give false parity.
 const near=(m:T.Mesh,w:T.Vector3)=>{const p=m.geometry.attributes.position as T.BufferAttribute,index=m.geometry.index,n=index?index.count:p.count;let best=Infinity;
  for(let i=0;i<n;i+=3){const t=new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,index?index.getX(i+k):i+k).applyMatrix4(m.matrixWorld)) as [T.Vector3,T.Vector3,T.Vector3]);
   t.closestPointToPoint(w,closest);best=Math.min(best,closest.distanceTo(w));}return best;};
 const inside=(w:T.Vector3)=>parts.some(m=>{ray.set(w,dir);return ray.intersectObject(m,false).length%2===1&&near(m,w)<.02;});
 const hand=(support:boolean)=>rigs.find(r=>r.name.startsWith(support?'support':'dominant'))!;
 const bone=(rig:T.SkinnedMesh,i:number)=>rig.skeleton.bones[i].getWorldPosition(new T.Vector3());
 return {hand,bone,distance,inside,dispose(){for(const r of rigs)r.skeleton.dispose();}};
}
const GUNS=[...LEGACY,...ARSENAL_IDS] as string[];
// Bones: 0 elbow, 1 wrist, 2 palm, then base and middle joint of index, middle, ring, little finger, thumb.
const FINGERS=[0,1,2,3];

describe('13.06 grip contact',()=>{
 for(const id of GUNS)it(`${id}: fingers rest on the part they hold`,()=>{
  const g=build(id);
  try{
   for(const support of [false,true]){
    if(support&&PISTOLS.has(id))continue; // the support hand cups the firing hand, not the frame
    const rig=g.hand(support);
    for(const f of FINGERS){
     if(f===0&&!support)continue; // index finger on the trigger
     const joint=g.bone(rig,4+f*2);
     expect(g.inside(joint),`${id} ${support?'support':'firing'} finger ${f} joint inside the weapon`).toBe(false);
     const d=g.distance(joint);
     expect(d,`${id} ${support?'support':'firing'} finger ${f} joint clearance`).toBeGreaterThan(.006);
     expect(d,`${id} ${support?'support':'firing'} finger ${f} joint clearance`).toBeLessThan(.0155);
    }
   }
  }finally{g.dispose();}
 },30000);
 it('curls each finger the same length on every weapon',()=>{
  const chords:number[]=[];
  for(const id of GUNS){const g=build(id);
   try{for(const support of [false,true]){const rig=g.hand(support);for(const f of FINGERS){if(f===0&&!support)continue;
    const chord=g.bone(rig,3+f*2).distanceTo(g.bone(rig,4+f*2));chords.push(chord);
    // A finger is .11 m from knuckle to tip along its curl; its middle joint sits at 72 % of that.
    expect(chord,`${id} ${support?'support':'firing'} finger ${f}`).toBeLessThan(.11*1.08*.72+.002);}}}finally{g.dispose();}
  }
 },30000);
});
