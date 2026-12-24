import type {WeaponId} from '../types';
import {drawStyle,type DrawStyle} from '../../config/draw';

/**
 * 13.22 gun inspect (the inspect key, F by default) for every gun. Before, only eXiL's FORM STUDY
 * Vandal and Phantom had an inspect (one clip from the GLB); every other gun ignored the key.
 *
 * The flow follows the genre (raise the gun, show one side, turn it over, check the action and the
 * magazine, one flourish of its own, settle back into the hold), but every move here is an original
 * design: no animation is taken from another game. Each kind of gun (the draw styles of
 * config/draw.ts) has its own plan:
 *
 * - rifle: the muzzle swung across to show the left side, then the gun rolled to bring the right side
 *   (ejection port, charging handle) up to the eye, a press check on the charging handle, a magazine
 *   check with the support hand (out a few centimetres, a look, a tap home), then a snap to ready.
 * - smg: quicker; the support hand lets go, the gun turns on its side in one hand, a press check, then
 *   the support hand comes back and rocks the magazine.
 * - heavy: the weight shows: a dip, a slow heft onto its side, the charging handle run, a settle bounce.
 * - pistol: the support hand leaves, both flats (muzzle swung left, then right), a press check on the slide, a toss with a full roll
 *   about the bore caught in the same hand, then two hands again.
 * - revolver: the cylinder swings out and spins, the muzzle tips up to look through it, a wrist flick
 *   closes it, then an end-over-end toss.
 * - pump: both sides, the pump racked half way and slammed home, a look down the loading port.
 * - bolt: the scope side raised to the eye line, the bolt lifted and drawn a little, then a heft.
 * - break: the gun tipped down as on the hinge, snapped shut with a flick, both sides.
 *
 * Every value is a pure function of the inspect progress, so it is frame-rate independent. Cosmetic
 * only: the simulation never sees it, and firing, aiming, reloading or a weapon swap ends it.
 */
export type GunInspectStyle=DrawStyle;
export const GUN_INSPECT_SECONDS:Readonly<Record<GunInspectStyle,number>>={
 rifle:5.2,smg:4.8,heavy:5.6,pistol:4.6,revolver:5.2,pump:5,bolt:5.4,break:4.8};
export const gunInspectStyle=(id:WeaponId):GunInspectStyle=>drawStyle(id);
export const gunInspectSeconds=(id:WeaponId)=>GUN_INSPECT_SECONDS[gunInspectStyle(id)];
/** Inspect progress at `time` for an inspect of `id` started at `start`, or null outside it. */
export function gunInspectPhase(id:WeaponId,start:number|null,time:number):number|null{
 if(id==='knife'||start===null||!Number.isFinite(start)||!Number.isFinite(time))return null;
 const p=(time-start)/gunInspectSeconds(id);return p>=0&&p<1?p:null;
}

/** x, y, z (m) then pitch, yaw, roll (rad). */
export type Pose6=[number,number,number,number,number,number];
/** One inspect frame. */
export interface GunInspectFrame {
 /** Added to the whole viewmodel (shoulders included), like the reload cant: brings the gun in. */
 view:Pose6;
 /** The gun alone, turned about its hold point (between the hands); the hands follow it. */
 gun:Pose6;
 /** While tossed: the gun's offset from the hands (lift in m, turns about its own centre in rad). */
 toss:Pose6|null;
 /** Dominant hand opening 0..1 (fingers off the grip for a toss). */
 release:number;
 /** Moving action 0..1 (slide, charging handle, pump, bolt knob) and the operator's bolt cycle 0..1. */
 action:number;bolt:number;
 /** Support hand as createArms' reload input: 0 on its grip, 1 at the magazine well, 2 below the frame. */
 support:number;
 /** Magazine: drop below its seat (m) and tilt about its front lip (rad). */
 magazine:number;magazineTilt:number;
 /** Revolver: cylinder swing 0..1 and its spin (rad). */
 cylinder:number;spin:number;
}
const ZERO:Pose6=[0,0,0,0,0,0];
export const GUN_INSPECT_REST:GunInspectFrame={view:ZERO,gun:ZERO,toss:null,release:0,action:0,bolt:0,support:0,magazine:0,magazineTilt:0,cylinder:0,spin:0};

