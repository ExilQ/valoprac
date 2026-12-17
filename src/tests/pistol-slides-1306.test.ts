import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';

// 13.13 audit M80: the three slide pistols were built from one slide and frame with different lengths, so side by
// side they read as one gun with a muzzle part added (side outlines 80-83 % alike). The suppressed pistol now has a
// deep round-over on its slide and a bare dust cover, and the compensated one a vented rib and lightening windows.
// The grips, sights, ejection port and muzzle are unchanged, so the hand contacts stay as they were.
const TOP=.056;
/** Vertices of the gun (no gloves, no sights) in the viewmodel root's frame. */
function points(id:'classic'|'ghost'|'bandit'){
 const v=createArsenalView(id as never,g=>g,m=>m);v.root.position.set(0,0,0);v.root.rotation.set(0,0,0);v.root.updateMatrixWorld(true);
 const out:T.Vector3[]=[];
 v.root.traverse(o=>{if(!(o instanceof T.Mesh)||o instanceof T.SkinnedMesh)return;for(let p=o.parent;p;p=p.parent)if(p.name==='sights')return;
  const pos=o.geometry.attributes.position;for(let i=0;i<pos.count;i++)out.push(new T.Vector3().fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld));});
 return out;
}
const SLIDE={classic:[-.13,.078,.026],ghost:[-.145,.078,.025],bandit:[-.16,.082,.028]} as const;
function measure(id:'classic'|'ghost'|'bandit'){
 const [front,back,width]=SLIDE[id],p=points(id),half=p.filter(q=>q.z>front+.015&&q.z<(front+back)/2-.02);
 // The slide's flat top on its front face (the slide is a prism: its corners lie on the two end faces).
 const flat=Math.max(...p.filter(q=>Math.abs(q.z-front)<1e-4&&Math.abs(q.y-TOP)<1e-4).map(q=>Math.abs(q.x)))*2;
 // Anything standing on the slide ahead of the ejection port (a rib), above the top.
 const above=Math.max(...half.filter(q=>Math.abs(q.x)<.004).map(q=>q.y))-TOP;
 // Points standing off the slide's sides behind the front serrations (lightening windows stand proud).
 const side=half.filter(q=>q.z>front+.032&&Math.abs(q.x)>width/2+.0004&&q.y>.04&&q.y<.05).length;
 // The accessory rail under the dust cover, ahead of the trigger guard (its front reaches z -0.032).
 const rail=p.filter(q=>q.y<-.0195&&q.z<-.035&&q.z>front).length;
 return {flat,above,side,rail};
}
describe('M80 the three slide pistols have their own slides and frames',()=>{
 it('the service pistol keeps its flat-topped slide and rail; the suppressed one is rounded and bare; the compensated one has a rib',()=>{
  const c=measure('classic'),g=measure('ghost'),b=measure('bandit');
  expect(c.flat).toBeGreaterThan(.012);expect(c.above).toBeLessThan(.0006);expect(c.rail).toBeGreaterThan(0);expect(c.side).toBe(0);
  expect(g.flat).toBeLessThan(.0055);expect(g.rail).toBe(0);expect(g.above).toBeLessThan(.0006);
  expect(b.above).toBeGreaterThan(.0025);expect(b.side).toBeGreaterThan(0);expect(b.rail).toBeGreaterThan(0);
 });
});
