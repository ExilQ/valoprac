import * as T from 'three';
import type {KnifeSkinId} from '../types';
import type {VisualMaterialId} from '../../config/materials';
import {KARAMBIT,karambitEdge,karambitHandleOutline,karambitSpine} from './KarambitGeometry';
import {V,along,noise,ramp,steps,type BladeSurface,type GripSurface,type KnifeBuilder,type Material,type Point,type SectionKey} from './KnifeParts';

/**
 * 13.32: the thirteen knives and swords, each modelled part by part (docs/KNIFE_DESIGNS.md).
 * Realistic ones follow how the real thing is made; the fantasy and science-fiction ones are original designs
 * for VALOPRAC. Blade toward -z from the guard at z = 0, handle toward +z, +y the spine side.
 * The hand is fitted to whatever stands between z = .01 and .09 (KnifeView), so handles stay 19-30 mm thick there.
 */
export interface KnifeFinishes {
  surface(family:VisualMaterialId,tint:number,o?:{roughness?:number;metalness?:number;clearcoat?:number}):Material;
  /** Light of its own; `pulse` 0..1 breathes slowly by that share. */
  glow(color:number,intensity:number,pulse?:number):Material;
}
export interface KnifeDesign {
  /** Blade point (z, y), which every attack puts on the crosshair. */
  tip:Point;
  /** Pieces that hover clear of the rest by design. */
  floating?:number;
  build(k:KnifeBuilder,f:KnifeFinishes):void;
}
const {lerp}=T.MathUtils,TAU=Math.PI*2;
/** Outline with every point mirrored to the other side of the x axis (left half drawn from the right one). */
const both=(right:readonly Point[]):Point[]=>[...right,...right.slice().reverse().filter(([x])=>Math.abs(x)>1e-6).map(([x,y]):Point=>[-x,y])];
const oval=(rx:number,ry:number,n=28,wave=0,lobes=4,cy=0):Point[]=>Array.from({length:n},(_,i)=>{const a=i/n*TAU,r=1+wave*Math.cos(a*lobes);return [Math.cos(a)*rx*r,cy+Math.sin(a)*ry*r];});
/** Straight blade described by its spine and edge heights along z. */
function straight(k:KnifeBuilder,o:{at:number[];top:(z:number)=>number;low:(z:number)=>number;section:(z:number)=>readonly SectionKey[];
  finish:(key:number,u:number,z:number)=>Material;crease?:number;rough?:(t:number,key:number,side:number)=>number}):BladeSurface{
  return k.blade({at:o.at,spine:z=>[z,o.top(z)],edge:z=>[z,o.low(z)],section:o.section,finish:o.finish,crease:o.crease,rough:o.rough});
}
/** Diamond silk wrap: two pairs of flat ribbons crossing on the flats, over a pale rayskin core. */
function diamondWrap(k:KnifeBuilder,at:GripSurface,from:number,to:number,turns:number,mat:Material,strand:[number,number]=[.0027,.00085]){
  for(const s of [1,-1])for(const phase of [Math.PI/2,-Math.PI/2])k.wind(at,from,to,s*turns,strand,mat,{phase,lift:.0004+(s>0?.0003:0),perTurn:14});
}
/** Rope relief for one winding: height of cord round a grip. */
const cordRelief=(pitch:number,height:number,slant=1)=>(a:number,z:number)=>height*Math.sqrt(Math.abs(Math.sin(Math.PI*(z/pitch+slant*a/TAU))));
/** Hexagon outline round (z, y). */
const hex=(z:number,y:number,r:number,turn=0):Point[]=>Array.from({length:6},(_,i)=>[z+Math.cos(turn+i/6*TAU)*r,y+Math.sin(turn+i/6*TAU)*r]);
const rect=(z0:number,z1:number,y0:number,y1:number,c=0):Point[]=>c?[[z0+c,y0],[z1-c,y0],[z1,y0+c],[z1,y1-c],[z1-c,y1],[z0+c,y1],[z0,y1-c],[z0,y0+c]]:[[z0,y0],[z1,y0],[z1,y1],[z0,y1]];

/** Combat knife: black clip-point blade with a fuller and sawback, steel guard, sculpted scales on a full tang. */
const field:KnifeDesign={tip:[-.18,.0035],build(k,f){
  const black=f.surface('painted-metal',0x23282b,{roughness:.46,metalness:.72}),ground=f.surface('brushed-metal',0x7f8a8e,{roughness:.3}),honed=f.surface('brushed-metal',0xdfe6e8,{roughness:.16,
    metalness:.95});
  const steel=f.surface('steel',0x596368,{roughness:.34}),scale=f.surface('composite',0x4b5240,{roughness:.8}),liner=f.surface('painted-metal',0xc0622a,{roughness:.5,metalness:.2}),
    dark=f.surface('steel',0x14181a,{roughness:.6});
  const clip=along([[-.18,.0035],[-.166,.0085],[-.146,.0134],[-.122,.0166],[-.112,.0172],[.006,.0172]],true);
  const low=along([[-.18,.0035],[-.172,-.0032],[-.156,-.0098],[-.134,-.0142],[-.1,-.0152],[-.03,-.0142],[.006,-.0138]],true);
  // Eleven saw teeth, cut forward of the guard; a rounded choil where the edge starts.
  const saw=(z:number)=>z>-.088&&z<-.033?.0026*((-.033-z)%.005/.005):0,choil=(z:number)=>.0042*Math.exp(-(((z+.02)/.0036)**2));
  const teeth=Array.from({length:12},(_,i)=>-.033-i*.005),cuts=[...teeth,...teeth.map(z=>z-.0002)],full=(z:number)=>.0025*(1-.55*ramp(-.12,-.18,z));
  const blade=straight(k,{at:steps(.004,-.18,62,cuts),top:clip,low,
    section:z=>{const h=full(z),g=ramp(-.02,-.036,z),d=ramp(-.03,-.038,z)*ramp(-.128,-.112,z),swedge=ramp(-.112,-.124,z),end=1-ramp(-.172,-.18,z)*.9,tall=clip(z)-low(z)+1e-6,c=choil(z)/tall;
      return [[saw(z)/tall,h*lerp(.82,.12,swedge)],[.17,h],[.23,h],[.27,h-.0011*d],[.37,h-.0011*d],[.41,h],[.52,h*end],[.88-c,lerp(h,.00075,g)*end],[1-c,lerp(h*.8,.00006,g)]];},
    finish:(n,_u,z)=>n===7&&z<-.024||n===8&&z<-.024?honed:n===6&&z<-.03?ground:n===0&&z<-.114?ground:black});
  // Data etched on the ricasso, original marks only.
  k.inlay(blade,[[-.0085,.3],[-.0085,.62]],.0004,ground);k.inlay(blade,[[-.0105,.3],[-.0105,.5]],.0004,ground);
  k.slab([...oval(.0092,.0245,30,0,4,-.001).map(([x,y]):Point=>[x*(1-.22*Math.abs(y)/.025),y<0?y*1.28:y])],-.0005,.0062,steel,{holes:[oval(.0022,.0022,10,0,1,-.0255)],bevel:.0014});
  k.slab(oval(.0088,.0152,26),.006,.0082,dark,{bevel:.0005});
  // Tang with a lanyard hole and a glass-breaker point, liners, then the scales with grooves for the fingers.
  const swell=along([[.004,.0126],[.02,.0142],[.03,.0128],[.05,.0142],[.07,.0128],[.09,.0138],[.106,.0148],[.115,.0144]],true),belly=(z:number)=>-swell(z)-.0008,
    back=(z:number)=>.0132+.0012*Math.sin((z-.01)*30);
  const side=(from:number,to:number,grow:number):Point[]=>[...steps(from,to,26).map((z):Point=>[z,back(z)+grow]),...steps(to,from,26).map((z):Point=>[z,belly(z)-grow])];
  k.plate([...side(.004,.112,.0006).slice(0,27),[.121,.0112],[.1285,.0035],[.1285,-.0035],[.12,-.0118],...side(.004,.112,.0006).slice(27)],.0048,black,{holes:[oval(.0032,.0032,12).map(([a,
    b]):Point=>[a+.1195,b])],bevel:.0009});
  k.plate(side(.0085,.109,.0001),.0068,liner,{bevel:.0003});
  const centre=(z:number)=>(back(z)+belly(z))/2;
  for(const s of [1,-1]){const n=22,ring=(z:number,end:number)=>Array.from({length:n},(_,j)=>{const a=-Math.PI/2+Math.PI*j/(n-1),hy=(back(z)-belly(z))/2*end;
      // Milled grooves run forward and down across the palm swell.
      const groove=Math.max(0,Math.cos((z*1.0+Math.sin(a)*.006)*TAU/.0092))**6*.00075*(Math.abs(Math.sin(a))<.8?1:0);
      return V(s*(.0032+(Math.cos(a)**.55)*(.0078*end-groove)),centre(z)+Math.sin(a)*hy,z);});
    const zs=steps(.0085,.109,78);k.loft(zs.map((z,i)=>ring(z,i===0||i===zs.length-1?.86:1)),scale,.5);}
  for(const z of [.0165,.0995]){k.studs(z,centre(z),.0104,.0036,.0011,steel,dark);}
  // Thumb jimping on the spine just ahead of the guard.
  for(let i=0;i<4;i++)k.bar([V(-.0024,.0174,-.006-i*.0032),V(.0024,.0174,-.006-i*.0032)],[.0007,.0006],black,{sides:4,up:V(0,1,0)});
}};

