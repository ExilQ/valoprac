import type {ReferenceSpread} from './valorantReference';

/**
 * 12.50 arsenal: every VALORANT firearm beyond the original four.
 *
 * Official values come from the VALORANT Wiki weapon pages (wiki.playvalorant.com,
 * read 2026-12-06): cost, fire mode and rate, alternate fire, magazine, reserve,
 * reload, equip (Normal), run speed, ADS movement multiplier, wall penetration,
 * per-range head/body/leg damage, pellets and the "Spread values" tables.
 * Recoil curves and bloom pacing are not published; they are this trainer's
 * provisional designs per weapon class (marked `provisional` in the docs).
 * See docs/ARSENAL_12.50.md.
 *
 * Kept apart from WEAPONS so recordings made before 12.50 keep their
 * calibration fingerprint; rules arsenal-v14 add these profiles.
 */
export type ArsenalId='classic'|'shorty'|'frenzy'|'ghost'|'bandit'|'stinger'|'spectre'|'bucky'|'judge'|'bulldog'|'guardian'|'warden'|'marshal'|'outlaw'|'ares'|'odin';
export const ARSENAL_IDS:readonly ArsenalId[]=['classic','shorty','frenzy','ghost','bandit','stinger','spectre','bucky','judge','bulldog','guardian','warden','marshal','outlaw','ares','odin'];
export type WeaponCategory='sidearm'|'smg'|'shotgun'|'rifle'|'sniper'|'heavy';

/** Right-click behaviour. 'ads' zooms (scoped weapons draw a scope); 'burst'
 * zooms and fires a fixed burst; 'pellets' fires a spread shot (Classic);
 * 'airburst' fires a canister that splits into pellets after a distance (Bucky). */
export interface AltFire {
 kind:'ads'|'burst'|'pellets'|'airburst';
 zoom?:number;
 /** Rounds (or bursts / alt shots) per second in this mode. */
 rate:number;
 /** Burst: rounds per burst and the rate inside a burst. */
 burst?:{count:number;rate:number};
 pellets?:number;
 /** Airburst: detonation distance and the damage of a canister that hits first. */
 detonate?:number;canister?:{head:number;body:number;leg:number};
 /** Spread table for this mode (first, max, crouch multiplier). */
 spread?:{first:number;max:number;crouch:number};
 scope?:boolean;
 /** Outlaw (13.01): scoped follow-up shot fired before recovery adds this spread (deg). */
 followUp?:number;
}
export interface ArsenalSpec {
 id:ArsenalId;name:string;category:WeaponCategory;cost:number;
 fireMode:'auto'|'semi';rate:number;
 magazine:number;reserve:number;reload:number;
 /** Per-round reload (Bucky, Marshal) or the 1- and 2-round times (Outlaw). */
 reloadPerRound?:number;reloadByMissing?:readonly number[];
 equip:number;run:number;adsMove:number;
 penetration:'low'|'medium'|'high';
 damage:readonly {to:number;head:number;body:number;leg:number}[];
 pellets?:number;
 /** Official spread table: [first, crouched first, max, crouched max, crouch-move, walk, run, air]. */
 spread:readonly [number,number,number,number,number,number,number,number];
 alt?:AltFire;
 silenced?:boolean;
 /** Odin: fire rate climbs while the trigger is held (provisional duration). */
 spinUp?:{from:number;to:number;seconds:number};
 /** Ares: spread tightens from first to max over this many rounds. */
 tightenShots?:number;
 /** Provisional recoil design: kick per round, climb, peak round, sideways drift. */
 recoil:{kick:number;climb:number;peak:number;side:number;sideFrom:number;tail:number};
}

