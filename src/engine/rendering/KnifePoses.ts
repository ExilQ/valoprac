import * as T from 'three';

/** Poses for the swords moved by both arms (KatanaMotion, GreatswordMotion), camera space in metres. A pose is the frame
 * of the knife (KnifeDesigns): -z the blade, +y the spine side, origin at the guard. */
export interface Pose {p:T.Vector3;q:T.Quaternion}
export type V3=readonly [number,number,number];
const vec=(a:V3)=>new T.Vector3(a[0],a[1],a[2]);
/** Frame whose blade runs along `blade` with the spine toward `spine`. */
const frame=(blade:V3,spine:V3)=>{const z=vec(blade).negate().normalize(),y=vec(spine);y.addScaledVector(z,-y.dot(z)).normalize();
  return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(new T.Vector3().crossVectors(y,z),y,z));};
export const pose=(p:V3,blade:V3,spine:V3):Pose=>({p:vec(p),q:frame(blade,spine)});
/** Pose with the blade's point (`local`, in the knife's frame) at `tip`. */
export const pointedAt=(local:T.Vector3,tip:V3,blade:V3,spine:V3):Pose=>{const q=frame(blade,spine);return {q,p:vec(tip).sub(local.clone().applyQuaternion(q))};};
export interface Key extends Pose {t:number}
/** Smooth path through poses at uneven times (non-uniform Catmull-Rom, flat at both ends). */
export function through(keys:readonly Key[],t:number):Pose{
  const n=keys.length;if(t<=keys[0].t)return keys[0];if(t>=keys[n-1].t)return keys[n-1];
  let i=0;while(t>keys[i+1].t)i++;
  const q=keys.map(k=>k.q.clone());for(let j=1;j<n;j++)if(q[j].dot(q[j-1])<0)q[j].set(-q[j].x,-q[j].y,-q[j].z,-q[j].w);
  const values=keys.map((k,j)=>[k.p.x,k.p.y,k.p.z,q[j].x,q[j].y,q[j].z,q[j].w]),h=keys[i+1].t-keys[i].t,s=(t-keys[i].t)/h,s2=s*s,s3=s2*s;
  const tangent=(j:number,c:number)=>{if(j===0||j===n-1)return 0;const a=keys[j].t-keys[j-1].t,b=keys[j+1].t-keys[j].t;
    return ((values[j][c]-values[j-1][c])/a*b+(values[j+1][c]-values[j][c])/b*a)/(a+b);};
  const v=values[i].map((x,c)=>(2*s3-3*s2+1)*x+(s3-2*s2+s)*h*tangent(i,c)+(-2*s3+3*s2)*values[i+1][c]+(s3-s2)*h*tangent(i+1,c));
  return {p:new T.Vector3(v[0],v[1],v[2]),q:new T.Quaternion(v[3],v[4],v[5],v[6]).normalize()};
}
export const mix=(a:Pose,b:Pose,u:number):Pose=>({p:a.p.clone().lerp(b.p,u),q:a.q.clone().slerp(b.q,u)});
export const key=(t:number,p:Pose):Key=>({t,...p});

