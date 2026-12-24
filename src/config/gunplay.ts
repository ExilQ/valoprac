import type {GunId} from '../engine/types';

/**
 * gunplay-v17 (13.25) recoil. Riot publishes no per-bullet recoil table, so every curve here is this trainer's
 * approximation, built from what is public (docs/GUNPLAY_V17.md lists the sources):
 * - the official patch notes: protected bullets, yaw switch time and chance, running and crouch multipliers;
 * - the total climb of a full spray that players have measured (Vandal 9 deg, Phantom and Bulldog 7.5, Spectre 6,
 *   Stinger 7, Ares 8, Odin 9);
 * - the described shape: straight up first, then a level top that sways to one side and sometimes swings back.
 */
export interface GunplayRecoil {
 /** Sideways limit (deg) the spray sways to on either side once the protected bullets are spent. */
 width:number;
 /** Top of the spray (deg): past the climb's shots a kick only makes up what has settled. Single-kick guns have none. */
 top?:number;
 /** Share of the recoil the hip camera follows. The bullets always follow all of it, and aimed fire follows all of it too. */
 hipFollow:number;
 /** Vertical recoil multiplier while running, and the multiplier of both axes while aiming. */
 run:number;ads:number;
 /** Spread added by the first shots of a spray (deg), before the even pacing. */
 bloomSteps?:readonly number[];
 /** Marshal: the scope drops with every scoped shot. */
 dropScope?:boolean;
}
interface RecoilDesign extends Partial<Omit<GunplayRecoil,'width'|'top'>> {
 /** Total climb (deg) and the shot at which it is reached. */
 climb:number;shots:number;
 /** Curve of the climb: `rise` holds back the first shots, `ease` softens the last ones. */
 rise:number;ease:number;
 /** Sideways step per shot (deg) and the limit it sways to. */
 side:number;width:number;
 protectedBullets?:number;switchTime?:number;switchChance?:number;crouch?:number;
}
const DESIGNS:Record<GunId,RecoilDesign>={
 // Rifles. 13.xx patch notes: Vandal 6 and Phantom 8 protected bullets, 0.6 s and 10 % switches, 1.8x climb while running.
 rifleA:{climb:9,shots:11,rise:.6,ease:.7,side:.62,width:2.7,protectedBullets:6,run:1.8},
 rifleB:{climb:7.5,shots:12,rise:.55,ease:.75,side:.5,width:2.1,protectedBullets:8,run:1.8},
 bulldog:{climb:7.5,shots:10,rise:.6,ease:.7,side:.6,width:2.4,protectedBullets:5,run:1.5},
 guardian:{climb:9,shots:7,rise:0,ease:.6,side:.18,width:.9,protectedBullets:12},
 // 13.09: smoother first bullets; second-bullet error 0.2, third 0.5 (first shot 0.15).
 warden:{climb:8,shots:9,rise:.9,ease:.6,side:.5,width:1.9,protectedBullets:6,run:1.5,bloomSteps:[.05,.3]},
 // Submachine guns. Spectre: 5 protected bullets, 0.28 s switches. Stinger: climbs harder past the third bullet.
 spectre:{climb:6,shots:13,rise:.45,ease:.7,side:.55,width:2.3,protectedBullets:5,switchTime:.28,run:1.8},
 stinger:{climb:7,shots:10,rise:1.1,ease:.55,side:.68,width:2.8,protectedBullets:4,switchTime:.28,switchChance:.15,run:1.5},
 // Machine guns: less sideways recoil after the first 8 bullets, 25 % crouch benefit.
 ares:{climb:8,shots:16,rise:.5,ease:.7,side:.42,width:2.1,protectedBullets:8,crouch:.75,run:1.5},
 odin:{climb:9,shots:18,rise:.45,ease:.7,side:.48,width:2.6,protectedBullets:8,crouch:.75,run:1.5},
 // Sidearms. Frenzy: full recoil and spread by the fifth bullet, 1.5x climb while running.
 classic:{climb:5.2,shots:7,rise:0,ease:.5,side:.12,width:.7,protectedBullets:12},
 frenzy:{climb:7.6,shots:6,rise:.5,ease:.35,side:.75,width:2.5,protectedBullets:4,switchTime:.28,switchChance:.15,run:1.5},
 ghost:{climb:6,shots:7,rise:0,ease:.5,side:.14,width:.8,protectedBullets:13},
 bandit:{climb:9,shots:6,rise:0,ease:.4,side:.16,width:.9,protectedBullets:8},
 sheriff:{climb:13,shots:6,rise:0,ease:.25,side:.16,width:1,protectedBullets:6,crouch:.9},
 shorty:{climb:5.4,shots:2,rise:0,ease:0,side:.2,width:1,protectedBullets:2,hipFollow:1},
 // Shotguns and snipers kick once per shot and settle; the whole view moves with them.
 bucky:{climb:3.2,shots:1,rise:0,ease:0,side:.25,width:1,protectedBullets:5,hipFollow:1},
 judge:{climb:9,shots:5,rise:0,ease:.25,side:.5,width:1.6,protectedBullets:2,hipFollow:1},
 marshal:{climb:2.6,shots:1,rise:0,ease:0,side:.15,width:1,protectedBullets:5,hipFollow:1,dropScope:true},
 // Patch note: "Recoil from 0 to 4.0 after first shot".
 outlaw:{climb:4,shots:1,rise:0,ease:0,side:.2,width:1,protectedBullets:2,hipFollow:1},
 operator:{climb:2.5,shots:1,rise:0,ease:0,side:.05,width:1,protectedBullets:1,hipFollow:1},
};
/** Guns that aim through a magnified optic with its own reticle instead of iron sights. */
export const hasCombatOptic=(id:string)=>id==='warden';
const PATTERN_SHOTS=30;
/** Per-shot [pitch, yaw] steps: the climb spread over its shots, then the kick that holds a level top. Single-kick guns repeat their kick. */
function pattern(d:RecoilDesign):[number,number][]{
 if(d.shots===1)return [[d.climb,d.side]];
 const weight=(i:number)=>{const x=(i+.5)/d.shots;return (x+.08)**d.rise*(1-x)**d.ease;};
 let sum=0;for(let i=0;i<d.shots;i++)sum+=weight(i);
 return Array.from({length:PATTERN_SHOTS},(_,i)=>{
  const pitch=i<d.shots?d.climb*weight(i)/sum:d.climb/d.shots*.8,free=i>=(d.protectedBullets??6);
  // Protected bullets only shiver; the sway proper starts after them.
  return [+pitch.toFixed(3),+(free?d.side:(i%2?-1:1)*d.side*.12).toFixed(3)];});
}
/** Deg the sway moves for one shot: fast across the middle, easing out as it reaches the limit on that side. */
export const swayStep=(sway:number,direction:number,side:number,width:number)=>direction*side*Math.max(0,1-direction*sway/width);

export interface GunplayValues {
 recoil:readonly (readonly [number,number])[];gunplay:GunplayRecoil;protectedBullets:number;yawSwitchTime:number;yawSwitchChance:number;crouchRecoil:number;
}
/** The fields gunplay-v17 replaces on a weapon profile. */
export function gunplayValues(id:GunId,auto:boolean):GunplayValues{
 const d=DESIGNS[id];
 return {recoil:pattern(d),protectedBullets:d.protectedBullets??6,yawSwitchTime:d.switchTime??.6,yawSwitchChance:auto?d.switchChance??.1:0,crouchRecoil:d.crouch??.8,
  gunplay:{width:d.width,...(d.shots>1?{top:d.climb}:{}),hipFollow:d.hipFollow??.5,run:d.run??1,ads:.9,...(d.bloomSteps?{bloomSteps:d.bloomSteps}:{}),...(d.dropScope?{dropScope:true}:{})}};
}
