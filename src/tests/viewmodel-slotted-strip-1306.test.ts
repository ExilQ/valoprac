import {describe,expect,it} from 'vitest';
import {gunInsideGlove} from './helpers/gloveContact';

// 13.06: the strip under the front of the slotted handguard ran from 1 to 7 cm behind the
// fore-end's front. On the Stinger's 10 cm fore-end that is under the whole seated support
// palm, and its lower face stood 4.2 mm inside the hand. The strip now ends ahead of the palm,
// and is left out where too little of it would remain (the Guardian keeps its full strip).
describe('13.06 slotted handguard strip and the support palm',()=>{
 it('stinger: no fore-end part reaches 3.5 mm into the support hand',()=>{
  const r=gunInsideGlove('stinger',()=>true,.0035,true);
  expect(r.deep,`worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
 },120000);
});
