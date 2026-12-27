import type { UiAction } from '../assist/catalog.ts';
import { startLine } from '../assist/interpret.ts';
import { composePractice } from '../assist/practice.ts';
import { digits, DOWN, isImperative, LITTLE, NUMBER, QUESTION, UP } from '../assist/words.ts';
import { josa } from '../shared/korean.ts';
import type { Ability, Context, Outcome, Start } from './types.ts';

/** A change that can be taken back. */
export interface Change { /** Changes made by one message share a turn and go back together. */ turn: number; key: string | null; label: string; back: UiAction | (() => string) }

const MINUTE = 60_000;
/** After this long a "응" or "조금 더" no longer has anything to point at. */
const FORGET = 30 * MINUTE;
const MAX_CHANGES = 30;

const YES = /^(응+|어+|엉|웅|네+|넵|넹|예|ㅇㅇ+|ㅇㅋ|ㄱㄱ|그래(요)?|좋아(요)?|오케이|오키|ok(ay)?|yes|yep|맞아(요)?|당연하지|부탁해(요)?|그렇게\s*해(\s*줘)?|(그렇게\s*)?해\s*줘)([\s,.!~]+(응|네|좋아|그래|해|해\s*줘|바꿔(\s*줘)?|그렇게\s*해(\s*줘)?|부탁해|시작(\s*해\s*줘|하자)?))*[\s.!~]*$/i;
const NO = /^(아니(야|요|오|다)?|아냐|아뇨|ㄴㄴ+|노|no+|nope|됐어(요)?|싫어(요)?|하지\s*마(\s*줘)?|그만(\s*할래|해)?|안\s*(해|할래)|괜찮아(요)?|말자|취소(\s*해\s*(줘)?)?)[\s.!~]*$/i;
/** Said before the real request: "아니다 되돌려줘", "그럼 이번 주는?". */
const LEAD = /^((아니(야|요|다)?|아냐|아뇨|아+|음+|흠+|그럼|그러면|근데|그런데|좋아|그래|오케이|자|이번(엔|에는|에))[\s,.]+)+(?=\S)/;
const UNDO = /되돌|(원래|처음|이전|전)\s*(대로|값|상태)|원상|복구|취소|롤백|무르|\bundo\b/i;
const UNDO_FILLER = /되돌\S*|(원래|처음|이전|전)\s*(대로|값|상태)(로|으로)?|원상\S*|복구\S*|취소\S*|롤백\S*|무르\S*|undo|방금|아까|바꾼|바꿨던|변경한|한|했던|거|것|걸|건|꺼|설정(?!\S)|다시|전부|모두|다|좀|해|줘|주세요|놔|놓아|돌려\S*|그|(?<=\S)(을|를|은|는|도|로|으로|이|가)(?=\s|$)|[.!~\s]/gi;
const ALL = /전부|모두|(^|\s)다(\s|$)/;
const NEXT = /^(자\s*)?(다음|그\s*다음|이어서|계속)(\s*(거|것|꺼|훈련|연습|드릴|순서|으로|로|시작|하자|가자|넘어가자|해줘|할래|해|ㄱㄱ))*[\s.!~]*$/;
const START_THAT = /^((그걸로|그걸|그거|이걸로|이걸|이거|그대로|바로|지금|추천한\s*거|추천대로|그\s*훈련|그\s*연습|계획대로|좋아|그래|그럼)\s*)*(시작|하자|가자|고고|ㄱㄱ|해\s*보자|해\s*볼래|할래)\s*(하자|해|할게|할래|하지|해\s*보자)?\s*(줘|주세요)?[\s.!~]*$/;
const PICK = /^(?:(\d)\s*번(?:째)?|(첫|두|세|네|다섯)\s*(?:번\s*)?번?째)\s*(?:거|것|꺼|훈련|드릴)?\s*(?:으로|로|부터|를|을)?\s*(?:바로\s*)?(?:시작|하자|할래|할게|해|열어|가자)?\s*(?:하자|할게|할래|해)?\s*(?:줘|주세요)?[\s.!~]*$/;
const ORDINAL = ['첫', '두', '세', '네', '다섯'];
const AGAIN = /^(그거\s*)?(한\s*(번|판)\s*더|다시(\s*한\s*(번|판))?|또|같은\s*거(\s*(다시|또))?)\s*(하자|할래|해|해줘|시작|시작해|시작해줘|가자|ㄱㄱ)*[\s.!~]*$/;
const WHY = /^(왜(요|지|죠)?|왜\s*(그렇게|그래|그런|이거|이걸|그거|그걸|이렇게).*|(그렇게\s*)?(생각|판단)한\s*(이유|근거).*|이유(가|는)?(\s*뭐야|\s*뭔데)?|근거(가|는)?(\s*뭐야|\s*있어|\s*알려줘)?|(그걸\s*)?어떻게\s*알아|이\s*진단의\s*근거.*)[\s?.!]*$/;
/** "조금 더", "더 올려줘": as before, again. */
const MORE = /^((조금|살짝|좀|쪼금|약간|많이|훨씬)\s*)*더(\s*\S*(올려|내려|높여|낮춰|키워|줄여|늘려))?\s*(해)?\s*(줘|주세요)?[\s.!~]*$/;
const TOO = /^(아직(도)?\s*)?(너무|좀|조금|살짝)\s*(커|크|높|빨라|빠르|넓|세(?=\s|$)|밝|많)|^(아직(도)?\s*)?(너무|좀|조금|살짝)\s*(작|낮|느려|느리|좁|약(?=하)|어두|적)/;
const TOO_SMALL = /작|낮|느려|느리|좁|약|어두|적/;
/** A bare value for the setting just talked about: "0.38로", "35로 해줘". */
const VALUE = /^(그냥\s*)?(-?\d+(?:\.\d+)?)\s*(%|도)?\s*(으로|로|정도|쯤|는|은|이면|면)?\s*(정도|쯤)?\s*(로|으로)?\s*(해|바꿔|맞춰|하자|할래|어때|돼|되|충분해|좋겠어)?\s*(줘|주세요)?[\s.!?~]*$/;
const PRONOUN = /^(그거|그것|그걸|이거|이걸|방금\s*(거|그거|그)|그\s*설정)\s*(좀\s*)?/;
const BARE_VERB = /^(다시\s*|좀\s*|조금\s*|더\s*)*(꺼|켜|올려|내려|높여|낮춰|줄여|키워|늘려|최대로|최소로|반으로)\s*(줘|주세요|해줘)?[\s.!~]*$/;
/** What is left of a practice fragment after its own words; anything more and it is a new request. */
const PRACTICE_FILLER = /이번(엔|에는|에)|바꿔서|바꾸고|한?\s*번|다시|그걸|더|아주|엄청|멀리|멀게|먼|가까\S*|근거리|장거리|중거리|빠르게|빠른|빨리|느리게|느린|천천히|길게|오래|짧게|많이|적게|움직이는|좌우로|고정\S*|랜덤\S*|나타나는|앉\S*|멈\S*|표적\S*|타깃\S*|타겟\S*|봇\S*|걸로|거로|만|으로|로|하자|할래|해|줘|주세요|바꿔|좀|들고|시작\S*|[.!?~\s]/g;

