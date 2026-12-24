import { isImperative } from '../assist/words.ts';

/** Verbs that say how, not what: "표적 8개 놓고", "팬텀 들고", "각 잡고 기다리는" are one request with what follows. */
const MANNER = /(놓|들|잡|두|쓰|끼|말|있|없|앉|서|숨|나오|최|라|다|창|광|참|보|타|싶|재|신|경)고$/;
/** Between two requests. Each may be wrong (they are only places to try). */
const JOINTS: readonly [RegExp, boolean][] = [
  // [pattern, soft]: a soft joint also joins two names for one question, so it only splits things to do.
  [/\s+(?:그리고|그\s*다음(?:에는|에|은)?|그런\s*다음에?|그러고\s*나서|한?\s*다음에?|하고\s*나서|한?\s*후에?|한?\s*뒤에)\s+/g, false],
  [/(?<=[가-힣]+)고\s+(?:나서\s+)?(?!싶|있|나서|나면)/g, false],
  [/\s*[;\n!]\s*|(?<=[^\d\s])\.\s+|,\s*/g, false],
  [/(?<=줘|주세요|하자|할래|할게|해요|줄래)\s+/g, false],
  // "볼륨 20 감도 0.3으로": a value, then the next name and value
  [/(?<=\d\s*%?)\s+(?=[가-힣]{2,}\S*\s+\d)/g, true],
  [/(?<=[가-힣\d])(?:이랑|랑|와|과)\s+/g, true],
];
const MAX_JOINTS = 6;

export interface Piece { text: string; /** Joined to a neighbour by a soft joint. */ soft: boolean }

/** What closes a request: "둘 다 올려줘", "바꿔", "하자". Pieces before it borrow it. */
const TAIL = /((?:둘\s*다|모두|전부|다|조금|살짝|좀|많이)\s*)*(\S*(?:줘|주세요|하자|할래|할게|해|부탁해|가자|바꿔|시작|꺼|켜|올려|내려|줄여|높여|낮춰|늘려))[.!~\s]*$/;

/**
 * Every way to cut a message at its joints, as pieces between any two of
 * them. The caller reads each piece and keeps the cut that makes most sense.
 */
export function pieces(message: string): { at: number; piece(from: number, to: number): Piece; whole: number } | null {
  const cuts: { start: number; end: number; soft: boolean; verb: boolean }[] = [];
  for (const [pattern, soft] of JOINTS)
    for (const m of message.matchAll(pattern)) {
      const start = m.index, end = start + m[0].length;
      if (!message.slice(0, start).trim() || !message.slice(end).trim()) continue;
      const verb = m[0].startsWith('고');
      if (verb && MANNER.test(message.slice(0, start + 1))) continue;
      if (cuts.some((c) => start < c.end && end > c.start)) continue;
      // "알려주고" has its own verb; "2분 하고" only has the one still to come.
      cuts.push({ start, end, soft, verb: verb && !/(^|\s)하$/.test(message.slice(0, start)) });
    }
  if (!cuts.length || cuts.length > MAX_JOINTS) return null;
  cuts.sort((a, b) => a.start - b.start);
  const tail = TAIL.exec(message)?.[0]?.trim() ?? '';
  return {
    at: cuts.length,
    whole: cuts.length + 1,
    piece: (from, to) => {
      const start = from === 0 ? 0 : cuts[from - 1]!.end, end = to === cuts.length + 1 ? message.length : cuts[to - 1]!.start;
      const text = message.slice(start, end).trim(), borrows = to <= cuts.length && !cuts[to - 1]!.verb && tail !== '' && !isImperative(text);
      return { text: borrows ? `${text} ${tail}` : text, soft: (from > 0 && cuts[from - 1]!.soft) || (to <= cuts.length && cuts[to - 1]!.soft) };
    },
  };
}
