import * as T from 'three';
import type {ArsenalId} from '../../config/arsenal';
import {createLongGunTools,type LongGunTools,type Station} from './LongGunParts';
import {bend,type Point} from './SidearmParts';
import type {SidearmGroups,SidearmId,SidearmMaterials} from './SidearmView';
import type {HandAction} from './ViewmodelArms';

/**
 * 13.29: the eleven arsenal long guns, each built part by part after a kind of real firearm (see
 * docs/REAL_FIREARM_MODELS_13.11.md): what the receiver is made of, how the barrel is stepped, where the gas system
 * runs, which side the controls sit on. The designs, proportions and markings are this project's own; none carries a
 * maker's mark or copies a model from another game.
 * The numbers in `LongSpec` also place the hands and the sight line (ArsenalView), so grips and aiming agree with them.
 */
export type LongId=Exclude<ArsenalId,SidearmId>;
export interface LongSpec {
 receiver:readonly [front:number,back:number,top:number,bottom:number,width:number];
 foreEnd:readonly [front:number,back:number,top:number,bottom:number,width:number];
 /** Muzzle end of the barrel, its radius there and the height of the bore. */
 end:number;r:number;bore:number;
 grip:number;
 /** Height the optic or the iron sights stand on, and the height of the sight line. */
 base:number;line:number;
}
export interface LongResult {muzzle:[number,number,number];travel:[number,number,number];hand?:HandAction;}
export interface Build {k:LongGunTools;s:LongSpec;m:SidearmMaterials;o:SidearmGroups;}
const HANDLE_TRAVEL:[number,number,number]=[0,0,.07];

