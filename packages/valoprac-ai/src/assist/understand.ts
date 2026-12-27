import { HELP_ARTICLES, type HelpArticle } from '../coach/knowledge.ts';
import { SKILL_ORDER, SKILLS } from '../coach/skills.ts';
import type { SkillId } from '../coach/types.ts';
import { EXAMPLES, type Taught } from './examples.ts';
import { normalize } from './fuzzy.ts';
import { toKeystrokes } from './hangul.ts';

/** What an answer is about: the id of the ability that gave it. The host's own abilities add theirs. */
export type Intent = Taught | 'help' | 'command' | 'records' | 'followup' | (string & {});

export interface SearchHit { article: HelpArticle; score: number }

/** What a message asks for. */
export interface Meaning {
  intent: Intent;
  /** 0..1 likeness to the nearest known way of asking. */
  score: number;
  /** Skill the message names, e.g. "스프레이 연습 추천" → spray. */
  skill: SkillId | null;
  /** Help articles that fit, best first (also for other intents). */
  hits: SearchHit[];
  /** The known line it is most like is Korean, whatever keyboard it was typed on. */
  korean: boolean;
}
type Vector = Map<string, number>;

interface Line { target: string; text: string; weight: number; aboutSkill: boolean }

/** Below this nothing known is close enough to answer. */
const KNOWN = 0.25;
/** A word counts as unheard of when less than this share of its runs is known. */
const FOREIGN = 0.4;
const GRAMS = [3, 4, 5] as const;

/**
 * A message as the keys pressed to type it: runs of 3 to 5 keys inside each
 * word, plus the word's start. Comparing keys, not letters, is what makes one
 * comparison do four jobs. A typo changes a few runs out of many. Text typed
 * with the keyboard left in English is the same keys. Korean endings and
 * particles are a small tail of the word. A compound still shares the runs of
 * its parts.
 */
function runs(keys: string): string[] {
  const s = `^${keys}`, out = keys.length < 3 ? [s] : [];
  for (const n of GRAMS) for (let i = 0; i + n <= s.length; i++) out.push(s.slice(i, i + n));
  return out;
}

/** Runs that cross a space, because Korean spacing varies ("리뷰 랩", "리뷰랩"). They count half. */
function crossing(words: readonly string[]): string[] {
  const all = words.join(''), out: string[] = [];
  let at = 0;
  for (const w of words.slice(0, -1)) {
    at += w.length;
    for (const n of GRAMS) for (let i = Math.max(0, at - n + 1); i < at && i + n <= all.length; i++) out.push(all.slice(i, i + n));
  }
  return out;
}

const SKILL_KEYS = SKILL_ORDER.flatMap((id) => SKILLS[id].tagKeywords.filter((k) => k.length > 1).map((k) => ({ id, keys: toKeystrokes(normalize(k).replace(/ /g, '')) })));

function features(words: readonly string[]): Vector {
  const out: Vector = new Map(), add = (k: string, w: number) => out.set(k, (out.get(k) ?? 0) + w);
  for (const word of words) for (const run of runs(word)) add(run, 1);
  for (const run of crossing(words)) add(run, 0.5);
  // "헤드샷 어떻게 고쳐" and "반동 어떻게 고쳐" ask the same thing about different skills.
  const joined = words.join('');
  if (SKILL_KEYS.some((k) => joined.includes(k.keys))) add('#skill', 3);
  return out;
}

const keyWords = (text: string) => normalize(text).split(' ').map(toKeystrokes).filter(Boolean);

/**
 * One index over everything the assistant can be asked: its own abilities
 * (EXAMPLES) and the help articles. A message is compared with every known
 * line by TF-IDF cosine; keys the index has never seen count as rare, so an
 * off-topic word ("영화 추천해줘") pulls the likeness down by itself.
 */
export class Understanding {
  private static built: Understanding | null = null;
  /** Built on first use (about 30 ms) and shared: it never changes. */
  static get shared(): Understanding { return (this.built ??= new Understanding()); }

  private readonly lines: Line[] = [];
  /** Run of keys → the lines that contain it, with its weight there. */
  private readonly postings = new Map<string, { line: number; w: number }[]>();
  private readonly idf = new Map<string, number>();
  private readonly unseen: number;
  private readonly articles: ReadonlyMap<string, HelpArticle>;

