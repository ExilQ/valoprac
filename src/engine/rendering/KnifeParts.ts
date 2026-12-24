import * as T from 'three';

/**
 * 13.32: shape tools for the knives and swords (KnifeDesigns). Every part is a closed solid collected as plain
 * triangles; a design is then merged into one mesh per material, so a blade with a fuller, a hamon, pins and a
 * hundred turns of cord still draws in a handful of calls.
 * Metres, knife-local axes as in KnifeView: -z is the blade, +z the handle, +y the spine side, x the thickness.
 */
export type Point=[z:number,y:number];
export type Material=T.Material;
type Vec=T.Vector3;
export const V=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const {clamp,lerp,smoothstep}=T.MathUtils;

/** y(z) through points given in any order of z: straight between them, or a smooth monotone curve. */
export function along(points:readonly Point[],smooth=false):(z:number)=>number{
  const p=[...points].sort((a,b)=>a[0]-b[0]),n=p.length,slope=p.slice(1).map((q,i)=>(q[1]-p[i][1])/(q[0]-p[i][0]));
  const tangent=p.map((_,i)=>i===0?slope[0]:i===n-1?slope[n-2]:slope[i-1]*slope[i]<=0?0:2*slope[i-1]*slope[i]/(slope[i-1]+slope[i]));
  return z=>{if(z<=p[0][0])return p[0][1];if(z>=p[n-1][0])return p[n-1][1];
    let i=0;while(z>p[i+1][0])i++;
    const h=p[i+1][0]-p[i][0],u=(z-p[i][0])/h;if(!smooth)return lerp(p[i][1],p[i+1][1],u);
    const u2=u*u,u3=u2*u;return (2*u3-3*u2+1)*p[i][1]+(u3-2*u2+u)*h*tangent[i]+(3*u2-2*u3)*p[i+1][1]+(u3-u2)*h*tangent[i+1];};
}
/** Evenly spaced values from a to b, with the given extra values (corners of an outline) put in exactly. */
export function steps(a:number,b:number,count:number,corners:readonly number[]=[]):number[]{
  const lo=Math.min(a,b),hi=Math.max(a,b),gap=(hi-lo)/count*.35,fixed=corners.filter(c=>c>lo&&c<hi);
  const even=Array.from({length:count+1},(_,i)=>a+(b-a)*i/count).filter((v,i)=>i===0||i===count||!fixed.some(c=>Math.abs(c-v)<gap));
  return [...even,...fixed].sort((p,q)=>a<b?p-q:q-p);
}
/** A ramp: 0 before a, 1 after b (a may be larger than b). */
export const ramp=(a:number,b:number,v:number)=>a<b?smoothstep(v,a,b):1-smoothstep(v,b,a);
/** Repeatable noise in 0..1, for chipped stone and horn. */
export const noise=(n:number)=>{const s=Math.sin(n*127.1+311.7)*43758.5453;return s-Math.floor(s);};

/** Points of the blade at one station, from the spine (f 0) to the edge (f 1), with the half thickness there. */
export type SectionKey=readonly [f:number,half:number];
export interface BladeSpec {
  /** Stations from the root to the point. */
  at:readonly number[];
  spine:(t:number)=>Point;
  edge:(t:number)=>Point;
  section:(t:number)=>readonly SectionKey[];
  /** Finish of the band that starts at key `k`, `u` 0..1 along the blade; -1 is the spine, the last key the edge. */
  finish:(k:number,u:number,t:number)=>Material;
  crease?:number;
  /** Extra half thickness per vertex (knapped stone). */
  rough?:(t:number,k:number,side:number)=>number;
}
/** Point on a blade's surface: station, fraction from spine to edge, side (1 right, -1 left), distance off it. */
export type BladeSurface=(t:number,f:number,side:number,lift?:number)=>Vec;
export interface GripSpec {
  from:number;to:number;
  /** Half width (x) and half height (y) along z. */
  half:(z:number)=>readonly [x:number,y:number];
  mat:Material;
  /** 2 is oval, larger is boxier. */
  square?:number;
  centre?:(z:number)=>number;
  around?:number;rows?:number;
  /** Height added to the surface at an angle (0 = +x, quarter turn = +y) and z. */
  relief?:(angle:number,z:number)=>number;
  crease?:number;
}
/** Point on a grip at an angle and z, `lift` off the surface. */
export type GripSurface=(angle:number,z:number,lift?:number)=>Vec;

