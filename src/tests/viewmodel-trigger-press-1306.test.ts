import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {TRIGGER_HOLD,TRIGGER_RELEASE,triggerPress} from '../config/draw';

// 13.10 audit M47. A shot left the trigger blade and the index finger still on all 20 guns. Now the blade turns
// back on its top pin (4 mm at the pad's contact point) and the index pad follows it: the finger bends at its middle
// joint, which gives way outward and down the grip, away from the receiver over the finger. Measured: the blade
// moves 3.0-4.6 mm rearward at the pad, the pad's clearance to the blade changes by at most 0.6 mm, and the
// deepest finger point in the gun is 2.0 mm pressed (1.5 mm at rest; no gun more than 1.1 mm deeper than at rest).
const OWN=['rifleA','rifleB','operator','sheriff'];
const IDS=[...OWN,'classic','shorty','frenzy','ghost','bandit','stinger','spectre','bucky','judge','bulldog','guardian','warden','marshal','outlaw','ares','odin'];
const RAYS=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
type View={root:T.Group;muzzle:T.Object3D;animate:(...a:number[])=>void;animateTrigger?:(amount:number)=>void;animateAction?:(amount:number)=>void};
const view=(id:string)=>(OWN.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m) as unknown as View;
const triangles=(m:T.Mesh)=>{const g=m.geometry,p=g.attributes.position,ix=g.index,out:T.Triangle[]=[];
 for(let i=0;i<(ix?ix.count:p.count);i+=3){const c=[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld));out.push(new T.Triangle(c[0],c[1],c[2]));}
 return out;};
