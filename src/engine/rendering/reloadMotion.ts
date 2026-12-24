import type {WeaponId} from '../types';

/**
 * 13.11 first-person reload choreography (original timing, see
 * docs/RELOAD_MOTION_13.11.md). Before this, the whole reload was one
 * sin(pi p) bump: the gun canted and came back symmetrically, the same
 * magazine sank 18 cm and rose again, and the support hand went to the well
 * and straight back without ever fetching anything.
 *
 * Now each reload follows the order taught for a magazine change: cant the
 * gun toward the support hand, release the empty magazine (it falls away under
 * gravity and leaves the frame), the support hand drops out of view to fetch a
 * fresh one, brings it up into the well and seats it with a short push (the
 * gun gives with it), returns to the fore-end, and the gun settles back.
 * Revolvers swing the cylinder out, tip the muzzle up to eject and down to
 * load; break actions tip the barrels down; tube and internal magazines load
 * one round per hand trip. Everything is a pure function of the time since
 * the reload started and the reload's actual length, so it is frame-rate
 * independent and replays identically. Cosmetic only.
 */
export type ReloadStyle='magazine'|'pistol'|'revolver'|'round'|'break';
const STYLE:Partial<Record<WeaponId,ReloadStyle>>={
 sheriff:'revolver',classic:'pistol',frenzy:'pistol',ghost:'pistol',bandit:'pistol',
 bucky:'round',marshal:'round',shorty:'break',outlaw:'break',
};
export const reloadStyle=(id:WeaponId):ReloadStyle=>STYLE[id]??'magazine';

/** How far (m) below the well the support hand reaches to fetch (out of frame). */
export const RELOAD_FETCH_DROP=.22;
/** Below this (m) a falling magazine is out of the frame and hidden. */
export const RELOAD_MAGAZINE_GONE=.4;
const GRAVITY=9.81;

/** Viewmodel reload state for one frame. */
export interface ReloadFrame {
 /** 0..1 gun cant toward the support hand (poseViewmodel's `reload` input). */
 cant:number;
 /** Support hand: 0 on its grip, 1 at the magazine well, 2 fetching below the frame (createArms' `reload`). */
 support:number;
 /** Magazine distance (m) below its seat, and whether it is drawn. */
 magazine:number;magazineShown:boolean;
 /** Revolver cylinder: 0 closed, 1 swung out; and its spin (rad). */
 cylinder:number;spin:number;
 /** Extra viewmodel offset (m, rad) added to the pose: the seating push, revolver and break tilts. */
 x:number;y:number;z:number;pitch:number;roll:number;
 /** 13.11: magazine tilt (rad, + swings its base toward the muzzle) about its front lip, and its
 * shift along the bore (m, - toward the muzzle). An AK-pattern magazine rocks out and rocks in. */
 magazineTilt:number;magazineZ:number;
}
const REST:ReloadFrame={cant:0,support:0,magazine:0,magazineShown:true,cylinder:0,spin:0,x:0,y:0,z:0,pitch:0,roll:0,magazineTilt:0,magazineZ:0};
/** Magazines that hook a front lug and rock into the well (AK pattern); the rest go straight in. */
const ROCK_IN=new Set<WeaponId>(['rifleA','warden']);

const clamp01=(x:number)=>x<0?0:x>1?1:x;
const smooth=(a:number,b:number,x:number)=>{const t=clamp01((x-a)/(b-a));return t*t*(3-2*t);};
/** 0 -> 1 -> 0 over [a, b], smooth at both ends. */
const bump=(a:number,b:number,x:number)=>x<=a||x>=b?0:Math.sin(Math.PI*(x-a)/(b-a))**2;

/** Key fractions of a magazine change: hand reaches the well, magazine
 * released, hand at the bottom of the fetch, fresh magazine seated, hand back. */
interface Keys {reach:number;release:number;down:number;up:number;seat:number;back:number;settle:number;cant:number}
const MAGAZINE:Keys={reach:.12,release:.13,down:.34,up:.44,seat:.66,back:.86,settle:.95,cant:.6};
const PISTOL:Keys={reach:.08,release:.09,down:.26,up:.34,seat:.6,back:.78,settle:.92,cant:.5};

/** Reload pose at `elapsed` seconds into a reload lasting `duration` seconds.
 * `rounds` is how many rounds a one-at-a-time reload loads. */
