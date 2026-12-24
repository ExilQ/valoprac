import type { Command, SettingSpec, UiAction } from '../assist/catalog.ts';
import { repairLayout } from '../assist/hangul.ts';
import { Understanding, type Intent, type SearchHit } from '../assist/understand.ts';
import { explainSession, renderSessionExplanation, type SessionExplanation } from '../coach/explain.ts';
import { advanceMilestones, renderAchievement, type Achievement, type MilestoneState } from '../coach/milestones.ts';
import { interpret, isImperative, type InterpretContext, type Interpretation } from '../assist/interpret.ts';
import { CommandIndex, UsageLog, type CommandHit, type UsageState } from '../assist/search.ts';
import { suggestNext, type Suggestion } from '../assist/suggest.ts';
import { TipMonitor, type Tip, type TipOptions, type TipState } from '../assist/tips.ts';
import { detectFatigue, renderFatigue } from '../coach/fatigue.ts';
import { renderWeekly, weeklySummary, type WeeklySummary } from '../coach/weekly.ts';
import { skillOutlooks, type SkillOutlook } from '../coach/outlook.ts';
import { cleanDuelDetail, renderDuelReview, reviewDuels, type DuelDetail, type DuelRecord, type DuelReview } from '../coach/duels.ts';
import { BotBrain } from '../bot/brain.ts';
import { PlayerHabits, type HabitSnapshot } from '../bot/habits.ts';
import { PeekPlanner, type PeekPlannerSnapshot } from '../bot/peek.ts';
import type { Squad } from '../bot/squad.ts';
import { Matchmaker, strengthOf, type EngagementOutcome, type MatchmakerState } from '../bot/matchmaker.ts';
import { nearestTier, profileForDifficulty, STYLES, type BotStyleId } from '../bot/profiles.ts';
import type { Anchor, BotWorld } from '../bot/types.ts';
import { diagnose } from '../coach/diagnose.ts';
import { SKILLS } from '../coach/skills.ts';
import type { CoachSession, Diagnosis, SkillId } from '../coach/types.ts';
import { ungroundedNumbers, type GroundedFacts } from '../llm/facts.ts';
import { replyUI } from '../genui/emit.ts';
import { guardProgram } from '../genui/guard.ts';
import { serialize } from '../genui/lang.ts';
import type { Writer } from '../llm/remote.ts';
import { josa } from '../shared/korean.ts';
import { clamp } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';
import { blockSuccess, buildPlan, type TrainingPlan } from './planner.ts';
import { sanitizeSnapshot } from './sanitize.ts';
import { evaluatePlan, startPlan, type ActivePlanState, type PlanProgress } from './progress.ts';
import {
  renderBotStatus, renderDiagnosis, renderDifficultyChange, renderGreeting, renderHelp, renderPlan, renderProgress, renderUnknown, TIER_KO,
} from './render.ts';

export const STATE_VERSION = 3;
const MAX_SESSIONS = 200;
const MAX_DUELS = 60;

export interface ValopracAIOptions {
  seed?: number;
  targetWinRate?: number;
  /**
   * Optional model that rewrites the template answer, at most one call each:
   * the card when `genui` is on, else the text. Its output is checked first.
   */
  writer?: Writer;
  now?: () => number;
  /** Settings the host lets the assistant search and change. */
  settings?: readonly SettingSpec[];
  tips?: TipOptions;
  /** Player's time zone as minutes east of UTC, for day boundaries in summaries (default 540, KST). */
  utcOffsetMinutes?: number;
  /**
   * Attach `ui` (an OpenUI Lang layout) to every chat reply. Built from the
   * same analysis as the text, offline. Default false.
   */
  genui?: boolean;
}

export interface ValopracAISnapshot {
  version: typeof STATE_VERSION;
  sessions: CoachSession[];
  /** How strong the player is and the bot that suits them (v3; before that two separate estimates). */
  match: MatchmakerState;
  seed: number;
  /** The plan the player last asked for, with progress counters (added in v2). */
  activePlan?: ActivePlanState;
  /** Command frecency and tip history (added in v2). */
  assist?: { usage: UsageState; tips: TipState };
  /** Where the player tends to appear (optional; older saves start empty). */
  habits?: HabitSnapshot;
  /** Which of the bots' peeks work on this player (optional). */
  peeks?: PeekPlannerSnapshot;
  /** Milestone rungs reached per skill and the recent achievement log. */
  milestones?: MilestoneState;
  /** Recent engagements against bots, with whatever details the host measured. */
  duels?: DuelRecord[];
  /** The weakness the player was last told to work on, so near-ties don't swap it on noise. */
  focus?: SkillId;
}

