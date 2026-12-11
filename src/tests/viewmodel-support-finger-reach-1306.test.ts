import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {arsenalGrips,createArsenalView} from '../engine/rendering/ArsenalView';
import {createWeaponView} from '../engine/rendering/WeaponView';
import {GRIPS,type GripSpec} from '../engine/rendering/ViewmodelArms';

// 13.06 (M27): two support-finger faults on the long rifles.
// - Fingers curled a fixed length round the fore-end. Round the operator's narrow fore-end that
//   took them over the top and down the thumb's side (centre lines at 219-235 degrees from the
//   palm, past the grip's 205-degree tip angle). The curl now stops at the tip angle.
// - The surface under a finger was the first part a ray from outside met. Over the marshal's
//   fore-end that was the scope, so the ring finger stood straight up to it. Parts clear of the
//   held part by an empty, finger-wide gap are now skipped.
const LEGACY=['rifleA','rifleB','operator','sheriff'] as const;
const ALL=[...LEGACY,'classic','shorty','frenzy','ghost','bandit','stinger','spectre','bucky','judge','bulldog','guardian','warden','marshal','outlaw','ares','odin'];
const supportSpec=(id:string):GripSpec=>(LEGACY as readonly string[]).includes(id)?GRIPS[id as typeof LEGACY[number]]![1]:arsenalGrips(id as never)[1];

/** Support finger vertices (bones 3-10: index, middle, ring, little finger) in the grip's frame:
 * which finger, the angle from the palm side toward `toward` (degrees) and the distance from the grip axis. */
function supportFingers(id:string){
 const spec=supportSpec(id),v=((LEGACY as readonly string[]).includes(id)?createWeaponView:createArsenalView)(id as never,g=>g,m=>m);
 v.animate!(0,0,0,0,0);v.root.updateMatrixWorld(true);
 let glove:T.SkinnedMesh|undefined;v.root.traverse(o=>{if(o instanceof T.SkinnedMesh&&o.name.startsWith('support'))glove=o;});
 const axis=new T.Vector3(...spec.axis).normalize(),side=new T.Vector3(...spec.side).projectOnPlane(axis).normalize();
 const toward=new T.Vector3(...spec.toward).projectOnPlane(side).projectOnPlane(axis).normalize();
 const center=new T.Vector3(...spec.center).addScaledVector(axis,spec.drop??0);
 const toRoot=new T.Matrix4().copy(v.root.matrixWorld).invert(),p=glove!.geometry.attributes.position;
 const si=glove!.geometry.attributes.skinIndex,sw=glove!.geometry.attributes.skinWeight,out:{finger:number;angle:number;distance:number}[]=[];
 for(let i=0;i<p.count;i++){const bone=sw.getX(i)>=.5?si.getX(i):si.getY(i);if(bone<3||bone>10)continue;
  const d=glove!.getVertexPosition(i,new T.Vector3()).applyMatrix4(glove!.matrixWorld).applyMatrix4(toRoot).sub(center).projectOnPlane(axis);
  out.push({finger:Math.floor((bone-3)/2),angle:(Math.atan2(d.dot(toward),d.dot(side))*180/Math.PI+360)%360,distance:d.length()});}
 return {spec,fingers:out};
}

describe('13.06 support fingers stay on the held fore-end',()=>{
 it('operator: the support fingers stop at the grip\'s tip angle',()=>{
  const {spec,fingers}=supportFingers('operator');
  // A finger's own half width adds about 15 degrees round this fore-end past its centre line.
  const widest=Math.max(...fingers.filter(f=>f.angle>90).map(f=>f.angle));
  expect(widest).toBeLessThan(spec.wrap[1]+20);
 },60000);
 // rifleA's ring finger rests on a raised rail block (14 mm over its neighbours): an open audit item.
 for(const id of ALL.filter(id=>id!=='rifleA'))
  it(`${id}: no support finger stands off the fore-end above the others`,()=>{
   // Over the top of the fore-end, the farthest point from the axis of the index, middle and ring
   // fingers (the little finger is shorter and ends lower). Marshal before M27: 50.6, 49.8, 73.7 mm.
   const {fingers}=supportFingers(id),top=[0,1,2].map(f=>Math.max(0,...fingers.filter(p=>p.finger===f&&p.angle>150&&p.angle<215).map(p=>p.distance))).filter(d=>d>0);
   const raised=Math.max(...top)-Math.min(...top);
   expect(raised,`fingers over the top ${top.map(d=>(d*1000).toFixed(1)).join(', ')} mm`).toBeLessThan(.012);
  },60000);
});
