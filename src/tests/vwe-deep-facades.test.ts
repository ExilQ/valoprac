import {describe,it,expect} from 'vitest';
import * as T from 'three';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {levelFor} from '../engine/tactical/levels';
import {buildCourseKit,FACADE_DEPTH,HEAD_REACH,type KitMaterials} from '../engine/rendering/CourseKit';
import {wallRelief} from '../engine/rendering/ArchitecturalBox';
import type {Obstacle} from '../engine/collision/environment';

/** Kit pieces of one course as world boxes. */
function pieces(map:string){
  const level=levelFor(map)!,boxes:T.Box3[]=[],material=new T.MeshBasicMaterial();
  const materials=new Proxy({},{get:()=>material}) as KitMaterials;
  buildCourseKit(level.obstacles,level.architecture!,level.bounds,{materials,detail:()=>{},
    mesh:(g,m,x,y,z)=>{g.computeBoundingBox();boxes.push(g.boundingBox!.clone().translate(new T.Vector3(x,y,z)));g.dispose();return new T.Mesh();}});
  return {level,boxes};
}
/** Pieces up to 5 cm (handles, frames, alcove lamps) predate 8.1. How far a facade piece (under 0.5 m deep) stands out of a building face it touches, or 0. */
function standOut(b:T.Box3,o:Obstacle){
  const m=o.box;if(b.min.y<-1e-3||b.max.y>m.max.y+1e-3)return 0;
  const overX=b.max.x>m.min.x&&b.min.x<m.max.x,overZ=b.max.z>m.min.z&&b.min.z<m.max.z;
  if(overZ&&Math.abs(b.min.x-m.max.x)<2e-3)return b.max.x-m.max.x;
  if(overZ&&Math.abs(b.max.x-m.min.x)<2e-3)return m.min.x-b.min.x;
  if(overX&&Math.abs(b.min.z-m.max.z)<2e-3)return b.max.z-m.max.z;
  if(overX&&Math.abs(b.max.z-m.min.z)<2e-3)return m.min.z-b.min.z;
  return 0;
}
function facadeOut(b:T.Box3,o:Obstacle){const out=standOut(b,o);return out<.5?out:0;
}

describe('VWE 8.1 deep facades',()=>{
  it('stands windows, sills and cornices out only where no head can reach them',()=>{
    const problems:string[]=[];
    for(const course of TACTICAL_COURSES){
      const {level,boxes}=pieces(course.id),masses=level.obstacles.filter(o=>o.art?.type==='mass');let deep=0;
      for(const b of boxes){
        const out=Math.max(0,...masses.map(o=>facadeOut(b,o)));if(out<=.055)continue;deep++;
        if(out>Math.max(...Object.values(FACADE_DEPTH))+.041)problems.push(`${course.id}: ${out.toFixed(2)} m out`);
        if(b.min.y<HEAD_REACH)problems.push(`${course.id}: ${out.toFixed(2)} m out at ${b.min.y.toFixed(2)} m`);
        // No surface a player stands on (a solid's top within 0.6 m) sits less than HEAD_REACH under it.
        for(const o of level.obstacles){
          const t=o.box.max.y;if(t>=b.max.y-1e-3||b.min.y-t>=HEAD_REACH-1e-3)continue;
          if(o.box.max.x>=b.min.x-.6&&o.box.min.x<=b.max.x+.6&&o.box.max.z>=b.min.z-.6&&o.box.min.z<=b.max.z+.6)
            problems.push(`${course.id}: piece at ${b.min.y.toFixed(2)} m over a surface at ${t.toFixed(2)} m`);
        }
      }
      // Every course gets real depth on its buildings.
      if(deep<=40)problems.push(`${course.id}: only ${deep} deep pieces`);
    }
    expect(problems.slice(0,8)).toEqual([]);
  },60_000);
  it('closes every wall relief slab except its back, with faces turned outward',()=>{
    const g=wallRelief(1,.5,.2,.03),p=g.getAttribute('position'),n=g.getAttribute('normal'),idx=g.getIndex()!;
    const key=(i:number)=>[p.getX(i),p.getY(i),p.getZ(i)].map(v=>v.toFixed(4)).join(),edges=new Map<string,number>();let outward=0;
    for(let i=0;i<idx.count;i+=3){
      const v=[0,1,2].map(k=>idx.getX(i+k)),[a,b,c]=v.map(j=>new T.Vector3().fromBufferAttribute(p,j));
      const face=b.clone().sub(a).cross(c.clone().sub(a)).normalize(),normal=new T.Vector3().fromBufferAttribute(n,v[0]);
      const mid=a.clone().add(b).add(c).divideScalar(3).sub(new T.Vector3(0,0,.05));
      if(face.dot(normal)>.99&&mid.dot(normal)>0)outward++;
      for(let k=0;k<3;k++){const e=[key(v[k]),key(v[(k+1)%3])].sort().join('|');edges.set(e,(edges.get(e)??0)+1);}
    }
    expect(outward).toBe(idx.count/3);
    // Open edges lie only on the back (z = 0), where the slab meets the wall.
    const open=[...edges].filter(([,count])=>count===1).map(([e])=>e.split('|').map(v=>+v.split(',')[2]));
    expect(open.every(([z0,z1])=>z0===0&&z1===0)).toBe(true);
  });
});
