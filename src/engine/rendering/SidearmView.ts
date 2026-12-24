import * as T from 'three';
import type {ArsenalId} from '../../config/arsenal';
import {isHdDetail} from './GunDetail';
import {bend,createSidearmTools,gripRings,gripSurface,superPoint,type GripShape,type Point,type Ring,type SidearmTools} from './SidearmParts';

/**
 * 13.25: the six sidearms, rebuilt part by part from what real handguns of each kind have in common (see
 * docs/REAL_FIREARM_MODELS_13.11.md): slides with a rounded crown, cut serrations and a true ejection port over a bright
 * barrel hood, moulded or forged frames with a flat trigger guard, grips with an oval section and cut checkering, and the
 * controls a hand would look for. The designs, proportions and markings are this project's own.
 * The hands, the sight line and the moving groups keep the places they had, so grips, aiming and reloads are unchanged.
 */
export type SidearmId=Extract<ArsenalId,'classic'|'shorty'|'frenzy'|'ghost'|'bandit'>;
export const isSidearmModel=(id:ArsenalId):id is SidearmId=>id==='classic'||id==='shorty'||id==='frenzy'||id==='ghost'||id==='bandit';
type M=T.MeshStandardMaterial;
export interface SidearmMaterials {metal:M;frame:M;dark:M;bright:M;rubber:M;panel:M;brass:M;pin:M;accent:M;glass?:M;}
export interface SidearmGroups {root:T.Group;action:T.Group;magazine:T.Group;sights:T.Group;}
/** Slide top, slide and frame numbers of one pistol (metres, along the bore unless said otherwise). */
export interface SidearmSpec {front:number;back:number;top:number;height:number;width:number;grip:number;drop:number;suppressor?:number;}
export interface SidearmResult {muzzle:[number,number,number];travel:[number,number,number];}

const mirror=(half:Point[]):Point[]=>[...half,...half.slice().reverse().filter(([x])=>x>1e-6).map(([x,y])=>[-x,y] as Point)];
/** Right half of a slide's crown from its shoulder up to the middle. */
const crown=(kind:'flat'|'round'|'ridge',half:number,shoulder:number,top:number):Point[]=>{
 if(kind==='flat')return [[half,shoulder],[half,shoulder+.0022],[half-.0052,top-.0004],[half-.0066,top]];
 if(kind==='ridge')return [[half,shoulder],[half-.0004,shoulder+.0016],[half-.0042,top-.003],[half-.0058,top-.0024],[half-.0078,top]];
 const n=isHdDetail()?10:5,out:Point[]=[[half,shoulder]];for(let i=0;i<=n;i++){const a=i/n*Math.PI/2;out.push([half*Math.cos(a)**.8,shoulder+.001+(top-shoulder-.001)*Math.sin(a)]);}
 return out;
};
/** A field of slanted serrations: a window through the slide's skin with a rib standing in it for every cut. */
interface Serrations {from:number;count:number;pitch:number;rib:number;slant:number;low:number;high:number;}
const field=(s:Serrations):Point[]=>{const end=s.from+s.count*s.pitch+(s.pitch-s.rib);return [[s.from,s.low],[end,s.low],[end+s.slant,s.high],[s.from+s.slant,s.high]];};
function ribs(k:SidearmTools,s:Serrations,x:number,width:number,m:M,group:T.Group){
 for(let i=0;i<s.count;i++){const z=s.from+(s.pitch-s.rib)+i*s.pitch;k.plate([[z,s.low-.0004],[z+s.rib,s.low-.0004],[z+s.rib+s.slant,s.high+.0004],[z+s.slant,s.high+.0004]],width,m,group,x,[],.0003);}
}
interface SlideSpec {front:number;back:number;top:number;bottom:number;width:number;crown:'flat'|'round'|'ridge';shoulder:number;
 serrations:Serrations[];port:Point;nose:number;hood:M;metal:M;}