/** Tanto in full mounts: ridged blade with a temper line and groove, copper collar, pierced guard, silk over rayskin. */
const tanto:KnifeDesign={tip:[-.188,.0168],build(k,f){
  const flat=f.surface('steel',0x4d585e,{roughness:.2}),skin=f.surface('brushed-metal',0x8f9ba1,{roughness:.26}),temper=f.surface('brushed-metal',0xe9eef0,{roughness:.42,metalness:.8}),
    honed=f.surface('steel',0xf4f7f8,{roughness:.1});
  const copper=f.surface('brushed-metal',0xc08a4a,{roughness:.3}),iron=f.surface('steel',0x2b2d30,{roughness:.62,metalness:.8}),gold=f.surface('steel',0xe0b252,{roughness:.24}),
    ray=f.surface('plaster',0xe9e2cd,{roughness:.7});
  const silk=f.surface('fabric',0x1c4f57,{roughness:.82}),lacquer=f.surface('plastic',0x15181b,{roughness:.25,clearcoat:.8});
  // A shallow curve along the whole blade; the point breaks off the edge line at the yokote.
  const sori=(z:number)=>.0075*(z/.188)**2,yokote=-.158,top=(z:number)=>.0125+sori(z)-.0032*ramp(-.17,-.188,z),width=along([[-.188,.0001],[-.182,.0078],[-.172,.0146],[yokote,.0205],[-.02,.0232],
    [.004,.0236]]);
  const wave=(z:number)=>.76+.035*Math.sin(z*210)+.03*Math.sin(z*97+1)+.018*Math.sin(z*431),thick=(z:number)=>.0031*(1-.3*ramp(-.02,-.188,z));
  const blade=straight(k,{at:steps(.004,-.188,86,[yokote,-.172,-.182]),top,low:z=>top(z)-width(z),
    section:z=>{const h=thick(z),e=z<yokote?ramp(-.1885,yokote,z):1,d=ramp(-.026,-.032,z)*ramp(-.145,-.137,z)*.0011,ridge=.38,w=lerp(.7,wave(z),e),
      line=(q:number)=>h*e*(1-(q-ridge)/(1-ridge))+.00006;
      return [[0,h*.16*e+.00004],[.06,h*.72*e+.00004],[.13,h*.78*e],[.165,h*.8*e-d],[.255,h*.85*e-d],[.29,h*.9*e],[ridge,h*e+.00004],[w,line(w)],[.93,line(.93)],[1,.00005]];},
    finish:(n,_u,z)=>n===9||n===8?honed:n===7?temper:z<yokote?skin:n===6?skin:n>=2&&n<=4?iron:flat,crease:.22});
  k.inlay(blade,[[yokote,.36],[yokote,.98]],.00022,honed,{depth:.00012});
  // Collar, washers, guard: four lobes, pierced, with a raised gilt rim and falling petals.
  straight(k,{at:steps(.002,-.021,6),top:z=>top(z)+.0011,low:z=>top(z)-width(z)-.0011,section:z=>[[0,.0022],[.08,.0039-.0004*ramp(0,-.021,z)],[.4,.0042-.0004*ramp(0,-.021,z)],[.92,.0024],[1,
    .0014]],finish:()=>copper});
  for(let i=0;i<6;i++)k.inlay(blade,[[-.004-i*.0028,.2],[-.0062-i*.0028,.8]],.00025,gold,{lift:.0018,depth:.0003});
  k.slab(oval(.0092,.0165,28),0,.0014,gold,{bevel:.0004});k.slab(oval(.0092,.0165,28),.0062,.0076,gold,{bevel:.0004});
  const lobes=oval(.0232,.0262,56,.055),slot=(sx:number,sy:number):Point[]=>Array.from({length:9},(_,i)=>{const a=i/9*TAU;return [sx*.0148+Math.cos(a)*.0026,sy*.0088+Math.sin(a)*.0042];});
  k.slab(lobes,.0013,.0063,iron,{holes:[slot(1,1),slot(1,-1),slot(-1,1),slot(-1,-1)],bevel:.0012});
  k.bar([...lobes,lobes[0]].map(([x,y])=>V(x*.985,y*.985,.0038)),[.0032,.0009],gold,{up:[...lobes,lobes[0]].map(([x,y])=>V(x,y,0)),sides:6});
  for(const [x,y,a] of [[.004,.0212,.4],[-.0045,-.0208,2],[-.0165,.001,1]] as const)for(let p=0;p<5;p++){const q=a+p/5*TAU;
    k.ball(V(x+Math.cos(q)*.0014,y+Math.sin(q)*.0014,.0012),[.0009,.0009,.0004],gold,6);}
  // Handle: gilt collar, rayskin core, ornaments under the silk, knotted cap.
  k.grip({from:.0075,to:.0195,half:()=>[.0104,.0142],mat:copper,rows:4});k.grip({from:.0168,to:.0182,half:()=>[.0108,.0146],mat:gold,rows:1});
  const hug=(z:number):[number,number]=>{const s=1-.075*Math.sin(Math.PI*(z-.018)/.1);return [.0094*s,.0132*s];};
  const core=k.grip({from:.0185,to:.1115,half:hug,mat:ray,rows:52,around:40,relief:(a,z)=>.00028*Math.max(0,Math.sin(a*13)*Math.sin(z*1900))});
  // Ornaments: a gilt sprig on each side, stem, three leaves and buds, held down by the silk.
  for(const [z,s] of [[.043,1],[.079,-1]] as const){const on=(dz:number,y:number,lift:number)=>{const p=core(s>0?0:Math.PI,z+dz,lift);return p.setY(y);};
    k.bar([on(-.0115,-.0012,.0004),on(-.004,.0008,.0012),on(.004,-.0006,.0012),on(.0115,.0012,.0004)],[.0008,.0007],gold,{sides:6,up:V(s,0,0)});
    for(const [dz,y,dy] of [[-.0065,.0004,1],[-.0005,.0002,-1],[.0055,-.0002,1]] as const)k.bar([on(dz,y,.0007),on(dz+.0022,y+dy*.0021,.0011),on(dz+.0052,y+dy*.0034,.0006)],
      u=>[.0003+.0014*Math.sin(Math.PI*Math.min(.92,u+.08)),.0006],gold,{sides:6,up:V(s,0,0)});
    for(const [dz,y] of [[-.0025,.0024],[.0032,-.0026],[.0098,.0028]] as const)k.ball(on(dz,y,.0008),[.0009,.0011,.0011],gold,8);}
  diamondWrap(k,core,.0195,.108,3.4,silk,[.0032,.00095]);
  k.grip({from:.1095,to:.1155,half:z=>{const s=1-.45*ramp(.1103,.1158,z);return [.0102*s,.0135*s];},mat:lacquer,rows:7});
  for(const s of [1,-1])k.gem(V(s*.0094,0,.1128),[.0012,.0024,.0024],gold,8);
}};

/** Karambit: hollow-ground claw with a jimped back, orange-lined sculpted scales and a notched finger ring. */
const karambit:KnifeDesign={tip:KARAMBIT.tip,build(k,f){
  const steel=f.surface('steel',0x343c41,{roughness:.4}),satin=f.surface('brushed-metal',0x9aa6ab,{roughness:.24}),honed=f.surface('steel',0xf0f4f5,{roughness:.1}),black=f.surface('painted-metal',
    0x1b2023,{roughness:.42,metalness:.75});
  const g10=f.surface('composite',0x20262a,{roughness:.72}),inlay=f.surface('composite',0x59646a,{roughness:.5}),orange=f.surface('painted-metal',0xe0772c,{roughness:.42,metalness:.35}),
    screw=f.surface('steel',0xb7c1c5,{roughness:.22});
  const half=KARAMBIT.bladeThickness/2;
  // Section from the back: false edge toward the point, flat with a dark groove, hollow grind, honed inner edge.
  const blade=k.blade({at:steps(0,1,46),spine:karambitSpine,edge:karambitEdge,
    section:t=>{const h=half*(1-.5*t*t),e=1-ramp(.93,1,t)*.85,d=ramp(.1,.16,t)*ramp(.78,.68,t)*.0009,s=ramp(.45,.58,t);
      return [[t>.1&&t<.42?.045*(Math.floor(t*46+.5)%2):0,h*lerp(.8,.14,s)*e],[.14,h*e],[.2,h*e],[.225,h*e-d],[.295,h*e-d],[.32,h*e],[.44,h*e],[.66,h*.46*e],[.88,h*.23*e],[1,.00006]];},
    finish:(n,u)=>n>=8?honed:n>=6&&u>.03?satin:n===0&&u>.5?satin:n>=2&&n<=4?black:steel,crease:.24});
  k.inlay(blade,[[.14,.26],[.3,.26],[.5,.26],[.7,.26]],u=>.00032*(1-u*.4),orange,{lift:-.0007,depth:.0002});
  const outline=karambitHandleOutline(28,.09,.008) as Point[],scale=KARAMBIT.handleThickness;
  k.plate(karambitHandleOutline(28,.095) as Point[],.0058,steel,{bevel:.001});
  k.plate(karambitHandleOutline(28,.0905,.0085) as Point[],.0108,orange,{bevel:.0012});
  k.plate(outline.map(([z,y]):Point=>[z,y*.95]),scale-.003,g10,{bevel:.0034,crease:.8});
  // Raised grip panel with slanted ribs, and a pale spear inlay down its middle.
  const mid=(z:number)=>.0024*Math.sin(Math.PI*(z-.02)/.072);
  for(const s of [1,-1]){
    for(let i=0;i<11;i++){const z=.0315+i*.0048,r=.0062-.0016*Math.abs(i-5)/5;k.bar([V(s*.0077,mid(z)-r,z-.002),V(s*.0081,mid(z),z),V(s*.0077,mid(z)+r,z-.002)],[.0011,.00062],i%2?g10:inlay,
      {sides:6,up:V(1,0,0)});}
  }
  for(const z of [.0255,.0868])k.studs(z,mid(z)-.0004,.0071,.0032,.0012,screw,black);
  for(let i=0;i<6;i++){const z=KARAMBIT.root-.0025+i*.0036,y=outline.reduce((b,[pz,py])=>py>0&&Math.abs(pz-z)<Math.abs(b[0]-z)?[pz,py]:b,outline[0])[1];
    k.bar([V(-.0028,y+.0002,z),V(.0028,y+.0002,z)],[.0008,.0009],steel,{sides:4,up:V(0,1,0)});}
  const r=KARAMBIT.ring;
  k.hoop(r.z,r.y,r.radius,[r.tube,r.tube*.84],steel,{count:48,sides:12,relief:a=>Math.cos(a)>-.55?-.0008*(Math.sin(a*26)>.2?1:0):0});
  for(const s of [1,-1])k.bar(steps(-2.05,2.05,30).map(a=>V(s*(r.tube*.84-.0002),r.y+Math.sin(a)*r.radius,r.z+Math.cos(a)*r.radius)),[.0009,.0004],orange,{sides:4,up:V(1,0,0)});
}};

