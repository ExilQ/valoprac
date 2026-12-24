import type { WeaponId, GunId, KnifeSkinId, LegacyWeaponId } from '../engine/types';
import {ARSENAL_IDS,ARSENAL_SPECS,arsenalRecoil,arsenalReference,type AltFire,type ArsenalId,type ArsenalSpec,type WeaponCategory} from './arsenal';
import type {ReferenceSpread} from './valorantReference';
import {gunplayValues,type GunplayRecoil} from './gunplay';
export interface WeaponProfile {
  id:WeaponId;
  name:string;
  kind:'vandal'|'phantom'|'sheriff'|'operator'|'knife'|ArsenalId;
  fireMode:'auto'|'semi'|'bolt'|'melee';
  fireRate:number;
  adsFireRate:number;
  adsZoom:number;
  equipTime:number;
  reserve:number;
  adsTransition:number;
  movementSpeed?:number;penetration?:'high'|'medium'|'low';
  magazine:number; reloadTime:number; firstSpread:number; movementSpread:number;walkingSpread?:number;
  /** Total no-bloom hip-fire half-cone at full crouch movement speed, in degrees. */
  crouchMovingSpread?:number;
  airSpread:number; bloomPerShot:number; maxBloom:number; bloomRecovery:number; resetTime:number;
  recoilRecovery:number; recoveryDelay:number; cameraScale:number; randomness:number;
  crouchSpread:number; crouchRecoil:number; adsSpread:number; adsMoveModifier:number;
  yawSwitchTime:number; yawSwitchChance:number; protectedBullets:number;
  damage:readonly {maxDistance:number;head:number;body:number;leg:number}[];
  recoil:readonly (readonly [number,number])[];
  /** 13.01 arsenal fields. Absent on the original five, so recordings made
   * before 13.01 keep their calibration fingerprint. */
  category?:WeaponCategory;cost?:number;pellets?:number;alt?:AltFire;silenced?:boolean;
  spinUp?:ArsenalSpec['spinUp'];tightenShots?:number;reloadPerRound?:number;reloadByMissing?:readonly number[];
  /** Official spread table under the reference rules. */
  reference?:ReferenceSpread;
  /** gunplay-v17 only: the sway, camera and running part of the recoil (see ./gunplay). */
  gunplay?:GunplayRecoil;
}
// Calibration v2: published 11.08 PC switching values; requested base specifications.
// Recoil curves, movement/spread recovery, equip time and animation are provisional.
// Independent crouch-motion-1.0.0 endpoints map official 2.02 / 9.10 notes into
// this trainer's half-cone convention; see docs/peeking/CROUCH_SPREAD_CALIBRATION.md.
export const WEAPONS:Record<LegacyWeaponId,WeaponProfile> = {
  rifleA:{penetration:'medium',id:'rifleA',name:'밴달',kind:'vandal',fireMode:'auto',fireRate:9.75,adsFireRate:8.775,adsZoom:1.25,equipTime:1,reserve:50,adsTransition:.14,
    magazine:25,reloadTime:2.5,firstSpread:0.25,movementSpread:6,walkingSpread:3,crouchMovingSpread:.8,airSpread:10,bloomPerShot:0.13,maxBloom:1.25,bloomRecovery:2.3,resetTime:0.38,
    recoilRecovery:6.8,recoveryDelay:0.18,cameraScale:1,randomness:0.065,crouchSpread:0.72,crouchRecoil:0.8,adsSpread:0.63,adsMoveModifier:0.76,
    yawSwitchTime:0.6,yawSwitchChance:0.1,protectedBullets:6,
    damage:[{maxDistance:Infinity,head:160,body:40,leg:34}],
    recoil:[[0.2,0],[0.4,0.025],[0.57,-0.035],[0.69,0.045],[0.78,0.065],[0.78,0.04],[0.69,0.18],[0.59,0.27],[0.47,0.37],[0.37,0.43],[0.28,0.48],[0.2,0.45],[0.14,0.4],[0.08,0.43],[0.04,0.48],[0.03,
      0.5],[0.02,0.5],[0.01,0.48],[0.01,0.46]]},
  rifleB:{penetration:'medium',id:'rifleB',name:'팬텀',kind:'phantom',fireMode:'auto',fireRate:11,adsFireRate:9.9,adsZoom:1.25,equipTime:1,reserve:60,adsTransition:.12,
    magazine:30,reloadTime:2.5,firstSpread:0.2,movementSpread:6,walkingSpread:3,crouchMovingSpread:.8,airSpread:10,bloomPerShot:0.105,maxBloom:1.1,bloomRecovery:2.5,resetTime:0.35,
    recoilRecovery:7.2,recoveryDelay:0.16,cameraScale:1,randomness:0.055,crouchSpread:0.68,crouchRecoil:0.78,adsSpread:0.55,adsMoveModifier:0.76,
    yawSwitchTime:0.6,yawSwitchChance:0.1,protectedBullets:8,
    damage:[{maxDistance:20,head:156,body:39,leg:33.15},{maxDistance:Infinity,head:140,body:35,leg:29.75}],
    recoil:[[0.14,0],[0.3,-0.025],[0.41,0.025],[0.49,0.03],[0.57,-0.03],[0.59,0.04],[0.56,0.08],[0.5,0.1],[0.42,0.21],[0.34,0.3],[0.26,0.34],[0.19,0.36],[0.12,0.34],[0.07,0.36],[0.03,0.38],[0.02,0.4],
      [0.01,0.39],[0.01,0.38]]},
  operator:{id:'operator',name:'오퍼레이터',kind:'operator',fireMode:'bolt',fireRate:.6,adsFireRate:.6,adsZoom:2.5,equipTime:1.5,reserve:10,adsTransition:.3,movementSpeed:5.13,penetration:'high',
    magazine:5,reloadTime:3.7,firstSpread:5,movementSpread:10,walkingSpread:7,airSpread:12,bloomPerShot:2,maxBloom:4,bloomRecovery:3,resetTime:1.67,recoilRecovery:5,recoveryDelay:.35,cameraScale:1,
      randomness:.01,crouchSpread:.85,crouchRecoil:.8,adsSpread:.004,adsMoveModifier:.72,yawSwitchTime:1,yawSwitchChance:0,protectedBullets:1,damage:[{maxDistance:Infinity,head:255,body:150,leg:120}],
        recoil:[[2.5,.05]]},
  sheriff:{penetration:'high',id:'sheriff',name:'셰리프',kind:'sheriff',fireMode:'semi',fireRate:4,adsFireRate:4,adsZoom:1,equipTime:1,reserve:24,adsTransition:0,
    magazine:6,reloadTime:2.25,firstSpread:0.25,movementSpread:3,walkingSpread:1.2,crouchMovingSpread:.5,airSpread:7,bloomPerShot:0.9,maxBloom:3.2,bloomRecovery:2.4,resetTime:0.55,
    recoilRecovery:5.7,recoveryDelay:0.25,cameraScale:1,randomness:0.025,crouchSpread:0.75,crouchRecoil:0.9,adsSpread:1,adsMoveModifier:1,
    yawSwitchTime:0.6,yawSwitchChance:0,protectedBullets:6,
    damage:[{maxDistance:30,head:159.5,body:55,leg:46.75},{maxDistance:Infinity,head:145,body:50,leg:42.5}],
    recoil:[[1.8,0.08],[1.95,-0.04],[2.05,0.06],[2.1,0.1],[2.15,-0.06],[2.2,0.08]]},
  // Melee slot. Gun fields are inert (no magazine, spread or recoil); the
  // simulation routes attacks through KNIFE_ATTACKS instead of a bullet.
  knife:{id:'knife',name:'전술 나이프',kind:'knife',fireMode:'melee',fireRate:2,adsFireRate:2,adsZoom:1,equipTime:.6,reserve:0,adsTransition:0,movementSpeed:6.75,
    magazine:0,reloadTime:0,firstSpread:0,movementSpread:0,airSpread:0,bloomPerShot:0,maxBloom:0,bloomRecovery:1,resetTime:1,
    recoilRecovery:10,recoveryDelay:0,cameraScale:1,randomness:0,crouchSpread:1,crouchRecoil:1,adsSpread:1,adsMoveModifier:1,
    yawSwitchTime:1,yawSwitchChance:0,protectedBullets:0,
    damage:[{maxDistance:Infinity,head:50,body:50,leg:50}],
    recoil:[[0,0]]}
};
export const WEAPON_ORDER:GunId[]=['rifleA','rifleB','sheriff','operator'];
/** Every equippable item, in weapon-RNG seed order. The knife is appended so
 * the firearms keep the seeds recorded by earlier replays. */
