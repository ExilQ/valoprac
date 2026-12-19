import {describe,expect,it} from 'vitest';
import {FLOOR_TILE,floorSegments} from '../engine/rendering/RangeRenderer';

describe('VWE 7.8 floor slab tiles',()=>{
 it('splits each edge into tiles of at most FLOOR_TILE metres',()=>{
  for(const length of [24,40,45.5,65.1,110.3])expect(length/floorSegments(length)).toBeLessThanOrEqual(FLOOR_TILE);
 });
 it('always uses an odd count, so no vertex lies under the floor centre (arena capture point)',()=>{
  for(const length of [1,4,8,24,40,45.5,48,65.1,110.3]){
   const n=floorSegments(length);expect(n%2).toBe(1);
   for(let i=0;i<=n;i++)expect(Math.abs(-length/2+i*length/n)).toBeGreaterThan(1e-6);
  }
 });
});