/** Kunai: one forged piece, hammer-marked leaf blade with a ridge, cord-bound grip, loose-ended knot, ring. */
const kunai:KnifeDesign={tip:[-.152,0],build(k,f){
  const forged=f.surface('steel',0x33383b,{roughness:.62}),ground=f.surface('brushed-metal',0x8d979b,{roughness:.3}),honed=f.surface('steel',0xe6ecee,{roughness:.14}),cord=f.surface('fabric',
    0x6f1f1d,{roughness:.9}),under=f.surface('fabric',0x24211f,{roughness:.92});
  const brass=f.surface('steel',0xa9813f,{roughness:.38});
  const width=along([[-.152,.0001],[-.141,.0042],[-.11,.0118],[-.066,.0178],[-.046,.0188],[-.036,.0176],[-.022,.0098],[-.008,.0066],[.006,.0066]],true),thick=along([[-.152,.0001],[-.145,.0014],
    [-.12,.0027],[-.05,.0036],[-.02,.0044],[.006,.0052]],true);
  // Hammer facets on the upper flats, a slim groove either side of the ridge, ground bevels to both edges.
  const blade=straight(k,{at:steps(.006,-.152,54,[-.036]),top:width,low:z=>-width(z),
    section:z=>{const h=thick(z),g=ramp(-.026,-.04,z),b=(q:number)=>lerp(h*Math.sqrt(1-(2*q-1)**2)+.0002,h*(1-Math.abs(2*q-1)),g)+.00005,d=ramp(-.046,-.052,z)*ramp(-.126,-.116,z)*.0009;
      return [[0,b(0)],[.09,b(.09)*lerp(1,.8,g)],[.26,b(.26)],[.4,b(.4)],[.44,b(.44)-d],[.5,b(.5)-d*.2],[.56,b(.56)-d],[.6,b(.6)],[.74,b(.74)],[.91,b(.91)*lerp(1,.8,g)],[1,b(1)]];},
    finish:(n,_u,z)=>z>-.034?forged:n===0||n===9||n===-1||n===10?honed:n===1||n===8?ground:forged,crease:.2,
    rough:(z,q,s)=>q>1&&q<9&&z<-.03?-.00028*noise(Math.round(z*260)*7+q*3+s*17):0});
  k.inlay(blade,[[-.046,.33],[-.053,.36],[-.06,.33]],.0004,brass,{depth:.00025});k.inlay(blade,[[-.046,.67],[-.053,.64],[-.06,.67]],.0004,brass,{depth:.00025});
  const half=(z:number):[number,number]=>[.0078+.0006*Math.sin(z*60),.0082+.0006*Math.sin(z*60)];
  k.turned([[-.004,.0066],[-.003,.0092],[.001,.0098],[.003,.0088],[.005,.0076]],brass);
  const core=k.grip({from:.002,to:.0985,half,mat:under,rows:84,around:22,relief:cordRelief(.0042,.0009)});
  diamondWrap(k,core,.0085,.0915,4,cord,[.0019,.0008]);
  for(const z of [.0075,.0125,.0885,.0935])k.wind(core,z-.0016,z+.0016,2,[.0009,.0009],cord,{lift:.0009,perTurn:18});
  k.turned([[.0965,.008],[.0975,.0094],[.1005,.0094],[.102,.0076],[.1045,.0062]],forged);
  k.hoop(.1155,0,.0128,[.0033,.0037],forged,{count:32,sides:8,relief:a=>-.0004*noise(Math.round(a*5))});
  k.hoop(.1155,0,.0128,[.0037,.0041],brass,{from:-.35,to:.35,count:6});
}};

/** Knightly short sword: fullered double-edged blade with inlaid crosses, curved cross, leather grip, wheel pommel. */
const arming:KnifeDesign={tip:[-.34,0],build(k,f){
  const steel=f.surface('brushed-metal',0x7d888d,{roughness:.32}),deep=f.surface('steel',0x2f373b,{roughness:.55,metalness:.7}),honed=f.surface('steel',0xf1f5f6,{roughness:.1}),
    hilt=f.surface('steel',0x6d777c,
    {roughness:.3}),dark=f.surface('steel',0x2a2f32,{roughness:.55});
  const latten=f.surface('steel',0xd1a452,{roughness:.28}),leather=f.surface('fabric',0x5b2a1c,{roughness:.62}),strap=f.surface('fabric',0x3a1a12,{roughness:.7}),enamel=f.surface('plastic',
    0x8c1c22,{roughness:.2,clearcoat:.9});
  const width=along([[-.34,.0001],[-.331,.0046],[-.312,.0091],[-.27,.0134],[-.14,.0184],[-.02,.0213],[.004,.0216]],true),thick=(z:number)=>.0027*(1-.42*ramp(-.02,-.33,z))*ramp(-.341,-.325,z)+.00005;
  const blade=straight(k,{at:steps(.004,-.34,64),top:width,low:z=>-width(z),
    section:z=>{const h=thick(z),d=ramp(-.236,-.2,z)*.0014,r=1+ramp(-.2,-.25,z)*.22,side=[[0,.00005],[.075,h*.36],[.33,h*.9],[.385,h],[.42,h*r-d*.75],[.46,h*r-d]] as SectionKey[];
      return [...side,...side.slice().reverse().map(([q,x]):SectionKey=>[1-q,x])];},
    finish:n=>n===0||n===10||n===-1||n===11?honed:n>=4&&n<=6?deep:steel,crease:.2});
  // Latten inlay in the fuller: crosses between bars.
  for(const z of [-.05,-.098,-.146]){const w=.0042/(2*width(z)),d=.0042;k.inlay(blade,[[z-d,.5],[z+d,.5]],.00075,latten,{depth:.00028});
    k.inlay(blade,[[z,.5-w*.8],[z,.5+w*.8]],.00075,latten,{depth:.00028});
    for(const [a,b] of [[-1,0],[1,0]] as const)k.inlay(blade,[[z+a*d-.0008,.5+b],[z+a*d+.0008,.5+b]],.0017,latten,{depth:.00028});}
  for(const z of [-.074,-.122,-.17])for(const s of [-1,1])k.inlay(blade,[[z+s*.0022-.0016,.455],[z+s*.0022+.0016,.545]],.0004,latten,{depth:.00024});
  // Cross bent toward the point, square in section, flared and notched at its ends.
  const arm=(s:number)=>steps(0,1,12).map(u=>V(0,s*(.006+u*.066),.0035-.012*u*u));
  for(const s of [1,-1]){k.bar(arm(s),u=>{const w=lerp(.0052,.0033,Math.min(1,u*1.35))+.0021*ramp(.8,1,u);return [w*1.3,w*1.3];},hilt,{sides:4,up:V(1,0,0),crease:.3});
    k.ball(V(0,s*.0735,-.0093),[.0044,.0032,.0044],latten,10);for(const u of [.62,.7])k.bar([V(-.0046,s*(.006+u*.066),.0035-.012*u*u),V(.0046,s*(.006+u*.066),.0035-.012*u*u)],[.0044,.0007],latten,
      {up:V(0,1,0),sides:4});}
  k.slab(both([[0,-.0225],[.0062,-.019],[.0082,-.008],[.0082,.008],[.0062,.019],[0,.0225]]),-.0035,.0085,hilt,{bevel:.0014});
  k.slab(both([[0,-.017],[.0047,-.013],[.0047,.013],[0,.017]]),-.006,-.003,strap,{bevel:.0008});
  for(const s of [1,-1]){k.gem(V(s*.0084,0,.0025),[.0022,.0036,.0036],enamel,10);k.boss([[s*.0078,.0052],[s*.009,.0048],[s*.009,.0036]],.0025,0,latten,18);}
  // Leather over a cord-wound core, with three risers and a sewn seam on the edge side.
  const half=along([[.008,1.02],[.03,1],[.055,1.015],[.09,.86],[.108,.82]],true),risers=(z:number)=>[.0125,.0555,.0985].reduce((s,c)=>s+.0005*Math.exp(-(((z-c)/.0014)**2)),0);
  const core=k.grip({from:.0075,to:.1055,half:z=>[.0099*half(z),.0129*half(z)],mat:leather,rows:104,around:28,relief:(a,z)=>cordRelief(.0036,.0005)(a,z)+risers(z)});
  for(let i=0;i<20;i++){const z=.013+i*.0045;k.bar([core(-Math.PI/2-.13,z,.0004),core(-Math.PI/2+.13,z+.0016,.0004)],[.0004,.0004],strap,{sides:4,up:V(0,-1,0)});}
  // Wheel pommel with raised hubs, a cross on each and the peened tang behind it.
  k.turned([[.1035,.0092],[.105,.0112],[.108,.0108]],latten,{oval:[.92,1.08]});
  const c=.1235,R=.0172;k.boss([[-.0092,.0085],[-.0092,.0098],[-.0062,.0112],[-.0058,.0152],[-.0036,R],[.0036,R],[.0058,.0152],[.0062,.0112],[.0092,.0098],[.0092,.0085]],c,0,hilt,34);
  for(const s of [1,-1]){k.boss([[s*.0085,.0082],[s*.0095,.0082]],c,0,enamel,24);k.bar([V(s*.0095,-.0074,c),V(s*.0095,.0074,c)],u=>[.0008+.0018*Math.abs(2*u-1)**2,.0005],latten,{sides:4});
    k.bar(steps(-1,1,8).map(u=>V(s*.0095,0,c+u*.0074)),u=>[.0008+.0018*Math.abs(2*u-1)**2,.0005],latten,{sides:4});}
  k.turned([[.139,.0042],[.1415,.004],[.143,.0024]],dark,{sides:8});
}};

