import * as T from 'three';

/** 13.11: the karambit, rebuilt as a real crescent knife (docs/KNIFE_MOTION_13.11.md).
 * Knife-local axes as in KnifeView: the blade runs toward -z from the root at
 * z = KARAMBIT.root, the handle toward +z, +y is the spine side and -y the edge side;
 * x is the thickness. The finger ring closes the handle's far end.
 * Proportions follow production karambits (edge about 70 mm, overall about 190 mm,
 * full-fist handle, index finger ring): see the doc for sources. */
export type Point2=[number,number];
export const KARAMBIT={
  /** Ring centre (z, y), centre-line radius and tube radius. */
  ring:{z:.107,y:-.002,radius:.019,tube:.0048},
  /** Where the blade leaves the handle. */
  root:.022,
  /** Blade point (z, y): the claw hooks down past the edge side and slightly back. */
  tip:[-.052,-.057] as Point2,
  /** Spine thickness of the blade and handle thickness over the scales. */
  bladeThickness:.0046,handleThickness:.0175,
};

const bezier=(a:Point2,b:Point2,c:Point2,d:Point2,t:number):Point2=>{const u=1-t;
  return [u*u*u*a[0]+3*u*u*t*b[0]+3*u*t*t*c[0]+t*t*t*d[0],u*u*u*a[1]+3*u*u*t*b[1]+3*u*t*t*c[1]+t*t*t*d[1]];};
/** Blade spine from the root to the point: forward, then curling down into the claw. */
export const karambitSpine=(t:number)=>bezier([KARAMBIT.root,.0128],[-.026,.0168],[-.07,-.006],KARAMBIT.tip,t);
/** Concave cutting edge from the root to the point (the inside of the claw). */
export const karambitEdge=(t:number)=>bezier([KARAMBIT.root-.002,-.0112],[-.014,-.0108],[-.042,-.024],KARAMBIT.tip,t);

/** Handle outline (z, y), counter-clockwise: spine side from the ring to the blade root,
 * then the edge side back (the whole handle bowed 2.4 mm toward the spine, so it continues
 * the blade's crescent) with a finger guard at the root and shallow grooves for
 * the middle, ring and little fingers (knife z .073, .054, .036 in the ring grip). */
export function karambitHandleOutline(samples=28,end=.094,cap=0):Point2[]{
  const out:Point2[]=[],z0=.094,z1=KARAMBIT.root-.004,bow=(z:number)=>.0024*Math.sin(Math.PI*T.MathUtils.clamp((z-z1)/(z0-z1),0,1));
  const top=(z:number)=>{const u=(z-z1)/(z0-z1);return bow(z)+.0118+.0016*Math.sin(Math.PI*u)+.0034*Math.exp(-(((z-z1)/.009)**2));};
  // Edge side: finger guard at the root, then three finger grooves toward the ring.
  const bottom=(z:number)=>{const guard=.0062*Math.exp(-(((z-(z1+.004))/.0055)**2)),grooves=[.073,.054,.036].reduce((s,c)=>s+.0011*Math.exp(-(((z-c)/.0065)**2)),0);
    return bow(z)-.0106-guard+grooves;};
  // A rounded end (cap > 0) closes the scales short of the ring; the tang runs on into it.
  const zEnd=end-cap;
  for(let i=0;i<=samples;i++){const z=zEnd+(z1-zEnd)*i/samples;out.push([z,top(z)]);}
  for(let i=0;i<=samples;i++){const z=z1+(zEnd-z1)*i/samples;out.push([z,bottom(z)]);}
  if(cap>0){const hi=top(zEnd),lo=bottom(zEnd),mid=(hi+lo)/2,half=(hi-lo)/2;
    for(let i=1;i<12;i++){const a=-Math.PI/2+Math.PI*i/12;out.push([zEnd+Math.cos(a)*cap,mid+Math.sin(a)*half]);}}
  return out;
}
