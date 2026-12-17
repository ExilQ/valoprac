import { HELP_ARTICLES, type HelpArticle } from './knowledge.ts';

/**
 * BM25 over mixed tokens: whitespace words plus character bigrams. Korean
 * attaches particles to nouns ("감도를", "감도가"), so bigrams match stems
 * without a morphological analyser.
 */
const PARTICLE = /^([가-힣]{2,}?)(으로|에서|이랑|이란|이에요|이야|이가|은|는|이|가|을|를|에|의|도|로|과|와|랑|란|야)$/;

export function tokenize(text: string): string[] {
  const normalized = text.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}.\s]/gu, ' ');
  const tokens: string[] = [];
  for (const word of normalized.split(/\s+/).filter(Boolean)) {
    tokens.push(`w:${word}`);
    // "제동이", "감도를" also count as the bare word, so whole-word matches survive particles.
    const stem = PARTICLE.exec(word)?.[1];
    if (stem) tokens.push(`w:${stem}`);
    if (word.length === 1) continue;
    for (let i = 0; i < word.length - 1; i++) tokens.push(word.slice(i, i + 2));
  }
  return tokens;
}

// "어떻게"/"어케" say how a question is asked, like "해줘": as rare words they would pull every how-to question to whichever article happens to contain them.
const REQUEST_TOKENS = new Set(['해줘', '줘요', '주세', '세요', '알려', '려줘', '해주', '천해', '뭐야', '해요', '어떻', '떻게', '어케']);
const REQUEST_WORD = /^w:(.*(해줘|해\s*주세요|알려줘|줘)|(어떻게|어케)(요|든|해|해요|하면|하나요)?)$/;

const REST_WEIGHT = 0.25;

interface IndexedDoc { article: HelpArticle; tf: Map<string, number>; length: number }

export interface SearchHit { article: HelpArticle; score: number }

export class HelpIndex {
  private readonly docs: IndexedDoc[];
  private readonly df = new Map<string, number>();
  private readonly avgLength: number;

  constructor(articles: readonly HelpArticle[] = HELP_ARTICLES, private readonly k1 = 1.2, private readonly b = 0.75) {
    this.docs = articles.map((article) => {
      // Title and keywords count twice: they are written as the questions people ask.
      const text = [article.title, article.title, ...article.keywords, ...article.keywords, article.body].join(' ');
      const tokens = tokenize(text);
      const tf = new Map<string, number>();
      for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { article, tf, length: tokens.length };
    });
    this.avgLength = this.docs.reduce((a, d) => a + d.length, 0) / Math.max(1, this.docs.length);
  }

  /**
   * True when no content word of the query occurs anywhere in the help base
   * ("주식 추천해줘"): a lone shared bigram such as "추천" is not a topic match.
   */
  private offTopic(query: string): boolean {
    const words = query.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}.\s]/gu, ' ').split(/\s+/)
      // A one-letter word counts only as an exact keyword ("렉"), not as noise like "좀".
      .filter((w) => (w.length >= 2 || this.df.has(`w:${w}`)) && !REQUEST_WORD.test(`w:${w}`));
    if (!words.length) return false;
    return words.every((w) => tokenize(w).every((t) => !this.df.has(t) || REQUEST_TOKENS.has(t)));
  }

  search(query: string, limit = 3): SearchHit[] {
    if (this.offTopic(query)) return [];
    // Each query word is one piece of evidence. A word expands to up to four
    // tokens (word, stem, bigrams); summing them let a long incidental word
    // ("그대로", once in some article) outvote the topic word ("감도"). So a word
    // scores its best token plus a quarter of the rest, which still rewards a
    // compound matched in full ("스트레이핑").
    // Request endings ("해줘", "알려줘") say how something is asked, not what about.
    const seen = new Set<string>();
    const groups = query.toLowerCase().normalize('NFC').replace(/[^\p{L}\p{N}.\s]/gu, ' ').split(/\s+/).filter(Boolean)
      .map((word) => tokenize(word).filter((t) => !REQUEST_TOKENS.has(t) && !REQUEST_WORD.test(t) && !seen.has(t) && seen.add(t)))
      .filter((g) => g.length > 0);
    const n = this.docs.length;
    const hits = this.docs.map((doc) => {
      let score = 0;
      for (const group of groups) {
        let best = 0;
        let total = 0;
        for (const t of group) {
          const f = doc.tf.get(t);
          if (!f) continue;
          const df = this.df.get(t)!;
          const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
          const s = (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * doc.length) / this.avgLength));
          best = Math.max(best, s);
          total += s;
        }
        score += best + REST_WEIGHT * (total - best);
      }
      return { article: doc.article, score: groups.length ? score / Math.sqrt(groups.length) : 0 };
    });
    return hits.filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, limit);
  }
}