export const EQUIP_ORDER:WeaponId[]=[...WEAPON_ORDER,'knife'];
/** Firearm values recorded by rules v2-v5 (before 12.27). Replays made with
 * those rules keep playing back with them; the official wiki values above
 * (reserve 50/60 since patch 6.11, airborne error +10/+10/+7) apply from
 * weapons-v6. Spreading over the current profile keeps each key's position, so
 * the legacy calibration fingerprint is byte-identical to the old one. */
const LEGACY_FIREARM_VALUES:Partial<Record<LegacyWeaponId,Partial<WeaponProfile>>>={rifleA:{reserve:75,airSpread:8.5},rifleB:{reserve:90,airSpread:8},sheriff:{airSpread:8}};
export const LEGACY_WEAPONS:Record<LegacyWeaponId,WeaponProfile>=Object.fromEntries((Object.keys(WEAPONS) as LegacyWeaponId[]).map(id=>[id,LEGACY_FIREARM_VALUES[id]?{...WEAPONS[id],
  ...LEGACY_FIREARM_VALUES[id]}:WEAPONS[id]])) as Record<LegacyWeaponId,WeaponProfile>;
export function weaponProfilesFor(current:boolean){return current?WEAPONS:LEGACY_WEAPONS;}
/** 13.01 arsenal profiles, built from the official values in ./arsenal. */
function arsenalProfile(s:ArsenalSpec):WeaponProfile{
  const [first,crouchFirst,max,,crouchMove,walk,run,air]=s.spread;const auto=s.fireMode==='auto';
  const zoom=s.alt&&(s.alt.kind==='ads'||s.alt.kind==='burst')?s.alt.zoom??1:1,spreadGain=Math.max(0,max-first);
  return {id:s.id,name:s.name,kind:s.id,fireMode:s.fireMode,fireRate:s.spinUp?s.spinUp.from:s.rate,adsFireRate:s.alt?.kind==='burst'?s.alt.burst!.rate:s.alt?.kind==='ads'?s.alt.rate:s.rate,
    adsZoom:zoom,
    equipTime:s.equip,reserve:s.reserve,adsTransition:zoom>=3?.25:zoom>1?.13:0,movementSpeed:s.run,penetration:s.penetration,magazine:s.magazine,reloadTime:s.reload,
    firstSpread:first,movementSpread:run,walkingSpread:walk,crouchMovingSpread:crouchMove,airSpread:air,
    bloomPerShot:spreadGain/(auto?7:3),maxBloom:spreadGain,bloomRecovery:spreadGain>0?spreadGain/.45:1,resetTime:Math.max(.3,1.6/s.rate),
    recoilRecovery:auto?6.5:5.5,recoveryDelay:Math.min(.25,1.3/s.rate),cameraScale:1,randomness:auto?.06:.03,crouchSpread:first>0?crouchFirst/first:.85,crouchRecoil:.8,
    adsSpread:zoom>1&&s.alt?.spread&&first>0?Math.max(.05,s.alt.spread.first/first):1,adsMoveModifier:s.adsMove,yawSwitchTime:.6,yawSwitchChance:auto?.1:0,protectedBullets:auto?6:s.magazine,
    damage:s.damage.map(d=>({maxDistance:d.to,head:d.head,body:d.body,leg:d.leg})),recoil:arsenalRecoil(s.recoil,auto?Math.min(30,s.magazine):Math.max(1,s.magazine)),
    category:s.category,cost:s.cost,...(s.pellets?{pellets:s.pellets}:{}),...(s.alt?{alt:s.alt}:{}),...(s.silenced?{silenced:true}:{}),...(s.spinUp?{spinUp:s.spinUp}:{}),
    ...(s.tightenShots?{tightenShots:s.tightenShots}:{}),...(s.reloadPerRound?{reloadPerRound:s.reloadPerRound}:{}),...(s.reloadByMissing?{reloadByMissing:s.reloadByMissing}:{}),
      reference:arsenalReference(s)};
}
export const ARSENAL_WEAPONS:Record<ArsenalId,WeaponProfile>=Object.fromEntries(ARSENAL_IDS.map(id=>[id,arsenalProfile(ARSENAL_SPECS[id])])) as Record<ArsenalId,WeaponProfile>;
/** gunplay-v17 (13.25): all 20 guns with their new recoil. Everything else (damage, rates, spread) is the same table. */
export const GUNPLAY_WEAPONS:Record<GunId,WeaponProfile>=Object.fromEntries([...WEAPON_ORDER.map(id=>WEAPONS[id as LegacyWeaponId]),...ARSENAL_IDS.map(id=>ARSENAL_WEAPONS[id])]
  .map(p=>[p.id,{...p,...gunplayValues(p.id as GunId,p.fireMode==='auto')}])) as Record<GunId,WeaponProfile>;
