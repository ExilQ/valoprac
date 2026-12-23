import type {BufferGeometry,Matrix4,Ray as ThreeRay,Vector3} from 'three';
import type {HitZone} from '../types';
import {FIELD_CHARACTER_GEOMETRY,type CharacterGeometryVersion} from './characterProfile';
import {characterPartSourceGeometry,type CharacterHitRegion} from '../rendering/CharacterGeometry';
import {Ray} from '../../../packages/vwe-physics/src/math/ray';
import {buildTriangleHitMesh,intersectTriangleHitMesh,type TriangleHitMesh} from '../../../packages/vwe-physics/src/characters/hitMesh';

/** VWE 6.5: the hit mesh and its tree are VWE-physics; this keeps the drawn
 * geometry it was built from beside it. */
export interface CharacterShape extends TriangleHitMesh<HitZone> {geometry:BufferGeometry;}
const SHAPES=new Map<CharacterGeometryVersion,CharacterShape[]>(),ray=new Ray();

/** Static normalized-space hierarchy shared by every bot instance. Only posed
 * part matrices vary at runtime; no triangle geometry is copied per shot. */
export function characterPartShape(index:number,version:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY):CharacterShape {
 return SHAPES.get(version)?.[index]??buildCharacterPartShape(index,version);
}
function buildCharacterPartShape(index:number,version:CharacterGeometryVersion):CharacterShape {
 const shapes=SHAPES.get(version)??[];
 const geometry=characterPartSourceGeometry(index,version),position=geometry.getAttribute('position');
 // The mesh reads the position array directly, so it must be plain xyz floats.
 if('isInterleavedBufferAttribute' in position||position.itemSize!==3||position.normalized)
  throw new Error('character part positions must be a plain xyz attribute');
 const mesh=buildTriangleHitMesh<HitZone>({positions:position.array,indices:geometry.index?.array??null,
  regions:geometry.userData.hitRegions as CharacterHitRegion[]});
 SHAPES.set(version,shapes);
 return shapes[index]=Object.assign(mesh,{geometry});
}

/** Centre and half size of each part's hit mesh in its normalized space: [cx,cy,cz,hx,hy,hz]. */
const BOUNDS=new Map<CharacterGeometryVersion,Float64Array[]>();
function partBounds(index:number,version:CharacterGeometryVersion):Float64Array{
 let list=BOUNDS.get(version);if(!list)BOUNDS.set(version,list=[]);if(list[index])return list[index];
 const p=characterPartShape(index,version).geometry.getAttribute('position'),lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<p.count;i++)for(let k=0;k<3;k++){const x=p.getComponent(i,k);lo[k]=Math.min(lo[k],x);hi[k]=Math.max(hi[k],x);}
 return list[index]=Float64Array.from([0,1,2,3,4,5],k=>k<3?(lo[k]+hi[k])/2:(hi[k-3]-lo[k-3])/2);
}
/** Slack on the bounding sphere (m), far above the rounding of the full test. */
const BOUND_SLACK=1e-4;
/** True when the ray's line passes clear of the sphere round part `index` posed by `model` (scaled by `size`
 * when given). Only ever skips a part intersectCharacterPart would miss; the full test inverts a matrix. */
export function missesCharacterPart(cast:ThreeRay,model:Matrix4,size:Vector3|null,index:number,version:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY):boolean{
 const b=partBounds(index,version),e=model.elements,o=cast.origin,d=cast.direction,sx=size?size.x:1,sy=size?size.y:1,sz=size?size.z:1;
 const cx=b[0]*sx,cy=b[1]*sy,cz=b[2]*sz;
 const x=e[0]*cx+e[4]*cy+e[8]*cz+e[12]-o.x,y=e[1]*cx+e[5]*cy+e[9]*cz+e[13]-o.y,z=e[2]*cx+e[6]*cy+e[10]*cz+e[14]-o.z;
 const r=Math.sqrt(e[0]*e[0]+e[1]*e[1]+e[2]*e[2])*Math.abs(b[3]*sx)+Math.sqrt(e[4]*e[4]+e[5]*e[5]+e[6]*e[6])*Math.abs(b[4]*sy)
  +Math.sqrt(e[8]*e[8]+e[9]*e[9]+e[10]*e[10])*Math.abs(b[5]*sz)+BOUND_SLACK;
 // Distance from the line, by the cross product; a degenerate ray compares false and takes the full test.
 const ux=y*d.z-z*d.y,uy=z*d.x-x*d.z,uz=x*d.y-y*d.x;
 return ux*ux+uy*uy+uz*uz>r*r*(d.x*d.x+d.y*d.y+d.z*d.z);
}

/** Front-face surface casting matches Three.js' default FrontSide materials,
 * including the authored head outline, gloves, neckline and clothing details. */
export function intersectCharacterPart(cast:ThreeRay,index:number,out:Vector3,version:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY){
 ray.set(cast.origin,cast.direction);
 return intersectTriangleHitMesh(characterPartShape(index,version),ray,out);
}
