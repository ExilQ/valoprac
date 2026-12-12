import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.10 audit M46 (guard, no defect). A glove's wrist bends between the forearm (elbow to wrist bone) and the hand
// (wrist to the middle knuckles). Measured on all 20 guns at rest, through the reload and through the pump, bolt and
// lever actions: at most 27° in all (sheriff support hand at the end of the reload), flexion or extension at most
// 25° and ulnar deviation at most 25° (operator bolt), radial deviation at most 10°. A human wrist reaches about
// 70-80° of flexion and extension, 30-35° ulnar and 20° radial deviation; the guard keeps every pose well inside.
const OWN=['rifleA','rifleB','operator','sheriff'];
const IDS=[...OWN,'classic','shorty','frenzy','ghost','bandit','stinger','spectre','bucky','judge','bulldog','guardian','warden','marshal','outlaw','ares','odin'];
const D=180/Math.PI;
type View={root:T.Object3D;animate?:(...a:number[])=>void;animateAction?:(phase:number)=>void;animateBolt?:(phase:number)=>void};
/** Flexion (about the knuckle line) and deviation (toward the little finger is positive) of each glove's wrist, degrees. */
function wrists(id:string,reload:number,action:number){
 const v=(OWN.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m) as unknown as View;
 v.animateAction?.(action);v.animateBolt?.(action);v.animate?.(0,0,reload,0,0);v.root.updateMatrixWorld(true);
 const out:{hand:string;flex:number;dev:number}[]=[];
 v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh))return;
  // Bones: 0 elbow, 1 wrist, 2 palm, then two per finger from 3 (index, middle, ring, little, thumb).
  const b=o.skeleton.bones.map(x=>x.getWorldPosition(new T.Vector3()));
  const fore=b[1].clone().sub(b[0]).normalize(),hand=b[5].clone().add(b[7]).multiplyScalar(.5).sub(b[1]).normalize();
  const radial=b[3].clone().sub(b[9]).normalize(),normal=new T.Vector3().crossVectors(hand,radial).normalize(),across=new T.Vector3().crossVectors(normal,hand);
  // The forearm seen from the hand: leaning to the thumb side means the hand is bent toward the little finger.
  out.push({hand:o.name.startsWith('support')?'support':'firing',flex:Math.atan2(fore.dot(normal),fore.dot(hand))*D,dev:Math.atan2(fore.dot(across),fore.dot(hand))*D});});
 return out;
}
describe('viewmodel wrist bend stays in a human range (audit M46)',()=>{
 it('at rest, through the reload and through the actions',()=>{
  let poses=0,most=0;
  for(const id of IDS)for(const reload of [0,.25,.5,.75,1])for(const action of ['operator','bucky','judge','marshal','outlaw'].includes(id)?[0,.2,.35,.5,.65,.8,1]:[0]){
   const w=wrists(id,reload,action);expect(w.length,id).toBe(2);
   for(const {hand,flex,dev} of w){const k=`${id} ${hand} reload ${reload} action ${action}: flex ${flex.toFixed(0)} dev ${dev.toFixed(0)}`;poses++;
    expect(Math.abs(flex),k).toBeLessThan(45);expect(dev,k).toBeLessThan(30);expect(dev,k).toBeGreaterThan(-18);most=Math.max(most,Math.hypot(flex,dev));}}
  expect(poses).toBeGreaterThan(250);expect(most).toBeGreaterThan(20);
 },120000);
});
