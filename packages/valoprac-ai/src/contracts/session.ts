import { fromValopracSession, type ValopracSessionLike, type ValopracShotLike } from '../adapters/valoprac.ts';
import type { CoachSession, SummaryLike } from '../coach/types.ts';
import { checkVersion, describe, isNum, isObj, type ContractIssue, type Obj, type ReadResult } from './issues.ts';

/**
 * SessionRecordV1: the part of VALOPRAC's SessionData (src/engine/types.ts) the AI reads.
 * Extra fields are allowed and ignored, so the site can hand over its whole record.
 */
export interface SessionRecordV1 extends ValopracSessionLike {
  contract?: 1;
  /** VALOPRAC's sessionOptions.coach.drill: the drill that launched this session. */
  drillId?: string;
}

/** Whole counts, never negative. */
const COUNTS = ['shots', 'heads', 'bodies', 'limbs', 'misses', 'eliminations', 'earlyShots', 'brakingSamples'] as const;
/** Percentages, 0 to 100, as VALOPRAC stores them. */
const RATES = ['headshotAccuracy', 'hitAccuracy', 'firstShotAccuracy', 'firstShotHeadshot', 'trackingAccuracy'] as const;
/** Seconds or metres, never negative. */
const AMOUNTS = ['averageEliminationTime', 'trackingRms'] as const;
/** Any finite number (a signed delta, a consistency score). */
const NUMBERS = ['averageThresholdDelta', 'brakingConsistency'] as const;

function readSummary(raw: Obj, issues: ContractIssue[]): SummaryLike {
  const out: SummaryLike = {};
  const bad = (key: string, problem: ContractIssue['problem'], detail: string) => issues.push({ path: `summary.${key}`, problem, detail });
  for (const k of COUNTS) {
    const v = raw[k];
    if (v === undefined) continue;
    if (!isNum(v)) bad(k, 'type', `expected a number, found ${describe(v)}`);
    else if (!Number.isInteger(v) || v < 0) bad(k, 'range', `expected a whole count, found ${v}`);
    else out[k] = v;
  }
  for (const k of RATES) {
    const v = raw[k];
    if (v === undefined) continue;
    if (!isNum(v)) bad(k, 'type', `expected a number, found ${describe(v)}`);
    else if (v < 0 || v > 100) bad(k, 'range', `expected a percentage 0-100, found ${v}`);
    else out[k] = v;
  }
  for (const k of AMOUNTS) {
    const v = raw[k];
    if (v === undefined) continue;
    if (!isNum(v)) bad(k, 'type', `expected a number, found ${describe(v)}`);
    else if (v < 0) bad(k, 'range', `expected 0 or more, found ${v}`);
    else out[k] = v;
  }
  for (const k of NUMBERS) {
    const v = raw[k];
    if (v === undefined) continue;
    if (!isNum(v)) bad(k, 'type', `expected a number, found ${describe(v)}`);
    else out[k] = v;
  }
  if (raw.spray !== undefined) {
    if (!isObj(raw.spray)) bad('spray', 'type', `expected an object, found ${describe(raw.spray)}`);
    else {
      const s = raw.spray, spray: NonNullable<SummaryLike['spray']> = {};
      if (s.count !== undefined) { if (isNum(s.count) && Number.isInteger(s.count) && s.count >= 0) spray.count = s.count; else bad('spray.count', 'range', `expected a whole count, found ${describe(s.count)}`); }
      if (s.meanRadius !== undefined) { if (isNum(s.meanRadius) && s.meanRadius >= 0) spray.meanRadius = s.meanRadius; else bad('spray.meanRadius', 'range', `expected 0 or more, found ${describe(s.meanRadius)}`); }
      if (s.consistency !== undefined) { if (s.consistency === null || isNum(s.consistency)) spray.consistency = s.consistency; else bad('spray.consistency', 'type', `expected a number or null, found ${describe(s.consistency)}`); }
      out.spray = spray;
    }
  }
  if (raw.reactionTimes !== undefined) {
    if (!Array.isArray(raw.reactionTimes)) bad('reactionTimes', 'type', `expected a list, found ${describe(raw.reactionTimes)}`);
    else {
      const kept = raw.reactionTimes.filter((v): v is number => isNum(v) && v >= 0);
      if (kept.length < raw.reactionTimes.length) bad('reactionTimes', 'range', `${raw.reactionTimes.length - kept.length} of ${raw.reactionTimes.length} times were not a number of seconds`);
      out.reactionTimes = kept;
    }
  }
  // Parts larger than the whole: the coach would read a rate over 100%, so the part goes.
  for (const k of ['heads', 'bodies', 'limbs', 'misses'] as const)
    if (out[k] !== undefined && out.shots !== undefined && out[k]! > out.shots) { bad(k, 'mismatch', `${out[k]} is more than ${out.shots} shots`); delete out[k]; }
  if (out.earlyShots !== undefined && out.brakingSamples !== undefined && out.earlyShots > out.brakingSamples) {
    bad('earlyShots', 'mismatch', `${out.earlyShots} is more than ${out.brakingSamples} braking samples`);
    delete out.earlyShots;
  }
  return out;
}

