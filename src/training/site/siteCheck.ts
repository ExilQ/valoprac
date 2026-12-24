import {visibleBetween,type TacticalLevel} from '../../engine/tactical/levels';
import type {Vec3} from '../../engine/types';
import {navGridFor} from '../squad/NavGrid';
import {inViewAtStart,placeOf,START_WALK,walkLength,type StartPlace} from '../squad/starts';
import {inZone,type SiteLayout} from './siteLayouts';

/** Metres a bot walks to its way in, and the player to the beacon. */
export const WAY_WALK=[15,30] as const,RETURN_WALK=[17,36] as const;
/** The other way in is at least this much further (m), so nobody takes it by mistake. */
const WAY_APART=3;
/** From how far (m) and from how many of eight directions every place in the zone has to be seen. */
const LOOK=[3,25] as const,DIRECTIONS=2;

/** Places in the zone nobody can look into from at least two directions, or from neither way in. */
export function blindSpots(level:TacticalLevel,layout:SiteLayout):Vec3[]{
  const spots=navGridFor(level).spots(1.6),ways=layout.ways.map(way=>spots.filter(p=>!inZone(layout,p)&&Math.hypot(p.x-way.at[0],p.z-way.at[2])<4));
  const sees=(from:Vec3,to:Vec3)=>visibleBetween(level.obstacles,{...from,y:from.y+1.64},{...to,y:to.y+1.5});
  return navGridFor(level).spots(.8).filter(p=>inZone(layout,p)).filter(p=>{
    if(!ways.some(list=>list.some(q=>sees(q,p))))return true;
    const seen=new Set<number>();
    for(const q of spots){
      const d=Math.hypot(q.x-p.x,q.z-p.z);if(d<LOOK[0]||d>LOOK[1])continue;
      const direction=Math.floor((Math.atan2(q.z-p.z,q.x-p.x)+Math.PI)/(Math.PI/4))%8;
      if(!seen.has(direction)&&sees(q,p))seen.add(direction);if(seen.size>=DIRECTIONS)return false;
    }
    return true;
  });
}
/** Everything wrong with a site; the test wants none for every map that is open. */
export function siteProblems(level:TacticalLevel,layout:SiteLayout):string[]{
  const grid=navGridFor(level),problems:string[]=[],walk=(a:StartPlace,b:StartPlace)=>grid.path(placeOf(a),placeOf(b));
  const room=(name:string,list:readonly StartPlace[])=>list.forEach((at,i)=>{const p=placeOf(at),place=grid.place(p);
    if(!place||Math.hypot(place.x-p.x,place.z-p.z)>.02||Math.abs(place.y-p.y)>.02)problems.push(`${name} ${i+1} has no room`);});
  const far=(name:string,path:Vec3[]|null,[least,most]:readonly [number,number])=>{
    if(!path){problems.push(`${name} has no way`);return;}const metres=walkLength(path);if(metres<least||metres>most)problems.push(`${name} walks ${metres.toFixed(0)} m`);};
  const holds=layout.holds.map(h=>h.at);
  for(const [name,list] of [['hold',holds],['plant',layout.plants],['beacon',layout.beacons],['post',layout.posts],['return',layout.returns]] as const)room(name,list);
  for(const [name,list] of [['hold',holds],['plant',layout.plants],['beacon',layout.beacons]] as const)
    list.forEach((at,i)=>{if(!inZone(layout,placeOf(at)))problems.push(`${name} ${i+1} is outside the zone`);});
  layout.ways.forEach((way,w)=>{
    const other=layout.ways[1-w];room(`way ${w+1} start`,way.from);room(`way ${w+1}`,[way.at,...way.noise]);
    if(inZone(layout,placeOf(way.at)))problems.push(`way ${w+1} is inside the zone`);
    if(way.from.length!==5)problems.push(`way ${w+1} needs five starts`);
    way.from.forEach((at,i)=>{const name=`way ${w+1} start ${i+1}`,path=walk(at,way.at),around=walk(at,other.at);
      far(name,path,WAY_WALK);
      if(path?.some(p=>inZone(layout,p)))problems.push(`${name} crosses the zone`);
      if(path&&around&&walkLength(around)<walkLength(path)+WAY_APART)problems.push(`${name} is as near to the other way`);
      if(holds.some(h=>inViewAtStart(level,placeOf(h),placeOf(at))))problems.push(`${name} is in view`);});
  });
  layout.returns.forEach((at,i)=>{
    far(`return ${i+1}`,walk(at,layout.beacons[0]),[Math.min(START_WALK[0],RETURN_WALK[0]),RETURN_WALK[1]]);
    layout.posts.forEach((post,k)=>{if(inViewAtStart(level,placeOf(at),placeOf(post)))problems.push(`return ${i+1} is in view of post ${k+1}`);});});
  layout.posts.forEach((post,k)=>layout.beacons.forEach((at,i)=>{
    if(!visibleBetween(level.obstacles,{x:post[0],y:post[1]+1.64,z:post[2]},{x:at[0],y:at[1]+1.2,z:at[2]}))problems.push(`post ${k+1} does not see beacon ${i+1}`);}));
  const blind=blindSpots(level,layout);if(blind.length)problems.push(`${blind.length} blind spots`);
  return problems;
}