/** Obsidian fang: a blade knapped from volcanic glass, lava still moving in its cracks, in a claw of basalt. */
const obsidian:KnifeDesign={tip:[-.194,.004],build(k,f){
  const glass=f.surface('plastic',0x0c0e13,{roughness:.07,metalness:.35,clearcoat:1}),sheen=f.surface('plastic',0x1d1a2b,{roughness:.12,metalness:.45,clearcoat:1}),basalt=f.surface('stone',
    0x2b2a2c,{roughness:.9}),bronze=f.surface('steel',0x6b4a2c,{roughness:.45});
  const lava=f.glow(0xff3a0a,1.35,.35),ember=f.glow(0xff9a28,2,.2),hide=f.surface('fabric',0x3a2620,{roughness:.8}),sinew=f.surface('fabric',0x9c8462,{roughness:.75});
  const top=along([[-.194,.004],[-.18,.0098],[-.152,.0166],[-.142,.0148],[-.112,.0212],[-.1,.0186],[-.066,.0218],[-.055,.0186],[-.02,.0188],[.006,.0142]]);
  const low=along([[-.194,.004],[-.178,-.0042],[-.156,-.0098],[-.148,-.0074],[-.12,-.0192],[-.108,-.0138],[-.08,-.0205],[-.07,-.0146],[-.036,-.0212],[-.022,-.0156],[.006,-.0142]]);
  const chip=(z:number,s:number)=>.0013*noise(Math.round(z*420)*3+s),full=(z:number)=>.0042*ramp(-.196,-.15,z)+.0002;
  const blade=straight(k,{at:steps(.006,-.194,17,[-.18,-.152,-.142,-.112,-.1,-.066,-.055,-.156,-.148,-.12,-.108,-.08,-.07,-.036,-.022]),top:z=>top(z)-chip(z,1),low:z=>low(z)+chip(z,2),
    section:z=>{const h=full(z);return [[0,.0001],[.1,h*.42],[.24,h*.74],[.38,h*.94],[.52,h],[.66,h*.84],[.8,h*.56],[.92,h*.26],[1,.0001]];},
    // Flake scars: each patch of the surface is struck to its own depth, so every facet catches light alone.
    rough:(z,q,s)=>q===0||q===8?0:-full(z)*.38*noise(Math.round(z*400)*11+q*5+s*31),finish:n=>n===2||n===5?sheen:glass,crease:.05});
  const cracks:[number,number][][]=[[[-.004,.46],[-.022,.52],[-.034,.44],[-.052,.5],[-.066,.42],[-.084,.52],[-.099,.46],[-.118,.54],[-.134,.48],[-.156,.52],[-.176,.5]],
    [[-.034,.44],[-.042,.3],[-.054,.24],[-.06,.14]],[[-.066,.42],[-.076,.3],[-.09,.24],[-.096,.12]],[[-.084,.52],[-.09,.68],[-.1,.74],[-.104,.88]],[[-.022,.52],[-.03,.68],[-.036,.8]],[[-.118,.54],
      [-.126,.7],[-.134,.78]],[[-.134,.48],[-.144,.32],[-.15,.2]]];
  cracks.forEach((c,i)=>{k.inlay(blade,c,u=>(i?.0008:.0012)*(1-.65*u),lava,{lift:-.0002,depth:.0006});if(!i)k.inlay(blade,c,u=>.00045*(1-.6*u),ember,{lift:.0002,depth:.0005});});
  // Basalt guard: broken plates closing on a molten core, bronze bands holding them.
  const rock=(n:number,r:number,ry:number,seed:number)=>oval(r,ry,n).map(([x,y],i):Point=>[x*(1-.16*noise(i+seed)),y*(1-.14*noise(i*3+seed))]);
  k.slab(rock(16,.0125,.0225,3),-.0005,.0052,basalt,{bevel:.0013,crease:.1});k.slab(rock(16,.0105,.0185,9),.005,.0092,basalt,{bevel:.0012,crease:.1});
  for(const s of [1,-1]){k.gem(V(s*.0112,0,.0032),[.0038,.0072,.0046],lava,7);k.gem(V(s*.0128,0,.0032),[.0028,.004,.0026],ember,6);
    for(const [y,l,b] of [[.019,.03,.006],[-.019,.034,-.006]] as const)k.spike(V(s*.0065,y,.001),V(s*.12,Math.sign(y)*.42,-1),l,.0052,basalt,{sides:5,bend:V(-s*.003,b*.6,0)});
    k.spike(V(s*.0108,.0095,.002),V(s*.1,.1,-1),.019,.003,glass,{sides:5});k.spike(V(s*.0108,-.0095,.002),V(s*.1,-.1,-1),.021,.003,glass,{sides:5});}
  const core=k.grip({from:.0085,to:.1125,half:z=>{const s=1+.05*Math.sin((z-.01)*62);return [.0104*s,.0124*s];},mat:hide,rows:70,around:26,relief:(a,
    z)=>.0008*Math.abs(Math.sin(z*330+a*2))**.6+.0002*noise(Math.round(z*900)+Math.round(a*4)*9)});
  for(const s of [1,-1])k.wind(core,.0125,.107,s*3,[.001,.0008],sinew,{lift:.0007,phase:s>0?0:Math.PI,perTurn:16});
  for(const z of [.0125,.108])k.turned([[z-.003,.0118],[z-.0022,.0129],[z+.0022,.0129],[z+.003,.0118]],bronze,{oval:[.94,1.1]});
  k.gem(V(0,0,.1225),[.0098,.0105,.0125],glass,7);for(let i=0;i<4;i++){const a=Math.PI/4+i*Math.PI/2;k.spike(V(Math.cos(a)*.0095,Math.sin(a)*.0105,.109),V(-Math.cos(a)*.12,-Math.sin(a)*.12,1),
    .0165,.003,basalt,{sides:5});}
}};

/** Rune glyphs, strokes in a unit cell. Drawn for VALOPRAC, no real alphabet. */
const RUNES:Point[][][]=[
  [[[0,-1],[0,1]],[[0,1],[.8,.3]],[[0,.1],[.8,-.5]]],[[[-.6,-1],[-.6,1]],[[.6,-1],[.6,1]],[[-.6,.4],[.6,-.4]]],[[[0,-1],[0,1]],[[-.7,.2],[0,1],[.7,.2]]],
  [[[-.6,1],[.6,0],[-.6,-1]],[[-.6,0],[0,.5]]],[[[0,-1],[0,1]],[[-.7,-.4],[.7,.4]],[[-.7,.4],[.7,-.4]]],[[[-.6,-1],[0,1],[.6,-1]],[[-.35,-.2],[.35,-.2]]],[[[0,-1],[-.7,0],[0,1],[.7,0],[0,-1]]]];
function rune(k:KnifeBuilder,blade:BladeSurface,index:number,z:number,f:number,size:[along:number,across:number],width:number,mat:Material,lift=0){
  for(const stroke of RUNES[index%RUNES.length])k.inlay(blade,stroke.map(([a,b])=>[z-b*size[0],f+a*size[1]] as const),width,mat,{lift,depth:.00035});
}

/** Frost rune sword: glacier ice round a frozen core, runes alight in the fuller, winged silver guard. */
const frost:KnifeDesign={tip:[-.33,0],build(k,f){
  const ice=f.surface('glass',0x7cc3e8,{roughness:.26,metalness:.12,clearcoat:1}),deep=f.surface('glass',0x1f5f96,{roughness:.4,metalness:.1}),rime=f.surface('plaster',0xe8f6ff,
    {roughness:.55}),silver=f.surface('steel',0xc9d5dc,{roughness:.2}),shade=f.surface('steel',0x5b6d7c,{roughness:.36});
  const light=f.glow(0x8fe2ff,1.9,.3),core=f.glow(0x1479d8,1,.3),leather=f.surface('fabric',0x1e2f4c,{roughness:.6});
  const base=along([[-.33,.0001],[-.312,.0088],[-.286,.0142],[-.262,.0136],[-.21,.0176],[-.19,.0162],[-.12,.0196],[-.1,.0182],[-.04,.0222],[-.022,.0188],[.004,.0166]]);
  const nick=(z:number,s:number)=>.0011*noise(Math.round(z*300)+s*41)*ramp(-.325,-.3,z),thick=(z:number)=>.0036*ramp(-.332,-.29,z)*(1-.25*ramp(-.05,-.3,z))+.0001;
  const blade=straight(k,{at:steps(.004,-.33,58,[-.312,-.286,-.262,-.21,-.19,-.12,-.1,-.04,-.022]),top:z=>base(z)-nick(z,1),low:z=>-base(z+.006*ramp(-.32,-.28,z))+nick(z,2),
    section:z=>{const h=thick(z),d=ramp(-.245,-.225,z)*.0014,s=[[0,.00008],[.1,h*.42],[.27,h*.8],[.36,h],[.4,h-d],[.5,h-d]] as SectionKey[];
      return [...s,...s.slice(0,-1).reverse().map(([q,x]):SectionKey=>[1-q,x])];},
    rough:(z,q,s)=>q===0||q===10||q>3&&q<7?0:-thick(z)*.16*noise(Math.round(z*120)*3+q*7+s*19),
    finish:(n,_u,z)=>n===0||n===9||n===-1||n===10?rime:n>=4&&n<=5&&z>-.236?core:n>=3&&n<=6?deep:ice,crease:.06});
  for(let i=0;i<7;i++){const z=-.034-i*.0275;rune(k,blade,i,z,.5,[.0062,.0034/(2*base(z))],.00042,light,.0002);}
  k.inlay(blade,[[-.232,.5],[-.26,.5],[-.29,.5],[-.318,.5]],u=>.0009*(1-u*.8),light,{lift:.0001});
  // Crystals grown out of the root of the blade.
  for(const [z,y,s,l,r,tz,ty] of [[-.004,.015,1,.034,.0042,-1,.34],[-.004,-.015,1,.036,.0042,-1,-.36],[-.004,.0085,1,.026,.0034,-1,.1],[-.002,-.007,1,.022,.0032,-1,-.05],[-.002,.0205,0,.03,.004,
    -1,.75],[-.002,-.0205,0,.032,.004,-1,-.75]] as const)
    for(const x of s?[1,-1]:[0])k.spike(V(x*.0052,y,z),V(x*.12,ty,tz),l,r,s?ice:deep,{sides:6});
  // Silver wings: five feathers a side, sweeping back from the crosspiece toward the point.
  for(const s of [1,-1]){for(let i=0;i<5;i++){const u=i/4,foot=V(0,s*(.011+u*.0065),.0045-u*.0015),dir=V(0,s*(.55+u*.75),-(1.05-u*.72));
      k.spike(foot,dir,.033+u*.017,.0042,i%2?silver:shade,{sides:8,bend:V(0,-s*.002,-.006-.006*u),flat:1.15});}
    k.ball(V(0,s*.0165,.0045),[.0066,.0055,.0052],silver,12);}
  k.slab(both([[0,-.019],[.0068,-.0145],[.0092,-.004],[.0092,.004],[.0068,.0145],[0,.019]]),-.0025,.0085,silver,{bevel:.0016});
  for(const s of [1,-1]){k.gem(V(s*.0094,0,.003),[.0036,.0068,.0046],light,6);for(let i=0;i<8;i++){const a=i/8*TAU;k.ball(V(s*.0092,Math.sin(a)*.0082,.003+Math.cos(a)*.0056),[.0009,.0009,.0009],
    silver,6);}}
  const grip=k.grip({from:.008,to:.1085,half:z=>{const s=1+.055*Math.sin((z-.012)*34);return [.0101*s,.0126*s];},mat:leather,rows:60,around:28,relief:(a,
    z)=>.0007*Math.abs(Math.sin(Math.PI*(z/.0092+2*a/TAU)))**.5});
  for(const p of [0,Math.PI])k.wind(grip,.0095,.1075,10.65,[.0006,.0006],silver,{phase:p,lift:.0001,perTurn:18,sides:5});
  k.turned([[.1055,.0112],[.1065,.0128],[.1095,.0128],[.111,.0104],[.1135,.0092]],silver,{oval:[.94,1.1]});
  for(let i=0;i<6;i++){const a=i/6*TAU;k.spike(V(Math.cos(a)*.0082,Math.sin(a)*.0092,.111),V(Math.cos(a)*.18,Math.sin(a)*.18,1),.0135,.0024,silver,{sides:5,bend:V(-Math.cos(a)*.004,
    -Math.sin(a)*.004,0)});}
  k.gem(V(0,0,.1205),[.0072,.0078,.0092],ice,6);k.gem(V(0,0,.1205),[.0076,.0036,.0046],light,6);
}};