/** A slide: a solid core, side skins with the serrations cut through them, a shaped crown and the open ejection port. */
function buildSlide(k:SidearmTools,s:SlideSpec,m:SidearmMaterials,group:T.Group){
 const {front,back,top,bottom,width}=s,h=width/2,sh=top-s.shoulder,skin=.0019,body=front+s.nose,[p0,p1]=s.port,portLow=sh-.0052;
 k.bar([[-h+.0011,bottom],[h-.0011,bottom],[h-.0011,sh+.0004],[-h+.0011,sh+.0004]],body-.0005,back-.0006,s.metal,group,.0004).name='receiver';
 const windows=s.serrations.map(field);
 for(const q of s.serrations)for(const x of [-1,1])ribs(k,q,x*(h-skin/2-.0001),skin,s.metal,group);
 const left:Point[]=[[body,bottom],[back-.0012,bottom],[back,bottom+.0014],[back,sh],[body,sh]];
 const right:Point[]=[[body,bottom],[back-.0012,bottom],[back,bottom+.0014],[back,sh],[p1,sh],[p1,portLow],[p0,portLow],[p0,sh],[body,sh]];
 const half=crown(s.crown,h,sh,top),full=mirror(half);
 k.plain(()=>{
 k.plate(left,skin,s.metal,group,-h+skin/2,windows,.0003);k.plate(right,skin,s.metal,group,h-skin/2,windows,.0003);
 // Over the port only the left of the crown is left; the barrel hood fills the opening, a hair lower.
 const leftHalf:Point[]=[...half.map(([x,y])=>[-x,y] as Point),[-.0015,top],[-.0015,sh]],rightHalf:Point[]=[...half,[-.0015,top],[-.0015,sh]];
 k.bar(leftHalf,body,back-.004,s.metal,group,0);k.bar(rightHalf,body,p0,s.metal,group,0);k.bar(rightHalf,p1,back-.004,s.metal,group,0);k.bar(full,back-.004,back,s.metal,group,.0009);
 });
 k.bar([[-.002,portLow],[h-.0014,portLow],[h-.0014,sh+.0008],[h-.0064,top-.0011],[-.002,top-.0011]],p0+.0008,p1-.0008,s.hood,group,.0004);
 k.box(.0009,.0016,.007,h-.0012,sh-.0006,p1-.006,m.dark,group);
 // Extractor and its pin behind the port.
 k.plate([[p1+.001,sh-.0056],[p1+.02,sh-.0052],[p1+.02,sh-.0026],[p1+.001,sh-.002]],.0012,m.pin,group,h+.0002,[],.0003);
 // Nose: the whole section draws in toward the muzzle so it slips into a holster.
 const section:Point[]=[...mirror(half),[-h,bottom],[h,bottom]];
 k.taper(section,[[body+.0002,1,1],[front+s.nose*.35,.965,.975],[front+.0012,.9,.93],[front,.86,.9]],(top+bottom)/2,s.metal,group);
}
/** Muzzle end of the barrel with its crown, and the recoil spring guide under it. */
function buildBarrelEnd(k:SidearmTools,r:number,front:number,y:number,reach:number,guide:number|null,m:SidearmMaterials){
 k.tube(r,front+.006,front-reach,y,m.bright);k.ring(r*.8,r*.2,0,y,front-reach,m.bright);k.tube(r*.62,front-reach-.0002,front-reach+.002,y,m.dark);
 if(guide!==null){k.tube(.0052,front+.004,front-.0012,guide,m.pin);k.tube(.0026,front,front-.0018,guide,m.dark);}
}
/** Rear sight blade with a square notch and dots, front post with a dot. Same sight picture as before. */
function buildSights(k:SidearmTools,rear:number,front:number,top:number,m:SidearmMaterials,group:T.Group,dots=true,wide=.0205){
 const w=wide/2;
 k.bar([[-w,top-.0008],[w,top-.0008],[w-.0006,top+.0056],[w-.0022,top+.007],[.0029,top+.007],[.0029,top+.0024],[-.0029,top+.0024],[-.0029,top+.007],[-w+.0022,top+.007],[-w+.0006,top+.0056]],
  rear-.0052,rear+.0052,m.dark,group,.0004);
 k.box(.0145,.0012,.0135,0,top-.0002,rear,m.pin,group);
 k.plate([[front-.0062,top-.0006],[front+.0072,top-.0006],[front+.0036,top+.0068],[front-.0026,top+.0068]],.0036,m.dark,group,0,[],.0003);
 if(!dots)return;
 for(const x of [-.0063,.0063]){const d=k.tube(.0013,rear+.0050,rear+.0056,top+.0042,m.accent,group,x,12);d.name='';}
 k.tube(.0012,front+.0036,front+.0046,top+.0046,m.accent,group,0,12);
}
/** The trigger the finger rests on, with a blade safety or a skeleton cut. */
export function buildTrigger(k:SidearmTools,z:number,y:number,m:M,kind:'blade'|'skeleton'|'plain',inner:M){
 const hole:Point[][]=kind==='skeleton'?[[[z-.0078,y+.012],[z-.0048,y+.012],[z-.0052,y+.002],[z-.0082,y+.003]]]:[];
 k.plate([[z+.002,y+.019],[z-.0032,y+.008],[z-.0036,y+.001],[z-.0008,y-.0078],[z-.003,y-.0092],[z-.0092,y-.0052],[z-.0119,y+.003],[z-.0116,y+.011],[z-.009,y+.021]],
  .008,m,undefined,0,hole,.0012).name='curved trigger';
 if(kind==='blade')k.plate([[z-.004,y+.012],[z-.0126,y+.011],[z-.0128,y+.003],[z-.0098,y-.0036],[z-.004,y-.002]],.0022,inner,undefined,0,[],.0005);
}
/** Moulded or forged trigger guard: a band of even thickness, squared or round in front, open for the finger. */
function buildGuard(k:SidearmTools,g:number,top:number,m:M,width:number,square:boolean){
 const front:Point[]=square?[[g-.0985,top],...bend([[g-.0985,-.0262],[g-.1008,-.038],[g-.1005,-.0475],[g-.0955,-.0535],[g-.084,-.0555]])]
  :[[g-.098,top],...bend([[g-.0985,-.022],[g-.0978,-.034],[g-.0925,-.0455],[g-.0815,-.053],[g-.068,-.0562]])];
 const inside:Point[]=square?bend([[g-.0928,-.021],[g-.0948,-.034],[g-.0948,-.044],[g-.0912,-.049],[g-.082,-.0508]]):bend([[g-.0928,-.021],[g-.0922,-.0325],[g-.0878,-.0418],[g-.0785,
   -.0482],[g-.066,-.0512]]);
 k.plate([...front,...bend([[g-.05,-.0566],[g-.036,-.0558],[g-.0255,-.0522],[g-.0165,-.0455],[g-.0115,-.036]]),[g-.0115,top]],width,m,undefined,0,
  [[...inside,...bend([[g-.05,-.0516],[g-.038,-.0508],[g-.0295,-.0472],[g-.0235,-.0405],[g-.0215,-.032],[g-.024,-.0235]]),[g-.028,-.0195],[g-.09,-.0195]]],.0012).name='trigger guard';
}
/** Accessory rail under the dust cover, cut from one bar. */
function buildRail(k:SidearmTools,front:number,back:number,y:number,slots:number,m:M){
 const n=slots,gap=.0052,outline:Point[]=[[front,y+.004],[front,y-.0015],[front+.004,y-.0052]];
 const span=(back-front-.012)/n;
 for(let i=0;i<n;i++){const z=front+.008+i*span;outline.push([z,y-.0052],[z,y-.0022],[z+gap,y-.0022],[z+gap,y-.0052]);}
 outline.push([back,y-.0052],[back,y+.004]);
 k.plate(outline,.0212,m,undefined,0,[],.0007);
}
export const gripAt=(g:number,keys:[number,number,number,number][],squareness=2.9):GripShape=>({keys:keys.map(([y,f,b,h])=>[y,g+f,g+b,h] as const),squareness});
/** Cut texture on both sides (and the straps) of a grip. */
export function checkerGrip(k:SidearmTools,shape:GripShape,y:Point,side:Point,m:M,density:number,height:number,straps=true,keep?:(u:number,v:number)=>boolean){
 const at=gripSurface(shape),fine=isHdDetail()?2.6:.85,nu=Math.round(density*fine),nv=Math.round(density*1.7*fine),lift=-.0001;
 for(const turn of [0,Math.PI]){const s=turn?-1:1;k.checker((u,v)=>at(turn+s*u,v,lift),side,y,nu,nv,height,m,undefined,keep);}
 if(!straps)return;
 k.checker((u,v)=>at(-Math.PI/2+u,v,lift),[-.42,.42],[y[0]-.006,y[1]],Math.round(5*fine),nv,height*.8,m);
 k.checker((u,v)=>at(Math.PI/2+u,v,lift),[-.42,.42],[y[0]-.012,y[1]],Math.round(5*fine),nv,height*.8,m);
}
/** Magazine floor plate: a rounded pad proud of the grip. */
function buildFloorPlate(k:SidearmTools,z:Point,y:Point,half:number,m:M,group:T.Group,lip=.0022){
 const c=(z[0]+z[1])/2,d=(z[1]-z[0])/2,n=isHdDetail()?64:28,ring=(yy:number,grow:number):Ring=>Array.from({length:n},(_,i)=>{const [x,zz]=superPoint(i/n*Math.PI*2,half+grow,d+grow,
   3.6);return [x,yy,c+zz];});
 k.loft([ring(y[1],-.0006),ring(y[1]-.0012,0),ring(y[0]+.003,lip*.4),ring(y[0]+.001,lip*.2),ring(y[0],-.0014)],m,group);
}

