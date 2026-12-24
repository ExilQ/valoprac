import { DRILLS, type DrillSettings, type ValopracMode } from '../coach/drills.ts';
import type { Intent } from './understand.ts';
import { HELP_ARTICLES } from '../coach/knowledge.ts';
import { SKILLS } from '../coach/skills.ts';

/**
 * What the assistant asks the host page to do. The AI never touches the UI
 * itself: the host decides how (and whether) to carry out each action, and
 * validates every value again.
 */
export type UiAction =
  | { type: 'startDrill'; drillId: string; mode: ValopracMode; settings: DrillSettings }
  | { type: 'startMode'; mode: ValopracMode; settings: DrillSettings }
  | { type: 'openPage'; page: PageId; url?: string }
  | { type: 'openSetting'; key: string }
  | { type: 'setSetting'; key: string; value: number | boolean | string }
  | { type: 'openHelp'; articleId: string }
  | { type: 'askAI'; intent: Extract<Intent, 'performance' | 'plan' | 'progress' | 'bot_status' | 'bot_harder' | 'bot_easier'> };

/** Screens the host routes to. Guides are public pages and carry their URL. */
export type PageId = 'home' | 'settings' | 'history' | 'reviewLab' | 'scenarioEditor' | 'guide';

export type CommandKind = 'drill' | 'mode' | 'page' | 'setting' | 'help' | 'ai';

export interface Command {
  id: string;
  kind: CommandKind;
  /** Korean label shown in the palette. */
  title: string;
  /** Other names people type for it (Korean, English, slang). */
  aliases: readonly string[];
  action: UiAction;
}

/**
 * A setting the host lets the assistant change. VALOPRAC's own setting keys
 * are not hard-coded here: the host registers what it exposes, with limits.
 */
export type SettingSpec =
  /**
   * `nudge` is how far "올려/내려" moves the value. Default: 10 % of the
   * current value (at least one step), which suits multiplicative values like
   * sensitivity; give a fixed nudge for linear ones (volume 10, FOV 5).
   */
  | { key: string; label: string; aliases?: readonly string[]; kind: 'number'; min: number; max: number; step: number; unit?: string; nudge?: number }
  | { key: string; label: string; aliases?: readonly string[]; kind: 'boolean' }
  /** Options in order from lowest to highest when they have an order ("그래픽 낮춰" steps one option down). */
  | { key: string; label: string; aliases?: readonly string[]; kind: 'enum'; ordered?: boolean; options: readonly { value: string; label: string; aliases?: readonly string[] }[] };

const LEVEL_KO = { measure: '측정', core: '기본', advanced: '심화' } as const;

/** VALOPRAC's training modes as its own help describes them. */
const MODES: readonly { id: string; title: string; aliases: string[]; mode: ValopracMode; settings: DrillSettings }[] = [
  { id: 'free', title: '자유 훈련장', aliases: ['자유 훈련', '훈련장', '연습장', 'free', 'range', 'sandbox'], mode: 'free', settings: {} },
  { id: 'precision', title: '헤드샷 정밀도', aliases: ['헤드샷', '정밀', '에임', 'precision', 'headshot', 'aim'], mode: 'precision', settings: {} },
  { id: 'braking', title: '제동과 카운터 스트레이핑', aliases: ['제동', '카운터 스트레이핑', '카운터', '무빙 사격', 'braking', 'counter strafe'], mode: 'braking', settings: {} },
  { id: 'spray', title: '스프레이 제어', aliases: ['스프레이', '반동', '연사', 'spray', 'recoil'], mode: 'spray', settings: {} },
  { id: 'tracking', title: '이동 표적 추적', aliases: ['추적', '트래킹', '이동 표적', 'tracking'], mode: 'tracking', settings: {} },
  { id: 'tactical', title: '전술 맵 (피킹 연구소)', aliases: ['전술 맵', '피킹', '피킹 연구소', '봇 교전', '수비 봇', 'tactical', 'peek'], mode: 'free', settings: { practiceMap: 'tactical' } },
  { id: 'hold', title: '대기샷 훈련', aliases: ['대기샷', '홀딩', '각 잡기', '각 지키기', 'hold', 'holding'], mode: 'free', settings: { practiceMap: 'hold-mid', targetCount: 1 } },
  { id: 'bunny', title: '버니합 훈련', aliases: ['버니합', '버니', 'bunny hop'], mode: 'free', settings: { practiceMap: 'bunny' } },
  { id: 'wallbang', title: '월샷 훈련', aliases: ['월샷', '벽샷', '벽 관통', '월뱅', 'wallbang'], mode: 'free', settings: { practiceMap: 'wallbang' } },
];