export const ARSENAL_SPECS:Readonly<Record<ArsenalId,ArsenalSpec>>={
 classic:{id:'classic',name:'클래식',category:'sidearm',cost:0,fireMode:'semi',rate:6.75,magazine:12,reserve:36,reload:1.75,equip:.75,run:5.73,adsMove:1,penetration:'low',
  damage:[{to:30,head:78,body:26,leg:22.1},{to:Infinity,head:66,body:22,leg:18.7}],spread:[.4,.3,1.8,1.35,.5,1.1,2.3,7],
  alt:{kind:'pellets',rate:2.22,pellets:3,spread:{first:1.9,max:5.78,crouch:.9}},
  recoil:{kick:.55,climb:.05,peak:4,side:.06,sideFrom:3,tail:.7}},
 shorty:{id:'shorty',name:'쇼티',category:'sidearm',cost:300,fireMode:'semi',rate:3,magazine:2,reserve:6,reload:1.75,equip:.75,run:5.4,adsMove:1,penetration:'low',
  damage:[{to:7,head:22,body:11,leg:9.35},{to:15,head:12,body:6,leg:5.1},{to:Infinity,head:6,body:3,leg:2.55}],pellets:15,spread:[4,3.4,4,3.4,.5,1,2,4],
  recoil:{kick:2.6,climb:0,peak:1,side:.2,sideFrom:0,tail:2.6}},
 frenzy:{id:'frenzy',name:'프렌지',category:'sidearm',cost:450,fireMode:'auto',rate:10,magazine:15,reserve:45,reload:1.5,equip:1,run:5.73,adsMove:1,penetration:'low',
  damage:[{to:20,head:78,body:26,leg:22.1},{to:Infinity,head:63,body:21,leg:17.85}],spread:[.65,.55,1.7,1.45,.5,.8,2,7],
  recoil:{kick:.3,climb:.07,peak:6,side:.28,sideFrom:4,tail:.45}},
 ghost:{id:'ghost',name:'고스트',category:'sidearm',cost:500,fireMode:'semi',rate:6.75,magazine:13,reserve:39,reload:1.5,equip:.75,run:5.73,adsMove:1,penetration:'medium',silenced:true,
  damage:[{to:30,head:105,body:30,leg:25.5},{to:Infinity,head:87.5,body:25,leg:21.25}],spread:[.3,.23,1.65,1.24,.5,1.1,2.3,7],
  recoil:{kick:.72,climb:.06,peak:4,side:.08,sideFrom:3,tail:.95}},
 bandit:{id:'bandit',name:'밴딧',category:'sidearm',cost:600,fireMode:'semi',rate:5.1,magazine:8,reserve:24,reload:1.5,equip:.75,run:5.4,adsMove:1,penetration:'medium',
  damage:[{to:10,head:152,body:39,leg:33},{to:30,head:128,body:39,leg:33},{to:Infinity,head:112,body:34,leg:28}],spread:[.275,.21,1.97,1.48,.5,1.2,2.7,7],
  recoil:{kick:1.15,climb:.08,peak:3,side:.1,sideFrom:2,tail:1.35}},
 stinger:{id:'stinger',name:'스팅어',category:'smg',cost:1100,fireMode:'auto',rate:16,magazine:20,reserve:60,reload:2.25,equip:.75,run:5.73,adsMove:.76,penetration:'low',
  damage:[{to:15,head:67.5,body:27,leg:22.95},{to:Infinity,head:57,body:23,leg:19.55}],spread:[.65,.55,1.5,1.28,.15,1,2.5,10],
  alt:{kind:'burst',zoom:1.15,rate:2.118,burst:{count:4,rate:18},spread:{first:.35,max:2.74,crouch:.75}},
  recoil:{kick:.16,climb:.025,peak:8,side:.24,sideFrom:6,tail:.3}},
 spectre:{id:'spectre',name:'스펙터',category:'smg',cost:1600,fireMode:'auto',rate:13.33,magazine:30,reserve:90,reload:2.25,equip:.75,run:5.73,adsMove:.76,penetration:'low',silenced:true,
  damage:[{to:15,head:78,body:26,leg:22.1},{to:30,head:66,body:22,leg:18.7},{to:Infinity,head:60,body:20,leg:17}],spread:[.4,.34,1.4,1.19,.15,1,2.5,10],
  alt:{kind:'ads',zoom:1.15,rate:12,spread:{first:.25,max:1.25,crouch:.85}},
  recoil:{kick:.14,climb:.022,peak:9,side:.2,sideFrom:7,tail:.28}},
 bucky:{id:'bucky',name:'버키',category:'shotgun',cost:850,fireMode:'semi',rate:1.1,magazine:5,reserve:10,reload:2.5,reloadPerRound:.5,equip:1,run:5.06,adsMove:1,penetration:'low',
  damage:[{to:8,head:34,body:17,leg:14},{to:12,head:26,body:13,leg:11.05},{to:Infinity,head:18,body:9,leg:7.65}],pellets:15,spread:[3,2.55,3,2.55,.5,1,2,4],
  alt:{kind:'airburst',rate:1.1,pellets:5,detonate:7.5,canister:{head:40,body:20,leg:15},spread:{first:0,max:0,crouch:1}},
  recoil:{kick:3,climb:0,peak:1,side:.25,sideFrom:0,tail:3}},
 judge:{id:'judge',name:'저지',category:'shotgun',cost:1850,fireMode:'auto',rate:3.5,magazine:5,reserve:15,reload:2.2,equip:1,run:5.06,adsMove:1,penetration:'low',
  damage:[{to:10,head:34,body:17,leg:14.45},{to:15,head:20,body:10,leg:8.5},{to:Infinity,head:14,body:7,leg:5.95}],pellets:12,spread:[2.5,2.12,4,3.4,.5,1,2,4],
  recoil:{kick:1.3,climb:.15,peak:4,side:.2,sideFrom:1,tail:1.7}},
 bulldog:{id:'bulldog',name:'불독',category:'rifle',cost:2050,fireMode:'auto',rate:10,magazine:24,reserve:72,reload:2.5,equip:1,run:5.4,adsMove:.76,penetration:'medium',
  damage:[{to:Infinity,head:115.5,body:35,leg:29.75}],spread:[.3,.26,1.25,1.06,.8,3,6,10],
  alt:{kind:'burst',zoom:1.25,rate:2.105,burst:{count:3,rate:13.333},spread:{first:.1,max:1.5,crouch:.8}},
  recoil:{kick:.22,climb:.06,peak:7,side:.3,sideFrom:5,tail:.5}},
 guardian:{id:'guardian',name:'가디언',category:'rifle',cost:2250,fireMode:'semi',rate:5.25,magazine:12,reserve:36,reload:2.5,equip:1,run:5.4,adsMove:.76,penetration:'high',
  damage:[{to:Infinity,head:195,body:65,leg:48.75}],spread:[.1,.09,1.58,1.34,.8,3,6,10],
  alt:{kind:'ads',zoom:1.5,rate:5.25,spread:{first:0,max:1.48,crouch:.85}},
  recoil:{kick:1.05,climb:.05,peak:3,side:.08,sideFrom:2,tail:1.2}},
 // 13.11: 7 rounds/sec hip and ADS, high penetration (patch notes via the user's 13.11 summary; wiki infobox still lists ADS 6.5).
 warden:{id:'warden',name:'워든',category:'rifle',cost:2900,fireMode:'auto',rate:7,magazine:18,reserve:36,reload:2.5,equip:1,run:5.4,adsMove:.76,penetration:'high',
  damage:[{to:Infinity,head:200,body:50,leg:42}],spread:[.15,.13,1,.85,.8,3,6,10],
  alt:{kind:'ads',zoom:2,rate:7,spread:{first:.04,max:1.02,crouch:.85}},
  recoil:{kick:.3,climb:.08,peak:6,side:.24,sideFrom:6,tail:.55}},
 marshal:{id:'marshal',name:'마샬',category:'sniper',cost:950,fireMode:'semi',rate:1.5,magazine:5,reserve:15,reload:2.5,reloadPerRound:.5,equip:1.25,run:5.4,adsMove:.9,penetration:'medium',
  damage:[{to:Infinity,head:202,body:101,leg:85.85}],spread:[1,.9,1,.9,7.5,10,15,20],
  alt:{kind:'ads',zoom:3.5,rate:1.2,scope:true,spread:{first:0,max:0,crouch:1}},
  recoil:{kick:2.2,climb:0,peak:1,side:.15,sideFrom:0,tail:2.2}},
 outlaw:{id:'outlaw',name:'아웃로',category:'sniper',cost:2400,fireMode:'semi',rate:2.75,magazine:2,reserve:10,reload:3.8,reloadByMissing:[2.3,3.8],equip:1.25,run:5.4,adsMove:.8,penetration:'high',
  damage:[{to:Infinity,head:238,body:140,leg:119}],spread:[3.5,3.15,3.5,3.15,7.5,10,15,20],
  alt:{kind:'ads',zoom:3.5,rate:2.75,scope:true,followUp:2.25,spread:{first:0,max:0,crouch:1}},
  recoil:{kick:3.1,climb:0,peak:1,side:.2,sideFrom:0,tail:3.1}},
 ares:{id:'ares',name:'아레스',category:'heavy',cost:1600,fireMode:'auto',rate:13,magazine:50,reserve:100,reload:3.25,equip:1.25,run:5.13,adsMove:.76,penetration:'high',tightenShots:13,
  damage:[{to:30,head:75,body:30,leg:25.5},{to:Infinity,head:70,body:28,leg:23.8}],spread:[1,.6,.7,.42,.4,3,6.5,10],
  alt:{kind:'ads',zoom:1.15,rate:13,spread:{first:.9,max:.55,crouch:.6}},
  recoil:{kick:.12,climb:.015,peak:10,side:.34,sideFrom:8,tail:.24}},
 odin:{id:'odin',name:'오딘',category:'heavy',cost:3200,fireMode:'auto',rate:12,magazine:100,reserve:200,reload:5,equip:1.25,run:5.13,adsMove:.76,penetration:'high',spinUp:{from:12,to:15.6,seconds:1.2},
  damage:[{to:30,head:95,body:38,leg:32.3},{to:Infinity,head:77.5,body:31,leg:26.35}],spread:[.8,.48,1.3,.78,.4,3,6.5,10],
  alt:{kind:'ads',zoom:1.15,rate:15.6,spread:{first:.79,max:1.36,crouch:.6}},
  recoil:{kick:.13,climb:.018,peak:12,side:.42,sideFrom:9,tail:.27}},
};

