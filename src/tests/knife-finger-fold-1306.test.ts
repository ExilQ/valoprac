import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {KNIFE_SKIN_IDS} from '../config/weapons';
import {createKnifeView} from '../engine/rendering/KnifeView';

// Audit M58. A knife finger follows the handle's outermost surface near each of its points. On the karambit the
// side scales enter that window within one 2.2 mm step, so the middle, ring and little finger rose 3.3 mm at once
// and turned 75-81 degrees: their 8-10 mm tubes folded inside out (143-240 mm2 each), seen as stepped, broken
// fingers in close views. The tanto's liner edge did the same at 41-44 degrees (14-56 mm2). The resting
// distance now climbs onto such a step gradually (FINGER_RAMP), raised only, so the fingers stay off the handle.
const FINGER_RING=12;
/** Area (mm2) of faces with a vertex normal turned more than 90 degrees from the face. */
function folded(position:T.BufferAttribute,normal:T.BufferAttribute,index:T.BufferAttribute){
 const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),face=new T.Vector3(),edge=new T.Vector3(),vertex=new T.Vector3();let area=0;
 for(let k=0;k<index.count;k+=3){const ids=[0,1,2].map(j=>index.getX(k+j));
  a.fromBufferAttribute(position,ids[0]);b.fromBufferAttribute(position,ids[1]);c.fromBufferAttribute(position,ids[2]);
  face.crossVectors(edge.subVectors(b,a),vertex.subVectors(c,a));const size=face.length()/2;if(size<1e-12)continue;face.normalize();
  if(ids.some(id=>vertex.fromBufferAttribute(normal,id).dot(face)< -.05))area+=size;}
 return area*1e6;
}
/** The sharpest turn (degrees) between neighbouring points of a finger's path. */
function sharpest(path:T.Vector3[]){let worst=0;
 for(let i=1;i<path.length-1;i++)worst=Math.max(worst,path[i].clone().sub(path[i-1]).angleTo(path[i+1].clone().sub(path[i])));
 return worst*180/Math.PI;}

describe('M58: knife fingers climb the handle without folding',()=>{
 for(const skin of KNIFE_SKIN_IDS)it(`${skin}: every finger, closed and opening for the draw spin`,()=>{
  const view=createKnifeView(g=>g,m=>m,undefined,skin),hand=view.root.getObjectByName(`knife hand ${skin}`)!;
  const fingers:T.Mesh[]=[];hand.traverse(o=>{if(o instanceof T.Mesh&&o.name.startsWith('knife finger'))fingers.push(o);});
  expect(fingers.length).toBe(4);
  for(const finger of fingers){const g=finger.geometry,label=`${skin} ${finger.name}`;
   expect(g.getAttribute('position').count%FINGER_RING).toBe(0);
   // The karambit's index finger curls through the ring with no handle under it: 26 mm2 at its knuckle, as before.
   const limit=skin==='karambit'&&finger.name.endsWith('0')?30:5;
   expect(folded(g.getAttribute('position') as T.BufferAttribute,g.getAttribute('normal') as T.BufferAttribute,g.index!),`${label} folded`).toBeLessThan(limit);
   const stages=g.morphAttributes.position??[];
   stages.forEach((p,s)=>expect(folded(p as T.BufferAttribute,g.morphAttributes.normal![s] as T.BufferAttribute,g.index!),`${label} stage ${s}`).toBeLessThan(limit));
   // 41-81 degrees before on the tanto and karambit; at most 23 after.
   expect(sharpest(finger.userData.path),`${label} sharpest turn`).toBeLessThan(26);}
 },60000);
});
