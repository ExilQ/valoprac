import {describe,expect,it} from 'vitest';
import {Group,SkinnedMesh,Vector3,type BufferGeometry} from 'three';
import {ALL_GUNS,isArsenal} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {ARM_RADIAL_SEGMENTS,ARM_RING_SUBDIVISION} from '../engine/rendering/ViewmodelArms';

// Audit M55. The palm runs up the grip to its centre and turns 70-84 degrees there toward the knuckle line. Lofted
// straight through that point, its 84 mm wide rings folded back through each other at the turn: 610-780 mm2 of
// inside-out faces on every firing palm and 290-770 mm2 on every support palm, seen as a ragged bright band and
// shards on the palm's outline (the support palm shows under the handguard in the first-person view). The palm now
// follows a curve through the turn.
/** Area (mm2) of the palm loft's faces with a vertex normal turned more than 90 degrees from the face. The palm is
 * each glove's third loft, after the sleeve and the cuff (six authored rings each). */
function foldedPalm(geometry:BufferGeometry){
 const rings=5*ARM_RING_SUBDIVISION+1,first=2*rings*ARM_RADIAL_SEGMENTS,last=3*rings*ARM_RADIAL_SEGMENTS;
 const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),index=geometry.index!;
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),face=new Vector3(),edge=new Vector3(),vertex=new Vector3();let area=0,faces=0;
 for(let k=0;k<index.count;k+=3){const ids=[0,1,2].map(j=>index.getX(k+j));if(ids.some(i=>i<first||i>=last))continue;faces++;
  a.fromBufferAttribute(position,ids[0]);b.fromBufferAttribute(position,ids[1]);c.fromBufferAttribute(position,ids[2]);
  face.crossVectors(edge.subVectors(b,a),vertex.subVectors(c,a));const size=face.length()/2;if(size<1e-12)continue;face.normalize();
  if(ids.some(id=>vertex.fromBufferAttribute(normal,id).dot(face)< -.05))area+=size;}
 return {area:area*1e6,faces};}
const PALM_MAX_MM2=60;

describe('M55: the palm turns toward the knuckles without folding',()=>{
 for(const id of ALL_GUNS)it(`${id}: both palms fold under ${PALM_MAX_MM2} mm2`,()=>{
  const g=new Group();g.add((isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id,x=>x,m=>m)).root);
  const gloves:SkinnedMesh[]=[];g.traverse(o=>{if(o instanceof SkinnedMesh)gloves.push(o);});expect(gloves.length).toBe(2);
  for(const glove of gloves){const {area,faces}=foldedPalm(glove.geometry);expect(faces).toBeGreaterThan(400);expect(area,glove.name).toBeLessThan(PALM_MAX_MM2);}
 });
});