export type FollowUp =
  /** Answered from the conversation alone. */
  | { outcome: Outcome; /** The outcome puts earlier values back: not a new change. */ restores?: true; topic?: { ability: Ability; args: unknown } }
  /** The same message with what it left out put back: read it as if it had been said in full. */
  | { text: string };

/**
 * What the conversation is about: the answer just given, the question left
 * open, the setting just changed, the practices waiting. Not saved: a new
 * visit starts a new conversation.
 */
export class Dialogue {
  topic: { ability: Ability; args: unknown } | null = null;
  /** Which of these a fragment is about: the most recent one. */
  about: 'setting' | 'practice' | 'answer' | null = null;
  setting: { label: string; up: boolean } | null = null;
  practice: Start | null = null;
  pending: (UiAction | Start)[] | null = null;
  offered: { starts: Start[]; turn: number } | null = null;
  /** Practices still to come in the order the player asked for. */
  queue: Start[] = [];
  changes: Change[] = [];
  turn = 0;
  private at = 0;

  /** A new message arrived. */
  begin(now: number): void {
    if (this.turn && now - this.at > FORGET) { this.topic = this.about = this.setting = this.practice = this.pending = this.offered = null; this.queue = []; this.changes = []; }
    this.turn++;
    this.at = now;
  }

  remember(change: Change): void {
    this.changes = [...this.changes, change].slice(-MAX_CHANGES);
  }

