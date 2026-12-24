/**
 * combat-v18 (13.27): being hit slows a body down, and shots on the move scatter as in VALORANT.
 * docs/COMBAT_V18.md lists the source of every value. Part of the replay calibration fingerprint.
 */
export const COMBAT_REFERENCE=Object.freeze({
  tagging:Object.freeze({
    /** Patch 3.0: "Bullet tagging changed from 75% slow >>> 72.5% slow". */
    slow:.725,
    /** Patch 1.07, every shotgun past 10 m: "30% slow for .5s on a smooth curve going back to normal speed". */
    farShotgun:Object.freeze({beyond:10,slow:.3}),
    /** Riot gives the length and the smooth curve only for that shotgun rule; applying both to every bullet is an approximation. */
    seconds:.5,
  }),
  /** Patch 6.11: shots on the move are "almost uniformly random" in their cone, while standing shots lean to its centre.
   * The strength is not published: the share u of the standing cone's radius is spread evenly (approximation). */
  standingCenterBias:'even-radius-1',
  /** Classic page, alternate fire: its own movement penalties (deg). Earlier rules used the primary fire's. */
  classicAlt:Object.freeze({crouch:0,walk:.6,run:1.5,air:2.25}),
});
/** The last hit that slowed a body: when, and the share of its speed it lost. */
export interface Tag {at:number;slow:number}
/** Share of its top speed a tagged body may use: the full slow at the hit, then a smooth curve back to 1. */
export function tagPace(tag:Tag|undefined,time:number){
  if(!tag)return 1;
  const x=Math.min(1,Math.max(0,(time-tag.at)/COMBAT_REFERENCE.tagging.seconds));
  return 1-tag.slow*(1-x*x*(3-2*x));
}
/** A new hit starts the slow again, unless what is left of the last one is still stronger. */
export function tagBody(tag:Tag|undefined,time:number,slow:number):Tag{return tag&&1-tagPace(tag,time)>slow?tag:{at:time,slow};}
/** The slow of one hit: shotguns lose most of theirs past 10 m. */
export function tagSlow(shotgun:boolean,distance:number){const t=COMBAT_REFERENCE.tagging;return shotgun&&distance>t.farShotgun.beyond?t.farShotgun.slow:t.slow;}
