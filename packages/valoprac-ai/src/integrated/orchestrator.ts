import { Agent } from '../agent/agent.ts';
import type { Ability, Findings } from '../agent/types.ts';
import type { SettingSpec, UiAction } from '../assist/catalog.ts';
import type { Intent, Understanding } from '../assist/understand.ts';
import { explainSession, type SessionExplanation } from '../coach/explain.ts';
import { advanceMilestones, type Achievement, type MilestoneState } from '../coach/milestones.ts';
import { interpret, type InterpretContext, type Interpretation } from '../assist/interpret.ts';
import { CommandIndex, UsageLog, type CommandHit, type UsageState } from '../assist/search.ts';
import type { PracticeLimits } from '../assist/practice.ts';
import { suggestNext, type Suggestion } from '../assist/suggest.ts';
import { TipMonitor, type Tip, type TipOptions, type TipState } from '../assist/tips.ts';
import { detectFatigue, renderFatigue } from '../coach/fatigue.ts';
import { weeklySummary, type WeeklySummary } from '../coach/weekly.ts';
import { skillOutlooks, type SkillOutlook } from '../coach/outlook.ts';
import { OPPONENT_ENGINES, cleanDuelDetail, reviewDuels, type DuelDetail, type DuelRecord, type DuelReview, type OpponentEngine } from '../coach/duels.ts';
import type { FightV1 } from '../contracts/fight.ts';
import { BotBrain } from '../bot/brain.ts';
import { PlayerHabits, type HabitSnapshot } from '../bot/habits.ts';
import { PeekPlanner, type PeekPlannerSnapshot } from '../bot/peek.ts';
import type { Squad } from '../bot/squad.ts';
import { Matchmaker, strengthOf, type EngagementOutcome, type MatchmakerState } from '../bot/matchmaker.ts';
import { nearestTier, profileForDifficulty, STYLES, type BotStyleId } from '../bot/profiles.ts';
import type { Anchor, BotWorld } from '../bot/types.ts';
import { diagnose } from '../coach/diagnose.ts';
import { SKILL_ORDER, SKILLS } from '../coach/skills.ts';
import type { CoachSession, Diagnosis, SkillId } from '../coach/types.ts';
import type { GroundedFacts } from '../llm/facts.ts';
import type { Writer } from '../llm/remote.ts';
import { clamp } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';
import { buildPlan, type TrainingPlan } from './planner.ts';
import { sanitizeSnapshot } from './sanitize.ts';
import { evaluatePlan, startPlan, type ActivePlanState, type PlanProgress } from './progress.ts';
import { TIER_KO } from './render.ts';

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
  /** What the host's practices accept, where it is narrower than the defaults: described practices stay inside and say so. */
  practiceLimits?: Partial<PracticeLimits>;
  /** Player's time zone as minutes east of UTC, for day boundaries in summaries (default 540, KST). */
  utcOffsetMinutes?: number;
  /**
   * Attach `ui` (an OpenUI Lang layout) to every chat reply. Built from the
   * same analysis as the text, offline. Default false.
   */
  genui?: boolean;
  /** Things only the host can do, understood and run like the built-in ones. */
  abilities?: readonly Ability[];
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
  /**
   * 'home': skill estimates are read in each skill's home mode (coach/context.ts). Saves
   * without it measured headshot, first shot and braking pooled over all modes; their
   * milestone rungs and plan baselines for those skills are set again on restore.
   */
  scale?: 'home';
}

/** A snapshot after sanitizing: sections that could not be read are absent. */
export type RestorableState = Omit<ValopracAISnapshot, 'match'> & Partial<Pick<ValopracAISnapshot, 'match'>>;

export interface ChatReply extends Findings {
  /** The ability that answered (the first, when the message asked for several things). */
  intent: Intent;
  text: string;
  source: 'template' | 'llm';
  /** Each answer on its own, when the message asked for several things. */
  parts?: { intent: Intent; text: string }[];
  /** Carry these out now, in order. */
  actions?: UiAction[];
  /**
   * `text` asks before doing the first of these (the others are what else it
   * may have meant). Pass the player's answer to `chat`: "응" returns it in `actions`.
   */
  ask?: UiAction[];
  /** Short answers that fit now ("응", "되돌려줘", "다음"), for buttons. */
  quick?: string[];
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
  get understanding(): Understanding { return this.agent.understanding; }
  /** Reads messages and chooses what to do; holds the conversation. */
  readonly agent: Agent;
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
  private readonly utcOffset: number;

