import {it} from 'vitest';
import * as T from 'three';
import {writeFileSync} from 'node:fs';
import {Target} from '../../engine/targets/Target';
import {SeededRandom} from '../../engine/simulation/random';
it('probe',()=>{
 const out:string[]=[];const t=new Target(0,'stationary',new SeededRandom(1));t.spawn(0,0,0);
 for(const pose of [0,.25,.35,.6,.8,1]){
  t.updatePose(0,false);
  t.leftArm.rotation.set(-pose,0,.4*pose);t.rightArm.rotation.set(-1.18*pose,0,-.4*pose);t.root.updateMatrixWorld(true);
  const held=new T.Object3D();held.position.set(.13,.9+.37*pose,.1+.35*pose);held.rotation.set((1-pose)*.75,0,0);held.updateMatrix();
  const inv=new T.Matrix4().copy(held.matrix).invert();
  const end=(i:number)=>{const n=t.parts[i].node,s=t.parts[i].size;return new T.Vector3(0,-s.y/2,0).applyMatrix4(n.matrixWorld).applyMatrix4(new T.Matrix4().copy(t.root.matrixWorld).invert());};
  const r=end(6),l=end(4);
  out.push(`pose ${pose}: right hand root ${r.toArray().map(x=>x.toFixed(3))} -> gun ${r.clone().applyMatrix4(inv).toArray().map(x=>x.toFixed(3))} | left hand -> gun ${l.clone().applyMatrix4(inv).toArray().map(x=>x.toFixed(3))}`);
 }
 out.push('parts '+t.parts.map((p,i)=>i+':'+p.zone+' '+p.size.toArray().join(',')).join(' | '));
 writeFileSync(process.env.OUT!,out.join('\n'));
});