/** Every equippable item, original five and the 13.01 arsenal. */
export const ALL_WEAPONS:Record<WeaponId,WeaponProfile>={...WEAPONS,...ARSENAL_WEAPONS};
/** Official cost and category of the original four (Weapons page). */
export const LEGACY_SHOP:Record<'rifleA'|'rifleB'|'sheriff'|'operator',{category:WeaponCategory;cost:number}>={rifleA:{category:'rifle',cost:2900},rifleB:{category:'rifle',cost:2900},
  sheriff:{category:'sidearm',cost:800},operator:{category:'sniper',cost:4700}};
export const weaponCategory=(id:GunId):WeaponCategory=>ALL_WEAPONS[id].category??LEGACY_SHOP[id as keyof typeof LEGACY_SHOP].category;
export const weaponCost=(id:GunId):number=>ALL_WEAPONS[id].cost??LEGACY_SHOP[id as keyof typeof LEGACY_SHOP].cost;
/** Arsenal seeds follow the knife so every earlier weapon keeps its seed. */
export const ARSENAL_EQUIP_ORDER:WeaponId[]=[...EQUIP_ORDER,...ARSENAL_IDS];
export const ALL_GUNS:GunId[]=[...WEAPON_ORDER,...ARSENAL_IDS];
export const SIDEARMS:GunId[]=ALL_GUNS.filter(id=>weaponCategory(id)==='sidearm');
export const PRIMARY_WEAPONS:GunId[]=ALL_GUNS.filter(id=>weaponCategory(id)!=='sidearm');
export const SIDEARM:GunId='sheriff';
export const isGun=(id:WeaponId):id is GunId=>id!=='knife';
export const isPrimary=(id:WeaponId):id is GunId=>(PRIMARY_WEAPONS as WeaponId[]).includes(id);
export const isSidearm=(id:WeaponId):id is GunId=>(SIDEARMS as WeaponId[]).includes(id);
export const isArsenal=(id:WeaponId):id is ArsenalId=>(ARSENAL_IDS as readonly WeaponId[]).includes(id);
/** Number-row slots: 1 primary, 2 sidearm, 3 knife. */
export function weaponForSlot(slot:number,primary:GunId,sidearm:GunId=SIDEARM):WeaponId|null{return slot===1?primary:slot===2?sidearm:slot===3?'knife':null;}
export function slotOf(id:WeaponId):1|2|3{return id==='knife'?3:isSidearm(id)?2:1;}

