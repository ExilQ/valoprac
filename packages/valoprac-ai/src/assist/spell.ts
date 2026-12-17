import { HELP_ARTICLES } from '../coach/knowledge.ts';
import { normalize } from './fuzzy.ts';
import { toKeystrokes } from './hangul.ts';

/** Optimal-string-alignment distance (insert, delete, substitute, adjacent swap = 1). */
export function editDistance(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev2: number[] = [], prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const row = [i];
    for (let j = 1; j <= n; j++) {
      let v = Math.min(prev[j]! + 1, row[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2]! + 1);
      row.push(v);
    }
    prev2 = prev;
    prev = row;
  }
  return prev[n]!;
}

/** Particles split off a word before correcting it ("스프래이를" → "스프래이" + "를"). Longest first. */
const PARTICLES = ['에서', '으로', '부터', '까지', '처럼', '을', '를', '이', '가', '은', '는', '로', '에', '도', '만', '과', '와', '의'];

const usable = (w: string) => (/[가-힣]/.test(w) ? [...w].length >= 2 : w.length >= 3);

function splitParticle(word: string, known: (w: string) => boolean): [string, string] {
  if (known(word)) return [word, ''];
  for (const p of PARTICLES) if (word.endsWith(p) && [...word].length - p.length >= 2) return [word.slice(0, -p.length), p];
  return [word, ''];
}

export interface Correction { text: string; changes: { from: string; to: string }[] }

/**
 * Word-level spelling correction against a closed vocabulary (the help base
 * and command names), with distance counted in 2-beolsik keystrokes so one
 * wrong jamo is one edit. Only words absent from the vocabulary are touched,
 * and only when a single best candidate is clearly close.
 */
export class SpellCorrector {
  private readonly freq = new Map<string, number>();
  private readonly byLength = new Map<number, { word: string; keys: string }[]>();

  constructor(words: Iterable<string>) {
    for (const raw of words)
      for (const token of normalize(raw).split(' ')) {
        if (!usable(token)) continue;
        // Vocabulary words also carry particles in running text; keep the stem.
        const [stem] = splitParticle(token, () => false);
        for (const w of new Set([token, usable(stem) ? stem : token])) this.freq.set(w, (this.freq.get(w) ?? 0) + 1);
      }
    for (const word of this.freq.keys()) {
      const keys = toKeystrokes(word);
      const list = this.byLength.get(keys.length) ?? [];
      list.push({ word, keys });
      this.byLength.set(keys.length, list);
    }
  }

  has(word: string): boolean {
    return this.freq.has(word);
  }

  /** The intended vocabulary word, or null when the word is known or nothing is close enough. */
  correctWord(word: string): string | null {
    const w = normalize(word);
    if (!usable(w) || this.has(w)) return null;
    const [stem, particle] = splitParticle(w, (x) => this.has(x));
    if (this.has(stem)) return null;
    const keys = toKeystrokes(stem);
    // Short words ("보는", "하는") are everyday Korean, not misspelt terms: leave them.
    if (keys.length < 6) return null;
    const allowed = Math.max(1, Math.floor(keys.length / 4));
    let best: { word: string; d: number; f: number } | null = null, tie = false;
    for (let len = keys.length - allowed; len <= keys.length + allowed; len++)
      for (const cand of this.byLength.get(len) ?? []) {
        const d = editDistance(keys, cand.keys);
        if (d > allowed) continue;
        const f = this.freq.get(cand.word)!;
        if (!best || d < best.d || (d === best.d && f > best.f)) { tie = !!best && d === best.d && f === best.f; best = { word: cand.word, d, f }; }
        else if (d === best.d && f === best.f) tie = true;
      }
    return best && !tie ? best.word + particle : null;
  }

  correct(text: string): Correction {
    const changes: Correction['changes'] = [];
    const out = text.replace(/[\p{L}\p{N}]+/gu, (word) => {
      const fixed = this.correctWord(word);
      if (!fixed || fixed === word.toLowerCase()) return word;
      changes.push({ from: word, to: fixed });
      return fixed;
    });
    return { text: out, changes };
  }
}

/** Vocabulary of the Korean help base: titles, keywords and bodies. */
export function helpVocabulary(): string[] {
  return HELP_ARTICLES.flatMap((a) => [a.title, ...a.keywords, a.body]);
}