  /** Reads what only makes sense after what was said before; null for a message that stands on its own. */
  follow(said: string, context: Context): FollowUp | null {
    const text = said.trim(), open = this.pending;
    this.pending = null; // a question is open for one answer
    const fresh = this.offered && this.offered.turn === this.turn - 1 ? this.offered.starts : [];
    if (YES.test(text)) {
      if (open?.length) return { outcome: this.accept(open[0]!) };
      if (fresh.length) return { outcome: this.through(fresh, 0) };
      if (START_THAT.test(text)) return this.startThat(text);
      return { outcome: { text: '지금 답을 기다리는 질문은 없어요. 하고 싶은 걸 말해 주세요. 예: “헤드샷 2분 시작”' } };
    }
    if (NO.test(text)) {
      if (open?.length) return { outcome: { text: '알겠어요. 그대로 둘게요.' } };
      if (/^취소/.test(text)) return { outcome: this.undo(text, context), restores: true };
      if (this.queue.length) { this.queue = []; return { outcome: { text: '알겠어요. 이어서 하려던 연습은 취소했어요.' } }; }
      const just = this.changes.filter((c) => c.turn === this.turn - 1);
      if (just.length) return { outcome: { text: '방금 바꾼 걸 되돌릴까요?', ask: just.flatMap((c) => (typeof c.back === 'function' ? [] : [c.back])).slice(0, 1) } };
      return { outcome: { text: '알겠어요.' } };
    }
    const pick = PICK.exec(text);
    if (pick) {
      const n = pick[1] ? Number(pick[1]) : ORDINAL.indexOf(pick[2]!) + 1, list: readonly (UiAction | Start)[] = open?.length ? open : this.offered?.starts ?? [];
      const chosen = list[n - 1];
      if (chosen && list === this.offered?.starts) return { outcome: this.through(this.offered.starts, n - 1) };
      if (chosen) return { outcome: this.accept(chosen) };
      if (list.length) return { outcome: { text: `${list.length}번까지 있어요. 몇 번으로 할까요?` } };
    }
    // The first word can be an answer and the rest a request: "아니 0.3으로".
    const lead = LEAD.exec(text), rest = lead ? text.slice(lead[0].length).trim() : text;
    const again = this.lean(rest, context);
    return again ?? (lead && !/^(좋아|그래|오케이|자)/.test(lead[0]) ? { text: rest } : null);
  }

  private lean(text: string, context: Context): FollowUp | null {
    if (UNDO.test(text) && !QUESTION.test(text)) {
      const left = text.replace(UNDO_FILLER, ''), named = left ? context.ai.commands.search(left, { kinds: ['setting'], limit: 1, now: context.now })[0] : undefined;
      if (!left || (named && named.score >= 0.6)) return { outcome: this.undo(text, context, named?.command.title), restores: true };
    }
    if (NEXT.test(text)) return this.next(context);
    if (START_THAT.test(text)) { const s = this.startThat(text); if (s) return s; }
    if (AGAIN.test(text)) return { outcome: this.practice ? begin(this.practice) : { text: '무엇을 다시 할까요? 아직 이 대화에서 시작한 연습이 없어요. 예: “헤드샷 2분 시작”' } };
    if (WHY.test(text) && this.topic?.ability.why) {
      const reason = this.topic.ability.why(this.topic.args, context);
      if (reason) return { outcome: { text: reason } };
    }

    if (this.about === 'setting' && this.setting) {
      const { label, up } = this.setting, little = LITTLE.test(text) ? '조금 ' : '', way = (u: boolean) => (u ? '올려줘' : '내려줘');
      if (MORE.test(text)) return { text: `${label} ${little}${way(UP.test(text) ? true : DOWN.test(text) ? false : up)}` };
      if (TOO.test(text)) return { text: `${label} ${little || '조금 '}${way(TOO_SMALL.test(text))}` };
      const value = VALUE.exec(text);
      if (value) return { text: `${label} ${value[2]}${value[3] ?? ''}로 바꿔줘` };
      if (PRONOUN.test(text) && isImperative(text)) return { text: `${label} ${text.replace(PRONOUN, '')}` };
      // "음악 꺼" … "다시 켜줘": on means the level it had.
      const muted = /켜/.test(text) && [...this.changes].reverse().find((c) => c.label === label);
      if (BARE_VERB.test(text) && muted && typeof muted.back !== 'function' && muted.back.type === 'setSetting' && typeof muted.back.value === 'number') return { outcome: this.undo(text, context, label), restores: true };
      if (BARE_VERB.test(text)) return { text: `${label} ${text}` };
    }
    if (this.about === 'practice' && this.practice && !QUESTION.test(text)) {
      const { title, action } = this.practice, p = composePractice(text, action.settings, context.ai.commands.limits);
      if (p && !p.mode && p.parts.length && !digits(text).replace(NUMBER, '').replace(new RegExp(p.parts[0]!.split(' ')[0]!), '').replace(PRACTICE_FILLER, '')) {
        const start: Start = { title, action: { ...action, settings: { ...action.settings, ...p.settings } } };
        return { outcome: { text: [startLine(title, p.parts), ...p.notes].join(' '), start } };
      }
    }
    if (this.topic?.ability.refine) {
      const clause = { text, meaning: context.ai.understanding.read(text), imperative: isImperative(text) };
      const args = this.topic.ability.refine(this.topic.args, clause, context) as unknown;
      if (args !== null) return { outcome: this.topic.ability.run(args, context), topic: { ability: this.topic.ability, args } };
    }
    return null;
  }

