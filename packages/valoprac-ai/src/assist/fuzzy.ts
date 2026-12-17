import { initials, isInitialsQuery, toKeystrokes } from './hangul.ts';

/** Lower case, NFC, punctuation → space, collapsed spaces. */
export function normalize(text: string): string {
  return text.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}.\s]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Optimal-string-alignment distance from `query` to the best-matching
 * substring of `text` (free start and end in `text`): insertions, deletions,
 * substitutions and adjacent transpositions each cost 1.
 */
export function substringDistance(query: string, text: string): number {
  const m = query.length, n = text.length;
  if (!m) return 0;
  if (!n) return m;
  // rows: query position; columns: text position. Row 0 is all zeros (free start).
  let prev2 = new Array<number>(n + 1).fill(0);
  let prev = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= m; i++) {
    const row = new Array<number>(n + 1);
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = query[i - 1] === text[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && query[i - 1] === text[j - 2] && query[i - 2] === text[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row[j] = v;
    }
    prev2 = prev;
    prev = row;
  }
  return Math.min(...prev); // free end
}

export type MatchKind = 'exact' | 'prefix' | 'contains' | 'initials' | 'words' | 'typo';
export interface TextMatch { score: number; kind: MatchKind }

const compact = (s: string) => s.replace(/\s/g, '');
/** Particles that may trail a word without changing what it names. */
const PARTICLES = new Set(['을', '를', '이', '가', '은', '는', '로', '으로', '에', '에서', '도', '만', '좀', '랑', '과', '와', '의', '부터', '까지']);

/** A string with every form the matcher needs, computed once. */
export interface Prepared {
  norm: string;
  compact: string;
  keys: string;
  initials: string;
  initialsQuery: boolean;
  words: Prepared[];
}

function prepareOne(norm: string): Omit<Prepared, 'words'> {
  const c = compact(norm);
  return { norm, compact: c, keys: toKeystrokes(c), initials: compact(initials(norm)), initialsQuery: isInitialsQuery(norm) };
}

export function prepare(text: string): Prepared {
  const norm = normalize(text);
  const parts = norm.split(' ').filter(Boolean);
  const words = parts.length > 1 ? parts.map((w) => ({ ...prepareOne(w), words: [] })) : [];
  return { ...prepareOne(norm), words };
}

/** Score one prepared query against one prepared label; null = no match. */
function scoreSingle(q: Omit<Prepared, 'words'>, l: Omit<Prepared, 'words'>): TextMatch | null {
  const cq = q.compact, cl = l.compact;
  if (!cq || !cl) return null;
  if (cq === cl) return { score: 1, kind: 'exact' };
  if (cl.startsWith(cq)) return { score: 0.88 + 0.1 * (cq.length / cl.length), kind: 'prefix' };
  // Korean particles: "감도를", "헤드샷으로" still mean the label.
  if (cq.startsWith(cl) && PARTICLES.has(cq.slice(cl.length))) return { score: 0.86, kind: 'prefix' };
  if (cl.includes(cq)) return { score: 0.72 + 0.1 * (cq.length / cl.length), kind: 'contains' };
  if (q.initialsQuery) {
    if (l.initials.startsWith(cq)) return { score: 0.8, kind: 'initials' };
    if (l.initials.includes(cq)) return { score: 0.7, kind: 'initials' };
    return null;
  }
  // Typos, measured in keystrokes (also catches text typed in the wrong layout).
  const kq = q.keys, kl = l.keys;
  if (kq === kl) return { score: 0.9, kind: 'typo' };
  if (kq.length < 3) return null;
  // Cheap bound before the O(m·n) alignment: too short a label cannot be close.
  const allowed = Math.max(1, Math.floor(kq.length / 4));
  if (kl.length + allowed < kq.length) return null;
  const d = substringDistance(kq, kl);
  if (d === 0) return { score: 0.8, kind: 'typo' };
  return d <= allowed ? { score: 0.66 * (1 - d / kq.length), kind: 'typo' } : null;
}

/**
 * Best match of a query against a label: as a whole, or word by word when
 * every query word finds a label word ("헤드샷 측정" → "헤드샷 기준 측정").
 */
export function matchPrepared(q: Prepared, l: Prepared): TextMatch | null {
  let best = scoreSingle(q, l);
  if (q.words.length) {
    const lw = l.words.length ? l.words : [l];
    const scores = q.words.map((w) => Math.max(0, ...lw.map((x) => scoreSingle(w, x)?.score ?? 0)));
    if (scores.every((s) => s >= 0.5)) {
      const words = { score: 0.8 * (scores.reduce((a, b) => a + b, 0) / scores.length), kind: 'words' as const };
      if (!best || words.score > best.score) best = words;
    }
  }
  return best;
}

export const matchText = (query: string, label: string): TextMatch | null => matchPrepared(prepare(query), prepare(label));
