import type { BotStyleId } from '../bot/profiles.ts';
import type { SkillId } from './types.ts';

/** Values map onto VALOPRAC's Mode / Behavior / Settings fields (src/engine/types.ts). */
export type ValopracMode = 'precision' | 'braking' | 'spray' | 'tracking' | 'free';
export type ValopracBehavior = 'stationary' | 'strafe' | 'random' | 'stopGo' | 'crouch' | 'peek' | 'appearing';

export interface DrillSettings {
  weapon?: 'rifleA' | 'rifleB' | 'sheriff' | 'operator' | 'classic' | 'shorty' | 'frenzy' | 'ghost' | 'bandit' | 'stinger' | 'spectre' | 'bucky' | 'judge'
    | 'bulldog' | 'guardian' | 'warden' | 'marshal' | 'outlaw' | 'ares' | 'odin';
  behavior?: ValopracBehavior;
  /** The hold, bunny and wallbang maps are practices of their own: the host adds their usual defaults. */
  practiceMap?: 'range' | 'tactical' | 'hold-close' | 'hold-mid' | 'hold-long' | 'bunny' | 'wallbang';
  targetCount?: number;
  targetSpeed?: number;
  targetDistance?: number;
  duration?: number;
}

/**
 * - volume: enough evidence recorded (rate skills count trials, e.g. shots;
 *   value skills count sessions that produced a measurement).
 * - improve: beat the estimate the plan started from by `by` display units
 *   (or by a fraction of it when `relative`), in the skill's better direction.
 * - reach: reach an absolute value in display units, in the better direction.
 * - botWinRate: win share against bots since the plan started (draws count half).
 */
export type DrillGoal =
  | { kind: 'volume'; skill: SkillId; min: number }
  | { kind: 'improve'; skill: SkillId; by: number; relative?: boolean }
  | { kind: 'reach'; skill: SkillId; value: number }
  | { kind: 'botWinRate'; min: number; minEngagements: number };

export interface Drill {
  id: string;
  skill: SkillId;
  level: 'measure' | 'core' | 'advanced';
  title: string;
  mode: ValopracMode;
  settings: DrillSettings;
  minutes: number;
  /** Korean instructions shown to the player. */
  instructions: string;
  /** Korean success criterion in the skill's metric. */
  success: string;
  /** Machine-checkable form of `success`, evaluated by the integrated AI's progress tracker. */
  goals: readonly DrillGoal[];
  /** How the integrated AI should configure bots for this drill. */
  bot: { style: BotStyleId; difficultyOffset: number };
}