const clamp01=(x:number)=>x<0?0:x>1?1:x;
const smooth=(a:number,b:number,x:number)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};
/** 0 → 1 → 0 over [a, b], smooth at both ends. */
const bump=(a:number,b:number,x:number)=>x<=a||x>=b?0:Math.sin(Math.PI*(x-a)/(b-a))**2;
/** Up over [a, b], held, down over [c, d]. */
const hold=(a:number,b:number,c:number,d:number,x:number)=>smooth(a,b,x)*(1-smooth(c,d,x));
/** A short jolt that rings out (a tap home, a slam): 0 before `at`, peaks soon after, settles by `at + length`. */
const jolt=(at:number,length:number,x:number)=>{if(x<=at||x>=at+length)return 0;const u=(x-at)/length;return Math.sin(u*Math.PI*2.5)*(1-u)**2*1.6;};

interface Key {t:number;v:Pose6}
/** Keyed track with smooth tangents (Catmull-Rom scaled to the key spacing), still at both ends, so the
 * gun keeps moving through a key instead of stopping at each one. */
export function sampleTrack(keys:readonly Key[],p:number):Pose6{
 if(p<=keys[0].t)return [...keys[0].v];
 const last=keys[keys.length-1];if(p>=last.t)return [...last.v];
 let i=0;while(i<keys.length-2&&p>keys[i+1].t)i++;
 const a=keys[i],b=keys[i+1],h=b.t-a.t,u=(p-a.t)/h,u2=u*u,u3=u2*u;
 const h00=2*u3-3*u2+1,h10=u3-2*u2+u,h01=-2*u3+3*u2,h11=u3-u2;
 const slope=(k:number,j:number)=>{if(k<=0||k>=keys.length-1)return 0;const l=keys[k-1],r=keys[k+1];return (r.v[j]-l.v[j])/(r.t-l.t);};
 const out:Pose6=[0,0,0,0,0,0];
 for(let j=0;j<6;j++)out[j]=h00*a.v[j]+h10*h*slope(i,j)+h01*b.v[j]+h11*h*slope(i+1,j);
 return out;
}
const k=(t:number,v:Pose6):Key=>({t,v});
/** A held view with a little life in it: the same pose nudged by `d` (m, rad). */
const drift=(t:number,v:Pose6,d:Pose6):Key=>k(t,v.map((x,i)=>x+d[i]) as Pose6);
const add=(a:Pose6,b:Pose6):Pose6=>a.map((x,i)=>x+b[i]) as Pose6;

interface Plan {view:readonly Key[];gun:readonly Key[];extra:(p:number,f:GunInspectFrame)=>void}

// Shared beats. The view brings the gun in toward the centre and the eye; the gun turns about its hold.
const IN:Pose6=[-.055,.035,.05,.05,.05,-.04];
const WINDUP:Pose6=[.006,-.012,.012,-.04,.02,.03];
const SETTLE:Pose6=[.002,-.006,.004,-.015,0,.01];