/** Melee attacks. Damage ignores hit zone; elimination follows target health
 * (150) unless the free-practice rule eliminates on any hit. */
export const KNIFE_ATTACKS={
  slash:{damage:50,range:2.2,recovery:.5,cone:16},
  stab:{damage:75,range:1.9,recovery:.95,cone:12}
} as const;
export type KnifeAttack=keyof typeof KNIFE_ATTACKS;

export type KnifeStyle='real'|'fantasy'|'scifi';
export interface KnifeSkin {id:KnifeSkinId;name:string;style:KnifeStyle;description:string;}
export const KNIFE_SKINS:readonly KnifeSkin[]=[
  {id:'field',name:'필드 나이프',style:'real',description:'톱니 칼등 · 홈을 판 전투용 칼'},
  {id:'tanto',name:'탄토',style:'real',description:'물결 담금질 무늬 · 비단 끈 손잡이'},
  {id:'karambit',name:'카람빗',style:'real',description:'손가락 고리 · 갈고리형 곡도'},
  {id:'kunai',name:'쿠나이',style:'real',description:'망치 자국이 남은 통짜 단조 단검'},
  {id:'arming',name:'기사의 검',style:'real',description:'황동 상감 · 원반 자루 끝의 양날검'},
  {id:'obsidian',name:'흑요석 송곳니',style:'fantasy',description:'용암 균열이 빛나는 흑요석'},
  {id:'frost',name:'서리 룬검',style:'fantasy',description:'룬이 빛나는 빙하 얼음 검'},
  {id:'wyrm',name:'용의 이빨',style:'fantasy',description:'용의 턱이 문 송곳니 단검'},
  {id:'solar',name:'여명의 성검',style:'fantasy',description:'햇살이 흐르는 황금 날개 검'},
  {id:'aether',name:'에테르 블레이드',style:'scifi',description:'떠 있는 청록 에너지 날'},
  {id:'vector',name:'벡터 나이프',style:'scifi',description:'뼈대만 남긴 기계식 발광 칼날'},
  {id:'orbit',name:'오비트 카람빗',style:'scifi',description:'마디로 나뉜 붉은 광선 갈고리'},
  {id:'volt',name:'볼트 카타나',style:'scifi',description:'플라즈마 날 · 회로가 새겨진 검은 도신'}
];
export const KNIFE_SKIN_IDS=KNIFE_SKINS.map(s=>s.id);
export {damageAt} from '../../packages/vwe-physics/src/combat/damage';
export {horizontalFov as adsFov} from '../engine/rendering/projection';
