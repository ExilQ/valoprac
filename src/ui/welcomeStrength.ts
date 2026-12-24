import type {SessionSummary} from '../engine/types';

export interface Strength {kind:'firstShot'|'headshot'|'hit'|'started';value:number}
/** Fewer shots than this say nothing about accuracy. */
const ENOUGH_SHOTS=15;
/** The share (%) from which each rate is worth praising. */
const GOOD={firstShot:30,headshot:30,hit:70} as const;

/** What went best in the first trial, measured against what is good for that rate. Null when nothing was hit.
 * A modest result is not dressed up: it is the first record to compare with. */
export function strength(s:Pick<SessionSummary,'shots'|'eliminations'|'headshotAccuracy'|'hitAccuracy'|'firstShotHeadshot'>):Strength|null{
 if(!s.eliminations)return null;
 const rates={firstShot:s.firstShotHeadshot,headshot:s.headshotAccuracy,hit:s.hitAccuracy};
 const best=(Object.keys(rates) as (keyof typeof rates)[]).filter(kind=>rates[kind]>=GOOD[kind]).sort((a,b)=>rates[b]/GOOD[b]-rates[a]/GOOD[a])[0];
 return best&&s.shots>=ENOUGH_SHOTS?{kind:best,value:Math.round(rates[best])}:{kind:'started',value:s.eliminations};
}