/** Polymer pistols: the service pistol, the machine pistol and the suppressed .45. */
function buildPolymer(k:SidearmTools,id:'classic'|'frenzy'|'ghost',s:SidearmSpec,m:SidearmMaterials,o:SidearmGroups):SidearmResult{
 const {front,back,top,width,grip:g}=s,bottom=top-s.height,dust=bottom-.0225,h=width/2;
 const bore=top-.0148,ghost=id==='ghost',frenzy=id==='frenzy';
 const low=bottom+.0036,high=top-(ghost?.0105:.0092)-.0016;
 buildSlide(k,{front,back,top,bottom,width,crown:ghost?'round':frenzy?'ridge':'flat',shoulder:ghost?.0125:.0088,nose:ghost?.02:.014,hood:m.bright,metal:m.metal,port:[back-.108,back-.072],
  serrations:[{from:back-(ghost?.036:.0405),count:ghost?7:6,pitch:ghost?.0041:.0051,rib:ghost?.0024:.0029,slant:ghost?0:.0042,low,high},
   ...(frenzy?[]:[{from:front+(ghost?.027:.0205),count:ghost?5:4,pitch:ghost?.0041:.0051,rib:ghost?.0024:.0029,slant:ghost?0:.0042,low,high}])]},m,o.action);
 if(frenzy){
  // Ports cut through the slide and the barrel vent gas upward and hold the muzzle down in full-auto fire.
  for(let i=0;i<3;i++){const z=front+.021+i*.0135;
   k.bar([[-.0052,top-.0012],[.0052,top-.0012],[.0048,top+.0001],[-.0048,top+.0001]],z,z+.0086,m.dark,o.action,.0002);
   for(const x of [-1,1])k.plate([[z+.0006,top-.0088],[z+.0078,top-.0088],[z+.0092,top-.0042],[z+.002,top-.0042]],.0014,m.dark,o.action,x*(h-.0024+.0006),[],.0002);}
 }
 // Back of the slide: a separate cover plate, set in.
 k.bar([[-h+.0035,bottom+.002],[h-.0035,bottom+.002],[h-.0035,top-.0105],[h-.0075,top-.0055],[-h+.0075,top-.0055],[-h+.0035,top-.0105]],back-.0006,back+.0009,ghost?m.metal:m.dark,o.action,.0004);
 k.tube(.0021,back+.0006,back+.0014,bottom+.0085,m.pin,o.action);
 buildBarrelEnd(k,ghost?.0076:.0068,front,bore,ghost?.012:.0028,bottom+.0066,m);
 // Frame: dust cover with a rounded belly, the middle over the trigger, rails under the slide.
 const fw=width-.0022,fh=fw/2;
 k.bar([[fh,bottom+.0008],[fh,dust+.0075],[fh-.002,dust+.0028],[fh-.0052,dust],[-fh+.0052,dust],[-fh+.002,dust+.0028],[-fh,dust+.0075],[-fh,bottom+.0008]],front+.0062,g-.094,m.frame,undefined,.0016);
 k.plate([[g-.0985,bottom+.0008],[back-.004,bottom+.0008],...bend([[back-.001,bottom],[g+.046,.0075],[g+.0535,.0025],[g+.0565,-.0025],[g+.0542,-.0072],[g+.0482,-.0125],[g+.0447,
   -.021],[g+.0452,-.034]]),
  [g+.034,-.043],[g-.004,-.043],...bend([[g-.0165,-.0345],[g-.019,-.0275],[g-.026,-.0225],[g-.037,-.0205]]),[g-.0985,dust]],fw,m.frame,undefined,0,[],.0026);
 k.box(fw-.003,.0012,back-front-.02,0,bottom+.0002,(front+back)/2,m.dark);
 buildRail(k,front+.011,g-.104,dust,ghost?1:3,m.frame);
 buildGuard(k,g,dust+.002,m.frame,.0122,!frenzy);
 if(!frenzy)for(let i=0;i<6;i++)k.box(.0098,.0009,.0011,0,-.0278-i*.0028,g-.0992-i*.0002,m.dark);
 buildTrigger(k,g-.048,-.03,m.dark,ghost?'plain':'blade',m.pin);
 // Grip: an oval section that swells under the palm, with a cut texture, a backstrap seam and a flared mouth.
 const shape=gripAt(g,[[-.006,-.0125,.0385,.0108],[-.02,-.0165,.0425,.0121],[-.034,-.0178,.0458,.0142],[-.052,-.0142,.0484,.0157],[-.074,-.0106,.0515,.0165],[-.096,-.0052,.0545,
   .0163],[-.111,-.001,.0561,.0166],
  [-.118,-.0006,.0572,.0174]]);
 k.loft(gripRings(shape),m.frame).name='grip';
 checkerGrip(k,shape,ghost?[-.112,-.04]:[-.108,-.036],ghost?[-.98,.98]:[-.92,1.02],m.frame,ghost?12:14,isHdDetail()?.00034:.0005);
 for(const x of [-1,1]){const at=gripSurface(shape),line=[-.036,-.055,-.08,-.115].map(y=>{const p=at(x>0?1.18:Math.PI-1.18,y,.00005);return [p.x,p.y,p.z] as [number,number,number];
   });k.rod(line,.00045,m.dark);}
 // Controls: slide stop, takedown lever, magazine catch, frame pins.
 k.plate([[g-.043,bottom-.0062],[g-.012,bottom-.005],[g-.0065,bottom-.0024],[g-.0055,bottom-.0005],[g-.0195,bottom-.0012],[g-.043,bottom-.0024]],.0022,m.pin,undefined,-fh-.0006,[],.0006);
 for(let i=0;i<4;i++)k.box(.0006,.0022,.0007,-fh-.0019,bottom-.0018,g-.0085-i*.0021,m.dark);
 for(const x of [-1,1]){k.plate([[g-.082,bottom-.0072],[g-.07,bottom-.0072],[g-.07,bottom-.0034],[g-.082,bottom-.0034]],.0018,m.pin,undefined,x*(fh+.0002),[],.0005);
  k.pin(.0021,.0008,x*(fh+.0002),bottom-.0125,g-.0555,m.pin);k.pin(.0021,.0008,x*(fh+.0002),bottom-.009,g-.018,m.pin);k.pin(.0017,.0008,x*(fh+.0002),bottom-.0155,g-.0245,m.pin);}
 k.pin(.0044,.003,-fh-.0002,-.0215,g-.0205,m.dark);k.ring(.003,.0005,-fh-.0017,-.0215,g-.0205,m.pin).rotation.y=Math.PI/2;
 if(ghost){
  // Hammer-fired: spur hammer in the slide's rear cut, a safety lever and a lanyard loop at the heel.
  k.plate([[back-.006,bottom-.002],[back+.0035,bottom],[back+.0085,bottom+.0095],[back+.0128,bottom+.0165],[back+.0116,bottom+.0196],[back+.0066,bottom+.0182],[back+.001,
    bottom+.0112],[back-.006,bottom+.006]],.0078,m.dark,undefined,0,
   [[[back+.0042,bottom+.0078],[back+.0066,bottom+.0118],[back+.0044,bottom+.0128],[back+.0022,bottom+.0092]]],.0011);
  for(let i=0;i<3;i++)k.box(.0072,.0007,.0009,0,bottom+.0186-i*.0016,back+.0122-i*.0002,m.pin);
  k.pin(.0048,.0024,-fh-.0008,bottom-.0078,back-.0125,m.pin);
  k.plate([[back-.031,bottom-.0062],[back-.0125,bottom-.0108],[back-.0125,bottom-.0052],[back-.03,bottom-.0024]],.0032,m.pin,undefined,-fh-.0014,[],.0008);
 }
 if(frenzy){
  // Fire selector on the slide's left rear, and a folded front grip's hinge block under the rail.
  k.pin(.0052,.0024,-h-.0008,bottom+.0125,back-.0085,m.pin,o.action,20);
  k.plate([[back-.0215,bottom+.0112],[back-.0085,bottom+.0092],[back-.0085,bottom+.0158],[back-.021,bottom+.0146]],.0026,m.pin,o.action,-h-.0014,[],.0007);
  for(const y of [bottom+.0045,bottom+.0205])k.pin(.0009,.0006,-h-.0001,y,back-.0195,m.accent,o.action,10);
 }
 // Magazine: an extended one shows its body, ribs and witness holes under the grip.
 const drop=s.drop,mz0=g+.0055,mz1=g+.0515;
 if(drop>.03){
  const lean=(y:number)=>(-.116-y)*.19,n=isHdDetail()?48:20,rings:Ring[]=[];
  for(let i=0;i<=4;i++){const y=-.108-(drop+.004)*i/4,c=(mz0+mz1)/2+Math.max(0,lean(y));rings.push(Array.from({length:n},(_,j)=>{const [x,z]=superPoint(j/n*Math.PI*2,.0128,
    (mz1-mz0)/2-.002,4.2);return [x,y,c+z];}));}
  k.loft(rings,m.metal,o.magazine);
  for(const t of [.3,.52,.74]){const y=-.112-drop*t;for(const x of [-1,1])k.pin(.0019,.0006,x*.0128,y,(mz0+mz1)/2+lean(y)+.006,m.brass,o.magazine,12);}
  for(const x of [-1,1])k.rod([[x*.0126,-.118,mz0+.009],[x*.0126,-.116-drop,mz0+.009+lean(-.116-drop)]],.0009,m.metal,o.magazine);
  buildFloorPlate(k,[mz0-.003+lean(-.116-drop),mz1+.003+lean(-.116-drop)],[-.128-drop,-.1145-drop],.0158,m.frame,o.magazine);
 }else{
  k.box(.024,.02,mz1-mz0-.004,0,-.112,(mz0+mz1)/2,m.metal,o.magazine);
  buildFloorPlate(k,[g-.0022,g+.0588],[-.128-drop*.35,-.1165],.0168,m.frame,o.magazine,.003);
  k.box(.0128,.0012,.026,0,-.1284-drop*.35,g+.028,m.dark,o.magazine);
 }
 buildSights(k,back-.0125,front+.0125,top,m,o.sights);
 let muzzle=front-.0028;
 if(ghost&&s.suppressor)muzzle=buildSuppressor(k,front-.0105,bore,s.suppressor,m);
 return {muzzle:[0,bore,muzzle],travel:[0,0,.024]};
}
/** Suppressor: knurled mount, a fluted tube between plain bands and a stepped front cap with wrench flats. */
function buildSuppressor(k:SidearmTools,z:number,y:number,length:number,m:SidearmMaterials){
 const n=isHdDetail()?192:72,R=.0166,end=z-length;
 const ring=(at:number,r:number,depth=0):Ring=>Array.from({length:n},(_,i)=>{const a=i/n*Math.PI*2,rr=r-depth*Math.max(0,Math.cos(a*12))**1.6;return [Math.cos(a)*rr,y+Math.sin(a)*rr,at];});
 k.tube(.0135,z,z-.008,y,m.pin);
 const teeth=isHdDetail()?48:24;for(let i=0;i<teeth;i++){const a=i/teeth*Math.PI*2,b=k.box(.0008,.001,.0062,Math.cos(a)*.0136,y+Math.sin(a)*.0136,z-.004,m.pin);b.rotation.z=a;}
 k.loft([ring(z-.0074,.0142),ring(z-.0092,R),ring(z-.03,R),ring(z-.0325,R,.0004),ring(z-.036,R,.0013),ring(end+.036,R,.0013),ring(end+.0325,R,.0004),ring(end+.03,R),ring(end+.006,R),
   ring(end+.0045,R-.0011)],m.metal).name='suppressor';
 for(const at of [z-.0185,z-.0215,end+.0205,end+.0175])k.tube(R+.00025,at,at-.0009,y,m.dark,undefined,0,36);
 k.tube(R-.0011,end+.0052,end+.0008,y,m.pin,undefined,0,32);k.tube(.0118,end+.0012,end-.0006,y,m.dark,undefined,0,28);k.ring(.0062,.0011,0,y,end-.0006,m.bright);
 for(const s of [-1,1])k.box(.0014,.0125,.003,s*(R-.0012),y,end+.003,m.dark);
 return end-.0008;
}

