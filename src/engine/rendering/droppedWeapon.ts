import {Matrix4,Quaternion,Vector3} from 'three';

/** 13.52 a dead bot's gun falls out of its hands and lies on its side; before, it vanished with the kill. Visual only. */
export const DROP_SECONDS=1.15;
const at=new Vector3(),turn=new Quaternion(),flat=new Quaternion(),size=new Vector3(),forward=new Vector3(),side=new Vector3(),up=new Vector3(0,1,0),basis=new Matrix4();
/** Where a gun last held at `held` is `age` seconds after the kill, over a floor at height `ground`. */
export function droppedWeapon(held:Matrix4,age:number,ground:number,out:Matrix4){
  held.decompose(at,turn,size);
  const rest=ground+.03,drop=Math.max(0,at.y-rest),t=Math.max(0,age),fall=Math.min(1,t/Math.max(.05,Math.sqrt(2*drop/9.8)));
  // Lying flat: the barrel level in the direction it pointed, the gun's side down.
  forward.set(0,0,1).applyQuaternion(turn).setY(0);if(forward.lengthSq()<1e-6)forward.set(0,0,1);forward.normalize();
  side.crossVectors(up,forward);
  flat.setFromRotationMatrix(basis.makeBasis(up,side.negate(),forward));
  const hop=fall<1?0:Math.max(0,.05*Math.sin(Math.min(1,(t-Math.sqrt(2*drop/9.8))/.16)*Math.PI));
  at.y=rest+drop*(1-fall*fall)+hop;turn.slerp(flat,fall*fall);
  return out.compose(at,turn,size);
}