// Rifle: the camera sits up and to the left of a hip gun, so swinging the muzzle across shows the left
// side and rolling the top away brings the right side up; then the press check with the gun canted, the
// magazine check, a snap back to ready with a small overshoot. (R_RIGHT is the turn to the right.)
const R_RIGHT:Pose6=[-.01,.012,.01,.12,.52,-.42];
const R_LEFT:Pose6=[.004,.02,.02,.12,.08,.8];
const R_CHECK:Pose6=[0,.004,.004,.06,.18,.55];
const R_MAG:Pose6=[0,-.004,.006,-.04,.12,.5];
const RIFLE:Plan={
 view:[k(0,ZERO),k(.045,WINDUP),k(.15,IN),drift(.3,IN,[.004,.004,0,.01,0,0]),k(.42,add(IN,[-.006,.006,.004,.02,-.02,0])),
  drift(.58,IN,[0,-.004,0,0,.01,0]),k(.76,add(IN,[0,-.006,0,-.02,0,0])),k(.86,[-.01,.01,.01,.03,0,-.02]),k(.92,SETTLE),k(1,ZERO)],
 gun:[k(0,ZERO),k(.05,[0,0,0,-.03,.02,.05]),k(.16,R_RIGHT),drift(.28,R_RIGHT,[0,.004,0,.03,.04,-.04]),k(.42,R_LEFT),drift(.5,R_LEFT,[0,0,0,.02,-.03,.04]),
  k(.58,R_CHECK),drift(.64,R_CHECK,[0,0,0,0,.02,.03]),k(.7,R_MAG),drift(.8,R_MAG,[0,0,0,.02,.02,-.04]),k(.87,[0,.006,0,.05,.02,-.06]),k(.93,[0,0,0,-.012,0,.01]),k(1,ZERO)],
 extra(p,f){f.action=.38*bump(.6,.68,p);f.support=1.05*hold(.66,.71,.82,.87,p);
  f.magazine=.032*hold(.71,.74,.79,.825,p);f.magazineTilt=.1*hold(.71,.74,.79,.825,p);
  const tap=jolt(.825,.06,p);f.gun=add(f.gun,[0,.004*tap,0,.025*tap,0,0]);}
};
// SMG: one-handed turn on its side, press check, support hand back and a magazine rock.
const S_SIDE:Pose6=[-.006,.016,.01,.16,.42,-.75];
const S_TOP:Pose6=[0,.026,.014,.38,.2,.3];
const S_MAG:Pose6=[0,0,.006,-.02,.14,.45];
const SMG:Plan={
 view:[k(0,ZERO),k(.04,WINDUP),k(.13,IN),drift(.3,IN,[.004,.006,0,.012,0,0]),k(.46,add(IN,[-.004,.008,.006,.03,-.02,0])),drift(.62,IN,[0,-.004,0,0,.01,0]),
  k(.78,add(IN,[0,-.004,0,-.015,0,0])),k(.88,[-.008,.008,.008,.02,0,-.015]),k(.93,SETTLE),k(1,ZERO)],
 gun:[k(0,ZERO),k(.05,[0,0,0,-.03,.02,.05]),k(.15,S_SIDE),drift(.27,S_SIDE,[0,.004,0,.02,.04,-.05]),k(.4,S_TOP),drift(.5,S_TOP,[0,0,0,.03,-.02,.04]),
  k(.6,[0,.006,.004,.08,.2,-.3]),k(.7,S_MAG),drift(.8,S_MAG,[0,0,0,.02,.02,-.05]),k(.88,[0,.006,0,.05,.02,-.05]),k(.94,[0,0,0,-.012,0,.01]),k(1,ZERO)],
 extra(p,f){f.support=2*hold(.06,.14,.6,.68,p)+hold(.68,.72,.81,.86,p);f.action=.4*bump(.5,.58,p);
  f.magazine=.022*hold(.72,.75,.79,.815,p);f.magazineTilt=.16*bump(.72,.82,p);
  const tap=jolt(.815,.06,p);f.gun=add(f.gun,[0,.004*tap,0,.02*tap,0,0]);}
};
// Heavy: a dip under the weight, a slow heft onto its side, the charging handle, a settle bounce.
const H_IN:Pose6=[-.04,.022,.035,.03,.04,-.05];
const H_SIDE:Pose6=[-.006,.006,.008,.08,.4,-.5];
const H_OVER:Pose6=[0,.012,.014,.1,.12,.7];
const HEAVY:Plan={
 view:[k(0,ZERO),k(.06,[.006,-.026,.014,-.07,.02,.04]),k(.2,H_IN),drift(.36,H_IN,[.004,-.004,0,0,0,0]),k(.5,add(H_IN,[-.004,.004,.004,.02,-.01,0])),
  drift(.66,H_IN,[0,-.006,0,-.01,0,0]),k(.8,add(H_IN,[0,-.01,0,-.02,0,0])),k(.88,[.004,-.014,.006,-.04,0,.02]),k(.94,[0,.004,0,.01,0,0]),k(1,ZERO)],
 gun:[k(0,ZERO),k(.07,[0,-.004,0,-.05,.02,.06]),k(.22,H_SIDE),drift(.36,H_SIDE,[0,.004,0,.02,.03,-.03]),k(.52,H_OVER),drift(.62,H_OVER,[0,0,0,.02,-.02,.04]),
  k(.72,[0,0,0,.02,.16,.3]),drift(.8,[0,0,0,.02,.16,.3],[0,0,0,0,.02,.02]),k(.89,[0,-.004,0,-.03,.02,-.03]),k(.95,[0,.002,0,.01,0,0]),k(1,ZERO)],
 extra(p,f){f.action=hold(.7,.74,.78,.8,p);const slam=jolt(.8,.06,p);f.gun=add(f.gun,[0,0,.006*slam,.02*slam,0,0]);}
};
// Pistol: support hand away, both flats, press check, a toss with a full roll about the bore.
const P_IN:Pose6=[-.03,.03,.06,.06,.03,-.02];
const P_RIGHT:Pose6=[0,.01,.008,.1,.55,-.35];
const P_LEFT:Pose6=[0,.016,.012,.12,-.56,.28];
const P_CHECK:Pose6=[0,.006,.004,.04,.25,.35];
const PISTOL:Plan={
 view:[k(0,ZERO),k(.045,WINDUP),k(.14,P_IN),drift(.3,P_IN,[.004,.004,0,.01,0,0]),k(.46,add(P_IN,[-.004,.004,.004,.02,-.02,0])),drift(.6,P_IN,[0,0,0,0,.01,0]),
  k(.68,add(P_IN,[0,.004,0,.02,0,0])),drift(.8,P_IN,[0,-.002,0,-.01,0,0]),k(.89,[-.008,.01,.01,.02,0,-.01]),k(.94,SETTLE),k(1,ZERO)],
 gun:[k(0,ZERO),k(.05,[0,0,0,-.04,.02,.06]),k(.15,P_RIGHT),drift(.28,P_RIGHT,[0,.004,0,.03,.04,-.04]),k(.41,P_LEFT),drift(.5,P_LEFT,[0,0,0,.02,-.03,.05]),
  k(.57,P_CHECK),drift(.62,P_CHECK,[0,0,0,0,.02,.02]),k(.67,[0,.01,0,.12,.08,0]),k(.8,[0,.01,0,.1,.06,0]),k(.88,[0,.006,0,.05,.02,-.04]),k(.94,[0,0,0,-.012,0,.01]),k(1,ZERO)],
 extra(p,f){f.support=2*hold(.05,.13,.86,.94,p);f.action=.42*bump(.57,.65,p);
  f.toss=toss(p,.67,.8,[0,.15,.02],[0,0,Math.PI*2]);f.release=bump(.655,.815,p);
  const catchJolt=jolt(.8,.05,p);f.gun=add(f.gun,[0,-.005*catchJolt,0,-.03*catchJolt,0,0]);}
};
// Revolver: cylinder out and spun, a look through it, flicked shut, then an end-over-end toss.
const V_IN:Pose6=[-.03,.03,.06,.06,.03,-.02];
const V_OPEN:Pose6=[0,.008,.006,.05,.35,.55];
const V_LOOK:Pose6=[0,.02,.01,.5,.1,.3];
const REVOLVER:Plan={
 view:[k(0,ZERO),k(.045,WINDUP),k(.14,V_IN),drift(.3,V_IN,[.004,.004,0,.01,0,0]),k(.44,add(V_IN,[-.004,.006,.006,.02,-.02,0])),k(.54,V_IN),
  k(.66,add(V_IN,[0,.004,0,.02,0,0])),drift(.8,V_IN,[0,-.002,0,-.01,0,0]),k(.89,[-.008,.01,.01,.02,0,-.01]),k(.94,SETTLE),k(1,ZERO)],
 gun:[k(0,ZERO),k(.05,[0,0,0,-.04,.02,.06]),k(.16,V_OPEN),drift(.3,V_OPEN,[0,.004,0,.03,.03,-.03]),k(.42,V_LOOK),drift(.5,V_LOOK,[0,0,0,.03,-.02,0]),
  k(.55,[0,.004,0,-.04,.15,.2]),k(.605,[0,.008,0,.08,.45,-.38]),k(.66,[0,.012,0,.14,.06,0]),k(.8,[0,.012,0,.1,.06,0]),k(.88,[0,.006,0,.05,.02,-.04]),k(.94,[0,0,0,-.012,0,.01]),k(1,ZERO)],
 extra(p,f){f.support=2*hold(.05,.13,.86,.94,p);f.cylinder=hold(.08,.16,.53,.56,p);
  // Spun by the thumb once it is out, coasting down; the closing flick turns it on to the next chamber.
  const s=clamp01((p-.18)/.32);f.spin=Math.PI*2*1.6*(1-(1-s)**2)+Math.PI/3*smooth(.53,.58,p);
  const flick=jolt(.545,.07,p);f.gun=add(f.gun,[0,0,0,.02*flick,0,.12*flick]);
  // A long revolver finishes its turn high, so the barrel never comes down through the open hand.
  f.toss=toss(p,.66,.8,[0,.19,.03],[-Math.PI*2,0,0],.1,.7);f.release=bump(.645,.815,p);
  const catchJolt=jolt(.8,.05,p);f.gun=add(f.gun,[0,-.005*catchJolt,0,-.03*catchJolt,0,0]);}
};
// Pump: both sides, the pump half way back and slammed home, a look down the loading port.
const U_RIGHT:Pose6=[-.008,.012,.01,.1,.48,-.4];
const U_PORT:Pose6=[0,.016,.016,.12,.1,.95];
const PUMP:Plan={
 view:[k(0,ZERO),k(.045,WINDUP),k(.15,IN),drift(.3,IN,[.004,.004,0,.01,0,0]),k(.44,add(IN,[-.006,.006,.004,.02,-.02,0])),drift(.6,IN,[0,-.004,0,0,.01,0]),
  k(.76,add(IN,[0,-.004,0,-.01,0,0])),k(.86,[-.01,.01,.01,.03,0,-.02]),k(.92,SETTLE),k(1,ZERO)],
 gun:[k(0,ZERO),k(.05,[0,0,0,-.03,.02,.05]),k(.16,U_RIGHT),drift(.3,U_RIGHT,[0,.004,0,.03,.04,-.04]),k(.44,U_PORT),drift(.55,U_PORT,[0,0,0,.02,-.03,.04]),
  k(.64,[0,0,0,.02,.14,.25]),drift(.78,[0,0,0,.02,.14,.25],[0,0,0,-.02,.02,.02]),k(.87,[0,.006,0,.05,.02,-.06]),k(.93,[0,0,0,-.012,0,.01]),k(1,ZERO)],
 extra(p,f){f.action=.5*hold(.66,.7,.73,.75,p);const slam=jolt(.75,.06,p);f.gun=add(f.gun,[0,0,-.008*slam,-.02*slam,0,0]);}
};
// Bolt: the scope side raised toward the eye line, the bolt lifted and drawn a little, then a heft.
const B_IN:Pose6=[-.05,.03,.045,.04,.04,-.04];
const B_SCOPE:Pose6=[-.006,.02,.012,.1,.42,-.3];
const B_UNDER:Pose6=[0,.01,.014,.1,.12,.8];
const BOLT:Plan={
 view:[k(0,ZERO),k(.05,WINDUP),k(.17,B_IN),drift(.34,B_IN,[.004,.004,0,.01,0,0]),k(.48,add(B_IN,[-.004,.006,.004,.02,-.02,0])),drift(.62,B_IN,[0,-.004,0,0,.01,0]),
  k(.78,add(B_IN,[0,-.006,0,-.02,0,0])),k(.88,[-.008,.004,.008,.02,0,-.02]),k(.94,SETTLE),k(1,ZERO)],
 gun:[k(0,ZERO),k(.06,[0,0,0,-.03,.02,.05]),k(.18,B_SCOPE),drift(.32,B_SCOPE,[0,.004,0,.03,.04,-.04]),k(.46,B_UNDER),drift(.55,B_UNDER,[0,0,0,.02,-.03,.04]),
  k(.64,[0,0,0,.03,.18,.25]),drift(.78,[0,0,0,.03,.18,.25],[0,0,0,0,.02,.02]),k(.86,[0,-.004,0,-.03,.02,-.04]),k(.93,[0,.002,0,.01,0,0]),k(1,ZERO)],
 extra(p,f){const open=hold(.64,.69,.75,.8,p);f.action=.5*open;f.bolt=.36*open;
  const close=jolt(.79,.06,p);f.gun=add(f.gun,[0,0,-.004*close,.015*close,0,0]);}
};
// Break: tipped down as if on the hinge for a look in, snapped shut, then both sides.
const K_IN:Pose6=[-.04,.03,.05,.04,.04,-.03];
const K_OPEN:Pose6=[0,-.008,.01,-.12,.18,.16];
/** The tip down comes mostly from the whole viewmodel, so a long stock does not swing up into the eye. */
const K_TIP:Pose6=[-.04,.012,.045,-.12,.04,-.03];
const K_RIGHT:Pose6=[-.008,.012,.01,.12,.5,-.4];
const K_LEFT:Pose6=[0,.016,.014,.12,.1,.85];
const BREAK:Plan={
 view:[k(0,ZERO),k(.045,WINDUP),k(.14,K_TIP),drift(.3,K_TIP,[.004,-.004,0,0,0,0]),k(.4,add(K_IN,[0,.006,0,.02,0,0])),drift(.58,K_IN,[-.004,.004,.004,.01,-.01,0]),
  k(.74,add(K_IN,[0,-.004,0,-.01,0,0])),k(.86,[-.008,.01,.01,.03,0,-.02]),k(.92,SETTLE),k(1,ZERO)],
 gun:[k(0,ZERO),k(.05,[0,0,0,-.04,.02,.05]),k(.16,K_OPEN),drift(.3,K_OPEN,[0,0,0,-.03,.03,-.03]),k(.36,[0,.008,0,.1,.1,.05]),k(.5,K_RIGHT),
  drift(.6,K_RIGHT,[0,.004,0,.03,.03,-.03]),k(.72,K_LEFT),drift(.8,K_LEFT,[0,0,0,.02,-.03,.04]),k(.88,[0,.006,0,.05,.02,-.05]),k(.94,[0,0,0,-.012,0,.01]),k(1,ZERO)],
 extra(p,f){f.support=hold(.08,.14,.3,.36,p);const snap=jolt(.33,.07,p);f.gun=add(f.gun,[0,.004*snap,0,.06*snap,0,0]);}
};
/** A toss between `from` and `to`: up by `lift` (m, hand space) on a ballistic arc and turned by `turn`
 * (rad about the gun's own x, y, z) on the way, back in the hand at `to`. */