/** A snapshot after sanitizing: sections that could not be read are absent. */
export type RestorableState = Omit<ValopracAISnapshot, 'match'> & Partial<Pick<ValopracAISnapshot, 'match'>>;

export interface ChatReply {
  intent: Intent;
  text: string;
  source: 'template' | 'llm';
  diagnosis?: Diagnosis;
  plan?: TrainingPlan;
  progress?: PlanProgress;
  session?: SessionExplanation;
  duels?: DuelReview;
  weekly?: WeeklySummary;
  help?: SearchHit[];
  /** For intent 'command': what to do. The host runs it (after asking, when `command.needsConfirm`). */
  actions?: UiAction[];
  command?: Interpretation;
  /** "Did you mean" shortcuts when the request was not understood. */
  choices?: Command[];
  /** The Hangul the message was read as, when it was typed with the English layout. */
  repairedFrom?: string;
  /** The answer as an OpenUI Lang program (see `valoprac-ai/genui`), when `genui` is on. */
  ui?: { program: string; source: 'template' | 'llm' };
}

export interface BotRequest {
  anchors: readonly Anchor[];
  world: BotWorld;
  style?: BotStyleId;
  /** Added to the suggested difficulty (e.g. a plan block's offset). */
  difficultyOffset?: number;
  startAnchor?: number;
  /** Join this squad (shared anchors, callouts, turn-taking). Without startAnchor, a free anchor is used. */
  squad?: Squad;
  /**
   * Record where the player appears and pre-aim there (default true). Turn off
   * for scripted drills where the entry is fixed by design. The same switch
   * covers the bots' choice of peeks, learnt from who wins.
   */
  learnHabits?: boolean;
}

/**
 * The integrated AI: one entry point that closes the loop
 * session → diagnosis → player model → plan → bots → engagement → rating.
 */
export class ValopracAI {
  /** One estimate of the player's strength; picks the bots' level. */
  readonly match: Matchmaker;
  /** Reads what a message asks for: one index over the coach's abilities and the help articles. */
  get understanding(): Understanding { return Understanding.shared; }
  /** Command palette: fuzzy search over modes, drills, pages, settings and help. */
  readonly commands: CommandIndex;
  /** Friction detector that offers occasional tips. */
  readonly tips: TipMonitor;
  /** Where the player tends to appear; shared by every bot this instance creates. */
  readonly habits: PlayerHabits;
  /** Which peeks work on this player; shared like `habits`, scored by recordEngagement. */
  readonly peeks: PeekPlanner;
  /** Bots made since the last recorded fight. */
  private fielded: BotBrain[] = [];
  private sessions: CoachSession[] = [];
  private cached: Diagnosis | null = null;
  private active: ActivePlanState | null = null;
  private milestones: MilestoneState = { levels: {}, log: [] };
  private duels: DuelRecord[] = [];
  private focus: SkillId | null = null;
  /** Difficulties of bots made since the last recorded fight, and of the last bot made. */
  private spawned: number[] = [];
  private lastBot: number | null = null;
  /** Rungs confirmed by the latest ingested session. */
  private fresh: Achievement[] = [];
  private readonly rng: SeededRandom;
  private readonly seed: number;
  private readonly now: () => number;
  private readonly writer: Writer | undefined;
  private readonly genui: boolean;
  private readonly utcOffset: number;

  /** `state` may lack `match` (a restore that had to drop it): it starts fresh, from the coach's measurements. */
  constructor(options: ValopracAIOptions = {}, state?: RestorableState) {
    this.seed = state?.seed ?? options.seed ?? 1;
    this.rng = new SeededRandom(this.seed);
    this.now = options.now ?? Date.now;
    this.writer = options.writer;
    this.genui = options.genui === true;
    this.utcOffset = options.utcOffsetMinutes ?? 540;
    this.habits = PlayerHabits.restore(state?.habits);
    this.peeks = PeekPlanner.restore(state?.peeks);
    this.commands = new CommandIndex(undefined, new UsageLog(state?.assist?.usage));
    if (options.settings) this.commands.registerSettings(options.settings);
    this.tips = new TipMonitor(state?.assist?.tips, options.tips);
    this.match = new Matchmaker({ targetWinRate: options.targetWinRate ?? 0.6 }, state?.match);
    if (state) this.sessions = [...state.sessions];
    if (state?.activePlan) this.active = structuredClone(state.activePlan);
    if (state?.milestones) this.milestones = structuredClone(state.milestones);
    if (state?.duels) this.duels = structuredClone(state.duels);
    if (state?.focus) this.focus = state.focus;
    if (state && !state.match) this.anchorMatch(this.diagnosis());
  }

