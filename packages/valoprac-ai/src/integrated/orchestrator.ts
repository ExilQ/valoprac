import type { Command, SettingSpec, UiAction } from '../assist/catalog.ts';
import { repairLayout } from '../assist/hangul.ts';
import { SpellCorrector, helpVocabulary } from '../assist/spell.ts';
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
import { Director, type DirectorState, type EngagementOutcome } from '../bot/director.ts';
import { nearestTier, profileForDifficulty, STYLES, type BotStyleId } from '../bot/profiles.ts';
import type { Anchor, BotWorld } from '../bot/types.ts';
import { diagnose } from '../coach/diagnose.ts';
import { classifyIntent, HELP_THRESHOLD, type Intent } from '../coach/intent.ts';
import { HelpIndex, type SearchHit } from '../coach/retrieval.ts';
import { SKILLS } from '../coach/skills.ts';
import type { CoachSession, Diagnosis, SkillId } from '../coach/types.ts';
import { ungroundedNumbers, type GroundedFacts } from '../llm/facts.ts';
import { replyUI } from '../genui/emit.ts';
import { guardProgram } from '../genui/guard.ts';
import { serialize } from '../genui/lang.ts';
import type { Designer } from '../genui/remote.ts';
import type { Narrator } from '../llm/remote.ts';
import { josa } from '../shared/korean.ts';
import { clamp } from '../shared/math.ts';
import { SeededRandom } from '../shared/rng.ts';
import { blockSuccess, buildPlan, type TrainingPlan } from './planner.ts';
import { botRating, expectedScore, PlayerModel, type PlayerModelState } from './playerModel.ts';
import { sanitizeSnapshot, type SanitizeResult } from './sanitize.ts';
import { evaluatePlan, startPlan, type ActivePlanState, type PlanProgress } from './progress.ts';
import {
  renderBotStatus, renderDiagnosis, renderDifficultyChange, renderGreeting, renderHelp, renderPlan, renderProgress, renderUnknown, TIER_KO,
} from './render.ts';

export const STATE_VERSION = 2;
/** v1 difficulty spanned novice..pro; v2 adds an elite tier, so pro sits at 0.75. */
const V1_DIFFICULTY_SCALE = 0.75;
const MAX_SESSIONS = 200;
const MAX_DUELS = 60;
const PLAN_WORDS = /추천|계획|루틴|커리큘럼|뭐|무엇|뭘|어떤|오늘|다음/;



export interface ValopracAIOptions {
  seed?: number;
  targetWinRate?: number;
  narrator?: Narrator;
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
  /** Optional model that may rework the layout; its output is checked by guardProgram. Implies `genui`. */
  designer?: Designer;
}

export interface ValopracAISnapshot {
  version: typeof STATE_VERSION;
  sessions: CoachSession[];
  player: PlayerModelState;
  director: DirectorState;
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
export type RestorableState = Omit<ValopracAISnapshot, 'player' | 'director'> & Partial<Pick<ValopracAISnapshot, 'player' | 'director'>>;

function restorable(state: SanitizeResult['state']): RestorableState {
  if (state.version === 1) {
    const director = state.director as DirectorState | undefined;
    return { ...(state as unknown as RestorableState), version: STATE_VERSION, ...(director ? { director: { ...director, difficulty: director.difficulty * V1_DIFFICULTY_SCALE } } : {}) };
  }
  return state as unknown as RestorableState;
}

export type LegacySnapshotV1 = Omit<ValopracAISnapshot, 'version' | 'activePlan'> & { version: 1 };

/** Brings an older saved state onto the current difficulty scale. */
export function migrateSnapshot(snapshot: ValopracAISnapshot | LegacySnapshotV1): ValopracAISnapshot {
  const version = (snapshot as { version: unknown }).version;
  if (version === STATE_VERSION) return snapshot as ValopracAISnapshot;
  if (version === 1) {
    const { director } = snapshot;
    return { ...snapshot, version: STATE_VERSION, director: { ...director, difficulty: director.difficulty * V1_DIFFICULTY_SCALE } };
  }
  throw new Error(`Unsupported AI state version ${String(version)}`);
}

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
  /** Words the assistant read differently ("스프래이" → "스프레이"). */
  corrected?: { from: string; to: string }[];
  /** The answer as an OpenUI Lang program (see `valoprac-ai/genui`), when `genui` or `designer` is set. */
  ui?: { program: string; source: 'template' | 'llm' };
}

