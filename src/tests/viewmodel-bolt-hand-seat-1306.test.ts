import {describe,expect,it} from 'vitest';
import {gunInsideGlove} from './helpers/gloveContact';

// 13.06: the bolt rifle's firing hand kept the old fixed palm distance (M14 skipped
// the hand that works the bolt), so the thumbhole grip's side ran 7.9 mm through
// the back of the hand. The palm is now seated and the knob target follows the
// seat. As the hand leaves the grip, the fingers open sooner, so the middle finger
// no longer curls up into the grip at the start of the bolt stroke.
describe('13.06 bolt hand on the grip',()=>{
 for(const a of [0,.03,.04,.05])
  it(`marshal at bolt stroke ${a}: the gun stays out of the firing hand`,()=>{
   const r=gunInsideGlove('marshal',()=>true,.0015,false,a);
   expect(r.deep,`worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});