  /**
   * Rebuild from a saved state. Broken sections are dropped and start fresh
   * (see `tryRestore` to learn which); throws only for a value that is not a
   * saved state or comes from an unknown (newer) version, so a host never
   * overwrites data it cannot read.
   */
  static restore(snapshot: unknown, options: ValopracAIOptions = {}): ValopracAI {
    return new ValopracAI(options, sanitizeSnapshot(snapshot).state as unknown as RestorableState);
  }

  /**
   * Never throws. `dropped` lists sections that were unreadable and reset;
   * `reset` is true when nothing could be used (the host should keep the raw
   * value aside rather than overwrite it, in case a newer build wrote it).
   */
  static tryRestore(snapshot: unknown, options: ValopracAIOptions = {}): { ai: ValopracAI; dropped: string[]; reset: boolean } {
    try {
      const { state, dropped } = sanitizeSnapshot(snapshot);
      return { ai: new ValopracAI(options, state as unknown as RestorableState), dropped, reset: false };
    } catch {
      return { ai: new ValopracAI(options), dropped: ['*'], reset: true };
    }
  }

  snapshot(): ValopracAISnapshot {
    const snap: ValopracAISnapshot = { version: STATE_VERSION, sessions: [...this.sessions], match: this.match.snapshot(), seed: this.seed };
    if (this.active) snap.activePlan = structuredClone(this.active);
    snap.assist = { usage: this.commands.usage.snapshot(), tips: this.tips.snapshot() };
    if (this.habits.entries.length) snap.habits = this.habits.snapshot();
    const peeks = this.peeks.snapshot();
    if (Object.keys(peeks).length) snap.peeks = peeks;
    if (Object.keys(this.milestones.levels).length) snap.milestones = structuredClone(this.milestones);
    if (this.duels.length) snap.duels = structuredClone(this.duels);
    if (this.focus) snap.focus = this.focus;
    return snap;
  }

  /**
   * The results-screen call: store the session, then report what is new for
   * the player: rungs this session confirmed and, at most, one tip (a break
   * when the sitting is going downhill; tip cooldowns and mute apply).
   */
  completeSession(session: CoachSession): { diagnosis: Diagnosis; achievements: Achievement[]; tip: Tip | null } {
    const diagnosis = this.ingestSession(session);
    const achievements = this.fresh;
    const now = this.now();
    const fatigue = detectFatigue(this.sessions, now);
    const tip = fatigue ? this.tips.offer('takeBreak', now, renderFatigue(fatigue)) : null;
    return { diagnosis, achievements, tip };
  }

  /** Add (or replace, by id) a finished training session and re-diagnose. */
  ingestSession(session: CoachSession): Diagnosis {
    this.sessions = [...this.sessions.filter((s) => s.id !== session.id), session].sort((a, b) => a.createdAt - b.createdAt).slice(-MAX_SESSIONS);
    this.cached = null;
    const d = this.diagnosis();
    this.fresh = advanceMilestones(this.milestones, d.estimates, session.id, this.now());
    this.anchorMatch(d);
    return d;
  }

  /** Until the player has fought bots, the coach's measurements say where to start. */
  private anchorMatch(d: Diagnosis): void {
    const scores = d.estimates.filter((e) => e.confidence !== 'insufficient').map((e) => e.score);
    // A score of 100 means "at the goal reference", which corresponds to the pro tier (0.75).
    if (scores.length) this.match.startAt((0.75 * scores.reduce((a, b) => a + b, 0)) / scores.length / 100);
  }

  diagnosis(): Diagnosis {
    if (this.cached) return this.cached;
    // The plan in progress (or the last top weakness) keeps first place through near-ties.
    const d = diagnose(this.sessions, this.now(), { duels: this.duelReview(), incumbent: this.active?.focus ?? this.focus });
    this.focus = d.findings[0]?.skill ?? null;
    return (this.cached = d);
  }

