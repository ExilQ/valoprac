import {describe,expect,it} from 'vitest';
import * as T from 'three';
import {FINGERTIP_DOME,ringFrames} from '../engine/rendering/ViewmodelArms';
import {createArsenalView} from '../engine/rendering/ArsenalView';

/** 13.06 finger shape: tubes do not twist where a finger turns vertical, and
 * fingertips end in a rounded pad instead of a flat full-radius cap. */
const angle=(a:T.Vector3,b:T.Vector3)=>Math.acos(Math.min(1,Math.abs(a.dot(b))))*180/Math.PI;
describe('13.06 finger shape',()=>{
 it('carries the ring frame smoothly when a finger curls from level to vertical',()=>{
  // A support finger: along the fore-end side, then up and over (the Odin case).
  const points=[0,1,2,3,4,5,6,7,8].map(i=>{const a=i/8*Math.PI*.6;return new T.Vector3(.04*Math.sin(a),-.04*Math.cos(a),.002*i);});
  const frames=ringFrames(points);
  for(let i=1;i<frames.length;i++){
   expect(angle(frames[i].u,frames[i-1].u),`ring ${i}`).toBeLessThan(15);
   expect(Math.abs(frames[i].u.dot(frames[i].tangent))).toBeLessThan(1e-6);
  }
 });
 it('keeps flat parts (palms) oriented across their flat axis',()=>{
  const flat=new T.Vector3(1,0,0),frames=ringFrames([new T.Vector3(0,0,0),new T.Vector3(0,.05,.01),new T.Vector3(0,.1,.04)],flat);
  for(const f of frames)expect(f.u.dot(flat)).toBeGreaterThan(.95);
 });
 it('rounds every fingertip: the last ring is under a fifth of the finger radius',()=>{
  expect(Math.cos(FINGERTIP_DOME[FINGERTIP_DOME.length-1])).toBeLessThan(.2);
  for(let i=1;i<FINGERTIP_DOME.length;i++)expect(FINGERTIP_DOME[i]).toBeGreaterThan(FINGERTIP_DOME[i-1]);
 });
 it('builds hands whose finger tubes never fold back on themselves',()=>{
  // Twisted rings show as longitudinal edges much longer than the ring spacing.
  for(const id of ['odin','bucky','classic'] as const){
   const v=createArsenalView(id,g=>g,m=>m);const rigs:T.SkinnedMesh[]=[];v.root.traverse(o=>{if(o instanceof T.SkinnedMesh)rigs.push(o);});
   for(const rig of rigs){const g=rig.geometry,p=g.attributes.position as T.BufferAttribute,index=g.index!,si=g.attributes.skinIndex as T.BufferAttribute;
    let worst=0;const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3();
    for(let i=0;i<index.count;i+=3){const i0=index.getX(i),i1=index.getX(i+1),i2=index.getX(i+2);if(si.getX(i0)<3)continue;
     // Quad's first triangle: (a, a+1, a+n). Compare the ring-to-ring edge with the in-ring edge's neighbourhood.
     if(i2-i0!==12)continue;a.fromBufferAttribute(p,i0);b.fromBufferAttribute(p,i1);c.fromBufferAttribute(p,i2);
     worst=Math.max(worst,a.distanceTo(c)/Math.max(a.distanceTo(b),1e-4));}
    expect(worst,`${id} ${rig.name}`).toBeLessThan(4);
    rig.skeleton.dispose();}
  }
 });
});
