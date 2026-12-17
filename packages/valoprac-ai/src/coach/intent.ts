import { SKILL_ORDER, SKILLS } from './skills.ts';
import type { SkillId } from './types.ts';

/** 'command' is assigned by the integrated AI when a request maps to a UI action; classifyIntent never returns it. */
export type Intent = 'bot_harder' | 'bot_easier' | 'bot_status' | 'duels' | 'weekly' | 'session' | 'progress' | 'plan' | 'performance' | 'help' | 'command' | 'greeting' | 'unknown';

export interface IntentResult {
  intent: Intent;
  /** Skill the message names, e.g. "스프레이 연습 추천" → spray. */
  skill: SkillId | null;
}

const RULES: [Intent, RegExp][] = [
  // "봇이 너무 어려워" is a complaint (→ easier); "더 어렵게 해줘" is a request (→ harder).
  ['bot_easier', /((너무|넘)\s*(어려|힘들|세|강해))|(더\s*(쉽|약하))|쉽게|약하게|(난이도.*(내려|낮춰))|easier/i],
  ['bot_harder', /((너무|넘)\s*(쉬|약해|약하))|(더\s*(어렵|강하|세게|빡세))|어렵게|강하게|빡세게|(난이도.*(올려|높여))|harder/i],
  // "퍼져", "떨어져" end in 져 but do not mean losing, so 져 must start a word.
  // "왜 자꾸 져?" asks for a review of lost fights, not for an easier bot.
  ['duels', /((왜|자꾸|계속|맨날|항상).*((?<![가-힣])(져|졌|지는|지고)|패배|밀려))|((교전|결투|싸움|1\s*[대:]\s*1).*(분석|리뷰|복기|어땠|어때|왜))|((지는|진|졌던|패배\s*)\s*(이유|원인))/],
  ['bot_status', /((지금|현재).*(난이도|봇))|((난이도|봇).*(몇|어느 정도|얼마|수준|상태|지금|현재|어때|어떤 상태|어떻게 돼))/],
  // A week, not one session or the plan: "이번 주 어땠어?", "주간 요약".
  ['weekly', /((이번|요번|지난|최근)\s*주|일주일|주간|weekly)/i],
  // One finished session ("방금 세션 어땠어?"), not the whole plan.
  ['session', /(((방금|이번|마지막|아까)\s*(한\s*)?(세션|판|기록|결과|연습|훈련|거|것)).*(어땠|어때|분석|설명|해석|평가|봐\s*줘|잘한|잘했|괜찮))|((세션|결과)\s*(설명|해석))/],
  // Asked before 'plan': "오늘 훈련 어땠어" is about results, not a new plan.
  ['progress', /(진행\s*(상황|도|률)|달성|목표.*(했|됐|어때|어떻게)|((훈련|연습|계획).*(어땠|어때|결과|얼마나))|progress)/i],
  ['plan', /(계획|루틴|커리큘럼|(뭐|무엇|뭘|어떤\s*(걸|거|것)).*(연습|훈련)|((뭐|무엇|어디)\s*부터)|((연습|훈련)\s*해야\s*(돼|해|할까|하나))|((연습|훈련|드릴|모드).*추천)|(추천.*(연습|훈련|드릴|모드))|오늘.*(훈련|연습)|다음.*(훈련|연습)|((뭐|무엇|뭘)\s*(하면\s*(돼|될까|좋을까|좋아)|할까|해야\s*(돼|할까)))|드릴(?!.*(저장|공유|편집|만드|만들|삭제|지우))|plan|routine)/i],
  ['performance', /(약점|강점|분석|진단|실력|부족|잘하|못하|성과|점수|내\s*기록(?!.*(어디|저장|지우|삭제|백업|옮기|내보내))|내\s*통계|어디가\s*문제|((내|제)\s*(에임|조준|피지컬|폼|반응\s*속도|반응|헤드샷|첫\s*발|스프레이|반동|추적|트래킹|제동)\s*(은|는|이|가)?\s*(어때|어떤|괜찮))|(왜\s*(이렇게|자꾸|계속)?\s*(안|못)\s*맞)|(늘고|늘었|늘긴|성장|발전했|좋아지고|좋아졌|나아지고|나아졌)|weak|analy)/i],
  ['greeting', /^\s*(안녕|하이|ㅎㅇ|반가|hello|hi\b)/i],
];

const HOW_TO_IMPROVE = /(어떻게|어케).*(올려|올리|높여|높이|늘려|늘리|키워|키우|개선|고쳐|고치|좋아지|좋아져|나아지|나아져)/;
const MECHANIC = /(움직이면서|뛰면서|걸으면서|이동\s*(하면서|중에?)|무빙\s*샷)/;
const AIM_WORDS = /(에임|조준|피지컬|실력|명중|적중)/;

export function classifyIntent(message: string, helpScore: number): IntentResult {
  const text = message.trim();
  const lower = text.toLowerCase();
  const skill = SKILL_ORDER.find((id) => SKILLS[id].tagKeywords.some((k) => k.length > 1 && lower.includes(k))) ?? null;
  for (const [intent, pattern] of RULES) {
    if (intent === 'greeting' && helpScore >= HELP_THRESHOLD) continue;
    // "헤드샷 어떻게 올려?" asks for practice, but "감도/볼륨/fps 어떻게 올려?" is a settings question.
    if (intent === 'plan' && HOW_TO_IMPROVE.test(text) && (skill || AIM_WORDS.test(text))) return { intent, skill };
    // "움직이면서 쏘면 왜 안 맞아" asks how a mechanic works (moving inaccuracy), not for a diagnosis.
    if (intent === 'performance' && MECHANIC.test(text) && helpScore >= HELP_THRESHOLD) return { intent: 'help', skill };
    if (pattern.test(text)) return { intent, skill };
  }
  if (helpScore >= HELP_THRESHOLD) return { intent: 'help', skill };
  return { intent: 'unknown', skill };
}

/** Minimum BM25 score (see retrieval.ts normalisation) to answer from the help base. */
export const HELP_THRESHOLD = 1.5;