  /**
   * After each fight. `detail` (all optional: first-shot times, first-shot
   * result, speeds at shots…) lets the coach explain recurring losses.
   */
  recordEngagement(outcome: EngagementOutcome, detail: DuelDetail = {}, options: { difficulty?: number } = {}): { difficulty: number; rating: number } {
    // The bot's own difficulty, not the suggested one: plan blocks fight easier or harder bots.
    const given = options.difficulty;
    const fought = typeof given === 'number' && Number.isFinite(given) ? clamp(given, 0, 1)
      : this.spawned.length ? this.spawned.reduce((a, b) => a + b, 0) / this.spawned.length
      : this.lastBot ?? this.match.difficulty;
    this.spawned = [];
    if (outcome !== 'draw') for (const b of this.fielded) if (b.peekedAs) this.peeks.record(b.peekedAs, outcome === 'loss');
    this.fielded = [];
    this.duels = [...this.duels, { ...cleanDuelDetail(detail), outcome, at: this.now(), difficulty: fought }].slice(-MAX_DUELS);
    this.cached = null; // any fight can move the review window that the diagnosis reads
    if (this.active) {
      this.active.duels[outcome]++;
      // What the player's level at the plan's start predicts against this bot.
      if (this.active.duels.expected !== undefined) this.active.duels.expected += this.match.winChance(fought, this.active.rating === undefined ? undefined : strengthOf(this.active.rating));
    }
    return { difficulty: this.match.record(outcome, fought), rating: this.match.rating };
  }

  /** The last 7 days against the player's own previous weeks. */
  weekly(): WeeklySummary {
    return weeklySummary(this.sessions, this.now(), { achievements: this.milestones.log, duels: this.duels, utcOffsetMinutes: this.utcOffset });
  }

  /** Where each skill is heading: sessions to the goal at the current pace, plateaus with a drill to switch to. */
  outlook(): SkillOutlook[] {
    return skillOutlooks(this.sessions);
  }

  /** Recurring causes of recent losses against bots; null until there are enough detailed losses. */
  duelReview(): DuelReview | null {
    return reviewDuels(this.duels);
  }

  /** A plan for the current diagnosis. Pure: it does not change what is being tracked. */
  plan(focus: SkillId | null = null): TrainingPlan {
    return buildPlan(this.diagnosis(), this.match.difficulty, { focus, now: this.now() });
  }

  /** Builds a plan and starts tracking progress against it (replacing any earlier plan). */
  startPlan(focus: SkillId | null = null): TrainingPlan {
    const plan = this.plan(focus);
    this.active = plan.blocks.length ? { ...startPlan(plan, this.diagnosis()), rating: this.match.rating } : null;
    if (this.active) this.active.duels.expected = 0;
    return plan;
  }

  /** Progress on the active plan, or null when none was started. */
  progress(): PlanProgress | null {
    return this.active ? evaluatePlan(this.active, this.sessions) : null;
  }

  /** Results-screen explanation of one session (default: the latest) against the player's own history. */
  explainSession(id?: string): SessionExplanation | null {
    const session = id ? this.sessions.find((s) => s.id === id) : this.sessions.at(-1);
    if (!session) return null;
    const e = explainSession(session, this.sessions);
    const reached = this.milestones.log.filter((a) => a.sessionId === session.id);
    if (reached.length) e.achievements = reached;
    return e;
  }

  /** Milestone rungs reached, newest first. */
  achievements(limit = 10): Achievement[] {
    return this.milestones.log.slice(-limit).reverse();
  }

  /** Highest rung confirmed per skill (0..4); missing until the skill has enough data. */
  milestoneLevels(): Partial<Record<SkillId, number>> {
    return { ...this.milestones.levels };
  }

  /** Command palette search, ranked with the player's own usage. */
  search(query: string, limit = 8): CommandHit[] {
    return this.commands.search(query, { limit, now: this.now() });
  }

  /** One natural-language request → a UI action (or null). */
  interpret(text: string, current?: InterpretContext['current']): Interpretation | null {
    return interpret(text.slice(0, 200), this.commands, current ? { now: this.now(), current } : { now: this.now() });
  }

  /** Tell the assistant a command was run, so it ranks higher next time. */
  recordCommandUse(id: string): void {
    this.commands.usage.record(id, this.now());
  }