  /** `lessons` are ways of asking for abilities the host added, by id. */
  constructor(articles: readonly HelpArticle[] = HELP_ARTICLES, lessons: Readonly<Record<string, readonly string[]>> = {}) {
    this.articles = new Map(articles.map((a) => [a.id, a]));
    const raw: { target: string; text: string; weight: number }[] = [];
    for (const [intent, texts] of Object.entries({ ...EXAMPLES, ...lessons })) for (const text of texts) raw.push({ target: intent, text, weight: 1 });
    for (const a of articles) {
      const target = `help/${a.id}`;
      raw.push({ target, text: a.title, weight: 1 });
      for (const q of a.asks) raw.push({ target, text: q, weight: 1 });
      for (const k of a.keywords) raw.push({ target, text: k, weight: 0.9 });
    }
    // What separates meanings, not what is rare: "분석해줘" is in five of them and says little.
    const vectors = raw.map((l) => features(keyWords(l.text))), seenIn = new Map<string, Set<string>>();
    vectors.forEach((v, i) => { for (const k of v.keys()) (seenIn.get(k) ?? seenIn.set(k, new Set()).get(k)!).add(raw[i]!.target); });
    const targets = new Set(raw.map((l) => l.target)).size;
    for (const [k, t] of seenIn) this.idf.set(k, Math.log(1 + targets / t.size));
    this.unseen = Math.log(1 + targets);
    raw.forEach((l, line) => {
      this.lines.push({ ...l, aboutSkill: vectors[line]!.has('#skill') });
      for (const [k, w] of this.weigh(vectors[line]!)) (this.postings.get(k) ?? this.postings.set(k, []).get(k)!).push({ line, w });
    });
  }

  /** Likeness of a message to each target, best first. */
  rank(text: string): { target: string; score: number; nearest: string }[] {
    const words = keyWords(text), q = this.weigh(features(words)), top = new Map<string, { score: number; text: string }[]>();
    // A word nothing here has ever heard of ("비트코인 얼마야") is what the message is about.
    const foreign = words.filter((w) => { const all = runs(w), long = all.filter((k) => k.length > 3), r = long.length ? long : all; return r.filter((k) => this.idf.has(k)).length < FOREIGN * r.length; }).length;
    const about = 1 - 0.6 * (foreign / Math.max(1, words.length));
    const dots = new Float64Array(this.lines.length);
    for (const [k, w] of q) for (const p of this.postings.get(k) ?? []) dots[p.line]! += w * p.w;
    for (const [i, line] of this.lines.entries()) {
      const dot = dots[i]!;
      if (!dot) continue;
      const best = top.get(line.target) ?? [];
      // "fps 어떻게 올려" reads like "헤드샷 어떻게 올려", but fps is not a skill.
      best.push({ score: dot * line.weight * (line.aboutSkill && !q.has('#skill') ? 0.6 : 1), text: line.text });
      best.sort((a, b) => b.score - a.score);
      best.length = Math.min(best.length, 3);
      top.set(line.target, best);
    }
    // The nearest line decides; two more like it settle a close call.
    return [...top].map(([target, s]) => ({ target, nearest: s[0]!.text, score: about * (0.8 * s[0]!.score + 0.12 * (s[1]?.score ?? 0) + 0.08 * (s[2]?.score ?? 0)) })).sort((a, b) => b.score - a.score);
  }

  read(text: string): Meaning {
    const ranked = this.rank(text), top = ranked[0], keys = keyWords(text).join('');
    const skill = SKILL_ORDER.find((id) => SKILL_KEYS.some((k) => k.id === id && keys.includes(k.keys))) ?? null;
    const hits = ranked.filter((r) => r.target.startsWith('help/')).slice(0, 3).map((r) => ({ article: this.articles.get(r.target.slice(5))!, score: r.score }));
    if (!top || top.score < KNOWN) return { intent: 'unknown', score: top?.score ?? 0, skill, hits, korean: false };
    return { intent: top.target.startsWith('help/') ? 'help' : top.target, score: top.score, skill, hits, korean: /[가-힣]/.test(top.nearest) };
  }

  private weigh(v: Vector): Vector {
    let norm = 0;
    const out: Vector = new Map();
    for (const [k, n] of v) {
      if (n < 1 && !this.idf.has(k)) continue; // an accident of two neighbouring words
      const w = (n < 1 ? n : 1 + Math.log(n)) * (this.idf.get(k) ?? this.unseen);
      out.set(k, w);
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [k, w] of out) out.set(k, w / norm);
    return out;
  }
}
