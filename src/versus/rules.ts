/**
 * Real-time 1:1 match rules: what the host of a friend's room picks and the guest agrees to before a
 * match starts. Both sides hold the same setup, and each side checks the shots it receives against it
 * (ShotGuard), so a rule does not depend on the other browser keeping it.
 */
import {isSidearm} from '../config/weapons';
import type {GunId,WeaponId} from '../engine/types';

export const VERSUS_MAPS=['duel','duel-close','duel-mid'] as const;
export type VersusMap=typeof VERSUS_MAPS[number];
/** Rounds needed to win. */
export const FIRST_TO=[3,5,9] as const;
export type FirstTo=typeof FIRST_TO[number];
/** Weapons: any, the one gun the host picks, or sidearms. The knife is always carried. */
export const ARMS=['free','same','sidearm'] as const;
export type Arms=typeof ARMS[number];
export interface MatchSetup {map:VersusMap;first:FirstTo;arms:Arms;
  /** The gun of `same`; null otherwise. */
  gun:GunId|null;
  /** Only headshots hurt. */
  head:boolean;}
export const DEFAULT_SETUP:Readonly<MatchSetup>=Object.freeze({map:'duel',first:5,arms:'free',gun:null,head:false});
/** Quick match always plays the default rules; only the arena varies. */
export const quickSetup=(map:VersusMap):MatchSetup=>({...DEFAULT_SETUP,map});
export const sameSetup=(a:MatchSetup,b:MatchSetup)=>a.map===b.map&&a.first===b.first&&a.arms===b.arms&&a.gun===b.gun&&a.head===b.head;

/** Whether a player may hold `weapon` under these rules. */
export function allowsWeapon(setup:MatchSetup,weapon:WeaponId){
  if(weapon==='knife'||setup.arms==='free')return true;
  return setup.arms==='same'?weapon===setup.gun:isSidearm(weapon);
}
/** Whether a hit may hurt: headshot-only matches count bullets to the head alone. */
export function countsHit(setup:MatchSetup,weapon:WeaponId,zone:string){
  return allowsWeapon(setup,weapon)&&(!setup.head||zone==='head'&&weapon!=='knife');
}
/** What a player starts with; it also fills its number key, so a rule never leaves only the knife. */
export function startingWeapon(setup:MatchSetup,inHand:WeaponId,sidearm:GunId):WeaponId{
  if(setup.arms==='same'&&setup.gun)return setup.gun;
  return setup.arms==='sidearm'&&!isSidearm(inHand)?sidearm:inHand;
}
