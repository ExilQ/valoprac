import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';

// 13.10 audit M45 (guard, no defect). Fingers are lofted tubes. Side by side they should touch
// (a gap reads as splayed fingers) without sinking into each other, the thumb should stay clear
// of the fingers of its own hand, and on two-handed pistols the support fingers should rest on
// the firing fingers, not pass through them. Measured on all 20 guns at rest: neighbours overlap
// 0.8-1.1 mm (finger radius about 10 mm; the pistols' cupping ring and little fingers part by 0.2 mm), thumbs
// stay 11 mm or more clear of the index and middle finger, and support fingers press at most 2.6 mm into the
// firing hand (sheriff). M55: read from the first finger ring; read in blocks of 12 from vertex 0, half rings were
// mixed (0.6-2.4 mm and 3.1 mm) until the palm's ring count changed. M56: a firing finger stops short of its thumb.
const OWN=['rifleA','rifleB','operator','sheriff'];
const IDS=[...OWN,'classic','shorty','frenzy','ghost','bandit','stinger','spectre','bucky','judge','bulldog','guardian','warden','marshal','outlaw','ares','odin'];
type Ring={c:T.Vector3;r:number};
/** Ring centres and radii of each finger (index, middle, ring, little, thumb) of every glove. */
function hands(id:string){
 const v=(OWN.includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);v.animate?.(0,0,0,0,0);v.root.updateMatrixWorld(true);
 const out:Record<string,Ring[][]>={};
 v.root.traverse(o=>{if(!(o instanceof T.SkinnedMesh))return;const p=o.geometry.attributes.position,si=o.geometry.attributes.skinIndex,rings:Ring[][]=[[],[],[],[],[]];
  // Each finger is lofted as rings of 12 vertices bound to its two bones (3+2f and 4+2f). The rings start at the
  // first finger vertex (M55: counted from vertex 0, the stride only lined up with the rings by chance).
  let start=0;while(start<p.count&&(si.getX(start)<3||si.getX(start)>12))start++;
  for(let i=start;i+12<=p.count;i+=12){const b=si.getX(i);if(b<3||b>12)continue;let same=true;for(let k=1;k<12;k++)if(si.getX(i+k)!==b)same=false;if(!same)continue;
   const vs=[...Array(12)].map((_,k)=>o.getVertexPosition(i+k,new T.Vector3()).applyMatrix4(o.matrixWorld)),c=vs.reduce((a,x)=>a.add(x),new T.Vector3()).multiplyScalar(1/12);
   rings[Math.floor((b-3)/2)].push({c,r:vs.reduce((a,x)=>a+x.distanceTo(c),0)/12});}
  out[o.name.startsWith('support')?'support':'firing']=rings;});
 return out;
}
/** Deepest overlap (m) of finger a's rings (from ring `from`) with finger b's tube; negative is a gap. */
function overlap(a:Ring[],b:Ring[],from=2,fromB=2){const seg=new T.Line3(),q=new T.Vector3();let worst=-Infinity;
 for(let i=from;i<a.length;i++){if(a[i].r<.006)continue;
  for(let j=fromB;j<b.length-1;j++){const rb=(b[j].r+b[j+1].r)/2;if(rb<.006)continue;seg.set(b[j].c,b[j+1].c);seg.closestPointToPoint(a[i].c,true,q);
   worst=Math.max(worst,a[i].r+rb-a[i].c.distanceTo(q));}}
 return worst;}
describe('viewmodel fingers against each other (audit M45)',()=>{
 it('neighbouring fingers touch without sinking in, and the thumb clears its own fingers',()=>{
  for(const id of IDS)for(const [hand,f] of Object.entries(hands(id))){
   // The firing index lies on the trigger, apart from the middle finger.
   for(const [a,b] of hand==='firing'?[[1,2],[2,3]]:[[0,1],[1,2],[2,3]]){const o=overlap(f[a],f[b]),k=`${id} ${hand} ${a}-${b} ${(o*1000).toFixed(1)}mm`;
    expect(o,k).toBeGreaterThan(-.0005);expect(o,k).toBeLessThan(.003);}
   for(const b of [0,1]){const o=overlap(f[4],f[b],2,0);expect(o,`${id} ${hand} thumb-${b}`).toBeLessThan(-.005);}
  }
 },120000);
 it('two-handed pistols: support fingers rest on the firing fingers without passing through',()=>{
  let pistols=0;
  for(const id of IDS){const h=hands(id),s=h.support,d=h.firing;if(!s||!d)continue;
   // Only where the hands meet (the rifles' support hand is on the fore-end, far away).
   let worst=-Infinity;for(let a=0;a<5;a++)for(let b=0;b<5;b++)worst=Math.max(worst,overlap(s[a],d[b],1,1));
   if(worst<-.05)continue;pistols++;
   expect(worst,`${id} ${(worst*1000).toFixed(1)}mm`).toBeGreaterThan(0);expect(worst,`${id} ${(worst*1000).toFixed(1)}mm`).toBeLessThan(.004);}
  expect(pistols).toBeGreaterThanOrEqual(5);
 },120000);
});
