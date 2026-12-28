import { OPPONENT_ENGINES, cleanDuelDetail, type DuelDetail, type DuelOutcome, type OpponentEngine } from '../coach/duels.ts';
import { checkVersion, describe, isNum, isObj, type ContractIssue, type ReadResult } from './issues.ts';

/**
 * FightV1: one round against a bot, as the host reports it. `opponent` says which bot it was,
 * so a difficulty from the site's own defender is never read as one of this package's bots.
 */
export interface FightV1 {
  contract?: 1;
  outcome: DuelOutcome;
  opponent: {
    engine: OpponentEngine;
    /** The host's own name for the bot's level (VALOPRAC: beginner, normal, advanced, expert). */
    skill?: string;
    /** That level on the 0-1 scale the host uses for difficulty. */
    difficulty?: number;
  };
  /** What happened in the round; every field is optional. */
  detail?: DuelDetail;
}

const DETAIL_KEYS: readonly (keyof DuelDetail)[] = ['playerFirstShotAt', 'botFirstShotAt', 'firstShot', 'playerShots', 'playerHits', 'playerHeadHits', 'shotSpeeds', 'accurateSpeed', 'movingShots'];

/** Checks one fight against contract 1. `value` is null without a known outcome and opponent engine. */
export function readFight(raw: unknown): ReadResult<FightV1> {
  const issues: ContractIssue[] = [];
  if (!isObj(raw)) return { value: null, issues: [{ path: '', problem: 'type', detail: `expected a fight object, found ${describe(raw)}` }] };
  if (!checkVersion(raw, issues)) return { value: null, issues };
  const outcome = raw.outcome;
  if (outcome !== 'win' && outcome !== 'loss' && outcome !== 'draw')
    issues.push({ path: 'outcome', problem: outcome === undefined ? 'missing' : 'type', detail: `expected win, loss or draw, found ${describe(outcome)}` });
  const opp = raw.opponent;
  const engine = isObj(opp) ? opp.engine : undefined;
  if (!OPPONENT_ENGINES.includes(engine as OpponentEngine))
    issues.push({ path: 'opponent.engine', problem: engine === undefined ? 'missing' : 'type', detail: `expected ${OPPONENT_ENGINES.join(' or ')}, found ${describe(engine)}` });
  if (issues.length) return { value: null, issues };

  const o = opp as Record<string, unknown>;
  const fight: FightV1 = { outcome: outcome as DuelOutcome, opponent: { engine: engine as OpponentEngine } };
  if (raw.contract === 1) fight.contract = 1;
  if (o.skill !== undefined) {
    if (typeof o.skill === 'string' && o.skill.length > 0) fight.opponent.skill = o.skill;
    else issues.push({ path: 'opponent.skill', problem: 'type', detail: `expected a level name, found ${describe(o.skill)}` });
  }
  if (o.difficulty !== undefined) {
    if (isNum(o.difficulty) && o.difficulty >= 0 && o.difficulty <= 1) fight.opponent.difficulty = o.difficulty;
    else issues.push({ path: 'opponent.difficulty', problem: 'range', detail: `expected 0-1, found ${describe(o.difficulty)}` });
  }
  if (raw.detail !== undefined) {
    if (!isObj(raw.detail)) issues.push({ path: 'detail', problem: 'type', detail: `expected an object, found ${describe(raw.detail)}` });
    else {
      const given = raw.detail as DuelDetail, clean = cleanDuelDetail(given);
      for (const k of DETAIL_KEYS) {
        if (given[k] === undefined) continue;
        if (clean[k] === undefined) issues.push({ path: `detail.${k}`, problem: k === 'movingShots' && isNum(given[k]) ? 'mismatch' : 'range', detail: `${JSON.stringify(given[k])} is not usable` });
        else if (k === 'shotSpeeds' && clean.shotSpeeds!.length < (given.shotSpeeds as readonly unknown[]).length)
          issues.push({ path: 'detail.shotSpeeds', problem: 'range', detail: `kept ${clean.shotSpeeds!.length} of ${(given.shotSpeeds as readonly unknown[]).length} speeds` });
      }
      fight.detail = clean;
    }
  }
  return { value: fight, issues };
}