  private accept(chosen: UiAction | Start): Outcome {
    return 'title' in chosen ? begin(chosen) : { text: chosen.type === 'setSetting' ? '바꿀게요.' : '열게요.', actions: [chosen] };
  }

  private startThat(text: string): FollowUp | null {
    if (this.offered?.starts.length) return { outcome: this.through(this.offered.starts, 0) };
    const start = (/그|이/.test(text) ? this.practice : null) ?? this.queue[0];
    if (!start) return null;
    if (start === this.queue[0]) this.queue = this.queue.slice(1);
    return { outcome: begin(start) };
  }

  /** Starts one of the recommended practices; the ones after it follow on "다음". */
  private through(starts: readonly Start[], from: number): Outcome {
    this.queue = starts.slice(from + 1);
    const out = begin(starts[from]!);
    return this.queue.length ? { ...out, text: `${out.text} ${queueLine(this.queue)}` } : out;
  }

  private next(context: Context): FollowUp {
    const [head, ...later] = this.queue;
    if (head) {
      this.queue = later;
      const out = begin(head);
      return { outcome: later.length ? { ...out, text: `${out.text} ${queueLine(later)}` } : out };
    }
    const block = context.ai.progress()?.blocks.find((b) => b.status !== 'met'), action = block && context.ai.commands.get(`drill:${block.drillId}`)?.action;
    if (block && action?.type === 'startDrill') return { outcome: begin({ title: block.title, action }, '계획의 다음 차례예요. ') };
    return { outcome: { text: '이어서 할 연습이 없어요. “헤드샷 2분 하고 스프레이 3분 하자”처럼 순서를 말하거나 “오늘 뭐 연습할까”로 계획을 받아 보세요.' } };
  }

  private undo(text: string, context: Context, label?: string): Outcome {
    const last = [...this.changes].reverse().find((c) => !label || c.label === label);
    if (!last) return { text: label ? `${josa(label, '은/는')} 이 대화에서 바꾼 적이 없어서 되돌릴 게 없어요.` : '되돌릴 게 없어요. 이 대화에서 제가 바꾼 설정만 되돌릴 수 있어요.' };
    const back = this.changes.filter((c) => (label ? c === last : ALL.test(text) || c.turn === last.turn)).reverse();
    this.changes = this.changes.filter((c) => !back.includes(c));
    const said: string[] = [], actions = new Map<string, UiAction>();
    for (const c of back) {
      if (typeof c.back === 'function') said.push(c.back());
      else actions.set(c.key!, c.back); // several changes to one setting: the oldest value wins
    }
    for (const a of actions.values()) if (a.type === 'setSetting') {
      const spec = context.ai.commands.setting(a.key), unit = spec?.kind === 'number' ? spec.unit ?? '' : '';
      const shown = typeof a.value === 'boolean' ? (a.value ? '켜짐' : '꺼짐') : spec?.kind === 'enum' ? spec.options.find((o) => o.value === a.value)?.label ?? String(a.value) : `${a.value}${unit}`;
      said.push(`${josa(spec?.label ?? a.key, '을/를')} ${josa(shown, '으로/로')} 되돌릴게요.`);
    }
    return { text: said.join(' '), ...(actions.size ? { actions: [...actions.values()] } : {}) };
  }
}

const begin = (start: Start, before = ''): Outcome => ({ text: `${before}${startLine(start.title, [])}`, start });
const length = (s: Start) => (s.action.settings.duration ? ` (${s.action.settings.duration % 60 ? `${s.action.settings.duration}초` : `${s.action.settings.duration / 60}분`})` : '');
/** What comes after the practice being started. */
export const queueLine = (later: readonly Start[]) => `그다음은 ${later.map((s) => `${s.title}${length(s)}`).join(' → ')} 순서예요. 끝나면 “다음”이라고 말해 주세요.`;
