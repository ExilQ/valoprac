import type {StartPlace} from '../squad/starts';

/**
 * The sites, chosen by hand for each map: the zone, its two ways in, and where everybody starts. siteCheck.ts checks
 * every one of them. Part of a recorded session: a change here changes how older recordings play, so change them only
 * under a new version of the session option.
 */
export interface SiteWay {
  /** Just outside the zone; the bots pass here. */
  readonly at:StartPlace;
  /** Five places the bots set off from, out of view of the zone. */
  readonly from:readonly StartPlace[];
  /** Where a bot runs to and fro to be heard on this side. */
  readonly noise:readonly [StartPlace,StartPlace];
}
export interface SiteHold {readonly at:StartPlace;/** Degrees. */readonly yaw:number;}
export interface SiteLayout {
  /** Left, top, right, bottom (x and z in metres). */
  readonly zone:readonly [number,number,number,number];
  readonly ways:readonly [SiteWay,SiteWay];
  /** Where a bot may set the beacon up. */
  readonly plants:readonly StartPlace[];
  /** Defence: where the player starts. */
  readonly holds:readonly SiteHold[];
  /** Retake: where the beacon stands, the places the bots hold (all with a view of it), and where the player comes from. */
  readonly beacons:readonly StartPlace[];
  readonly posts:readonly StartPlace[];
  readonly returns:readonly StartPlace[];
}
const p=(x:number,z:number):StartPlace=>[x,0,z];
export const SITE_LAYOUTS:Readonly<Record<string,SiteLayout>>={
  ascent:{zone:[-31,-37,-19.5,-26],
    ways:[{at:p(-15.45,-35.85),from:[p(2.95,-37.45),p(9.35,-34.25),p(5.35,-34.25),p(6.95,-37.45),p(4.55,-35.85)],noise:[p(-9.85,-27.05),p(-9.85,-22.25)]},
      {at:p(-20.25,-22.25),from:[p(-9.05,-3.85),p(-17.05,-7.05),p(-12.25,-9.45),p(-12.25,-0.65),p(-13.05,-5.45)],noise:[p(-13.85,-16.65),p(-9.05,-14.25)]}],
    plants:[p(-24.25,-33.45),p(-28.25,-27.85),p(-21.85,-28.65)],
    holds:[{at:p(-29.05,-35.05),yaw:-120},{at:p(-29.85,-27.05),yaw:-80},{at:p(-21.85,-35.85),yaw:-150}],
    beacons:[p(-24.25,-32.65),p(-25.85,-27.85)],
    posts:[p(-29.85,-36.65),p(-30.65,-26.25),p(-20.25,-34.25),p(-21.85,-25.45),p(-31.45,-31.05),p(-26.65,-36.65)],
    returns:[p(3.75,-34.25),p(-26.65,-10.25),p(-11.45,-23.05),p(-9.85,-7.05),p(-4.25,-29.45),p(-4.25,-17.45)]},
  sunset:{zone:[-13,-33,1,-22],
    ways:[{at:p(-19.4,-31.6),from:[p(-22.6,-19.6),p(-28.2,-14),p(-29,-20.4),p(-25,-16.4),p(-29,-17.2)],noise:[p(-25.8,-28.4),p(-26.6,-23.6)]},
      {at:p(-0.2,-18.8),from:[p(-16.2,-5.2),p(-9,-1.2),p(-15.4,-13.2),p(-14.6,-0.4),p(-13,-8.4)],noise:[p(-5.8,-14.8),p(-8.2,-11.6)]}],
    plants:[p(-5.8,-30.8),p(-1,-26.8),p(-9.8,-28.4)],
    holds:[{at:p(-12.2,-32.4),yaw:-130},{at:p(-1,-32.4),yaw:120},{at:p(-9.8,-23.6),yaw:-30}],
    beacons:[p(-5,-28.4),p(-2.6,-24.4)],
    posts:[p(0.6,-33.2),p(-9.8,-22),p(-12.2,-33.2),p(0.6,-22.8),p(-16.2,-26.8),p(-5,-33.2)],
    returns:[p(7.8,-33.2),p(-29,-23.6),p(-3.4,0.4),p(18.2,-10.8),p(-13.8,-14),p(4.6,-10)]},
  lotus:{zone:[-31,-35,-18,-26.5],
    ways:[{at:p(-12.7,-28.5),from:[p(6.5,-17.3),p(3.3,-14.1),p(3.3,-18.9),p(4.1,-15.7),p(4.9,-18.9)],noise:[p(-6.3,-33.3),p(-1.5,-34.9)]},
      {at:p(-19.9,-22.9),from:[p(-21.5,-6.1),p(-28.7,-10.9),p(-17.5,-2.9),p(-27.1,-7.7),p(-23.1,-2.9)],noise:[p(-14.3,-15.7),p(-11.1,-18.9)]}],
    plants:[p(-23.1,-31.7),p(-27.9,-29.3),p(-20.7,-27.7)],
    holds:[{at:p(-30.3,-34.1),yaw:-110},{at:p(-30.3,-27.7),yaw:-80},{at:p(-19.1,-34.1),yaw:-160}],
    beacons:[p(-23.1,-30.9),p(-26.3,-28.5)],
    posts:[p(-31.9,-34.9),p(-19.1,-34.9),p(-32.7,-27.7),p(-35.1,-31.7),p(-20.7,-24.5),p(-26.3,-34.9)],
    returns:[p(-6.3,-34.9),p(-28.7,-7.7),p(-7.9,-13.3),p(5.7,-25.3),p(-17.5,-2.9),p(-4.7,-24.5)]},
  corrode:{zone:[-21.5,-36.5,-9,-24],
    ways:[{at:p(-4.4,-24.6),from:[p(-0.4,-5.4),p(7.6,-8.6),p(3.6,-11.8),p(2,-1.4),p(-2,-8.6)],noise:[p(-2,-19.8),p(-0.4,-15.8)]},
      {at:p(-19.6,-20.6),from:[p(-14.8,-5.4),p(-18.8,1.8),p(-9.2,-9.4),p(-9.2,-3),p(-13.2,-0.6)],noise:[p(-15.6,-16.6),p(-11.6,-15)]}],
    plants:[p(-14.8,-33.4),p(-10.8,-27),p(-18.8,-27)],
    holds:[{at:p(-9.2,-35.8),yaw:160},{at:p(-20.4,-35),yaw:-140},{at:p(-10,-28.6),yaw:120}],
    beacons:[p(-18,-30.2),p(-11.6,-31.8)],
    posts:[p(-9.2,-36.6),p(-21.2,-36.6),p(-9.2,-24.6),p(-21.2,-24.6),p(-15.6,-23.8),p(-14.8,-36.6)],
    returns:[p(-31.6,-28.6),p(4.4,-10.2),p(-22,0.2),p(-11.6,-16.6),p(-9.2,-3),p(-0.4,-19.8)]},
};
export const isSiteMap=(map:string)=>Object.hasOwn(SITE_LAYOUTS,map);
export const inZone=({zone:[left,top,right,bottom]}:SiteLayout,at:{x:number;z:number},margin=0)=>at.x>=left-margin&&at.x<=right+margin&&at.z>=top-margin&&at.z<=bottom+margin;
export const zoneCentre=({zone:[left,top,right,bottom]}:SiteLayout)=>({x:(left+right)/2,y:0,z:(top+bottom)/2});