interface Bucket {position:number[];normal:number[];color:number[];}
export class KnifeBuilder {
  private readonly buckets=new Map<Material,Bucket>();
  /** Tint of the parts added while it is set, by position: fades along a blade, dark where parts meet. */
  shade:((p:Vec)=>T.Color|number)|null=null;

  /** Moves every point of the parts added while it is set (a blade drawn at one size, forged at another). */
  warp:((p:Vec)=>Vec)|null=null;

  /** Add a closed solid: vertices, triangles and the finish of each triangle. Turned right side out by its volume. */
  solid(vertices:readonly Vec[],triangles:readonly (readonly [number,number,number])[],mat:Material|((triangle:number)=>Material),crease=.6){
    const warp=this.warp;if(warp)vertices=vertices.map(p=>warp(p.clone()));
    let volume=0;const c=new T.Vector3();
    for(const [i,j,k] of triangles)volume+=vertices[i].dot(c.crossVectors(vertices[j],vertices[k]));
    const faces=volume<0?triangles.map(([i,j,k])=>[i,k,j] as const):triangles;
    // Creased normals: a corner averages the faces round its vertex that lean less than `crease` from its own.
    const key=new Map<string,number>(),id=vertices.map(v=>{const s=`${Math.round(v.x*1e6)},${Math.round(v.y*1e6)},${Math.round(v.z*1e6)}`;
      let n=key.get(s);if(n===undefined)key.set(s,n=key.size);return n;});
    const normals=faces.map(([i,j,k])=>new T.Vector3().crossVectors(vertices[j].clone().sub(vertices[i]),vertices[k].clone().sub(vertices[i])));
    const unit=normals.map(n=>n.clone().normalize()),round:number[][]=Array.from({length:key.size},()=>[]);
    faces.forEach((f,t)=>{if(normals[t].lengthSq()>1e-22)for(const i of f)round[id[i]].push(t);});
    const limit=Math.cos(crease),sum=new T.Vector3();
    faces.forEach((f,t)=>{if(normals[t].lengthSq()<=1e-22)return;
      const m=typeof mat==='function'?mat(t):mat;let b=this.buckets.get(m);if(!b)this.buckets.set(m,b={position:[],normal:[],color:[]});
      for(const i of f){sum.set(0,0,0);for(const o of round[id[i]])if(unit[o].dot(unit[t])>limit)sum.add(normals[o]);
        sum.normalize();b.position.push(vertices[i].x,vertices[i].y,vertices[i].z);b.normal.push(sum.x,sum.y,sum.z);
        const c=this.shade?.(vertices[i])??1;if(typeof c==='number')b.color.push(c,c,c);else b.color.push(c.r,c.g,c.b);}});
  }

  /** Skin over closed rings of equal length, capped at both ends. */
  loft(rings:readonly (readonly Vec[])[],mat:Material|((ring:number,side:number)=>Material),crease=.6){
    const n=rings[0].length,vertices=rings.flat(),triangles:[number,number,number][]=[],where:[number,number][]=[];
    for(let r=0;r<rings.length-1;r++)for(let j=0;j<n;j++){const a=r*n+j,b=r*n+(j+1)%n;triangles.push([a,b,a+n],[b,b+n,a+n]);where.push([r,j],[r,j]);}
    for(const r of [0,rings.length-1]){const centre=rings[r].reduce((s,p)=>s.add(p),new T.Vector3()).multiplyScalar(1/n),c=vertices.push(centre)-1;
      for(let j=0;j<n;j++){const a=r*n+j,b=r*n+(j+1)%n;triangles.push(r?[a,b,c]:[b,a,c]);where.push([Math.min(r,rings.length-2),j]);}}
    this.solid(vertices,triangles,typeof mat==='function'?t=>mat(...where[t]):mat,crease);
  }