const nearest=(q:T.Vector3,tris:T.Triangle[])=>{let d=Infinity;const c=new T.Vector3();for(const t of tris){t.closestPointToPoint(q,c);d=Math.min(d,c.distanceTo(q));}return d;};
/** Pose the gun with the trigger at `amount`; index-finger vertices (bones 3 and 4), the blade and the gun's parts. */
function pose(v:View,amount:number,action=0){
 v.animateAction?.(action);v.animateTrigger?.(amount);v.animate(0,0,0,0,0);v.root.updateMatrixWorld(true);
 let blade:T.Mesh|undefined,arm:T.SkinnedMesh|undefined;const parts:T.Mesh[]=[];
 v.root.traverse(o=>{if(o.name==='curved trigger'||o.name==='trigger')blade=o as T.Mesh;
  if(o instanceof T.SkinnedMesh){if(!o.name.startsWith('support'))arm=o;}else if((o as T.Mesh).isMesh&&o!==v.muzzle)parts.push(o as T.Mesh);});
 const skin=arm!.geometry.attributes.skinIndex,weight=arm!.geometry.attributes.skinWeight,index:T.Vector3[]=[],pad:T.Vector3[]=[];
 for(let i=0;i<skin.count;i++){const a=skin.getX(i),b=skin.getY(i);if(a!==3&&a!==4&&b!==4)continue;
  const q=arm!.getVertexPosition(i,new T.Vector3()).applyMatrix4(arm!.matrixWorld);index.push(q);if(a===4&&weight.getX(i)>.5)pad.push(q);}
 return {blade:blade!,parts,index,pad,joint:arm!.skeleton.bones[4].getWorldPosition(new T.Vector3())};
}
/** Deepest index-finger point inside a gun part (metres), by ray parity and the nearest face of the parts hit. */
function deepest(p:ReturnType<typeof pose>){
 for(const m of p.parts)for(const mat of ([] as T.Material[]).concat(m.material))mat.side=T.DoubleSide;
 const ray=new T.Raycaster();let deep=0;
 for(const q of p.index){let votes=0;const hit=new Set<T.Mesh>();
  for(const d of RAYS){ray.set(q,d);const hits=ray.intersectObjects(p.parts,false),count=new Map<T.Object3D,number>();
   for(const h of hits)count.set(h.object,(count.get(h.object)??0)+1);
   const odd=[...count].filter(([,n])=>n%2===1).map(([o])=>o as T.Mesh);if(odd.length){votes++;for(const o of odd)hit.add(o);}}
  if(votes>=2)deep=Math.max(deep,Math.min(...[...hit].map(m=>nearest(q,triangles(m)))));}
 return deep;
}
describe('the trigger and the index finger move on a shot (audit M47)',()=>{
 it('holds the trigger for a single shot and through an automatic burst, then lets it forward',()=>{
  expect(triggerPress(-1,9.75,true)).toBe(0);expect(triggerPress(0,9.75,true)).toBe(1);
  // A spray keeps it back: the next round is due before the hold ends.
  expect(triggerPress(1/9.75,9.75,true)).toBe(1);expect(triggerPress(1/16,16,true)).toBe(1);
  // A single shot lets it forward well inside a semi-automatic interval.
  expect(triggerPress(TRIGGER_HOLD,6.75,false)).toBe(1);
  expect(triggerPress(TRIGGER_HOLD+TRIGGER_RELEASE/2,6.75,false)).toBeCloseTo(.5,5);
  expect(triggerPress(TRIGGER_HOLD+TRIGGER_RELEASE,6.75,false)).toBe(0);expect(TRIGGER_HOLD+TRIGGER_RELEASE).toBeLessThan(1/6.75);
  expect(triggerPress(.6,.6,false)).toBe(0);
  // The renderer drives it from the time since the shot.
  expect(readFileSync('src/engine/rendering/RangeRenderer.ts','utf8')).toContain('v.animateTrigger?.(triggerPress(s.time-w.lastShot,');
 });
 it('turns the blade back and carries the index pad with it on every gun',()=>{
  let worst=0,restWorst=0;
  for(const id of IDS){const v=view(id);expect(typeof v.animateTrigger,id).toBe('function');
   const rest=pose(v,0),restBlade=triangles(rest.blade),restClear=Math.min(...rest.pad.map(q=>nearest(q,restBlade))),restDeep=deepest(rest);
   const contact=restBlade.map(t=>t.getMidpoint(new T.Vector3())).reduce((a,b)=>a.distanceTo(rest.joint)<b.distanceTo(rest.joint)?a:b);
   const at=restBlade.findIndex(t=>t.getMidpoint(new T.Vector3()).equals(contact));
   const pressed=pose(v,1),blade=triangles(pressed.blade),move=blade[at].getMidpoint(new T.Vector3()).sub(contact);
   expect(move.z,`${id} blade travel`).toBeGreaterThan(.0028);expect(move.z,`${id} blade travel`).toBeLessThan(.005);
   const padMove=pressed.pad.reduce((a,b)=>a.add(b),new T.Vector3()).sub(rest.pad.reduce((a,b)=>a.add(b),new T.Vector3())).divideScalar(rest.pad.length);
   expect(padMove.z,`${id} pad travel`).toBeGreaterThan(.003);
   const clear=Math.min(...pressed.pad.map(q=>nearest(q,blade)));
   expect(Math.abs(clear-restClear),`${id} pad on the blade`).toBeLessThan(.0008);
   const deep=deepest(pressed);
   expect(deep,`${id} pressed finger in the gun`).toBeLessThan(.0025);expect(deep-restDeep,`${id} deeper than at rest`).toBeLessThan(.0013);
   worst=Math.max(worst,deep);restWorst=Math.max(restWorst,restDeep);
   // Let go: the blade and the finger come back to rest exactly.
   const back=pose(v,0);expect(back.joint.distanceTo(rest.joint),id).toBeLessThan(1e-9);
   expect(triangles(back.blade)[at].getMidpoint(new T.Vector3()).distanceTo(contact),id).toBeLessThan(1e-9);}
  expect(worst).toBeGreaterThan(restWorst*.9);
 },120000);
 it('lets the finger off the trigger while the hand works an action',()=>{
  // The pump hand is the support hand; the Marshal's bolt is worked by the firing hand.
  const v=view('marshal'),rest=pose(v,0,.5),held=pose(v,1,.5);
  expect(held.joint.distanceTo(rest.joint)).toBeLessThan(1e-9);
 });
});
