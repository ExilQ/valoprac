/**
 * Korean particle (조사) selection by the final sound of the preceding word,
 * so templates can say "반응으로" / "타이밍을" instead of "을(를)".
 */

export type Particle = '을/를' | '은/는' | '이/가' | '과/와' | '으로/로' | '이에요/예요';

const HANGUL_START = 0xac00, HANGUL_END = 0xd7a3;
const RIEUL = 8; // jongseong index of ㄹ
/** Korean reading of each digit: 영 일 이 삼 사 오 육 칠 팔 구 → final consonant index (0 = none). */
const DIGIT_FINAL = [16, 8, 0, 16, 0, 0, 1, 8, 8, 0];
/** Letter names read with a final consonant (acronyms like "FPS", "HUD"): 엘, 엠, 엔, 알. */
const LETTER_NAME_FINAL: Record<string, number> = { l: RIEUL, m: 16, n: 4, r: RIEUL };
/** Usual loanword endings with a final consonant: lab→랩, back→백, chat→챗, bom→봄, run→런, ping→핑, goal→골. */
const WORD_FINAL: Record<string, number> = { b: 17, c: 1, k: 1, p: 17, t: 19, m: 16, n: 4, g: 21, l: RIEUL };

function latinFinal(word: string): number {
  const run = /[A-Za-z]+$/.exec(word)?.[0] ?? '';
  if (/\d\s*(c|m|k)?m$/.test(word)) return 0; // a length: 미터
  const last = run.at(-1)!.toLowerCase();
  // Short all-caps runs are spelled out letter by letter.
  if (run.length <= 4 && run === run.toUpperCase()) return LETTER_NAME_FINAL[last] ?? 0;
  if (last === 'g' && !/ng$/i.test(run)) return 0;
  return WORD_FINAL[last] ?? 0;
}

/**
 * Final consonant index (jongseong, 0 = none) of the last pronounced character.
 * Closing brackets, quotes and trailing punctuation/spaces are skipped.
 */
export function finalConsonant(word: string): number {
  const chars = [...word.trimEnd()];
  let depth = 0;
  for (let i = chars.length - 1; i >= 0; i--) {
    const ch = chars[i]!, code = ch.codePointAt(0)!;
    if (ch === ')' || ch === ']') { depth++; continue; }
    if (ch === '(' || ch === '[') { depth = Math.max(0, depth - 1); continue; }
    if (depth > 0) continue; // a parenthetical is not read before the particle
    if (code >= HANGUL_START && code <= HANGUL_END) return (code - HANGUL_START) % 28;
    if (ch >= '0' && ch <= '9') return DIGIT_FINAL[Number(ch)]!;
    if (/[a-z]/i.test(ch)) return latinFinal(chars.slice(0, i + 1).join(''));
    if (ch === '%' || ch === '°') return 0; // 퍼센트, 도
    // punctuation, quotes, spaces: keep looking left
  }
  return 0;
}

/** `word` followed by the particle form that matches its final sound. */
export function josa(word: string, particle: Particle): string {
  const fc = finalConsonant(word);
  const has = fc !== 0;
  switch (particle) {
    case '을/를': return word + (has ? '을' : '를');
    case '은/는': return word + (has ? '은' : '는');
    case '이/가': return word + (has ? '이' : '가');
    case '과/와': return word + (has ? '과' : '와');
    case '으로/로': return word + (has && fc !== RIEUL ? '으로' : '로');
    case '이에요/예요': return word + (has ? '이에요' : '예요');
  }
}