/** Compensated single-action .45: forged stainless frame, walnut panels, beavertail grip safety, ported compensator. */
function buildCustom(k:SidearmTools,s:SidearmSpec,m:SidearmMaterials,o:SidearmGroups):SidearmResult{
 const {front,back,top,width,grip:g}=s,bottom=top-s.height,dust=bottom-.0195,h=width/2,bore=top-.0136,fw=width-.0012,fh=fw/2;
 const low=bottom+.0034,high=top-.0142;
 buildSlide(k,{front,back,top,bottom,width,crown:'round',shoulder:.0128,nose:.0015,hood:m.bright,metal:m.metal,port:[back-.104,back-.066],
  serrations:[{from:back-.0375,count:9,pitch:.0034,rib:.002,slant:.0036,low,high},{from:front+.0085,count:7,pitch:.0034,rib:.002,slant:.0036,low,high}]},m,o.action);
 // Flat top rib with fine lines, and a panel line along each side.
 k.box(.0072,.0006,back-front-.05,0,top+.0001,(front+back)/2-.006,m.dark,o.action);
 for(const x of [-1,1])k.box(.0006,.0008,back-front-.098,x*(h-.0001),bottom+.0015,(front+back)/2-.004,m.dark,o.action);
 // Firing-pin stop and the hammer's channel in the slide's back.
 k.bar([[-.0056,bottom],[.0056,bottom],[.0056,top-.009],[-.0056,top-.009]],back-.0006,back+.0008,m.dark,o.action,.0003);k.tube(.0019,back+.0004,back+.0013,bottom+.0096,m.bright,o.action);
 // Compensator: one block with two chambers open at the top and the sides, bushing and bull barrel inside.
 const c0=front-.037,section:Point[]=[...mirror(crown('round',h,top-.0128,top)),[-h,bottom-.0012],[h,bottom-.0012]];
 k.taper(section,[[front-.0006,.985,.99],[front-.003,1,1],[c0+.004,1,1],[c0,.93,.95]],(top+bottom)/2,m.metal);
 for(const z of [front-.0085,front-.022]){
  k.bar([[-.0085,top-.0082],[.0085,top-.0082],[.0044,top+.0001],[-.0044,top+.0001]],z-.0072,z,m.dark,undefined,.0004);
  for(const x of [-1,1])k.plate([[z-.0072,bore-.0052],[z,bore-.0052],[z,bore+.0036],[z-.0072,bore+.0036]],.0016,m.dark,undefined,x*(h-.0006),[],.0003);}
 k.tube(.0102,c0+.002,c0-.0006,bore,m.pin,undefined,0,26);k.ring(.0068,.0012,0,bore,c0-.0008,m.bright);k.tube(.0058,c0,c0-.001,bore,m.dark);
 k.tube(.0062,front-.02,c0-.0004,bottom+.0048,m.pin);k.tube(.0028,c0+.001,c0-.0012,bottom+.0048,m.dark);
 for(const x of [-1,1])k.screw(.0019,x*(h+.0001),bottom+.0035,front-.031,m.pin,m.dark,.4);
 // Frame: full-length dust cover with a flat belly and a light rail, then the middle and the grip.
 k.bar([[fh,bottom+.0008],[fh,dust+.004],[fh-.0034,dust],[-fh+.0034,dust],[-fh,dust+.004],[-fh,bottom+.0008]],front+.0008,g-.093,m.frame,undefined,.0009);
 k.plate([[g-.098,bottom+.0008],[back-.002,bottom+.0008],...bend([[back+.001,bottom-.001],[g+.0445,.004],[g+.0465,-.006],[g+.0445,-.018],[g+.0455,-.034]]),[g+.034,-.042],[g-.004,-.042],
  ...bend([[g-.0165,-.034],[g-.0185,-.027],[g-.0255,-.022],[g-.036,-.0195]]),[g-.098,dust]],fw,m.frame,undefined,0,[],.0014);
 buildGuard(k,g,dust+.002,m.frame,.0098,false);
 buildTrigger(k,g-.048,-.03,m.bright,'skeleton',m.pin);
 // Beavertail grip safety with a palm bump.
 k.plate([[g+.02,bottom-.004],...bend([[g+.04,bottom-.0015],[g+.05,bottom-.0045],[g+.0585,bottom-.0062],[g+.0615,bottom-.0095],[g+.0578,-.0045],[g+.0508,-.0105],[g+.0478,-.02],
   [g+.0488,-.036],[g+.0508,-.05]]),[g+.03,-.052]],
  .0142,m.dark,undefined,0,[],.0032);
 // Steel grip frame and walnut panels with a checkered field inside a plain border.
 const steel=gripAt(g,[[-.004,-.016,.041,.0118],[-.02,-.0186,.0445,.0121],[-.034,-.018,.0462,.0122],[-.054,-.0138,.0482,.0122],[-.078,-.0098,.0512,.0122],[-.1,-.0045,.0545,.0122],
   [-.118,.0004,.0572,.0122]],4.6);
 k.loft(gripRings(steel),m.frame).name='grip';
 const wood=gripAt(g,[[-.0265,-.0085,.034,.0132],[-.029,-.0118,.0365,.0156],[-.04,-.0105,.0385,.0164],[-.062,-.0068,.0412,.0172],[-.088,-.0012,.0458,.0172],[-.108,.0036,.0492,.0165],
   [-.1125,.0072,.0468,.0134]],3.6);
 k.loft(gripRings(wood),m.panel).name='grip panels';
 checkerGrip(k,wood,[-.1015,-.0375],[-.74,.74],m.panel,16,isHdDetail()?.00036:.0005,false,(u,v)=>Math.min(Math.hypot((u-.5)*1.1,(v-.07)*1.9),Math.hypot((u-.5)*1.1,(v-.93)*1.9))>.145);
 {const at=gripSurface(wood);for(const turn of [0,Math.PI])for(const y of [-.042,-.097]){const p=at(turn,y);k.screw(.0031,p.x+Math.sign(p.x)*.0003,y,p.z,m.bright,m.dark,y*20);}}
 const strap=gripSurface(steel),fine=isHdDetail()?2.2:.7;
 k.checker((u,v)=>strap(-Math.PI/2+u,v,-.0001),[-.5,.5],[-.108,-.056],Math.round(7*fine),Math.round(24*fine),.0004,m.frame);
 k.checker((u,v)=>strap(Math.PI/2+u,v,-.0001),[-.5,.5],[-.112,-.058],Math.round(7*fine),Math.round(25*fine),.0004,m.dark);
 // Controls: slide stop, extended thumb safety, magazine catch, plunger tube, pins.
 k.plate([[g-.0605,bottom-.008],[g-.049,bottom-.008],[g-.018,bottom-.0062],[g-.0135,bottom-.0036],[g-.0155,bottom+.0002],[g-.029,bottom-.0008],[g-.0605,bottom-.0022]],.0024,m.dark,
   undefined,-fh-.0008,[],.0007);
 k.plate([[g-.012,bottom-.008],[g+.016,bottom-.0115],[g+.031,bottom-.0098],[g+.0315,bottom-.0012],[g+.022,bottom+.0006],[g+.0165,bottom-.0048],[g-.0105,bottom-.0038]],.0036,m.dark,
   undefined,-fh-.0014,[],.001);
 k.rod([[-fh-.0008,bottom-.0095,g-.016],[-fh-.0008,bottom-.0108,g+.012]],.0013,m.pin);
 k.pin(.0043,.0032,-fh-.0004,-.0208,g-.0215,m.dark);k.pin(.0024,.0036,-fh-.0006,-.0208,g-.0215,m.pin);
 for(const x of [-1,1]){k.pin(.0023,.001,x*(fh+.0001),bottom-.0145,g+.0085,m.dark);k.pin(.0023,.001,x*(fh+.0001),bottom-.0138,g+.024,m.dark);}
 k.pin(.0032,.0012,fh+.0002,bottom-.0052,g-.055,m.dark);
 // Ring hammer, cocked.
 k.plate([[back-.004,bottom-.003],[back+.006,bottom-.001],[back+.0105,bottom+.0062],[back+.0172,bottom+.0098],[back+.0205,bottom+.0152],[back+.0172,bottom+.0186],[back+.0108,
   bottom+.0172],[back+.004,bottom+.0092],[back-.004,bottom+.003]],.0076,m.dark,undefined,0,
  [[[back+.0116,bottom+.0112],[back+.0154,bottom+.0118],[back+.0172,bottom+.0146],[back+.0146,bottom+.0158],[back+.0116,bottom+.0142]]],.0011);
 for(let i=0;i<4;i++){const b=k.box(.0074,.0008,.0008,0,bottom+.0186-i*.0012,back+.0182+i*.0008,m.pin);b.rotation.x=.7;}
 // Magazine with a bumper pad, and a bevelled well around the grip's mouth.
 k.box(.0205,.02,.046,0,-.112,g+.0285,m.bright,o.magazine);
 buildFloorPlate(k,[g-.0008,g+.0592],[-.1405,-.1172],.0152,m.dark,o.magazine,.0024);
 buildSights(k,back-.012,front+.0125,top,m,o.sights);
 return {muzzle:[0,bore,c0-.001],travel:[0,0,.024]};
}

