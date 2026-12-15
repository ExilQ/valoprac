import {describe,expect,it} from 'vitest';
import {Matrix4,Vector3} from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {poseWeaponHold} from '../engine/targets/weaponHold';
import {BODY_BONE_COUNT,BODY_BONES,poseBodyRig} from '../engine/rendering/body/bodyRig';

/** Every bone of a target standing at (x,0,z), holding a rifle and turned by `yaw`. */
function bonesAt(x:number,z:number,yaw:number){
  const t=new Target(0,'stationary',new SeededRandom(7));t.spawn(x,0,z);t.lookYaw=yaw;
  for(let time=0;time<=1;time+=1/32){t.position.set(x,0,z);t.updatePose(time,false);poseWeaponHold(t,'rifleA',1,0,0);t.root.updateMatrixWorld(true);}
  const bones=Array.from({length:BODY_BONE_COUNT},()=>new Matrix4());
  poseBodyRig({parts:t.parts.map(p=>p.node.matrixWorld),ground:0,scale:t.scale,air:0,limp:0},bones);
  return bones;
}

describe('13.0.12 sculpted body rig away from the map centre', () => {
  // The pelvis read the chest's world position as its side axis, so a body far from (0,0,0), such as the
  // 1:1 opponent, grew a huge stretched pelvis and hips. The same pose anywhere on the map has the same bones, moved.
  it.each([[0,15],[-2.15,-14.83],[30,-40]])('poses the same body at (%s, %s) as at the centre', (x,z) => {
    for(const yaw of [0,Math.PI*.5,Math.PI]){
      const home=bonesAt(0,0,yaw),away=bonesAt(x,z,yaw),shift=new Vector3(x,0,z);
      const a=new Vector3(),b=new Vector3(),sa=new Vector3(),sb=new Vector3();
      for(let i=0;i<BODY_BONE_COUNT;i++){
        a.setFromMatrixPosition(home[i]).add(shift);b.setFromMatrixPosition(away[i]);
        sa.setFromMatrixScale(home[i]);sb.setFromMatrixScale(away[i]);
        expect(b.distanceTo(a),`${BODY_BONES[i]} position`).toBeLessThan(1e-4);
        expect(sb.distanceTo(sa),`${BODY_BONES[i]} scale`).toBeLessThan(1e-4);
        expect(Math.abs(sb.x-1),`${BODY_BONES[i]} unit scale`).toBeLessThan(1e-3);
      }
    }
  });
});
