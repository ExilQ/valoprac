import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createKnifeView} from '../engine/rendering/KnifeView';

// 13.06: every lofted tube of the first-person arms, gloves, fingers and knife hand
// was wound inward. The renderer culled the near wall of each tube and drew the far
// wall from inside, so gun parts inside a hand's near wall showed through it as
// slabs and specks, and creases read as flat plates. Looking at each posed hand mesh
// from six sides, the first surface a ray meets must face the ray.
const DIRECTIONS=[[0,1,0],[0,-1,0],[1,0,0],[-1,0,0],[0,0,1],[0,0,-1]].map(d=>new T.Vector3(...d));
// 25 x 25 rays met a small glove only ~100 times, so one ray on an overlapping fingertip
// read as 1 %; 49 x 49 keeps a single stray hit well under the bound.
const GRID=24;
function backFacingShare(o:T.Mesh){
 const p=o.geometry.attributes.position,a=new Float32Array(p.count*3),w=new T.Vector3();
 for(let i=0;i<p.count;i++){(o instanceof T.SkinnedMesh?o.getVertexPosition(i,w):w.fromBufferAttribute(p,i)).applyMatrix4(o.matrixWorld);a.set([w.x,w.y,w.z],i*3);}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(a,3));if(o.geometry.index)g.setIndex(o.geometry.index);g.computeBoundingBox();
 const mesh=new T.Mesh(g,new T.MeshBasicMaterial({side:T.DoubleSide})),box=g.boundingBox!,c=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()).length();
 const ray=new T.Raycaster();let hits=0,back=0;
 for(const d of DIRECTIONS){const u=new T.Vector3().crossVectors(d,Math.abs(d.y)<.9?new T.Vector3(0,1,0):new T.Vector3(1,0,0)).normalize(),v=new T.Vector3().crossVectors(d,u);
  for(let i=-GRID;i<=GRID;i++)for(let j=-GRID;j<=GRID;j++){ray.set(c.clone().addScaledVector(d,-size).addScaledVector(u,i*size/(2*GRID)).addScaledVector(v,j*size/(2*GRID)),d);
   const h=ray.intersectObject(mesh,false)[0];if(!h)continue;hits++;if(h.face!.normal.dot(d)>0)back++;}}
 return back/hits;
}

describe('13.06 hand meshes face outward',()=>{
 for(const id of ['rifleA','operator','sheriff','classic','stinger','odin','marshal'])
  it(`${id}: both gloves`,()=>{
   const v=(['rifleA','rifleB','operator','sheriff'].includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
   v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
   const gloves:T.SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof T.SkinnedMesh)gloves.push(o);});
   expect(gloves.length).toBe(2);
   for(const glove of gloves)expect(backFacingShare(glove),glove.name).toBeLessThan(.01);
  },60000);
 it('knife hand: palm and fingers',()=>{
  const v=createKnifeView(g=>g,m=>m);v.root.updateMatrixWorld(true);
  const hand:T.Mesh[]=[];v.root.traverse(o=>{if(o instanceof T.Mesh&&/knife (palm|finger)/.test(o.name))hand.push(o);});
  expect(hand.length).toBeGreaterThan(4);
  for(const o of hand)expect(backFacingShare(o),o.name).toBeLessThan(.01);
 },60000);
});