export const DRILLS: readonly Drill[] = [
  // headshot
  { id: 'hs-measure', skill: 'headshot', level: 'measure', title: '헤드샷 기준 측정', mode: 'precision', minutes: 2,
    settings: { weapon: 'rifleA', behavior: 'stationary', targetCount: 5, duration: 60 },
    instructions: '고정 표적을 평소 속도로 쏘세요. 실력을 재는 회차이므로 무리하게 빠르거나 느리게 하지 마세요.',
    success: '사격 40발 이상 기록', goals: [{ kind: 'volume', skill: 'headshot', min: 40 }],
    bot: { style: 'anchor', difficultyOffset: -0.2 } },
  { id: 'hs-core', skill: 'headshot', level: 'core', title: '머리 높이 고정 정밀 사격', mode: 'precision', minutes: 5,
    settings: { weapon: 'rifleA', behavior: 'stationary', targetCount: 5, targetDistance: 15, duration: 90 },
    instructions: '조준점을 항상 머리 높이에 두고, 표적 사이를 옮길 때 수직으로 흔들리지 않게 수평으로만 이동하세요. 한 발씩 끊어 쏩니다.',
    success: '헤드샷 비율이 현재 추정치보다 5%p 이상 높게', goals: [{ kind: 'improve', skill: 'headshot', by: 5 }],
    bot: { style: 'anchor', difficultyOffset: -0.1 } },
  { id: 'hs-adv', skill: 'headshot', level: 'advanced', title: '거리 변화 정밀 사격', mode: 'precision', minutes: 5,
    settings: { weapon: 'sheriff', behavior: 'crouch', targetCount: 4, targetDistance: 25, duration: 90 },
    instructions: '앉았다 일어나는 표적의 머리 높이 변화를 읽고 쏘세요. 셰리프는 연사보다 한 발의 정확도가 중요합니다.',
    success: '헤드샷 비율 목표 55%', goals: [{ kind: 'reach', skill: 'headshot', value: 55 }],
    bot: { style: 'anchor', difficultyOffset: 0 } },
  // first shot
  { id: 'fs-measure', skill: 'firstShot', level: 'measure', title: '첫 발 기준 측정', mode: 'precision', minutes: 2,
    settings: { weapon: 'rifleA', behavior: 'appearing', targetCount: 3, duration: 60 },
    instructions: '나타나는 표적에 첫 발만 집중해서 쏘세요.', success: '표적 15개 이상 처치', goals: [{ kind: 'volume', skill: 'firstShot', min: 15 }],
    bot: { style: 'anchor', difficultyOffset: -0.2 } },
  { id: 'fs-core', skill: 'firstShot', level: 'core', title: '등장 표적 첫 발', mode: 'precision', minutes: 6,
    settings: { weapon: 'rifleA', behavior: 'appearing', targetCount: 3, targetDistance: 15, duration: 120 },
    instructions: '표적이 나올 위치에 조준점을 미리 두고(크로스헤어 배치), 나타나면 작게 보정해 한 발로 끝내세요. 빗나가면 연사하지 말고 다음 표적을 기다리세요.',
    success: '첫 발 헤드샷 비율이 현재보다 5%p 이상 높게', goals: [{ kind: 'improve', skill: 'firstShot', by: 5 }],
    bot: { style: 'aggressor', difficultyOffset: -0.1 } },
  { id: 'fs-adv', skill: 'firstShot', level: 'advanced', title: '전술 맵 각 확인 첫 발', mode: 'free', minutes: 5,
    settings: { weapon: 'rifleA', practiceMap: 'tactical', duration: 180 },
    instructions: '전술 맵에서 수비 봇이 지키는 각을 하나씩 열며 첫 발 헤드샷을 노리세요. 각을 넓게 열지 말고 조금씩(슬라이스) 여세요.',
    success: '봇 교전 승률 50% 이상', goals: [{ kind: 'botWinRate', min: 0.5, minEngagements: 10 }],
    bot: { style: 'anchor', difficultyOffset: 0 } },
  // braking
  { id: 'br-measure', skill: 'braking', level: 'measure', title: '제동 타이밍 측정', mode: 'braking', minutes: 2,
    settings: { weapon: 'rifleA', behavior: 'stationary', duration: 60 },
    instructions: '좌우로 움직이다 멈추고 쏘기를 평소처럼 반복하세요.', success: '제동 샘플 20회 이상', goals: [{ kind: 'volume', skill: 'braking', min: 20 }],
    bot: { style: 'anchor', difficultyOffset: -0.2 } },
  { id: 'br-core', skill: 'braking', level: 'core', title: '멈춘 뒤 쏘기 리듬', mode: 'braking', minutes: 6,
    settings: { weapon: 'rifleA', behavior: 'stationary', duration: 120 },
    instructions: '제동 HUD를 켜고, 속도가 정확도 임계값 아래로 떨어진 뒤에 쏘세요. 키를 떼는 제동과 반대 키 제동을 번갈아 비교해 내 손에 맞는 쪽을 찾으세요.',
    success: '이른 사격 비율 20% 이하', goals: [{ kind: 'reach', skill: 'braking', value: 20 }],
    bot: { style: 'anchor', difficultyOffset: -0.1 } },
  { id: 'br-adv', skill: 'braking', level: 'advanced', title: '피킹 후 정지 사격', mode: 'free', minutes: 5,
    settings: { weapon: 'rifleA', practiceMap: 'tactical', duration: 180 },
    instructions: '모서리에서 빠르게 나와 멈춘 뒤 쏘세요. 봇은 움직이며 쏘는 상대를 놓치지 않습니다. 멈추는 순간을 짧고 확실하게.',
    success: '이른 사격 비율 10% 이하, 봇 교전 승률 50% 이상', goals: [{ kind: 'reach', skill: 'braking', value: 10 }, { kind: 'botWinRate', min: 0.5, minEngagements: 10 }],
    bot: { style: 'anchor', difficultyOffset: 0 } },
  // spray
  { id: 'sp-measure', skill: 'spray', level: 'measure', title: '스프레이 기준 측정', mode: 'spray', minutes: 2,
    settings: { weapon: 'rifleA', duration: 60 }, instructions: '벽 중앙에 연사하세요. 보정은 평소처럼.',
    success: '스프레이 기록 2세션 이상', goals: [{ kind: 'volume', skill: 'spray', min: 2 }],
    bot: { style: 'anchor', difficultyOffset: -0.2 } },
  { id: 'sp-core', skill: 'spray', level: 'core', title: '반동 궤적 따라 내리기', mode: 'spray', minutes: 5,
    settings: { weapon: 'rifleA', duration: 120 },
    instructions: '반동 분석 화면의 궤적을 보고, 처음 5~8발 구간을 먼저 안정시키세요. 끝까지 쏘기보다 앞부분의 일관성이 우선입니다.',
    success: '탄착 평균 반경이 현재보다 15% 작게', goals: [{ kind: 'improve', skill: 'spray', by: 0.15, relative: true }],
    bot: { style: 'anchor', difficultyOffset: -0.1 } },
  { id: 'sp-adv', skill: 'spray', level: 'advanced', title: '라이플 교대 스프레이', mode: 'spray', minutes: 5,
    settings: { weapon: 'rifleB', duration: 120 },
    instructions: '다른 라이플로 같은 연습을 하며 패턴 차이에 적응하세요.', success: '교대 라이플 탄착 평균 반경 0.5 m 이하',
    goals: [{ kind: 'reach', skill: 'spray', value: 0.5 }],
    bot: { style: 'anchor', difficultyOffset: 0 } },
  // tracking
  { id: 'tr-measure', skill: 'tracking', level: 'measure', title: '추적 기준 측정', mode: 'tracking', minutes: 2,
    settings: { behavior: 'strafe', duration: 60 }, instructions: '좌우로 움직이는 표적의 머리를 따라가세요.',
    success: '추적 세션 2회 이상', goals: [{ kind: 'volume', skill: 'tracking', min: 2 }],
    bot: { style: 'aggressor', difficultyOffset: -0.2 } },
  { id: 'tr-core', skill: 'tracking', level: 'core', title: '방향 전환 추적', mode: 'tracking', minutes: 6,
    settings: { behavior: 'random', targetSpeed: 1, duration: 120 },
    instructions: '표적의 방향 전환을 예측하지 말고, 바뀐 순간 바로 따라가세요. 손목보다 팔 전체로 부드럽게.',
    success: '머리 추적 비율이 현재보다 5%p 이상 높게', goals: [{ kind: 'improve', skill: 'tracking', by: 5 }],
    bot: { style: 'aggressor', difficultyOffset: -0.1 } },
  { id: 'tr-adv', skill: 'tracking', level: 'advanced', title: '멈춤-이동 추적', mode: 'tracking', minutes: 5,
    settings: { behavior: 'stopGo', targetSpeed: 1.2, duration: 120 },
    instructions: '멈췄다 움직이는 표적에서 멈추는 순간 조준이 앞서 나가지 않게 하세요.', success: '머리 추적 비율 45%',
    goals: [{ kind: 'reach', skill: 'tracking', value: 45 }],
    bot: { style: 'aggressor', difficultyOffset: 0 } },
  // reaction
  { id: 'rt-measure', skill: 'reaction', level: 'measure', title: '반응 기준 측정', mode: 'tracking', minutes: 2,
    settings: { behavior: 'random', duration: 60 }, instructions: '방향을 바꾸는 표적을 따라가세요.',
    success: '방향 전환 반응 3회 이상 기록된 세션 1개', goals: [{ kind: 'volume', skill: 'reaction', min: 1 }],
    bot: { style: 'aggressor', difficultyOffset: -0.2 } },
  { id: 'rt-core', skill: 'reaction', level: 'core', title: '좌우 전환 반응', mode: 'tracking', minutes: 5,
    settings: { behavior: 'strafe', targetSpeed: 1.2, duration: 120 },
    instructions: '표적이 방향을 바꾸는 순간을 화면 가운데에서 보고, 늦게 따라가는 시간을 줄이세요.',
    success: '반응 중앙값이 현재보다 30 ms 이상 빠르게', goals: [{ kind: 'improve', skill: 'reaction', by: 0.03 }],
    bot: { style: 'aggressor', difficultyOffset: -0.1 } },
  { id: 'rt-adv', skill: 'reaction', level: 'advanced', title: '공격형 봇 대응', mode: 'free', minutes: 5,
    settings: { practiceMap: 'tactical', duration: 180 },
    instructions: '먼저 피킹해 오는 공격형 봇을 각을 지키며 맞이하세요. 조준점은 봇이 나올 머리 높이에.',
    success: '봇 교전 승률 50% 이상', goals: [{ kind: 'botWinRate', min: 0.5, minEngagements: 10 }],
    bot: { style: 'aggressor', difficultyOffset: 0 } },
];

/** Drills on the tactical map put defender bots in front of the player. */
export const drillUsesBots = (drill: Drill) => drill.settings.practiceMap === 'tactical';

export function drillsFor(skill: SkillId, level?: Drill['level']): Drill[] {
  return DRILLS.filter((d) => d.skill === skill && (!level || d.level === level));
}

export function drillById(id: string): Drill | undefined {
  return DRILLS.find((d) => d.id === id);
}