/** Reciprocating or side charging handle on the left, in its slot, on the moving group. */
export function chargingHandle({k,m,o}:Build,x:number,y:number,z:number,length=.013){
 k.plate([[z-.006,y-.0042],[z+.006,y-.0042],[z+.0075,y],[z+.006,y+.0042],[z-.006,y+.0042]],length,m.dark,o.action,-x-length/2+.002,[],.0014);
 for(let i=0;i<3;i++)k.box(.0009,.0092,.013,-x-length*.45-i*.002+.002,y,z,m.pin,o.action);
}
/** Polymer 9 mm submachine gun: slim moulded receiver, railed top, straight magazine, one-piece folding stock. */
function stinger(b:Build):LongResult{
 const {k,s,m}=b,[rf,rb,rt,rbt]=s.receiver,[ff,fb,ft,fbt,fw]=s.foreEnd,g=s.grip,mz=g-.125;
 // Extruded upper over the whole length, dropping to a slimmer nose over the handguard.
 k.bar(k.section(.038,-.004,rt,.009,.002),rf,rb-.004,m.metal,undefined,.0014).name='receiver';
 k.bar(k.section(.03,.012,rt,.007,.002),ff+.006,rf+.001,m.metal,undefined,.0012);
 k.rail(ff+.01,rb-.012,rt,m.dark);
 // Moulded lower: magazine well, trigger housing and the hinge block in one outline.
 const lower:Point[]=[[rf+.002,.004],[rb-.006,.004],[rb,-.002],[rb,-.022],[rb-.012,rbt],[mz+.03,rbt],[mz+.0265,-.052],[mz-.0245,-.054],[mz-.0285,-.036],[rf+.002,-.022]];
 k.shell(lower,.0405,m.frame,m.dark,[k.rect(g-.058,g-.036,-.02,-.013,.002)],[k.rect(g-.058,g-.036,-.02,-.013,.002)]);
 for(const x of [-1,1])for(let i=0;i<4;i++)k.trim(k.box(.0012,.0016,.034,x*.0203,-.03-i*.0052,mz+.001,m.frame));
 // Ejection port with the bolt behind it, and the cocking slot on the left.
 k.trim(k.P(k.rect(-.062,-.012,.0085,.0235,.002),.0008,m.dark,.0192));k.trim(k.P(k.rect(-.058,-.022,.0105,.0215,.002),.001,m.bright,.0193));
 k.trim(k.P(k.rect(rf+.012,rf+.118,.0145,.0205,.0025),.0006,m.dark,-.0192));chargingHandle(b,.0186,.0175,rf+.026,.015);
 k.selector(.0202,-.016,g-.004);k.trim(k.P([[g-.052,-.011],[g-.03,-.011],[g-.026,-.0065],[g-.052,-.004]],.0018,m.pin,-.0208));
 k.pins(.0202,[[-.004,rf+.014,.0026],[-.012,rb-.012,.003],[-.027,g-.026,.0021]]);
 // Handguard: vented shell around the barrel, with a heat shield behind the vents and a finger stop.
 k.shell([[ff,ft-.006],[ff+.006,ft],[fb,ft],[fb,fbt],[ff+.012,fbt],[ff,fbt+.008]],fw,m.frame,m.dark,k.slots(ff+.016,fb-.014,5,-.001,.0105),k.slots(ff+.016,fb-.014,5,-.001,.0105),.0024);
 k.trim(k.P([[ff+.001,fbt+.006],[ff+.02,fbt+.002],[ff+.013,fbt-.009],[ff+.004,fbt-.009]],.018,m.frame));
 k.barrel([[ff+.02,.0105],[ff-.018,.0105],[ff-.018,.0088],[s.end,.0088]],s.bore,m.dark);
 const end=k.hider(s.end,s.r*.94,s.bore);
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.frame,.0115);
 k.boxMagazine(rbt,mz,{length:.14,width:.0225,depth:.036,curve:.1,style:'polymer'},m.dark,m.frame);
 // Side-folding stock: a hinge block and one slim skeleton arm.
 k.plate(k.rect(rb-.004,rb+.012,-.02,.024,.003),.03,m.dark);k.pin(.0042,.034,0,.002,rb+.009,m.pin);
 k.plateStock({points:[[rb+.01,.021],[rb+.15,.019],[rb+.158,.016],[rb+.158,-.066],[rb+.145,-.066],[rb+.118,-.03],[rb+.01,-.016]],
  holes:[[[rb+.026,.0095],[rb+.143,.0075],[rb+.143,-.044],[rb+.126,-.02],[rb+.026,-.0055]]],width:.0165,pad:[rb+.157,rb+.168,.02,-.069],padWidth:.026},m.frame);
 k.ironSights(s.line,rb-.034,s.base,ff+.024,s.base);k.sling(-.006,rb+.004);
 return {muzzle:[0,s.bore,end],travel:HANDLE_TRAVEL};
}
/** Integrally suppressed roller-locked 9 mm: pressed receiver, cocking tube over a ribbed sleeve, curved magazine. */
function spectre(b:Build):LongResult{
 const {k,s,m,o}=b,[rf,rb,rt,rbt]=s.receiver,[ff,fb,ft,fbt]=s.foreEnd,g=s.grip,mz=g-.125,can=-.44;
 // Pressed upper: a round-topped tube with the stiffening flutes of a stamped shell.
 k.cover(.0385,-.008,.018,rt,rf,rb-.006,m.metal,.0012).name='receiver';
 for(const x of [-1,1]){k.trim(k.P([[rf+.01,.0055],[rb-.03,.0055],[rb-.024,.0085],[rb-.03,.0115],[rf+.01,.0115]],.0016,m.metal,x*.0194));
  k.trim(k.box(.0008,.0011,rb-rf-.03,x*.0194,-.0025,(rf+rb)/2,m.dark));}
 k.cover(.036,-.008,.016,rt-.002,rb-.007,rb,m.dark,.001);
 // Cocking tube above the sleeve, with its handle on the left.
 const cy=.0315;k.lathe([[rf+.004,0],[rf+.004,.0092],[ff+.012,.0092],[ff+.009,.0078],[ff+.009,0]],cy,m.metal,undefined,0,18);
 k.trim(k.P(k.rect(ff+.022,fb-.002,cy-.0022,cy+.0022,.002),.0008,m.dark,-.0091));
 k.plate([[ff+.03,cy-.004],[ff+.05,cy-.004],[ff+.052,cy+.004],[ff+.032,cy+.004]],.016,m.dark,o.action,-.0145,[],.0018);
 // Lower group: moulded trigger housing and a pressed magazine well.
 k.shell([[mz+.024,-.006],[rb-.004,-.006],[rb-.004,-.024],[rb-.022,rbt],[mz+.024,rbt]],.0345,m.frame,m.dark);
 k.shell([[rf+.004,-.006],[mz+.026,-.006],[mz+.026,-.05],[mz-.0235,-.056],[mz-.028,-.03],[rf+.004,-.022]],.033,m.metal,m.dark);
 k.trim(k.P([[mz+.026,-.041],[mz+.034,-.041],[mz+.031,-.057],[mz+.026,-.057]],.013,m.dark));
 k.trim(k.P(k.rect(-.066,-.016,.0125,.0255,.0025),.0008,m.dark,.0191));k.trim(k.P(k.rect(-.062,-.03,.014,.024,.0025),.0012,m.bright,.0192));
 k.selector(.0172,-.02,g-.004);k.pins(.0172,[[-.012,rb-.016,.0034],[-.012,mz+.032,.003],[-.03,g+.002,.002]]);
 // Fat moulded handguard, ribbed top and bottom, gripped around the sleeve.
 const hg:Station[]=[[ff,ft-.003,fbt+.002,.0205],[ff+.006,ft,fbt,.0225],[ff+.055,ft-.0005,fbt-.0006,.0232],[fb-.012,ft,fbt,.0225],[fb,ft-.002,fbt+.003,.0205]];
 k.hull(hg,2.9,m.frame);for(let i=0;i<6;i++){const z=ff+.02+i*.0135;for(const x of [-1,1])k.trim(k.P([[z,-.009],[z+.006,-.009],[z+.008,.011],[z+.002,.011]],.0014,m.frame,x*.0229,undefined,[],
  .0004));}
 // Suppressor sleeve: long and plain, with grooves near the cap and a knurled collar.
 const keys:Point[]=[[ff+.01,0],[ff+.01,.0205],[ff-.008,.0205],[ff-.009,.0192]];
 for(let i=0;i<8;i++){const z=ff-.03-i*.0075;keys.push([z,.0192],[z-.0007,.0182],[z-.0021,.0182],[z-.0028,.0192]);}
 keys.push([can+.022,.0192],[can+.0212,.0185],[can+.0198,.0185],[can+.019,.0192],[can+.003,.0192],[can,.0172],[can,.0072],[can+.006,.0066],[can+.006,0]);
 const sleeve=k.lathe(keys,s.bore,m.metal,undefined,0,28);sleeve.name='barrel';
 for(let i=0;i<4;i++){const a=(i+.5)/4*Math.PI*2;k.trim(k.box(.0024,.0012,.0008,Math.cos(a)*.0125,s.bore+Math.sin(a)*.0125,can-.0002,m.dark)).rotation.z=a;}
 // Low claw mount and reflex sight.
 k.bar(k.section(.026,rt-.004,rt+.0035,.002),-.054,.012,m.dark,undefined,.0008);k.rail(-.052,.01,rt+.003,m.dark,undefined,.006);
 for(const x of [-1,1])for(const z of [-.044,.002])k.trim(k.P([[z-.006,rt-.012],[z+.006,rt-.012],[z+.005,rt+.002],[z-.005,rt+.002]],.0022,m.dark,x*.0168));
 k.reflex(s.line,-.022,s.base);
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.frame,.0115,true);
 k.boxMagazine(rbt,mz,{length:.15,width:.0225,depth:.034,curve:.52,style:'steel'},m.dark,m.dark);
 // Retractable stock: two flat rails into a curved butt.
 for(const x of [-1,1])k.plate([[rb-.05,.0045],[rb+.15,.0045],[rb+.156,.0005],[rb+.15,-.0035],[rb-.05,-.0035]],.0036,m.metal,undefined,x*.0195,[],.0009);
 k.plate([[rb-.004,-.012],[rb+.01,-.012],[rb+.012,.024],[rb-.004,.028]],.037,m.dark,undefined,0,[],.002);
 k.plateStock({points:[[rb+.142,.018],[rb+.156,.02],[rb+.162,.012],[rb+.161,-.05],[rb+.166,-.07],[rb+.152,-.07],[rb+.142,-.046]],width:.0405,pad:[rb+.16,rb+.168,.019,-.07],padWidth:.034},m.frame);
 k.trim(k.box(.0424,.004,.004,0,-.02,rb+.15,m.dark));k.sling(-.012,rb+.004);
 return {muzzle:[0,s.bore,can],travel:HANDLE_TRAVEL};
}
/** Pump-action 12 gauge: machined steel receiver, ventilated rib, tube magazine, oiled walnut. */
function bucky(b:Build):LongResult{
 const {k,s,m,o}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt]=s.foreEnd,g=s.grip,by=s.bore,ty=(ft+fbt)/2;
 const body:Point[]=[[rf,rt-.008],[rf+.006,rt-.0015],[rf+.03,rt],[rb-.05,rt],...bend([[rb-.05,rt],[rb-.022,rt-.0035],[rb-.004,rt-.0125]]),[rb,rt-.02],[rb,-.014],[rb-.012,-.026],[g+.03,rbt],
  [rf+.004,rbt],[rf,rbt+.004]];
 const port:Point[]=[[-.062,.004],[.004,.004],[.004,.0195],[-.056,.0195],[-.062,.0135]];
 k.shell(body,rw,m.metal,m.dark,[port],[],.0034,.0028).name='receiver';
 k.trim(k.P(k.rect(-.056,-.004,.0055,.018,.003),.0016,m.bright,rw/2-.0028));k.trim(k.box(.001,.0026,.022,rw/2-.0018,.0155,-.014,m.dark));
 // Engraved border and a scroll on the left panel, serrated top, trigger plate and shell lifter.
 for(const x of [-1,1])k.rod([[x*rw/2,-.024,rf+.01],[x*rw/2,.021,rf+.01],[x*rw/2,.0225,rf+.02],[x*rw/2,.0225,rb-.062],[x*rw/2,.006,rb-.022],[x*rw/2,-.014,rb-.022]],.00036,m.bright);
 k.rod(Array.from({length:16},(_,i)=>{const a=i/15*Math.PI*4.4,q=.0125*(1-i/17);return [-rw/2-.0001,-.001+Math.sin(a)*q*.8,-.028+Math.cos(a)*q*1.7] as [number,number,number];}),.0004,m.bright);
 for(let i=0;i<9;i++)k.trim(k.box(.011,.0007,.0011,0,rt+.0001,rf+.026+i*.0085,m.dark));
 k.plate([[rf+.012,rbt+.002],[g+.026,rbt+.002],[g+.022,rbt-.0035],[g-.09,rbt-.0035],[g-.094,rbt-.0012],[rf+.012,rbt-.0012]],.0215,m.dark,undefined,0,[],.0012);
 k.pins(rw/2,[[-.022,g-.066,.0026],[-.022,g+.002,.0026]]);k.pin(.0042,.0135,.0082,rbt-.007,g-.002,m.pin);
 // Barrel with its ring, vented rib and beads; tube magazine and cap.
 k.barrel([[rf+.03,.0142],[rf-.03,.0138],[rf-.09,.0125],[s.end+.05,.0116],[s.end,.0114]],by,m.metal);
 const ribTop=by+.0182,holes=Array.from({length:12},(_,i)=>{const z=s.end+.022+i*.0385;return k.rect(z,z+.03,by+.0122,ribTop-.0022,.0015);}).filter(h=>h[1][0]<rf-.004);
 k.plate([[s.end+.004,by+.0095],[rf+.02,by+.0095],[rf+.02,ribTop],[s.end+.004,ribTop]],.0062,m.metal,undefined,0,holes,.0004);
 for(let i=0;i<(k.hd?120:30);i++){const n=k.hd?120:30;k.trim(k.box(.0054,.0004,.0009,0,ribTop+.0001,s.end+.02+(rf-s.end-.03)*i/n,m.dark));}
 k.lathe([[rf+.004,0],[rf+.004,.0118],[s.end+.075,.0118],[s.end+.075,.0134],[s.end+.071,.014],[s.end+.05,.014],[s.end+.044,.0115],[s.end+.043,0]],ty,m.metal,undefined,0,22);
 for(let i=0;i<(k.hd?36:14);i++){const n=k.hd?36:14,a=i/n*Math.PI*2;k.trim(k.box(.0011,.0014,.016,Math.cos(a)*.0139,ty+Math.sin(a)*.0139,s.end+.061,m.dark)).rotation.z=a;}
 k.bar([[-.0075,ty+.008],[.0075,ty+.008],[.0052,by-.009],[-.0052,by-.009]],s.end+.078,s.end+.094,m.metal,undefined,.0008);k.trim(k.ring(.0128,.0017,0,by,s.end+.086,m.metal));
 // Pump: turned walnut with deep grooves, open to the barrel above.
 const fore:Station[]=[[ff,ft-.006,fbt+.008,.0185],[ff+.012,ft-.001,fbt+.001,.0225],[ff+.05,ft,fbt,.0242],[(ff+fb)/2,ft,fbt,.0246],[fb-.03,ft-.001,fbt+.001,.0232],
  [fb-.004,ft-.004,fbt+.005,.0205],[fb,ft-.006,fbt+.007,.019]];
 k.hull(fore,2.7,m.frame,o.action).name='pump';
 for(let i=0;i<8;i++){const y=fbt+.012+i*.0044;for(const x of [-1,1])k.trim(k.box(.0012,.0015,fb-ff-.062,x*(.0243-.0011*Math.abs(i-4)**1.35*.35),y,(ff+fb)/2+.004,m.panel,o.action));}
 for(const x of [-1,1])k.box(.0018,.007,.075,x*.0128,ty+.004,fb+.024,m.bright,o.action);
 // Stock: slim comb with a drop, carved into the pistol grip.
 const butt:Station[]=[[rb-.008,rt-.0155,-.026,.0165],[rb+.014,rt-.0185,-.0275,.0158],[rb+.045,rt-.018,-.032,.0165],[rb+.085,rt-.0165,-.046,.0178],[rb+.125,rt-.0185,-.062,.0186],
  [rb+.155,rt-.021,-.074,.019]];
 k.hull(butt,2.7,m.frame).name='stock';k.buttPad(rb+.154,rb+.17,rt-.0205,-.0745,.019);k.trim(k.hull([[rb+.151,rt-.0202,-.0735,.0193],[rb+.1545,rt-.0205,-.0745,.0194]],2.7,m.accent));
 k.pistolGrip(g,rbt+.004,m.frame,'wood',m.panel);k.triggerGuard(g,rbt,m.metal,.0105,true);k.sling(-.064,rb+.13);
 o.magazine.position.set(0,rbt,-.045);k.plate([[-.036,.001],[.03,.001],[.03,-.0032],[-.036,-.0032]],.0165,m.bright,o.magazine,0,[],.0009);
 // Low ghost ring on the receiver and a gold bead on a ramp.
 k.ironSights(s.line,rb-.066,s.base,s.end+.03,ribTop);
 return {muzzle:[0,by,device(b,s.end,.0116)],travel:HANDLE_TRAVEL,hand:{hand:1,travel:HANDLE_TRAVEL}};
}
/** Screw-in choke with a knurled lip. */
export function device({k,s,m}:Build,z:number,r:number){k.lathe([[z+.004,0],[z+.004,r*1.02],[z-.012,r*1.02],[z-.013,r*1.09],[z-.024,r*1.09],[z-.025,r*.9],[z-.02,r*.84],[z-.02,0]],s.bore,m.dark,
 undefined,0,22);
 for(let i=0;i<(k.hd?40:12);i++){const a=i/(k.hd?40:12)*Math.PI*2;k.trim(k.box(.0009,.0012,.008,Math.cos(a)*r*1.09,s.bore+Math.sin(a)*r*1.09,z-.0185,m.pin)).rotation.z=a;}return z-.025;}
