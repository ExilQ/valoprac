import type {WeaponId} from '../types';

/**
 * 12.53 spray recoil animation for the first-person weapon.
 *
 * The camera already follows the weapon's recoil pattern. This adds what the
 * gun itself does relative to the camera, as in VALORANT:
 *  - each shot snaps the gun back and flips the muzzle up, with a little roll
 *    and side shake; impulses grow over the first shots of a spray;
 *  - while spraying, the muzzle climbs ahead of the view by a share of the
 *    accumulated vertical recoil, and sways with the horizontal pattern, so
 *    the pattern is visible on the gun;
 *  - everything settles on damped springs once firing stops.
 * Aiming down sights scales motion to 35% so the sight picture stays usable.
 * Visual only; aim, recoil and hit registration are unchanged.
 */
export interface RecoilImpulse {back:number;flip:number;roll:number;shake:number}
export const RECOIL_IMPULSE:Readonly<Record<Exclude<WeaponId,'knife'>,RecoilImpulse>>={
  // back: m/s, flip/roll/shake: rad/s, applied as spring velocity per shot.
  rifleA:{back:.62,flip:2.6,roll:1.5,shake:.7},
  rifleB:{back:.48,flip:1.9,roll:1.1,shake:.55},
  sheriff:{back:.95,flip:6.5,roll:2.2,shake:.9},
  operator:{back:1.35,flip:3.4,roll:1.4,shake:.6},
  // 13.01 arsenal, scaled from the four above by weapon class: light sidearms
  // and SMGs barely move, shotguns and the snipers kick hard, the heavies shake.
  classic:{back:.55,flip:3.6,roll:1.3,shake:.6},
  shorty:{back:1.25,flip:6.8,roll:2.4,shake:1},
  frenzy:{back:.45,flip:2.6,roll:1.2,shake:.75},
  ghost:{back:.5,flip:3.2,roll:1.1,shake:.5},
  bandit:{back:.8,flip:5.2,roll:1.9,shake:.8},
  stinger:{back:.36,flip:1.4,roll:.9,shake:.6},
  spectre:{back:.4,flip:1.6,roll:.9,shake:.5},
  bucky:{back:1.45,flip:4.2,roll:1.8,shake:.9},
  judge:{back:1.05,flip:3.1,roll:1.6,shake:.95},
  bulldog:{back:.58,flip:2.3,roll:1.3,shake:.65},
  guardian:{back:.85,flip:3,roll:1.4,shake:.6},
  warden:{back:.8,flip:2.9,roll:1.4,shake:.6},
  marshal:{back:1.2,flip:3.2,roll:1.3,shake:.55},
  outlaw:{back:1.5,flip:4,roll:1.6,shake:.7},
  ares:{back:.55,flip:1.7,roll:1.2,shake:1},
  odin:{back:.6,flip:1.6,roll:1.3,shake:1.15},
};
/** Muzzle climb relative to the camera per degree of accumulated recoil (rad/°, m/°). */
export const SPRAY_CLIMB={pitch:.013,lift:.0016,yaw:.015,side:.0011};
/** Spring stiffness (ω, rad/s) and damping ratio: a visible snap that settles in ~0.15 s. */
const OMEGA=34,ZETA=.52;
/**
 * 13.11: how each class of gun moves, from how real ones recoil (see docs/REAL_FIREARM_MODELS_13.11.md).
 * `back` is the push straight into the hands or shoulder, `flip` the muzzle rise about the grip:
 *  - a rifle's buffer and stock keep the bore in line with the shoulder, so it pushes back
 *    quickly and flips little; an automatic one also buzzes with each bolt-carrier cycle;
 *  - a handgun's bore sits high over the wrist: the push is short but the muzzle flips later and
 *    further, peaking a few hundredths of a second after the shot, and a magnum more so;
 *  - a shotgun or a magnum rifle shoves the shoulder back slowly and heavily;
 *  - a belt-fed or bipod heavy is held down by its weight: a slow, damped shove.
 */
export type RecoilClass='rifle'|'smg'|'pistol'|'magnum'|'shotgun'|'sniper'|'heavy';
const CLASS_OF:Record<Exclude<WeaponId,'knife'>,RecoilClass>={
  rifleA:'rifle',rifleB:'rifle',bulldog:'rifle',guardian:'rifle',warden:'rifle',
  stinger:'smg',spectre:'smg',classic:'pistol',frenzy:'pistol',ghost:'pistol',bandit:'pistol',sheriff:'magnum',
  shorty:'shotgun',bucky:'shotgun',judge:'shotgun',outlaw:'shotgun',operator:'sniper',marshal:'sniper',ares:'heavy',odin:'heavy',
};
export const recoilClass=(weapon:Exclude<WeaponId,'knife'>)=>CLASS_OF[weapon];
/** Spring per channel (ω rad/s, ζ) and the bolt-carrier buzz per shot (m/s; 0 for none). */
export const RECOIL_SPRINGS:Readonly<Record<RecoilClass,{back:[number,number];flip:[number,number];buzz:number}>>={
  rifle:{back:[34,.52],flip:[30,.5],buzz:.05},
  smg:{back:[38,.56],flip:[34,.52],buzz:.04},
  pistol:{back:[40,.6],flip:[22,.46],buzz:0},
  magnum:{back:[34,.6],flip:[16,.44],buzz:0},
  shotgun:{back:[24,.58],flip:[22,.5],buzz:0},
  sniper:{back:[22,.6],flip:[20,.52],buzz:0},
  heavy:{back:[30,.7],flip:[26,.62],buzz:.07},
};
/** The buzz spring: the receiver ringing as the bolt carrier slams back and forward. */
const BUZZ_OMEGA=95,BUZZ_ZETA=.22;
export const ADS_MOTION=.35;
/** viewYaw = yaw + recoil yaw and +y rotation turns left, so the muzzle leads with the same sign. */
const YAW_SIGN=1;

