import {describe,expect,it} from 'vitest';
import {gunInsideGlove} from './helpers/gloveContact';

// 13.06: the support palm sat at a fixed distance from the fore-end axis, so fore-end
// rails and edges came 4-9 mm into the hand, and the folded bipod of the light
// machine guns ran 13 mm through the support palm and fingers. The support palm is
// now seated on the fore-end and the bipod folds forward under the shroud.
describe('13.06 support palm seat',()=>{
 for(const id of ['odin','ares','rifleA','operator','judge','bulldog','guardian'])
  it(`${id}: fore-end parts stay out of the support hand`,()=>{
   const r=gunInsideGlove(id,()=>true,.002,true);
   expect(r.deep,`${id} worst ${(r.worst*1000).toFixed(1)} mm`).toBe(0);
  },120000);
});
