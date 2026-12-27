import type { Intent } from '../assist/understand.ts';

/**
 * The only payload that ever leaves the browser for the optional LLM layer:
 * the user's question, the deterministic draft answer, and the structured
 * evidence it was built from. No raw shot logs, session ids, timestamps,
 * settings or identifiers.
 */
export interface GroundedFacts {
  intent: Intent;
  message: string;
  draft: string;
  findings?: { label: string; headline: string; evidence: { metric: string; value: string; detail: string }[] }[];
  plan?: { title: string; minutes: number; reason: string; instructions: string; success: string }[];
  progress?: { title: string; status: string; goals: string[] }[];
  help?: { title: string; body: string; link?: string }[];
  bot?: { difficulty: number; tier: string; targetWinRate: number; recentWinRate: number; fights: number; rating: number; readability?: number };
}

export const LIMITS = { message: 500, draft: 4000, text: 600, findings: 5, plan: 6, help: 3, evidence: 4, bodyBytes: 16_384 } as const;

/** The built-in abilities whose answers a model may rewrite. The Worker is public, so anything else is refused. */
const REWRITABLE: readonly Intent[] = ['bot_harder', 'bot_easier', 'bot_status', 'duels', 'weekly', 'session', 'progress', 'plan', 'performance', 'records', 'help'];

type Result = { ok: true; facts: GroundedFacts } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const onlyKeys = (o: Record<string, unknown>, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));

/** Strict validation used by the Worker before anything reaches the model. */
export function validateFacts(input: unknown): Result {
  if (!isObj(input)) return { ok: false, error: 'body must be an object' };
  if (!onlyKeys(input, ['intent', 'message', 'draft', 'findings', 'plan', 'progress', 'help', 'bot'])) return { ok: false, error: 'unknown field' };
  if (!REWRITABLE.includes(input.intent as Intent)) return { ok: false, error: 'invalid intent' };
  if (!str(input.message, LIMITS.message) || !input.message.trim()) return { ok: false, error: 'invalid message' };
  if (!str(input.draft, LIMITS.draft)) return { ok: false, error: 'invalid draft' };

  if (input.findings !== undefined) {
    if (!Array.isArray(input.findings) || input.findings.length > LIMITS.findings) return { ok: false, error: 'invalid findings' };
    for (const f of input.findings) {
      if (!isObj(f) || !onlyKeys(f, ['label', 'headline', 'evidence']) || !str(f.label, 60) || !str(f.headline, LIMITS.text)) return { ok: false, error: 'invalid finding' };
      if (!Array.isArray(f.evidence) || f.evidence.length > LIMITS.evidence) return { ok: false, error: 'invalid evidence' };
      for (const e of f.evidence)
        if (!isObj(e) || !onlyKeys(e, ['metric', 'value', 'detail']) || !str(e.metric, 60) || !str(e.value, 200) || !str(e.detail, 300)) return { ok: false, error: 'invalid evidence' };
    }
  }
  if (input.plan !== undefined) {
    if (!Array.isArray(input.plan) || input.plan.length > LIMITS.plan) return { ok: false, error: 'invalid plan' };
    for (const p of input.plan)
      if (!isObj(p) || !onlyKeys(p, ['title', 'minutes', 'reason', 'instructions', 'success']) || !str(p.title, 80) || !num(p.minutes) || !str(p.reason, LIMITS.text) || !str(p.instructions, LIMITS.text) || !str(p.success, 200))
        return { ok: false, error: 'invalid plan block' };
  }
  if (input.progress !== undefined) {
    if (!Array.isArray(input.progress) || input.progress.length > LIMITS.plan) return { ok: false, error: 'invalid progress' };
    for (const p of input.progress)
      if (!isObj(p) || !onlyKeys(p, ['title', 'status', 'goals']) || !str(p.title, 80) || !str(p.status, 20) || !Array.isArray(p.goals) || p.goals.length > 3 || !p.goals.every((g) => str(g, 200)))
        return { ok: false, error: 'invalid progress block' };
  }
  if (input.help !== undefined) {
    if (!Array.isArray(input.help) || input.help.length > LIMITS.help) return { ok: false, error: 'invalid help' };
    for (const h of input.help)
      if (!isObj(h) || !onlyKeys(h, ['title', 'body', 'link']) || !str(h.title, 80) || !str(h.body, 1200) || (h.link !== undefined && !(str(h.link, 200) && h.link.startsWith('https://valoprac.trade/'))))
        return { ok: false, error: 'invalid help article' };
  }
  if (input.bot !== undefined) {
    const b = input.bot;
    if (!isObj(b) || !onlyKeys(b, ['difficulty', 'tier', 'targetWinRate', 'recentWinRate', 'fights', 'rating', 'readability']) || !str(b.tier, 20) || ![b.difficulty, b.targetWinRate, b.recentWinRate, b.fights, b.rating].every(num)
      || (b.readability !== undefined && !(num(b.readability) && b.readability >= 0 && b.readability <= 1)))
      return { ok: false, error: 'invalid bot state' };
  }
  return { ok: true, facts: input as unknown as GroundedFacts };
}

/** One number as written: "35", "0.35", "1,200" → canonical strings it may stand for. */
function readings(raw: string): string[] {
  const n = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(n)) return [raw];
  const out = new Set([String(n)]);
  // Shares stored as fractions are written as percentages (0.62 → 62 %), and back.
  if (n > 0 && n < 1) out.add(String(Math.round(n * 1000) / 10)).add(String(Math.round(n * 100)));
  if (n >= 1 && n <= 100) out.add(String(n / 100));
  return [...out];
}

const NUMBER = /\d[\d,]*(?:\.\d+)?/g;
/** "1." / "2)" at the start of a line: list numbering the writer may add. */
const LIST_MARKER = /^(\s*)\d{1,2}[.)](?=\s)/gm;

/**
 * Numbers in a narrated reply that appear nowhere in the draft or the
 * evidence. The prompt forbids new numbers, but only this check enforces it:
 * a reply with any unknown number is discarded for the template draft.
 */
export function ungroundedNumbers(text: string, facts: GroundedFacts): string[] {
  const known = new Set<string>();
  const source = `${facts.draft}\n${JSON.stringify({ ...facts, draft: undefined, message: undefined })}`;
  for (const m of source.match(NUMBER) ?? []) for (const r of readings(m)) known.add(r);
  const unknown: string[] = [];
  for (const m of text.replace(LIST_MARKER, '$1').match(NUMBER) ?? [])
    if (!readings(m).some((r) => known.has(r)) && !unknown.includes(m)) unknown.push(m);
  return unknown;
}
