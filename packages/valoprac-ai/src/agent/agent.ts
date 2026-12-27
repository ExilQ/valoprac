import type { UiAction } from '../assist/catalog.ts';
import { repairLayout } from '../assist/hangul.ts';
import { interpret } from '../assist/interpret.ts';
import { Understanding } from '../assist/understand.ts';
import { Calendar, isImperative } from '../assist/words.ts';
import { joinCards, paragraphsUI, unknownUI } from '../genui/emit.ts';
import { guardProgram } from '../genui/guard.ts';
import { serialize } from '../genui/lang.ts';
import { renderUnknown } from '../integrated/render.ts';
import type { ChatReply, ValopracAI } from '../integrated/orchestrator.ts';
import { ungroundedNumbers, type GroundedFacts } from '../llm/facts.ts';
import type { Writer } from '../llm/remote.ts';
import { josa } from '../shared/korean.ts';
import { BUILT_IN } from './abilities.ts';
import { pieces } from './clauses.ts';
import { Dialogue, queueLine } from './dialogue.ts';
import type { Ability, Clause, Context, Outcome, Values } from './types.ts';

interface Reading { ability: Ability; args: unknown; fit: number; clause: Clause }
interface Step { id: string; outcome: Outcome }

/** Below this a piece of a message is not taken for a request of its own. */
const PIECE = 0.5;
/** A cut must earn this much, or the message is one request. */
const CUT = 0.15;
/** A line known almost word for word beats a reading by rules. */
const SURE = 0.8;
const NOT_THIS = /(^|고\s+|[,.]\s*)(?:(?!고\s|,).)*?지\s*말고\s+/g;
/** Chat, not requests: they never justify cutting a message. */
const SMALL_TALK = new Set(['help', 'greeting', 'thanks', 'unknown', 'abilities']);

export interface AgentOptions {
  /** Abilities of the host's own, read with the built-in ones. A same id replaces the built-in. */
  abilities?: readonly Ability[];
  writer?: Writer;
  genui: boolean;
  utcOffsetMinutes: number;
}

/**
 * Turns a message into answers and actions:
 *   follow up on the conversation → cut into requests → read each with every
 *   ability → run them in order → one reply.
 * Abilities know what can be done; this knows only how to choose among them.
 */
export class Agent {
  readonly abilities: readonly Ability[];
  readonly dialogue = new Dialogue();
  readonly understanding: Understanding;

  constructor(private readonly ai: ValopracAI, private readonly options: AgentOptions) {
    const own = options.abilities ?? [];
    this.abilities = own.length ? [...BUILT_IN.map((a) => own.find((o) => o.id === a.id) ?? a), ...own.filter((o) => !BUILT_IN.some((a) => a.id === o.id))] : BUILT_IN;
    const taught = own.filter((a) => a.examples?.length);
    this.understanding = taught.length ? new Understanding(undefined, Object.fromEntries(taught.map((a) => [a.id, a.examples!]))) : Understanding.shared;
  }

  async reply(message: string, now: number, current?: Values): Promise<ChatReply> {
    const context: Context = { ai: this.ai, now, calendar: new Calendar(now, this.options.utcOffsetMinutes), ...(current ? { current } : {}) };
    let text = message.slice(0, 500);
    // Typed with the keyboard left in English? Likeness is read from the keys
    // and does not care; words, numbers and the reply need the Hangul.
    const repaired = repairLayout(text), typed = text;
    if (repaired && (this.understanding.read(text).korean || (isImperative(repaired) && interpret(repaired, this.ai.commands, { now })))) text = repaired;

    this.dialogue.begin(now);
    const steps = this.steps(text, context);
    const reply = this.compose(steps, text, context);
    if (text !== typed) {
      reply.repairedFrom = typed;
      reply.text = `(한/영 전환을 잊으신 것 같아 ${josa(`“${text}”`, '으로/로')} 읽었어요.)\n${reply.text}`;
    }
    return this.finish(reply, steps, text);
  }

  private steps(message: string, context: Context): Step[] {
    // "음악은 켜지 말고 볼륨만": what is not wanted is not a request.
    const asked = message.replace(NOT_THIS, '$1').trim() || message;
    const follow = this.dialogue.follow(asked, context);
    if (follow && 'outcome' in follow) {
      if (follow.topic) this.dialogue.topic = follow.topic;
      return [this.carryOut(follow.topic?.ability.id ?? 'followup', follow.outcome, context, follow.restores)];
    }
    const text = follow ? follow.text : asked, readings = this.readAll(text, context);
    if (!readings.length) return [{ id: 'unknown', outcome: this.unknown(text, context) }];
    return readings.map((r, i) => {
      // Read again when an earlier step moved the settings it depends on ("감도 올리고 조금 더").
      const args = i > 0 && r.ability.read ? r.ability.read(r.clause, context)?.args ?? r.args : r.args;
      this.dialogue.topic = { ability: r.ability, args };
      return this.carryOut(r.ability.id, r.ability.run(args, context), context);
    });
  }

