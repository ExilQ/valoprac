/**
 * 13.75 real-time 1:1 hit checks on the page that is hit.
 *
 * The shooter's page decides its own hits and only tells this page where it fired
 * from (o), where the round struck (i), with which weapon and for how much. This
 * page knows the arena too, so before a hit counts it checks what a modified page
 * could lie about:
 *  - line of fire: the round could reach the impact from the origin through this
 *    arena's walls (the same material traversal the shooter's page runs), and its
 *    damage is no more than what is left of the weapon's after the walls it went
 *    through; a knife reaches through no wall;
 *  - the origin is where the shooter's own recent states put it (VersusLink.shotFrom),
 *    and not right after it jumped further than anyone can move (VersusLink.teleported).
 * The shooter's page in turn watches for a player who does not die: GodModeWatch.
 * A modified page that does all of this right can still aim for its player (aim
 * assistance) or see through walls; only a server that ran both players could stop that.
 */
import {Ray,Vector3} from 'three';
import {ALL_WEAPONS} from '../config/weapons';
import {traceBallisticRay} from '../engine/collision/Ballistics';
import {environmentOccluded,type Obstacle} from '../engine/collision/environment';
import type {SimulationRulesId} from '../engine/simulation/rules';
import type {WeaponId} from '../engine/types';
import {shotLimit} from './shotGuard';
import type {ShotMessage} from './protocol';

/** A wall this close before the impact (m) still lets the hit count: the impact sits on the body's surface. */
export const IMPACT_SLACK=.3;
/** Rounding of the damage on the wire. */
const DAMAGE_SLACK=.02;

const ray=new Ray(),direction=new Vector3();
/** True when a round of `weapon` from `o` reaches `i` through these walls with at least `m.d` damage left. */
export function lineOfFire(m:Pick<ShotMessage,'o'|'i'|'w'|'h'|'d'>,obstacles:Obstacle[],rules:SimulationRulesId):boolean{
  if(m.h==='miss')return true;
  direction.set(m.i[0]-m.o[0],m.i[1]-m.o[1],m.i[2]-m.o[2]);const length=direction.length();
  if(!(length>1e-6))return true;
  ray.origin.set(m.o[0],m.o[1],m.o[2]);ray.direction.copy(direction).multiplyScalar(1/length);
  const reach=Math.max(0,length-IMPACT_SLACK);
  if(m.w==='knife')return !environmentOccluded(ray,reach,obstacles,rules);
  const trace=traceBallisticRay(ray,ALL_WEAPONS[m.w as Exclude<WeaponId,'knife'>],null,obstacles,length,rules);
  if(trace.stopReason!=='range'&&trace.distance<reach)return false;
  return m.d<=shotLimit(m.w)[m.h]*trace.penetrationScale+DAMAGE_SLACK;
}

/** The shooter's page: damage it dealt to one life of the other player, past which that life should have ended (×VERSUS_HEALTH). */
export const GOD_MODE_FACTOR=2;
/** How long the other player may stay alive in that life after the damage passed the mark (ms). */
export const GOD_MODE_GRACE=2000;
/**
 * Watches for a player who takes far more than its health and does not die. Its own page
 * decides its death; a modified one could just never say so. The match is then void for this
 * player, like a match the other left, so a cheater gains nothing it could not by leaving.
 * Twice the health leaves room for hits the other page refused fairly (lag, its own checks).
 */
export class GodModeWatch {
  private life=-1;private dealt=0;private since:number|null=null;
  constructor(private readonly health:number,private readonly now:()=>number=()=>performance.now()){}
  /** This player's hit on the other player's life `life` counted here for `damage`. */
  hit(life:number,damage:number){
    if(life!==this.life){this.life=life;this.dealt=0;this.since=null;}
    this.dealt+=damage;
    if(this.since===null&&this.dealt>=this.health*GOD_MODE_FACTOR)this.since=this.now();
  }
  /** True once the other player has stayed alive in that life too long. `life` and `alive` are what its states show. */
  broken(life:number,alive:boolean){
    if(life!==this.life||!alive){if(life!==this.life){this.life=life;this.dealt=0;}this.since=null;return false;}
    return this.since!==null&&this.now()-this.since>=GOD_MODE_GRACE;
  }
}
