import {describe,it,expect} from 'vitest';
import {createHash} from 'node:crypto';
import {Vector3} from 'three';
import {characterPartSourceGeometry} from '../engine/rendering/CharacterGeometry';
import {FIELD_GEOMETRY_VERSIONS} from '../engine/targets/characterProfile';

// Audit M54: panel walls meeting at a sharp corner (the lapel tips turn 150 degrees) shared their vertices, so a
// narrow wall's averaged normal pointed back into it: 2.9 % of the torso (lapels and strap ends) and patches on the
// head, arm and boot were lit from behind. Sharp corners now split the wall vertices; triangles are unchanged.
const RIM=-.05;
function lightsFromBehindShare(index:number,version:typeof FIELD_GEOMETRY_VERSIONS[number]){
 const g=characterPartSourceGeometry(index,version),pos=g.getAttribute('position'),normal=g.getAttribute('normal'),idx=g.index!.array;
 const a=new Vector3(),b=new Vector3(),c=new Vector3(),face=new Vector3(),n=new Vector3();let total=0,bad=0;
 for(let t=0;t<idx.length;t+=3){
  a.fromBufferAttribute(pos,idx[t]);b.fromBufferAttribute(pos,idx[t+1]);c.fromBufferAttribute(pos,idx[t+2]);
  face.copy(b).sub(a).cross(c.sub(a));const area=face.length()/2;if(area<1e-12)continue;face.normalize();total+=area;
  if([0,1,2].some(k=>n.fromBufferAttribute(normal,idx[t+k]).dot(face)<RIM))bad+=area;}
 return bad/total;
}

describe('M54: body panels are not lit from behind',()=>{
 for(const version of FIELD_GEOMETRY_VERSIONS)it(version,()=>{
  for(let part=0;part<11;part++)expect(lightsFromBehindShare(part,version),`part ${part}`).toBeLessThan(.0005);
  // The torso (lapels, strap, plates) is clean.
  expect(lightsFromBehindShare(1,version)).toBe(0);
 });
 it('keeps every triangle, colour and hit region',()=>{
  // Positions, colours and hit regions of every field body, in draw order. Update this when the body is changed on
  // purpose (a new body version); a normals-only change must leave it alone.
  const hash=createHash('sha256');let triangles=0;
  for(const version of FIELD_GEOMETRY_VERSIONS)for(let part=0;part<11;part++){
   const g=characterPartSourceGeometry(part,version),pos=g.getAttribute('position'),color=g.getAttribute('color'),idx=g.index!.array;
   for(const i of idx)hash.update(`${pos.getX(i)},${pos.getY(i)},${pos.getZ(i)},${color.getX(i)},${color.getY(i)},${color.getZ(i)};`);
   triangles+=idx.length/3;hash.update(JSON.stringify(g.userData.hitRegions));}
  // C35 added field-agent-11 (the field-agent-10 body; only the reaction timing differs): one more body in the list.
  // Without it the hash is d4a9d80b..., as before.
  expect(triangles).toBe(30446);
  expect(hash.digest('hex')).toBe('9c72035b7b064da89250e33c2b9377299385bd3055a917166275355d2e7ce420');
 });
});
