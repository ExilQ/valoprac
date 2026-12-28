/**
 * Checks the other player's shots before they hurt this player.
 * In 1:1 the shooter decides its own hits, so a modified client could send any
 * damage at any rate. The guard refuses a shot whose damage is more than its
 * weapon can deal in one shot, that comes faster than the weapon fires, or whose
 * impact is nowhere near this player, and a hit the match rules do not count
 * (another weapon, or not to the head). 13.50: every weapon spends one shared fire
 * budget, so switching between weapons cannot add their fire rates up (a real
 * switch takes far longer than one shot's share of the budget). It cannot stop aim assistance; only a
 * match server that simulates every shot itself could.
 */
import {ALL_WEAPONS,KNIFE_ATTACKS} from '../config/weapons';
import {VALORANT_REFERENCE} from '../config/valorantReference';
import type {WeaponId} from '../engine/types';
import type {ShotMessage} from './protocol';
import {countsHit,DEFAULT_SETUP,type MatchSetup} from './rules';

export interface ShotLimit {head:number;body:number;leg:number;rate:number;}
/** Slack on the fire interval: shots that arrive bunched by network jitter still pass. */
export const RATE_SLACK=.75;
/** How far (m) a hit's impact may be from this player's eye, for interpolation and lag. */
export const HIT_REACH=5;
/** How far (m) a knife reaches, with a margin over the longest attack. */
export const KNIFE_REACH=Math.max(KNIFE_ATTACKS.slash.range,KNIFE_ATTACKS.stab.range)+.5;
const TOLERANCE=.01;

export function shotLimit(id:WeaponId):ShotLimit{
  if(id==='knife'){const most=Math.max(KNIFE_ATTACKS.slash.damage,KNIFE_ATTACKS.stab.damage)*VALORANT_REFERENCE.knifeBackMultiplier;
    return {head:most,body:most,leg:most,rate:1/Math.min(KNIFE_ATTACKS.slash.recovery,KNIFE_ATTACKS.stab.recovery)};}
  const p=ALL_WEAPONS[id],top=(k:'head'|'body'|'leg')=>Math.max(...p.damage.map(d=>d[k]));
  const rate=Math.max(p.fireRate,p.adsFireRate,p.alt?.rate??0,p.alt?.burst?.rate??0,p.spinUp?.to??0);
  const pellets=Math.max(p.pellets??1,p.alt?.pellets??1);
  if(pellets>1){const most=Math.max(top('head')*pellets,p.alt?.canister?.head??0);return {head:most,body:most,leg:most,rate};}
  return {head:top('head'),body:top('body'),leg:top('leg'),rate};
}

const distance=(a:readonly number[],b:readonly number[])=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);

export class ShotGuard {
  /** Shots refused so far. */
  refused=0;
  private readonly limits=new Map<WeaponId,ShotLimit>();
  /** 13.50: one budget for every weapon (it was one per weapon, which weapon cycling could multiply). */
  private bucket:{credit:number;at:number}|null=null;
  private readonly now:()=>number;
  constructor(now:()=>number=()=>performance.now()/1000,private readonly setup:MatchSetup=DEFAULT_SETUP){this.now=now;}
  private limit(id:WeaponId){let l=this.limits.get(id);if(!l){l=shotLimit(id);this.limits.set(id,l);}return l;}
  /** Spends fire time for every shot, misses included; false when it comes too fast. */
  private paced(id:WeaponId){
    const cost=RATE_SLACK/this.limit(id).rate,cap=Math.max(1,cost),t=this.now();
    const b=this.bucket??={credit:cap,at:t};b.credit=Math.min(cap,b.credit+Math.max(0,t-b.at));b.at=t;
    if(b.credit+1e-9<cost)return false;b.credit-=cost;return true;
  }
  /** True when the shot may count; `eye` is this player's eye position. */
  admit(m:ShotMessage,eye:readonly [number,number,number]):boolean{
    const paced=this.paced(m.w);if(m.h==='miss')return paced;
    const l=this.limit(m.w),fits=m.d<=l[m.h]+TOLERANCE,near=distance(m.i,eye)<=HIT_REACH;
    const reach=m.w!=='knife'||distance(m.o,m.i)<=KNIFE_REACH,ok=paced&&fits&&near&&reach&&countsHit(this.setup,m.w,m.h);
    if(!ok)this.refused++;
    return ok;
  }
}