  /** Ground blade: the same section keys swept from the root to the point, each band with its own finish. */
  blade(s:BladeSpec):BladeSurface{
    const keys=s.at.map(s.section),K=keys[0].length,on=(t:number,f:number)=>{const [a,b]=s.spine(t),[c,d]=s.edge(t);return [lerp(a,c,f),lerp(b,d,f)] as const;};
    const rings=s.at.map((t,i)=>{const side=(k:number,x:number)=>{const [f,h]=keys[i][k],[z,y]=on(t,f);const half=h+(s.rough?.(t,k,x)??0);
      // A cutting edge closes to a line: a face a hair wide catches the light in stray dots along the blade.
      return V(half<.00012?0:x*half,y,z);};
      return [...Array.from({length:K},(_,k)=>side(k,1)),...Array.from({length:K},(_,k)=>side(K-1-k,-1))];});
    const last=s.at.length-1;
    this.loft(rings,(r,j)=>s.finish(j<K-1?j:j===K-1?K-1:j===2*K-1?-1:2*K-2-j,(r+.5)/last,(s.at[r]+s.at[r+1])/2),s.crease??.3);
    return (t,f,side,lift=0)=>{const row=s.section(t),[z,y]=on(t,f);let k=0;while(k<K-2&&f>row[k+1][0])k++;
      const [f0,h0]=row[k],[f1,h1]=row[k+1];return V(side*(lerp(h0,h1,f1>f0?clamp((f-f0)/(f1-f0),0,1):0)+lift),y,z);};
  }

  /** Handle or collar: a rounded section along z with optional relief. */
  grip(s:GripSpec):GripSurface{
    const e=2/(s.square??2.3),around=s.around??30,rows=s.rows??24;
    const at:GripSurface=(a,z,lift=0)=>{const [hx,hy]=s.half(z),c=Math.cos(a),n=Math.sin(a),off=lift+(s.relief?.(a,z)??0);
      return V(Math.sign(c)*Math.abs(c)**e*(hx+off),(s.centre?.(z)??0)+Math.sign(n)*Math.abs(n)**e*(hy+off),z);};
    this.loft(Array.from({length:rows+1},(_,r)=>{const z=lerp(s.from,s.to,r/rows);return Array.from({length:around},(_,j)=>at(j/around*Math.PI*2,z));}),s.mat,s.crease??.7);
    return at;
  }

  /** Turned part along z from [z, radius] keys; `oval` squeezes it in x and y. */
  turned(keys:readonly (readonly [z:number,r:number])[],mat:Material|((ring:number)=>Material),o:{oval?:[number,number];y?:number;sides?:number;turn?:number}={}){
    const n=o.sides??24,[sx,sy]=o.oval??[1,1];
    this.loft(keys.map(([z,r])=>Array.from({length:n},(_,j)=>{const a=(o.turn??0)+j/n*Math.PI*2;return V(Math.cos(a)*r*sx,(o.y??0)+Math.sin(a)*r*sy,z);})),mat,.45);
  }
  /** Turned part across the knife (pins, bosses, wheel pommels) from [x, radius] keys. */
  boss(keys:readonly (readonly [x:number,r:number])[],z:number,y:number,mat:Material|((ring:number)=>Material),sides=16,turn=0){
    this.loft(keys.map(([x,r])=>Array.from({length:sides},(_,j)=>{const a=turn+j/sides*Math.PI*2;return V(x,y+Math.sin(a)*r,z+Math.cos(a)*r);})),mat,.45);
  }
  /** The same screw or stud on both faces, `x` where its foot sits, `h` how far it stands off. */
  studs(z:number,y:number,x:number,r:number,h:number,mat:Material,recess?:Material){
    for(const s of [1,-1]){this.boss([[s*(x-.0006),r],[s*(x+h*.55),r],[s*(x+h),r*.8]],z,y,mat,16);
      if(recess)this.boss([[s*(x+h*.4),r*.48],[s*(x+h+.00012),r*.48]],z,y,recess,6);}
  }

