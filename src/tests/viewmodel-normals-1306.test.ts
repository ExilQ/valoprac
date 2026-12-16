import {describe,expect,it} from 'vitest';
import {Group,Mesh,SkinnedMesh,Vector3,type BufferGeometry,type Object3D} from 'three';
import {ALL_GUNS,isArsenal,KNIFE_SKIN_IDS} from '../config/weapons';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {createKnifeView} from '../engine/rendering/KnifeView';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';

// Audit M53 (guard). A vertex normal turned away from its own face lights that face from behind: dark where it
// should be lit, bright in shadow. The guns, knives and third-person guns have none. The gloves have a small band
// where the palm loft turns toward the knuckle line (palmAt): its rings there cut back through the ring
// before them (faces up to 1,040 mm2 per hand, behind the gun in the first-person view). M55 bent the palm through
// the turn (palm-turn-1306); M56 unfolded the finger bases (finger-base-1306) except on the two-handed pistols, where the
// cupping hand covers them (up to 251 mm2). The rest is the trigger pad's hook and the support palm's knuckle end.
/** Area (m2) of faces with a vertex normal more than `limit` (cosine) away from the face. */
function lightsFromBehind(geometry:BufferGeometry,limit:number){
 const position=geometry.getAttribute('position'),normal=geometry.getAttribute('normal'),index=geometry.index;if(!normal)return 0;
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),face=new Vector3(),vertex=new Vector3(),edge=new Vector3();let area=0;
 for(let k=0;k<(index?index.count:position.count);k+=3){const ids=[0,1,2].map(j=>index?index.getX(k+j):k+j);
  a.fromBufferAttribute(position,ids[0]);b.fromBufferAttribute(position,ids[1]);c.fromBufferAttribute(position,ids[2]);
  face.crossVectors(edge.subVectors(b,a),vertex.subVectors(c,a));const size=face.length()/2;if(size<1e-12)continue;face.normalize();
  if(ids.some(id=>vertex.fromBufferAttribute(normal,id).dot(face)<limit))area+=size;}
 return area;}
function parts(root:Object3D){const rigid:Mesh[]=[],gloves:Mesh[]=[];
 root.traverse(o=>{if(!(o instanceof Mesh))return;(o instanceof SkinnedMesh||/^knife (finger|palm|thumb)/.test(o.name)?gloves:rigid).push(o);});return {rigid,gloves};}
const gun=(id:(typeof ALL_GUNS)[number])=>{const g=new Group();g.add((isArsenal(id)?createArsenalView(id,x=>x,m=>m):createWeaponView(id,x=>x,m=>m)).root);return g;};
// Cap rims meet their caps at right angles, so a normal just past 90 degrees (cosine -0.05) is not a defect.
const RIM=-.05,GLOVE_MAX_MM2=260;

describe('M53: shading normals face out of their faces',()=>{
 for(const id of ALL_GUNS)it(`${id}: no gun part is lit from behind; the gloves stay under ${GLOVE_MAX_MM2} mm2`,()=>{
  const {rigid,gloves}=parts(gun(id));expect(gloves.length).toBe(2);
  for(const m of rigid)expect(lightsFromBehind(m.geometry,RIM)*1e6,m.name||m.parent?.name).toBe(0);
  for(const m of gloves)expect(lightsFromBehind(m.geometry,RIM)*1e6,m.name).toBeLessThan(GLOVE_MAX_MM2);});
 for(const skin of KNIFE_SKIN_IDS)it(`knife ${skin}: the knife is not lit from behind`,()=>{
  for(const m of parts(createKnifeView(x=>x,m=>m,undefined,skin).root).rigid)expect(lightsFromBehind(m.geometry,RIM)*1e6,m.name).toBe(0);});
 for(const id of ['rifleA','rifleB','operator','sheriff'] as const)it(`third-person ${id} is not lit from behind`,()=>{
  expect(lightsFromBehind(defenderWeaponGeometry(id),RIM)).toBe(0);});
});
