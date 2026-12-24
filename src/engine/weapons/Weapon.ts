import {VALORANT_REFERENCE} from '../../config/valorantReference';
import type {WeaponProfile} from '../../config/weapons';
import {Weapon as EngineWeapon} from '../../../packages/vwe-physics/src/weapons/Weapon';
import type {ReferenceSpread,ReferenceSpreadRules,SpreadMover,WeaponInput} from '../../../packages/vwe-physics/src/weapons/types';
import {GunplayRecoil} from './GunplayRecoil';
/** VWE 6.3: the weapon model runs on VWE-physics. valoprac supplies its weapon
 * table (WeaponProfile) and the VALORANT reference spread constants.
 * gunplay-v17 profiles (13.25) also load Bucky and Marshal rounds one at a time and
 * drop the Marshal's scope after a shot; every other profile steps as before. */
/** Seconds an alternate-fire press waits for the gun to be ready; a held button waits as long as it takes. */
const ALT_QUEUE=.35;
export class Weapon extends EngineWeapon<WeaponProfile> {
  /** Rounds of the running one-at-a-time reload already in the gun. Set only while one runs. */
  loadedRounds?:number;
  /** The scope is down after a scoped shot until aim is pressed again. */
  scopeDropped?:true;
  /** The gun is still cycling the scoped shot until this time. */
  cycleUntil?:number;
  /** combat-v18: standing shots lean to the centre of their cone; moving, airborne and landing ones scatter evenly in it. */
  declare centerBias?:true;
  private triggerDown?:boolean;
  /** An alternate shot asked for while the gun still cycles fires as soon as it can, if that is soon. */
  private altUntil?:number;
  constructor(profile:WeaponProfile,seed:number){super(profile,seed);if(profile.gunplay)this.recoil=new GunplayRecoil();}
  protected override get referenceRules():ReferenceSpreadRules{return VALORANT_REFERENCE;}
  /** Pellets keep the even pattern: the bias is known for single bullets only. */
  override calculateReferenceSpread(m:SpreadMover,ads:boolean,landing:boolean,ref:ReferenceSpread,running:boolean){
    const s=super.calculateReferenceSpread(m,ads,landing,ref,running);
    if(this.centerBias&&!this.profile.pellets&&this.shotKind!=='alt'&&s.movement+s.air+s.landing===0&&s.total>0){
      // The base draw is sqrt(u) of the cone, even over its area; u of it is even over its radius.
      const k=Math.hypot(s.x,s.y)/s.total;s.x*=k;s.y*=k;}
    return s;
  }
  private get loadsSingly(){return !!this.profile.gunplay&&!!this.profile.reloadPerRound;}
  override resetForEncounter(time=0,ready=false){super.resetForEncounter(time,ready);if(!this.profile.gunplay)return;
    this.recoil=new GunplayRecoil();delete this.loadedRounds;delete this.scopeDropped;delete this.cycleUntil;delete this.altUntil;}
  override equip(time:number){super.equip(time);delete this.loadedRounds;delete this.scopeDropped;delete this.cycleUntil;delete this.altUntil;}
  /** Rounds this reload can put in: what is missing, or what the reserve still holds. */
  private roundsToLoad(){const missing=this.profile.magazine-this.ammo;return this.infiniteReserve?missing:Math.min(missing,this.reserve);}
  override reloadDuration(){return this.loadsSingly?Math.max(1,this.roundsToLoad())*this.profile.reloadPerRound!:super.reloadDuration();}
  /** Loads the rounds that are due. Pulling the trigger ends the reload early and keeps the rounds already in. */
  private loadRounds(time:number,pressed:boolean){
    if(this.reloadingUntil===null){delete this.loadedRounds;return;}
    const per=this.profile.reloadPerRound!;let loaded=this.loadedRounds??0;
    while(this.roundsToLoad()>0&&time+1e-9>=this.reloadStarted+per*(loaded+1)){loaded++;this.ammo++;if(!this.infiniteReserve)this.reserve--;this.magazineShot=Math.max(0,this.magazineShot-1);}
    this.loadedRounds=loaded;
    if(this.ammo>=this.profile.magazine)this.magazineShot=0;
    if(this.roundsToLoad()<=0||pressed&&this.ammo>0&&time+1e-9>=Math.max(this.nextShot,this.cycleUntil??0)){this.reloadingUntil=null;delete this.loadedRounds;}
  }
  /** gunplay-v17: whether the aim input may raise the sights this tick. `rescope` raises them again once the gun has cycled. */
  aims(time:number,wanted:boolean,rescope:boolean){
    if(this.scopeDropped&&(!wanted||rescope&&time+1e-9>=(this.cycleUntil??0)))delete this.scopeDropped;
    return wanted&&!this.scopeDropped;
  }
  override step(time:number,dt:number,input:WeaponInput,onShot:()=>void){
    const g=this.profile.gunplay;if(!g){super.step(time,dt,input,onShot);return;}
    if(this.loadsSingly){this.loadRounds(time,(input.firePresses??0)>0||(input.scopePresses??0)>0&&this.profile.alt?.kind==='airburst'||input.fire&&!this.triggerDown);this.triggerDown=input.fire;}
    const alt=this.profile.alt?.kind;
    if(alt==='airburst'||alt==='pellets'){
      if((input.scopePresses??0)>0||this.altUntil!==undefined&&input.scopeHeld)this.altUntil=time+ALT_QUEUE;
      if(!input.scopePresses&&this.altUntil!==undefined&&time<=this.altUntil&&this.reloadingUntil===null&&time+1e-9>=this.nextShot)input={...input,scopePresses:1};
      if(this.altUntil!==undefined&&time>this.altUntil)delete this.altUntil;}
    // A dropped scope changes the fire rate; the shot already fired still cycles at its own rate.
    if(this.cycleUntil!==undefined){if(time>=this.cycleUntil)delete this.cycleUntil;else this.nextShot=Math.max(this.nextShot,this.cycleUntil);}
    const aimed=this.profile.adsZoom>1&&input.ads;let shot=false;
    super.step(time,dt,input,()=>{shot=true;onShot();});
    if(!shot)return;delete this.altUntil;
    const first=this.shotIndex-1;
    if(g.bloomSteps&&first<g.bloomSteps.length)this.bloom=Math.max(0,Math.min(this.profile.maxBloom,this.bloom+g.bloomSteps[first]-this.profile.bloomPerShot));
    if(g.dropScope&&aimed){this.scopeDropped=true;this.cycleUntil=this.nextShot;}
  }
}