function readShots(raw: unknown, issues: ContractIssue[]): ValopracShotLike[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) { issues.push({ path: 'shots', problem: 'type', detail: `expected a list, found ${describe(raw)}` }); return undefined; }
  const kept: ValopracShotLike[] = [];
  let first = -1, dropped = 0;
  raw.forEach((s, i) => {
    if (isObj(s) && typeof s.firstShot === 'boolean' && typeof s.hit === 'string') kept.push(s as unknown as ValopracShotLike);
    else { dropped++; if (first < 0) first = i; }
  });
  if (dropped) issues.push({ path: `shots[${first}]`, problem: 'type', detail: `${dropped} of ${raw.length} shots lack firstShot or hit` });
  return kept;
}

/**
 * Checks one VALOPRAC session record against contract 1. `value` is null only when the record has no
 * usable id, time, mode, weapon, duration or summary, or says it is a contract this reader does not know.
 */
export function readSession(raw: unknown): ReadResult<SessionRecordV1> {
  const issues: ContractIssue[] = [];
  if (!isObj(raw)) return { value: null, issues: [{ path: '', problem: 'type', detail: `expected a session object, found ${describe(raw)}` }] };
  if (!checkVersion(raw, issues)) return { value: null, issues };
  const need = (key: string, ok: boolean, expected: string) => {
    if (ok) return true;
    issues.push({ path: key, problem: raw[key] === undefined ? 'missing' : 'type', detail: raw[key] === undefined ? `${key} is required` : `expected ${expected}, found ${describe(raw[key])}` });
    return false;
  };
  const okId = need('id', typeof raw.id === 'string' && raw.id.length > 0, 'a non-empty string');
  const okAt = need('createdAt', isNum(raw.createdAt) && raw.createdAt > 0, 'epoch milliseconds');
  const okMode = need('mode', typeof raw.mode === 'string' && raw.mode.length > 0, 'a mode name');
  const okWeapon = need('weapon', typeof raw.weapon === 'string' && raw.weapon.length > 0, 'a weapon id');
  const okDuration = need('duration', isNum(raw.duration) && raw.duration >= 0, 'seconds');
  const okSummary = need('summary', isObj(raw.summary), 'an object');
  if (!(okId && okAt && okMode && okWeapon && okDuration && okSummary)) return { value: null, issues };

  const record: SessionRecordV1 = {
    id: raw.id as string, createdAt: raw.createdAt as number, mode: raw.mode as string, weapon: raw.weapon as string,
    duration: raw.duration as number, summary: readSummary(raw.summary as Obj, issues),
  };
  if (raw.contract === 1) record.contract = 1;
  const shots = readShots(raw.shots, issues);
  if (shots) record.shots = shots;
  if (raw.settings !== undefined) {
    const sens = isObj(raw.settings) ? raw.settings.sensitivity : undefined;
    if (!isObj(raw.settings)) issues.push({ path: 'settings', problem: 'type', detail: `expected an object, found ${describe(raw.settings)}` });
    else if (sens !== undefined && !(isNum(sens) && sens > 0)) issues.push({ path: 'settings.sensitivity', problem: 'range', detail: `expected a positive number, found ${describe(sens)}` });
    else if (sens !== undefined) record.settings = { sensitivity: sens };
  }
  const drill = isObj(raw.sessionOptions) && isObj(raw.sessionOptions.coach) ? raw.sessionOptions.coach.drill : undefined;
  if (drill !== undefined) {
    if (typeof drill === 'string' && drill.length > 0) record.drillId = drill;
    else issues.push({ path: 'sessionOptions.coach.drill', problem: 'type', detail: `expected a drill id, found ${describe(drill)}` });
  }
  return { value: record, issues };
}

/** readSession, then the coach's view of it (fromValopracSession) with the drill the record names. */
export function readCoachSession(raw: unknown, tags: string[] = []): ReadResult<CoachSession> {
  const { value, issues } = readSession(raw);
  return { value: value ? fromValopracSession(value, tags, value.drillId) : null, issues };
}
