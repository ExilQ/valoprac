import {describe,it,expect} from 'vitest';
import {Box3,BufferGeometry,Material,Mesh,SkinnedMesh,Vector3} from 'three';
import {ARSENAL_IDS} from '../config/arsenal';
import {arsenalAds,arsenalSightLine,createArsenalView,isScopedArsenal} from '../engine/rendering/ArsenalView';
import {poseViewmodel} from '../engine/rendering/viewmodel';

const PISTOLS=['classic','shorty','frenzy','ghost','bandit'];
const build=(id:typeof ARSENAL_IDS[number])=>{const geometries=new Set<BufferGeometry>(),materials=new Set<Material>();return {v:createArsenalView(id,g=>{geometries.add(g);return g;},
  m=>{materials.add(m);return m;}),geometries,materials};};

describe('13.01 arsenal design depth',()=>{
 it('builds every weapon from managed, finite geometry within the draw-call budget',()=>{
  for(const id of ARSENAL_IDS){
   const {v,geometries,materials}=build(id);
   let draws=0,skins=0,triangles=0;
   v.root.traverse(o=>{if(!(o instanceof Mesh))return;expect(geometries.has(o.geometry)).toBe(true);
     for(const m of Array.isArray(o.material)?o.material:[o.material])expect(materials.has(m)).toBe(true);
       expect(o.geometry.getAttribute('position').array.every(Number.isFinite),`${id} ${o.name}`).toBe(true);if(o instanceof SkinnedMesh)skins++;else{draws++;
         triangles+=(o.geometry.index?.count??o.geometry.getAttribute('position').count)/3;}});
   expect(skins,id).toBe(2);expect(draws,id).toBeLessThanOrEqual(24);expect(triangles,id).toBeLessThan(14000);
   expect(v.root.getObjectByName('receiver'),id).toBeTruthy();
   v.dispose?.();
  }
 },20000); // Builds all 16 arsenal models; allow for shared build hosts.
 it('puts the iron and ring sight lines on the camera axis when aiming',()=>{
  for(const id of ARSENAL_IDS){
   if(PISTOLS.includes(id))continue;
   const {v}=build(id);v.root.updateMatrixWorld(true);
   const box=new Box3().setFromObject(v.sights),line=arsenalSightLine(id);
   // The sight hardware reaches the sight line but never towers far above it.
   expect(box.max.y,id).toBeGreaterThan(line-.002);expect(box.max.y,id).toBeLessThan(line+.045);
   expect(arsenalAds(id).y).toBeCloseTo(-line,6);
   const out={position:new Vector3(),rotation:new Vector3()};
   poseViewmodel(id,1,0,0,0,0,0,0,0,{position:{set:(x,y,z)=>out.position.set(x,y,z)},rotation:{set:(x,y,z)=>out.rotation.set(x,y,z)}});
   expect(out.position.x).toBeCloseTo(0,6);expect(out.position.y+line).toBeCloseTo(0,6);
   if(!isScopedArsenal(id))expect(line,id).toBeLessThan(.11);
   v.dispose?.();
  }
 });
 it('tells actions apart by their functional parts',()=>{
  const size=(id:typeof ARSENAL_IDS[number],name:string)=>{const {v}=build(id);const o=v.root.getObjectByName(name) as Mesh;o.geometry.computeBoundingBox();
    const s=o.geometry.boundingBox!.getSize(new Vector3());v.dispose?.();return s;};
  // Break-open sawn-off: a short steel action behind two side-by-side barrels.
  expect(size('shorty','receiver').x).toBeGreaterThan(.045);
  // Slides are narrower than the hand and shorter than a forearm.
  for(const id of ['classic','ghost','frenzy','bandit'] as const){const s=size(id,'receiver');expect(s.x,id).toBeLessThan(.03);expect(s.z,id).toBeLessThan(.26);}
  // The pump is its own part, ready to animate; the bolt gun carries a scope.
  const {v}=build('bucky');expect(v.root.getObjectByName('pump')).toBeTruthy();v.dispose?.();
  expect(isScopedArsenal('marshal')&&isScopedArsenal('outlaw')).toBe(true);
 });
});
