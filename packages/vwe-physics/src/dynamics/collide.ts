import {EDGES,FACES,type Hull} from './hull';
/**
 * Contact generation. Every routine writes one shared `contact` record: a unit
 * normal from the first shape to the second and up to four points with their
 * separation (negative when the shapes overlap). Points lie midway between the
 * two surfaces. Shapes further apart than `margin` give no points.
 *
 * Only + - * / and sqrt are used, so results are identical in every engine.
 */
export const contact={n:new Float64Array(3),count:0,/** x, y, z, separation per point. */p:new Float64Array(16)};
const EPS=1e-12;
function put(x:number,y:number,z:number,s:number){const i=contact.count++*4,p=contact.p;p[i]=x;p[i+1]=y;p[i+2]=z;p[i+3]=s;}
function normal(x:number,y:number,z:number){const n=contact.n;n[0]=x;n[1]=y;n[2]=z;}

// ---------------------------------------------------------------- hull/hull
const axis=new Float64Array(3),query=new Float64Array(2);
/** Smallest n.v over the hull's vertices. */
function supportMin(h:Hull,x:number,y:number,z:number):number{
 if(h.box){const e=h.e,g=h.h;return x*h.c[0]+y*h.c[1]+z*h.c[2]-Math.abs(x*e[0]+y*e[1]+z*e[2])*g[0]-Math.abs(x*e[3]+y*e[4]+z*e[5])*g[1]-Math.abs(x*e[6]+y*e[7]+z*e[8])*g[2];}
 const v=h.v;let m=Infinity;for(let i=0;i<24;i+=3){const p=x*v[i]+y*v[i+1]+z*v[i+2];if(p<m)m=p;}return m;
}
/** Best separating face of a against b: query = [separation, face]. */
function faceQuery(a:Hull,b:Hull,margin:number):boolean{
 let best=-Infinity,face=0;
 for(let f=0;f<6;f++){const x=a.n[f*3],y=a.n[f*3+1],z=a.n[f*3+2],s=supportMin(b,x,y,z)-a.d[f];
  if(s>best){best=s;face=f;if(s>margin)return false;}}
 query[0]=best;query[1]=face;return true;
}
let clipA=new Float64Array(64),clipB=new Float64Array(64);
/** Clips the incident face of `other` against the sides of face f of `ref` and
 * keeps points within the margin. flip: ref is the second shape. */
function faceContact(ref:Hull,f:number,other:Hull,margin:number,flip:boolean){
 const nx=ref.n[f*3],ny=ref.n[f*3+1],nz=ref.n[f*3+2],d=ref.d[f];
 let inc=0,least=Infinity;
 for(let k=0;k<6;k++){const p=other.n[k*3]*nx+other.n[k*3+1]*ny+other.n[k*3+2]*nz;if(p<least){least=p;inc=k;}}
 let count=4;
 for(let k=0;k<4;k++){const v=FACES[inc*4+k]*3;clipA[k*3]=other.v[v];clipA[k*3+1]=other.v[v+1];clipA[k*3+2]=other.v[v+2];}
 for(let k=0;k<4&&count>0;k++){
  const v=FACES[f*4+k]*3,w=FACES[f*4+(k+1&3)]*3,ex=ref.v[w]-ref.v[v],ey=ref.v[w+1]-ref.v[v+1],ez=ref.v[w+2]-ref.v[v+2];
  // Outward side plane: edge x normal. A zero-length edge clips nothing.
  const sx=ey*nz-ez*ny,sy=ez*nx-ex*nz,sz=ex*ny-ey*nx,length=Math.sqrt(sx*sx+sy*sy+sz*sz);if(length<EPS)continue;
  const limit=sx*ref.v[v]+sy*ref.v[v+1]+sz*ref.v[v+2]+length*1e-9;let out=0;
  let px=clipA[count*3-3],py=clipA[count*3-2],pz=clipA[count*3-1],pd=sx*px+sy*py+sz*pz-limit;
  for(let i=0;i<count;i++){const x=clipA[i*3],y=clipA[i*3+1],z=clipA[i*3+2],q=sx*x+sy*y+sz*z-limit;
   if(pd<=0!==q<=0){const t=pd/(pd-q),o=out++*3;clipB[o]=px+(x-px)*t;clipB[o+1]=py+(y-py)*t;clipB[o+2]=pz+(z-pz)*t;}
   if(q<=0){const o=out++*3;clipB[o]=x;clipB[o+1]=y;clipB[o+2]=z;}
   px=x;py=y;pz=z;pd=q;}
  const swap=clipA;clipA=clipB;clipB=swap;count=out;
 }
 let kept=0;
 for(let i=0;i<count;i++){const x=clipA[i*3],y=clipA[i*3+1],z=clipA[i*3+2],s=nx*x+ny*y+nz*z-d;
  if(s>margin)continue;
  const o=kept++*4,m=s/2;reduce[o]=x-nx*m;reduce[o+1]=y-ny*m;reduce[o+2]=z-nz*m;reduce[o+3]=s;}
 normal(flip?-nx:nx,flip?-ny:ny,flip?-nz:nz);
 emitReduced(kept,nx,ny,nz);
}
const reduce=new Float64Array(64);
function putReduced(i:number){const r=reduce;put(r[i*4],r[i*4+1],r[i*4+2],r[i*4+3]);}
/** At most four of the clipped points: the deepest, the one furthest from it,
 * and the two that span the most area on either side of that line. */
