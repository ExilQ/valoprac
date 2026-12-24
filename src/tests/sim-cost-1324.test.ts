import {afterEach,describe,expect,it,vi} from 'vitest';
import {Matrix4,Object3D,Quaternion,Ray,Vector3} from 'three';
import {withMath} from '../engine/math/deterministic';
import {bendFor,heldWeaponPose,poseWeaponHold} from '../engine/targets/weaponHold';
import {intersectCharacterPart,missesCharacterPart} from '../engine/targets/CharacterShape';
import {characterPartSourceGeometry} from '../engine/rendering/CharacterGeometry';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';

/* 13.24: a tick costs about half as much and gives the same bits. Hit shapes and replay checksums
 * depend on the poses, so each shortcut is checked against the code it replaced. */
const portable=<T>(run:()=>T)=>withMath('portable-1',run);
/** The 24-step bisection used up to 13.22. */
const bisected=(distance:number)=>{let lo=-2.4,hi=0;const d=Math.min(.615,Math.max(.3,distance));
 for(let i=0;i<24;i++){const b=(lo+hi)/2,r=Math.hypot(.4+.22*Math.cos(b),.025-.22*Math.sin(b));if(r>d)hi=b;else lo=b;}return (lo+hi)/2;};
afterEach(()=>vi.restoreAllMocks());

describe('13.24 elbow bend',()=>{
 it.each(['native','portable-1'] as const)('gives the bisection’s bits for every reach (%s math)',mode=>withMath(mode,()=>{
  let wrong=0;for(let i=0;i<40000;i++){const d=.28+.36*i/40000;if(!Object.is(bendFor(d),bisected(d)))wrong++;}
  // Reaches that land exactly on a bisection point, where only measuring the arm decides.
  for(let k=1;k<4096;k++){const b=-2.4*k/4096,d=Math.hypot(.4+.22*Math.cos(b),.025-.22*Math.sin(b));if(!Object.is(bendFor(d),bisected(d)))wrong++;}
  expect(wrong).toBe(0);
 }));
 it('needs almost no trigonometry',()=>{
  const cos=vi.spyOn(Math,'cos');for(let i=0;i<1000;i++)bendFor(.3+i*.0003);
  expect(cos.mock.calls.length).toBeLessThan(100); // was 24 per call
 });
});

/** The arm solve used up to 13.22, writing every pass to the scene nodes. */
function referenceHold(t:Target,pose:number,pitch:number,yaw:number){
 const v=new Vector3(),w=new Vector3(),f=new Vector3(),e=new Vector3(),pole=new Vector3(),qa=new Quaternion(),qb=new Quaternion(),aim=new Vector3(),glove=new Vector3();
 const centre=(index:number)=>{const p=characterPartSourceGeometry(index).getAttribute('position'),c=new Vector3();let n=0;
  for(let i=0;i<p.count;i++)if(p.getY(i)<-.16){c.x+=p.getX(i);c.y+=p.getY(i);c.z+=p.getZ(i);n++;}return c.multiplyScalar(1/Math.max(1,n));};
 const reach=(arm:Object3D,forearm:Object3D,target:Vector3,side:number)=>{v.copy(target).sub(arm.position);const b=bisected(v.length());
  forearm.rotation.set(b,0,0);forearm.position.set(0,-.4-.11*Math.cos(b),.025-.11*Math.sin(b));f.set(0,-.4-.22*Math.cos(b),.025-.22*Math.sin(b));
  qa.setFromUnitVectors(w.copy(f).normalize(),v.normalize());e.set(0,-.4,.025).applyQuaternion(qa);pole.set(.55*side,-1,-.35);
  e.addScaledVector(v,-e.dot(v));pole.addScaledVector(v,-pole.dot(v));
  if(e.lengthSq()>1e-10&&pole.lengthSq()>1e-10){e.normalize();pole.normalize();
   qb.setFromAxisAngle(v,Math.atan2(w.crossVectors(e,pole).dot(v),e.dot(pole)));qa.premultiply(qb);}
  arm.quaternion.copy(qa);};
 const grasp=(arm:Object3D,index:number,target:Vector3,side:number)=>{const part=t.parts[index];aim.copy(target);let miss=0;
  for(let k=0;k<3;k++){reach(arm,part.node,aim,side);arm.updateMatrix();part.node.updateMatrix();
   glove.copy(centre(index)).multiply(part.size).applyMatrix4(part.node.matrix).applyMatrix4(arm.matrix);miss=v.subVectors(target,glove).length();aim.add(v);}
  return miss;};
 t.upper.rotation.y=.44;t.leftArm.position.set(-.34,1.36,.04*pose);t.rightArm.position.set(.34,1.36,.04*pose);
 const m=heldWeaponPose('rifleA',pose,pitch,yaw,new Object3D()).matrix,hand=new Vector3();
 grasp(t.rightArm,6,hand.set(0,-.07,-.025).applyMatrix4(m),1);
 const z0=.06,z1=.3;let z=z1;
 for(let i=0;i<12&&z>z0;i++){hand.set(0,-.04,z).applyMatrix4(m);if(hand.distanceTo(t.leftArm.position)<=.615-.01)break;z=Math.max(z0,z-(z1-z0)/10);}
 for(let i=0;i<6;i++){hand.set(0,-.04,z).applyMatrix4(m);if(grasp(t.leftArm,4,hand,-1)<=.008||z<=z0)break;z=Math.max(z0,z-(z1-z0)/10);}
}
const target=()=>{const t=new Target(1,'stationary',new SeededRandom(7));t.enabled=true;t.spawn(0,-8,0);return t;};
const matrices=(t:Target)=>{t.root.updateMatrixWorld(true);return t.parts.map(p=>[...p.node.matrixWorld.elements]);};

describe('13.24 weapon hold',()=>{
 it('poses both arms with the bits of the solve it replaced',()=>portable(()=>{
  const a=target(),b=target(),rng=new SeededRandom(11);
  for(let i=0;i<60;i++){const pose=rng.next(),pitch=rng.range(-.5,.5),yaw=rng.range(-.3,.3);
   poseWeaponHold(a,'rifleA',pose,pitch,yaw);referenceHold(b,pose,pitch,yaw);expect(matrices(a)).toEqual(matrices(b));}
 }));
});

describe('13.24 hit test early-out',()=>{
 it('never skips a part the full test hits, and skips most of the rest',()=>{
  const t=target(),rng=new SeededRandom(5),ray=new Ray(),local=new Ray(),model=new Matrix4(),out=new Vector3();
  let hits=0,skippedHits=0,misses=0,skipped=0;t.root.updateMatrixWorld(true);
  for(let i=0;i<6000;i++){
   ray.origin.set(rng.range(-6,6),rng.range(0,3),rng.range(-2,6));
   ray.direction.set(rng.range(-.7,.7),rng.range(0,2),-8+rng.range(-.7,.7)).sub(ray.origin).normalize();
   t.parts.forEach((p,k)=>{model.copy(p.node.matrixWorld).scale(p.size);const skip=missesCharacterPart(ray,p.node.matrixWorld,p.size,k,t.characterGeometry);
    expect(missesCharacterPart(ray,model,null,k,t.characterGeometry)).toBe(skip);
    local.copy(ray).applyMatrix4(model.invert());const hit=!!intersectCharacterPart(local,k,out,t.characterGeometry);
    if(hit){hits++;if(skip)skippedHits++;}else{misses++;if(skip)skipped++;}});
  }
  expect(hits).toBeGreaterThan(500);expect(skippedHits).toBe(0);expect(skipped/misses).toBeGreaterThan(.7);
 });
});