  /** "What next" shortcuts for the home or results screen. */
  suggestions(limit = 4): Suggestion[] {
    return suggestNext({
      now: this.now(), sessions: this.sessions, diagnosis: this.diagnosis(), progress: this.progress(),
      usage: this.commands.usage, command: (id) => this.commands.get(id), fatigue: detectFatigue(this.sessions, this.now()),
    }, limit);
  }

  /** A bot whose skill suits the player and whose decisions follow the requested style. */
  createBot(request: BotRequest): BotBrain {
    const difficulty = clamp(this.match.difficulty + (request.difficultyOffset ?? 0), 0, 1);
    this.spawned.push(difficulty);
    this.lastBot = difficulty;
    const startAnchor = request.startAnchor ?? request.squad?.freeAnchor(request.anchors.length);
    const brain = new BotBrain({
      profile: profileForDifficulty(difficulty),
      style: STYLES[request.style ?? 'anchor'],
      anchors: request.anchors,
      world: request.world,
      seed: Math.floor(this.rng.next() * 2 ** 32),
      ...(startAnchor !== undefined ? { startAnchor } : {}),
      ...(request.learnHabits !== false ? { habits: this.habits, peeks: this.peeks } : {}),
    });
    this.fielded = [...this.fielded, brain].slice(-10);
    request.squad?.add(brain);
    return brain;
  }

