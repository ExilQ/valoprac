// 13.40 skill test: six short parts under conditions that are the same for everyone. Only the
// sensitivity is the player's own. The results are read with the coach's own skill definitions.
import {SKILL_ORDER} from '../../../packages/valoprac-ai/src/coach/skills';
import type {SkillId} from '../../../packages/valoprac-ai/src/coach/types';
import type {Mode,Settings,WeaponId} from '../../engine/types';

/**
 * Number of these conditions. Raise it with any change to a part (gun, targets, distance, seconds):
 * results under different numbers are never compared or drawn as one line.
 */
export const TEST_CONDITIONS=1;
/** Recorded with each part's session, so a replay runs the same targets. */
export interface SkillTestOptions {readonly version:typeof TEST_CONDITIONS;readonly part:SkillId}

export const TEST_WEAPON:WeaponId='rifleA';
export interface TestPart {skill:SkillId;title:string;how:string;mode:Mode;seconds:number;settings:Partial<Settings>}

const part=(skill:SkillId,title:string,mode:Mode,seconds:number,settings:Partial<Settings>,how:string):TestPart=>({skill,title,mode,seconds,settings,how});
/** The parts in the order they are played. */
export const TEST_PARTS:readonly TestPart[]=[
  part('firstShot','첫 발','precision',80,{behavior:'appearing',targetCount:3,targetDistance:15},
    '나타나는 표적의 머리에 첫 발을 맞히세요. 빗나가도 이어서 쏘지 말고 다음 표적을 노리세요.'),
  part('tracking','추적','tracking',40,{behavior:'strafe',targetCount:4},
    '좌우로 움직이는 표적의 머리에 조준선을 계속 올려 두세요.'),
  part('spray','반동','spray',30,{behavior:'stationary',targetCount:1},
    '벽 중앙을 보고 탄창을 비우세요. 탄착이 한곳에 모이도록 반동을 잡으세요.'),
  part('braking','제동','braking',100,{behavior:'stationary',targetCount:3},
    '좌우로 움직이다 멈추고 쏘세요. 완전히 멈춘 뒤에 쏜 비율을 잽니다.'),
  part('reaction','반응','tracking',60,{behavior:'reactive',targetCount:4},
    '표적이 방향을 바꾸는 순간 바로 따라가 머리에 조준선을 올리세요.'),
  part('headshot','헤드샷','precision',70,{behavior:'stationary',targetCount:5,targetDistance:24},
    '서 있는 표적의 머리만 노려 한 발씩 쏘세요.'),
];
export const TEST_SECONDS=TEST_PARTS.reduce((sum,p)=>sum+p.seconds,0);
export const testPart=(skill:unknown):TestPart|undefined=>TEST_PARTS.find(p=>p.skill===skill);
export const isTestSkill=(skill:unknown):skill is SkillId=>SKILL_ORDER.includes(skill as SkillId);

/** Everything besides the sensitivity that could make a part easier or harder. */
const SHARED:Partial<Settings>={practiceMap:'range',drill:'none',analysisWall:false,targetSize:1,targetSpeed:1,botDifficulty:'normal',
  eliminationRule:'head',infiniteReserve:true,autoReload:true,infiniteMagazine:false,movementPhysics:'valorant',idealCompensation:false,fov:103};
export const partSettings=(p:TestPart):Partial<Settings>=>({...SHARED,...p.settings,duration:p.seconds});