/** Wyrm fang: a dragon's tooth held in the jaws of its own skull, scaled grip, claw and eye at the end. */
const wyrm:KnifeDesign={tip:[-.15,-.0245],build(k,f){
  const ivory=f.surface('plaster',0xe6d9b8,{roughness:.38}),old=f.surface('plaster',0xb08a55,{roughness:.5}),stain=f.surface('plaster',0x6d3f2a,{roughness:.55}),horn=f.surface('plastic',0x2a1c18,
    {roughness:.35,clearcoat:.5}),scale=f.surface('plastic',0x5a1518,{roughness:.36,metalness:.3,clearcoat:.7});
  const gold=f.surface('steel',0xb98a3a,{roughness:.32}),eye=f.glow(0xffa512,1.3,.25),venom=f.glow(0x6fe61e,1.1,.35);
  const spine=(t:number):Point=>{const u=1-t;return [u*u*.004+2*u*t*-.082+t*t*-.15,u*u*.0158+2*u*t*.0222+t*t*-.0245];},edge=(t:number):Point=>{const u=1-t;
    return [u*u*.004+2*u*t*-.062+t*t*-.15,u*u*-.0145+2*u*t*-.012+t*t*-.0245];};
  // Growth rings run round the tooth; the inner edge carries fine backward serrations.
  const fang=k.blade({at:steps(0,1,64),spine,edge,
    section:t=>{const h=.0062*(1-t)**.75+.00012;return [[0,h*.34],[.12,h*.78],[.3,h],[.42,h*.98],[.48,h*.8],[.54,h*.8],[.6,h*.86],[.82,h*.42],[1-(t>.16&&t<.82?.05*(t*34%1):0),.00008]];},
    rough:(t,q)=>q>0&&q<8?.00022*Math.sin(t*88)*(1-t):0,finish:(n,u)=>u<.12?stain:n===7||n===8?old:n===4?venom:ivory,crease:.4});
  k.inlay(fang,[[.13,.36],[.3,.36],[.55,.37],[.78,.4]],u=>.0005*(1-u*.6),stain,{depth:.0002});
  for(let i=0;i<6;i++){const t=.1+i*.115,[z,y]=spine(t);k.spike(V(0,y-.002,z),V(0,1,.75),.0125-.0012*i,.0032-.0003*i,horn,{sides:7,bend:V(0,-.001,.004)});}
  // Skull: cheek plates, brow horns swept back, teeth biting the fang, lit eyes.
  for(const s of [1,-1]){
    k.bar([V(s*.0062,.0095,.0005),V(s*.0082,.0128,-.004),V(s*.0072,.0145,-.018),V(s*.0045,.0138,-.031)],u=>[.0068*(1-.55*u),.0032*(1-.3*u)],scale,{sides:8,up:V(1,0,0)});
    k.bar([V(s*.0062,-.0105,.0005),V(s*.0078,-.0145,-.003),V(s*.0064,-.0162,-.015),V(s*.0042,-.015,-.025)],u=>[.0056*(1-.5*u),.003*(1-.3*u)],scale,{sides:8,up:V(1,0,0)});
    k.bar([V(s*.0088,.0082,.001),V(s*.0098,.0118,-.0085),V(s*.0082,.0148,-.0165)],u=>[.0016*(1-.4*u),.0014],gold,{sides:6,up:V(1,0,0)});
    // Cheek over the hinge of the jaw, with the muscle running into both halves.
    k.bar([V(s*.0058,.0012,.0015),V(s*.0076,.0006,-.0005),V(s*.0066,-.0012,-.0085)],u=>[.0118*(1-.42*u),.0032*(1-.35*u)],scale,{sides:12,up:V(1,0,0)});
    for(const y of [.0052,-.0002,-.0056])k.bar([V(s*.0088,y,.001),V(s*.0112,y*.9,-.0005),V(s*.0094,y*.75-.0004,-.0068)],u=>[.0016*(1-.5*u),.0007],horn,{sides:6,up:V(1,0,0)});
    k.gem(V(s*.0104,.0098,-.0072),[.0024,.0024,.0038],eye,8);k.bar([V(s*.0125,.0078,-.0072),V(s*.0125,.0118,-.0072)],[.0005,.0004],horn,{sides:4});
    for(const [z,y,l] of [[-.0125,.0098,.008],[-.0185,.0102,.0072],[-.0245,.0105,.0062]] as const)k.spike(V(s*.0068,y,z),V(-s*.12,-1,-.12),l,.0015,ivory,{sides:6,bend:V(0,0,.001)});
    for(const [z,y,l] of [[-.0095,-.0112,.0072],[-.0155,-.0125,.0064],[-.021,-.0125,.0054]] as const)k.spike(V(s*.0062,y,z),V(-s*.12,1,-.12),l,.0014,ivory,{sides:6,bend:V(0,0,.001)});
    k.spike(V(s*.0068,.0125,-.013),V(s*.3,.9,.1),.019,.0034,horn,{sides:8,bend:V(0,-.002,.004)});k.spike(V(s*.0072,-.0125,-.0125),V(s*.25,-.8,-.1),.011,.0028,horn,{sides:8,bend:V(0,.002,.004)});}
  k.turned([[.001,.0095],[.0025,.0118],[.006,.0118],[.0078,.0104]],gold,{oval:[.88,1.08]});
  // Overlapping scales, each its own plate: rows offset by half a scale, the free ends lifted toward the pommel.
  const grip=k.grip({from:.004,to:.0945,half:z=>{const s=1+.05*Math.sin((z-.012)*40);return [.0099*s,.0112*s];},mat:horn,rows:18,around:28});
  for(let row=0;row<13;row++)for(let i=0;i<9;i++){const a=(i+(row%2)*.5)/9*TAU,z=.0036+row*.0068,out=grip(a,z,.01).sub(grip(a,z));
    k.bar([grip(a,z,-.0002),grip(a,z+.0045,.0004),grip(a,z+.0078,.0009),grip(a,z+.0102,.0011)],u=>[[.0036,.0043,.0034,.0007][Math.round(u*3)],.00062],(row*5+i*3)%7===0?gold:scale,{up:out,sides:6,
      crease:.5});}
  k.turned([[.0925,.0104],[.0935,.0122],[.097,.0122],[.0985,.0098]],gold,{oval:[.92,1.06]});
  k.ball(V(0,0,.1085),[.0082,.0084,.0084],eye,16);for(const s of [1,-1])k.bar([V(s*.0083,-.0062,.1085),V(s*.0088,0,.1085),V(s*.0083,.0062,.1085)],u=>[.0004+.0016*(1-Math.abs(2*u-1)),.0004],horn,
    {sides:4});
  for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;k.spike(V(Math.cos(a)*.0074,Math.sin(a)*.0084,.0965),V(Math.cos(a)*.42,Math.sin(a)*.42,1),.022,.0034,horn,{sides:7,bend:V(-Math.cos(a)*.0115,
    -Math.sin(a)*.0115,0)});}
}};

