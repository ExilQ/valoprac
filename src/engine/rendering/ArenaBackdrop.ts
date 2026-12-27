import {BufferGeometry,Color,Float32BufferAttribute} from 'three';

/**
 * 13.50 distant scenery outside the training maps.
 *
 * Before: nothing stood behind the outer walls, so every map ended at a bare sky.
 * This builds one vertex-coloured mesh per map (one draw call, no textures, no
 * lights): a ridge line on the horizon and, nearer, the kind of place the map is
 * in. Colours are shaded from the map's sun and mixed toward its horizon by
 * distance here, once, so the scenery stays pale and low in contrast behind the
 * players and costs a flat fill per pixel. It is scenery only: it lies outside the
 * bounds, casts no shadow and takes no part in collision, sight or hits.
 */
export type BackdropKind='city'|'old-town'|'desert'|'alpine'|'jungle'|'coast'|'industrial';
export const MAP_BACKDROPS:Readonly<Record<string,BackdropKind>>={
  split:'city',pearl:'city',ascent:'old-town',haven:'old-town',sunset:'old-town',bind:'desert',fracture:'desert',
  icebox:'alpine',summit:'alpine',abyss:'alpine',lotus:'jungle',breeze:'coast',corrode:'industrial',
  garage:'industrial',long:'old-town',site:'old-town',tower:'old-town',
};
export const backdropKind=(map:string):BackdropKind=>Object.hasOwn(MAP_BACKDROPS,map)?MAP_BACKDROPS[map]:'city';

export interface BackdropOptions {
  /** Playable area: [minX, minZ, width, depth]. */
  bounds:readonly number[];
  seed:number;horizon:number;sunColor:number;
  /** Direction toward the sun. */
  sun:{x:number;y:number;z:number};
}
/** Metres between the edge of the map and the nearest scenery. */
export const BACKDROP_GAP=34;
/** Furthest scenery from the map's edge circle, inside the camera's far plane on every map. */
export const BACKDROP_REACH=120;

interface Theme {ridge:number;ridgeTint:number;snow:boolean;walls:readonly number[];roofs:readonly number[];height:readonly [number,number];count:number}
const THEMES:Readonly<Record<BackdropKind,Theme>>={
  city:{ridge:30,ridgeTint:0x6f8290,snow:false,walls:[0x9aa3a8,0xb5afa4,0x7f8d96,0xa89a8c],roofs:[0x5d676c],height:[24,62],count:46},
  'old-town':{ridge:50,ridgeTint:0x7d8a72,snow:false,walls:[0xcdb595,0xbf9f83,0xd4c5aa,0xb8917a],roofs:[0x9a5f4a,0x8a5a48],height:[17,29],count:50},
  desert:{ridge:52,ridgeTint:0xb08a68,snow:false,walls:[0xcfae84,0xbf9870,0xd9c09a],roofs:[0xb99168],height:[16,27],count:36},
  alpine:{ridge:80,ridgeTint:0x6a7a88,snow:true,walls:[],roofs:[],height:[16,28],count:120},
  jungle:{ridge:62,ridgeTint:0x5c7a5e,snow:false,walls:[],roofs:[],height:[17,30],count:120},
  coast:{ridge:34,ridgeTint:0x7d8f78,snow:false,walls:[0xe0d8c8,0xcfc6b4],roofs:[0xa8735a],height:[16,24],count:22},
  industrial:{ridge:32,ridgeTint:0x7f8587,snow:false,walls:[0x8d9294,0xa39a8c,0x7d878c],roofs:[0x5f6668],height:[20,38],count:36},
};
type P=readonly [number,number,number];