  /** The reading of the whole message, or of its pieces when that explains more of it. */
  private readAll(text: string, context: Context): Reading[] {
    const whole = this.read(text, context), cut = pieces(text);
    if (!cut) return whole ? [whole] : [];
    const n = cut.whole, best: { score: number; list: Reading[] }[] = [{ score: 0, list: [] }];
    for (let to = 1; to <= n; to++) {
      let top = { score: -Infinity, list: [] as Reading[] };
      for (let from = 0; from < to; from++) {
        if (from === 0 && to === n) continue;
        const { text: part, soft } = cut.piece(from, to), r = this.read(part, context);
        if (!r || r.fit < PIECE || (soft && r.ability.id !== 'command')) continue;
        const score = best[from]!.score + r.fit - (SMALL_TALK.has(r.ability.id) ? PIECE : 0) - (from ? CUT : 0);
        if (score > top.score) top = { score, list: [...best[from]!.list, r] };
      }
      best.push(top);
    }
    const parts = best[n]!;
    if (parts.score <= (whole?.fit ?? 0) + CUT) return whole ? [whole] : [];
    // "제동과 카운터 스트레이핑 시작" names one thing twice.
    const seen = new Set<string>();
    const once = parts.list.filter((r) => { const k = same(r); return !seen.has(k) && seen.add(k); });
    return once.length > 1 || !whole ? once : [whole];
  }

  private read(text: string, context: Context): Reading | null {
    if (!text) return null;
    const meaning = this.understanding.read(text), clause: Clause = { text, meaning, imperative: isImperative(text) };
    let best: Reading | null = null;
    const bid = (ability: Ability, args: unknown, fit: number) => { if (!best || fit > best.fit) best = { ability, args, fit, clause }; };
    for (const a of this.abilities) {
      const r = a.read?.(clause, context);
      if (r) bid(a, r.args, r.fit);
    }
    const acts = best as Reading | null;
    let likely = this.abilities.find((a) => a.id === meaning.intent), fit = meaning.score;
    // The command list also names the coach's own answers ("훈련 계획 보여줘").
    if (clause.imperative && (!likely || SMALL_TALK.has(likely.id))) {
      const i = interpret(text, this.ai.commands, { now: context.now });
      const asked = i?.action.type === 'askAI' ? i.action.intent : null;
      if (asked) { likely = this.abilities.find((a) => a.id === asked); fit = i!.confidence; }
    }
    if (likely) {
      const talk = SMALL_TALK.has(likely.id);
      // Asked to do something it can do: an article about it is not the answer.
      // A practice described with its length or targets is wanted as described, whatever skill it names.
      const described = acts?.ability.id === 'command' && acts.fit === 0.95;
      bid(likely, likely.args?.(clause, context) ?? null, talk && acts?.ability.id === 'command' ? 0 : !talk && fit >= SURE && !described ? fit + 0.3 : fit);
    }
    return best;
  }

  /** Books what a step changes, so the next message can build on it or take it back. */
  private carryOut(id: string, outcome: Outcome, context: Context, restores = false): Step {
    const d = this.dialogue;
    for (const a of outcome.actions ?? []) if (a.type === 'setSetting') {
      const before = context.current?.[a.key], spec = this.ai.commands.setting(a.key), label = spec?.label ?? a.key;
      if (before !== undefined && before !== a.value && !restores) d.remember({ turn: d.turn, key: a.key, label, back: { type: 'setSetting', key: a.key, value: before } });
      d.setting = { label, up: typeof before === 'number' && typeof a.value === 'number' ? a.value >= before : true };
      d.about = 'setting';
      context.current = { ...context.current, [a.key]: a.value };
    }
    if (outcome.undo) d.remember({ turn: d.turn, key: null, label: '', back: outcome.undo });
    if (outcome.ask?.length) {
      d.pending = [...outcome.ask];
      const first = outcome.ask[0]!;
      if (!('title' in first) && first.type === 'setSetting') { d.setting = { label: this.ai.commands.setting(first.key)?.label ?? first.key, up: true }; d.about = 'setting'; }
    }
    if (outcome.offers?.length) d.offered = { starts: outcome.offers, turn: d.turn };
    if (outcome.start) {
      d.practice = outcome.start; d.about = 'practice';
      // Another practice than the ones recommended: "그걸로 시작" means this one now.
      if (!d.offered?.starts.includes(outcome.start)) d.offered = null;
    }
    if (outcome.data && id !== 'command') d.about = 'answer';
    return { id, outcome };
  }

