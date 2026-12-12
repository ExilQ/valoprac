import {describe,expect,it} from 'vitest';
import {gunInsideFiringGlove} from './helpers/gloveContact';

// 13.06: the Operator's trigger point was inside its swept-back blade, so the blade
// ran 4.7 mm into the index fingertip and the pad nudge (M15) found no clear spot.
// The point now sits on the blade's rear face, where the pad rests on it.
describe('13.06 Operator index pad',()=>{
 it('the trigger blade stays out of the index fingertip',()=>{
  const r=gunInsideFiringGlove('operator',part=>part.name==='trigger',.0015);
  expect(r.deep,`worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
 },120000);
});
