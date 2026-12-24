import * as T from 'three';
import type {KnifeSkinId} from '../types';
import type {VisualMaterialId} from '../../config/materials';
import {GREATSWORD} from './GreatswordMotion';
import {KATANA,KATANA_TIP} from './KatanaMotion';
import {KARAMBIT,karambitEdge,karambitHandleOutline,karambitSpine} from './KarambitGeometry';
import type {KnifeFinishKind,KnifeFinishOptions} from './KnifeSurfaces';
import {V,along,noise,ramp,steps,type BladeSurface,type GripSurface,type KnifeBuilder,type Material,type Point,type SectionKey} from './KnifeParts';

/**
 * 13.32: the thirteen knives and swords, each modelled part by part (docs/KNIFE_DESIGNS.md).
 * Realistic ones follow how the real thing is made; the fantasy and science-fiction ones are original designs
 * for VALOPRAC. Blade toward -z from the guard at z = 0, handle toward +z, +y the spine side.
 * The hand is fitted to whatever stands between z = .01 and .09 (KnifeView), so handles stay 19-30 mm thick there.
 */
export interface KnifeFinishes {
  surface(family:VisualMaterialId,tint:number,o?:{roughness?:number;metalness?:number;clearcoat?:number}):Material;
  /** Close-up finish made for the knives: ground, tumbled or folded steel, leather, laminate, cord. */
  finish(kind:KnifeFinishKind,tint:number,o?:KnifeFinishOptions):Material;
  /** Light of its own; `pulse` 0..1 breathes slowly by that share. */
  glow(color:number,intensity:number,pulse?:number):Material;
}
export interface KnifeDesign {
  /** Blade point (z, y), which every attack puts on the crosshair. */
  tip:Point;
  /** Pieces that hover clear of the rest by design. */
  floating?:number;
  build(k:KnifeBuilder,f:KnifeFinishes):void;
  /** Scabbard, in the frame of the sheathed knife. */
  sheath?(k:KnifeBuilder,f:KnifeFinishes):void;
}
const {lerp}=T.MathUtils,TAU=Math.PI*2;
/** Blade ahead of the guard forged shorter and slimmer than it was drawn. */
const forge=(length:number,height:number)=>(p:T.Vector3)=>{if(p.z<0){p.y*=lerp(1,height,ramp(0,-.012,p.z));p.z*=length;}return p;};
/** Outline with every point mirrored to the other side of the x axis (left half drawn from the right one). */
const both=(right:readonly Point[]):Point[]=>[...right,...right.slice().reverse().filter(([x])=>Math.abs(x)>1e-6).map(([x,y]):Point=>[-x,y])];
const oval=(rx:number,ry:number,n=28,wave=0,lobes=4,cy=0):Point[]=>Array.from({length:n},(_,i)=>{const a=i/n*TAU,r=1+wave*Math.cos(a*lobes);return [Math.cos(a)*rx*r,cy+Math.sin(a)*ry*r];});
/** Rounded rectangle, seen from the front. */
const soft=(rx:number,ry:number,n=48):Point[]=>Array.from({length:n},(_,i)=>{const a=i/n*TAU,c=Math.cos(a),q=Math.sin(a),p=2/4.4;return [Math.sign(c)*Math.abs(c)**p*rx,
  Math.sign(q)*Math.abs(q)**p*ry];});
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

/** Two sculpted handle slabs on a tang, following its outline: full in the palm, thin at the edges. */
function scales(k:KnifeBuilder,o:{from:number;to:number;top:(z:number)=>number;low:(z:number)=>number;foot:number;swell:(z:number)=>number;mat:Material;relief?:(z:number,
  v:number)=>number;rows?:number}){
  const n=20,zs=steps(o.from,o.to,o.rows??70);
  for(const s of [1,-1])k.loft(zs.map((z,i)=>{const end=i===0||i===zs.length-1?.9:1,c=(o.top(z)+o.low(z))/2,h=(o.top(z)-o.low(z))/2*end;
    return Array.from({length:n},(_,j)=>{const a=-Math.PI/2+Math.PI*j/(n-1),v=Math.sin(a);return V(s*(o.foot+Math.max(0,Math.cos(a))**.62*(o.swell(z)*end-(o.relief?.(z,v)??0))),c+v*h,
      z);});}),o.mat,.5);
}