function emitReduced(count:number,nx:number,ny:number,nz:number){
 const r=reduce;
 if(count<=4){for(let i=0;i<count;i++)put(r[i*4],r[i*4+1],r[i*4+2],r[i*4+3]);return;}
 let a=0;for(let i=1;i<count;i++)if(r[i*4+3]<r[a*4+3]-1e-6)a=i;
 let b=a,far=-1;for(let i=0;i<count;i++){const x=r[i*4]-r[a*4],y=r[i*4+1]-r[a*4+1],z=r[i*4+2]-r[a*4+2],q=x*x+y*y+z*z;if(q>far+1e-9){far=q;b=i;}}
 const ex=r[b*4]-r[a*4],ey=r[b*4+1]-r[a*4+1],ez=r[b*4+2]-r[a*4+2];
 let c=-1,g=-1,most=1e-9,least=-1e-9;
 for(let i=0;i<count;i++){if(i===a||i===b)continue;const x=r[i*4]-r[a*4],y=r[i*4+1]-r[a*4+1],z=r[i*4+2]-r[a*4+2];
  const area=(ey*z-ez*y)*nx+(ez*x-ex*z)*ny+(ex*y-ey*x)*nz;if(area>most){most=area;c=i;}else if(area<least){least=area;g=i;}}
 putReduced(a);putReduced(b);if(c>=0)putReduced(c);if(g>=0)putReduced(g);
}
export function hullHull(a:Hull,b:Hull,margin:number):void{
 contact.count=0;
 if(!faceQuery(a,b,margin))return;const sa=query[0],fa=query[1];
 if(!faceQuery(b,a,margin))return;const sb=query[0],fb=query[1];
 const cx=b.c[0]-a.c[0],cy=b.c[1]-a.c[1],cz=b.c[2]-a.c[2];
 let best=-Infinity,ea=0,eb=0;
 for(let i=0;i<a.edges;i++)for(let j=0;j<b.edges;j++){
  const ax=a.e[i*3],ay=a.e[i*3+1],az=a.e[i*3+2],bx=b.e[j*3],by=b.e[j*3+1],bz=b.e[j*3+2];
  let x=ay*bz-az*by,y=az*bx-ax*bz,z=ax*by-ay*bx;const q=x*x+y*y+z*z;
  // Near-parallel edges are covered by the face axes.
  if(q<1e-4)continue;
  let k=1/Math.sqrt(q);if((x*cx+y*cy+z*cz)<0)k=-k;x*=k;y*=k;z*=k;
  const s=supportMin(b,x,y,z)+supportMin(a,-x,-y,-z);
  if(s>best){best=s;ea=i;eb=j;axis[0]=x;axis[1]=y;axis[2]=z;if(s>margin)return;}
 }
 // Faces give up to four points and a steadier normal, so an edge pair must be clearly better.
 const face=Math.max(sa,sb);
 if(best>face+.002+.05*Math.abs(face)){edgeContact(a,ea,b,eb,best);return;}
 if(sb>sa+.002)faceContact(b,fb,a,margin,true);else faceContact(a,fa,b,margin,false);
}
function supportVertex(h:Hull,x:number,y:number,z:number):number{
 const v=h.v;let m=-Infinity,at=0;for(let i=0;i<24;i+=3){const p=x*v[i]+y*v[i+1]+z*v[i+2];if(p>m+1e-9){m=p;at=i;}}return at;
}
function edgeContact(a:Hull,i:number,b:Hull,j:number,s:number){
 const x=axis[0],y=axis[1],z=axis[2],p=supportVertex(a,x,y,z),q=supportVertex(b,-x,-y,-z);
 const ux=a.e[i*3],uy=a.e[i*3+1],uz=a.e[i*3+2],wx=b.e[j*3],wy=b.e[j*3+1],wz=b.e[j*3+2];
 const rx=b.v[q]-a.v[p],ry=b.v[q+1]-a.v[p+1],rz=b.v[q+2]-a.v[p+2],uw=ux*wx+uy*wy+uz*wz,ru=rx*ux+ry*uy+rz*uz,rw=rx*wx+ry*wy+rz*wz,den=1-uw*uw;
 const t=den>1e-9?(ru-rw*uw)/den:0;
 normal(x,y,z);put(a.v[p]+ux*t+x*s/2,a.v[p+1]+uy*t+y*s/2,a.v[p+2]+uz*t+z*s/2,s);
}

