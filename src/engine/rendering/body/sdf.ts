/**
 * 13.11 signed-distance toolkit for the sculpted character body (see bodySculpt.ts).
 * Pure math with no allocation per call: the bake evaluates these a few million times.
 * Distances are in metres; negative inside.
 */
export type Vec3=readonly [number,number,number];

export const clamp=(x:number,lo:number,hi:number)=>x<lo?lo:x>hi?hi:x;
export const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
export const smoothstep=(e0:number,e1:number,x:number)=>{const t=clamp((x-e0)/(e1-e0),0,1);return t*t*(3-2*t);};

/** Polynomial smooth minimum (k: blend radius, m). */
export function smin(a:number,b:number,k:number){
  if(k<=0)return a<b?a:b;
  const h=clamp(.5+.5*(b-a)/k,0,1);return mix(b,a,h)-k*h*(1-h);
}
/** Smooth maximum: subtracts or intersects with a rounded edge. */
export function smax(a:number,b:number,k:number){return -smin(-a,-b,k);}

/** Ellipsoid (bound-correct approximation, Quilez). */
export function ellipsoid(px:number,py:number,pz:number,cx:number,cy:number,cz:number,rx:number,ry:number,rz:number){
  const x=px-cx,y=py-cy,z=pz-cz;
  const k0=Math.sqrt(x*x/(rx*rx)+y*y/(ry*ry)+z*z/(rz*rz));
  const k1=Math.sqrt(x*x/(rx*rx*rx*rx)+y*y/(ry*ry*ry*ry)+z*z/(rz*rz*rz*rz));
  return k1>1e-12?k0*(k0-1)/k1:-Math.min(rx,ry,rz);
}
export function sphere(px:number,py:number,pz:number,cx:number,cy:number,cz:number,r:number){
  return Math.hypot(px-cx,py-cy,pz-cz)-r;
}
/** Capsule whose radius runs from r1 at a to r2 at b (round cone, Quilez). */
export function roundCone(px:number,py:number,pz:number,a:Vec3,b:Vec3,r1:number,r2:number){
  const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2],l2=bx*bx+by*by+bz*bz,rr=r1-r2,a2=l2-rr*rr,il2=1/l2;
  const px0=px-a[0],py0=py-a[1],pz0=pz-a[2];
  const y=px0*bx+py0*by+pz0*bz,z=y-l2;
  const qx=px0*l2-bx*y,qy=py0*l2-by*y,qz=pz0*l2-bz*y,x2=qx*qx+qy*qy+qz*qz;
  const y2=y*y*l2,z2=z*z*l2,k=Math.sign(rr)*rr*rr*x2;
  if(Math.sign(z)*a2*z2>k)return Math.sqrt(x2+z2)*il2-r2;
  if(Math.sign(y)*a2*y2<k)return Math.sqrt(x2+y2)*il2-r1;
  return (Math.sqrt(x2*a2*il2)+y*rr)*il2-r1;
}
/** Segment parameter (0 at a, 1 at b) of the point's projection, clamped. */
export function along(px:number,py:number,pz:number,a:Vec3,b:Vec3){
  const bx=b[0]-a[0],by=b[1]-a[1],bz=b[2]-a[2];
  return clamp(((px-a[0])*bx+(py-a[1])*by+(pz-a[2])*bz)/(bx*bx+by*by+bz*bz),0,1);
}
/** Distance from the point to segment ab. */
export function segment(px:number,py:number,pz:number,a:Vec3,b:Vec3){
  const t=along(px,py,pz,a,b);
  return Math.hypot(px-a[0]-(b[0]-a[0])*t,py-a[1]-(b[1]-a[1])*t,pz-a[2]-(b[2]-a[2])*t);
}
/** Axis-aligned rounded box (half extents h, edge radius r). */
export function roundBox(px:number,py:number,pz:number,cx:number,cy:number,cz:number,hx:number,hy:number,hz:number,r:number){
  const qx=Math.abs(px-cx)-hx+r,qy=Math.abs(py-cy)-hy+r,qz=Math.abs(pz-cz)-hz+r;
  return Math.hypot(Math.max(qx,0),Math.max(qy,0),Math.max(qz,0))+Math.min(Math.max(qx,qy,qz),0)-r;
}
/** Torus about the Y axis through c (ring radius R, tube radius r). */
export function torusY(px:number,py:number,pz:number,cx:number,cy:number,cz:number,R:number,r:number,sx=1,sz=1){
  const x=(px-cx)/sx,z=(pz-cz)/sz,q=Math.hypot(x,z)-R;return Math.hypot(q,py-cy)*Math.min(sx,sz)-r;
}
/** 2-D distance to a closed polygon (negative inside), for decals laid onto the body. */
export function polygon2(x:number,y:number,pts:readonly (readonly [number,number])[]){
  let d=Infinity,s=1;
  for(let i=0,j=pts.length-1;i<pts.length;j=i++){
    const [ax,ay]=pts[j],[bx,by]=pts[i],ex=bx-ax,ey=by-ay,wx=x-ax,wy=y-ay;
    const t=clamp((wx*ex+wy*ey)/(ex*ex+ey*ey),0,1),dx=wx-ex*t,dy=wy-ey*t;d=Math.min(d,dx*dx+dy*dy);
    const c1=y>=ay,c2=y<by,c3=ex*wy>ey*wx;if((c1&&c2&&c3)||(!c1&&!c2&&!c3))s=-s;
  }
  return s*Math.sqrt(d);
}
/** Deterministic value noise in 3-D (smooth, ~1 period per unit), for fabric folds and grain. */
export function noise3(x:number,y:number,z:number){
  const ix=Math.floor(x),iy=Math.floor(y),iz=Math.floor(z),fx=x-ix,fy=y-iy,fz=z-iz;
  const ux=fx*fx*(3-2*fx),uy=fy*fy*(3-2*fy),uz=fz*fz*(3-2*fz);
  const h=(i:number,j:number,k:number)=>{let n=(i*374761393+j*668265263+k*1274126177)|0;n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;};
  const a=mix(h(ix,iy,iz),h(ix+1,iy,iz),ux),b=mix(h(ix,iy+1,iz),h(ix+1,iy+1,iz),ux);
  const c=mix(h(ix,iy,iz+1),h(ix+1,iy,iz+1),ux),d=mix(h(ix,iy+1,iz+1),h(ix+1,iy+1,iz+1),ux);
  return mix(mix(a,b,uy),mix(c,d,uy),uz)*2-1;
}
