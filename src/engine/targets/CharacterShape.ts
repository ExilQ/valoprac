import type {BufferGeometry,Matrix4,Ray as ThreeRay,Vector3} from 'three';
import type {HitZone} from '../types';
import {FIELD_CHARACTER_GEOMETRY,type CharacterGeometryVersion} from './characterProfile';
import {characterPartSourceGeometry,type CharacterHitRegion} from '../rendering/CharacterGeometry';
import {Ray} from '../../../packages/vwe-physics/src/math/ray';
import {buildTriangleHitMesh,intersectTriangleHitMesh,type TriangleHitMesh} from '../../../packages/vwe-physics/src/characters/hitMesh';
import {hitMeshBounds,missesPosedPart} from '../../../packages/vwe-physics/src/characters/posedCharacter';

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

/** The hit meshes of one character shape, part by part. */
const MESHES=new Map<CharacterGeometryVersion,CharacterShape[]>();
export function characterMeshes(count:number,version:CharacterGeometryVersion):readonly CharacterShape[]{
 const known=MESHES.get(version);if(known&&known.length===count)return known;
 const list=Array.from({length:count},(_,i)=>characterPartShape(i,version));MESHES.set(version,list);return list;
}
/** True when the ray's line passes clear of the sphere round part `index` posed by `model` (scaled by `size` when given). */
export const missesCharacterPart=(cast:ThreeRay,model:Matrix4,size:Vector3|null,index:number,version:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY)=>
 missesPosedPart(cast,model,size,hitMeshBounds(characterPartShape(index,version)));

/** Front-face surface casting matches Three.js' default FrontSide materials,
 * including the authored head outline, gloves, neckline and clothing details. */
export function intersectCharacterPart(cast:ThreeRay,index:number,out:Vector3,version:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY){
 ray.set(cast.origin,cast.direction);
 return intersectTriangleHitMesh(characterPartShape(index,version),ray,out);
}
