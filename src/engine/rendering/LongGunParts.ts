import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {HD_UV_MARK,isHdDetail} from './GunDetail';
import {bend,createSidearmTools,gripRings,spline,superPoint,type Point,type Ring,type SidearmTools} from './SidearmParts';
import {buildTrigger,checkerGrip,gripAt,type SidearmGroups,type SidearmMaterials} from './SidearmView';

/**
 * 13.29: shape tools and shared parts for the twelve long guns. The old builder stacked chamfered blocks, so every
 * rifle read as the same box with a different handguard. These work from how the parts are made: turned barrels and
 * scopes, stamped shells with windows cut through the skin, carved stocks whose section changes along the length.
 * Metres; -z is the muzzle, +x the right side.
 */
type M=T.MeshStandardMaterial;
type Parent=T.Group;
/** One cross-section of a hull: z, top, bottom and half width. */
export type Station=readonly [z:number,top:number,bottom:number,half:number];
/** Stock outline drawn from the side; `holes` are cut through it. */
export interface StockSpec {points:Point[];holes?:Point[][];width:number;pad:readonly [front:number,back:number,top:number,bottom:number];padWidth?:number;}
export interface MagazineSpec {length:number;width:number;depth:number;/** Total bend (rad); 0 is straight. */curve:number;style:'steel'|'polymer';}
export type LongGunTools=ReturnType<typeof createLongGunTools>;