function toss(p:number,from:number,to:number,lift:[number,number,number],turn:[number,number,number],t0=.16,t1=.88):Pose6|null{
 if(p<=from||p>=to)return null;
 // The turn waits until the gun is clear of the opening fingers, and ends before the catch.
 const u=(p-from)/(to-from),arc=4*u*(1-u),r=smooth(t0,t1,u);
 return [lift[0]*arc,lift[1]*arc,lift[2]*arc,turn[0]*r,turn[1]*r,turn[2]*r];
}
export const GUN_INSPECT_PLANS:Readonly<Record<GunInspectStyle,Plan>>={rifle:RIFLE,smg:SMG,heavy:HEAVY,pistol:PISTOL,revolver:REVOLVER,pump:PUMP,bolt:BOLT,break:BREAK};

/** The inspect frame of `id` at progress `p` (0..1); outside that range the rest frame. */
export function gunInspectFrame(id:WeaponId,p:number):GunInspectFrame{
 if(!(p>0&&p<1)||id==='knife')return {...GUN_INSPECT_REST};
 const plan=GUN_INSPECT_PLANS[gunInspectStyle(id)];
 const f:GunInspectFrame={...GUN_INSPECT_REST,view:sampleTrack(plan.view,p),gun:sampleTrack(plan.gun,p)};
 plan.extra(p,f);return f;
}
