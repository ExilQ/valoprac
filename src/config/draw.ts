import type {WeaponId} from '../engine/types';

/**
 * Weapon swap (draw) choreography (13.01). Timing follows VALORANT: the
 * previous weapon leaves at once, the new one takes its full equip time
 * (wiki "Equip time", e.g. 0.75 s sidearms, 1 s rifles, 1.25 s heavies,
 * 1.5 s Operator) and cannot fire until it is ready. The motion itself is an
 * original design shared by sound and picture: the weapon rises into the hip
 * pose, then the action is worked once (slide, charging handle, pump, bolt,
 * break-open, cylinder) at RACK_AT of the equip time, which is when the
 * equip sound plays its rack cue.
 */
export type DrawStyle='rifle'|'smg'|'heavy'|'pistol'|'revolver'|'pump'|'bolt'|'break';
const STYLE:Partial<Record<WeaponId,DrawStyle>>={
 rifleA:'rifle',rifleB:'rifle',sheriff:'revolver',operator:'bolt',
 classic:'pistol',shorty:'break',frenzy:'pistol',ghost:'pistol',bandit:'pistol',
 stinger:'smg',spectre:'smg',bucky:'pump',judge:'rifle',
 bulldog:'rifle',guardian:'rifle',warden:'rifle',marshal:'bolt',outlaw:'break',ares:'heavy',odin:'heavy',
};
export const drawStyle=(id:WeaponId):DrawStyle=>STYLE[id]??'rifle';
/** Fraction of the equip time at which the weapon reaches the hip pose. */
export const RAISE_END:Readonly<Record<DrawStyle,number>>={rifle:.42,smg:.4,heavy:.46,pistol:.38,revolver:.36,pump:.42,bolt:.4,break:.4};
/** Fraction of the equip time at which the action is worked (sound and parts). */
export const RACK_AT:Readonly<Record<DrawStyle,number>>={rifle:.66,smg:.62,heavy:.7,pistol:.6,revolver:.58,pump:.64,bolt:.6,break:.66};

const clamp01=(x:number)=>x<0?0:x>1?1:x;
const smooth=(a:number,b:number,x:number)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};
/** 0 → 1 → 0 over [a, b] with a smooth top. */
const bump=(a:number,b:number,x:number)=>x<=a||x>=b?0:Math.sin(Math.PI*(x-a)/(b-a))**2;
/** Ease out with a small overshoot: the weapon settles into the hands. */
const settle=(x:number)=>{const t=clamp01(x)-1;return 1+2.2*t*t*t+1.2*t*t;};

export interface DrawPose {x:number;y:number;z:number;pitch:number;yaw:number;roll:number;
 /** Moving part travel 0..1 (slide or handle back, pump back, bolt open). */
 action:number}
const REST:DrawPose={x:0,y:0,z:0,pitch:0,yaw:0,roll:0,action:0};

/** Viewmodel offset for draw progress `p` (0 = swap pressed, 1 = ready). `drop` (m) lowers the start further for a
 * gun that sits high at the hip, so its first frame is still below the screen (13.13 audit M67). */
export function drawPose(style:DrawStyle,p:number,drop=0):DrawPose{
 if(!(p<1))return REST;
 const x=clamp01(p),raise=RAISE_END[style],rack=RACK_AT[style],e=settle(x/raise),u=1-e;
 const heavy=style==='heavy'||style==='bolt'?1.15:style==='pistol'||style==='revolver'?.8:1;
 // Rise from below the frame, muzzle low and turned out, canted on its side.
 const pose:DrawPose={x:.05*u*heavy,y:-(.2*heavy+drop)*u,z:.04*u,pitch:-.62*u,yaw:-.28*u,roll:.55*u,action:0};
 // Present the working side, work the action once, then settle.
 const show=bump(raise*.8,.94,x),hit=bump(rack-.015,rack+.07,x);
 switch(style){
  case 'pistol':pose.roll+=.32*show;pose.pitch+=.1*show;pose.action=bump(rack-.09,rack+.03,x);pose.z+=.008*hit;break;
  case 'revolver':pose.roll+=.38*show;pose.pitch+=.06*show;pose.action=smooth(raise,rack+.06,x);break;
  case 'pump':pose.pitch+=.07*show;pose.action=bump(rack-.12,rack+.06,x);pose.z+=.012*hit;pose.pitch-=.025*hit;break;
  case 'bolt':pose.roll+=.24*show;pose.pitch+=.04*show;pose.action=bump(rack-.14,rack+.12,x);pose.z+=.01*hit;break;
  case 'break':pose.pitch+=-.24*bump(raise*.7,rack+.01,x)*(x<rack?1:Math.max(0,1-(x-rack)/.02));pose.y+=.006*hit;pose.pitch+=.03*hit;break;
  case 'heavy':pose.roll+=.18*show;pose.pitch+=.05*show;pose.action=bump(rack-.1,rack+.04,x);pose.y-=.01*hit;pose.z+=.014*hit;break;
  default:pose.roll+=(style==='smg'?.24:.28)*show;pose.pitch+=.05*show;pose.action=bump(rack-.1,rack+.035,x);pose.z+=.01*hit;
 }
 return pose;
}

/** Manual actions worked after every shot (pump on the Bucky, bolt on the
 * Marshal), as travel 0..1 against the time since the shot. The window fits
 * inside each weapon's fire interval (1/1.1 s and 1/1.5 s). */
const CYCLE:Partial<Record<WeaponId,readonly [start:number,end:number]>>={bucky:[.22,.7],marshal:[.16,.56]};
export const cycleAction=(id:WeaponId,sinceShot:number)=>{const c=CYCLE[id];return c?bump(c[0],c[1],sinceShot):0;};
/** 13.13 audit M75: seconds after a shot at which the cycle is fully back (the case leaves there). */
export const cycleBack=(id:WeaponId)=>{const c=CYCLE[id];return c?(c[0]+c[1])/2:null;};
/** Seconds after a shot at which the cycle's sound cues play (back, forward). */
export const cycleCue=(id:WeaponId):readonly [number,number]|null=>{const c=CYCLE[id];return c?[c[0]+.03,(c[0]+c[1])/2+.04]:null;};

/** 13.10 (M47): how long (s) a single shot holds the trigger back, and how long it takes to come forward. An
 * automatic weapon holds it until the next round is due (at most TRIGGER_HOLD_AUTO), so a spray keeps it back. */
export const TRIGGER_HOLD=.06,TRIGGER_RELEASE=.08,TRIGGER_HOLD_AUTO=.25;
/** Trigger press 0..1 against the time since the shot (1 at the back of its travel). */
export const triggerPress=(sinceShot:number,fireRate:number,automatic:boolean)=>{
 if(sinceShot<0)return 0;
 const hold=automatic?Math.max(TRIGGER_HOLD,Math.min(TRIGGER_HOLD_AUTO,1.15/fireRate)):TRIGGER_HOLD;
 if(sinceShot<=hold)return 1;
 const t=Math.min(1,(sinceShot-hold)/TRIGGER_RELEASE);return 1-t*t*(3-2*t);};