/** Dawn sword: ivory-white blade round a channel of sunlight, sunburst guard, gold wire over enamel. */
const solar:KnifeDesign={tip:[-.345,0],build(k,f){
  const white=f.surface('brushed-metal',0xfaf3e2,{roughness:.34,metalness:.55}),honed=f.surface('steel',0xffffff,{roughness:.08}),gold=f.surface('steel',0xe3b04a,{roughness:.2}),
    deep=f.surface('steel',0x9a6c24,{roughness:.36}),enamel=f.surface('plastic',0xf3eee2,{roughness:.16,clearcoat:1}),blue=f.surface('plastic',0x1e3a78,{roughness:.16,clearcoat:1});
  const sun=f.glow(0xffa522,1.35,.22),pale=f.glow(0xffdc8c,1.9,.15);
  const width=along([[-.345,.0001],[-.322,.0092],[-.296,.0162],[-.284,.0148],[-.15,.0158],[-.05,.0186],[-.034,.0232],[-.018,.0206],[.004,.0136]]),thick=(z:number)=>.0033*ramp(-.347,-.31,
    z)*(1-.3*ramp(-.04,-.3,z))+.0001;
  const blade=straight(k,{at:steps(.004,-.345,60,[-.322,-.296,-.284,-.05,-.034,-.018]),top:width,low:z=>-width(z),
    section:z=>{const h=thick(z),d=ramp(-.292,-.272,z)*.0016,s=[[0,.00006],[.085,h*.34],[.3,h*.78],[.345,h],[.385,h],[.41,h-d],[.5,h-d]] as SectionKey[];
      return [...s,...s.slice(0,-1).reverse().map(([q,x]):SectionKey=>[1-q,x])];},
    finish:(n,_u,z)=>n===0||n===11||n===-1||n===12?honed:(n===5||n===6)&&z>-.284?sun:n===3||n===4||n===7||n===8?gold:white,crease:.2});
  // Gold tracery either side of the channel, and beads of light along it.
  for(let i=0;i<8;i++){const z=-.052-i*.0275;k.inlay(blade,[[z+.0095,.5],[z,.44],[z-.0095,.5],[z,.56],[z+.0095,.5]],.0005,gold,{lift:.0007,depth:.0004});
    k.inlay(blade,[[z+.002,.5],[z-.002,.5]],.0011,pale,{lift:.0006,depth:.0006});
    for(const q of [.2,.8])k.inlay(blade,[[z-.006,q],[z+.001,q+(q<.5?.06:-.06)],[z+.009,q]],u=>.0006*(1-Math.abs(2*u-1))+.0001,deep,{depth:.0002});}
  // Sunburst: twelve rays, long and short, round a lit disc on both faces.
  for(const s of [1,-1]){k.boss([[s*.0015,.0148],[s*.0078,.0142],[s*.0088,.0122],[s*.0088,.009]],-.0045,0,gold,36);k.boss([[s*.0082,.0088],[s*.0102,.0082],[s*.0112,.0052]],-.0045,0,sun,28);
    k.gem(V(s*.0106,0,-.0045),[.0024,.0042,.0042],pale,8);
    for(let i=0;i<24;i++){const a=i/24*TAU;k.ball(V(s*.0086,Math.sin(a)*.0106,-.0045+Math.cos(a)*.0106),[.0008,.0008,.0008],enamel,6);}}
  for(let i=0;i<12;i++){const a=i/12*TAU+Math.PI/12,long=i%2===0,c=Math.cos(a);if(c>.8)continue;k.spike(V(0,Math.sin(a)*.0125,-.0045+c*.0125),V(0,Math.sin(a),c),long?.018:.0115,.0027,
    long?gold:deep,{sides:4,flat:1});}
  // Arms of the guard: a gold wing over blue enamel, tips turned toward the point.
  for(const s of [1,-1]){const arm=steps(0,1,14).map(u=>V(0,s*(.012+u*.05),.0025-.02*u**2.4));
    k.bar(arm,u=>[.0062*(1-.62*u),.0056*(1-.5*u)],gold,{sides:8,up:V(1,0,0)});k.bar(arm.slice(1,12),u=>[.0034*(1-.6*u),.0062*(1-.5*u)],blue,{sides:8,up:V(1,0,0)});
    for(let i=0;i<4;i++)k.spike(V(0,s*(.024+i*.0098),.001-.02*((.012+i*.0098)/.05)**2.4),V(0,s*.45,-1),.017-.0022*i,.0028,i%2?deep:gold,{sides:6,bend:V(0,s*.003,0)});
    k.gem(V(0,s*.0645,-.0185),[.0036,.0036,.005],sun,8);}
  const grip=k.grip({from:.004,to:.1075,half:z=>{const s=1+.05*Math.sin((z-.014)*33);return [.0101*s,.0125*s];},mat:enamel,rows:56,around:30,relief:(a,z)=>.0009*Math.abs(Math.cos(a*3+z*70))});
  for(let i=0;i<3;i++)k.wind(grip,.012,.1045,1.05,[.0009,.0008],gold,{phase:i*TAU/3+.52,lift:.0001,perTurn:40});
  for(const z of [.0095,.1065])k.turned([[z-.003,.0112],[z-.0022,.0127],[z-.0006,.0131],[z+.0006,.0131],[z+.0022,.0127],[z+.003,.0112]],gold,{oval:[.92,1.08]});
  for(const s of [1,-1])for(let i=0;i<3;i++)k.gem(V(s*.0109,0,.034+i*.022),[.0014,.0028,.0036],blue,8);
  // Pommel: petals closing on a small sun.
  k.ball(V(0,0,.1215),[.0072,.0074,.0074],sun,16);for(let i=0;i<6;i++){const a=i/6*TAU;k.spike(V(Math.cos(a)*.0066,Math.sin(a)*.0072,.1085),V(Math.cos(a)*.42,Math.sin(a)*.42,1),.0225,.0036,
    i%2?gold:deep,{sides:6,bend:V(-Math.cos(a)*.0125,-Math.sin(a)*.0125,0),flat:.6});}
  // Halo hanging round the blade ahead of the guard.
  k.bar(steps(0,TAU,44).map(a=>V(Math.cos(a)*.0225,Math.sin(a)*.0325,-.052)),[.0007,.0013],pale,{up:steps(0,TAU,44).map(a=>V(Math.cos(a),Math.sin(a),0)),sides:6});
}};

/** Aether blade: shards of hard light held in line by a split emitter. */
const aether:KnifeDesign={tip:[-.196,.0035],floating:6,build(k,f){
  const light=f.glow(0x12bfae,1.05,.18),edge=f.glow(0x7ff5e6,1.6,.12),shell=f.surface('composite',0x20292d,{roughness:.46,metalness:.35}),alloy=f.surface('aluminum',0xaab5b8,{roughness:.28}),
    dark=f.surface('steel',0x12181a,{roughness:.5}),rubber=f.surface('rubber',0x1a2225,{roughness:.86});
  // Four shards; a gap of 5 mm between them, their faces ground like glass, both edges brighter than the core.
  const top=along([[-.196,.0035],[-.172,.0118],[-.15,.0145],[-.02,.0142]]),low=along([[-.196,.0035],[-.166,-.0062],[-.142,-.0122],[-.02,-.0132]]),lean=.0045;
  const shard=(from:number,to:number,point=false)=>{const at=point?steps(0,1,8,[.2,.5]):steps(0,1,3),z=(t:number)=>lerp(from,to,t),tail=(t:number,s:number)=>z(t)+(point?(1-t)*s:s)*lean;
    k.blade({at,spine:t=>[tail(t,-1),top(tail(t,-1))],edge:t=>[tail(t,1),low(tail(t,1))],section:t=>{const h=.0025*(point?1-t**1.5*.95:1);
      return [[0,h*.1+.00006],[.16,h*.7],[.42,h],[.58,h],[.8,h*.62],[1,.00008]];},
      finish:n=>n===0||n>=4||n===-1?edge:light,crease:.1});};
  shard(-.022,-.052);shard(-.0585,-.092);shard(-.0985,-.134);shard(-.1405,-.196,true);
  // Field lines run beside the shards from the emitter rails.
  for(const s of [1,-1])k.bar(steps(-.03,-.128,14).map(z=>V(s*(.0052+.0008*Math.sin(z*160)),.0008,z)),u=>[.0004*(1-u*.7),.0004*(1-u*.7)],edge,{sides:4});
  for(const [z,r] of [[-.0555,.0168],[-.0952,.0156]] as const)for(const s of [1,-1])k.bar(steps(-1.05,1.05,12).map(a=>V(s*Math.cos(a)*r*.5,.0008+Math.sin(a)*r*1.05,z)),u=>[.0011,
    .0006*(1-.6*Math.abs(2*u-1))],alloy,{up:V(1,0,0),sides:6});
  // Emitter: two prongs along the root of the blade, a lit slot between them, armour over the coil.
  for(const s of [1,-1]){const y=(v:number)=>s*v+.0008;
    k.plate([[.004,y(.007)],[.004,y(.0195)],[-.014,y(.0215)],[-.036,y(.0185)],[-.043,y(.0162)],[-.034,y(.0152)],[-.02,y(.0152)],[-.016,y(.0118)]],.0092,shell,{bevel:.0012});
    k.plate([[-.001,y(.0215)],[-.012,y(.0226)],[-.031,y(.0202)],[-.031,y(.0188)],[-.012,y(.0205)],[-.001,y(.0198)]],.0062,alloy,{bevel:.0005});
    for(const x of [1,-1]){k.plate([[-.004,y(.0165)],[-.014,y(.0178)],[-.03,y(.0168)],[-.03,y(.0162)],[-.014,y(.0168)],[-.004,y(.0155)]],.0006,edge,{x:x*.0047,bevel:.0001});}}
  k.slab(both([[0,-.0135],[.0078,-.011],[.0098,-.004],[.0098,.0055],[.0078,.0125],[0,.015]]),-.0165,.0065,shell,{bevel:.0016});
  k.slab(oval(.0052,.0108,16,0,4,.0008),-.0178,-.016,edge,{bevel:.0003});
  for(const s of [1,-1]){k.boss([[s*.009,.0058],[s*.0108,.0054],[s*.0108,.0036]],-.0045,.0008,alloy,24);k.boss([[s*.0098,.0036],[s*.0112,.003]],-.0045,.0008,edge,20);}
  // Handle: a dark core with lit seams, ribbed rubber between alloy bands, capacitor cap.
  const core=k.grip({from:.0055,to:.114,half:z=>{const s=1+.04*Math.sin((z-.01)*60);return [.0102*s,.0124*s];},square:2.9,mat:rubber,rows:80,around:32,relief:(a,
    z)=>{const flat=Math.abs(Math.cos(a))>.5;return flat&&z>.018&&z<.1?.0007*(Math.sin(z*1250)>0?1:0):0;},crease:.5});
  for(const a of [Math.PI/2,-Math.PI/2])for(const side of [-.34,.34])k.bar(steps(.013,.105,14).map(z=>core(a+side,z,.0002)),[.0006,.0005],edge,{up:V(0,Math.sin(a),0),sides:4});
  for(const z of [.0105,.1075])k.grip({from:z-.0028,to:z+.0028,half:()=>[.0112,.0134],square:2.9,mat:alloy,rows:2});
  k.turned([[.1125,.0108],[.114,.0116],[.1175,.0116],[.119,.0098],[.1245,.0088],[.126,.0072]],r=>r===3?edge:dark,{oval:[.94,1.1]});
}};