export function reloadFrame(id:WeaponId,elapsed:number,duration:number,rounds=1):ReloadFrame{
 if(!(duration>0)||!(elapsed>0)||elapsed>=duration)return {...REST};
 const p=elapsed/duration,style=reloadStyle(id),f:ReloadFrame={...REST};
 if(style==='round'){
  // One hand trip per round (fetch from below, press it in), the gun canted throughout.
  const n=Math.max(1,Math.round(rounds)),lead=Math.min(.12,duration*.1),u=clamp01((elapsed-lead)/(duration-2*lead))*n,k=u-Math.min(n-1,Math.floor(u));
  f.cant=.8*smooth(0,lead,elapsed)*(1-smooth(duration-lead*1.3,duration,elapsed));
  f.support=smooth(0,lead,elapsed)*(1-smooth(duration-lead,duration,elapsed))+.75*bump(.05,.7,k);
  // Each round is pressed home at about 80 % of its trip; the gun gives a little.
  const push=bump(.72,.95,k);f.y=.003*push;f.z=.004*push;return f;
 }
 if(style==='revolver'){
  // Swing out, muzzle up to eject, muzzle down to load, close with a spin.
  f.cant=.9*smooth(0,.12,p)*(1-smooth(.82,.96,p));
  f.cylinder=smooth(.08,.16,p)*(1-smooth(.74,.8,p));
  f.pitch=.45*bump(.14,.36,p)-.22*bump(.36,.8,p);f.y=.03*bump(.14,.36,p);
  f.support=smooth(.04,.14,p)*(1-smooth(.82,.94,p))+bump(.3,.66,p);
  f.spin=2*Math.PI*smooth(.74,.92,p);
  const close=bump(.75,.84,p);f.roll=.05*close;f.y+=.004*close;return f;
 }
 const K=style==='pistol'?PISTOL:MAGAZINE;
 if(style==='break'){
  // Barrels tip down on the hinge, empties drop out, fresh shells go in, then a flick up closes it.
  const open=smooth(.04,.16,p)*(1-smooth(.74,.82,p));
  f.pitch=-.2*open+.07*bump(.76,.88,p);f.y=.02*open;f.z=.02*open;
  f.cant=.3*smooth(0,.14,p)*(1-smooth(.8,.95,p));
 }else f.cant=K.cant*smooth(0,K.reach,p)*(1-smooth(K.back-.06,K.settle,p))+(1-K.cant)*smooth(0,K.reach*1.4,p)*(1-smooth(K.seat,K.back,p));
 // Support hand: to the well, down out of frame, up with the fresh magazine, back to the grip.
 const fetch=smooth(K.release+.04,K.down,p)*(1-smooth(K.up,K.seat,p));
 f.support=smooth(.01,K.reach,p)*(1-smooth(K.seat+.04,K.back,p))+fetch;
 const rock=ROCK_IN.has(id);
 if(p<(K.down+K.up)/2){
  // The empty one falls freely once released. An AK magazine is first rocked forward off its
  // rear catch (the base swings toward the muzzle about the front lug) and tumbles as it falls.
  const s=Math.max(0,elapsed-K.release*duration);f.magazine=.5*GRAVITY*s*s;
  if(rock){f.magazineTilt=.38*smooth(K.release-.035,K.release+.01,p)+1.2*s;f.magazineZ=-.006*smooth(K.release,K.release+.03,p);}
  // A straight magazine drops clear of the well with a slight forward lean from the hand's flick.
  else f.magazineTilt=.25*s;
 }else{
  f.magazine=RELOAD_FETCH_DROP*fetch;
  if(rock){
   // The fresh one comes up tilted forward, hooks its front lug in the well, then rocks back
   // until the catch clicks: tilt and forward shift close in the last part of the insertion.
   const hook=1-smooth(K.seat-.1,K.seat-.005,p);f.magazineTilt=.34*hook;f.magazineZ=-.008*hook;
  }
 }
 f.magazineShown=f.magazine<RELOAD_MAGAZINE_GONE;
 // Seating: a short upward push into the well that the gun gives with (an AK's rock-in clicks
 // with a smaller push and a little roll from the support hand's twist).
 const seat=bump(K.seat-.02,K.seat+.08,p);f.y+=(rock?.0035:.005)*seat;f.pitch+=.03*seat;if(rock)f.roll+=.025*seat;
 if(style==='magazine'){
  // Tug test on a straight magazine: a short pull down that the catch holds (the gun dips with it).
  if(!rock){const tug=bump(K.seat+.07,K.seat+.13,p);f.magazine+=.0025*tug;f.y-=.003*tug;}
  // Bolt released onto the fresh round: a sharp forward slam the gun shivers with.
  const slam=bump(K.seat+.12,K.seat+.17,p);f.z-=.004*slam;f.roll-=.018*slam;f.pitch+=.012*slam;
 }else if(style==='pistol'){
  // Slide released after the magazine is seated: the slide runs home and the pistol jolts.
  const snap=bump(K.seat+.05,K.seat+.1,p);f.z-=.006*snap;f.pitch-=.02*snap;f.y+=.002*snap;
 }
 // The gun is brought up into the work space so the well is in view: a pistol closer and higher,
 // a long gun higher and toward the centre with the muzzle a little up.
 const work=smooth(0,K.reach*1.3,p)*(1-smooth(K.back,K.settle,p));
 if(style==='pistol'){f.y+=.018*work;f.z+=.04*work;}
 else if(style==='magazine'){f.x-=.03*work;f.y+=.05*work;f.z+=.03*work;f.pitch+=.08*work;}
 return f;
}

/** Rounds a one-at-a-time reload of `duration` seconds loads at `perRound` seconds each. */
export const reloadRounds=(duration:number,perRound:number|undefined)=>perRound?Math.max(1,Math.round(duration/perRound)):1;

/** 13.25: a shot can cut a one-at-a-time reload short. The gun and the support hand then come back over a few frames
 * instead of jumping to the firing pose. A reload that runs to its end is already at rest and is left alone. */
export class ReloadEase{
 private held:ReloadFrame|null=null;private weapon:WeaponId|null=null;
 update(id:WeaponId,frame:ReloadFrame,reloading:boolean,elapsed:number):ReloadFrame{
  if(id!==this.weapon){this.weapon=id;this.held=null;}
  if(reloading){this.held=frame;return frame;}
  const h=this.held;if(!h)return frame;
  const k=Math.exp(-18*Math.max(0,elapsed)),next:ReloadFrame={...frame};
  for(const key of ['cant','support','cylinder','x','y','z','pitch','roll'] as const)next[key]=frame[key]+(h[key]-frame[key])*k;
  this.held=Math.abs(next.cant)<.004&&Math.abs(next.support)<.004&&Math.abs(next.cylinder)<.004?null:next;return next;
 }
}