  private compose(steps: readonly Step[], text: string, context: Context): ChatReply {
    const starts = steps.flatMap((s) => (s.outcome.start ? [s.outcome.start] : [])), [first, ...later] = starts;
    if (first && later.length) { this.dialogue.queue = [...later]; this.dialogue.practice = first; }
    // Settings first: starting hides the screen they would be seen on.
    const actions: UiAction[] = [...steps.flatMap((s) => s.outcome.actions ?? []), ...(first ? [first.action] : [])];
    const lines = steps.filter((s) => !(s.outcome.start && s.outcome.start !== first)).map((s) => s.outcome.text);
    if (later.length) lines.push(queueLine(later));
    const long = lines.some((l) => l.includes('\n'));
    const reply: ChatReply = { intent: steps[0]!.id, text: lines.join(long ? '\n\n' : ' '), source: 'template' };
    for (const s of steps) Object.assign(reply, { ...s.outcome.data, ...withoutNew(reply, s.outcome.data) });
    if (steps.length > 1) reply.parts = steps.map((s) => ({ intent: s.id, text: s.outcome.text }));
    if (actions.length) reply.actions = actions;
    const ask = steps.flatMap((s) => s.outcome.ask ?? []);
    if (ask.length) reply.ask = ask.map((a) => ('title' in a ? a.action : a));
    reply.quick = this.quick(steps, actions, context);
    if (!reply.quick.length) delete reply.quick;
    if (this.options.genui) {
      const cards = steps.map((s) => s.outcome.card?.() ?? (s.id === 'unknown' ? unknownUI(s.outcome.text, s.outcome.data?.choices ?? []) : paragraphsUI(s.outcome.text)));
      reply.ui = { program: serialize(joinCards(cards, steps.length > 1 && later.length ? queueLine(later) : undefined)), source: 'template' };
    }
    return reply;
  }

  /** Short answers that make sense now, for the host to show as buttons. */
  private quick(steps: readonly Step[], actions: readonly UiAction[], context: Context): string[] {
    const d = this.dialogue;
    if (d.pending?.length) return ['응', '아니'];
    const out: string[] = [];
    if (steps.some((s) => s.outcome.offers?.length)) out.push('시작');
    if (d.queue.length) out.push('다음');
    if (d.changes.some((c) => c.turn === d.turn)) out.push('되돌려줘');
    if (d.about === 'setting' && d.changes.some((c) => c.turn === d.turn) && actions.some((a) => a.type === 'setSetting' && typeof a.value === 'number')) out.push('조금 더');
    if (d.topic?.ability.why?.(d.topic.args, context) && steps.some((s) => s.id === d.topic!.ability.id)) out.push('왜?');
    if (steps.some((s) => s.id === 'unknown' || s.id === 'greeting')) out.push('뭐 할 수 있어?', '내 약점 분석해줘');
    return out.slice(0, 4);
  }

  private unknown(text: string, { now }: Context): Outcome {
    const choices = this.ai.commands.search(text, { limit: 3, now }).filter((h) => h.score >= 0.5).map((h) => h.command);
    return {
      text: renderUnknown() + (choices.length ? `\n\n혹시 이걸 찾으셨나요? ${choices.map((c) => `「${c.title}」`).join(' · ')}` : ''),
      ...(choices.length ? { data: { choices } } : {}),
    };
  }

  /** The optional writer rewrites an answer (never an action), at most once, and only if its numbers check out. */
  private async finish(reply: ChatReply, steps: readonly Step[], message: string): Promise<ChatReply> {
    const { writer } = this.options, facts = steps.map((s) => s.outcome.facts);
    if (!writer || !facts.every((f) => f !== undefined) || reply.actions?.length || reply.ask?.length) return reply;
    const merged: GroundedFacts = { intent: reply.intent, message, draft: reply.text.slice(0, 4000) };
    for (const f of facts) for (const [k, v] of Object.entries(f)) {
      const key = k as 'findings', had = merged[key];
      merged[key] = (Array.isArray(had) ? [...had, ...(v as typeof had)].slice(0, key === ('help' as string) ? 3 : 5) : v) as typeof had;
    }
    const card = reply.ui?.program, written = await writer.write(merged, card).catch(() => null);
    if (!written) return reply;
    // Checked here too, not only on the server: a number the analysis never produced is not shown.
    if (card) {
      const checked = guardProgram(written, merged, card);
      if (checked.ok) reply.ui = { program: checked.program, source: 'llm' };
    } else if (ungroundedNumbers(written, merged).length === 0) {
      reply.text = written;
      reply.source = 'llm';
    }
    return reply;
  }
}

const same = (r: Reading) => { const a = r.args as { action?: unknown } | null; return `${r.ability.id} ${JSON.stringify(a && typeof a === 'object' && 'action' in a ? a.action : a)}`; };
/** With several steps the first one's findings keep their place. */
function withoutNew(reply: ChatReply, data: object | undefined): object {
  return Object.fromEntries(Object.keys(data ?? {}).filter((k) => (reply as unknown as Record<string, unknown>)[k] !== undefined).map((k) => [k, (reply as unknown as Record<string, unknown>)[k]]));
}
