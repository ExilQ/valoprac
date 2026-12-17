/** VWE 6.4: damage by hit zone and distance. */
export interface DamageBand {maxDistance:number;head:number;body:number;leg:number}
export interface DamageProfile {damage:readonly DamageBand[]}

/** The first band whose maxDistance covers the distance, else the last band.
 * Torso and arm take body damage; walls and misses take none. */
export function damageAt(profile:DamageProfile,zone:string,distance:number){
  const d=profile.damage.find(d=>distance<=d.maxDistance)??profile.damage[profile.damage.length-1];
  return zone==='head'?d.head:zone==='leg'?d.leg:zone==='torso'||zone==='arm'?d.body:0;
}
