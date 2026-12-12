import {describe,expect,it} from 'vitest';
import {gunInsideFiringGlove} from './helpers/gloveContact';

// 13.06: under a deep receiver (Odin) or a high stock (rifleA, Judge) the web of
// the firing hand met the receiver's corner and the stock 3-4 mm deep. These hands
// now sit 5-8 mm lower on the grip (GripSpec.drop).
describe('13.06 web of the firing hand',()=>{
 for(const id of ['rifleA','odin','judge'])
  it(`${id}: receiver and stock stay out of the firing hand`,()=>{
   const r=gunInsideFiringGlove(id,()=>true,.002);
   expect(r.deep,`${id} worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});