/** Vector knife: a skeleton blade between two rails, a live edge, screws and a working-looking piston. */
const vector:KnifeDesign={tip:[-.186,-.0015],build(k,f){
  const frame=f.surface('painted-metal',0x2b3236,{roughness:.4,metalness:.7}),plate=f.surface('painted-metal',0xd7dcdc,{roughness:.42,metalness:.25}),steel=f.surface('steel',0x8d989d,
    {roughness:.24}),dark=f.surface('steel',0x15191b,{roughness:.5}),accent=f.surface('painted-metal',0xf0c21c,{roughness:.4,metalness:.2});
  const live=f.glow(0xffbe0a,1.3,.15),rubber=f.surface('rubber',0x1b2124,{roughness:.88});
  const frameBody:Point[]=[[.004,-.0128],[-.022,-.0128],[-.028,-.0098],[-.136,-.0098],[-.162,-.0045],[-.18,.0008],[-.166,.0092],[-.128,.0152],[-.118,.0152],[-.112,.0128],[-.082,.0128],[-.076,
    .0158],[.004,.0158]];
  const cell=(z:number,w:number,y0:number,y1:number,slant=.004):Point[]=>[[z,y0],[z-w,y0],[z-w-slant,y1],[z-slant,y1]];
  k.plate(frameBody,.0046,frame,{holes:[cell(-.034,.0155,-.0058,.0092),cell(-.0555,.0155,-.0058,.0092),cell(-.077,.0155,-.0058,.0078),cell(-.0985,.0155,-.0058,.0078),cell(-.12,.0135,-.0052,
    .0098)],bevel:.0009});
  // The cutting rail is its own part, ground to an edge and lit from the seam behind it.
  const low=along([[-.186,-.0015],[-.17,-.0088],[-.142,-.0142],[-.026,-.0162],[-.02,-.0145]]),up=along([[-.186,-.0014],[-.164,-.0046],[-.138,-.0092],[-.028,-.0092],[-.02,-.0098]]);
  const rail=straight(k,{at:steps(-.0205,-.186,30,[-.026,-.142,-.17]),top:up,low,section:z=>{const h=.0021*ramp(-.187,-.165,z)+.00006;return [[0,h],[.3,h],[.42,h*.86],[.82,h*.3],[1,.00006]];
    },finish:n=>n>=3?steel:n===-1?live:n===2?steel:dark,crease:.15});
  k.inlay(rail,[[-.028,.14],[-.09,.14],[-.138,.14],[-.17,.2]],u=>.00065*(1-.5*u),live,{lift:.0001});
  for(let i=0;i<9;i++)k.inlay(rail,[[-.034-i*.0118,.5],[-.0385-i*.0118,.86]],.00028,dark,{depth:.00015});
  // Truss light inside the cells, spine armour with vents, and hex bolts at the joints.
  for(const z of [-.0438,-.0653,-.0868,-.1083])k.bar([V(0,-.0062,z),V(0,.0092,z-.004)],[.0006,.0006],live,{sides:4});
  for(const s of [1,-1]){
    k.plate([[-.004,.0168],[-.07,.0168],[-.075,.0136],[-.07,.0112],[-.03,.0112],[-.024,.0062],[-.004,.0062]],.0014,plate,{x:s*.0028,bevel:.0004,holes:Array.from({length:5},(_,
      i)=>cell(-.0345-i*.0066,.0032,.0126,.0154,.0016))});
    k.plate([[-.114,.0136],[-.126,.0136],[-.156,.0088],[-.163,.0052],[-.15,.0052],[-.124,.0112],[-.114,.0112]],.0012,plate,{x:s*.0027,bevel:.0004});
    for(const [z,y] of [[-.0092,.0115],[-.0185,.0115],[-.132,.0095]] as const){k.boss([[s*.003,.0019],[s*.0042,.0018],[s*.0042,.0011]],z,y,steel,6);
      k.boss([[s*.0038,.0009],[s*.0044,.0009]],z,y,dark,6);}
    k.plate([[-.0225,.0068],[-.0205,.0088],[-.0065,.0088],[-.0065,.0068]],.0006,accent,{x:s*.0037,bevel:.0001});}
  // Piston under the root: sleeve, bright rod, clevis.
  for(const s of [1,-1]){k.bar([V(s*.0052,-.0035,.002),V(s*.0052,-.0035,-.0185)],[.0026,.0026],dark,{sides:12});k.bar([V(s*.0052,-.0035,-.018),V(s*.0045,-.0035,-.0305)],[.0013,.0013],steel,
    {sides:10});
    k.ball(V(s*.0036,-.0035,-.0315),[.0024,.0026,.0026],steel,10);for(const z of [-.003,-.0165])k.bar([V(s*.0052,-.0035,z),V(s*.0052,-.0035,z-.0014)],[.003,.003],accent,{sides:12});}
  // Guard block, then a faceted grip with side panels, trigger-finger relief and a data window.
  k.slab(both([[0,-.0215],[.0062,-.0205],[.0085,-.0165],[.0095,-.006],[.0095,.0085],[.0072,.0155],[0,.0172]]),-.001,.0078,frame,{bevel:.0013});
  k.slab(both([[0,-.0235],[.004,-.0225],[.005,-.0205],[0,-.0205]]),.0005,.0062,accent,{bevel:.0005});
  const half=(z:number):[number,number]=>{const s=1-.06*Math.sin(Math.PI*(z-.01)/.036)*(z<.046?1:0);return [.0098,.0132*s];};
  k.grip({from:.007,to:.11,half,square:4.2,mat:rubber,rows:52,around:32,relief:(a,z)=>Math.abs(Math.sin(a))>.72&&z>.014&&z<.104?.0006*(Math.sin(z*980)>0?1:0):0,crease:.4});
  for(const s of [1,-1]){k.plate([[.0135,-.0078],[.0135,.0052],[.0175,.0092],[.064,.0092],[.069,.0045],[.069,-.0035],[.0645,-.0078]],.0018,plate,{x:s*.0102,bevel:.0005,holes:[rect(.04,.056,-.0022,
    .0022,.001),hex(.0215,.001,.0034)]});
    k.plate([[.0725,-.0078],[.0725,.004],[.0685,.0092],[.107,.0092],[.107,-.0078]],.0016,frame,{x:s*.0101,bevel:.0005});
    k.plate(rect(.0405,.0555,-.0017,.0017),.0008,live,{x:s*.0104,bevel:0});k.plate(hex(.0215,.001,.003),.0012,steel,{x:s*.0102,bevel:.0002});
    for(let i=0;i<4;i++)k.plate(cell(.0815+i*.0062,.0028,-.0045,.0058,.0025),.0008,i===3?accent:dark,{x:s*.0108,bevel:.0002});
    for(const [z,y] of [[.0605,.0052],[.0605,-.0045],[.1025,.0055],[.1025,-.0045]] as const)k.boss([[s*.0104,.0014],[s*.0115,.0013],[s*.0115,.0008]],z,y,steel,6);}
  k.grip({from:.1085,to:.115,half:z=>{const s=1-.3*ramp(.109,.1152,z);return [.0104*s,.0136*s];},square:4.2,mat:frame,rows:5});
    k.slab(rect(-.0045,.0045,-.0075,.0075,.0014),.1142,.116,live,{bevel:.0004});
}};