  /**
   * `options.current` are the host's current setting values, so relative
   * requests in chat ("소리 줄여줘", "감도 반으로") can be carried out; without
   * them such requests open the setting instead of guessing.
   */
  async chat(message: string, options: { current?: InterpretContext['current'] } = {}): Promise<ChatReply> {
    let text = message.slice(0, 500);
    const meaning = this.understanding.read(text);
    const { skill, hits } = meaning;
    let intent: Intent = meaning.intent;

    // Typed with the keyboard left in English? Meaning is read from the keys, so
    // it is the same either way; only the words shown and parsed below change.
    let repairedFrom: string | undefined;
    const repaired = repairLayout(text);
    if (repaired && (meaning.korean || (isImperative(repaired) && this.interpret(repaired)))) {
      repairedFrom = text;
      text = repaired;
    }

    // Requests to do something ("헤드샷 2분 시작", "감도 0.4로 바꿔") become UI
    // actions, unless they plainly ask the coach ("스프레이 연습 추천해줘").
    let interpretation: Interpretation | null = null;
    const asksCoach = intent !== 'help' && intent !== 'unknown' && intent !== 'greeting';
    if (isImperative(text) && !(asksCoach && meaning.score >= 0.8)) {
      interpretation = this.interpret(text, options.current);
      if (!interpretation || (asksCoach && interpretation.confidence < meaning.score)) interpretation = null;
      else if (interpretation.action.type === 'askAI') { if (!asksCoach) intent = interpretation.action.intent; interpretation = null; }
      else intent = 'command';
    }

    const reply: ChatReply = { intent, text: '', source: 'template' };
    if (repairedFrom !== undefined) reply.repairedFrom = repairedFrom;
    const facts: GroundedFacts = { intent, message: text, draft: '' };

    switch (intent) {
      case 'performance': {
        const d = this.diagnosis();
        reply.diagnosis = d;
        reply.text = renderDiagnosis(d);
        facts.findings = d.findings.slice(0, 5).map((f) => ({ label: SKILLS[f.skill].label, headline: f.headline, evidence: f.evidence.slice(0, 4) }));
        break;
      }
      case 'plan': {
        const p = this.startPlan(skill);
        reply.plan = p;
        reply.text = renderPlan(p);
        facts.plan = p.blocks.map((b) => ({ title: b.drill.title, minutes: b.minutes, reason: b.reason, instructions: b.drill.instructions, success: blockSuccess(b) }));
        break;
      }
      case 'session': {
        const e = this.explainSession();
        if (e) {
          reply.session = e;
          reply.text = renderSessionExplanation(e);
          const reached = (e.achievements ?? []).map((a) => ({ label: '단계 달성', headline: renderAchievement(a), evidence: [] }));
          facts.findings = [...reached, ...e.metrics.map((m) => ({
            label: m.label, headline: m.usual ? `${m.value} (평소 ${m.usual})` : m.value,
            evidence: [{ metric: m.label, value: m.value, detail: `${m.meaning} ${m.reference}${m.caution ? ` ${m.caution}` : ''}`.slice(0, 300) }],
          }))].slice(0, 5);
        } else reply.text = '아직 기록된 세션이 없어요. 아무 모드나 한 세션을 마치면 결과를 풀어서 설명해 드릴게요.';
        break;
      }
      case 'progress': {
        const p = this.progress();
        if (p) reply.progress = p;
        reply.text = renderProgress(p);
        if (p) facts.progress = p.blocks.slice(0, 6).map((b) => ({ title: b.title, status: b.status, goals: b.goals.slice(0, 3).map((g) => g.text) }));
        break;
      }
      case 'bot_harder':
      case 'bot_easier': {
        this.match.shiftTarget(intent === 'bot_harder' ? 'harder' : 'easier');
        reply.text = renderDifficultyChange(intent === 'bot_harder' ? 'harder' : 'easier', this.match);
        facts.bot = this.botFacts();
        break;
      }
      case 'weekly': {
        const w = this.weekly();
        reply.weekly = w;
        reply.text = renderWeekly(w);
        facts.findings = w.changes.slice(0, 5).map((c) => ({
          label: c.label, headline: `${c.before} → ${c.now} (${c.direction === 'better' ? '좋아짐' : '주춤'})`,
          evidence: [{ metric: '이번 주', value: `${w.sessions}세션, ${w.minutes}분`, detail: '본인의 이전 4주 중앙값과 비교' }],
        }));
        break;
      }
      case 'duels': {
        const r = this.duelReview();
        if (r) reply.duels = r;
        reply.text = renderDuelReview(r);
        if (r) facts.findings = r.causes.slice(0, 5).map((c) => ({
          label: c.label, headline: `진 교전 ${r.explained}회 중 ${c.count}회`,
          evidence: [{ metric: '관련 기술', value: SKILLS[c.skill].label, detail: c.advice }],
        }));
        break;
      }
      case 'bot_status':
        reply.text = renderBotStatus(this.match, this.habits.readability(), this.habits.delayWindow());
        facts.bot = this.botFacts();
        break;
      case 'help':
        reply.help = hits;
        reply.text = renderHelp(hits);
        facts.help = hits.slice(0, 3).map((h) => ({ title: h.article.title, body: h.article.body, ...(h.article.link ? { link: h.article.link } : {}) }));
        break;
      case 'command':
        reply.command = interpretation!;
        reply.actions = [interpretation!.action];
        reply.text = [interpretation!.text, ...interpretation!.notes].join(' ');
        break;
      case 'greeting':
        reply.text = renderGreeting();
        break;
      default: {
        const choices = this.search(text, 3).filter((h) => h.score >= 0.5).map((h) => h.command);
        reply.text = renderUnknown();
        if (choices.length) {
          reply.choices = choices;
          reply.text += `\n\n혹시 이걸 찾으셨나요? ${choices.map((c) => `「${c.title}」`).join(' · ')}`;
        }
      }
    }
    if (repairedFrom !== undefined) reply.text = `(한/영 전환을 잊으신 것 같아 ${josa(`“${text}”`, '으로/로')} 읽었어요.)\n${reply.text}`;

    facts.draft = reply.text.slice(0, 4000);
    const card = this.genui ? serialize(replyUI(reply, facts.bot ? { bot: facts.bot } : {})) : undefined;
    if (card) reply.ui = { program: card, source: 'template' };
    if (!this.writer || intent === 'greeting' || intent === 'unknown' || intent === 'command') return reply;

    const written = await this.writer.write(facts, card).catch(() => null);
    if (!written) return reply;
    // Checked here too, not only on the server: an answer with a number the analysis never produced is not shown.
    if (card) {
      const checked = guardProgram(written, facts, card);
      if (checked.ok) reply.ui = { program: checked.program, source: 'llm' };
    } else if (ungroundedNumbers(written, facts).length === 0) {
      reply.text = written;
      reply.source = 'llm';
    }
    return reply;
  }

  private readabilityFact(): { readability?: number } {
    const r = this.habits.readability();
    return r && r.entries >= 2 ? { readability: Math.round(r.share * 100) / 100 } : {};
  }

  private botFacts(): NonNullable<GroundedFacts['bot']> {
    const s = this.match;
    return {
      difficulty: Math.round(s.difficulty * 100) / 100,
      tier: TIER_KO[nearestTier(s.difficulty)],
      targetWinRate: s.targetWinRate,
      recentWinRate: Math.round(s.recentWinRate * 100) / 100,
      fights: s.fights,
      rating: Math.round(s.rating),
      ...this.readabilityFact(),
    };
  }
}