const PAGES: readonly Command[] = [
  { id: 'page:home', kind: 'page', title: '홈', aliases: ['메인', '처음 화면', 'home'], action: { type: 'openPage', page: 'home' } },
  { id: 'page:settings', kind: 'page', title: '설정', aliases: ['옵션', '환경 설정', '감도 설정', '그래픽 설정', '키 설정', 'settings', 'options'], action: { type: 'openPage', page: 'settings' } },
  { id: 'page:history', kind: 'page', title: '훈련 기록', aliases: ['기록', '히스토리', '내 기록', '통계', 'history', 'stats'], action: { type: 'openPage', page: 'history' } },
  { id: 'page:review', kind: 'page', title: 'Review Lab', aliases: ['리뷰 랩', '리뷰', '실전 리뷰', '복기 연구실', '복기', 'review'], action: { type: 'openPage', page: 'reviewLab', url: 'https://valoprac.trade/review/' } },
  { id: 'page:editor', kind: 'page', title: '시나리오 편집기', aliases: ['편집기', '에디터', '시나리오', 'editor', 'scenario'], action: { type: 'openPage', page: 'scenarioEditor' } },
  { id: 'guide:aim', kind: 'page', title: '조준·감도 방법론 가이드', aliases: ['감도 비교', 'aim science', '방법론'], action: { type: 'openPage', page: 'guide', url: 'https://valoprac.trade/aim-methodology.html' } },
  { id: 'guide:footsteps', kind: 'page', title: '발소리 가이드', aliases: ['발소리', '소리 누적', 'footsteps'], action: { type: 'openPage', page: 'guide', url: 'https://valoprac.trade/footsteps.html' } },
  { id: 'guide:tactical', kind: 'page', title: '전술 피킹 가이드', aliases: ['피킹 가이드', '전술 가이드', 'tactical guide'], action: { type: 'openPage', page: 'guide', url: 'https://valoprac.trade/tactical-guide.html' } },
];

const AI_COMMANDS: readonly Command[] = [
  { id: 'ai:performance', kind: 'ai', title: '내 약점 분석', aliases: ['약점', '분석', '진단', '실력 분석', 'analysis'], action: { type: 'askAI', intent: 'performance' } },
  { id: 'ai:plan', kind: 'ai', title: '오늘의 훈련 계획', aliases: ['훈련 계획', '추천 훈련', '루틴', 'plan'], action: { type: 'askAI', intent: 'plan' } },
  { id: 'ai:progress', kind: 'ai', title: '훈련 진행 상황', aliases: ['진행 상황', '목표 달성', 'progress'], action: { type: 'askAI', intent: 'progress' } },
  { id: 'ai:bot', kind: 'ai', title: '봇 난이도 확인', aliases: ['봇 난이도', '난이도', 'bot'], action: { type: 'askAI', intent: 'bot_status' } },
  { id: 'ai:harder', kind: 'ai', title: '봇 더 어렵게', aliases: ['난이도 올리기', '어렵게', 'harder'], action: { type: 'askAI', intent: 'bot_harder' } },
  { id: 'ai:easier', kind: 'ai', title: '봇 더 쉽게', aliases: ['난이도 내리기', '쉽게', 'easier'], action: { type: 'askAI', intent: 'bot_easier' } },
];

let defaults: readonly Command[] | null = null;
/** The commands that exist in every VALOPRAC build this package targets. */
export const defaultCommands = (): Command[] => [...(defaults ??= buildCommands())];

function buildCommands(): Command[] {
  const drills: Command[] = DRILLS.map((d) => ({
    id: `drill:${d.id}`, kind: 'drill', title: d.title,
    aliases: [`${SKILLS[d.skill].label} ${LEVEL_KO[d.level]}`, `${SKILLS[d.skill].label} 연습`],
    action: { type: 'startDrill', drillId: d.id, mode: d.mode, settings: { ...d.settings } },
  }));
  const modes: Command[] = MODES.map((m) => ({
    id: `mode:${m.id}`, kind: 'mode', title: m.title, aliases: m.aliases,
    action: { type: 'startMode', mode: m.mode, settings: { ...m.settings } },
  }));
  const help: Command[] = HELP_ARTICLES.map((a) => ({
    id: `help:${a.id}`, kind: 'help', title: a.title, aliases: a.keywords.slice(0, 6),
    action: { type: 'openHelp', articleId: a.id },
  }));
  return [...modes, ...drills, ...PAGES, ...AI_COMMANDS, ...help];
}

/** Palette entries for host-registered settings. */
export function settingCommand(spec: SettingSpec): Command {
  return { id: `setting:${spec.key}`, kind: 'setting', title: spec.label, aliases: spec.aliases ?? [], action: { type: 'openSetting', key: spec.key } };
}