export interface BotRequest {
  anchors: readonly Anchor[];
  world: BotWorld;
  style?: BotStyleId;
  /** Added to the Director's difficulty (e.g. a plan block's offset). */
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
  readonly player: PlayerModel;
  readonly director: Director;
  readonly help = new HelpIndex();
  /** Command palette: fuzzy search over modes, drills, pages, settings and help. */
  readonly commands: CommandIndex;
  /** Friction detector that offers occasional tips. */
  readonly tips: TipMonitor;
  /** Fixes misspelt terms in questions ("스프래이" → "스프레이") against the help base and command names. */
  readonly spelling: SpellCorrector;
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
  private readonly narrator: Narrator | undefined;
  private readonly designer: Designer | undefined;
  private readonly genui: boolean;
  private readonly utcOffset: number;

  /** `state` may lack `player` or `director` (a restore that had to drop them): those start fresh. */
  constructor(options: ValopracAIOptions = {}, state?: RestorableState) {
    this.seed = state?.seed ?? options.seed ?? 1;
    this.rng = new SeededRandom(this.seed);
    this.now = options.now ?? Date.now;
    this.narrator = options.narrator;
    this.designer = options.designer;
    this.genui = options.genui === true || options.designer !== undefined;
    this.utcOffset = options.utcOffsetMinutes ?? 540;
    this.player = new PlayerModel(state?.player);
    this.habits = PlayerHabits.restore(state?.habits);
    this.peeks = PeekPlanner.restore(state?.peeks);
    this.commands = new CommandIndex(undefined, new UsageLog(state?.assist?.usage));
    if (options.settings) this.commands.registerSettings(options.settings);
    this.tips = new TipMonitor(state?.assist?.tips, options.tips);
    this.spelling = new SpellCorrector([...helpVocabulary(), ...this.commands.all().flatMap((c) => [c.title, ...c.aliases])]);
    this.director = state?.director
      ? Director.restore(state.director)
      : new Director({ targetWinRate: options.targetWinRate ?? 0.6, initialDifficulty: this.player.suggestedDifficulty() });
    if (state) this.sessions = [...state.sessions];
    if (state?.activePlan) this.active = structuredClone(state.activePlan);
    if (state?.milestones) this.milestones = structuredClone(state.milestones);
    if (state?.duels) this.duels = structuredClone(state.duels);
    if (state?.focus) this.focus = state.focus;
  }

  /**
   * Rebuild from a saved state. Broken sections are dropped and start fresh
   * (see `tryRestore` to learn which); throws only for a value that is not a
   * saved state or comes from an unknown (newer) version, so a host never
   * overwrites data it cannot read.
   */
  static restore(snapshot: ValopracAISnapshot | LegacySnapshotV1 | unknown, options: ValopracAIOptions = {}): ValopracAI {
    return new ValopracAI(options, restorable(sanitizeSnapshot(snapshot).state));
  }

  /**
   * Never throws. `dropped` lists sections that were unreadable and reset;
   * `reset` is true when nothing could be used (the host should keep the raw
   * value aside rather than overwrite it, in case a newer build wrote it).
   */
  static tryRestore(snapshot: unknown, options: ValopracAIOptions = {}): { ai: ValopracAI; dropped: string[]; reset: boolean } {
    try {
      const { state, dropped } = sanitizeSnapshot(snapshot);
      return { ai: new ValopracAI(options, restorable(state)), dropped, reset: false };
    } catch {
      return { ai: new ValopracAI(options), dropped: ['*'], reset: true };
    }
  }

