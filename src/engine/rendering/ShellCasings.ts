import {CylinderGeometry,LatheGeometry,Vector2,type BufferGeometry,type Mesh,type Vector3} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {ALL_WEAPONS} from '../../config/weapons';
import {surfaceHeight,type Obstacle} from '../collision/environment';
import type {Vec3,WeaponId} from '../types';

/**
 * 13.52 ejected casings, appearance only. A casing was a plain six-sided rod that fell through the floor. It now has the
 * shape of its round (straight pistol case, necked rifle case, shotgun hull with a brass base), and it lands: one or two
 * bounces, then it lies still until it disappears.
 */
export type CasingKind='pistol'|'rifle'|'shotgun';
export const SHELL_LIFE=1.6;
/** Length and radius (m), a little over life size as the old rod was. */
const SIZE:Record<CasingKind,readonly [number,number]>={pistol:[.024,.0062],rifle:[.042,.0064],shotgun:[.05,.0105]};
export function casingKind(weapon:WeaponId):CasingKind{
  const profile=ALL_WEAPONS[weapon as keyof typeof ALL_WEAPONS];
  return profile?.pellets?'shotgun':weapon==='sheriff'||profile?.category==='sidearm'||profile?.category==='smg'?'pistol':'rifle';
}
/** Group 0 is the wall (the plastic hull of a shotgun round), group 1 the base. */
export function casingGeometry(kind:CasingKind):BufferGeometry{
  const [length,r]=SIZE[kind],half=length/2,at=(radius:number,y:number)=>new Vector2(radius*r,y*half);
  const neck=kind==='rifle'?[at(.97,.42),at(.62,.62),at(.62,1),at(.5,1),at(.5,.6)]:[at(.94,1),at(.8,1),at(.8,.2)];
  const wall=new LatheGeometry([at(.98,kind==='shotgun'?-.6:-.84),...neck],10);
  // The groove in front of the rim is what makes it read as a casing.
  const base=kind==='shotgun'?new CylinderGeometry(r*1.03,r*1.12,length*.2,10).translate(0,-half*.8,0)
    :new LatheGeometry([at(0,-1),at(1,-1),at(1,-.94),at(.8,-.92),at(.8,-.87),at(.98,-.84)],10);
  const merged=mergeGeometries([wall,base],true);wall.dispose();base.dispose();
  if(!merged)throw Error('Casing parts do not match');
  return merged;
}
/** Seconds from the gun to the ground, about: where the casing is by then decides which floor it lands on. */
const FLIGHT=.65;
/** Height of the ground a casing thrown from `from` lands on. Fixed when it is thrown, so the player's jump does not move it. */
export function casingFloor(obstacles:readonly Obstacle[],from:Vec3,velocity:Vec3){
  const x=from.x+velocity.x*FLIGHT,z=from.z+velocity.z*FLIGHT;let floor=0;
  for(const o of obstacles){const {min,max}=o.box;if(x<min.x||x>max.x||z<min.z||z>max.z||min.y>from.y)continue;
    const top=surfaceHeight(o,x,z);if(top<from.y)floor=Math.max(floor,top);}
  return floor;
}
/** Moves a casing by `dt` seconds over a floor at height `floor`. */
export function stepShell(shell:{mesh:Mesh;velocity:Vector3},floor:number,dt:number){
  if(dt<=0)return;
  const {mesh,velocity}=shell,rest=floor+.008;
  // Lying still.
  if(velocity.lengthSq()===0)return;
  const above=mesh.position.y>=rest;
  velocity.y-=9.8*dt;mesh.position.addScaledVector(velocity,dt);
  if(above&&mesh.position.y<rest&&velocity.y<0){
    mesh.position.y=rest;
    if(velocity.y>-.75){velocity.set(0,0,0);mesh.rotation.set(0,mesh.rotation.y,Math.PI/2);return;}
    velocity.set(velocity.x*.55,-velocity.y*.32,velocity.z*.55);
  }
  mesh.rotation.x+=dt*14;mesh.rotation.z+=dt*9;
}
