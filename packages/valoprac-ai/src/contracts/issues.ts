/**
 * Contract 1: what VALOPRAC hands the AI, checked when it is read. A reader never throws on a
 * record: it keeps what is well formed and says what it left out and why, so a field the site
 * renames shows up as an issue instead of a silent blank in the coach.
 */
export const CONTRACT_VERSION = 1 as const;

export type IssueProblem =
  /** A field the contract needs is absent. */
  | 'missing'
  /** A field holds the wrong kind of value. */
  | 'type'
  /** A number is outside what it can be (a negative count, a rate over 100). */
  | 'range'
  /** Two fields disagree (more head hits than shots). */
  | 'mismatch'
  /** The record says it is a contract this reader does not know. */
  | 'version';

export interface ContractIssue {
  /** Dotted path of the field, `summary.heads`, `shots[3]`. */
  path: string;
  problem: IssueProblem;
  /** What was found, in plain words. */
  detail: string;
}

export interface ReadResult<T> {
  /** Null when a field the record cannot do without is unusable. */
  value: T | null;
  /** Everything left out or refused, in reading order. Empty for a clean record. */
  issues: ContractIssue[];
}

export type Obj = Record<string, unknown>;
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
export const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const describe = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v === 'number' && !Number.isFinite(v) ? String(v) : typeof v);

/** Reads the `contract` field: absent means a record from before contracts, read as 1. */
export function checkVersion(raw: Obj, issues: ContractIssue[]): boolean {
  if (raw.contract === undefined || raw.contract === CONTRACT_VERSION) return true;
  issues.push({ path: 'contract', problem: 'version', detail: `contract ${String(raw.contract)} is not known to this reader (${CONTRACT_VERSION})` });
  return false;
}
