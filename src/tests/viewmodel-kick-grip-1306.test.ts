import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.10 audit M48. On every shot the firing wrist flexed 2° against the gun (kick × 0.035 rad), on top of the whole
// viewmodel's own kick. The hand turned about the wrist while the gun did not: the index pad slid 5.1-6.3 mm down and
// 2.4-3.9 mm toward the muzzle on the trigger (against the trigger press, M47), and fingers went up to 2.8 mm deeper
// into the gun (Stinger and Bucky 0.6 -> 2.8 mm, Operator 0.4 -> 2.3 mm, Sheriff thumb 0.7 -> 2.5 mm) while other hands
// lifted off their grips. The hands now hold the gun through the kick: every glove vertex stays where it rests.
const OWN=['rifleA','rifleB','operator','sheriff'];
const IDS=[...OWN,'classic','shorty','frenzy','ghost','bandit','stinger','spectre','bucky','judge','bulldog','guardian','warden','marshal','outlaw','ares','odin'];
type View={root:T.Group;animate:(...a:number[])=>void;animateTrigger?:(amount:number)=>void};
/** Every glove vertex (both hands) in the gun's frame for a kick and a trigger press. */
function gloves(v:View,kick:number,press:number){
 v.animateTrigger?.(press);v.animate(0,0,0,kick,0);v.root.updateMatrixWorld(true);const out:T.Vector3[]=[];
 v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh))return;const n=o.geometry.attributes.position.count;
  for(let i=0;i<n;i++)out.push(o.getVertexPosition(i,new T.Vector3()).applyMatrix4(o.matrixWorld));});
 return out;
}
describe('the hands hold the gun through the kick (audit M48)',()=>{
 it('keeps every glove vertex where it rests at full kick, with and without the trigger pressed',()=>{
  for(const id of IDS){const v=(OWN.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m) as unknown as View;
   for(const press of [0,1]){const rest=gloves(v,0,press),kicked=gloves(v,1,press);
    expect(kicked.length,id).toBe(rest.length);expect(rest.length,id).toBeGreaterThan(1000);
    let most=0;for(let i=0;i<rest.length;i++)most=Math.max(most,rest[i].distanceTo(kicked[i]));
    expect(most,`${id} press ${press}: a glove vertex moved ${(most*1000).toFixed(2)} mm against the gun`).toBeLessThan(1e-6);}}
 },120000);
});