/** Sawn-off side-by-side: two barrels with a rib, a rounded action with outside hammers, twin triggers, walnut furniture. */
function buildDouble(k:SidearmTools,s:SidearmSpec,m:SidearmMaterials):SidearmResult{
 const {front,back,top,grip:g}=s,by=top-.0215,hd=isHdDetail();
 for(const x of [-.0128,.0128]){
  k.loft([[.0192,.0148],[.008,.0148],[-.03,.0136],[-.09,.0129],[front+.004,.0127],[front+.0008,.0127],[front,.0121]].map(([z,r])=>
   Array.from({length:hd?72:26},(_,i)=>{const a=i/(hd?72:26)*Math.PI*2;return [x+Math.cos(a)*r,by+Math.sin(a)*r,z] as [number,number,number];})),m.metal).name='barrel';
  k.ring(.0109,.0013,x,by,front,m.bright);k.tube(.0104,front+.0006,front-.0002,by,m.dark,undefined,x,28);
 }
 // Matted top rib between the barrels, under rib, keel and a brass bead.
 k.bar([[-.0046,by+.006],[.0046,by+.006],[.0038,by+.0146],[-.0038,by+.0146]],front+.0012,.02,m.metal,undefined,.0004);
 for(let z=front+.006;z<.014;z+=hd?.0022:.006)k.box(.0068,.0005,.0009,0,by+.0147,z,m.dark);
 k.bar([[-.0042,by-.0135],[.0042,by-.0135],[.003,by-.005],[-.003,by-.005]],front+.0012,.02,m.metal,undefined,.0004);
 k.ball(.0021,0,by+.0162,front+.0075,m.brass);
 // Splinter fore-end: hugs both barrels, tapers to a rounded tip, checkered sides, steel nose.
 const around=hd?64:28,wood=(z:number,w:number,d:number):Ring=>Array.from({length:around},(_,i)=>{const [x,y]=superPoint(i/around*Math.PI*2,w,d,2.7);return [x,by-.0098+y,z];});
 const foreHalf=(z:number)=>.0268-.0064*Math.max(0,(-.03-z)/.095)**1.6,foreDeep=(z:number)=>.0146-.0036*Math.max(0,(-.03-z)/.095)**1.6;
 const zs=hd?Array.from({length:22},(_,i)=>.0125-i*.0062):[.0125,-.01,-.035,-.06,-.085,-.105,-.1177];
 const tip=zs[zs.length-1];
 k.loft([...zs.map(z=>wood(z,foreHalf(z),foreDeep(z))),wood(tip-.0045,foreHalf(tip)*.88,foreDeep(tip)*.86),wood(tip-.007,foreHalf(tip)*.6,foreDeep(tip)*.55)],m.frame).name='fore-end';
 for(const s1 of [-1,1])k.checker((u,v)=>{const [x,y]=superPoint(u,foreHalf(v),foreDeep(v),2.7);return new T.Vector3(s1*x,by-.0098+y,v);},[-1.15,-.16],[-.092,-.004],hd?24:6,hd?96:26,
   hd?.00032:.00045,m.frame);
 k.plate([[tip-.0066,by-.012],[tip+.006,by-.0252],[tip+.012,by-.0252],[tip+.012,by-.0215],[tip-.002,by-.01]],.011,m.dark,undefined,0,[],.0012);
 // Action body: rounded box with ball fences, drop points behind, a scroll line and gold-washed screws.
 const body=(z:number,w:number,hi:number,lo:number,n:number):Ring=>Array.from({length:around},(_,i)=>{const [x,y]=superPoint(i/around*Math.PI*2,w,(hi-lo)/2,n);return [x,(hi+lo)/2+y,z];});
 k.loft([body(.0145,.0262,top-.0025,-.0165,4.6),body(.016,.0272,top-.0012,-.0172,4.6),body(.034,.0272,top-.0006,-.0172,4.4),body(.05,.0262,top-.0014,-.0168,4),body(.064,.0232,top-.0062,-.0158,3.4),
  body(back+.001,.0192,top-.0135,-.0145,3)],m.dark).name='receiver';
 for(const x of [-1,1]){
  k.ball(.0118,x*.0128,by+.0062,.0415,m.dark);
  k.plate([[.0205,-.0128],[.046,-.0128],[.0615,-.0075],[.0665,-.0002],[.0565,.0052],[.0468,.0118],[.0205,.0132]],.0014,m.metal,undefined,x*.0266,[],.0004);
  k.rod([[x*.0274,-.0106,.0232],[x*.0274,-.0104,.0445],[x*.0272,-.0052,.0598],[x*.027,-.0004,.0632],[x*.0272,.0032,.0545],[x*.0274,.0094,.0452],[x*.0274,.0106,.0232]],.00032,m.brass);
  for(const [cy,cz,r] of [[-.0032,.0325,.0042],[.0026,.0402,.0034],[-.0042,.0478,.0032]] as const)k.rod(Array.from({length:9},(_,i)=>{const a=i/8*Math.PI*3.2,q=r*(1-i/9.5);
    return [x*.0274,cy+Math.sin(a)*q,cz+Math.cos(a)*q] as [number,number,number];}),.00026,m.brass);
  k.screw(.0024,x*.0275,-.0084,.0262,m.bright,m.dark,.3);k.screw(.0019,x*.0274,.0072,.0262,m.bright,m.dark,1.1);k.pin(.0042,.0014,x*.0268,-.0108,.0178,m.bright);
  // Outside hammers, half cocked, with a curled spur.
  k.plate([[.0548,by-.006],[.0632,by-.0042],[.0668,by+.0052],[.0692,by+.0145],[.0762,by+.0212],[.0806,by+.0272],[.0776,by+.0292],[.0698,by+.0264],[.0622,by+.0194],[.0572,by+.0172],
    [.0538,by+.0152],[.054,by+.0116],[.0572,by+.0106],[.0562,by+.003]],.0058,m.metal,
   undefined,x*.0232,[],.0011);
  k.pin(.0046,.0016,x*.0262,by+.0002,.0592,m.bright);
  for(let i=0;i<3;i++){const b=k.box(.0054,.0007,.0009,x*.0232,by+.0286-i*.0014,.0768-i*.0016,m.pin);b.rotation.x=.6;}
 }
 // Top lever and tang safety.
 k.loft([[.047,.0052,.0018],[.056,.0042,.002],[.07,.0032,.0019],[.079,.0046,.0021],[.0845,.0052,.0021],[.0875,.0034,.0012]].map(([z,w,d])=>
  Array.from({length:20},(_,i)=>{const [x,y]=superPoint(i/20*Math.PI*2,w,d,2.6);return [x+Math.max(0,z-.06)*.12,top-.0012-Math.max(0,z-.058)*.2+y,z] as [number,number,number];})),m.metal);
 k.pin(.0038,.0012,0,top-.0002,.0512,m.bright).rotation.z=0;
 // Round trigger guard running into the grip, and the two triggers.
 k.plate([[g-.0985,-.0142],...bend([[g-.099,-.024],[g-.0955,-.0375],[g-.0865,-.0482],[g-.0715,-.0548],[g-.054,-.0562],[g-.037,-.0535],[g-.0235,-.0482],[g-.0125,-.0485],[g-.0055,
   -.053]]),[g-.004,-.0475],
  [g-.0135,-.038],[g-.0155,-.0142]],.0092,m.dark,undefined,0,
  [[...bend([[g-.093,-.0165],[g-.0932,-.0255],[g-.0895,-.0365],[g-.081,-.0455],[g-.0685,-.0508],[g-.053,-.0522],[g-.0385,-.0496],[g-.0275,-.0435],[g-.0218,-.033],[g-.0225,
    -.0165]])]],.0022).name='trigger guard';
 buildTrigger(k,g-.048,-.03,m.bright,'plain',m.pin);
 k.plate([[g-.03,-.012],[g-.0348,-.022],[g-.0352,-.029],[g-.033,-.0362],[g-.0348,-.0375],[g-.0402,-.0335],[g-.0425,-.026],[g-.0402,-.012]],.0062,m.bright,undefined,0,[],.001);
 // Bird's-head grip in oiled walnut: slim wrist, checkered panels, a curled butt with a steel cap and screw.
 const shape=gripAt(g,[[.0165,-.004,.0215,.0118],[.012,-.0105,.0262,.0152],[.003,-.0142,.0335,.0162],[-.01,-.0168,.0398,.0159],[-.026,-.0178,.0442,.0154],[-.046,-.0156,.0474,.0154],
   [-.072,-.0112,.0506,.0162],[-.096,-.0062,.0562,.017],
  [-.116,-.0022,.0618,.0174],[-.131,.0015,.0668,.0166],[-.1415,.011,.0692,.0134],[-.147,.0262,.0625,.0068]],2.4);
 // Steel tang running from the action down the back of the wrist, and the lower tang ahead of the grip.
 const spine=gripSurface(shape),tang=[.0145,.009,.0015,-.008,-.02,-.034,-.046].map(y=>[spine(Math.PI/2,y).z,y] as Point);
 k.plate([[.0655,.0205],...bend([[.0745,.0195],...tang.map(([z,y],i)=>[z+(i===6?.0001:.0011),y] as Point)]),...bend(tang.map(([z,y])=>[z-.007,y] as Point).reverse()),[.0655,.008]],
   .0104,m.dark,undefined,0,[],.0016).name='tang';
 for(const y of [.004,-.036]){const o=k.pin(.0024,.0012,0,y,spine(Math.PI/2,y).z+.0011,m.bright);o.rotation.set(Math.PI/2,0,0);}
 k.loft(gripRings(shape),m.frame).name='grip';
 checkerGrip(k,shape,[-.103,-.03],[-.86,.86],m.frame,15,isHdDetail()?.00036:.0005,false,(u,v)=>Math.abs(u-.5)<.5-.34*Math.max(0,v-.72)/.28-.2*Math.max(0,.16-v)/.16);
 k.pin(.0046,.002,0,-.1472,g+.0445,m.dark).rotation.z=0;k.box(.0009,.0006,.0072,0,-.1482,g+.0445,m.bright);
 return {muzzle:[.0128,by,front],travel:[0,0,0]};
}

