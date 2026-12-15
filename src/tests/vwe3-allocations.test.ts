import {describe,expect,it} from 'vitest';
import {Ray,Vector3} from 'three';
import {hypot} from '../engine/math/portable';
import {characterPartShape,intersectCharacterPart} from '../engine/targets/CharacterShape';

// VWE 3: allocation-free hot paths must keep exactly the old results.
describe('VWE 3 allocation work',()=>{
  it('portable hypot handles every argument count like Math.hypot',()=>{
    const cases:number[][]=[[],[3],[-3],[3,4],[1e-3,2,7],[1,2,3,4],[NaN,Infinity],[Infinity,NaN],[0,-0],[1e308,1e308],[5e-324,5e-324,5e-324]];
    for(const values of cases)expect(Object.is(hypot(...values),Math.hypot(...values)),values.join(',')).toBe(true);
    expect(hypot(undefined as never,1)).toBeNaN();expect(hypot('3' as never,'4' as never)).toBe(5);
  });
  it('the cached part shape is the one built first, and casts agree run after run',()=>{
    const shape=characterPartShape(2);expect(characterPartShape(2)).toBe(shape);
    const centre=shape.bounds.getCenter(new Vector3()),out=new Vector3(),ray=new Ray();
    const results:string[]=[];
    for(let pass=0;pass<2;pass++)for(let i=0;i<200;i++){
      ray.origin.set(centre.x+Math.sin(i)*.08,centre.y+Math.cos(i*1.3)*.08,centre.z+3);ray.direction.set(0,0,-1);
      const hit=intersectCharacterPart(ray,2,out);results.push(hit?`${hit.triangle}:${hit.distance}:${out.toArray()}`:'miss');
    }
    expect(results.slice(0,200)).toEqual(results.slice(200));
    expect(results.filter(r=>r!=='miss').length).toBeGreaterThan(50);
  });
});