export function createLongGunTools(root:T.Group,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,m:SidearmMaterials,o:SidearmGroups){
 const k:SidearmTools=createSidearmTools(root,geometry),hd=isHdDetail();
 /** Knurls, ribs and other slivers: in HD one bevel step instead of three (108 triangles, not 588), as they come by the dozen. */
 const box:SidearmTools['box']=(w,h,d,x,y,z,mat,parent=root)=>{if(!hd||Math.min(w,h,d)>.0036)return k.box(w,h,d,x,y,z,mat,parent);
  const g=new RoundedBoxGeometry(w,h,d,1,Math.min(.0009,Math.min(w,h,d)*.3));g.userData.wearFrame='box';
  const o=k.mesh(g,mat,parent);o.position.set(x,y,z);return o;};
 const bare=(part:T.Mesh)=>{for(const name of ['wearLo','wearHi'])(part.geometry.getAttribute(name).array as Float32Array).fill(0);return part;};
 /** HD: texture coordinates that run round a lofted or turned part without a break. The export picks a projection per
  * triangle by its facing, which cut the wood grain of a curved stock into patches. Ring vertices come `n` at a time,
  * `arc` is the way round at each of them (its last entry the whole girth); end faces keep the projection. */
 const wrap=(part:T.Mesh,n:number,arc:readonly number[],vertices:number,along:'y'|'z')=>{
  if(!hd)return part;const g=part.geometry,index=g.index!,flat=g.toNonIndexed(),uv=flat.getAttribute('uv') as T.BufferAttribute,p=flat.getAttribute('position'),normal=flat.getAttribute('normal');
  if(!uv)return part;
  for(let t=0;t<index.count;t+=3){const ids=[0,1,2].map(c=>index.getX(t+c));if(ids.some(id=>id>=vertices))continue;
   if([0,1,2].some(c=>Math.abs(along==='z'?normal.getZ(t+c):normal.getY(t+c))>.8))continue;
   const seam=ids.some(id=>id%n===0)&&ids.some(id=>id%n===n-1);
   ids.forEach((id,c)=>uv.setXY(t+c,HD_UV_MARK+(along==='z'?p.getZ(t+c):p.getY(t+c)),HD_UV_MARK+arc[seam&&id%n===0?n:id%n]));}
  flat.userData={...g.userData};part.geometry=flat;return part;
 };
 const girth=(ring:Ring)=>{const arc=[0];ring.forEach((a,i)=>{const b=ring[(i+1)%ring.length];arc.push(arc[i]+Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]));});return arc;};
 const wrapLoft=(part:T.Mesh,rings:readonly Ring[],along:'y'|'z')=>wrap(part,rings[0].length,girth(rings[rings.length>>1]),rings.length*rings[0].length,along);
 /** Raised detail: the hands are fitted to the part under it, and it keeps its finish (a worn band as wide as the
  * detail itself would paint it bright all over). */
 const trim=(part:T.Mesh)=>{part.userData.trim=true;return bare(part);};
 const P=(points:Point[],width:number,mat:M,x=0,parent:Parent=root,holes:Point[][]=[],bevel=.0012)=>k.plate(points,width,mat,parent,x,holes,bevel);
 const rect=(z0:number,z1:number,y0:number,y1:number,c=0):Point[]=>c?[[z0+c,y0],[z1-c,y0],[z1,y0+c],[z1,y1-c],[z1-c,y1],[z0+c,y1],[z0,y1-c],[z0,y0+c]]:[[z0,y0],[z1,y0],[z1,y1],[z0,y1]];
 /** Carved or moulded solid: rounded sections between stations, smoothed along the length. `n` 2 is oval, 5 boxy. */
 const hullAt=(stations:readonly Station[],n:number)=>{
  const [top,low,half]=[1,2,3].map(c=>spline(stations.map(s=>[s[0],s[c]] as Point)));
  return (angle:number,z:number,lift=0)=>{const [x,y]=superPoint(angle,half(z)+lift,(top(z)-low(z))/2+lift,n);return new T.Vector3(x,(top(z)+low(z))/2+y,z);};
 };
 const hull=(stations:readonly Station[],n:number,mat:M,parent:Parent=root)=>{
  const at=hullAt(stations,n),around=hd?52:24,steps=hd?7:2,zs:number[]=[];
  for(let i=0;i<stations.length-1;i++)for(let s=0;s<steps;s++)zs.push(stations[i][0]+(stations[i+1][0]-stations[i][0])*s/steps);
  zs.push(stations[stations.length-1][0]);
  const rings:Ring[]=zs.map(z=>Array.from({length:around},(_,i)=>{const p=at(i/around*Math.PI*2,z);return [p.x,p.y,p.z] as [number,number,number];}));
  return wrapLoft(k.loft(rings,mat,parent),rings,'z');
 };
 /** Cut checkering on both sides of a hull. */
 const hullChecker=(stations:readonly Station[],n:number,z:Point,side:Point,rows:number,mat:M,parent:Parent=root)=>{
  const at=hullAt(stations,n),fine=hd?2.6:.62,nu=Math.round(rows*fine),nv=Math.round(rows*fine*(z[1]-z[0])/(hd?.03:.055));
  for(const turn of [0,1])k.checker((u,v)=>at(turn?Math.PI-u:u,v,-.0001),side,z,nu,nv,hd?.00034:.0005,mat,parent);
 };
 /** Turned part along the bore from [z, radius] keys: hard edges at the keys, smooth around. */
 const lathe=(keys:readonly Point[],y:number,mat:M,parent:Parent=root,x=0,sides=20)=>{
  // A side every 2.4 mm round the widest part: the export splits long triangles, so more sides only add weight.
  const widest=Math.max(...keys.map(key=>key[1])),n=hd?T.MathUtils.clamp(Math.ceil(widest*Math.PI*2/.0024/4)*4,24,64):sides,position:number[]=[],index:number[]=[],normal:number[]=[];
  for(let i=0;i<keys.length-1;i++){
   const [za,ra]=keys[i],[zb,rb]=keys[i+1],start=position.length/3,len=Math.hypot(zb-za,rb-ra);if(len<1e-7)continue;
   // Keys run from the back (+z) to the muzzle, outside first: the outward normal is a quarter turn from the profile.
   const nr=(za-zb)/len,nz=(rb-ra)/len;
   for(const [z,r] of [keys[i],keys[i+1]])for(let j=0;j<n;j++){const a=j/n*Math.PI*2;position.push(Math.cos(a)*r,Math.sin(a)*r,z);normal.push(Math.cos(a)*nr,Math.sin(a)*nr,nz);}
   for(let j=0;j<n;j++){const q=(j+1)%n,a=start+j,b=start+q,c=a+n,d=b+n;if(ra>1e-6)index.push(a,b,c);if(rb>1e-6)index.push(b,d,c);}
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(position,3));g.setAttribute('normal',new T.Float32BufferAttribute(normal,3));
  // Face the triangles the way the normals point.
  const [a,b,c]=[0,1,2].map(i=>new T.Vector3().fromArray(position,index[i]*3));
  if(b.sub(a).cross(c.sub(a)).dot(new T.Vector3().fromArray(normal,index[0]*3))<0)for(let i=0;i<index.length;i+=3){const t=index[i];index[i]=index[i+1];index[i+1]=t;}
  g.setIndex(index);g.userData.wearFrame='none';const part=k.mesh(g,mat,parent);part.position.set(x,y,0);
  return wrap(part,n,Array.from({length:n+1},(_,j)=>j/n*Math.PI*2*widest),position.length/3,'z');
 };
 /** Barrel from the receiver to the muzzle with a dark bore and a bright crown. */
 const barrel=(keys:readonly Point[],y:number,mat:M,x=0)=>{const [end,r]=keys[keys.length-1];
  const part=lathe([[keys[0][0],0],...keys,[end-.0008,r*.86],[end-.0008,0]],y,mat,root,x,22);part.name='barrel';
  trim(k.ring(r*.62,r*.16,x,y,end-.0008,m.bright));trim(k.tube(r*.56,end,end-.0012,y,m.dark,root,x,14));return part;};
 /** Sheet or machined body: a core, and side skins with windows cut through them, so openings have real depth. */
 const shell=(outline:Point[],width:number,mat:M,core:M,right:Point[][]=[],left:Point[][]=[],skin=.0022,bevel=.0014)=>{
  const inner=P(outline,width-skin*2+.0004,mat,0,root,[],.0004);
  P(outline,skin,mat,width/2-skin/2,root,right,Math.min(bevel,skin*.3));P(outline,skin,mat,-width/2+skin/2,root,left,Math.min(bevel,skin*.3));
  for(const [windows,s] of [[right,1],[left,-1]] as const)for(const w of windows){const zs=w.map(p=>p[0]),ys=w.map(p=>p[1]);
   trim(P(rect(Math.min(...zs)-.001,Math.max(...zs)+.001,Math.min(...ys)-.001,Math.max(...ys)+.001),.0008,core,s*(width/2-skin+.0001),root,[],0));}
  return inner;
 };
 /** Chamfered section (x, y) for bars along the bore. */
 const section=(w:number,low:number,top:number,c:number,cb=c*.5):Point[]=>[[-w/2,low+cb],[-w/2+cb,low],[w/2-cb,low],[w/2,low+cb],[w/2,top-c],[w/2-c,top],[-w/2+c,top],[-w/2,top-c]];
 /** Rounded-top section, like a pressed dust cover or tubular receiver. */
 const arch=(w:number,low:number,shoulder:number,top:number):Point[]=>{const n=hd?14:6,out:Point[]=[[-w/2,low],[w/2,low]];
  for(let i=0;i<=n;i++){const a=i/n*Math.PI;out.push([Math.cos(a)*w/2,shoulder+(top-shoulder)*Math.sin(a)**.8]);}return out;};
 /** Pressed, rounded cover along the bore. Its folds are no edges, so the finish does not rub off along them. */
 const cover=(w:number,low:number,shoulder:number,top:number,front:number,back:number,mat:M,bevel=.001)=>
  bare(k.bar(arch(w,low,shoulder,top),front,back,mat,undefined,bevel));
 /** MIL-STD-1913 style rail: a dovetail bar under a row of lugs. */
 const rail=(front:number,back:number,y:number,mat:M,parent:Parent=root,height=.009)=>{
  k.bar([[-.0078,y],[.0078,y],[.0078,y+height*.35],[.0106,y+height*.62],[-.0106,y+height*.62],[-.0078,y+height*.35]],front,back,mat,parent,.0003);
  const pitch=.01001,lug=.0048,out:Point[]=[[front,y+height*.55]],n=Math.floor((back-front+.005)/pitch);
  for(let i=0;i<n;i++){const z=front+i*pitch;out.push([z,y+height],[z+lug,y+height],[z+lug,y+height*.62],[Math.min(back,z+pitch),y+height*.62]);}
  const line=out.filter((p,i)=>!i||Math.hypot(p[0]-out[i-1][0],p[1]-out[i-1][1])>1e-6);
  line.push([back,y+height*.55]);P(line,.0212,mat,0,parent,[],.0004);
 };
 /** Slots along a side, as window outlines for `shell`. */
 const slots=(front:number,back:number,count:number,y0:number,y1:number,gap=.008):Point[][]=>{const pitch=(back-front+gap)/count,c=Math.min((y1-y0)*.45,.003);
  return Array.from({length:count},(_,i)=>rect(front+i*pitch,front+i*pitch+pitch-gap,y0,y1,c));};
 /** Pistol grip: oval section, raked, textured, with a cap. The hand holds it where the old one stood. */
 const pistolGrip=(g:number,rbt:number,mat:M,style:'polymer'|'wood',texture:M=mat)=>{
  // Centre line along the firing hand's axis (arsenalGrips): z = g + .034 at y = -.1.
  const c=(y:number)=>.034-(y+.1)*.278,end=rbt-.108;
  const key=(y:number,f:number,b:number,h:number)=>[y,c(y)-f,c(y)+b,h] as [number,number,number,number];
  const shape=gripAt(g,[key(rbt+.008,.024,.024,.0125),key(rbt-.012,.0265,.0258,.0136),key(rbt-.034,.027,.0262,.0155),key(rbt-.062,.0262,.0262,.0164),key(rbt-.09,.0262,.0262,.0162),
   key(end,.0282,.0262,.0168)],style==='wood'?2.3:2.4);
  const rings=gripRings(shape),body=k.loft(rings,mat);body.name='grip';wrapLoft(body,rings,'y');
  checkerGrip(k,shape,[end+.012,rbt-.034],[-.95,.95],texture,style==='wood'?hd?14:9:hd?11:8,hd?.00034:.0005,style==='polymer');
  const z=g+c(end);
  const cap=(y:number,grow:number):Ring=>Array.from({length:hd?64:24},(_,i)=>{const [x,d]=superPoint(i/(hd?64:24)*Math.PI*2,.0168+grow,.0272+grow,2.7);return [x,y,z-.001+d];});
  trim(k.loft([cap(end+.0012,.0004),cap(end,.0009),cap(end-.0024,.0006),cap(end-.0036,-.0014)],style==='wood'?m.dark:mat));
  trim(box(.0055,.0006,.0055,0,end-.0036,z,m.pin));
 };
 /** Trigger guard band and the trigger, at the place the index finger is fitted to. */
 const triggerGuard=(g:number,rbt:number,mat:M,width=.0105,round=false)=>{
  const f=g-.089,y=rbt;
  const outer:Point[]=round?bend([[f,y+.003],[f+.001,y-.018],[f+.01,y-.035],[f+.028,y-.046],[f+.05,y-.047],[f+.07,y-.042],[f+.083,y-.028],[f+.088,y+.003]])
   :[[f,y+.003],...bend([[f+.001,y-.02],[f+.004,y-.036],[f+.012,y-.0435],[f+.03,y-.0465]]),...bend([[f+.056,y-.0465],[f+.072,y-.0405],[f+.082,y-.028],[f+.088,y+.003]])];
  const inner:Point[]=round?bend([[f+.0042,y+.001],[f+.0052,y-.0165],[f+.013,y-.0318],[f+.029,y-.042],[f+.049,y-.043],[f+.067,y-.0385],[f+.0785,y-.0255],[f+.083,y+.001]])
   :[[f+.0045,y+.001],...bend([[f+.0052,y-.0195],[f+.0076,y-.0338],[f+.0138,y-.0395],[f+.031,y-.0425]]),...bend([[f+.055,y-.0425],[f+.069,y-.0372],[f+.078,y-.026],[f+.083,y+.001]])];
  P(outer,width,mat,0,root,[inner],.0011).name='trigger guard';
  buildTrigger(k,g-.042,rbt-(round?.026:.022),m.dark,'plain',m.pin);
 };
 /** Box magazine along an arc: pressed steel with long flutes, or polymer with cross ribs and a window. */
 const boxMagazine=(rbt:number,z:number,s:MagazineSpec,body:M,floor:M)=>{
  const group=o.magazine;group.position.set(0,rbt,z);
  const {length:L,width:W,depth:D,curve}=s,R=curve>1e-3?L/curve:0;
  /** Point `along` the magazine (0 at the lips) and `off` toward the back. */
  const at=(along:number,off:number):Point=>{const a=R?along/R:0;return R?[-R*(1-Math.cos(a))+off*Math.cos(a),-R*Math.sin(a)-off*Math.sin(a)]:[off,-along];};
  const around=hd?56:20,rows=R?(hd?20:7):2,ring=(along:number,grow=0):Ring=>Array.from({length:around},(_,i)=>{const [x,d]=superPoint(i/around*Math.PI*2,W/2+grow,D/2+grow,6);
   const [zz,y]=at(along,d);return [x,y,zz];});
  k.loft(Array.from({length:rows+1},(_,i)=>ring(-.006+(L+.006)*i/rows)),body,group);
  const strip=(from:number,to:number,d0:number,d1:number,w:number,mat:M)=>{const n=R?(hd?16:5):1,front:Point[]=[],back:Point[]=[];
   for(let i=0;i<=n;i++){const a=from+(to-from)*i/n;front.push(at(a,d0));back.push(at(a,d1));}trim(P([...front,...back.reverse()],w,mat,0,group,[],.0004));};
  if(s.style==='steel'){strip(L*.2,L-.012,-D*.3,-D*.18,W+.0016,body);strip(L*.2,L-.012,-D*.03,D*.07,W+.0016,body);strip(L*.2,L-.012,D*.25,D*.32,W+.0012,body);}
  else{for(let i=0;i<7;i++){const a=L*(.36+i*.083);strip(a,a+.0042,-D*.42,D*.42,W+.0016,body);}
   strip(L*.16,L*.32,-D*.4,D*.4,W+.0012,body);}
  // Floor plate, square to the end of the arc.
  k.loft([ring(L-.004,.0004),ring(L-.003,.0022),ring(L+.004,.0022),ring(L+.0065,.0006)],floor,group);
  return at;
 };
 /** Spring-wound drum: turned halves with pressed ribs, a feed tower and a winding key. */
 const drum=(rbt:number,z:number,R:number,width:number,body:M)=>{
  const group=o.magazine;group.position.set(0,rbt-.004,z);const y=-R-.006;
  const w=width/2,can=lathe([[w-.001,0],[w-.001,R*.26],[w,R*.3],[w,R*.38],[w-.0025,R*.42],[w-.0025,R*.8],[w,R*.84],[w-.0008,R*.95],[w-.004,R],[.0015,R],[.001,R+.0012],[-.001,R+.0012],[-.0015,R],
   [-w+.004,R],[-w+.0008,R*.95],[-w,R*.84],[-w+.0025,R*.8],[-w+.0025,R*.42],[-w,R*.38],[-w,R*.3],[-w+.001,R*.26],[-w+.001,0]],0,body,group,0,36);
  can.rotation.y=Math.PI/2;can.position.set(0,y,0);
  for(const s of [-1,1])for(let i=0;i<8;i++){const a=i/8*Math.PI*2+.2,b=trim(box(.0022,.0045,R*.36,s*(w-.0022),y+Math.sin(a)*R*.61,Math.cos(a)*R*.61,body,group));b.rotation.x=-a;}
  k.loft([[-.004,.0135,.026],[-.024,.0135,.027],[-.036,.016,.03]].map(([yy,hx,hz])=>Array.from({length:24},(_,i)=>{const [x,zz]=superPoint(i/24*Math.PI*2,hx,hz,5);
   return [x,yy+.008,zz] as [number,number,number];})),body,group);
  // Winding key on the left cover.
  const hub=trim(k.pin(.0072,.005,-w-.0012,y,0,m.pin,group,18));hub.name='';const key=trim(P(rect(-.0135,.0135,-.0034,.0034,.0028),.0022,m.bright,-w-.0042,group,[],.0006));key.position.y=y;
   key.rotation.x=.5;
  for(let i=0;i<4;i++){const a=Math.PI*(.25+i*.5);trim(k.pin(.0021,.0014,-w-.0002,y+Math.sin(a)*R*.88,Math.cos(a)*R*.88,m.pin,group,10));}
 };
 /** Stock cut from a side outline, a rubber pad with ribs behind it. */
 const plateStock=(s:StockSpec,mat:M,bevel=.004)=>{const [f,b,t,l]=s.pad,w=s.padWidth??s.width+.003;
  P(s.points,s.width,mat,0,root,s.holes??[],Math.min(bevel,s.width*.28)).name='stock';buttPad(f,b,t,l,w/2);};
 const buttPad=(f:number,b:number,t:number,l:number,half:number,mat:M=m.rubber)=>{
  const ring=(z:number,grow:number):Ring=>Array.from({length:hd?56:22},(_,i)=>{const [x,y]=superPoint(i/(hd?56:22)*Math.PI*2,half+grow,(t-l)/2+grow,3.6);return [x,(t+l)/2+y,z];});
  k.loft([ring(f,-.0006),ring(f+.001,0),ring(b-.003,0),ring(b,-.002)],mat);
  for(let i=1;i<4;i++)trim(k.loft([ring(f+(b-f)*i/4-.0007,.0004),ring(f+(b-f)*i/4+.0007,.0004)],m.dark));
 };
 /** Low iron sights: an aperture between ears on a clamp, and a post between curved ears. */
 const ironSights=(line:number,rear:number,rearBase:number,front:number,frontBase:number)=>{
  const s=o.sights;
  k.bar(section(.0246,rearBase-.0015,rearBase+.0052,.002),rear-.012,rear+.012,m.dark,s,.0006);trim(k.pin(.0032,.004,-.0132,rearBase+.0016,rear,m.pin,s));
   trim(k.pin(.0032,.004,.0132,rearBase+.0016,rear,m.pin,s));
  for(const x of [-.0092,.0092])P([[rear-.0062,rearBase+.004],[rear+.0066,rearBase+.004],[rear+.0052,line-.002],[rear+.0022,line+.0066],[rear-.0022,line+.0066],[rear-.0048,line-.002]],.0032,
   m.dark,x,s,[],.0006);
  k.ring(.0056,.0014,0,line,rear,m.dark,s);box(.0036,Math.max(.002,line-.0062-rearBase-.004),.0026,0,(line-.0062+rearBase+.004)/2,rear,m.dark,s);
   box(.0156,.0022,.0036,0,line-.0085,rear,m.dark,s);
  // Front.
  k.bar(section(.0212,frontBase-.0015,Math.max(frontBase+.003,line-.0125),.002),front-.0085,front+.0085,m.dark,s,.0006);
  for(const x of [-.0088,.0088])P([[front-.0066,line-.0135],[front+.0066,line-.0135],[front+.0046,line+.0036],[front+.0014,line+.0064],[front-.0026,line+.0064],[front-.0046,line+.0036]],.0024,
   m.dark,x,s,[],.0005);
  box(.0026,.0125,.0034,0,line-.0061,front,m.dark,s);trim(box(.0013,.0013,.0006,0,line-.0007,front+.0018,m.accent,s));
 };
 /** Tube reflex sight on a short mount: open through the middle, thin rims so it hides little of the view. */
 const reflex=(line:number,z:number,base:number)=>{
  const s=o.sights,f=z-.026,b=z+.026;
  lathe([[b,.0196],[b,.0222],[b-.003,.0228],[b-.009,.0228],[b-.0105,.0216],[f+.0115,.0216],[f+.01,.0228],[f+.002,.0228],[f,.0222],[f,.0196],[b,.0196]],line,m.dark,s,0,32);
  k.bar(section(.0245,base-.0015,base+.0075,.002),z-.021,z+.021,m.dark,s,.0006);
  P([[z-.018,base+.005],[z+.018,base+.005],[z+.0135,line-.0205],[z-.0135,line-.0205]],.0165,m.metal,0,s,[],.0014);
  // Adjustment caps, the same on both sides, and a low one on top.
  for(const x of [-1,1]){trim(k.pin(.0062,.0055,x*.0238,line,z,m.dark,s,18));trim(k.pin(.0042,.001,x*.0268,line,z,m.pin,s,14));
   const nut=trim(k.pin(.0042,.0052,x*.0132,base+.003,z+.008,m.pin,s,6));nut.name='';}
  const cap=trim(k.pin(.0055,.0042,0,line+.0228,z,m.dark,s,18));cap.rotation.set(0,0,0);
 };
 /** Telescopic sight: one turned tube with an objective bell, a turret saddle and an ocular, in split rings. */
 const scope=(line:number,front:number,back:number,ringZ:readonly [number,number],base:number,tube:M,big=1)=>{
  const s=o.sights,r=.0142*big,bell=.0262*big,eye=.0206*big,mid=(ringZ[0]+ringZ[1])/2;
  lathe([[back,0],[back,eye*.86],[back+.0005,eye*.95],[back-.0015,eye],[back-.012,eye],[back-.0125,eye*.96],[back-.021,eye*.96],[back-.0215,eye],[back-.036,eye*.98],[back-.052,r*1.04],
   [back-.054,r],
   [mid+.016,r],[mid+.0145,r*1.17],[mid-.0145,r*1.17],[mid-.016,r],[front+.098,r],[front+.094,r*1.03],[front+.05,bell*.9],[front+.04,bell*.97],[front+.012,bell],[front+.0115,bell*.965],
    [front+.0095,bell*.965],
   [front+.009,bell],[front,bell],[front,bell*.88],[front+.006,bell*.87],[front+.006,0]],line,tube,s,0,24);
  // Coated lenses: the front one sits inside the bell, the rear one just behind the eyepiece's rim.
  for(const [z,q] of [[front+.0058,bell*.86],[back+.0006,eye*.82]] as const)trim(k.tube(q,z-.0004,z+.0004,line,m.glass??m.dark,s,0,24));
  // Knurled power ring.
  const teeth=hd?48:12;for(let i=0;i<teeth;i++){const a=i/teeth*Math.PI*2,t=trim(box(.0012,.0016,.0075,Math.cos(a)*eye*.975,line+Math.sin(a)*eye*.975,back-.0168,m.rubber,s));t.rotation.z=a;}
  // Elevation, windage and parallax turrets with coin caps.
  const turret=(turn:number,height:number,rr:number)=>{
   for(const [y0,y1,q,mat] of [[0,.0045,rr*1.12,tube],[.004,height-.0015,rr,m.dark],[height-.002,height,rr*.9,m.pin]] as const){
    const t=trim(k.pin(q,y1-y0,0,0,0,mat,s,20)),d=r*1.05+(y0+y1)/2;t.rotation.set(0,0,turn);t.position.set(-Math.sin(turn)*d,line+Math.cos(turn)*d,mid);}};
  turret(0,.019,.0092);turret(-Math.PI/2,.0165,.0088);turret(Math.PI/2,.0115,.0098);
  // Split rings on the base, with cap screws on both sides.
  for(const z of ringZ){lathe([[z+.0082,r*.98],[z+.0082,r+.0026],[z+.0074,r+.0034],[z-.0074,r+.0034],[z-.0082,r+.0026],[z-.0082,r*.98],[z+.0082,r*.98]],line,m.dark,s,0,26);
   k.bar([[-.0115,base-.0015],[.0115,base-.0015],[.0115,base+.005],[.0085,line-r-.001],[.0085,line-r*.7],[-.0085,line-r*.7],[-.0085,line-r-.001],[-.0115,base+.005]],z-.0078,z+.0078,m.dark,s,
    .0006);
   for(const x of [-1,1]){box(.0062,.0085,.0125,x*(r+.0048),line,z,m.dark,s);trim(box(.0066,.0006,.0127,x*(r+.0048),line,z,m.pin,s));
    for(const d of [-.0035,.0035]){const c=trim(k.pin(.0017,.0011,x*(r+.0048),line+.0046,z+d,m.pin,s,10));c.rotation.set(0,0,0);}}
   for(const x of [-1,1])trim(k.pin(.0036,.003,x*.0122,base+.0024,z,m.pin,s,6));}
 };
 /** Birdcage flash hider: closed slots around a turned body. */
 const hider=(z:number,r:number,y:number)=>{const R=r*1.38,end=z-.056;
  lathe([[z+.002,0],[z+.002,R*1.04],[z-.006,R*1.04],[z-.007,R*.92],[z-.009,R*.92],[z-.0105,R],[end+.003,R],[end,R*.92],[end,r*.8],[end+.012,r*.75],[end+.012,0]],y,m.dark,root,0,24);
  for(let i=0;i<6;i++){const a=(i+.5)/6*Math.PI*2,s=trim(box(.0012,.0032,.03,Math.cos(a)*(R-.0004),y+Math.sin(a)*(R-.0004),z-.034,m.pin));s.rotation.z=a;}
  return end;};
 /** Two- or three-chamber muzzle brake with ports cut clean through. */
 const brake=(z:number,r:number,y:number,ports=3,scale=1)=>{const h=r*1.45*scale,len=.016+ports*.0145,end=z-len;
  lathe([[z+.004,0],[z+.004,r*1.35],[z-.006,r*1.35],[z-.006,0]],y,m.dark,root,0,20);
  P([[z-.004,y-h*.86],[z-.0085,y-h],[end+.002,y-h],[end,y-h*.88],[end,y+h*.88],[end+.002,y+h],[z-.0085,y+h],[z-.004,y+h*.86]].map(p=>p as Point),r*3.1*scale,m.dark,0,root,
   Array.from({length:ports},(_,i)=>{const a=z-.0135-i*.0145;return [[a,y-h*.62],[a-.0082,y-h*.62],[a-.0106,y+h*.62],[a-.0024,y+h*.62]] as Point[];}),.0016);
  trim(k.ring(r*.82,r*.16,0,y,end,m.bright));trim(k.tube(r*.74,end+.0006,end-.0004,y,m.pin,root,0,16));return end-.0004;};
 /** Pins and screws on both sides at `x`. */
 const pins=(x:number,list:readonly (readonly [y:number,z:number,r:number])[],mat:M=m.pin)=>{for(const [y,z,r] of list)for(const s of [-1,1])k.pin(r,.0012,s*x,y,z,mat,root,12);};
 /** Rotating safety or selector lever on the left (`side` -1) with its markings. */
 const selector=(x:number,y:number,z:number,side=-1,turn=0)=>{k.pin(.0052,.0022,side*x,y,z,m.pin,root,18);
  const lever=trim(P([[-.002,-.0034],[.016,-.0024],[.0175,0],[.016,.0024],[-.002,.0034]],.0024,m.pin,side*(x+.0014),root,[],.0006));lever.position.y=y;lever.position.z=z;lever.rotation.x=turn;
  for(const a of [-.5,.5])k.pin(.001,.0004,side*x,y+Math.sin(a)*.013,z+.004+Math.cos(a)*.013,m.accent,root,8);};
 const sling=(y:number,z:number,mat:M=m.pin)=>{trim(box(.007,.008,.009,0,y+.002,z,mat));const loop=k.ring(.0068,.0012,0,y-.0078,z,mat);loop.rotation.y=Math.PI/2;};
 /** Folded bipod under the barrel: hinge yoke, two legs forward, rubber feet. */
 const bipod=(hinge:Point,foot:Point)=>{const [hz,hy]=hinge,[fz,fy]=foot;
  k.bar(section(.034,hy-.007,hy+.006,.002),hz-.008,hz+.008,m.dark,root,.0008);
  for(const x of [-.0125,.0125]){k.rod([[x,hy-.001,hz],[x,(hy*2+fy)/3,(hz*2+fz)/3],[x,(hy+fy*2)/3,(hz+fz*2)/3],[x,fy,fz]],.0042,m.metal);
   k.rod([[x,(hy*.45+fy*.55),hz*.45+fz*.55],[x,(hy*.3+fy*.7),hz*.3+fz*.7],[x,(hy*.2+fy*.8),hz*.2+fz*.8]],.0052,m.dark);k.pin(.0046,.0095,x,hy,hz,m.pin);
   P([[fz+.004,fy-.0045],[fz+.004,fy+.0045],[fz-.013,fy+.005],[fz-.016,fy],[fz-.013,fy-.0055]],.0118,m.rubber,x,root,[],.0016);}
  box(.025,.0035,.005,0,hy*.3+fy*.7,hz*.3+fz*.7,m.pin);};
 return {...k,box,trim,P,rect,hull,hullChecker,lathe,barrel,shell,section,cover,rail,slots,pistolGrip,triggerGuard,boxMagazine,drum,plateStock,buttPad,ironSights,reflex,scope,hider,brake,pins,
  selector,sling,bipod,hd};
}
