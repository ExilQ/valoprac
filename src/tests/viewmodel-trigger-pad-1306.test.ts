import {describe,expect,it} from 'vitest';
import {gunInsideFiringGlove} from './helpers/gloveContact';

// 13.06: the index fingertip was centred on the trigger point, so the trigger
// blade ran 4-5 mm into the fingertip. The pad now rests on the blade's front face.
describe('13.06 index pad on the trigger',()=>{
 for(const id of ['rifleB','sheriff','classic','spectre','bulldog','outlaw'])
  it(`${id}: the trigger blade stays out of the index fingertip`,()=>{
   const r=gunInsideFiringGlove(id,part=>part.name==='curved trigger',.002);
   expect(r.deep,`${id} worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});
