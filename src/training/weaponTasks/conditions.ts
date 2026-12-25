// Weapon tasks: one short task for the skill each kind of gun really needs. The conditions are fixed,
// so two runs with one gun can be compared; only sensitivity, crosshair and sound stay the player's own.
import {ALL_GUNS,weaponCategory} from '../../config/weapons';
import type {GunId,Settings,WeaponId} from '../../engine/types';

export type WeaponTaskId='sniper'|'sidearm'|'rifle'|'close';
export type BotSkill=Settings['defenderSkill'];
/** Raise it with any change to a task (targets, distances, seconds, rounds, bot): records under different numbers are kept apart. */
export const WEAPON_TASK_VERSION=1;
/** Recorded with the session. The gun is part of it, because a sniper run often ends with the knife in hand. */
export interface WeaponTaskOptions {readonly version:typeof WEAPON_TASK_VERSION;readonly task:WeaponTaskId;readonly weapon:GunId}

export const TASK_SECONDS=60;
export const TASK_ROUNDS=10;
/** Rough length of a round task, pauses included, for plans that count minutes. */
const ROUND_TASK_SECONDS=90;

export interface WeaponTask {
 id:WeaponTaskId;title:string;gun:string;how:string;
 /** What the score counts. */
 score:string;
 categories:readonly ReturnType<typeof weaponCategory>[];
 /** Used when the player holds no gun that fits. */
 fallback:GunId;
 kind:'range'|'duel'}
export const WEAPON_TASKS:readonly WeaponTask[]=[
 {id:'sniper',title:'저격총 한 발 끊기',gun:'저격총',score:'깔끔한 저격',categories:['sniper'],fallback:'operator',kind:'range',
  how:'표적이 나오면 스코프를 켜고 바로 쏜 뒤, 1초 안에 다른 무기로 바꾸세요. 저격총을 다시 들고 스코프를 끈 채 기다리면 다음 표적이 나옵니다.'},
 {id:'rifle',title:'소총 조준 옮기기',gun:'소총',score:'제거',categories:['rifle'],fallback:'rifleA',kind:'range',
  how:'표적이 셋씩 나옵니다. 한 명을 잡으면 바로 다음 표적으로 조준을 옮기세요. 옮기는 동안에는 쏘지 마세요.'},
 {id:'sidearm',title:'권총으로 소총 상대하기',gun:'권총',score:'승리',categories:['sidearm'],fallback:'classic',kind:'duel',
  how:'소총을 든 봇과 10라운드를 싸웁니다. 엄폐를 끼고 가까이 붙은 뒤, 첫 발을 정확하게 쏘세요.'},
 {id:'close',title:'근거리 움직이며 싸우기',gun:'산탄총 · 기관단총',score:'승리',categories:['shotgun','smg'],fallback:'spectre',kind:'duel',
  how:'달려드는 봇과 가까운 거리에서 10라운드를 싸웁니다. 멈춰 서지 말고 좌우로 움직이면서 쏘세요.'},
];
export const weaponTask=(id:WeaponTaskId):WeaponTask=>WEAPON_TASKS.find(t=>t.id===id)!;
export const isWeaponTaskId=(v:unknown):v is WeaponTaskId=>WEAPON_TASKS.some(t=>t.id===v);
export const isGun=(v:unknown):v is GunId=>(ALL_GUNS as unknown[]).includes(v);
export const fitsTask=(task:WeaponTaskId,weapon:unknown):weapon is GunId=>isGun(weapon)&&weaponTask(task).categories.includes(weaponCategory(weapon));
/** The task that trains this gun; heavy guns and the knife have none. */
export const taskFor=(weapon:WeaponId):WeaponTask|null=>isGun(weapon)?WEAPON_TASKS.find(t=>fitsTask(t.id,weapon))??null:null;
export const taskGuns=(task:WeaponTaskId):readonly GunId[]=>ALL_GUNS.filter(id=>fitsTask(task,id));
/** The first of the given guns that fits the task, or the task's own. */
export const gunFor=(task:WeaponTaskId,...held:readonly WeaponId[]):GunId=>held.find((id):id is GunId=>fitsTask(task,id))??weaponTask(task).fallback;
export const taskSeconds=(task:WeaponTaskId)=>weaponTask(task).kind==='range'?TASK_SECONDS:ROUND_TASK_SECONDS;

/** Steps of today's training are named by an id; a weapon task's is `task:<id>`. */
export const taskStep=(task:WeaponTaskId)=>`task:${task}`;
export const taskOfStep=(step:unknown):WeaponTaskId|null=>{
 const id=typeof step==='string'&&step.startsWith('task:')?step.slice(5):null;return isWeaponTaskId(id)?id:null;};

/** Everything besides the gun and the bot's skill that could make a task easier or harder. */
const SHARED:Partial<Settings>={drill:'none',analysisWall:false,targetSize:1,targetSpeed:1,behavior:'stationary',botDifficulty:'normal',eliminationRule:'damage',
 infiniteReserve:true,autoReload:true,movementPhysics:'valorant',idealCompensation:false,fov:103};
const RANGE:Partial<Settings>={...SHARED,practiceMap:'range',targetCount:1,targetDistance:20,infiniteMagazine:true};
const DUEL:Partial<Settings>={...SHARED,practiceMap:'duel-close',targetCount:1,infiniteMagazine:false,combatMode:'gunfight',exposureEnabled:true,
 defenderWeapon:'rifleA',defenderAimSpeed:180,defenderAimAcceleration:1200,defenderStability:.7,defenderFirstShotError:.8,defenderRecoilControl:.6,defenderTactics:.55,
 defenderReaction:.42,defenderAccuracy:.75,defenderReposition:.45};
/** `skill` only matters where a bot fights back. */
export const taskSettings=(task:WeaponTaskId,skill:BotSkill):Partial<Settings>=>weaponTask(task).kind==='range'?RANGE
 :{...DUEL,botMovement:task==='close'?'closeRush':'random',defenderSkill:skill};
/** Whether these settings are still the task's own. The bot's skill is part of the record instead. */
export const taskConditionsKept=(task:WeaponTaskId,settings:Settings)=>
 Object.entries(taskSettings(task,settings.defenderSkill)).every(([key,value])=>settings[key as keyof Settings]===value);