  /** `state` may lack `match` (a restore that had to drop it): it starts fresh, from the coach's measurements. */
  constructor(options: ValopracAIOptions = {}, state?: RestorableState) {
    this.seed = state?.seed ?? options.seed ?? 1;
    this.rng = new SeededRandom(this.seed);
    this.now = options.now ?? Date.now;
    this.utcOffset = options.utcOffsetMinutes ?? 540;
    this.agent = new Agent(this, { genui: options.genui === true, utcOffsetMinutes: this.utcOffset, ...(options.writer ? { writer: options.writer } : {}), ...(options.abilities ? { abilities: options.abilities } : {}) });
    this.habits = PlayerHabits.restore(state?.habits);
    this.peeks = PeekPlanner.restore(state?.peeks);
    this.commands = new CommandIndex(undefined, new UsageLog(state?.assist?.usage), options.practiceLimits);
    if (options.settings) this.commands.registerSettings(options.settings);
    this.tips = new TipMonitor(state?.assist?.tips, options.tips);
    this.match = new Matchmaker({ targetWinRate: options.targetWinRate ?? 0.6 }, state?.match);
    if (state) this.sessions = [...state.sessions];
    if (state?.activePlan) this.active = structuredClone(state.activePlan);
    if (state?.milestones) this.milestones = structuredClone(state.milestones);
    if (state?.duels) this.duels = structuredClone(state.duels);
    if (state?.focus) this.focus = state.focus;
    if (state && state.scale !== 'home') this.rescale();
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
    const snap: ValopracAISnapshot = { version: STATE_VERSION, sessions: [...this.sessions], match: this.match.snapshot(), seed: this.seed, scale: 'home' };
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

  /**
   * A save from before the home-mode scale (coach/context.ts): its rungs and plan baselines for the
   * skills that now read differently were pooled over modes. Rungs start again silently from the new
   * estimates (a jump in scale is not an achievement), and the plan's baseline is the estimate from
   * the sessions before the plan started, read the new way.
   */
  private rescale(): void {
    const moved = SKILL_ORDER.filter((id) => SKILLS[id].home !== undefined);
    for (const id of moved) delete this.milestones.levels[id];
    if (this.active) {
      const before = diagnose(this.sessions.filter((s) => s.createdAt < this.active!.createdAt), this.now());
      for (const id of moved) {
        const e = before.estimates.find((x) => x.skill === id);
        if (e && e.confidence !== 'insufficient') this.active.baseline[id] = e.estimate; else delete this.active.baseline[id];
      }
    }
    if (this.sessions.length) advanceMilestones(this.milestones, this.diagnosis().estimates, this.sessions.at(-1)!.id, this.now());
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
  recordEngagement(outcome: EngagementOutcome, detail: DuelDetail = {}, options: { difficulty?: number; opponent?: OpponentEngine } = {}): { difficulty: number; rating: number } {
    // The bot's own difficulty, not the suggested one: plan blocks fight easier or harder bots.
    const given = options.difficulty;
    const fought = typeof given === 'number' && Number.isFinite(given) ? clamp(given, 0, 1)
      : this.spawned.length ? this.spawned.reduce((a, b) => a + b, 0) / this.spawned.length
      : this.lastBot ?? this.match.difficulty;
    this.spawned = [];
    if (outcome !== 'draw') for (const b of this.fielded) if (b.peekedAs) this.peeks.record(b.peekedAs, outcome === 'loss');
    this.fielded = [];
    const record: DuelRecord = { ...cleanDuelDetail(detail), outcome, at: this.now(), difficulty: fought };
    if (options.opponent && OPPONENT_ENGINES.includes(options.opponent)) record.opponent = options.opponent;
    this.duels = [...this.duels, record].slice(-MAX_DUELS);
    this.cached = null; // any fight can move the review window that the diagnosis reads
    if (this.active) {
      this.active.duels[outcome]++;
      // What the player's level at the plan's start predicts against this bot.
      if (this.active.duels.expected !== undefined) this.active.duels.expected += this.match.winChance(fought, this.active.rating === undefined ? undefined : strengthOf(this.active.rating));
    }
    return { difficulty: this.match.record(outcome, fought), rating: this.match.rating };
  }

  /** Records a fight read with `readFight` (contract FightV1): its opponent goes with it. */
  recordFight(fight: FightV1): { difficulty: number; rating: number } {
    const options: { difficulty?: number; opponent: OpponentEngine } = { opponent: fight.opponent.engine };
    if (fight.opponent.difficulty !== undefined) options.difficulty = fight.opponent.difficulty;
    return this.recordEngagement(fight.outcome, fight.detail ?? {}, options);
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
  plan(focus: SkillId | null = null, minutes?: number): TrainingPlan {
    return buildPlan(this.diagnosis(), this.match.difficulty, { focus, now: this.now(), ...(minutes === undefined ? {} : { minutes }) });
  }

  /** Builds a plan (to fit `minutes`, when given) and starts tracking progress against it (replacing any earlier plan). */
  startPlan(focus: SkillId | null = null, minutes?: number): TrainingPlan {
    const plan = this.plan(focus, minutes);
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

  /** Every session kept, oldest first. */
  get records(): readonly CoachSession[] { return this.sessions; }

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
    const next = this.agent.dialogue.queue[0];
    const asked: Suggestion[] = next ? [{ id: 'chat:next', title: `다음 순서: ${next.title}`, reason: '아까 이어서 하기로 한 연습이에요.', action: next.action, score: 1 }] : [];
    return [...asked, ...suggestNext({
      now: this.now(), sessions: this.sessions, diagnosis: this.diagnosis(), progress: this.progress(),
      usage: this.commands.usage, command: (id) => this.commands.get(id), fatigue: detectFatigue(this.sessions, this.now()),
    }, limit)].slice(0, limit);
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
   * One message in the conversation. It can ask for several things, lean on
   * what was said before ("조금 더", "되돌려줘", "이번 주는?") or answer a
   * question. The host carries out `actions` in order and shows `text`.
   *
   * `options.current` are the host's current setting values. With them,
   * relative requests ("소리 줄여줘") and undo work; without them such
   * requests open the setting instead of guessing.
   */
  chat(message: string, options: { current?: InterpretContext['current'] } = {}): Promise<ChatReply> {
    return this.agent.reply(message, this.now(), options.current);
  }

  private readabilityFact(): { readability?: number } {
    const r = this.habits.readability();
    return r && r.entries >= 2 ? { readability: Math.round(r.share * 100) / 100 } : {};
  }

  /** The bots' level as numbers, for answers about it. */
  botFacts(): NonNullable<GroundedFacts['bot']> {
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