export function arenaBackdrop(kind:BackdropKind,options:BackdropOptions):BufferGeometry{
  const theme=THEMES[kind],[bx,bz,bw,bd]=options.bounds,cx=bx+bw/2,cz=bz+bd/2,edge=Math.hypot(bw,bd)/2,near=edge+BACKDROP_GAP;
  let state=(options.seed*2654435761)>>>0||1;
  const rnd=()=>{state^=state<<13;state>>>=0;state^=state>>>17;state^=state<<5;state>>>=0;return state/4294967296;};
  const pick=<V>(list:readonly V[])=>list[Math.min(list.length-1,Math.floor(rnd()*list.length))];
  const length=Math.hypot(options.sun.x,options.sun.y,options.sun.z)||1,sun=[options.sun.x/length,options.sun.y/length,options.sun.z/length];
  const horizon=new Color(options.horizon),warm=new Color(options.sunColor);
  const positions:number[]=[],colors:number[]=[],shade=new Color();
  /** Flat-shaded triangle fan of a convex face; `lift` lightens or darkens the paint. */
  const face=(points:readonly P[],paint:Color,lift=1)=>{
    const [a,b,c]=points,ux=b[0]-a[0],uy=b[1]-a[1],uz=b[2]-a[2],vx=c[0]-a[0],vy=c[1]-a[1],vz=c[2]-a[2];
    let nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;const l=Math.hypot(nx,ny,nz)||1;nx/=l;ny/=l;nz/=l;
    const direct=Math.max(0,nx*sun[0]+ny*sun[1]+nz*sun[2]),light=(.5+.12*ny+.62*direct)*lift;
    // Air between the map and the scenery: from a quarter at the nearest row to two thirds at the ridge.
    const away=Math.hypot(a[0]-cx,a[2]-cz)-near,haze=Math.min(.68,.24+.44*Math.max(0,away)/(BACKDROP_REACH-BACKDROP_GAP));
    shade.copy(paint).multiplyScalar(light).lerp(warm,.05*direct).lerp(horizon,haze);
    for(let i=1;i<points.length-1;i++)for(const p of [points[0],points[i],points[i+1]]){positions.push(p[0],p[1],p[2]);colors.push(shade.r,shade.g,shade.b);}
  };
  /** Turns local (right, up, toward the map) coordinates at a place on the ring into the world. */
  const placeAt=(angle:number,radius:number,turn:number)=>{
    const x=cx+Math.cos(angle)*radius,z=cz+Math.sin(angle)*radius,yaw=Math.atan2(cx-x,cz-z)+turn,s=Math.sin(yaw),c=Math.cos(yaw);
    return (u:number,y:number,v:number):P=>[x+u*c+v*s,y,z-u*s+v*c];
  };
  type Place=ReturnType<typeof placeAt>;
  const box=(at:Place,u0:number,u1:number,y0:number,y1:number,v0:number,v1:number,paint:Color,roof=paint)=>{
    face([at(u0,y0,v1),at(u1,y0,v1),at(u1,y1,v1),at(u0,y1,v1)],paint);
    face([at(u1,y0,v1),at(u1,y0,v0),at(u1,y1,v0),at(u1,y1,v1)],paint);
    face([at(u0,y0,v0),at(u0,y0,v1),at(u0,y1,v1),at(u0,y1,v0)],paint);
    face([at(u0,y1,v1),at(u1,y1,v1),at(u1,y1,v0),at(u0,y1,v0)],roof);
  };
  const column=(at:Place,u:number,v:number,y0:number,y1:number,r0:number,r1:number,paint:Color,sides=9)=>{
    for(let i=0;i<sides;i++){const a=i/sides*Math.PI*2,b=(i+1)/sides*Math.PI*2;
      const low0=at(u+Math.sin(a)*r0,y0,v+Math.cos(a)*r0),low1=at(u+Math.sin(b)*r0,y0,v+Math.cos(b)*r0);
      const top1=at(u+Math.sin(b)*r1,y1,v+Math.cos(b)*r1),top0=at(u+Math.sin(a)*r1,y1,v+Math.cos(a)*r1);
      face(r1>.01?[low0,low1,top1,top0]:[low0,low1,top0],paint);}
  };
  const dome=(at:Place,u:number,v:number,y:number,r:number,paint:Color,rings=4,sides=10)=>{
    for(let k=0;k<rings;k++){const a=k/rings*Math.PI/2,b=(k+1)/rings*Math.PI/2;column(at,u,v,y+Math.sin(a)*r,y+Math.sin(b)*r,Math.cos(a)*r,k===rings-1?0:Math.cos(b)*r,paint,sides);}
  };
  /** Windows on the front and one side: ribbons on tall blocks, single openings on low ones. */
  const windows=(at:Place,w:number,d:number,h:number,paint:Color,ribbon:boolean)=>{
    const dark=paint.clone().multiplyScalar(.5),floor=ribbon?3.4:3.6,out=.12;
    for(let y=h-floor;y>4;y-=floor){
      if(ribbon){
        face([at(-w/2+.8,y,d/2+out),at(w/2-.8,y,d/2+out),at(w/2-.8,y+1.7,d/2+out),at(-w/2+.8,y+1.7,d/2+out)],dark);
        for(const s of [-1,1]){const u=s*(w/2+out),a=at(u,y,s*(d/2-.8)),b=at(u,y,-s*(d/2-.8)),c=at(u,y+1.7,-s*(d/2-.8)),e=at(u,y+1.7,s*(d/2-.8));face([a,b,c,e],dark);}
      }else for(let u=-w/2+1.7;u<w/2-1;u+=3)face([at(u-.55,y,d/2+out),at(u+.55,y,d/2+out),at(u+.55,y+1.8,d/2+out),at(u-.55,y+1.8,d/2+out)],dark);
    }
  };

  // Two ridge lines, drawn as facets so slopes toward the sun catch light.
  const ridge=(radius:number,height:number,paint:Color,phase:number)=>{
    const n=72,tops:P[]=[],mids:P[]=[],feet:P[]=[],waves=[2,3,5,9,14,23].map(k=>({k,p:rnd()*Math.PI*2+phase,a:1/Math.sqrt(k)}));
    for(let i=0;i<n;i++){
      const a=i/n*Math.PI*2;let s=0,t=0;for(const w of waves){s+=Math.sin(a*w.k+w.p)*w.a;t+=w.a;}
      const y=height*(.62+.42*s/t+(theme.snow?.22*(rnd()-.35):.05*(rnd()-.5))),r=radius+(rnd()-.5)*4,ar=a+(rnd()-.5)*.03;
      const put=(rr:number,yy:number,aa:number):P=>[cx+Math.cos(aa)*rr,yy,cz+Math.sin(aa)*rr];
      tops.push(put(r,y,a));mids.push(put(r-7-rnd()*4,y*(.55+rnd()*.12),ar));feet.push(put(r-18,-2,a));
    }
    const cap=new Color(0xf2f6fa);
    for(let i=0;i<n;i++){const j=(i+1)%n,high=(tops[i][1]+tops[j][1])/2>height*.6;
      face([mids[j],tops[j],tops[i]],theme.snow&&high?cap:paint);face([mids[j],tops[i],mids[i]],theme.snow&&high&&i%3!==0?cap:paint,.97);
      face([feet[j],mids[j],mids[i]],paint,.94);face([feet[j],mids[i],feet[i]],paint,.92);}
  };
  const far=edge+BACKDROP_REACH,ridgePaint=new Color(theme.ridgeTint);
  ridge(far,theme.ridge,ridgePaint,0);
  if(kind!=='coast')ridge(far-24,theme.ridge*.62,ridgePaint.clone().multiplyScalar(.86),1.7);
  // A ground skirt closes the gap between the outer walls and the scenery. It starts under the map's floor,
  // so no sky shows beside the straight walls of a map narrower than its circle.
  const under=Math.min(bw,bd)*.45;
  const ground=kind==='coast'?new Color(0x4f8fa6):kind==='alpine'?new Color(0xc9d3da):ridgePaint.clone().lerp(new Color(theme.walls[0]??theme.ridgeTint),.4);
  for(let i=0;i<40;i++){const a=i/40*Math.PI*2,b=(i+1)/40*Math.PI*2;
    const at=(r:number,angle:number):P=>[cx+Math.cos(angle)*r,-1.5,cz+Math.sin(angle)*r];
    for(const [r0,r1] of [[under,near],[near,near+40],[near+40,far]] as const)face([at(r1,b),at(r1,a),at(r0,a),at(r0,b)],ground);}

  const tree=(at:Place,h:number,conifer:boolean)=>{
    if(conifer){const green=new Color(0x4d6458).multiplyScalar(.8+rnd()*.4);
      for(let k=0;k<3;k++)column(at,0,0,h*(.14+k*.25),h*(.52+k*.24),h*(.2-k*.05),0,green,7);
      return;}
    const green=new Color(0x5a7a4c).multiplyScalar(.75+rnd()*.5),r=h*(.3+rnd()*.12);
    column(at,0,0,-1,h*.6,h*.035,h*.03,new Color(0x7a6a55),5);
    for(let k=0;k<3;k++){const u=(rnd()-.5)*r*1.5,y=h*(.52+rnd()*.2),s=r*(.7+rnd()*.35);dome(at,u,(rnd()-.5)*r,y,s,green,3,7);column(at,u,0,y-s*.35,y,s*.6,s,green.clone().multiplyScalar(.8),7);}
  };
  const building=(at:Place,w:number,d:number,h:number)=>{
    const paint=new Color(pick(theme.walls)).multiplyScalar(.9+rnd()*.2),roof=new Color(pick(theme.roofs));
    box(at,-w/2,w/2,-2,h,-d/2,d/2,paint,kind==='city'||kind==='industrial'?roof:paint);
    windows(at,w,d,h,paint,kind==='city'&&h>30);
    if(kind==='city'){
      // A set-back top floor, and a mast on the tallest blocks.
      if(rnd()<.6)box(at,-w*.28,w*.28,h,h+2.6,-d*.28,d*.28,paint.clone().multiplyScalar(.85),roof);
      if(h>46)column(at,w*.12,0,h,h+8,.22,.1,roof,5);
    }else if(kind==='old-town'||kind==='coast'){
      const rise=w*.2,e=.6;
      face([at(-w/2-e,h,d/2+e),at(w/2+e,h,d/2+e),at(w/2+e,h+rise,0),at(-w/2-e,h+rise,0)],roof);
      face([at(w/2+e,h,-d/2-e),at(-w/2-e,h,-d/2-e),at(-w/2-e,h+rise,0),at(w/2+e,h+rise,0)],roof);
      face([at(w/2,h,d/2),at(w/2,h,-d/2),at(w/2,h+rise,0)],paint);face([at(-w/2,h,-d/2),at(-w/2,h,d/2),at(-w/2,h+rise,0)],paint);
    }else if(kind==='desert'){
      if(rnd()<.35)dome(at,0,0,h,Math.min(w,d)*.36,roof);
      else box(at,-w/2-.2,w/2+.2,h,h+.9,-d/2-.2,d/2+.2,paint.clone().multiplyScalar(.93));
    }
  };
  for(let i=0;i<theme.count;i++){
    const angle=(i+.15+rnd()*.7)/theme.count*Math.PI*2*(theme.count>60?3:2),depth=rnd(),radius=near+depth*(theme.count>60?46:40);
    const at=placeAt(angle,radius,(rnd()-.5)*.7),[low,high]=theme.height,h=(low+(high-low)*Math.pow(rnd(),1.7))*(.85+.3*depth);
    if(!theme.walls.length){tree(at,h,kind==='alpine');continue;}
    const w=9+rnd()*9,d=8+rnd()*6;
    if(kind==='industrial'&&i%3===0){
      const steel=new Color(0x8f979a);
      if(i%2){column(at,0,0,-2,h+14,1.7,1.1,new Color(0xb49a88),10);column(at,0,0,h+9,h+11.5,1.38,1.32,new Color(0x9a5b4c),10);}
      else{column(at,0,0,-2,h*.72,5.4,5.4,steel,14);dome(at,0,0,h*.72,5.4,steel);}
      continue;
    }
    if(kind==='old-town'&&i%11===5){
      // A plain bell tower with a pointed roof.
      const paint=new Color(theme.walls[2]),tall=h+11;box(at,-2.4,2.4,-2,tall,-2.4,2.4,paint);windows(at,4.8,4.8,tall,paint,false);
      column(at,0,0,tall,tall+5,3.5,0,new Color(theme.roofs[0]),4);continue;
    }
    if(kind==='coast'&&i%2){tree(at,h*.8,false);continue;}
    building(at,w,d,h);
    if((kind==='old-town'||kind==='city')&&i%4===1)tree(placeAt(angle+.07,near-6+rnd()*4,0),9+rnd()*4,false);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.computeBoundingSphere();
  return geometry;
}
