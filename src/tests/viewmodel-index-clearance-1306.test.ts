import {describe,expect,it} from 'vitest';
import {fingerInsideGun} from './helpers/gloveContact';

// 13.06: the trigger finger's straight first joint ran from the knuckle up to the
// trigger point and rode 2-4 mm into the receiver's underside (rifleA, Odin). Its
// middle joint now drops down the grip until the top of the finger is clear, and on
// the deepest receiver the trigger point sits lower on the blade.
describe('13.06 trigger finger under the receiver',()=>{
 for(const id of ['rifleA','odin','ares','judge','bulldog','guardian','rifleB'])
  it(`${id}: the index finger's first segments stay out of the gun`,()=>{
   const r=fingerInsideGun(id,[3,4],.0015);
   expect(r.deep,`${id} worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});