// ---------------------------------------------------- round shapes (segment + radius)
const pair=new Float64Array(7);
/** Closest points of segments pq and uv: pair = [x1,y1,z1,x2,y2,z2,distance squared]. */
function segments(px:number,py:number,pz:number,qx:number,qy:number,qz:number,ux:number,uy:number,uz:number,wx:number,wy:number,wz:number){
 const ax=qx-px,ay=qy-py,az=qz-pz,bx=wx-ux,by=wy-uy,bz=wz-uz,rx=px-ux,ry=py-uy,rz=pz-uz;
 const aa=ax*ax+ay*ay+az*az,bb=bx*bx+by*by+bz*bz,f=bx*rx+by*ry+bz*rz;let s=0,t=0;
 if(aa<=EPS){if(bb>EPS)t=Math.max(0,Math.min(1,f/bb));}
 else{const c=ax*rx+ay*ry+az*rz;
  if(bb<=EPS)s=Math.max(0,Math.min(1,-c/aa));
  else{const b=ax*bx+ay*by+az*bz,den=aa*bb-b*b;
   // Parallel segments: meet in the middle of the first instead of at an end.
   s=den>1e-9*aa*bb?Math.max(0,Math.min(1,(b*f-c*bb)/den)):.5;t=(b*s+f)/bb;
   if(t<0){t=0;s=Math.max(0,Math.min(1,-c/aa));}else if(t>1){t=1;s=Math.max(0,Math.min(1,(b-c)/aa));}}}
 const x1=px+ax*s,y1=py+ay*s,z1=pz+az*s,x2=ux+bx*t,y2=uy+by*t,z2=uz+bz*t,dx=x2-x1,dy=y2-y1,dz=z2-z1;
 pair[0]=x1;pair[1]=y1;pair[2]=z1;pair[3]=x2;pair[4]=y2;pair[5]=z2;pair[6]=dx*dx+dy*dy+dz*dz;
}
/** Segments are given as [x,y,z,x,y,z]; a sphere is a segment of zero length. */
export function roundRound(a:Float64Array,ra:number,b:Float64Array,rb:number,margin:number):void{
 contact.count=0;segments(a[0],a[1],a[2],a[3],a[4],a[5],b[0],b[1],b[2],b[3],b[4],b[5]);
 const distance=Math.sqrt(pair[6]),s=distance-ra-rb;if(s>margin)return;
 let x=pair[3]-pair[0],y=pair[4]-pair[1],z=pair[5]-pair[2];
 if(distance>1e-9){x/=distance;y/=distance;z/=distance;}else{x=0;y=1;z=0;}
 normal(x,y,z);const m=ra+s/2;
 // Two capsules side by side touch along a line; one point would let them pivot.
 const ax=a[3]-a[0],ay=a[4]-a[1],az=a[5]-a[2],bx=b[3]-b[0],by=b[4]-b[1],bz=b[5]-b[2],aa=ax*ax+ay*ay+az*az,bb=bx*bx+by*by+bz*bz,ab=ax*bx+ay*by+az*bz;
 if(aa>EPS&&bb>EPS&&ab*ab>.998*aa*bb){
  const t0=((b[0]-a[0])*ax+(b[1]-a[1])*ay+(b[2]-a[2])*az)/aa,t1=((b[3]-a[0])*ax+(b[4]-a[1])*ay+(b[5]-a[2])*az)/aa,lo=Math.max(0,Math.min(t0,t1)),hi=Math.min(1,Math.max(t0,t1));
  if(hi-lo>.05){put(a[0]+ax*lo+x*m,a[1]+ay*lo+y*m,a[2]+az*lo+z*m,s);put(a[0]+ax*hi+x*m,a[1]+ay*hi+y*m,a[2]+az*hi+z*m,s);return;}
 }
 put(pair[0]+x*m,pair[1]+y*m,pair[2]+z*m,s);
}
const near=new Float64Array(4);
/** Closest point of a hull to a point outside it: near = [x,y,z,distance squared]. */
function closestOnHull(h:Hull,px:number,py:number,pz:number){
 near[3]=Infinity;
 if(h.box){let x=h.c[0],y=h.c[1],z=h.c[2];const dx=px-x,dy=py-y,dz=pz-z;
  for(let k=0;k<3;k++){const i=k*3,t=dx*h.e[i]+dy*h.e[i+1]+dz*h.e[i+2],c=Math.max(-h.h[k],Math.min(h.h[k],t));x+=h.e[i]*c;y+=h.e[i+1]*c;z+=h.e[i+2]*c;}
  const qx=px-x,qy=py-y,qz=pz-z;near[0]=x;near[1]=y;near[2]=z;near[3]=qx*qx+qy*qy+qz*qz;return;}
 for(let f=0;f<6;f++){const nx=h.n[f*3],ny=h.n[f*3+1],nz=h.n[f*3+2],s=nx*px+ny*py+nz*pz-h.d[f];if(s<0)continue;
  // Inside every side plane of the face: the projection. Otherwise an edge wins below.
  let over=true;const x=px-nx*s,y=py-ny*s,z=pz-nz*s;
  for(let g=0;g<6&&over;g++)if(g!==f&&h.n[g*3]*x+h.n[g*3+1]*y+h.n[g*3+2]*z>h.d[g]+1e-9)over=false;
  if(over&&s*s<near[3]){near[0]=x;near[1]=y;near[2]=z;near[3]=s*s;}}
 for(let k=0;k<24;k+=2){const u=EDGES[k]*3,w=EDGES[k+1]*3,v=h.v,ex=v[w]-v[u],ey=v[w+1]-v[u+1],ez=v[w+2]-v[u+2],q=ex*ex+ey*ey+ez*ez;
  const t=q>EPS?Math.max(0,Math.min(1,((px-v[u])*ex+(py-v[u+1])*ey+(pz-v[u+2])*ez)/q)):0,x=v[u]+ex*t,y=v[u+1]+ey*t,z=v[u+2]+ez*t,dx=px-x,dy=py-y,dz=pz-z,r=dx*dx+dy*dy+dz*dz;
  if(r<near[3]){near[0]=x;near[1]=y;near[2]=z;near[3]=r;}}
}
/** A sphere or capsule against a hull; the normal points from the round shape to the hull. */
export function roundHull(a:Float64Array,r:number,h:Hull,margin:number):void{
 contact.count=0;const ax=a[3]-a[0],ay=a[4]-a[1],az=a[5]-a[2],point=ax*ax+ay*ay+az*az<=EPS;
 // Face axes first: a cheap rejection, and the answer when the core is inside.
 let best=-Infinity,face=0;
 for(let f=0;f<6;f++){const x=h.n[f*3],y=h.n[f*3+1],z=h.n[f*3+2],s=Math.min(x*a[0]+y*a[1]+z*a[2],x*a[3]+y*a[4]+z*a[5])-h.d[f];if(s>best){best=s;face=f;if(s-r>margin)return;}}
 let nx=h.n[face*3],ny=h.n[face*3+1],nz=h.n[face*3+2],distance=best,x=0,y=0,z=0,core=false;
 if(best>0||!point){
  // The part of the core inside the hull; a gap means the core is outside.
  let lo=0,hi=1,outside=point&&best>0;
  if(!point)for(let f=0;f<6;f++){const p=h.n[f*3]*a[0]+h.n[f*3+1]*a[1]+h.n[f*3+2]*a[2]-h.d[f],q=h.n[f*3]*a[3]+h.n[f*3+1]*a[4]+h.n[f*3+2]*a[5]-h.d[f];
   if(p>0&&q>0){outside=true;break;}if(p>0)lo=Math.max(lo,p/(p-q));else if(q>0)hi=Math.min(hi,p/(p-q));}
  if(outside||lo>hi){
   closestOnHull(h,a[0],a[1],a[2]);let least=near[3],cx=a[0],cy=a[1],cz=a[2];x=near[0];y=near[1];z=near[2];
   if(!point){closestOnHull(h,a[3],a[4],a[5]);if(near[3]<least){least=near[3];x=near[0];y=near[1];z=near[2];cx=a[3];cy=a[4];cz=a[5];}
    for(let k=0;k<24;k+=2){const u=EDGES[k]*3,w=EDGES[k+1]*3,v=h.v;segments(a[0],a[1],a[2],a[3],a[4],a[5],v[u],v[u+1],v[u+2],v[w],v[w+1],v[w+2]);
     if(pair[6]<least-1e-12){least=pair[6];cx=pair[0];cy=pair[1];cz=pair[2];x=pair[3];y=pair[4];z=pair[5];}}}
   distance=Math.sqrt(least);if(distance-r>margin)return;
   if(distance>1e-9){nx=(cx-x)/distance;ny=(cy-y)/distance;nz=(cz-z)/distance;core=true;}
  }else if(!point){
   // A core through the hull can also leave across an edge.
   const length=Math.sqrt(ax*ax+ay*ay+az*az);
   for(let k=0;k<h.edges;k++){let ex=(ay*h.e[k*3+2]-az*h.e[k*3+1])/length,ey=(az*h.e[k*3]-ax*h.e[k*3+2])/length,ez=(ax*h.e[k*3+1]-ay*h.e[k*3])/length;const q=ex*ex+ey*ey+ez*ez;if(q<1e-4)continue;
    let g=1/Math.sqrt(q);if((a[0]-h.c[0])*ex+(a[1]-h.c[1])*ey+(a[2]-h.c[2])*ez<0)g=-g;ex*=g;ey*=g;ez*=g;
    const s=ex*a[0]+ey*a[1]+ez*a[2]+supportMin(h,-ex,-ey,-ez);if(s>best+.002){best=distance=s;nx=ex;ny=ey;nz=ez;}}
  }
 }
 normal(-nx,-ny,-nz);
 if(!point){
  // Lying on a face: the ends of the core over that face give two points.
  let f=-1,most=.995;for(let k=0;k<6;k++){const p=h.n[k*3]*nx+h.n[k*3+1]*ny+h.n[k*3+2]*nz;if(p>most){most=p;f=k;}}
  if(f>=0){let lo=0,hi=1;const fx=h.n[f*3],fy=h.n[f*3+1],fz=h.n[f*3+2];
   for(let k=0;k<4;k++){const u=FACES[f*4+k]*3,w=FACES[f*4+(k+1&3)]*3,v=h.v,ex=v[w]-v[u],ey=v[w+1]-v[u+1],ez=v[w+2]-v[u+2],sx=ey*fz-ez*fy,sy=ez*fx-ex*fz,sz=ex*fy-ey*fx;
    const limit=sx*v[u]+sy*v[u+1]+sz*v[u+2],p=sx*a[0]+sy*a[1]+sz*a[2]-limit,q=sx*a[3]+sy*a[4]+sz*a[5]-limit;
    if(p>0&&q>0){lo=1;hi=0;break;}if(p>0)lo=Math.max(lo,p/(p-q));else if(q>0)hi=Math.min(hi,p/(p-q));}
   if(hi-lo>.02){normal(-fx,-fy,-fz);
    for(let k=0;k<2;k++){const t=k?hi:lo,px=a[0]+ax*t,py=a[1]+ay*t,pz=a[2]+az*t,s=fx*px+fy*py+fz*pz-h.d[f]-r;if(s<=margin){const m=r+s/2;put(px-fx*m,py-fy*m,pz-fz*m,s);}}
    if(contact.count)return;normal(-nx,-ny,-nz);}
  }
 }
 const s=distance-r;
 if(core)put(x+nx*s/2,y+ny*s/2,z+nz*s/2,s);
 else{ // Core inside: push the deeper end out through the chosen face.
  const p=nx*a[0]+ny*a[1]+nz*a[2],q=nx*a[3]+ny*a[4]+nz*a[5],end=q<p?3:0,m=r+s/2;put(a[end]-nx*m,a[end+1]-ny*m,a[end+2]-nz*m,s);}
}
// ---------------------------------------------------------------- the y=0 floor
const low=new Float64Array(32);
/** A hull on the infinite floor; the normal points down, from the body to the floor. */
export function hullFloor(h:Hull,margin:number):void{
 contact.count=0;let n=0;for(let i=0;i<8;i++){const y=h.v[i*3+1];if(y>margin)continue;const o=n++*4;low[o]=h.v[i*3];low[o+1]=y/2;low[o+2]=h.v[i*3+2];low[o+3]=y;}
 if(!n)return;for(let i=0;i<n*4;i++)reduce[i]=low[i];normal(0,-1,0);emitReduced(n,0,1,0);
}
export function roundFloor(a:Float64Array,r:number,margin:number):void{
 contact.count=0;normal(0,-1,0);const s=a[1]-r,t=a[4]-r;
 if(s<=margin)put(a[0],s/2,a[2],s);
 if((a[0]!==a[3]||a[1]!==a[4]||a[2]!==a[5])&&t<=margin)put(a[3],t/2,a[5],t);
}
