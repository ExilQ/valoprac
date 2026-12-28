import type {Obstacle} from '../world/obstacle';
/**
 * Convex hull with the topology of a box: eight vertices, six quads. A ramp is
 * the same solid with a sloped top, so one collision routine covers both; the
 * low side of a ramp that starts at its base is a quad of zero height, whose
 * plane is still a valid supporting plane.
 *
 * Vertex i has bit 1 set for +x, 2 for +y and 4 for +z. Face 2k+s looks along
 * axis k, negative (s=0) or positive (s=1).
 */
export class Hull {
 readonly v=new Float64Array(24);
 /** Outward unit normals and offsets: a point p is inside when n.p <= d for every face. */
 readonly n=new Float64Array(18);readonly d=new Float64Array(6);
 /** Unit edge directions; a ramp has a fourth one along its slope. */
 readonly e=new Float64Array(12);edges=3;
 readonly c=new Float64Array(3);
 /** Half extents along e[0..2]. Only meaningful when `box` is true. */
 readonly h=new Float64Array(3);box=true;
 /** Oriented box from a centre, a rotation matrix (rows at m[at..at+9)) and half extents. */
 setBox(cx:number,cy:number,cz:number,m:Float64Array,at:number,hx:number,hy:number,hz:number){
  const {v,n,d,e,c,h}=this;c[0]=cx;c[1]=cy;c[2]=cz;h[0]=hx;h[1]=hy;h[2]=hz;this.box=true;this.edges=3;
  for(let k=0;k<3;k++){const x=m[at+k],y=m[at+3+k],z=m[at+6+k],p=x*cx+y*cy+z*cz,i=k*6;
   e[k*3]=x;e[k*3+1]=y;e[k*3+2]=z;n[i]=-x;n[i+1]=-y;n[i+2]=-z;n[i+3]=x;n[i+4]=y;n[i+5]=z;d[k*2]=h[k]-p;d[k*2+1]=h[k]+p;}
  for(let i=0;i<8;i++){const a=i&1?hx:-hx,b=i&2?hy:-hy,g=i&4?hz:-hz;
   v[i*3]=cx+e[0]*a+e[3]*b+e[6]*g;v[i*3+1]=cy+e[1]*a+e[4]*b+e[7]*g;v[i*3+2]=cz+e[2]*a+e[5]*b+e[8]*g;}
  return this;
 }
 /** A static obstacle: an axis-aligned box or the solid under a ramp plane. */
 setObstacle(o:Obstacle){
  const a=o.box.min,b=o.box.max;
  this.setBox((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,IDENTITY,0,(b.x-a.x)/2,(b.y-a.y)/2,(b.z-a.z)/2);
  const r=o.ramp;if(!r)return this;
  const {v,n,d,e}=this,low=Math.max(a.y,Math.min(r.low,r.high)),high=Math.max(low,Math.max(r.low,r.high)),bit=r.axis==='x'?1:4,up=(r.high>=r.low)===(r.ascending===1);
  for(let i=0;i<8;i++)if(i&2)v[i*3+1]=((i&bit)!==0)===up?high:low;
  const run=r.axis==='x'?b.x-a.x:b.z-a.z,rise=up?high-low:low-high,length=Math.sqrt(run*run+rise*rise)||1,s=rise/length,k=run/length;
  const nx=r.axis==='x'?-s:0,nz=r.axis==='z'?-s:0;
  n[9]=nx;n[10]=k;n[11]=nz;d[3]=nx*v[6]+k*v[7]+nz*v[8];
  e[9]=r.axis==='x'?k:0;e[10]=s;e[11]=r.axis==='z'?k:0;this.edges=4;this.box=false;
  this.c[1]=(a.y+(low+high)/2)/2;
  return this;
 }
}
const IDENTITY=new Float64Array([1,0,0,0,1,0,0,0,1]);
/** Vertex loops, counter-clockwise seen from outside. */
export const FACES=new Uint8Array([0,4,6,2, 1,3,7,5, 0,1,5,4, 2,6,7,3, 0,2,3,1, 4,5,7,6]);
/** Vertex pairs of the twelve edges. */
export const EDGES=new Uint8Array([0,1, 2,3, 4,5, 6,7, 0,2, 1,3, 4,6, 5,7, 0,4, 1,5, 2,6, 3,7]);