interface Spring {x:number;v:number}
const spring=():Spring=>({x:0,v:0});
function step(s:Spring,dt:number,omega=OMEGA,zeta=ZETA){
  // Semi-implicit Euler in small substeps: stable at any frame rate.
  const n=Math.max(1,Math.ceil(dt/(1/240))),h=dt/n;
  for(let i=0;i<n;i++){s.v+=(-2*zeta*omega*s.v-omega*omega*s.x)*h;s.x+=s.v*h;}
}
/** Deterministic per-shot noise in [-1, 1] (replays animate identically). */
const noise=(seed:number)=>{const x=Math.sin(seed*127.1+311.7)*43758.5453;return (x-Math.floor(x))*2-1;};

export interface RecoilOffset {x:number;y:number;z:number;pitch:number;yaw:number;roll:number}
export class ViewmodelRecoil {
  private readonly back=spring();private readonly flip=spring();private readonly roll=spring();private readonly shake=spring();private readonly buzz=spring();
  private climb={pitch:0,yaw:0};private kind:RecoilClass='rifle';
  readonly offset:RecoilOffset={x:0,y:0,z:0,pitch:0,yaw:0,roll:0};
  /** Impulse for one shot; `shotIndex` is the bullet's index in the current spray. */
  shot(weapon:WeaponId,shotIndex:number,magazineShot:number){
    if(weapon==='knife')return;
    const k=RECOIL_IMPULSE[weapon],build=1+.4*Math.min(1,shotIndex/6),seed=magazineShot*7.31+shotIndex*1.7;
    this.kind=CLASS_OF[weapon];
    // A softer spring rises further for the same impulse; scale it so the peak grows only gently
    // (about 1.2x for a pistol, 1.35x for a magnum) and the sight picture comes back.
    const c=RECOIL_SPRINGS[this.kind],soft=(omega:number)=>(omega/OMEGA)**.6;
    this.back.v+=k.back*build*soft(c.back[0]);this.flip.v+=k.flip*build*(1+.15*noise(seed))*soft(c.flip[0]);
    this.roll.v+=k.roll*noise(seed+3.1);this.shake.v+=k.shake*build*noise(seed+5.7);
    // The carrier's cycle rings the receiver; the sign alternates so a spray buzzes, not drifts.
    this.buzz.v+=RECOIL_SPRINGS[this.kind].buzz*(shotIndex%2?-1:1)*(1+.3*noise(seed+9.2));
  }
  /** `recoil` is the weapon's accumulated pattern offset in degrees. */
  update(dt:number,recoil:{pitch:number;yaw:number},ads:number){
    const d=Math.min(Math.max(dt,0),.1);
    const c=RECOIL_SPRINGS[this.kind];
    step(this.back,d,c.back[0],c.back[1]);step(this.flip,d,c.flip[0],c.flip[1]);
    for(const s of [this.roll,this.shake])step(s,d);step(this.buzz,d,BUZZ_OMEGA,BUZZ_ZETA);
    // The climb follows the accumulated recoil with a short lag (it leads the camera visually).
    const follow=1-Math.exp(-d*28);this.climb.pitch+=(recoil.pitch-this.climb.pitch)*follow;this.climb.yaw+=(recoil.yaw-this.climb.yaw)*follow;
    const m=1-(1-ADS_MOTION)*Math.min(1,Math.max(0,ads)),o=this.offset;
    o.z=this.back.x*m;
    o.pitch=(this.flip.x+this.climb.pitch*SPRAY_CLIMB.pitch)*m;
    o.y=(this.climb.pitch*SPRAY_CLIMB.lift+this.flip.x*.02+this.buzz.x*.6)*m;
    o.yaw=(YAW_SIGN*this.climb.yaw*SPRAY_CLIMB.yaw+this.shake.x)*m;
    o.x=(-this.climb.yaw*SPRAY_CLIMB.side+this.shake.x*.012+this.buzz.x*.35)*m;
    o.roll=this.roll.x*m;
    return o;
  }
  reset(){for(const s of [this.back,this.flip,this.roll,this.shake,this.buzz]){s.x=0;s.v=0;}this.climb={pitch:0,yaw:0};const o=this.offset;o.x=o.y=o.z=o.pitch=o.yaw=o.roll=0;}
  /** True while the gun is still visibly moving (keeps frames coming). */
  get settling(){return [this.back,this.flip,this.roll,this.shake,this.buzz].some(s=>Math.abs(s.x)>1e-4||Math.abs(s.v)>1e-3)||Math.abs(this.climb.pitch)>.01||Math.abs(this.climb.yaw)>.01;}
}