/** Field knife: one long drop-point grind in stonewashed steel, the guard cut from the same bar, slim dark laminate scales. */
const field:KnifeDesign={tip:[-.153,-.0005],build(k,f){
  const wash=f.finish('stonewash',0x3b3f42,{reflect:.8}),ground=f.finish('satin',0x7d8386,{reflect:.8}),honed=f.finish('satin',0xf2f5f5,{roughness:.18,relief:.2}),
    laminate=f.finish('laminate',0x1f2021),
    screw=f.finish('matte',0x3a3d3f,{roughness:.45}),dark=f.finish('matte',0x121314),steel=f.finish('satin',0x5b6063,{roughness:.32,reflect:.9});
  const top=along([[-.186,-.0005],[-.176,.0041],[-.155,.0091],[-.125,.0126],[-.09,.0139],[.006,.0139]],true),low=along([[-.186,-.0005],[-.178,-.0052],[-.16,-.0101],[-.135,-.0133],[-.1,
    -.0141],[-.03,-.0131],
    [.006,-.0131]],true);
  // The grind climbs from the plunge line, runs level, then sweeps up to the point with the belly.
  const plunge=(z:number)=>ramp(-.0135,-.0225,z),grind=(z:number)=>lerp(.9,.36,plunge(z))-.1*ramp(-.11,-.186,z),full=(z:number)=>.00235*(1-.5*ramp(-.1,-.186,z))*(1-ramp(-.178,-.1862,z)*.9);
  const notch=(z:number)=>.0036*Math.exp(-(((z+.0115)/.0032)**2));
  k.warp=forge(.8226,.86);k.shade=p=>1-.5*ramp(-.012,.001,p.z);
  const blade=straight(k,{at:steps(.004,-.186,84,[-.0225,-.0135]),top,low:z=>low(z)+notch(z),
    section:z=>{const h=full(z),g=plunge(z),q=grind(z),false_=ramp(-.094,-.124,z);
      return [[0,h*lerp(.72,.3,false_)],[lerp(.05,.17,false_),h],[q-.015,h],[q,h*.985],[lerp(.93,(q+.945)/2,g),lerp(h,h*.56,g)],[.945,lerp(h,.0005,g)],[1,lerp(h*.7,.00005,g)]];},
    finish:(n,_u,z)=>z<-.0155&&(n===5||n===6||n===7)?honed:z<-.0155&&n>=3?ground:n===0&&z<-.108?ground:wash,crease:.16});
  k.inlay(blade,[[-.0062,.3],[-.0062,.62]],.00022,dark,{depth:.00012});k.inlay(blade,[[-.0082,.3],[-.0082,.5]],.00022,dark,{depth:.00012});
  k.warp=null;k.shade=null;
  // Guard: a machined collar wider than the blade, its lower end drawn out to stop the finger, then a dark spacer.
  const back=along([[.002,.0128],[.018,.0126],[.04,.0122],[.07,.013],[.098,.012],[.112,.0098]],true),belly=along([[.002,-.0128],[.012,-.0126],[.022,-.0115],[.036,-.0128],[.052,-.0118],
    [.075,-.0133],[.098,-.0146],
    [.112,-.016]],true);
  const collar=both([[0,-.0212],[.0036,-.0204],[.0064,-.0166],[.0084,-.0105],[.0092,-.002],[.0089,.007],[.0072,.0126],[.0038,.0152],[0,.0157]]);
  k.slab(collar,-.0008,.0048,steel,{bevel:.0011});
  k.slab(collar.map(([x,y]):Point=>[x*.9,y<-.013?-.013+(y+.013)*.12:y*.86]),.0046,.0068,dark,{bevel:.0002});
  k.plate([...steps(.0045,.112,40).map((z):Point=>[z,back(z)]),[.1185,.0062],[.1205,-.0035],[.1195,-.0118],[.116,-.016],...steps(.112,.0045,40).map((z):Point=>[z,belly(z)])],.0046,wash,
    {holes:[Array.from({length:14},(_,i):Point=>{const a=i/14*TAU;return [.1125+Math.cos(a)*.0021,-.004+Math.sin(a)*.0044];})],bevel:.0007});
  k.shade=p=>1-.35*ramp(.012,.0068,p.z);
  const waist=along([[.0066,.0059],[.016,.0058],[.03,.0064],[.055,.0077],[.08,.0072],[.1065,.0056]],true);
  // Shallow flutes across the palm swell only; the rest stays plain.
  scales(k,{from:.0066,to:.1065,top:z=>back(z)-.0009,low:z=>belly(z)+.0009,foot:.0024,swell:waist,mat:laminate,rows:96,
    relief:(z,v)=>.0006*Math.max(0,Math.cos((z+v*.005)*TAU/.0062))**4*ramp(.034,.04,z)*ramp(.084,.078,z)*(1-ramp(.6,.85,Math.abs(v)))});
  k.shade=null;
  for(const z of [.0215,.0975]){const y=(back(z)+belly(z))/2,x=.0024+waist(z)-.0003;k.studs(z,y,x,.003,.0002,screw,dark);}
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

/** Grip of a two-handed sword: leather over cord, a riser between the hands, slim behind each fist. */
function longGrip(k:KnifeBuilder,mat:Material,o:{pitch?:number;ridge?:number}={}):GripSurface{
  const w=along([[.007,1.06],[.05,1.02],[.105,.9],[.12,.94],[.135,.9],[.18,.92],[.236,.78],[.25,.84]],true),riser=(z:number)=>[.012,.12,.24].reduce((s,c)=>s+.0011*Math.exp(-(((z-c)/.0022)**2)),0);
  return k.grip({from:.0065,to:GREATSWORD.handle,half:z=>[.0106*w(z),.0136*w(z)],mat,rows:180,around:26,relief:(a,z)=>cordRelief(o.pitch??.0046,o.ridge??.0005)(a,z)+riser(z)});
}
/** Double-edged section with a fuller of half width `half` (share of the blade) and `depth` metres. */
const fullered=(h:number,half:number,depth:number):SectionKey[]=>{const side=[[0,.00004],[.07,h*.34],[.34,h*.93],[.5-half,h],[.5-half*.72,h-depth*.6],[.5-half*.3,h-depth]] as SectionKey[];
  return [...side,...side.slice().reverse().map(([q,x]):SectionKey=>[1-q,x])];};

/** Knight's two-hander: a long tapering blade with one narrow fuller, a straight dark cross, oxblood leather, wheel pommel. */
const arming:KnifeDesign={tip:[-GREATSWORD.blade,0],build(k,f){
  const steel=f.finish('satin',0x82898e,{roughness:.3,relief:.5}),deep=f.finish('satin',0x4c5257,{roughness:.36,relief:.4}),honed=f.finish('satin',0xbcc3c7,{roughness:.2,relief:.2}),
    hilt=f.finish('forged',0x41464a,{roughness:.42,relief:.5}),brass=f.finish('satin',0x9a7a45,{roughness:.32}),leather=f.finish('leather',0x3a1c18),dark=f.finish('leather',0x1c1614);
  const L=GREATSWORD.blade,width=along([[-L,.0001],[-L+.008,.0036],[-L+.03,.0088],[-L+.075,.0131],[-.6,.0171],[-.3,.0211],[-.02,.0242],[.004,.0246]],true);
  const thick=(z:number)=>.0033*(1-.42*ramp(-.04,-L,z))*ramp(-L-.001,-L+.02,z)+.00005,groove=(z:number)=>.0015*ramp(-.6,-.5,z)*ramp(.004,-.012,z);
  k.shade=p=>1-.4*ramp(-.03,.002,p.z);
  const blade=straight(k,{at:steps(.004,-L,96,[-L+.008,-L+.03,-.6]),top:width,low:z=>-width(z),section:z=>fullered(thick(z),.012+.118*ramp(-.61,-.5,z),groove(z)),
    finish:(n,_u,z)=>n<=0||n>=10?honed:n>=4&&n<=6&&z>-.6?deep:steel,crease:.18});
  k.shade=null;
  // One maker's mark in brass, set in the fuller: a lozenge between two bars.
  k.inlay(blade,[[-.074,.5],[-.083,.465],[-.092,.5],[-.083,.535],[-.074,.5]],.00055,brass,{depth:.0003});
  for(const z of [-.064,-.102])k.inlay(blade,[[z,.462],[z,.538]],.0007,brass,{depth:.0003});
  // Cross: 23 cm, straight, a little deeper where the blade is seated and at its ends.
  const arm=steps(-1,1,28).map(u=>V(0,u*.115,.0012));
  k.bar(arm,u=>{const a=Math.abs(2*u-1),w=.0056-.0022*ramp(0,.45,a)+.0019*ramp(.78,1,a);return [w*1.25,w*1.15];},hilt,{sides:8,up:V(1,0,0),crease:.45,turn:Math.PI/8});
  k.slab(soft(.0118,.0282),-.0052,.0072,hilt,{bevel:.0016});k.slab(soft(.0082,.0262),-.0066,-.0048,brass,{bevel:.0005});
  k.grip({from:.0066,to:.0102,half:()=>[.0126,.0158],mat:brass,rows:2});
  longGrip(k,leather);
  for(const z of [.119])k.grip({from:z-.0022,to:z+.0022,half:()=>[.0114,.0144],mat:dark,rows:4,relief:(_a,q)=>-.0006*(((q-z)/.0022)**2)});
  // Wheel pommel with a raised hub on each face, and the peened end of the tang.
  const e=GREATSWORD.handle,c=e+.0225,R=.0235;k.grip({from:e-.002,to:e+.0032,half:()=>[.0104,.0126],mat:brass,rows:2});
  k.boss([[-.0128,.0108],[-.0118,.0132],[-.0082,.0148],[-.0074,.0206],[-.0046,R],[.0046,R],[.0074,.0206],[.0082,.0148],[.0118,.0132],[.0128,.0108]],c,0,hilt,44);
  for(const s of [1,-1])k.boss([[s*.0122,.0094],[s*.0134,.0088],[s*.0134,.0062]],c,0,brass,30);
  k.turned([[c+R-.0012,.0052],[c+R+.0018,.005],[c+R+.0036,.003]],hilt,{sides:12});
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

/** Frost rune sword: dark folded steel freezing over toward the point, split down the middle, cold light in the gap. */
const frost:KnifeDesign={tip:[-GREATSWORD.blade,0],build(k,f){
  const steel=f.finish('folded',0xe2e8ec,{roughness:.32,relief:.5}),honed=f.finish('satin',0xf4fbff,{roughness:.2,relief:.15}),iron=f.finish('forged',0x3d444b,{roughness:.42}),
    bright=f.finish('satin',0xa9b6bd,{roughness:.24}),
    leather=f.finish('leather',0x17191d),wire=f.finish('satin',0xb7c2c8,{roughness:.2});
  const light=f.glow(0x9fdcf5,1.5,.25),dim=f.glow(0x5fa9cc,.8,.25);
  const width=along([[-.345,.0001],[-.333,.0043],[-.31,.0084],[-.27,.0112],[-.18,.0131],[-.06,.0151],[-.022,.0166],[-.008,.0142],[.004,.0128]],true),
    thick=(z:number)=>.0037*(1-.34*ramp(-.03,-.33,z))*ramp(-.347,-.322,z)+.00005;
  const gap=(z:number)=>.00125*ramp(-.03,-.046,z)*ramp(-.196,-.166,z);
  // Night-blue at the guard, pale as rime at the point.
  const night=new T.Color(0x39454f),rime=new T.Color(0xc6dbe4),tone=new T.Color();
  // Drawn at 345 mm, forged as a two-hander.
  k.warp=forge(GREATSWORD.blade/.345,1.9);
  k.shade=p=>tone.copy(night).lerp(rime,ramp(-.09,-.32,p.z)).multiplyScalar(1-.45*ramp(-.02,.002,p.z));
  let face!:BladeSurface;
  for(const s of [1,-1]){const b=straight(k,{at:steps(.004,-.345,88,[-.03,-.042,-.176,-.196,-.333]),top:z=>s*gap(z),low:z=>s*width(z),
      section:z=>{const h=thick(z),open=gap(z)/.00125;
        return [[0,h*lerp(1,.62,open)],[.1,h*lerp(.97,1,open)],[.3,h*.8],[.62,h*.47],[.85,.0007*ramp(-.346,-.33,z)+.00004],[1,.00004]];},
      finish:n=>n===4||n===5?honed:steel,crease:.14});if(s>0)face=b;}
  k.shade=null;
  k.plate([[-.034,0],[-.044,.0011],[-.17,.0011],[-.19,0],[-.17,-.0011],[-.044,-.0011]],.0014,light,{bevel:0});
  // Five small marks past the end of the gap, each fainter in size toward the point.
  const mark=(i:number,z:number)=>{const g=.0034-.00036*i;for(const stroke of RUNES[i%RUNES.length])for(const s of [1,-1])k.bar(stroke.map(([a,b])=>{const y=a*g*.62;return V(s*(face(z,
    Math.abs(y)/width(z),1).x+.00005),y,z-b*g);}),
    [.0003,.00014],dim,{sides:4,up:V(1,0,0)});};
  for(let i=0;i<5;i++)mark(i,-.207-i*.0135);
  k.warp=null;
  // Guard: one forged crescent whose horns lean toward the point, thinning to nothing.
  const arm=(s:number)=>steps(0,1,26).map(u=>V(0,s*(.003+.112*u**.94),.0036-.046*u**2.3));
  k.shade=p=>1-.35*ramp(.04,.012,Math.abs(p.y));
  for(const s of [1,-1])k.bar(arm(s),u=>[.0086*(1-u)**.6+.0003,.0084*(1-u)**.72+.0003],iron,{sides:4,up:V(1,0,0),crease:.35,turn:0});
  k.shade=null;
  for(const s of [1,-1])k.bar(arm(s).slice(3,24).map(p=>p.setZ(p.z-.0086*(1-(Math.abs(p.y)-.003)/.112)**.62)),u=>[.0006*(1-u*.6),.0006*(1-u*.6)],bright,{sides:4,up:V(1,0,0)});
  // The blade is seated in a faceted block; a long langet locks it on each flat, a stepped collar leads into the grip.
  k.slab(both([[0,-.0268],[.0074,-.0232],[.0118,-.011],[.0118,.011],[.0074,.0232],[0,.0268]]),-.0048,.0072,iron,{bevel:.0022});
  for(const s of [1,-1])k.plate([[.004,-.0084],[.004,.0084],[-.008,.0076],[-.052,.0011],[-.0545,0],[-.052,-.0011],[-.008,-.0076]],.0026,iron,{x:s*.0053,bevel:.001});
  const grip=longGrip(k,leather,{pitch:.0098,ridge:.0007});
  for(const [from,to] of [[.0165,.1135],[.1265,.2355]] as const)k.wind(grip,from,to,Math.round((to-from)/.0098),[.0004,.0004],wire,{lift:.0002,perTurn:24,sides:5});
  for(const [z,w] of [[.0092,1],[.12,.92],[.2465,.84]] as const)k.grip({from:z-.0026,to:z+.0026,half:q=>{const r=w*(1-.06*Math.abs(q-z)/.0026);return [.0126*r,.0158*r];},mat:bright,rows:4});
  // Pommel: a long faceted drop.
  const e=GREATSWORD.handle;k.turned([[e-.001,.0094],[e+.005,.0128],[e+.019,.0166],[e+.034,.0132],[e+.05,.0056],[e+.0535,.0012]],iron,{oval:[.84,1.1],sides:8,turn:Math.PI/8});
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

/** Dawn sword: a broad pale blade with one thread of sunlight down its middle, a plain gold crescent, white leather. */
const solar:KnifeDesign={tip:[-GREATSWORD.blade,0],build(k,f){
  const pale=f.finish('satin',0xb9b2a4,{roughness:.3,relief:.4}),facet=f.finish('satin',0x8f897d,{roughness:.32,relief:.4}),honed=f.finish('satin',0xe6e2d8,{roughness:.2,relief:.15}),
    gold=f.finish('satin',0xa87f3e,{roughness:.28,relief:.5}),old=f.finish('forged',0x6b4d26,{roughness:.4,relief:.4}),leather=f.finish('leather',0xb3aa98),sun=f.glow(0xffb347,1.7,.15);
  // Waisted above the guard, widest two thirds of the way up, then a long point.
  const L=GREATSWORD.blade,width=along([[-L,.0001],[-L+.012,.0062],[-L+.06,.0178],[-L+.16,.0268],[-.56,.0286],[-.3,.0244],[-.09,.0218],[-.03,.0252],[.004,.0256]],true);
  const thick=(z:number)=>.0037*(1-.35*ramp(-.05,-L,z))*ramp(-L-.001,-L+.035,z)+.00005,lit=(z:number)=>ramp(-.055,-.075,z)*ramp(-.7,-.6,z);
  k.shade=p=>1-.4*ramp(-.035,.002,p.z);
  straight(k,{at:steps(.004,-L,100,[-L+.012,-L+.06,-.7,-.055]),top:width,low:z=>-width(z),
    section:z=>{const h=thick(z),g=.0013*lit(z),q=(.0016*lit(z)+.0003)/(2*width(z)+.002),s=[[0,.00004],[.12,h*.3],[.2,h*.52],[.5-q*2.2,h],[.5-q,h-g]] as SectionKey[];
      return [...s,...s.slice().reverse().map(([p,x]):SectionKey=>[1-p,x])];},
    finish:(n,_u,z)=>n<=0||n>=8?honed:n===4&&z<-.056&&z>-.69?sun:n===1||n===7?facet:pale,crease:.12});
  k.shade=null;
  // Guard: two arms sweep out and up like a low sun's rim, drawn from one bar, with a groove along the front.
  const arm=(s:number)=>steps(0,1,26).map(u=>V(0,s*(.004+.112*u),.002-.036*u**2.6));
  for(const s of [1,-1]){k.bar(arm(s),u=>[.0068*(1-.5*u)*(1-ramp(.86,1.02,u)*.8),.0078*(1-.62*u)*(1-ramp(.86,1.02,u)*.8)],gold,{sides:10,up:V(1,0,0)});
    for(const x of [1,-1])k.bar(arm(s).slice(4,21).map((p,i)=>p.setX(x*(.0066*(1-.5*(i+4)/26)))),u=>[.0011*(1-u*.7),.0004],old,{sides:4,up:V(1,0,0)});}
  k.slab(soft(.0126,.0274),-.0058,.0074,gold,{bevel:.0022});k.slab(soft(.0092,.0288),-.0078,-.0052,old,{bevel:.0007});
  // A plain disc on each face, a ring of light sunk in it.
  for(const s of [1,-1]){k.boss([[s*.0118,.0098],[s*.0142,.0092],[s*.0142,.0066]],.0008,0,gold,40);k.boss([[s*.0132,.0068],[s*.01455,.0064],[s*.01455,.0052]],.0008,0,sun,36);
    k.boss([[s*.0132,.0053],[s*.0152,.0044],[s*.0156,.0018]],.0008,0,old,30);}
  longGrip(k,leather,{pitch:.0062,ridge:.0004});
  for(const [z,w] of [[.0094,1],[.12,.92],[.2465,.84]] as const)k.grip({from:z-.0028,to:z+.0028,half:q=>{const r=w*(1-.07*Math.abs(q-z)/.0028);return [.0127*r,.0159*r];},mat:gold,rows:4});
  // Pommel: a closed bud, eight long facets.
  const e=GREATSWORD.handle;k.turned([[e-.001,.0096],[e+.004,.0112],[e+.015,.0178],[e+.027,.0172],[e+.04,.0098],[e+.0455,.0048]],gold,{oval:[.9,1.06],sides:16});
  k.turned([[e+.0445,.0056],[e+.047,.0056],[e+.0505,.0022]],old,{sides:12});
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

/** Volt katana, at the size of a real one (70 cm blade, 25 cm handle): a black monoblade with one hairline of light where the
 * edge begins, and a plain black scabbard. Everything else stays quiet. */
const katanaCurve=(z:number)=>KATANA.sori*(z/KATANA.blade)**2;
/** Rounded square, the shape of the guard and fittings. */
const volt:KnifeDesign={tip:[KATANA_TIP.z,KATANA_TIP.y],build(k,f){
  const black=f.finish('matte',0x2b2e32,{roughness:.4,metalness:.85}),flat=f.finish('satin',0x565c63,{roughness:.34,relief:.5}),honed=f.finish('satin',0x868c96,{roughness:.24,reflect:.85,relief:.4}),
    collar=f.finish('satin',0x6e747b,{roughness:.26}),under=f.finish('matte',0x24272b,{roughness:.6,metalness:.2}),wrap=f.finish('cord',0x17181b),line=f.glow(0x7a4dff,2.1,.12);
  // 31 mm wide and 7 mm thick at the guard, 21 mm at the yokote, 34 mm of point.
  const L=KATANA.blade,yokote=-(L-.034),top=(z:number)=>.0118+katanaCurve(z)-.002*ramp(yokote-.012,-L,z)**2;
  const width=along([[-L,.0001],[-L+.002,.0046],[-L+.006,.0092],[-L+.014,.0146],[-L+.024,.0184],[yokote,.0208],[-.36,.0252],[-.06,.0296],[.004,.031]]);
  const thick=(z:number)=>.0035*(1-.32*ramp(-.03,-L,z)),e=(z:number)=>z<yokote?Math.sqrt(ramp(-L-.0005,yokote+.004,z)):1;
  k.shade=p=>1-.35*ramp(-.04,-.03,p.z);
  const blade=straight(k,{at:steps(.004,-L,112,[yokote,-L+.024,-L+.014,-L+.006,-L+.002]),top,low:z=>top(z)-width(z),
    section:z=>{const h=thick(z)*e(z)+.00005,l=(q:number)=>h*(1-(q-.36)/.64)+.00004;return [[0,h*.3],[.07,h*.76],[.36,h],[.63,l(.63)],[.638,l(.638)-.0002*e(z)],[.7,l(.7)-.0002*e(z)],
      [.708,l(.708)],[.94,l(.94)],[1,.00005]];},
    finish:(n,_u,z)=>n===4&&z<-.028?line:n>=5?honed:n===2||n===3?flat:black,crease:.13});
  k.shade=null;
  k.inlay(blade,[[yokote,.36],[yokote,.62]],.0002,honed,{depth:.0001});
  // Collar that wedges in the scabbard, washers, then a squared iron guard 78 mm tall with two slots.
  straight(k,{at:steps(.002,-.03,8),top:z=>top(z)+.0008,low:z=>top(z)-width(z)-.0008,section:z=>{const h=.0053-.0008*ramp(0,-.03,z);return [[0,h*.5],[.07,h*.86],[.36,h],[.94,h*.6],[1,
    h*.4]];},finish:()=>collar,crease:.3});
  const slot=(x:number):Point[]=>oval(.0024,.0088,18).map(([a,b])=>[a+x,b]);
  k.slab(soft(.0355,.0385),.0002,.0052,black,{bevel:.0012,holes:[slot(.0195),slot(-.0195)]});
  k.slab(soft(.0122,.0192),-.0012,.0064,collar,{bevel:.0005});
  // Handle: 21 by 30 mm, hollowed a little at the middle, wrapped in twelve crossings.
  const end=KATANA.handle,half=(z:number):[number,number]=>{const w=1-.08*Math.sin(Math.PI*(z-.006)/(end-.012));return [.0104*w,.0148*w];};
  k.grip({from:.006,to:.0162,half:z=>[lerp(.0115,.0109,ramp(.006,.016,z)),lerp(.0162,.0153,ramp(.006,.016,z))],square:2.6,mat:collar,rows:4});
  const core=k.grip({from:.0155,to:end-.008,half,square:2.6,mat:under,rows:40,around:28});
  diamondWrap(k,core,.0178,end-.012,7,wrap,[.0036,.001]);
  k.grip({from:end-.012,to:end,half:z=>{const w=1-.14*ramp(end-.005,end+.0002,z);return [.0113*w,.0158*w];},square:2.6,mat:black,rows:8});
  k.grip({from:end-.0094,to:end-.0086,half:()=>[.01145,.01595],square:2.6,mat:line,rows:1});
},sheath(k,f){
  const lacquer=f.finish('matte',0x17191c,{roughness:.2,metalness:.35,relief:.25}),horn=f.finish('matte',0x33363a,{roughness:.36,metalness:.7}),steel=f.finish('satin',0x6e747b,
    {roughness:.26}),cord=f.finish('cord',0x1c1d21),
    line=f.glow(0x7a4dff,1.6,.12);
  // Follows the curve of the blade with 4 mm of wood round it.
  const L=KATANA.blade+.022,middle=(z:number)=>.0118+katanaCurve(z)-(.0155-.004*ramp(-.1,-L,z)),half=(z:number,grow=0):[number,number]=>{const w=1-.16*ramp(-.05,-L,z);
    return [.0108*w+grow,.0202*w+grow];};
  k.grip({from:-.0015,to:-L,half:z=>half(z),centre:middle,square:2.25,mat:lacquer,rows:60,around:30});
  k.grip({from:-.0014,to:-.0125,half:z=>half(z,.0011-.0005*ramp(-.009,-.0125,z)),centre:middle,square:2.25,mat:horn,rows:4,around:30});
  k.grip({from:-.0136,to:-.0144,half:z=>half(z,.0003),centre:middle,square:2.25,mat:line,rows:1,around:30});
  k.grip({from:-L+.036,to:-L-.003,half:z=>{const [a,b]=half(z,.0009),w=1-.12*ramp(-L+.004,-L-.003,z);return [a*w,b*w];},centre:middle,square:2.25,mat:horn,rows:8,around:30});
  // Cord knob a hand's breadth down, with a few turns of cord.
  const face=(z:number)=>half(z)[0];for(const s of [1,-1])k.plate([[-.112,middle(-.112)-.0035],[-.112,middle(-.112)+.0035],[-.132,middle(-.132)+.0035],[-.132,middle(-.132)-.0035]],.003,
    steel,{x:s*(face(-.12)+.0006),bevel:.0009});
  for(let i=0;i<4;i++)k.grip({from:-.101-i*.0024,to:-.1032-i*.0024,half:z=>half(z,.0014),centre:middle,square:2.25,mat:cord,rows:2,around:24});
}};

export const KNIFE_DESIGNS:Readonly<Record<KnifeSkinId,KnifeDesign>>={field,tanto,karambit,kunai,arming,obsidian,frost,wyrm,solar,aether,vector,orbit,volt};