  snapshot(): ValopracAISnapshot {
    const snap: ValopracAISnapshot = { version: STATE_VERSION, sessions: [...this.sessions], player: this.player.snapshot(), director: this.director.snapshot(), seed: this.seed };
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
    this.player.absorbDiagnosis(d);
    this.fresh = advanceMilestones(this.milestones, d.estimates, session.id, this.now());
    // Until the player has fought bots, keep the Director anchored to the coach's view.
    if (this.director.engagements === 0) this.director.difficulty = this.player.suggestedDifficulty();
    return d;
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
  recordEngagement(outcome: EngagementOutcome, detail: DuelDetail = {}, options: { difficulty?: number } = {}): { difficulty: number; duelRating: number } {
    // The bot's own difficulty, not the Director's: plan blocks fight easier or harder bots.
    const given = options.difficulty;
    const fought = typeof given === 'number' && Number.isFinite(given) ? clamp(given, 0, 1)
      : this.spawned.length ? this.spawned.reduce((a, b) => a + b, 0) / this.spawned.length
      : this.lastBot ?? this.director.difficulty;
    this.spawned = [];
    if (outcome !== 'draw') for (const b of this.fielded) if (b.peekedAs) this.peeks.record(b.peekedAs, outcome === 'loss');
    this.fielded = [];
    this.duels = [...this.duels, { ...cleanDuelDetail(detail), outcome, at: this.now(), difficulty: fought }].slice(-MAX_DUELS);
    this.cached = null; // any fight can move the review window that the diagnosis reads
    const rating = this.player.duelRating;
    const adjust = expectedScore(rating, botRating(this.director.difficulty)) - expectedScore(rating, botRating(fought));
    this.player.recordDuel(outcome, fought);
    if (this.active) {
      this.active.duels[outcome]++;
      // What the player's level at the plan's start predicts against this bot.
      if (this.active.duels.expected !== undefined) this.active.duels.expected += expectedScore(this.active.rating ?? rating, botRating(fought));
    }
    return { difficulty: this.director.record(outcome, adjust), duelRating: this.player.duelRating };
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
    return buildPlan(this.diagnosis(), this.director.difficulty, { focus, now: this.now() });
  }

  /** Builds a plan and starts tracking progress against it (replacing any earlier plan). */
  startPlan(focus: SkillId | null = null): TrainingPlan {
    const plan = this.plan(focus);
    this.active = plan.blocks.length ? { ...startPlan(plan, this.diagnosis()), rating: this.player.duelRating } : null;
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

  /** A bot whose skill comes from the Director and whose decisions follow the requested style. */
  createBot(request: BotRequest): BotBrain {
    const difficulty = clamp(this.director.difficulty + (request.difficultyOffset ?? 0), 0, 1);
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
    let hits = this.help.search(text);
    let { intent, skill } = classifyIntent(text, hits[0]?.score ?? 0);
    let repairedFrom: string | undefined;

    // Typed with the keyboard left in English? Use the Hangul reading if it understands more.
    const repaired = repairLayout(text);
    if (repaired) {
      const rHits = this.help.search(repaired);
      const r = classifyIntent(repaired, rHits[0]?.score ?? 0);
      const better = (intent === 'unknown' && r.intent !== 'unknown') || (r.intent === 'help' && (rHits[0]?.score ?? 0) > (hits[0]?.score ?? 0) + 0.5);
      if (better || (isImperative(repaired) && this.interpret(repaired))) {
        repairedFrom = text;
        text = repaired; hits = rHits; ({ intent, skill } = r);
      }
    }

    // Misspelt terms ("스프래이 반동", "발소래")? Correct them if that makes the question answerable.
    let corrected: { from: string; to: string }[] | undefined;
    if (intent === 'unknown' || (intent === 'help' && (hits[0]?.score ?? 0) < HELP_THRESHOLD * 2)) {
      const fix = this.spelling.correct(text);
      if (fix.changes.length) {
        const fHits = this.help.search(fix.text);
        const f = classifyIntent(fix.text, fHits[0]?.score ?? 0);
        if ((intent === 'unknown' && f.intent !== 'unknown') || (fHits[0]?.score ?? 0) > (hits[0]?.score ?? 0) + 0.3) {
          corrected = fix.changes;
          text = fix.text; hits = fHits; ({ intent, skill } = f);
        }
      }
    }

    // Requests to do something ("헤드샷 2분 시작", "감도 0.4로 바꿔") become UI actions.
    let interpretation: Interpretation | null = null;
    // "헤드샷 측정 드릴 해줘" names one drill: run it. "스프레이 연습 추천해줘" still asks for a plan.
    const commandable = intent === 'help' || intent === 'unknown' || intent === 'greeting' || (intent === 'plan' && !PLAN_WORDS.test(text));
    if (commandable && isImperative(text)) {
      interpretation = this.interpret(text, options.current);
      if (interpretation && interpretation.confidence >= 0.6) {
        if (interpretation.action.type === 'askAI') { intent = interpretation.action.intent; interpretation = null; }
        else intent = 'command';
      } else interpretation = null;
    }

    const reply: ChatReply = { intent, text: '', source: 'template' };
    if (repairedFrom !== undefined) reply.repairedFrom = repairedFrom;
    if (corrected) reply.corrected = corrected;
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
        this.director.shiftTarget(intent === 'bot_harder' ? 'harder' : 'easier');
        reply.text = renderDifficultyChange(intent === 'bot_harder' ? 'harder' : 'easier', this.director.snapshot());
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
        reply.text = renderBotStatus(this.director.snapshot(), this.player.duelRating, this.habits.readability(), this.habits.delayWindow());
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
    if (corrected) reply.text = `(${corrected.map((c) => `‘${c.from}’ → ‘${c.to}’`).join(', ')}로 고쳐 읽었어요.)\n${reply.text}`;
    if (repairedFrom !== undefined) reply.text = `(한/영 전환을 잊으신 것 같아 ${josa(`“${text}”`, '으로/로')} 읽었어요.)\n${reply.text}`;

    facts.draft = reply.text.slice(0, 4000);
    if (this.genui) {
      const program = serialize(replyUI(reply, facts.bot ? { bot: facts.bot } : {}));
      reply.ui = { program, source: 'template' };
      if (this.designer && intent !== 'greeting' && intent !== 'unknown' && intent !== 'command') {
        const designed = await this.designer.design(facts, program).catch(() => null);
        // Checked here too, not only on the server: a layout that fails is never shown.
        const checked = designed ? guardProgram(designed, facts, program) : null;
        if (checked?.ok) reply.ui = { program: checked.program, source: 'llm' };
      }
    }
    if (this.narrator && intent !== 'greeting' && intent !== 'unknown' && intent !== 'command') {
      const narrated = await this.narrator.narrate(facts);
      // A rewrite that brings in a number the analysis never produced is not used.
      if (narrated && ungroundedNumbers(narrated, facts).length === 0) {
        reply.text = narrated;
        reply.source = 'llm';
      }
    }
    return reply;
  }

  private readabilityFact(): { readability?: number } {
    const r = this.habits.readability();
    return r && r.entries >= 2 ? { readability: Math.round(r.share * 100) / 100 } : {};
  }

  private botFacts(): NonNullable<GroundedFacts['bot']> {
    const s = this.director.snapshot();
    return {
      difficulty: Math.round(s.difficulty * 100) / 100,
      tier: TIER_KO[nearestTier(s.difficulty)],
      targetWinRate: s.targetWinRate,
      smoothedWinRate: Math.round(s.smoothedWinRate * 100) / 100,
      engagements: s.engagements,
      duelRating: Math.round(this.player.duelRating),
      ...this.readabilityFact(),
    };
  }
}
