import * as T from 'three';
import {createLongGunTools,type Station} from './LongGunParts';
import {dustCover,woodStock,type Build,type LongSpec} from './LongGunView';
import type {Point} from './SidearmParts';
import type {SidearmGroups,SidearmMaterials} from './SidearmView';

/**
 * 13.29: the Vandal and Phantom as they look with a skin on, and in their original finish until the FORM STUDY models
 * have loaded. Same shape tools as the arsenal long guns. The grips, the sight lines and the muzzles stay where
 * ViewmodelArms, viewmodel.ts and the muzzle effects expect them.
 */
const VANDAL:LongSpec={receiver:[-.15,.116,.0525,-.05,.046],foreEnd:[-.34,-.168,.04,-.025,.05],end:-.572,r:.0098,bore:.005,grip:.07,base:.056,line:.096};
const PHANTOM:LongSpec={receiver:[-.142,.096,.044,-.052,.05],foreEnd:[-.396,-.142,.04,-.024,.054],end:-.43,r:.0095,bore:.014,grip:.074,base:.0525,line:.104};

/** Stamped, piston-driven rifle: riveted trunnions, ribbed cover, wooden furniture, curved magazine. */
function vandal(b:Build){
 const {k,s,m,o}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt]=s.foreEnd,g=s.grip,by=s.bore,h=rw/2;
 k.shell([[rf,.024],[rf+.006,.029],[rb-.006,.029],[rb,.022],[rb,rbt+.008],[rb-.008,rbt],[rf+.03,rbt],[rf+.022,rbt+.012],[rf,rbt+.018]],rw,m.metal,m.dark,
  [k.rect(-.086,-.004,.008,.0225,.003)],[],.0026).name='receiver';
 k.trim(k.P(k.rect(-.08,-.016,.0095,.021,.003),.0014,m.bright,h-.0018));
 dustCover(b,-.106,rb-.008,.022,rt,rw-.006,6);
 // Pressed magazine guides, trunnion rivets and the long selector lever on the right.
 for(const x of [-1,1])k.trim(k.P([[-.078,-.028],[-.03,-.028],[-.03,-.018],[-.078,-.018]],.0016,m.metal,x*h));
 k.pins(h,[[-.004,rf+.014,.003],[-.02,rf+.014,.003],[-.012,rf+.03,.003],[.01,rb-.014,.003],[-.014,rb-.014,.003],[-.034,g-.012,.0024],[-.034,g+.022,.0024]]);
 k.trim(k.P([[g-.1,.0015],[g+.008,-.0085],[g+.013,-.003],[g+.006,.003],[g-.1,.0055]],.0018,m.pin,h+.0006));
 const handle=k.bar(k.section(.02,.0115,.0205,.003,.003),-.094,-.083,m.bright);handle.position.x=h+.0085;
 // Rear sight block with its tangent leaf, the gas tube's lever and the wooden upper handguard.
 k.plate([[-.178,.02],[-.106,.02],[-.106,.045],[-.116,.056],[-.17,.056],[-.178,.048]],.031,m.metal,undefined,0,[],.002);
 k.hull([[ff+.004,ft-.002,.0095,.019],[ff+.014,ft+.002,.009,.0205],[fb-.018,ft+.003,.009,.0215],[fb,ft+.001,.0095,.0205]],2.8,m.frame);
 const lower:Station[]=[[ff,.0085,fbt+.007,.0212],[ff+.012,.0095,fbt+.0015,.0232],[ff+.07,.01,fbt-.001,.0256],[fb-.05,.01,fbt,.0258],[fb,.0095,fbt+.003,.0236]];
 k.hull(lower,3,m.frame);
 for(const x of [-1,1]){for(let i=0;i<2;i++){const z=ff+.05+i*.042;k.trim(k.P(k.rect(z,z+.026,.0215,.0275,.0028),.0022,m.dark,x*.0202));}
  k.trim(k.box(.0008,.0014,.11,x*.0255,-.007,(ff+fb)/2+.004,m.dark));}
 for(const z of [ff+.001,fb-.002])k.hull([[z-.005,ft+.0025,fbt+.004,.0222],[z+.005,ft+.0025,fbt+.004,.0222]],3.2,m.metal);
 // Stepped barrel, angled gas block, sight tower, cleaning rod and the slant-cut compensator.
 k.barrel([[fb+.02,.0125],[ff-.036,.0118],[ff-.037,.0102],[s.end-.014,.0098]],by,m.metal);
 const gy=.0285;k.lathe([[ff+.01,0],[ff+.01,.0088],[ff-.04,.0088],[ff-.04,0]],gy,m.metal,undefined,0,18);
 k.plate([[ff-.082,by-.013],[ff-.048,by-.013],[ff-.042,by+.004],[ff-.036,gy+.0105],[ff-.052,gy+.0105],[ff-.082,by+.013]],.0236,m.metal,undefined,0,[],.0024);
 k.pins(.0118,[[by-.007,ff-.056,.0022],[by-.007,ff-.072,.0022]]);
 const fz=-.55;
 k.plate([[fz-.018,by-.0135],[fz+.018,by-.0135],[fz+.018,by+.013],[fz+.009,.0465],[fz-.009,.0465],[fz-.018,by+.013]],.022,m.metal,undefined,0,
  [[[fz-.01,by+.0145],[fz+.01,by+.0145],[fz+.0058,.039],[fz-.0058,.039]]],.002);
 k.bar(k.section(.0085,by-.0225,by-.012,.002),fz-.012,fz+.012,m.metal,undefined,.0008);
 k.lathe([[ff-.036,0],[ff-.036,.0026],[fz+.004,.0026],[fz+.004,0]],by-.0165,m.bright,undefined,0,10);
 k.lathe([[s.end+.004,0],[s.end+.004,.0125],[s.end-.008,.0125],[s.end-.009,.0118],[s.end-.012,.0118],[s.end-.012,0]],by,m.dark,undefined,0,20);
 k.plate([[s.end-.006,by-.0112],[s.end-.024,by-.0112],[s.end-.04,by+.0112],[s.end-.006,by+.0112]],.0212,m.dark,undefined,0,
  [[[s.end-.014,by-.004],[s.end-.0235,by-.004],[s.end-.029,by+.0062],[s.end-.014,by+.0062]]],.0022);
 // Sights: a tangent leaf between tall ears, a post between protective ears.
 const S=o.sights;
 k.plate([[-.138,.0545],[-.132,.0545],[-.1325,.0708],[-.1375,.0708]],.0116,m.dark,S,0,[],.0008);
 for(const x of [-.0125,.0125])k.plate([[-.14,.0545],[-.13,.0545],[-.1315,.0815],[-.133,.0858],[-.137,.0858],[-.1385,.0815]],.0105,m.dark,S,x,[],.0014);
 k.plate([[-.134,.0545],[-.11,.0535],[-.11,.0575],[-.134,.0605]],.021,m.bright,S,0,[],.0008);
 k.bar(k.section(.031,.0445,.0495,.0016),fz-.0075,fz+.0075,m.dark,S,.0008);
 k.lathe([[fz+.0022,0],[fz+.0022,.0019],[fz-.0022,.0019],[fz-.0022,0]],.0505,m.dark,S,0,10);
 k.plate([[fz-.0016,.0485],[fz+.0016,.0485],[fz+.0011,.058],[fz-.0011,.058]],.0032,m.dark,S,0,[],.0003);
 for(const x of [-.0142,.0142])k.plate([[fz-.0072,.0465],[fz+.0072,.0465],[fz+.0055,.074],[fz+.002,.0802],[fz-.002,.0802],[fz-.0055,.074]],.0042,m.dark,S,x,[],.0011);
 k.pistolGrip(g,rbt,m.frame,'wood',m.panel);k.triggerGuard(g,rbt,m.metal,.0105);
 k.boxMagazine(rbt,g-.123,{length:.17,width:.0262,depth:.064,curve:.62,style:'steel'},m.dark,m.metal);
 k.trim(k.plate([[g-.0895,rbt-.002],[g-.082,rbt-.002],[g-.084,rbt-.02],[g-.0895,rbt-.02]],.013,m.pin));
 woodStock(b,rb,.024,-.0195,.0154,.0188,.003);k.sling(-.064,rb+.13);
}
/** Gas-operated carbine with a long can: forged receivers, slotted free-float handguard, collapsible stock. */
function phantom(b:Build){
 const {k,s,m,o}=b,[rf,rb,rt,rbt,rw]=s.receiver,[ff,fb,ft,fbt,fw]=s.foreEnd,g=s.grip,by=s.bore,mz=g-.125,h=rw/2;
 k.shell([[rf,.004],[rf,rt-.004],[rf+.004,rt],[rb-.018,rt],[rb-.012,rt-.005],[rb-.012,.006],[rb-.02,.002],[rf+.01,.002]],rw-.006,m.metal,m.dark,[k.rect(-.08,-.012,.0085,.0255,.0025)],[],.0028,
  .0024).name='receiver';
 k.trim(k.P(k.rect(-.076,-.02,.0105,.0235,.003),.0014,m.bright,h-.005));
 k.trim(k.P(k.rect(-.079,-.013,-.0005,.0078,.001),.0014,m.metal,h-.0015));k.trim(k.P([[-.008,.005],[.008,.005],[.004,.0265],[-.008,.025]],.0055,m.metal,h-.001));
 k.trim(k.lathe([[.052,0],[.052,.0064],[.046,.0064],[.046,.0052],[.02,.0052],[.02,0]],.0185,m.metal,undefined,h-.0005,16));
 // Lower: flared magazine well, trigger housing, buffer boss.
 k.shell([[rf+.002,.003],[rb-.012,.003],[rb-.002,.012],[rb,.004],[rb,-.026],[rb+.005,-.036],[rb+.018,-.0445],[rb+.018,rbt],[mz+.042,rbt],[mz+.0395,-.0625],[mz-.0385,-.0655],[mz-.041,-.034],
  [rf+.002,-.02]],.0405,m.metal,m.dark);
 for(const x of [-1,1]){k.trim(k.P([[mz-.032,-.0605],[mz+.034,-.058],[mz+.034,-.0325],[mz-.032,-.0305]],.0018,m.metal,x*.0202));
  k.trim(k.box(.0006,.0009,rb-rf-.026,x*(h-.0028),.0028,(rf+rb)/2-.006,m.dark));}
 k.selector(.0204,-.012,g-.006);k.pins(.0204,[[-.008,rf+.014,.0036],[-.012,rb-.022,.0036],[-.03,g-.02,.0022],[-.016,g-.036,.0022]]);
 k.trim(k.P([[g-.074,-.026],[g-.064,-.026],[g-.0615,-.008],[g-.066,-.001],[g-.076,-.006]],.0028,m.pin,-.0212));k.pin(.0056,.0026,.0208,-.021,g-.066,m.pin,undefined,18);
 // Charging handle with its latch behind the upper.
 k.bar(k.section(.017,.034,.0415,.002),rb-.03,rb-.008,m.metal);k.plate([[rb-.014,.0335],[rb-.0045,.0335],[rb-.0025,.0375],[rb-.0045,.0415],[rb-.014,.0415]],.046,m.dark,undefined,0,[],.002);
 // Handguard: smooth where the support hand lies, two rows of slots cut through each side.
 const rows=[...k.slots(ff+.016,fb-.012,6,.008,.0165,.01),...k.slots(ff+.016,fb-.012,6,-.0125,-.0045,.01)];
 k.shell([[ff,ft-.005],[ff+.006,ft],[fb,ft],[fb,fbt],[ff+.014,fbt],[ff,fbt+.009]],fw-.002,m.frame,m.dark,rows,rows,.0028,.0028);
 k.bar(k.section(.033,ft-.004,rt+.0005,.004),ff+.004,fb+.001,m.frame,undefined,.0012);
 for(const x of [-1,1])for(const z of [fb-.005,fb-.018])k.trim(k.screw(.0022,x*(fw/2-.0008),-.0185,z,m.pin,m.dark));
 k.rail(-.232,rb-.018,rt,m.dark);k.rail(ff+.006,-.342,rt,m.dark);
 k.barrel([[fb,.0118],[ff-.006,.0112],[ff-.007,.0098],[s.end-.02,.0095]],by,m.metal);
 // Suppressor: blast collar with wrench flats, plain tube, knurled rear and a stepped front cap.
 const F=-.42,E=-.6145;
 k.lathe([[F+.002,0],[F+.002,.0142],[F-.012,.0142],[F-.0125,.0165],[F-.018,.0182],[F-.036,.0182],[F-.037,.0195],[F-.052,.0195],[F-.0525,.0189],[F-.0545,.0189],[F-.055,.0195],
  [E+.022,.0195],[E+.0215,.0189],[E+.0195,.0189],[E+.019,.0195],[E+.003,.0195],[E,.0172],[E,.0072],[E+.012,.0066],[E+.012,0]],by,m.dark,undefined,0,32).name='suppressor';
 const teeth=k.hd?40:20;for(let i=0;i<teeth;i++){const a=i/teeth*Math.PI*2,t=k.trim(k.box(.0011,.0015,.0155,Math.cos(a)*.0182,by+Math.sin(a)*.0182,F-.027,m.metal));t.rotation.z=a;}
 k.trim(k.ring(.0118,.0007,0,by,E,m.bright));
 k.pistolGrip(g,rbt,m.frame,'polymer');k.triggerGuard(g,rbt,m.metal,.0105);
 k.boxMagazine(rbt,mz,{length:.155,width:.0255,depth:.062,curve:.24,style:'steel'},m.dark,m.dark);
 // Buffer tube with its castle nut, and a collapsible stock with storage tubes and a sloped toe.
 k.lathe([[rb+.17,0],[rb+.17,.0145],[rb+.004,.0145],[rb+.004,.0175],[rb-.004,.0175],[rb-.004,0]],by-.004,m.metal,undefined,0,20);
 const x0=rb+.072;
 k.plateStock({points:[[x0,.0275],[x0+.12,.0275],[x0+.148,.0245],[x0+.152,.0205],[x0+.153,-.088],[x0+.138,-.092],[x0+.122,-.064],[x0+.09,-.036],[x0+.035,-.0195],[x0,-.013]],
  holes:[[[x0+.098,-.02],[x0+.138,-.02],[x0+.138,-.062],[x0+.128,-.052],[x0+.104,-.029]]] as Point[][],width:.026,pad:[x0+.1525,x0+.166,.027,-.094],padWidth:.034},m.frame,.0045);
 k.hull([[x0+.002,.0285,-.004,.0172],[x0+.014,.0302,-.0075,.0202],[x0+.13,.0302,-.0085,.0202],[x0+.148,.0265,-.006,.0182]],3.2,m.frame);
 k.trim(k.plate([[x0+.012,-.0145],[x0+.052,-.0215],[x0+.052,-.0265],[x0+.012,-.0205]],.013,m.dark));k.sling(-.05,x0+.11);
 // Sights: a slim ghost ring on folding legs, a post between winged ears.
 const S=o.sights,line=s.line,z=.06,f=-.37;
 k.bar(k.section(.026,.0515,.0592,.002),z-.011,z+.011,m.dark,S,.0008);k.bar(k.section(.0595,.0545,.0592,.0014),z-.0042,z+.0042,m.dark,S,.0008);
 for(const x of [-.0285,.0285])k.plate([[z-.0052,.0545],[z+.0052,.0545],[z+.0036,.0745],[z+.0036,line],[z-.0036,line],[z-.0036,.0745]],.0042,m.dark,S,x,[],.0009);
 k.ring(.0285,.0022,0,line,z,m.dark,S);
 k.bar(k.section(.0385,.0515,.0592,.002),f-.0095,f+.0095,m.dark,S,.0008);
 k.lathe([[f+.0024,0],[f+.0024,.0021],[f-.0024,.0021],[f-.0024,0]],.0605,m.dark,S,0,10);
 k.plate([[f-.0016,.058],[f+.0016,.058],[f+.0011,.0712],[f-.0011,.0712]],.0032,m.dark,S,0,[],.0003);
 for(const x of [-.0165,.0165])k.plate([[f-.0068,.057],[f+.0068,.057],[f+.0052,.0845],[f+.002,.0935],[f-.002,.0935],[f-.0052,.0845]],.0042,m.dark,S,x,[],.0011);
}
export function buildServiceRifle(id:'vandal'|'phantom',m:SidearmMaterials,o:SidearmGroups,geometry:(g:T.BufferGeometry)=>T.BufferGeometry,line:number){
 const k=createLongGunTools(o.root,geometry,m,o),s={...(id==='vandal'?VANDAL:PHANTOM),line};
 (id==='vandal'?vandal:phantom)({k,s,m,o});
}
