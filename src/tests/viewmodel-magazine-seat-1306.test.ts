import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {poseMagazine,RELOAD_MAGAZINE_DROP} from '../engine/rendering/viewmodel';
import {ARSENAL_IDS} from '../config/arsenal';
import type {WeaponId} from '../engine/types';

// 13.06: the renderer set every magazine to y = -0.06 each frame. Arsenal guns
// seat theirs at the receiver's bottom, so in play the Stinger magazine hung
// 24 mm below its well and pistol baseplates 6 cm below the grip.
const GUNS:Exclude<WeaponId,'knife'>[]=['rifleA','rifleB','sheriff','operator',...ARSENAL_IDS];
const DIRECTIONS=[new T.Vector3(.31,.88,.36),new T.Vector3(-.8,.1,.55),new T.Vector3(.2,-.4,-.9)].map(d=>d.normalize());
const build=(id:Exclude<WeaponId,'knife'>)=>(ARSENAL_IDS as readonly string[]).includes(id)?createArsenalView(id as never,g=>g,m=>m):createWeaponView(id,g=>g,m=>m);

/** Shortest distance from the magazine's vertices to the rest of the gun (0 when
 * a vertex sits inside a part, as a magazine's top does in its well). */
function gap(root:T.Object3D,magazine:T.Object3D){
 root.updateMatrixWorld(true);
 const inMagazine=new Set<T.Object3D>();magazine.traverse(o=>inMagazine.add(o));
 const own:T.Vector3[]=[],body:T.Triangle[]=[],parts:T.Mesh[]=[];
 root.traverseVisible(o=>{const m=o as T.Mesh;if(!m.isMesh||o instanceof T.SkinnedMesh)return;
  const p=m.geometry.attributes.position as T.BufferAttribute,ix=m.geometry.index,n=ix?ix.count:p.count;
  if(inMagazine.has(o)){for(let i=0;i<p.count;i++)own.push(new T.Vector3().fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld));return;}
  parts.push(m);
  for(let i=0;i<n;i+=3)body.push(new T.Triangle(...[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(p,ix?ix.getX(i+k):i+k).applyMatrix4(m.matrixWorld)) as [T.Vector3,T.Vector3,T.Vector3]));});
 if(!own.length)return 0;
 for(const m of parts)for(const material of ([] as T.Material[]).concat(m.material))material.side=T.DoubleSide;
 const ray=new T.Raycaster();
 for(const v of own)for(const m of parts){let odd=0;for(const d of DIRECTIONS){ray.set(v,d);if(ray.intersectObject(m,false).length%2===1)odd++;}if(odd>=2)return 0;}
 const c=new T.Vector3();let best=Infinity;
 for(const v of own)for(const t of body){t.closestPointToPoint(v,c);best=Math.min(best,c.distanceTo(v));if(best===0)return 0;}
 return best;
}

describe('13.06 magazines stay seated in play',()=>{
 it('the renderer drops the magazine from its built height',()=>{
  const source=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  // 13.11: through poseMagazine, which also rocks an AK magazine about its front lip.
  // 13.22: plus the inspect's magazine check, which is 0 outside an inspect.
  expect(source).toContain('poseMagazine(v.magazine,rf.magazine+ins.magazine,rf.magazineTilt+ins.magazineTilt,rf.magazineZ,');
  expect(source).not.toMatch(/magazine\.position\.y=-0\.06/);
 });
 for(const id of GUNS)it(`${id}: magazine touches the gun at rest and drops on reload`,()=>{
  const v=build(id);const rest=v.magazine.position.y,restZ=v.magazine.position.z,lip=[.02,-.05] as const;
  // The renderer's per-frame update, at rest and twice (the rest pose must not drift).
  for(let i=0;i<2;i++)poseMagazine(v.magazine,0,0,0,lip);
  expect(v.magazine.position.y).toBeCloseTo(rest,12);expect(v.magazine.position.z).toBeCloseTo(restZ,12);
  expect(gap(v.root,v.magazine),`${id} magazine gap`).toBeLessThan(.0025);
  poseMagazine(v.magazine,RELOAD_MAGAZINE_DROP,0,0,lip);
  expect(v.magazine.position.y).toBeCloseTo(rest-RELOAD_MAGAZINE_DROP,6);
 });
});
