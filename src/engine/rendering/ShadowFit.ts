import * as THREE from 'three';

/**
 * 12.63 sun-shadow frustum fitted in light space.
 *
 * The sun's orthographic shadow camera used a square of ±0.64 × the larger map
 * side (fixed numbers on the range). Projected into the light's view, that
 * square was 2–13% too small on tactical, complex, long, wallbang, the drill
 * maps and the duel arena, so shadows vanished near the map edges, and it
 * wasted texels on the other maps. Fitting the camera to the eight corners of
 * the box holding every caster and receiver covers the whole arena with a
 * rectangle (no square padding) of about the same texel size.
 */
export interface ShadowFit {left:number;right:number;top:number;bottom:number;near:number;far:number}

// A Camera, not a plain Object3D: Camera.lookAt points -Z at the target (as the
// shadow camera does); Object3D.lookAt points +Z at it, which mirrors x and z.
const corner=new THREE.Vector3(),view=new THREE.Matrix4(),eye=new THREE.OrthographicCamera();

/** Light-space bounds of `box` for a directional light at `position` aimed at `target`. */
export function fitDirectionalShadow(position:THREE.Vector3,target:THREE.Vector3,box:THREE.Box3,pad=.75):ShadowFit{
  // Same view the shadow camera uses (LightShadow.updateMatrices: lookAt target, world up).
  eye.position.copy(position);eye.up.set(0,1,0);eye.lookAt(target);eye.updateMatrixWorld(true);
  view.copy(eye.matrixWorld).invert();
  let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
  for(let i=0;i<8;i++){
    corner.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).applyMatrix4(view);
    minX=Math.min(minX,corner.x);maxX=Math.max(maxX,corner.x);
    minY=Math.min(minY,corner.y);maxY=Math.max(maxY,corner.y);
    minZ=Math.min(minZ,corner.z);maxZ=Math.max(maxZ,corner.z);
  }
  // The camera looks down -Z: near/far are distances along that axis.
  return {left:minX-pad,right:maxX+pad,bottom:minY-pad,top:maxY+pad,near:Math.max(.1,-maxZ-pad),far:-minZ+pad};
}

/** Applies a fit to a shadow camera; returns the world-space size of one shadow texel (metres). */
export function applyShadowFit(camera:THREE.OrthographicCamera,fit:ShadowFit,mapSize:number){
  camera.left=fit.left;camera.right=fit.right;camera.top=fit.top;camera.bottom=fit.bottom;camera.near=fit.near;camera.far=fit.far;
  camera.updateProjectionMatrix();
  return Math.max(fit.right-fit.left,fit.top-fit.bottom)/Math.max(1,mapSize);
}

/**
 * The box that must be covered: the floor area plus every collision box, made
 * as tall as the tallest static mesh standing over that area (overhead beams
 * on the range cast shadows without being collision boxes).
 */
export function shadowCoverage(floor:readonly number[]|null,obstacles:readonly {box:THREE.Box3}[],statics:Iterable<THREE.Object3D>,limit=400){
  const box=new THREE.Box3();
  if(floor&&floor.length>=4)box.expandByPoint(corner.set(floor[0],0,floor[1])).expandByPoint(corner.set(floor[0]+floor[2],0,floor[1]+floor[3]));
  for(const o of obstacles)if(o.box.max.x-o.box.min.x<limit&&o.box.max.z-o.box.min.z<limit)box.union(o.box);
  if(box.isEmpty())return box;
  const footprint=box.clone(),part=new THREE.Box3();
  for(const object of statics){
    part.setFromObject(object);
    if(part.isEmpty()||part.max.x-part.min.x>limit||part.max.z-part.min.z>limit)continue;
    if(part.max.x<footprint.min.x||part.min.x>footprint.max.x||part.max.z<footprint.min.z||part.min.z>footprint.max.z)continue;
    box.max.y=Math.max(box.max.y,Math.min(part.max.y,40));box.min.y=Math.min(box.min.y,Math.max(part.min.y,-2));
  }
  return box;
}