/** Provisional recoil curve: vertical kick climbing to a peak, then easing to
 * a tail while sideways drift grows. Degrees per round, like WEAPONS.recoil. */
export function arsenalRecoil(r:ArsenalSpec['recoil'],rounds:number):[number,number][]{
 const out:[number,number][]=[];const n=Math.max(1,Math.min(30,rounds));
 for(let i=0;i<n;i++){
  const rise=i<r.peak?r.kick+r.climb*i:Math.max(r.tail*.4,r.kick+r.climb*r.peak-(i-r.peak)*r.climb*.8);
  const side=i<r.sideFrom?(i%2?-1:1)*r.side*.15:r.side*Math.min(1,(i-r.sideFrom+1)/4);
  out.push([+rise.toFixed(3),+side.toFixed(3)]);
 }
 return out;
}

/** The official spread table as the reference-rules record. */
export function arsenalReference(s:ArsenalSpec):ReferenceSpread{
 const [first,crouchFirst,max,,crouch,walk,run,air]=s.spread;
 const scoped=s.alt?.kind==='ads'||s.alt?.kind==='burst';
 return {first,max,crouch:first>0?+(crouchFirst/first).toFixed(3):.85,penalties:{crouch,walk,run,air},...(scoped&&s.alt?.spread?{adsFirst:s.alt.spread.first,adsMax:s.alt.spread.max}:{})};
}
