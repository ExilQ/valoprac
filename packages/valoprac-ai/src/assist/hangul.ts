/**
 * Hangul algorithms for forgiving search and input:
 * - keystroke form: any Hangul text → the 2-beolsik (두벌식) keys that type it,
 *   so typos are measured in keystrokes and text typed with the wrong
 *   keyboard layout ("gpemtat") matches what was meant ("헤드샷").
 * - wrong-layout repair: latin keys → composed Hangul with the standard
 *   2-beolsik automaton.
 * - initial consonants (초성) for "ㅎㄷㅅ"-style search.
 */

const S_BASE = 0xac00, S_LAST = 0xd7a3;
export const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
export const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
export const JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

/** 2-beolsik layout: key → compatibility jamo. Upper case is Shift. */
const KEY_TO_JAMO: Record<string, string> = {
  q: 'ㅂ', w: 'ㅈ', e: 'ㄷ', r: 'ㄱ', t: 'ㅅ', y: 'ㅛ', u: 'ㅕ', i: 'ㅑ', o: 'ㅐ', p: 'ㅔ',
  a: 'ㅁ', s: 'ㄴ', d: 'ㅇ', f: 'ㄹ', g: 'ㅎ', h: 'ㅗ', j: 'ㅓ', k: 'ㅏ', l: 'ㅣ',
  z: 'ㅋ', x: 'ㅌ', c: 'ㅊ', v: 'ㅍ', b: 'ㅠ', n: 'ㅜ', m: 'ㅡ',
  Q: 'ㅃ', W: 'ㅉ', E: 'ㄸ', R: 'ㄲ', T: 'ㅆ', O: 'ㅒ', P: 'ㅖ',
};
const JAMO_TO_KEY: Record<string, string> = Object.fromEntries(Object.entries(KEY_TO_JAMO).map(([k, j]) => [j, k]));

/** Compound vowels and final clusters, as the two jamo typed for them. */
const VOWEL_PAIRS: Record<string, string> = { ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ' };
const FINAL_PAIRS: Record<string, string> = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const COMBINE_VOWEL: Record<string, string> = Object.fromEntries(Object.entries(VOWEL_PAIRS).map(([c, p]) => [p, c]));
const COMBINE_FINAL: Record<string, string> = Object.fromEntries(Object.entries(FINAL_PAIRS).map(([c, p]) => [p, c]));

const isSyllable = (code: number) => code >= S_BASE && code <= S_LAST;
const isVowelJamo = (j: string) => JUNG.includes(j);
export const isHangul = (ch: string) => isSyllable(ch.codePointAt(0)!) || /[ㄱ-ㆎ]/.test(ch);

/** Split a syllable into its jamo (compound parts kept whole). */
export function decompose(ch: string): string[] {
  const code = ch.codePointAt(0)!;
  if (!isSyllable(code)) return [ch];
  const i = code - S_BASE;
  const out = [CHO[Math.floor(i / 588)]!, JUNG[Math.floor((i % 588) / 28)]!];
  const t = JONG[i % 28]!;
  if (t) out.push(t);
  return out;
}

/** "헤드샷 정밀도" → "ㅎㄷㅅ ㅈㅁㄷ". Non-Hangul characters pass through. */
export function initials(text: string): string {
  return [...text].map((ch) => (isSyllable(ch.codePointAt(0)!) ? decompose(ch)[0]! : ch)).join('');
}

/** True when the text is only initial consonants (and spaces), e.g. "ㅎㄷㅅ". */
export const isInitialsQuery = (text: string) => /^[ㄱ-ㅎ\s]+$/.test(text) && /[ㄱ-ㅎ]/.test(text);

/**
 * Keys pressed on a 2-beolsik keyboard to type `text`, lower-cased: Shift is
 * dropped, so ㅆ/ㅅ or ㅒ/ㅐ differ by nothing (a common typo) and a query
 * typed in the wrong layout lands in the same space as the Hangul it meant.
 */
export function toKeystrokes(text: string): string {
  let out = '';
  for (const ch of text) {
    const parts = isSyllable(ch.codePointAt(0)!) ? decompose(ch) : [ch];
    for (const p of parts) {
      const pair = VOWEL_PAIRS[p] ?? FINAL_PAIRS[p];
      for (const j of pair ?? p) out += JAMO_TO_KEY[j] ?? j;
    }
  }
  return out.toLowerCase();
}

/**
 * 2-beolsik automaton: keys (as typed with the layout set to English) →
 * Hangul. Keys that are not on the layout (digits, spaces, symbols) end the
 * current syllable and pass through.
 */
export function keysToHangul(keys: string): string {
  let out = '';
  let cho = '', jung = '', jong = '';
  const flush = () => {
    if (cho && jung) out += String.fromCharCode(S_BASE + (CHO.indexOf(cho) * 21 + JUNG.indexOf(jung)) * 28 + JONG.indexOf(jong));
    else out += cho + jung + jong;
    cho = jung = jong = '';
  };
  for (const key of keys) {
    // Shift only matters for keys with a shifted jamo; otherwise read the lower case key.
    const jamo = KEY_TO_JAMO[key] ?? KEY_TO_JAMO[key.toLowerCase()];
    if (!jamo) { flush(); out += key; continue; }
    if (isVowelJamo(jamo)) {
      if (jong) {
        // The final consonant (or the cluster's second half) moves to the next syllable.
        const pair = FINAL_PAIRS[jong];
        const moved = pair ? pair[1]! : jong;
        jong = pair ? pair[0]! : '';
        flush();
        cho = moved; jung = jamo;
      } else if (jung) {
        const combined = COMBINE_VOWEL[jung + jamo];
        if (combined) jung = combined;
        else { flush(); jung = jamo; }
      } else jung = jamo;
    } else if (cho && jung && !jong) {
      if (JONG.includes(jamo)) jong = jamo;
      else { flush(); cho = jamo; } // ㄸ ㅃ ㅉ cannot close a syllable
    } else if (cho && jung && jong) {
      const combined = COMBINE_FINAL[jong + jamo];
      if (combined) jong = combined;
      else { flush(); cho = jamo; }
    } else { flush(); cho = jamo; }
  }
  flush();
  return out;
}

/**
 * If `text` looks like Korean typed with the English layout, the Hangul that
 * was meant; otherwise null. It must contain no Hangul, have at least three
 * letters, and convert into at least two syllables with few loose jamo.
 * Short English terms can still convert ("fps" → "렌"), so callers should
 * prefer the repair only when it actually finds something better.
 */
export function repairLayout(text: string): string | null {
  if ([...text].some(isHangul)) return null;
  const letters = text.match(/[a-z]/gi)?.length ?? 0;
  if (letters < 3) return null;
  const converted = keysToHangul(text);
  const syllables = [...converted].filter((ch) => isSyllable(ch.codePointAt(0)!)).length;
  const loose = [...converted].filter((ch) => /[ㄱ-ㆎ]/.test(ch)).length;
  return syllables >= 2 && loose <= syllables / 3 ? converted : null;
}
