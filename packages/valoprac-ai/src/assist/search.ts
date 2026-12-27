import { PRACTICE_LIMITS, type PracticeLimits } from './practice.ts';
import { defaultCommands, settingCommand, type Command, type CommandKind, type SettingSpec } from './catalog.ts';
import { matchPrepared, normalize, prepare, type MatchKind, type Prepared } from './fuzzy.ts';
import { repairLayout } from './hangul.ts';

const DAY = 86_400_000;

export type UsageState = Record<string, { value: number; at: number }>;

/**
 * Frecency: one decayed counter per command. Each use adds 1; the total halves
 * every `halfLife` ms, so a command used daily this week outranks one used a
 * lot a month ago. O(1) per use, a few bytes per command in the snapshot.
 */
export class UsageLog {
  private readonly entries: UsageState;

  constructor(state: UsageState = {}, private readonly halfLife = 7 * DAY, private readonly maxEntries = 100) {
    this.entries = structuredClone(state);
  }

  record(id: string, now: number): void {
    this.entries[id] = { value: this.score(id, now) + 1, at: now };
    const ids = Object.keys(this.entries);
    if (ids.length > this.maxEntries) {
      // Forget the weakest entry so the snapshot stays small.
      const weakest = ids.reduce((a, b) => (this.score(a, now) <= this.score(b, now) ? a : b));
      delete this.entries[weakest];
    }
  }

  score(id: string, now: number): number {
    const e = this.entries[id];
    return e ? e.value * 2 ** (-Math.max(0, now - e.at) / this.halfLife) : 0;
  }

  /** Most-used ids right now, strongest first. */
  top(now: number, limit = 5): { id: string; score: number }[] {
    return Object.keys(this.entries).map((id) => ({ id, score: this.score(id, now) })).filter((e) => e.score > 0.05).sort((a, b) => b.score - a.score).slice(0, limit);
  }

  snapshot(): UsageState {
    return structuredClone(this.entries);
  }
}

export interface CommandHit {
  command: Command;
  score: number;
  match: MatchKind;
  /** The Hangul the query was read as, when it was typed in the English layout. */
  repairedQuery?: string;
}

/** Title first, then aliases, prepared once per command. */
const LABELS = new WeakMap<Command, Prepared[]>();

/** Ties between equally good matches go to things people do, then to answers. */
const TIE = 0.02;
const KIND_ORDER: Record<CommandKind, number> = { mode: 0, drill: 1, ai: 2, page: 3, setting: 4, help: 5 };

/**
 * Command palette search: exact → prefix → substring → 초성 → typo (in
 * keystrokes), word by word for multi-word queries, layout repair for text
 * typed with the wrong keyboard, then a gentle frecency boost.
 */
export class CommandIndex {
  private commands: Command[];
  private settings = new Map<string, SettingSpec>();

  /** The ranges described practices are kept in. */
  readonly limits: PracticeLimits;

  constructor(commands: readonly Command[] = defaultCommands(), readonly usage = new UsageLog(), limits: Partial<PracticeLimits> = {}) {
    this.commands = [...commands];
    this.limits = { ...PRACTICE_LIMITS, ...limits };
  }

  /** Adds (or replaces) host-provided settings; they become searchable and settable. */
  registerSettings(specs: readonly SettingSpec[]): void {
    for (const spec of specs) {
      this.settings.set(spec.key, spec);
      const cmd = settingCommand(spec);
      this.commands = [...this.commands.filter((c) => c.id !== cmd.id), cmd];
    }
  }

  specs(): Iterable<SettingSpec> {
    return this.settings.values();
  }

  setting(key: string): SettingSpec | undefined {
    return this.settings.get(key);
  }

  get(id: string): Command | undefined {
    return this.commands.find((c) => c.id === id);
  }

  all(): readonly Command[] {
    return this.commands;
  }

  search(query: string, options: { limit?: number; now?: number; kinds?: readonly CommandKind[] } = {}): CommandHit[] {
    const { limit = 8, now = Date.now(), kinds } = options;
    if (!normalize(query)) return [];
    const pool = kinds ? this.commands.filter((c) => kinds.includes(c.kind)) : this.commands;
    let hits = this.rank(query, pool, now);
    const repaired = repairLayout(query);
    if (repaired) {
      const alt = this.rank(repaired, pool, now).map((h) => ({ ...h, repairedQuery: repaired }));
      // Keep whichever reading found the better match.
      if ((alt[0]?.score ?? 0) > (hits[0]?.score ?? 0)) hits = alt;
    }
    return hits.slice(0, limit);
  }

  private prepared(command: Command): Prepared[] {
    let p = LABELS.get(command);
    if (!p) LABELS.set(command, (p = [command.title, ...command.aliases].map(prepare)));
    return p;
  }

  private rank(query: string, pool: readonly Command[], now: number): CommandHit[] {
    const hits: CommandHit[] = [];
    const q = prepare(query);
    for (const command of pool) {
      let best: { score: number; kind: MatchKind } | null = null;
      for (const [i, label] of this.prepared(command).entries()) {
        const m = matchPrepared(q, label);
        // An alias match counts slightly less than the title.
        const score = m ? m.score * (i === 0 ? 1 : 0.95) : 0;
        if (m && (!best || score > best.score)) best = { score, kind: m.kind };
      }
      if (!best || best.score < 0.4) continue;
      // Additive and capped: habits reorder close matches but never beat a clearly better one.
      const boost = Math.min(0.08, 0.04 * Math.log1p(this.usage.score(command.id, now)));
      hits.push({ command, score: Math.min(1, best.score + boost), match: best.kind });
    }
    // Scores within 0.02 are a tie (a prefix score moves with label length:
    // "전술" scored the guide 0.909 and the mode 0.905), so kind decides.
    const band = (h: CommandHit) => Math.round(h.score / TIE);
    return hits.sort((a, b) => band(b) - band(a) || KIND_ORDER[a.command.kind] - KIND_ORDER[b.command.kind] || b.score - a.score);
  }
}