/** Pressed dust cover with cross ribs, over a stamped receiver. */
export function dustCover({k,m}:Build,front:number,back:number,low:number,top:number,w:number,ribs:number){
 k.cover(w,low,top-.013,top,front,back,m.metal,.0012);
 for(let i=0;i<ribs;i++){const z=front+.022+i*(back-front-.04)/ribs;k.trim(k.cover(w+.0016,top-.016,top-.0128,top+.0009,z,z+.0055,m.metal,.0008));}
}
/** Drum-fed automatic 12 gauge on a stamped receiver, with a vented polymer fore-end and a heavy brake. */
function judge(b:Build):LongResult{
 const {k,s,m}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt,fw]=s.foreEnd,g=s.grip,by=s.bore,h=rw/2;
 k.shell([[rf,.022],[rf+.01,.026],[rb-.004,.026],[rb,.018],[rb,rbt+.012],[rb-.014,rbt],[g-.092,rbt],[g-.1,rbt+.004],[rf+.004,rbt+.004],[rf,rbt+.01]],rw,m.metal,m.dark,
  [[[-.078,.006],[.004,.006],[.004,.021],[-.072,.021],[-.078,.016]]],[k.rect(rf+.012,rf+.112,.0125,.0185,.0028)]).name='receiver';
 k.trim(k.P(k.rect(-.07,-.008,.0075,.0195,.003),.0014,m.bright,h-.0018));
 dustCover(b,rf+.02,rb-.004,.018,rt,rw-.006,4);k.rail(rf+.004,rb-.014,rt,m.dark);
 k.bar(k.section(.036,.014,rt,.006),rf-.004,rf+.024,m.dark,undefined,.0012);
 chargingHandle(b,h-.002,.0155,rf+.028,.017);
 // Rivets of the trunnions, the magazine well dimple and a long selector on the right.
 k.pins(h,[[.0005,rf+.012,.0028],[-.022,rf+.012,.0028],[-.03,rf+.028,.0024],[.008,rb-.012,.0028],[-.02,rb-.014,.0028],[-.034,g-.01,.0026],[-.034,g-.064,.0024]]);
 k.selector(h,-.026,g+.002);k.trim(k.P([[g-.074,-.005],[g+.006,-.0095],[g+.0105,-.004],[g+.004,.0012],[g-.074,0]],.0018,m.pin,h+.0006));
 for(const x of [-1,1])k.trim(k.P([[g-.158,-.036],[g-.092,-.036],[g-.1,-.012],[g-.15,-.012]],.0016,m.metal,x*h));
 // Fore-end: moulded shell with angled vents over a heat shield, rail strip under the nose.
 const vents=(n:number):Point[][]=>Array.from({length:n},(_,i)=>{const z=ff+.02+i*.0275;return [[z,-.0065],[z+.0145,-.0065],[z+.021,.0125],[z+.0065,.0125]] as Point[];});
 k.shell([[ff,ft-.009],[ff+.009,ft],[fb,ft],[fb,fbt+.002],[ff+.02,fbt],[ff,fbt+.011]],fw,m.frame,m.dark,vents(5),vents(5),.003,.003);
 k.bar(k.section(.036,ft-.004,rt+.001,.006),ff+.012,fb+.004,m.frame,undefined,.0014);k.rail(ff+.014,fb-.002,rt,m.dark);
 for(let i=0;i<9;i++)for(const x of [-1,1])k.trim(k.box(.0012,.0085,.0022,x*fw/2,fbt+.0085,ff+.028+i*.0125,m.frame));
 // Barrel, gas block, piston tube and front lug.
 k.barrel([[fb,.0148],[ff+.02,.0148],[ff-.004,.0138],[s.end,.0132]],by,m.dark);
 k.plate([[ff-.034,by-.012],[ff-.006,by-.012],[ff-.002,by+.02],[ff-.008,by+.0275],[ff-.026,by+.0275],[ff-.034,by+.014]],.026,m.dark,undefined,0,[],.0022);
 k.lathe([[ff+.02,0],[ff+.02,.0082],[ff-.036,.0082],[ff-.0375,.0066],[ff-.044,.0066],[ff-.044,0]],by+.0185,m.metal,undefined,0,16);k.pins(.013,[[by-.004,ff-.014,.0022],[by-.004,ff-.027,.0022]]);
 const end=k.brake(s.end,.0145,by,4,.92);
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.metal,.0105);
 k.drum(rbt,g-.125,.0475,.05,m.dark);
 // Folding skeleton stock on a hinge.
 k.plate(k.rect(rb-.003,rb+.012,-.03,.024,.003),.032,m.dark);k.pin(.0045,.036,0,-.004,rb+.008,m.pin);
 k.plateStock({points:[[rb+.01,.022],[rb+.06,.0235],[rb+.15,.021],[rb+.158,.018],[rb+.158,-.066],[rb+.142,-.068],[rb+.11,-.038],[rb+.01,-.026]],
  holes:[[[rb+.03,.007],[rb+.142,.0055],[rb+.142,-.046],[rb+.118,-.0225],[rb+.03,-.012]]],width:.0225,pad:[rb+.157,rb+.171,.022,-.07],padWidth:.032},m.frame);
 k.ironSights(s.line,rb-.034,s.base,ff+.026,s.base);
 return {muzzle:[0,by,end],travel:HANDLE_TRAVEL};
}
/** Compact 5.56 battle carbine in flat dark earth: one-piece railed upper, moulded lower, folding cheek-piece stock. */
function bulldog(b:Build):LongResult{
 const {k,s,m}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt,fw]=s.foreEnd,g=s.grip,by=s.bore,mz=g-.125,h=rw/2;
 // Monolithic extruded upper from the stock hinge to the gas block.
 const upper=k.shell([[ff,ft-.02],[ff+.004,rt-.002],[ff+.01,rt],[rb-.006,rt],[rb,rt-.008],[rb,-.002],[fb+.002,-.002],[fb+.002,.002],[ff,.002]],rw,m.metal,m.dark,
  [k.rect(-.074,-.012,.0065,.0225,.0025),k.rect(-.004,.066,.0135,.0185,.0022),...k.slots(ff+.016,fb-.004,5,.0135,.0225,.012)],
  [k.rect(rf+.012,rf+.122,.0135,.0195,.0025),...k.slots(ff+.016,fb-.004,5,.0135,.0225,.012)],.0028,.0028);upper.name='receiver';
 k.trim(k.P(k.rect(-.07,-.024,.0085,.0205,.003),.0014,m.bright,h-.0018));k.trim(k.P([[-.008,.0055],[.002,.0055],[.002,.022],[-.004,.0215]],.0042,m.metal,h+.0012));
 for(const x of [-1,1]){k.trim(k.box(.0014,.0018,rb-ff-.02,x*h,.0288,(ff+rb)/2,m.metal));k.trim(k.box(.0008,.0011,rb-rf-.012,x*h,.0012,(rf+rb)/2,m.dark));}
 k.rail(ff+.004,rb-.01,rt,m.dark);chargingHandle(b,h-.002,.0165,rf+.036,.018);
 // Moulded lower with a flared well and bolt catch fence.
 k.shell([[rf+.012,-.001],[rb-.004,-.001],[rb-.004,-.017],[g+.054,-.0245],[g+.037,rbt],[mz+.04,rbt],[mz+.0375,-.062],[mz+.034,-.0655],[mz-.036,-.0655],[mz-.0395,-.062],[mz-.0365,-.03],
  [rf+.012,-.022]],
  .0385,m.frame,m.dark);
 for(const x of [-1,1]){for(let i=0;i<5;i++)k.trim(k.P([[mz-.028+i*.011,-.056],[mz-.0225+i*.011,-.056],[mz-.0185+i*.011,-.034],[mz-.024+i*.011,-.034]],.0014,m.frame,x*.0193,undefined,[],.0004));
  k.trim(k.P([[mz-.0395,-.0655],[mz+.0375,-.0655],[mz+.0365,-.06],[mz-.0385,-.06]],.0026,m.frame,x*.0195));}
 k.selector(.0193,-.019,g-.002);k.pins(.0193,[[-.01,rf+.024,.0036],[-.01,rb-.018,.0036],[-.03,g-.03,.0022],[-.014,g-.022,.0022]]);
 k.trim(k.P([[g-.074,-.022],[g-.06,-.022],[g-.058,-.007],[g-.072,-.004]],.0026,m.pin,-.0202));k.pin(.0052,.0026,.0198,-.024,g-.071,m.pin,undefined,18);
 // Lower handguard with side and bottom rail covers.
 k.shell([[ff+.004,.003],[fb+.014,.003],[fb+.014,fbt+.003],[ff+.018,fbt],[ff+.004,fbt+.01]],fw-.004,m.metal,m.dark,k.slots(ff+.018,fb-.004,5,-.0165,-.0075,.012),
  k.slots(ff+.018,fb-.004,5,-.0165,-.0075,.012),.0028,.003);
 // Stepped barrel, gas block with a regulator, birdcage.
 k.barrel([[fb,.0115],[ff-.03,.0115],[ff-.031,.0098],[ff-.08,.0098],[ff-.081,.0088],[s.end,.0088]],by,m.dark);
 k.plate([[ff-.04,by-.0125],[ff-.006,by-.0125],[ff+.002,by-.008],[ff+.002,by+.0245],[ff-.02,by+.026],[ff-.034,by+.021],[ff-.04,by+.013]],.0235,m.dark,undefined,0,[],.002);
 k.lathe([[ff-.03,0],[ff-.03,.0068],[ff-.05,.0068],[ff-.05,.0082],[ff-.057,.0082],[ff-.057,0]],by+.0165,m.pin,undefined,0,14);k.pins(.0118,[[by-.006,ff-.014,.0021],[by-.006,ff-.028,.0021]]);
 const end=k.hider(s.end,.0092,by);
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.frame,.0115);
 k.boxMagazine(rbt,mz,{length:.15,width:.0255,depth:.062,curve:.22,style:'steel'},m.dark,m.dark);
 // Folding stock: hinge, sloped body with a cheek rest and a lightening cut.
 k.plate(k.rect(rb-.004,rb+.011,-.02,.032,.004),.034,m.dark);k.pin(.0045,.039,0,.004,rb+.007,m.pin);
 k.plateStock({points:[[rb+.009,.026],[rb+.05,.0275],[rb+.15,.0245],[rb+.158,.0215],[rb+.159,-.064],[rb+.14,-.066],[rb+.108,-.042],[rb+.07,-.03],[rb+.009,-.022]],
  holes:[[[rb+.088,-.004],[rb+.142,-.006],[rb+.142,-.05],[rb+.118,-.034],[rb+.088,-.0225]]],width:.026,pad:[rb+.158,rb+.172,.0225,-.068],padWidth:.033},m.frame,.0045);
 k.hull([[rb+.04,.0275,.012,.0145],[rb+.052,.0318,.011,.0158],[rb+.128,.0298,.009,.0158],[rb+.14,.0255,.01,.0145]],3.4,m.frame);
 for(const x of [-1,1]){k.trim(k.box(.0008,.0012,.088,x*.0158,.0135,rb+.09,m.dark));k.trim(k.screw(.0028,x*.0133,-.01,rb+.028,m.pin,m.dark));}
 k.ironSights(s.line,rb-.034,s.base,ff+.022,s.base);k.sling(-.0655,rb+.148);
 return {muzzle:[0,by,end],travel:HANDLE_TRAVEL};
}
/** 7.62 semi-automatic marksman rifle: milled AR-pattern receivers, long free-float handguard, adjustable stock. */
function guardian(b:Build):LongResult{
 const {k,s,m,o}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt,fw]=s.foreEnd,g=s.grip,by=s.bore,mz=g-.125,h=rw/2;
 k.shell([[rf,.004],[rf,rt-.004],[rf+.004,rt],[rb-.004,rt],[rb,rt-.004],[rb,.012],[rb-.008,.002],[rf+.01,.002]],rw-.004,m.metal,m.dark,[k.rect(-.08,-.008,.0075,.0225,.0025)],[],.0028,
  .0024).name='receiver';
 k.trim(k.P(k.rect(-.076,-.018,.0095,.0205,.003),.0014,m.bright,h-.004));
 // Dust cover hanging open under the port, case deflector, forward assist.
 k.trim(k.P(k.rect(-.079,-.009,-.0015,.0068,.001),.0014,m.metal,h-.0005));k.trim(k.P([[-.004,.004],[.012,.004],[.008,.024],[-.004,.0225]],.0055,m.metal,h));
 const assist=k.lathe([[.046,0],[.046,.0062],[.041,.0062],[.041,.005],[.016,.005],[.016,0]],.0155,m.metal,undefined,h+.0005,16);k.trim(assist);
 k.rail(ff+.004,rb-.008,rt,m.metal);
 // Lower: magazine well with a bevelled mouth, bolt catch, pins, selector.
 k.shell([[rf+.002,.003],[rb-.002,.003],[rb,-.004],[rb-.002,-.026],[rb-.014,-.036],[g+.046,rbt],[mz+.042,rbt],[mz+.0395,-.0635],[mz-.039,-.0665],[mz-.0415,-.034],[rf+.002,-.02]],.0405,m.metal,
  m.dark);
 for(const x of [-1,1]){k.trim(k.P([[mz-.033,-.0615],[mz+.034,-.059],[mz+.034,-.0325],[mz-.033,-.0305]],.0018,m.metal,x*.0202));
  k.trim(k.box(.0006,.0009,rb-rf-.01,x*(h-.0018),.0028,(rf+rb)/2,m.dark));}
 k.selector(.0204,-.012,g+.012);k.pins(.0204,[[-.008,rf+.014,.0038],[-.012,rb-.018,.0038],[-.028,g-.018,.0022],[-.014,g-.034,.0022]]);
 k.trim(k.P([[g-.074,-.026],[g-.064,-.026],[g-.0615,-.008],[g-.066,-.001],[g-.076,-.006]],.0028,m.pin,-.0212));k.pin(.0056,.0026,.0208,-.021,g-.066,m.pin,undefined,18);
 // Charging handle rides the moving group.
 k.plate([[rb-.03,.0275],[rb+.006,.0275],[rb+.006,.0345],[rb-.03,.0345]],.0165,m.metal,o.action,0,[],.0008);
  k.plate([[rb-.0055,.0265],[rb+.0055,.0265],[rb+.0075,.031],[rb+.0055,.0355],[rb-.0055,.0355]],.05,m.metal,o.action,0,[],.0022);
 for(const x of [-1,1])for(let i=0;i<3;i++)k.trim(k.box(.0012,.0078,.0136,x*(.0195+i*.0024),.031,rb+.0002,m.dark,o.action));
 // Free-float handguard: chamfered tube with two rows of slots on each side.
 const rows=[...k.slots(ff+.016,fb-.014,7,.006,.0135,.009)],lowRows=k.slots(ff+.016,fb-.014,7,-.014,-.0065,.009);
 k.shell([[ff,ft-.004],[ff+.005,ft],[fb,ft],[fb,fbt],[ff+.012,fbt],[ff,fbt+.007]],fw,m.metal,m.dark,[...rows,...lowRows],[...rows,...lowRows],.0026,.0026);
 k.bar(k.section(.031,ft-.004,rt+.001,.007),ff+.004,fb+.001,m.metal,undefined,.0012);k.lathe([[fb+.004,0],[fb+.004,.0238],[fb-.004,.0238],[fb-.004,0]],.0025,m.dark,undefined,0,8);
 for(const x of [-1,1])k.trim(k.screw(.0024,x*(fw/2+.0002),-.0002,fb-.008,m.pin,m.dark));
 // Heavy fluted barrel, low gas block and a three-port brake.
 k.barrel([[fb,.0128],[ff-.004,.0128],[ff-.03,.0112],[ff-.031,.0102],[s.end+.02,.0098],[s.end,.0092]],by,m.dark);
 for(let i=0;i<6;i++){const a=(i+.5)/6*Math.PI*2;k.trim(k.box(.0012,.003,.13,Math.cos(a)*.01,by+Math.sin(a)*.01,ff-.112,m.pin)).rotation.z=a;}
 const end=k.brake(s.end,.0102,by,3);
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.metal,.0105);
 k.boxMagazine(rbt,mz,{length:.105,width:.0265,depth:.071,curve:.06,style:'polymer'},m.dark,m.dark);
 // Buffer tube and precision stock: raised cheek rest, thumbwheels, hook under the toe.
 k.lathe([[rb+.12,0],[rb+.12,.0142],[rb+.006,.0142],[rb+.006,.0172],[rb-.003,.0172],[rb-.003,0]],.006,m.dark,undefined,0,20);
 k.plateStock({points:[[rb+.042,.0215],[rb+.15,.0195],[rb+.157,.0165],[rb+.157,-.066],[rb+.138,-.067],[rb+.13,-.046],[rb+.096,-.031],[rb+.052,-.018],[rb+.042,-.012]],
  holes:[[[rb+.086,-.0135],[rb+.143,-.0155],[rb+.143,-.044],[rb+.133,-.036],[rb+.1,-.0225],[rb+.086,-.019]]],width:.029,pad:[rb+.16,rb+.173,.021,-.069],padWidth:.034},m.frame,.0045);
 k.hull([[rb+.052,.022,.011,.0142],[rb+.06,.0278,.01,.0155],[rb+.13,.0268,.009,.0155],[rb+.138,.022,.01,.0142]],3.2,m.frame);
 k.box(.02,.058,.005,0,-.024,rb+.1585,m.dark);for(const y of [-.004,-.042])k.lathe([[rb+.161,0],[rb+.161,.0075],[rb+.156,.0075],[rb+.156,0]],y,m.pin,undefined,0,14);
 for(const x of [-1,1])k.pin(.0068,.0026,x*.0152,-.006,rb+.07,m.pin,undefined,18);
 k.ironSights(s.line,rb-.034,s.base,ff+.022,s.base);k.sling(fbt+.001,ff+.03);
 return {muzzle:[0,by,end],travel:HANDLE_TRAVEL};
}
/** Full-power battle rifle of the wood-and-steel era: milled receiver, gas tube over the barrel, tilting-bolt profile. */
function warden(b:Build):LongResult{
 const {k,s,m}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt]=s.foreEnd,g=s.grip,by=s.bore,mz=g-.125,h=rw/2;
 // Milled receiver with a magazine cut and lightening panels, and the sheet cover sliding over it.
 k.shell([[rf,.026],[rf+.004,.03],[rb-.045,.03],[rb-.004,.022],[rb,.014],[rb,-.012],[rf+.006,-.012],[rf,-.006]],rw,m.metal,m.dark,[k.rect(-.072,-.002,.004,.0205,.003)],
  [k.rect(rf+.012,rf+.118,.0185,.0245,.0026)],.003,.0022).name='receiver';
 k.trim(k.P(k.rect(-.066,-.012,.0055,.019,.003),.0014,m.bright,h-.0022));
 k.cover(rw-.006,.022,rt-.011,rt,rf+.004,rb-.046,m.metal,.0014);k.hull([[rb-.047,rt-.0004,.016,.0205],[rb-.03,rt-.004,.014,.02],[rb-.012,rt-.013,.01,.0192],[rb-.002,rt-.022,.006,.018]],3.4,
  m.metal);
 k.shell([[rf+.012,-.011],[rb-.002,-.011],[rb,-.018],[g+.056,-.0265],[g+.039,rbt],[mz+.041,rbt],[mz+.039,-.056],[mz-.0385,-.056],[mz-.041,-.03],[rf+.012,-.024]],rw-.0045,m.metal,m.dark);
 for(const x of [-1,1]){k.trim(k.P([[mz-.029,-.05],[mz+.03,-.05],[mz+.03,-.03],[mz-.029,-.026]],.0014,m.metal,x*(h-.002)));
  k.trim(k.box(.0006,.001,rb-rf-.02,x*(h-.0004),-.0115,(rf+rb)/2+.004,m.dark));}
 chargingHandle(b,h-.002,.0215,rf+.03,.019);k.selector(h-.0022,-.022,g+.004);
 k.pins(h-.001,[[-.018,rf+.022,.0046],[-.02,rb-.014,.0032],[-.036,g-.03,.0022],[.0035,rb-.012,.0024]]);k.trim(k.P([[mz+.042,-.045],[mz+.05,-.045],[mz+.0475,-.0605],[mz+.042,-.0605]],.013,m.pin));
 // Handguard: slim shellacked wood with vents, steel ferrules at both ends.
 const hg:Station[]=[[ff,ft-.005,fbt+.007,.0192],[ff+.008,ft-.002,fbt+.003,.0212],[ff+.06,ft-.001,fbt+.001,.0232],[fb-.06,ft,fbt,.0242],[fb-.008,ft,fbt+.001,.0236],[fb,ft,fbt+.002,.0232]];
 k.hull(hg,2.9,m.frame);for(const [z,w] of [[ff+.001,.0205],[fb-.003,.0243]] as const)k.trim(k.hull([[z-.0045,ft+.0008,fbt+.001,w],[z+.0045,ft+.0008,fbt+.0004,w]],2.9,m.metal));
 for(const x of [-1,1])for(let i=0;i<4;i++){const z=ff+.034+i*.036;k.trim(k.P(k.rect(z,z+.024,.0065,.0122,.0027),.0012,m.dark,x*(.0222+i*.0003)));}
 // Gas tube and plug above the barrel, front sight tower with ears, bayonet lug.
 const gy=.0355;k.lathe([[rf+.01,0],[rf+.01,.0086],[ff-.02,.0086],[ff-.02,0]],gy,m.metal,undefined,0,18);
 k.plate([[ff-.05,by-.012],[ff-.02,by-.012],[ff-.014,by+.008],[ff-.014,gy+.0095],[ff-.044,gy+.0095],[ff-.052,gy+.004]],.0212,m.metal,undefined,0,[],.0022);
 k.lathe([[ff-.045,0],[ff-.045,.0072],[ff-.066,.0072],[ff-.0675,.0056],[ff-.07,.0056],[ff-.07,0]],gy,m.dark,undefined,0,14);
 for(const x of [-1,1])k.plate([[ff-.046,gy+.006],[ff-.024,gy+.006],[ff-.027,gy+.022],[ff-.032,gy+.0265],[ff-.039,gy+.0265],[ff-.043,gy+.022]],.0026,m.metal,undefined,x*.0088,[],.0006);
 k.plate([[ff-.037,gy+.008],[ff-.033,gy+.008],[ff-.0342,gy+.0215],[ff-.0358,gy+.0215]],.0024,m.dark);
 k.barrel([[fb,.0118],[ff-.052,.0106],[ff-.053,.0096],[s.end,.0092]],by,m.dark);
 // Long slotted compensator.
 const R=.0132,end=s.end-.054;k.lathe([[s.end+.004,0],[s.end+.004,R],[s.end-.006,R],[s.end-.0065,R*.9],[s.end-.0085,R*.9],[s.end-.009,R],[end+.004,R],[end,R*.9],[end,.0075],[end+.012,.007],
  [end+.012,0]],by,m.dark,undefined,0,22);
 for(const a of [.35,.5,.65,1,0])for(const z of [s.end-.021,s.end-.036]){const q=k.trim(k.box(.0012,.0038,.0095,Math.cos(a*Math.PI)*(R-.0004),by+Math.sin(a*Math.PI)*(R-.0004),z,m.pin));
  q.rotation.z=a*Math.PI;}
 // Optic on a rail cut into the cover.
 k.rail(-.062,.026,rt-.001,m.dark,undefined,.008);k.reflex(s.line,-.03,s.base);
 k.pistolGrip(g,rbt,m.frame,'wood',m.panel);k.triggerGuard(g,rbt,m.metal,.0105,true);
 k.boxMagazine(rbt,mz,{length:.12,width:.0268,depth:.07,curve:.2,style:'steel'},m.dark,m.dark);
 woodStock(b,rb,.022,-.024,.0162,.0185,.002);k.sling(-.063,rb+.13);k.sling(fbt+.001,ff+.02);
 return {muzzle:[0,by,end],travel:HANDLE_TRAVEL};
}
/** Straight-combed wooden butt with a steel plate: slim at the wrist, deep at the toe. */
export function woodStock({k,m}:Build,rb:number,top:number,low:number,wrist:number,heel:number,drop:number){
 const st:Station[]=[[rb-.006,top-.002,low+.002,wrist],[rb+.012,top-.0045,low-.0005,wrist*.97],[rb+.04,top-.0045,low-.004,wrist],[rb+.08,top-.004,low-.0175,wrist*1.06],
  [rb+.12,top-.006-drop,low-.034,heel],[rb+.156,top-.009-drop,low-.048,heel]];
 k.hull(st,2.7,m.frame).name='stock';
 k.hull([[rb+.155,top-.0085-drop,low-.0488,heel*1.03],[rb+.1605,top-.0085-drop,low-.0488,heel*1.03],[rb+.163,top-.011-drop,low-.046,heel*.9]],3,m.metal);
 k.trim(k.hull([[rb-.004,top-.0006,low+.0006,wrist*1.06],[rb+.002,top-.0008,low+.0004,wrist*1.06]],2.9,m.metal));
 for(const x of [-1,1]){k.trim(k.screw(.0034,x*(heel*.995),low-.008,rb+.112,m.metal,m.dark));k.trim(k.pin(.0068,.0008,x*(heel*.985),low-.008,rb+.112,m.metal,undefined,18));}
}
/** Magnum hunting rifle: round action in an olive thumbhole stock, fluted heavy barrel, low scope. */
function marshal(b:Build):LongResult{
 const {k,s,m,o}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt]=s.foreEnd,g=s.grip,by=s.bore,mid=(rt+rbt)/2;
 // Round action with a flat bridge, loading port and recoil lug.
 k.lathe([[rb-.01,0],[rb-.01,.0158],[rb-.014,.0172],[rf+.012,.0172],[rf+.01,.0185],[rf+.004,.0185],[rf,.0165],[rf,0]],by,m.metal,undefined,0,26).name='receiver';
 k.cover(.0318,by,rt-.009,rt,rf+.004,rf+.052,m.metal,.0012);k.cover(.0318,by,rt-.009,rt,rb-.074,rb-.026,m.metal,.0012);
 k.trim(k.P(k.rect(rf+.056,rb-.078,by-.0015,by+.0135,.004),.0014,m.dark,.0165));k.trim(k.P(k.rect(rf+.062,rb-.084,by+.0005,by+.011,.004),.0022,m.bright,.0165));
 for(let i=0;i<3;i++)k.trim(k.box(.0024,.0007,.05,-.0168,by-.002+i*.003,rf+.05,m.pin));
 // Bolt shroud, safety, and the handle on the moving group.
 k.lathe([[rb+.016,0],[rb+.016,.0088],[rb+.01,.0128],[rb-.008,.0142],[rb-.012,.0142],[rb-.012,0]],by,m.dark,undefined,0,20);
 k.trim(k.P([[rb-.012,by+.012],[rb+.004,by+.0125],[rb+.0065,by+.018],[rb+.002,by+.019],[rb-.01,by+.0155]],.0034,m.pin,.0082));k.trim(k.pin(.0011,.0006,.0139,by+.006,rb-.0055,m.accent));
 const kx=rw/2+.034,ky=mid-.01,kz=rb-.052;
 k.lathe([[rb-.02,0],[rb-.02,.0122],[rb-.066,.0122],[rb-.066,0]],by,m.bright,o.action,0,20);
 const neck=k.mesh(new T.CylinderGeometry(.0036,.005,.034,k.hd?40:12,1),m.metal,o.action);
 {const from=new T.Vector3(.014,by-.001,kz),to=new T.Vector3(kx,ky,kz),d=to.clone().sub(from);neck.scale.y=d.length()/.034;neck.position.copy(from).add(to).multiplyScalar(.5);
  neck.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize());}
 const knob=k.ball(.0095,kx,ky,kz,m.dark,o.action);knob.name='bolt knob';
 // One-piece moulded stock: fore-end, action bed, thumbhole butt.
 const fore:Station[]=[[ff,ft-.006,fbt+.012,.0135],[ff+.008,ft-.002,fbt+.005,.0175],[ff+.05,ft,fbt+.001,.0205],[ff+.13,ft,fbt,.0216],[fb+.02,.004,rbt+.002,.0208],[.0,.002,rbt,.0205],
  [g+.03,.002,rbt,.0198],[rb-.004,.004,rbt+.004,.0172]];
 k.hull(fore,2.9,m.frame).name='fore-end';k.hullChecker(fore,2.9,[ff+.07,ff+.19],[-1.02,.18],8,m.frame);
 k.plateStock({points:[[rb-.012,.016],[rb+.03,.0195],[rb+.05,.0245],[rb+.13,.0235],[rb+.15,.017],[rb+.156,.014],[rb+.157,-.068],[rb+.142,-.07],[rb+.112,-.052],[rb+.044,-.0545],[rb+.014,-.062],
  [rb+.006,-.056],[rb+.03,-.044],[rb+.1,-.038],[rb+.118,-.018],[rb+.112,-.0025],
  [rb+.02,.001],[rb-.012,-.004]],width:.0285,pad:[rb+.156,rb+.171,.0155,-.0715],padWidth:.035},m.frame,.0045);
 for(const x of [-1,1])k.trim(k.screw(.0028,x*.0143,.008,rb+.085,m.pin,m.dark));
 k.barrel([[rf+.004,.0158],[rf-.03,.0152],[rf-.09,.0122],[s.end+.03,.0092],[s.end,.009]],by,m.metal);
 for(let i=0;i<6;i++){const a=(i+.5)/6*Math.PI*2;k.trim(k.box(.0012,.0026,.2,Math.cos(a)*.0098,by+Math.sin(a)*.0098,ff-.13,m.dark)).rotation.z=a;}
 const end=k.brake(s.end,.0096,by,3,.94);
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.metal,.0105,true);
 k.plate([[g-.15,rbt+.002],[g-.086,rbt+.002],[g-.086,rbt-.0035],[g-.15,rbt-.0035]],.024,m.metal,undefined,0,[],.0012);
  k.trim(k.screw(.0028,.0001,rbt-.0035,g-.158,m.pin,m.dark)).rotation.set(0,0,0);
 k.scope(s.line,rf-.115,rb-.012,[rf+.028,rb-.05],rt,m.dark);k.sling(fbt+.002,ff+.04);k.sling(-.07,rb+.13);
 return {muzzle:[0,by,end],travel:[0,.008,.055],hand:{hand:0,travel:[0,.008,.055],at:[kx,ky,kz],clear:[.02,0,0]}};
}
/** Side-by-side double rifle for big game: colour-hardened boxlock, engraved, chopper-lump barrels, fancy walnut. */
function outlaw(b:Build):LongResult{
 const {k,s,m}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt]=s.foreEnd,g=s.grip,by=s.bore,h=rw/2;
 const body=(n:number,mat:typeof m.metal,list:Station[])=>k.hull(list,n,mat);
 body(4.4,m.metal,[[rf+.002,rt-.004,rbt+.006,h-.002],[rf+.006,rt-.001,rbt+.002,h],[rf+.05,rt,rbt,h],[rf+.13,rt-.0015,rbt,h-.0008],[rb-.05,rt-.007,rbt+.001,h-.005],[rb-.01,rt-.016,rbt+.006,.018],
  [rb+.004,rt-.0195,rbt+.012,.0165]]).name='receiver';
 for(const x of [-1,1]){
  // Ball fences behind each barrel, sideplate line, engraving: a border, scrolls and a sunburst round the hinge pin.
  k.ball(.0142,x*.0128,by+.0075,rf+.03,m.metal);k.pin(.0062,.0016,x*(h-.0002),rbt+.016,rf+.02,m.bright,undefined,20);
  const X=x*(h+.0002);k.rod([[X,rbt+.01,rf+.034],[X,rt-.013,rf+.034],[X-x*.0002,rt-.012,rf+.09],[X-x*.0014,rt-.0185,rb-.066],[X-x*.0014,rbt+.018,rb-.062],[X-x*.0004,rbt+.009,rf+.1],
   [X,rbt+.01,rf+.036]],.0004,m.brass);
  // Scrollwork cut in relief: tight spirals that run into each other and fill the panel.
  for(let row=0;row<3;row++)for(let i=0;i<8;i+=k.hd?1:3){const r=.0064-row*.0004,cz=rf+.046+i*.0125+(row%2)*.006,cy=.0125-row*.0115,t=(i+row)%2?1:-1,n=k.hd?26:9;
   if(cz>rf+.135-row*.004)continue;const inset=Math.max(0,cz-rf-.11)*.06;
   k.rod(Array.from({length:n},(_,j)=>{const a=j/(n-1)*Math.PI*3.2*t+row,q=r*(1-j/(n*1.15));return [X-x*(.0003+inset),cy+Math.sin(a)*q*.85,cz+Math.cos(a)*q] as [number,number,number];}),.00026,
    m.dark);}
  for(let i=0;i<8;i++){const a=i/8*Math.PI*2;k.trim(k.box(.0006,.0006,.0042,x*h,rbt+.016+Math.sin(a)*.0096,rf+.02+Math.cos(a)*.0096,m.brass)).rotation.x=-a;}
  k.trim(k.screw(.0023,x*(h-.0004),rbt+.014,rb-.075,m.bright,m.dark,.2));
 }
 // Top lever, tang safety and the strap down the wrist.
 k.hull([[rb-.085,rt+.0012,rt-.006,.0062],[rb-.06,rt+.0002,rt-.008,.005],[rb-.032,rt-.0055,rt-.0135,.0042],[rb-.016,rt-.0075,rt-.0145,.006],[rb-.008,rt-.0105,rt-.0155,.0045]],2.6,m.dark);
 k.trim(k.box(.0056,.0022,.0115,0,rt-.0182,rb+.006,m.bright));
 // Barrels side by side, solid rib with a matted top, front bead on a ramp.
 for(const x of [-.0136,.0136])k.barrel([[rf+.012,.0162],[rf-.02,.0158],[rf-.09,.0134],[s.end+.05,.0114],[s.end,.0114]],by,m.dark,x);
 k.bar([[-.0048,by+.004],[.0048,by+.004],[.0038,by+.0148],[-.0038,by+.0148]],s.end+.001,rf+.006,m.dark,undefined,.0004);
  k.bar([[-.004,by-.0125],[.004,by-.0125],[.0044,by-.002],[-.0044,by-.002]],s.end+.001,rf+.004,m.dark,undefined,.0004);
 k.plate([[s.end+.006,by+.014],[s.end+.05,by+.014],[s.end+.016,by+.0225],[s.end+.01,by+.0225]],.0052,m.dark);k.ball(.0017,0,by+.0238,s.end+.0115,m.brass);
 // Express leaves folded into the rib.
 for(const z of [rf-.05,rf-.066])k.trim(k.plate([[z,by+.0142],[z+.013,by+.0142],[z+.013,by+.0162],[z,by+.0162]],.0165,m.dark));
 // Splinter fore-end with a horn tip and an escutcheon.
 const fore:Station[]=[[ff,ft-.02,fbt+.012,.0125],[ff+.014,ft-.013,fbt+.005,.019],[ff+.07,ft-.009,fbt+.001,.0245],[ff+.16,ft-.008,fbt,.0268],[fb-.02,ft-.006,fbt-.001,.0282],
  [fb+.004,ft-.004,fbt-.001,.0278]];
 k.hull(fore,2.8,m.frame).name='fore-end';k.hullChecker(fore,2.8,[ff+.075,fb-.03],[-1.05,.06],9,m.panel);
 k.hull([[ff-.004,ft-.024,fbt+.0165,.008],[ff+.001,ft-.0185,fbt+.0105,.0138],[ff+.013,ft-.0124,fbt+.0046,.0193]],2.7,m.rubber);
 k.trim(k.P([[-.012,fbt+.002],[.012,fbt+.002],[.008,fbt-.0014],[-.008,fbt-.0014]].map(([z,y])=>[z+(ff+fb)/2,y] as Point),.0095,m.bright));
 // Stock: slim wrist into a cheekpiece, a red pad.
 const st:Station[]=[[rb-.004,rt-.0195,rbt+.011,.0162],[rb+.016,rt-.0205,rbt+.0085,.0158],[rb+.045,rt-.0185,rbt+.0035,.0164],[rb+.085,rt-.0165,rbt-.0115,.0178],
  [rb+.125,rt-.0185,rbt-.0275,.0188],[rb+.154,rt-.021,rbt-.0385,.0192]];
 k.hull(st,2.6,m.frame).name='stock';k.trim(k.hull([[rb+.152,rt-.0205,rbt-.0385,.0195],[rb+.156,rt-.021,rbt-.039,.0196]],2.6,m.rubber));k.buttPad(rb+.155,rb+.17,rt-.021,rbt-.0385,.0192);
 k.pistolGrip(g,rbt+.004,m.frame,'wood',m.panel);k.triggerGuard(g,rbt,m.dark,.0105,true);
 k.plate([[g-.028,rbt-.004],[g-.0325,rbt-.015],[g-.033,rbt-.0225],[g-.0308,rbt-.0305],[g-.0328,rbt-.0315],[g-.0382,rbt-.0275],[g-.0402,rbt-.0195],[g-.038,rbt-.004]],.006,m.bright,undefined,0,[],
  .001);
 // Leather cartridge cuff on the butt with three rounds.
 k.hull([[rb+.076,rt-.0155,rbt-.0085,.0189],[rb+.079,rt-.015,rbt-.0105,.0193],[rb+.117,rt-.0165,rbt-.0255,.02],[rb+.12,rt-.0172,rbt-.0258,.0197]],2.6,m.rubber);
 for(let i=0;i<3;i++){const y=-.004-i*.0128;k.lathe([[rb+.114,0],[rb+.114,.0052],[rb+.1125,.0052],[rb+.1122,.0044],[rb+.1112,.0044],[rb+.111,.005],[rb+.084,.0047],[rb+.08,.0036],[rb+.074,.0036],
  [rb+.066,.0018],[rb+.0655,0]],y,m.brass,undefined,-.0212,8);
  k.trim(k.box(.0022,.0112,.017,-.0252,y,rb+.0965,m.rubber));}
 // Quarter rib carrying the scope mounts.
 k.bar(k.section(.0165,rt-.006,s.base-.0004,.002),rf+.012,rb-.052,m.dark,undefined,.0008);k.scope(s.line,rf-.1,rb-.012,[rf+.03,rb-.07],s.base-.001,m.dark);k.sling(rbt-.029,rb+.132);
 return {muzzle:[.0136,by,s.end-.001],travel:[0,0,0]};
}
/** Magazine-fed light machine gun: riveted stamped receiver, long heavy barrel, wooden furniture, bipod. */
function ares(b:Build):LongResult{
 const {k,s,m}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt]=s.foreEnd,g=s.grip,by=s.bore,h=rw/2;
 k.shell([[rf,.022],[rf+.006,.027],[rb-.004,.027],[rb,.02],[rb,-.028],[g+.058,-.032],[g+.042,rbt],[rf+.008,rbt],[rf,rbt+.01]],rw,m.metal,m.dark,[k.rect(-.086,-.004,.006,.0215,.003)],
  [k.rect(rf+.03,rf+.136,.0125,.019,.0028)],.0026).name='receiver';
 k.trim(k.P(k.rect(-.078,-.016,.0078,.02,.003),.0014,m.bright,h-.0018));
 // Bulged front trunnion, rivets, ribbed top cover.
 for(const x of [-1,1])k.trim(k.P([[rf+.002,rbt+.012],[rf+.036,rbt+.006],[rf+.048,-.022],[rf+.044,.0085],[rf+.002,.019]],.0032,m.metal,x*(h+.0004),undefined,[],.0014));
 dustCover(b,rf+.036,rb-.006,.02,rt,rw-.007,6);k.bar(k.section(.04,.014,rt,.007),rf-.006,rf+.038,m.metal,undefined,.0014);
 k.pins(h+.0022,[[-.004,rf+.014,.0032],[-.024,rf+.014,.0032],[-.012,rf+.032,.0032]]);k.pins(h,
  [[.008,rb-.014,.0032],[-.018,rb-.014,.0032],[-.036,g-.012,.0026],[-.036,g-.06,.0026],[-.036,g+.022,.0026]]);
 chargingHandle(b,h-.002,.0158,rf+.05,.018);k.selector(h,-.026,g+.002);k.trim(k.P([[g-.08,-.003],[g+.008,-.0085],[g+.013,-.003],[g+.006,.003],[g-.08,.0025]],.0018,m.pin,h+.0006));
 // Handguard halves with palm swell and vents, gas tube above.
 const lower:Station[]=[[ff,.004,fbt+.007,.0222],[ff+.01,.0055,fbt+.002,.0245],[ff+.07,.006,fbt-.001,.0272],[fb-.06,.006,fbt,.0275],[fb-.004,.006,fbt+.003,.0258],[fb+.002,.005,fbt+.004,.025]];
 k.hull(lower,3,m.frame);k.hull([[ff+.004,ft-.002,.0072,.0195],[ff+.014,ft+.002,.0066,.0212],[fb-.02,ft+.003,.0066,.0225],[fb,ft+.001,.0072,.021]],2.8,m.frame);
 for(const x of [-1,1])for(let i=0;i<4;i++){const z=ff+.034+i*.042;k.trim(k.P(k.rect(z,z+.027,.0185,.0242,.0026),.0024,m.dark,x*.0212));}
 for(const z of [ff+.002,fb+.001])k.hull([[z-.005,ft+.003,fbt+.005,.0235],[z+.005,ft+.003,fbt+.005,.0235]],3.2,m.metal);
 // Long heavy barrel, gas block, front sight tower.
 k.barrel([[fb+.01,.0145],[ff-.045,.0138],[ff-.046,.0122],[s.end+.03,.0116],[s.end,.0112]],by,m.dark);
 const gy=.031;k.lathe([[ff+.01,0],[ff+.01,.0088],[ff-.03,.0088],[ff-.03,0]],gy,m.metal,undefined,0,18);
 k.plate([[ff-.062,by-.014],[ff-.03,by-.014],[ff-.024,by+.004],[ff-.022,gy+.0105],[ff-.036,gy+.0105],[ff-.062,by+.013]],.0245,m.metal,undefined,0,[],.0024);
 const fz=s.end+.034;k.plate([[fz-.018,by-.0135],[fz+.018,by-.0135],[fz+.018,by+.0135],[fz+.008,by+.034],[fz-.008,by+.034],[fz-.018,by+.0135]],.0222,m.metal,undefined,0,
  [[[fz-.009,by+.0145],[fz+.009,by+.0145],[fz+.0045,by+.0275],[fz-.0045,by+.0275]]],.002);
 for(const x of [-1,1])k.plate([[fz-.008,by+.031],[fz+.008,by+.031],[fz+.0062,by+.046],[fz+.002,by+.0505],[fz-.002,by+.0505],[fz-.0062,by+.046]],.0026,m.metal,undefined,x*.0092,[],.0006);
 k.plate([[fz-.0014,by+.033],[fz+.0014,by+.033],[fz+.0009,by+.046],[fz-.0009,by+.046]],.0022,m.dark);
 const end=k.hider(s.end,.0112,by);
 k.lathe([[ff-.055,0],[ff-.055,.0026],[s.end+.05,.0026],[s.end+.049,0]],by-.0165,m.bright,undefined,0,10);
 k.bipod([ff-.075,by-.018],[ff-.075-.135,by-.026]);k.bar(k.section(.026,by-.0135,by+.0135,.004,.004),ff-.084,ff-.066,m.dark,undefined,.001);
 // Rail over the cover for the optic.
 k.rail(-.07,.03,rt-.001,m.dark,undefined,.01);k.reflex(s.line,-.032,s.base);
 k.pistolGrip(g,rbt,m.frame,'wood',m.panel);k.triggerGuard(g,rbt,m.metal,.0105);
 k.drum(rbt,g-.125,.052,.056,m.dark);
 woodStock(b,rb,.022,-.0195,.0154,.0188,.003);k.sling(-.064,rb+.13);
 return {muzzle:[0,by,end],travel:HANDLE_TRAVEL};
}
/** Belt-fed general-purpose machine gun: hinged feed cover, disintegrating belt, quick-change barrel, heat shield. */
function odin(b:Build):LongResult{
 const {k,s,m,o}=b,[rf,rb,,rbt,rw]=s.receiver,[ff,fb,,fbt,fw]=s.foreEnd,g=s.grip,by=s.bore,mz=g-.125,h=rw/2,rt=s.base-.009;
 k.shell([[rf,.03],[rb-.012,.03],[rb,.02],[rb,rbt+.016],[rb-.012,rbt+.004],[g+.05,rbt],[rf+.03,rbt],[rf,rbt+.018]],rw,m.metal,m.dark,[k.rect(-.112,-.042,-.01,.012,.003)],
  [k.rect(rf+.05,rf+.158,-.0135,-.0065,.003)],.003,.0024).name='receiver';
 k.trim(k.P(k.rect(-.104,-.056,-.007,.009,.003),.0016,m.bright,h-.0022));
 for(const x of [-1,1]){k.trim(k.P([[rf+.004,-.034],[rf+.07,-.034],[rf+.07,-.022],[rf+.004,-.016]],.0024,m.metal,x*h));
  k.trim(k.P([[g-.066,-.044],[rb-.018,-.044],[rb-.018,-.018],[g-.054,-.018]],.002,m.metal,x*h));}
 k.pins(h+.0006,[[.02,rf+.012,.0034],[.004,rf+.012,.0028],[-.028,rf+.018,.0028],[-.028,rf+.052,.0028],[.02,rb-.022,.0036],[-.03,rb-.03,.0028],[-.03,g-.036,.0028]]);
 // Feed tray and the hinged cover with its pressed ribs, latch and rail.
 k.bar(k.section(rw+.004,.029,.034,.001),rf+.02,-.015,m.dark,undefined,.0006);
 k.hull([[rf+.012,rt-.012,.033,.0205],[rf+.024,rt-.001,.033,.0245],[rf+.09,rt,.033,.0262],[-.03,rt,.033,.0262],[.01,rt,.032,.0235],[rb-.044,rt,.031,.0215],[rb-.026,rt-.006,.03,.0195],
  [rb-.016,rt-.016,.028,.0175]],4.6,m.metal);
 k.rail(rf+.032,rb-.05,rt-.001,m.dark,undefined,.0095);k.pin(.0052,.045,0,.04,rf+.013,m.pin);
 for(const x of [-1,1]){k.trim(k.box(.0014,.0036,.09,x*.0258,.045,-.09,m.metal));k.trim(k.P([[rb-.052,.034],[rb-.032,.034],[rb-.034,.045],[rb-.05,.047]],.004,m.pin,x*.0215));}
 chargingHandle(b,h-.002,-.01,rf+.068,.02);k.selector(h,-.036,g+.004);
 // Belt: linked cartridges climbing from the box into the tray.
 const round=(x:number,y:number,turn:number)=>{const c=k.lathe([[.026,0],[.026,.0055],[.0246,.0055],[.0243,.0046],[.0232,.0046],[.0229,.0054],[-.008,.0051],[-.0125,.0036],[-.018,.0036]],0,
  m.brass,o.magazine,x,8);c.position.y=y;
  const tip=k.lathe([[-.0175,.0036],[-.024,.0031],[-.0305,.0014],[-.032,0]],0,m.bright,o.magazine,x,8);tip.position.y=y;
  const link=k.box(.0125,.0036,.0095,x,y,.006,m.dark,o.magazine);link.rotation.z=turn;const l2=k.trim(k.box(.0119,.0119,.0065,x,y,-.002,m.dark,o.magazine));l2.rotation.z=turn+.785;};
 o.magazine.position.set(0,rbt,mz);const top=.0315-rbt;
 const path=new T.CatmullRomCurve3([[-.041,-.012],[-.0435,.012],[-.045,.034],[-.043,.054],[-.0385,.0705],[-.0285,top-.0035]].map(([x,y])=>new T.Vector3(x,y,0)));
 for(let i=0;i<9;i++){const p=path.getPointAt(i/8),t=path.getTangentAt(i/8);round(p.x,p.y,Math.atan2(t.y,t.x));}
 // Ammunition box hung under the tray: pressed panels, lid, latch.
 const W=.062,L=.118;k.plate([[-L/2,-.006],[L/2,-.006],[L/2,-.082],[L/2-.006,-.088],[-L/2+.006,-.088],[-L/2,-.082]],W,m.dark,o.magazine,-.012,[],.003);
 k.plate([[-L/2-.002,.001],[L/2+.002,.001],[L/2+.002,-.0125],[-L/2-.002,-.0125]],W+.004,m.dark,o.magazine,-.012,[],.0018);
 for(const x of [-1,1]){k.trim(k.P([[-L/2+.012,-.022],[L/2-.012,-.022],[L/2-.012,-.074],[-L/2+.012,-.074]],.0018,m.dark,-.012+x*W/2,o.magazine,[k.rect(-L/2+.02,L/2-.02,-.066,-.03,.004)],.0005));}
 k.trim(k.P([[-.009,-.004],[.009,-.004],[.007,-.026],[-.007,-.026]],.003,m.pin,-.012-W/2-.0018,o.magazine));
  for(let i=0;i<4;i++)k.trim(k.box(.0005,.0018,.006,-.012-W/2-.0012,-.046,-.018+i*.012,m.accent,o.magazine));
 k.plate([[-.024,.012],[.024,.012],[.02,-.004],[-.02,-.004]],.026,m.metal,o.magazine);
 // Handguard under a gas cylinder, perforated heat shield over the barrel, carry handle.
 k.shell([[ff,.004],[ff+.006,.008],[fb+.004,.008],[fb+.004,fbt+.004],[ff+.02,fbt],[ff,fbt+.012]],fw-.004,m.frame,m.dark,k.slots(ff+.026,fb-.02,5,-.016,-.006,.016),
  k.slots(ff+.026,fb-.02,5,-.016,-.006,.016),.003,.0036);
 k.lathe([[fb+.004,0],[fb+.004,.0105],[ff-.05,.0105],[ff-.05,.0125],[ff-.072,.0125],[ff-.074,.0095],[ff-.08,.0095],[ff-.08,0]],-.008,m.metal,undefined,0,18);
 const by2=by+.012,holes=Array.from({length:7},(_,i)=>k.rect(ff+.016+i*.0305,ff+.036+i*.0305,by2+.0015,by2+.0095,.0038));
 k.shell([[ff+.002,by2-.008],[fb+.002,by2-.008],[fb+.002,by2+.014],[ff+.008,by2+.014],[ff+.002,by2+.008]],.042,m.metal,m.dark,holes,holes,.0018,.002);
  k.cover(.0405,by2+.013,by2+.0145,by2+.0215,ff+.004,fb+.002,m.metal,.001);
 for(let i=0;i<7;i++)k.trim(k.box(.0085,.0008,.018,0,by2+.0214,ff+.026+i*.0305,m.dark));
 k.barrel([[fb,.0165],[ff-.02,.0155],[ff-.09,.0142],[ff-.091,.0128],[s.end,.0122]],by2,m.dark);
 k.plate([[ff-.076,-.02],[ff-.05,-.02],[ff-.046,by2+.012],[ff-.052,by2+.018],[ff-.07,by2+.018],[ff-.076,by2+.01]],.0265,m.metal,undefined,0,[],.0024);
 // Handle folded along the left of the barrel, below the sight line.
 k.rod([[-.004,by2+.018,ff-.06],[-.02,by2+.024,ff-.062],[-.03,by2+.022,ff-.055],[-.032,by2+.02,ff-.03]],.0036,m.metal);
  k.trim(k.lathe([[ff+.05,0],[ff+.05,.0078],[ff+.046,.0092],[ff-.028,.0092],[ff-.032,.0078],[ff-.032,0]],by2+.02,m.frame,undefined,-.032,16));
 // Front sight blade and a slotted brake.
 const fz=s.end+.026;k.plate([[fz-.012,by2-.013],[fz+.012,by2-.013],[fz+.01,by2+.016],[fz+.004,by2+.036],[fz-.003,by2+.036],[fz-.012,by2+.014]],.0125,m.metal,undefined,0,[],.0018);
 const end=k.brake(s.end,.0132,by2,3,.95);
 k.bipod([ff-.063,-.024],[ff-.063-.14,-.028]);
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.metal,.0115);k.reflex(s.line,-.03,s.base);
 // Moulded stock with a recess, shoulder strap and pad.
 k.plateStock({points:[[rb-.004,.026],[rb+.03,.022],[rb+.148,.018],[rb+.156,.0145],[rb+.157,-.074],[rb+.14,-.076],[rb+.1,-.05],[rb+.05,-.036],[rb-.004,-.034]],
  holes:[[[rb+.076,-.0055],[rb+.14,-.008],[rb+.14,-.058],[rb+.108,-.038],[rb+.076,-.0285]]],width:.03,pad:[rb+.156,rb+.171,.0165,-.078],padWidth:.037},m.frame,.0045);
 for(const x of [-1,1]){k.trim(k.P([[rb+.012,.012],[rb+.13,.0085],[rb+.13,.0045],[rb+.012,.0075]],.0014,m.frame,x*.015));k.trim(k.screw(.0032,x*.0151,-.02,rb+.02,m.pin,m.dark));}
 k.trim(k.box(.031,.003,.02,0,.0195,rb+.142,m.metal));k.sling(-.036,rb+.02);
 return {muzzle:[0,by2,end],travel:HANDLE_TRAVEL};
}
const BUILDERS:Record<LongId,(b:Build)=>LongResult>={stinger,spectre,bucky,judge,bulldog,guardian,warden,marshal,outlaw,ares,odin};
export function buildLongGun(id:LongId,s:LongSpec,m:SidearmMaterials,o:SidearmGroups,geometry:(g:T.BufferGeometry)=>T.BufferGeometry):LongResult{
 return BUILDERS[id]({k:createLongGunTools(o.root,geometry,m,o),s,m,o});
}
