import {describe,expect,it} from 'vitest';
import {gunInsideFiringGlove} from './helpers/gloveContact';

// 13.06: the firing palm sat at a fixed distance from the grip axis, so the side
// panels and back edge of flat grips came 7-11 mm through the back of the hand.
// Points on the gun's surface (grip parts, not the trigger the index rests on)
// may now be inside the firing glove only at contact depth.
describe('13.06 firing palm seat',()=>{
 for(const id of ['rifleA','rifleB','guardian','classic','sheriff'])
  it(`${id}: grip parts stay out of the back of the firing hand`,()=>{
   const r=gunInsideFiringGlove(id,part=>!/trigger/i.test(part.name),.004);
   expect(r.deep,`${id} worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});