export function buildSidearm(id:SidearmId,spec:SidearmSpec,materials:SidearmMaterials,groups:SidearmGroups,geometry:(g:T.BufferGeometry)=>T.BufferGeometry):SidearmResult{
 const k=createSidearmTools(groups.root,geometry);
 return id==='shorty'?buildDouble(k,spec,materials):id==='bandit'?buildCustom(k,spec,materials,groups):buildPolymer(k,id,spec,materials,groups);
}

/** Face of the Sheriff's muzzle in weapon space. */
export const REVOLVER_MUZZLE:[number,number,number]=[0,.031,-.226];
/** Middle of the gap between the cylinder's front face and the barrel, where the side jets of the flash leave. */
export const REVOLVER_GAP_Z=-.015;
export interface RevolverMaterials {steel:M;cylinder:M;edge:M;dark:M;wood:M;inlay:M;brass:M;}
/**
 * The Sheriff: a large-frame double-action .44 with a 6.5 inch barrel. Round barrel with a vented rib and a full underlug,
 * an open-topped window filled by the fluted cylinder on its crane, a rounded recoil shield, a side plate with screws, and
 * walnut target stocks around an exposed steel back strap.
 */
export function buildRevolver(m:RevolverMaterials,groups:{root:T.Group;cylinder:T.Group;hammer:T.Group},geometry:(g:T.BufferGeometry)=>T.BufferGeometry){
 const k=createSidearmTools(groups.root,geometry),{steel,edge,dark,wood,brass}=m,hd=isHdDetail(),bore=.031,around=hd?96:32;
 const round=(z:number,r:number,y=bore,n=around):Ring=>Array.from({length:n},(_,i)=>{const a=i/n*Math.PI*2;return [Math.cos(a)*r,y+Math.sin(a)*r,z];});
 // Frame: thin at the top strap and the window, thicker where the recoil shield and the grip frame are.
 const top=.0535,window:Point[]=[[-.0158,-.0188],[.0508,-.0188],[.0508,.0436],[-.0158,.0436]];
 k.plate([[-.0335,top],[.058,top],...bend([[.0655,.0518],[.0712,.0455],[.0745,.037],[.0815,.0305],[.0905,.0275],[.0948,.021],[.0952,.008],[.0985,-.012],[.1035,-.04]]),[.106,-.06],[.06,-.062],
  ...bend([[.044,-.054],[.034,-.046],[.0225,-.0395],[.006,-.0355],[-.012,-.0315],[-.0245,-.0235],[-.031,-.0115],[-.0335,.002]])],.0205,steel,undefined,0,[window],.0022).name='receiver';
 // Forged shoulders: the barrel ring in front of the window and the recoil shield behind it.
 k.loft([round(-.0166,.0158),round(-.0185,.0178),round(-.0315,.0174),round(-.0342,.0158)],steel);
 k.loft([[.0508,.0292],[.0535,.0304],[.0585,.0296],[.0645,.0246],[.0705,.0168],[.0745,.0095]].map(([z,r])=>round(z,r,.012-(z-.0508)*.25)),steel).name='recoil shield';
 // Side plate line, screws, cylinder release and the crane's front end.
 k.plate([[.056,-.0345],...bend([[.0945,-.036],[.0945,-.012],[.088,.012],[.078,.0215],[.066,.0215]]),[.056,.016]],.0006,steel,undefined,.0104,[],.0002);
 for(const [y,z] of [[-.029,.0905],[-.0295,.062],[.0165,.0745]] as const)k.screw(.0027,.0112,y,z,dark,edge,y*40);
 k.screw(.0025,.0108,-.0262,-.0115,dark,edge,.4);k.screw(.0025,-.0108,-.0285,.0885,dark,edge,1.2);k.pin(.0028,.0008,-.0104,-.0222,.0345,edge);k.pin(.0028,.0008,.0104,-.0222,.0345,edge);
 k.plate([[.0665,.0165],[.0685,.0215],[.0825,.0225],[.0868,.019],[.0868,.0125],[.0815,.0095],[.0685,.0115]],.0052,dark,undefined,-.0122,[],.0016);
 for(let i=0;i<5;i++)k.box(.0008,.0082,.0009,-.0149,.0162,.0718+i*.0026,edge);
 k.plate([[-.0162,-.0192],[-.0162,.0132],...bend([[-.0205,.0148],[-.0262,.0108],[-.0288,.0005],[-.0268,-.0115],[-.0215,-.0192]])],.0216,steel,undefined,-.0004,[],.0016);
 // Barrel, crowned muzzle, full underlug with the shrouded ejector rod.
 const end=REVOLVER_MUZZLE[2];
 k.loft([round(-.0325,.0149),round(-.05,.0144),round(end+.0078,.0139),round(end+.0033,.0134),round(end+.0003,.0116)],steel).name='barrel';
 k.ring(.0083,.0021,0,bore,end+.0006,edge);k.tube(.0066,end+.003,end+.0001,bore,dark,undefined,0,24);
 const lug:Point[]=[[-.0332,.034],[-.0332,.0042],...bend([[-.037,.0012],[-.048,.0002],[-.13,.0002],[end+.026,.0006],[end+.0155,.0034],[end+.0092,.0095],[end+.0068,.018]]),[end+.0068,.034]];
 k.plate(lug,.0172,steel,undefined,0,[],.0044).name='underlug';
 for(const x of [-1,1])k.plate([[-.0405,.0072],[-.112,.0072],[-.118,.0105],[-.112,.0138],[-.0405,.0138]],.0012,dark,undefined,x*.0082,[],.0004);
 for(const x of [-1,1]){k.rod([[x*.0084,.0105,-.0405],[x*.0084,.0105,-.1125]],.0021,edge);k.ball(.0026,x*.0082,.0105,-.1115,edge);}
 // Vented rib: posts with sky between them, a matted top, the ramp front sight and a square-notch rear sight.
 const vents=Array.from({length:4},(_,i)=>{const z=-.058-i*.036;return [[z,.0462],[z-.0225,.0462],[z-.0255,.0503],[z-.003,.0503]] as Point[];});
 k.plate([[-.0325,.0425],[-.0325,top+.0004],[end+.0055,top+.0004],[end+.0035,.0425]],.0092,steel,undefined,0,vents,.0007).name='barrel rib';
 for(let z=end+.012;z<.05;z+=hd?.0026:.0062)k.box(.0052,.0004,.0011,0,top+.0004,z,dark);
 k.plate([[end+.0425,top],[end+.0075,top],[end+.0065,.064],[end+.0095,.067],[end+.0145,.0668]],.0036,dark,undefined,0,[],.0004);
 k.plate([[end+.0165,.0592],[end+.0098,.0592],[end+.0098,.0664],[end+.0125,.0664]],.0038,m.inlay,undefined,0,[],.0002);
 k.plate([[.0325,top-.0004],[.0705,top-.0004],[.0725,.0565],[.068,.0592],[.0425,.0578]],.0132,dark,undefined,0,[],.0012);
 k.bar([[-.0112,.0575],[.0112,.0575],[.0112,.0628],[.0098,.0637],[.0026,.0637],[.0026,.0594],[-.0026,.0594],[-.0026,.0637],[-.0098,.0637],[-.0112,.0628]],.0655,.0712,dark,undefined,.0004);
 k.screw(.0022,.0112,.0602,.0685,edge,dark,.8);
 // Cylinder: six flutes between the chambers, stop notches, a recessed back with the ratchet and case heads.
 const c=groups.cylinder;c.position.set(0,.012,.018);
 const n=hd?216:48,half=.0315,R=.0305,rows:[number,number,number][]=[[-half,.0282,0],[-half+.0009,.0292,0],[-half+.0032,R,.12],[-half+.007,R,.75],[-half+.0115,R,1],[half-.0245,R,1],
   [half-.0195,R,.72],[half-.0165,R,.25],[half-.0145,R,0],
  [half-.0062,R,0],[half-.0055,R-.0004,0],[half-.0048,R,0],[half-.0012,R,0],[half,R-.0011,0]];
 const cyl=rows.map(([z,r,depth])=>Array.from({length:n},(_,i)=>{const a=i/n*Math.PI*2,f=Math.max(0,-Math.cos(a*6)),q=r-.0052*depth*f**1.6;return [Math.sin(a)*q,Math.cos(a)*q,
   z] as [number,number,number];}));
 k.loft(cyl,m.cylinder,c,false,'axisZ');
 for(let i=0;i<6;i++){const a=i*Math.PI/3,x=Math.sin(a)*.019,y=Math.cos(a)*.019;
  k.ring(.0076,.0006,x,y,-half-.0001,edge,c);k.tube(.0074,-half+.001,-half-.0004,y,dark,c,x,24);
  k.tube(.0086,half-.001,half+.0014,y,brass,c,x,24);k.tube(.0031,half+.001,half+.0017,y,edge,c,x,16);k.ring(.0033,.0003,x,y,half+.0015,dark,c);
  const b=a+Math.PI/6*.72,o=k.box(.0042,.0012,.0068,Math.sin(b)*(R-.0004),Math.cos(b)*(R-.0004),half-.0102,dark,c);o.rotation.z=-b;}
 k.tube(.0082,half-.001,half+.0026,0,edge,c,0,18);k.tube(.0052,-half+.002,-half-.0026,0,edge,c,0,20);
 // Trigger guard forged with the frame, and a broad grooved trigger.
 k.plate([[.0485,-.046],...bend([[.0445,-.0605],[.0375,-.0762],[.0265,-.0878],[.0115,-.0935],[-.0065,-.0925],[-.0215,-.0845],[-.0318,-.0702],[-.0365,-.0525],[-.0362,-.0325]]),
   [-.0335,-.012],[.006,-.03]],.0128,steel,undefined,0,
  [[...bend([[.0395,-.0515],[.0372,-.0632],[.0308,-.0755],[.0218,-.0838],[.0095,-.0878],[-.0052,-.0868],[-.0172,-.0802],[-.0258,-.068],[-.0298,-.0525],[-.0296,-.0385]]),[-.0252,
    -.0322],[.006,-.0395],[.03,-.047]]],.0024).name='trigger guard';
 k.plate([[.0165,-.034],...bend([[.0145,-.047],[.0125,-.0585],[.0132,-.068],[.0106,-.0748]]),[.0078,-.0752],...bend([[.0042,-.0698],[.0018,-.06],[.002,-.049],[.0045,-.034]])],.0092,
   dark,undefined,0,[],.0016).name='curved trigger';
 // Hammer: pivots inside the frame; a wide checkered target spur.
 const pivot:Point=[.0745,.0215],h=(points:Point[]):Point[]=>points.map(([z,y])=>[z-pivot[0],y-pivot[1]]);groups.hammer.position.set(0,pivot[1],pivot[0]);
 k.plate(h([[.068,.0225],...bend([[.0715,.0365],[.0762,.0478],[.0815,.0575],[.0895,.0668],[.1,.0735],[.1095,.0752]]),...bend([[.1112,.0725],[.1052,.0672],[.0985,.0588],[.0935,.047],
   [.0905,.0335],[.0868,.022]])]),.0086,dark,groups.hammer,0,[],.0014);
 k.plate(h([[.0935,.0688],[.1005,.0738],[.1095,.0756],[.1122,.0728],[.1055,.0682],[.0985,.0642]]),.0152,dark,groups.hammer,0,[],.0012);
 for(let i=0;i<(hd?7:4);i++){const t=i/(hd?6:3),o=k.box(.0138,.0007,.001,0,.0733-pivot[1]+t*.0026,.0985-pivot[0]+t*.0105,edge,groups.hammer);o.rotation.x=.25;}
 // Steel grip frame, seen as the back and front straps between the stocks.
 const stock:GripShape={keys:[[-.026,.0585,.0925,.0098],[-.036,.0495,.0962,.0166],[-.05,.0432,.1005,.0198],[-.066,.0352,.1045,.0208],[-.082,.0342,.108,.0214],[-.1,.0372,.1125,.0222],
   [-.122,.0425,.119,.0234],[-.144,.0498,.1262,.0244],[-.16,.0565,.1295,.0248],
  [-.169,.0615,.1285,.0242],[-.1755,.0685,.122,.0196]],squareness:2.7},skin=gripSurface(stock);
 const back=[-.03,-.044,-.06,-.078,-.096,-.112].map(y=>[skin(Math.PI/2,y).z,y] as Point);
 k.plate([...bend(back.map(([z,y])=>[z+.0009,y])),...bend(back.map(([z,y])=>[z-.012,y] as Point).reverse())],.0148,steel,undefined,0,[],.0022).name='grip frame';
 k.loft(gripRings(stock),wood).name='grip';
 const fine=hd?1.9:.85;
 for(const turn of [0,Math.PI]){const s=turn?-1:1;
  k.checker((u,v)=>skin(turn+s*u,v,-.0001),[-.95,.9],[-.152,-.058],Math.round(16*fine),Math.round(27*fine),hd?.00036:.0005,wood,undefined,(u,v)=>{
   // Two pointed panels around a plain diamond with the stock screw in it.
   const edgeLine=.5-.42*Math.max(0,v-.8)/.2-.3*Math.max(0,.24-v)/.24;return Math.abs(u-.5)<edgeLine&&Math.abs(u-.5)*1.3+Math.abs(v-.52)*2>.27;});
  const p=skin(turn,-.103);k.screw(.0036,p.x+Math.sign(p.x)*.0002,-.103,p.z,edge,dark,.6);
  const q=skin(turn,-.0525);k.pin(.0048,.0012,q.x,-.0525,q.z,brass,undefined,24);k.ring(.0034,.0004,q.x+Math.sign(q.x)*.0006,-.0525,q.z,dark).rotation.y=Math.PI/2;}
 return {muzzle:REVOLVER_MUZZLE};
}