/** Orbit karambit: a segmented hard-light claw on ceramic plates, with a lit track running round the ring. */
const orbit:KnifeDesign={tip:KARAMBIT.tip,build(k,f){
  const ceramic=f.surface('plastic',0xe4e8e9,{roughness:.2,clearcoat:.9}),frame=f.surface('painted-metal',0x22282c,{roughness:.4,metalness:.7}),steel=f.surface('steel',0x9aa5aa,{roughness:.22}),
    dark=f.surface('steel',0x121618,{roughness:.55}),red=f.glow(0xff1230,1.15,.2),pale=f.glow(0xff5468,1.6,.12);
  // Backbone along the claw, then five plates on it with a lit joint between each pair, and the live edge.
  const inside=(t:number,q:number):Point=>{const [a,b]=karambitSpine(t),[c,d]=karambitEdge(t);return [lerp(a,c,q),lerp(b,d,q)];};
  k.blade({at:steps(0,.985,34),spine:t=>inside(t,.1),edge:t=>inside(t,.74),section:t=>{const h=.0014*(1-.6*t*t);return [[0,h],[.5,h],[1,h]];},finish:n=>n===2?pale:red,crease:.4});
  const cuts=[0,.2,.39,.565,.73,1];
  for(let i=0;i<5;i++){const a=cuts[i]+(i?.013:0),b=cuts[i+1]-(i<4?.013:0);
    k.blade({at:steps(a,b,i===4?14:7),spine:t=>inside(t,0),edge:t=>inside(t,.66),section:t=>{const h=.0029*(1-.55*t*t)*(1-ramp(.9,1,t)*.9),n=Math.min(1,(t-a)/.02,(b-t)/.02+(i===4?1:0))*.3+.7;
      return [[0,h*.35*n],[.16,h*n],[.52,h*n],[.7,h*.72*n],[1,h*.5*n]];},
      finish:n=>i%2?n===1?frame:steel:n===1?ceramic:steel,crease:.2});}
  k.blade({at:steps(.03,1,38),spine:t=>inside(t,.79),edge:t=>inside(t,1),section:t=>{const h=.0011*(1-.6*t*t);return [[0,h],[.4,h*.75],[1,.00006]];},finish:n=>n===0||n===-1?red:pale,crease:.3});
  for(const t of [.1,.295,.478,.648])for(const s of [1,-1]){const [z,y]=inside(t,.33);k.boss([[s*.0018,.0021],[s*.0036,.002],[s*.0036,.0012]],z,y,steel,12);
    k.boss([[s*.003,.0011],[s*.0038,.0009]],z,y,red,10);}
  // Hinge drum at the root.
  for(const s of [1,-1]){k.boss([[s*.0005,.0092],[s*.0062,.0092],[s*.0072,.0082],[s*.0072,.006]],.0185,.0008,frame,30);k.boss([[s*.0066,.006],[s*.0078,.0054]],.0185,.0008,red,24);
    k.boss([[s*.007,.0036],[s*.0088,.0032],[s*.0088,.002]],.0185,.0008,steel,6);}
  const outline=karambitHandleOutline(26,.092,.004) as Point[];
  k.plate(karambitHandleOutline(26,.095) as Point[],.0062,frame,{bevel:.001});k.plate(outline.map(([z,y]):Point=>[z,y*.96]),.0125,dark,{bevel:.0022,crease:.8});
  // Ceramic shell in three pieces a side with lit gaps.
  const bow=(z:number)=>.0024*Math.sin(Math.PI*(z-.018)/.076);
  for(const s of [1,-1]){const panel=(z0:number,z1:number,h:number,mat:Material)=>k.plate([[z0,bow(z0)-h],[z0+.0035,bow(z0)+h],[z1+.0035,bow(z1)+h],[z1,bow(z1)-h]],.0026,mat,{x:s*.0071,
    bevel:.0009});
    panel(.029,.0445,.0078,ceramic);panel(.0475,.0625,.0076,ceramic);panel(.0655,.0805,.0072,ceramic);
    for(const z of [.046,.064])k.plate([[z-.0006,bow(z)-.0074],[z+.0029,bow(z)+.0074],[z+.0041,bow(z)+.0074],[z+.0006,bow(z)-.0074]],.0012,red,{x:s*.0066,bevel:.0001});
    for(const z of [.0375,.056,.074])k.plate(hex(z+.0008,bow(z),.0022),.0006,frame,{x:s*.0085,bevel:.0002});}
  // Ring: dark core, armour in three arcs, and the light track on both faces.
  const r=KARAMBIT.ring;k.hoop(r.z,r.y,r.radius,[r.tube*.86,r.tube*.7],frame,{count:44,sides:12});
  for(let i=0;i<3;i++){const a=-2+i*1.36;k.hoop(r.z,r.y,r.radius+.0008,[r.tube*.86,r.tube*.92],i===1?ceramic:steel,{from:a+.07,to:a+1.22,count:14,sides:8});}
  for(const s of [1,-1])k.bar(steps(0,TAU,48).map(a=>V(s*(r.tube*.7),r.y+Math.sin(a)*(r.radius-.0026),r.z+Math.cos(a)*(r.radius-.0026))),[.0007,.0007],pale,{sides:4,up:V(1,0,0)});
}};

/** Volt katana: a black monoblade with a plasma edge, circuit traces to the ridge and a hexagonal field guard. */
const volt:KnifeDesign={tip:[-.35,.0208],build(k,f){
  const black=f.surface('painted-metal',0x171b22,{roughness:.3,metalness:.8}),ridge=f.surface('steel',0x4a5263,{roughness:.24}),steel=f.surface('steel',0x98a1b0,{roughness:.22}),
    polymer=f.surface('composite',0x1f242c,{roughness:.62}),panel=f.surface('painted-metal',0x343b49,{roughness:.4,metalness:.6});
  const plasma=f.glow(0x6d28ff,1.3,.18),hot=f.glow(0xb48aff,1.9,.1),trace=f.glow(0x16b4ff,1.3,.3),rubber=f.surface('rubber',0x14181d,{roughness:.88});
  const curve=(z:number)=>.0165*(z/.35)**2,yokote=-.316,top=(z:number)=>.0112+curve(z)-.0068*ramp(-.326,-.35,z)**1.4,width=along([[-.35,.0001],[-.343,.0085],[-.332,.0142],[yokote,.0192],[-.05,
    .0218],[-.036,.0238],[.004,.0238]]);
  const thick=(z:number)=>.0032*(1-.32*ramp(-.03,-.34,z)),e=(z:number)=>z<yokote?ramp(-.351,yokote,z):1;
  const blade=straight(k,{at:steps(.004,-.35,64,[yokote,-.332,-.343,-.036,-.05]),top,low:z=>top(z)-width(z),
    section:z=>{const h=thick(z)*e(z)+.00005,g=ramp(-.034,-.05,z);return [[0,h*.45],[.07,h*.86],[.32,h],[.4,h*.96],[.66,lerp(h*.96,h*.56,g)],[.7,lerp(h*.96,h*.32,g)],[.86,lerp(h*.96,h*.26,g)],[1,
      lerp(h*.7,.00006,g)]];},
    finish:(n,_u,z)=>z>-.05?n===-1?steel:black:n===7||n===6?hot:n===5?plasma:n===4?ridge:n===2?ridge:black,crease:.16});
  // Traces leave the guard, step across the flat and end in nodes; vents open along the back.
  const lines:[number,number][][]=[[[-.02,.16],[-.09,.16],[-.1,.24],[-.17,.24],[-.18,.16],[-.255,.16]],[[-.02,.52],[-.062,.52],[-.074,.4],[-.135,.4],[-.147,.52],[-.215,.52],[-.227,.4],[-.29,.4]],
    [[-.02,.36],[-.052,.36],[-.06,.28],[-.084,.28]]];
  for(const l of lines){k.inlay(blade,l,.00042,trace,{depth:.00018});const [z,q]=l[l.length-1];k.inlay(blade,[[z+.0013,q],[z-.0013,q]],.0013,trace,{depth:.00025});}
  for(let i=0;i<12;i++)k.inlay(blade,[[-.06-i*.0205,.03],[-.071-i*.0205,.03]],.0006,i%3?steel:trace,{depth:.0003});
  k.inlay(blade,[[yokote,.05],[yokote,.64]],.0004,steel,{depth:.0002});
  // Collar and field guard: a hexagon in two layers, lit between them, with clamps at the corners.
  straight(k,{at:steps(.002,-.031,5,[-.026]),top:z=>top(z)+.0016,low:z=>top(z)-width(z)-.0016,section:z=>{const h=.0052-.0012*ramp(-.02,-.031,z);return [[0,h*.6],[.12,h],[.88,h],[1,h*.6]];
    },finish:n=>n===1?panel:steel,crease:.2});
  for(const s of [1,-1])k.plate([[-.006,-.006],[-.006,.0072],[-.023,.0072],[-.0275,.002],[-.023,-.006]],.0008,trace,{x:s*.0051,bevel:.0002});
  const guard=(r:number):Point[]=>hex(0,-.0006,1,Math.PI/2).map(([x,y])=>[x*r*.86,y*r]),slot=(i:number):Point[]=>{const a=i/6*TAU+Math.PI/6+Math.PI/2,c=Math.cos(a),s=Math.sin(a);
    return [[-.0042,-.0011],[.0042,-.0011],[.0042,.0011],[-.0042,.0011]].map(([u,v])=>[(c*(.0205+v)-s*u)*.86,(s*(.0205+v)+c*u)]);};
  k.slab(guard(.0285),-.0005,.0024,panel,{bevel:.0008,holes:[0,1,2,3,4,5].map(slot)});k.slab(guard(.0268),.0022,.0038,plasma,{bevel:.0002});k.slab(guard(.0285),.0036,.0068,panel,{bevel:.0008});
  for(let i=0;i<6;i++){const a=i/6*TAU+Math.PI/2;k.bar([V(Math.cos(a)*.0225,Math.sin(a)*.0262,-.0015),V(Math.cos(a)*.0225,Math.sin(a)*.0262,.0078)],[.0026,.0032],steel,{sides:6,up:V(Math.cos(a),
    Math.sin(a),0)});}
  // Grip: hexagon-cut polymer with diamond windows of light under crossing straps, battery pommel.
  const half=(z:number):[number,number]=>{const s=1-.05*Math.sin(Math.PI*(z-.01)/.1);return [.0101*s,.0133*s];};
  const core=k.grip({from:.0065,to:.1155,half,square:3,mat:polymer,rows:44,around:32,crease:.5});
  for(const s of [0,Math.PI])for(let i=0;i<5;i++){const z=.0262+i*.0172,p=core(s,z,.0001);k.plate([[z-.0042,0],[z,.0036],[z+.0042,0],[z,-.0036]],.0008,i%2?trace:plasma,{x:p.x,bevel:.0002});}
  diamondWrap(k,core,.0095,.1125,3,rubber,[.0031,.0011]);
  for(const z of [.0095,.1125])k.grip({from:z-.0026,to:z+.0026,half:()=>[.0114,.0146],square:3,mat:steel,rows:2});
  k.grip({from:.1135,to:.129,half:z=>{const s=1-.18*ramp(.123,.1291,z);return [.0108*s,.014*s];},square:3,mat:panel,rows:7});
  for(let i=0;i<3;i++)k.grip({from:.1168+i*.0032,to:.1181+i*.0032,half:()=>[.0113,.0145],square:3,mat:i===1?hot:trace,rows:1});
}};

export const KNIFE_DESIGNS:Readonly<Record<KnifeSkinId,KnifeDesign>>={field,tanto,karambit,kunai,arming,obsidian,frost,wyrm,solar,aether,vector,orbit,volt};