  private extrude(shape:T.Shape,holes:readonly T.Path[],depth:number,bevel:number,place:T.Matrix4,mat:Material,crease:number){
    shape.holes.push(...holes);
    const b=Math.min(bevel,depth*.45),g=new T.ExtrudeGeometry(shape,{depth:depth-b*2,bevelEnabled:b>0,bevelSize:b,bevelOffset:-b,bevelThickness:b,bevelSegments:b>.0012?2:1,curveSegments:8,steps:1});
    g.translate(0,0,-(depth-b*2)/2);g.applyMatrix4(place);
    const p=g.getAttribute('position'),vertices=Array.from({length:p.count},(_,i)=>new T.Vector3().fromBufferAttribute(p,i));g.dispose();
    this.solid(vertices,Array.from({length:p.count/3},(_,t)=>[t*3,t*3+1,t*3+2] as [number,number,number]),mat,crease);
  }
  /** Flat part seen from the side: an outline (z, y), `width` thick, centred on x. */
  plate(points:readonly Point[],width:number,mat:Material,o:{x?:number;holes?:readonly (readonly Point[])[];bevel?:number;crease?:number}={}){
    const path=(p:readonly Point[])=>p.map(([z,y])=>new T.Vector2(-z,y));
    this.extrude(new T.Shape(path(points)),(o.holes??[]).map(h=>new T.Path(path(h))),width,o.bevel??.0006,
      new T.Matrix4().makeRotationY(Math.PI/2).setPosition(o.x??0,0,0),mat,o.crease??.5);
  }
  /** Flat part seen from the front (guards): an outline (x, y) between two z. */
  slab(points:readonly Point[],z0:number,z1:number,mat:Material,o:{holes?:readonly (readonly Point[])[];bevel?:number;crease?:number}={}){
    const path=(p:readonly Point[])=>p.map(([x,y])=>new T.Vector2(x,y));
    this.extrude(new T.Shape(path(points)),(o.holes??[]).map(h=>new T.Path(path(h))),Math.abs(z1-z0),o.bevel??.0007,new T.Matrix4().makeTranslation(0,0,(z0+z1)/2),mat,o.crease??.5);
  }
  /** Bar along a path; radii [across, toward `up`] at each point, `up` a direction or one per point. */
  bar(path:readonly Vec[],radii:readonly [number,number]|((u:number)=>readonly [number,number]),mat:Material,o:{up?:Vec|readonly Vec[];sides?:number;closed?:boolean;crease?:number;turn?:number}={}){
    const n=o.sides??8,last=path.length-1,up=o.up??V(1,0,0);
    const rings=path.map((p,i)=>{const t=path[Math.min(last,i+1)].clone().sub(path[Math.max(0,i-1)]).normalize(),ref=up instanceof T.Vector3?up:(up as readonly Vec[])[i];
      const u=ref.clone().addScaledVector(t,-ref.dot(t)).normalize(),w=new T.Vector3().crossVectors(t,u),[a,b]=typeof radii==='function'?radii(i/last):radii;
      return Array.from({length:n},(_,j)=>{const g=(o.turn??(n===4?Math.PI/4:0))+j/n*Math.PI*2;return p.clone().addScaledVector(w,Math.cos(g)*a).addScaledVector(u,Math.sin(g)*b);});});
    this.loft(rings,mat,o.crease??(n<=6?.4:.9));
  }
  /** Ring round the x axis (finger rings) at (z, y). */
  hoop(z:number,y:number,radius:number,tube:readonly [radial:number,x:number],mat:Material,o:{from?:number;to?:number;sides?:number;count?:number;relief?:(a:number)=>number}={}){
    const from=o.from??0,to=o.to??Math.PI*2,whole=to-from>Math.PI*2-1e-6,n=o.count??36,sides=o.sides??10;
    const ring=(a:number)=>Array.from({length:sides},(_,j)=>{const g=j/sides*Math.PI*2+Math.PI/sides,out=Math.cos(g),r=radius+out*tube[0]+(out>.3?o.relief?.(a)??0:0);
      return V(Math.sin(g)*tube[1],y+Math.sin(a)*r,z+Math.cos(a)*r);});
    if(!whole){this.loft(Array.from({length:n+1},(_,i)=>ring(lerp(from,to,i/n))),mat);return;}
    const vertices=Array.from({length:n},(_,i)=>ring(i/n*Math.PI*2)).flat(),triangles:[number,number,number][]=[];
    for(let i=0;i<n;i++)for(let j=0;j<sides;j++){const a=i*sides+j,b=i*sides+(j+1)%sides,c=(i+1)%n*sides+j,d=(i+1)%n*sides+(j+1)%sides;triangles.push([a,b,c],[b,d,c]);}
    this.solid(vertices,triangles,mat);
  }
  /** Cord or ribbon wound round a grip: `turns` signed, [half width, half height] of the strand. */
  wind(surface:GripSurface,from:number,to:number,turns:number,strand:readonly [number,number],mat:Material,o:{phase?:number;lift?:number;sides?:number;perTurn?:number}={}){
    const n=Math.ceil(Math.abs(turns)*(o.perTurn??16)),path:Vec[]=[],up:Vec[]=[];
    for(let i=0;i<=n;i++){const a=(o.phase??0)+turns*Math.PI*2*i/n,z=lerp(from,to,i/n),p=surface(a,z,o.lift??0);path.push(p);up.push(surface(a,z,.01).sub(surface(a,z,0)));}
    this.bar(path,strand,mat,{up,sides:o.sides??6,crease:.9});
  }
  /** Pointed crystal, horn or claw from a foot along a direction. */
  spike(foot:Vec,direction:Vec,length:number,radius:number,mat:Material,o:{sides?:number;shoulder?:number;bend?:Vec;flat?:number}={}){
    const n=o.sides??6,d=direction.clone().normalize(),shoulder=o.shoulder??.7,up=Math.abs(d.x)<.9?V(1,0,0):V(0,1,0),keys=o.bend?[0,.3,.55,.78,1]:[0,shoulder,1];
    const path=keys.map(u=>foot.clone().addScaledVector(d,length*u).add((o.bend??V(0,0,0)).clone().multiplyScalar(u*u)));
    const size=(u:number)=>u>=1?.02:o.bend?1-u**1.6:u<=0?.82:1;
    this.bar(path,u=>{const r=radius*size(keys[Math.round(u*(keys.length-1))]);return [r,r*(o.flat??1)];},mat,{up,sides:n,crease:n<=6?.25:.9});
  }
  /** Cut stone: a faceted bead, half sizes in x, y and z. */
  gem(centre:Vec,half:readonly [number,number,number],mat:Material,sides=8){
    const row=(x:number,r:number,turn:number)=>Array.from({length:sides},(_,j)=>{const a=(j+turn)/sides*Math.PI*2;return V(centre.x+x*half[0],centre.y+Math.sin(a)*r*half[1],
      centre.z+Math.cos(a)*r*half[2]);});
    this.loft([row(-1,.5,0),row(-.55,.86,.5),row(0,1,0),row(.55,.86,.5),row(1,.5,0)],mat,.15);
  }
  ball(centre:Vec,half:readonly [number,number,number],mat:Material,sides=14){
    const rows=8,ring=(k:number)=>{const p=Math.PI*clamp(k/rows,.02,.98);return Array.from({length:sides},(_,j)=>{const a=j/sides*Math.PI*2;
      return V(centre.x-Math.cos(p)*half[0],centre.y+Math.sin(p)*Math.sin(a)*half[1],centre.z+Math.sin(p)*Math.cos(a)*half[2]);});};
    this.loft(Array.from({length:rows+1},(_,k)=>ring(k)),mat,1.2);
  }
  /** Raised or inlaid line on both faces of a blade: points as [station, fraction], half width in metres. */
  inlay(surface:BladeSurface,points:readonly (readonly [t:number,f:number])[],width:number|((u:number)=>number),mat:Material,o:{lift?:number;depth?:number;sides?:readonly number[]}={}){
    const depth=o.depth??.0003;
    for(const s of o.sides??[1,-1])this.bar(points.map(([t,f])=>surface(t,f,s,o.lift??0)),u=>[typeof width==='function'?width(u):width,depth],mat,{sides:4,up:V(1,0,0)});
  }

  /** One geometry per finish. */
  geometries():[Material,T.BufferGeometry][]{
    return [...this.buckets].map(([m,b])=>{const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(b.position,3));
      g.setAttribute('normal',new T.Float32BufferAttribute(b.normal,3));
      if((m as T.MeshStandardMaterial).vertexColors)g.setAttribute('color',new T.Float32BufferAttribute(b.color,3));return [m,g];});
  }
}
