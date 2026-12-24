import * as T from 'three';
import {key,mix,pointedAt,pose,through,type Pose,type V3} from './KnifePoses';

/**
 * The katana is carried sheathed. An attack from the scabbard draws and cuts in one motion while the left hand
 * pulls the scabbard back; further attacks are made with the blade out, and after a pause it is sheathed again.
 * Pure functions of time (seconds), camera space in metres. A pose is the frame of the knife (KnifeDesigns:
 * -z the blade, +y the spine, origin at the guard); the scabbard uses the same frame, so sheathed they coincide.
 * The simulation never sees any of it: hits land on the press as with every other knife.
 */
export const KATANA={
  /** Real proportions: blade 70 cm, curve 16 mm, handle 25 cm. */
  blade:.7,sori:.016,handle:.25,
  /** Guard clearance: this far out the point has left the scabbard. */
  clear:.715,
  /** Draw from the press to the point leaving the scabbard, then the point on the crosshair. */
  release:.07,contact:{slash:.095,stab:.165},
  /** The blade stays out this long after an attack, then is brought to the scabbard and slid home. */
  hold:.5,mouth:.98,home:1.62,sheathed:1.75,
  /** Contact with the blade already out, as fast as the other knives. */
  outContact:{slash:.0408,stab:.0736},swing:{slash:.34,stab:.46},
} as const;
export interface KatanaPose {knife:Pose;sheath:Pose;/** Metres of blade out of the scabbard; KATANA.clear or more is free. */out:number}
const {clamp,smoothstep}=T.MathUtils;
/** The point of the blade in the knife's frame. */
export const KATANA_TIP=new T.Vector3(0,.0098+KATANA.sori,-KATANA.blade);
const pointed=(tip:V3,blade:V3,spine:V3)=>pointedAt(KATANA_TIP,tip,blade,spine);

/** Curvature radius of the blade: it leaves the scabbard along its own arc. */
const RADIUS=KATANA.blade**2/(2*KATANA.sori);
/** The knife `out` metres out of a scabbard at `s`. */
export function slide(s:Pose,out:number):Pose{
  const a=out/RADIUS,turn=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-a);
  return {p:new T.Vector3(0,RADIUS*(1-Math.cos(a)),RADIUS*Math.sin(a)).applyQuaternion(s.q).add(s.p),q:s.q.clone().multiply(turn)};
}
/** Sheathed (the owner's sketch): guard at the lower left, handle rising forward from it, the scabbard running back past the
 * left hip, edge up; the right arm reaches across from the lower right. */
const REST=pose([-.255,-.125,-.5],[-.42,-.2,.885],[.78,-.52,.36]);
/** Scabbard pulled back and turned toward the target as the blade leaves it. */
const PULLED=pose([-.27,-.155,-.35],[-.84,-.05,.54],[.2,-.3,.9]);
/** Scabbard at the hip while the blade is out. */
const HIP=pose([-.3,-.165,-.43],[-.55,-.3,.78],[.4,-.68,.55]);
/** Scabbard brought up to take the blade back. */
const RECEIVE=pose([-.235,-.125,-.41],[-.83,-.05,.55],[.1,-.62,.66]);
/** Blade out: low on the right, the point raised beside the target. */
const GUARD=pose([.2,-.15,-.47],[.03,.335,-.94],[.85,.25,.12]);

/** Without an attack: `since` seconds after the last one ended (Infinity: sheathed). */
export function katanaIdle(since:number):KatanaPose{
  const {hold,mouth,home,sheathed,clear}=KATANA;
  if(!(since<sheathed))return {knife:REST,sheath:REST,out:0};
  if(since<=hold)return {knife:GUARD,sheath:HIP,out:clear};
  const sheath=since<mouth?mix(HIP,RECEIVE,smoothstep(since,hold,mouth-.08)):mix(RECEIVE,REST,smoothstep(since,mouth+.1,sheathed));
  if(since>=mouth){const u=clamp((since-mouth)/(home-mouth),0,1),out=clear*(1-u*u*(3-2*u));return {knife:slide(sheath,out),sheath,out};}
  // The blade swings across, its back finds the mouth of the scabbard and it lines up.
  const line=slide(RECEIVE,clear);
  return {sheath,out:clear,knife:through([key(hold,GUARD),key(hold+.2,pose([.3,-.1,-.53],[-.5,.4,-.75],[.55,.1,.6])),key(mouth,line)],since)};
}

type Cut=readonly [t:number,pose:Pose][];
/** Cuts with the blade already out, one per combo step: down from the right, flat, rising from the right. */
const CUTS:readonly Cut[]=[
  [[.017,pose([.25,-.09,-.47],[.12,.44,-.89],[.9,.25,.1])],[KATANA.outContact.slash,pointed([0,0,-1.1],[-.27,.2,-.94],[.92,.12,-.2])],[.1,pose([.1,-.16,-.5],[-.72,-.12,-.66],[.4,-.75,.1])],
    [.2,pose([.13,-.17,-.48],[-.4,.12,-.88],[.9,-.15,.1])]],
  [[.017,pose([.27,-.12,-.47],[.2,.2,-.95],[.95,-.1,.2])],[KATANA.outContact.slash,pointed([0,0,-1.1],[-.3,.16,-.94],[.95,.1,-.25])],[.1,pose([.12,-.1,-.5],[-.8,.1,-.58],[.45,-.6,-.5])],
    [.2,pose([.14,-.14,-.48],[-.42,.22,-.87],[.85,.2,-.3])]],
  [[.017,pose([.27,-.15,-.46],[.2,.02,-.97],[.9,-.4,.1])],[KATANA.outContact.slash,pointed([0,0,-1.1],[-.27,.17,-.94],[.8,-.5,-.2])],[.1,pose([.13,-.08,-.49],[-.66,.48,-.58],[.5,-.55,-.7])],
    [.2,pose([.16,-.11,-.47],[-.34,.42,-.84],[.85,0,-.3])]],
];
const THRUST:Cut=[[.032,pose([.2,-.13,-.4],[-.05,.25,-.96],[.9,.2,.1])],[KATANA.outContact.stab,pointed([0,0,-1.3],[-.19,.15,-.97],[.95,.2,-.1])],
  [.12,pointed([0,0,-1.36],[-.18,.14,-.97],[.95,.2,-.1])],[.26,pose([.19,-.16,-.44],[-.04,.27,-.96],[.88,.25,.1])]];
/** After the point leaves the scabbard: it sweeps out to the target, on to the right, and back to guard. */
const DRAWN:{slash:Cut;stab:Cut}={
  slash:[[KATANA.contact.slash,pointed([0,0,-1.1],[-.56,.16,-.81],[-.6,.35,.7])],[.15,pose([.36,-.1,-.53],[.42,.2,-.88],[.1,.45,.9])],[.23,pose([.27,-.13,-.49],[.22,.34,-.91],[.62,.5,.5])]],
  stab:[[.115,pose([.25,-.12,-.42],[-.3,.18,-.93],[.55,.6,.4])],[KATANA.contact.stab,pointed([0,0,-1.3],[-.19,.15,-.97],[.95,.2,-.1])],[.21,pointed([0,0,-1.36],[-.18,.14,-.97],[.95,.2,-.1])],
    [.33,pose([.19,-.16,-.44],[-.04,.27,-.96],[.88,.25,.1])]]};

/** `t` seconds into an attack pressed `since` seconds after the last one ended (Infinity: from the scabbard). */
export function katanaAttack(kind:'slash'|'stab',combo:number,t:number,since:number):KatanaPose{
  const from=katanaIdle(since),{release,clear}=KATANA,end=KATANA.swing[kind];
  if(from.out>=clear&&since<KATANA.mouth){
    const cut=kind==='stab'?THRUST:CUTS[((combo%3)+3)%3];
    return {out:clear,sheath:mix(from.sheath,HIP,smoothstep(t,0,.12)),knife:through([key(0,from.knife),...cut.map(([at,p])=>key(at,p)),key(end,GUARD)],t)};
  }
  const sheathAt=(s:number)=>s<=release?mix(from.sheath,PULLED,smoothstep(s,0,release)):mix(PULLED,HIP,smoothstep(s,release+.03,end)),
    outAt=(s:number)=>from.out+(clear-from.out)*clamp(s/release,0,1)**1.7,on=(s:number)=>slide(sheathAt(s),outAt(s));
  if(t<release)return {sheath:sheathAt(t),out:outAt(t),knife:on(t)};
  // The free part takes over the speed the blade left the scabbard with.
  return {sheath:sheathAt(t),out:clear,
    knife:through([key(release-.012,on(release-.012)),key(release,on(release)),...DRAWN[kind].map(([at,p])=>key(at,p)),key(end,GUARD)],t)};
}

/** Inspection (the owner's sketch): the blade is drawn, laid across the view with the guard up on the right and the point
 * low on the left, turned to show the temper line and the ridge, then sheathed again. */
const ACROSS=pose([.3,.08,-.74],[-.9,-.38,-.1],[.35,-.92,.05]),RIDGE=pose([.305,.085,-.73],[-.91,-.37,-.08],[.3,-.78,.5]);
const TEMPER=pose([.3,.075,-.72],[-.9,-.39,-.12],[.3,-.8,-.48]),NEAR=pose([.29,.07,-.69],[-.9,-.38,-.14],[.35,-.92,-.05]);
export function katanaInspect(p:number):KatanaPose&{/** 1 while the hilt is held up on the right. */raised:number}{
  const {clear}=KATANA,free=.2,line=.82,home=.94;
  const raised=smoothstep(p,free+.02,.33)*(1-smoothstep(p,.72,line-.02));
  if(p>=line){const back=mix(RECEIVE,REST,smoothstep(p,line+.03,.985)),u=clamp((p-line)/(home-line),0,1),out=clear*(1-u*u*(3-2*u));
    return {sheath:back,out,knife:slide(back,out),raised:0};}
  const dip=mix(REST,PULLED,smoothstep(p,.03,free)),sheath=p<free?dip:mix(mix(PULLED,HIP,smoothstep(p,free,.34)),RECEIVE,smoothstep(p,.68,line-.02));
  if(p<free){const out=clear*smoothstep(p,.03,free+.05)/smoothstep(free,.03,free+.05);return {sheath,out,knife:slide(sheath,out),raised:0};}
  const from=slide(PULLED,clear);
  return {sheath,out:clear,raised,knife:through([key(free,from),key(.35,ACROSS),key(.44,RIDGE),key(.49,RIDGE),key(.59,TEMPER),key(.64,TEMPER),key(.71,NEAR),key(line,slide(RECEIVE,clear))],p)};
}
