/** The saved outcome of a real-time 1:1. Apart from opponent.ts, because the menus read it and must not load the 3D engine. */
import type {EndReason} from './link';
import type {Role} from './protocol';
import type {MatchSetup} from './rules';

export type VersusOutcome='win'|'loss'|'void';
export interface VersusReport {role:Role;wins:number;losses:number;firstTo:number;complete:boolean;
  /** Protocol 2 and later. A match that stopped early is void: neither won nor lost. */
  outcome?:VersusOutcome;
  /** Why it is void: this player ended it, the other did, or a connection broke. */
  reason?:'quit'|EndReason;
  setup?:MatchSetup;}
/** How a match ended, also for results saved before `outcome` existed. */
export function versusOutcome(r:VersusReport):VersusOutcome{
  return r.outcome??(r.wins>=r.firstTo?'win':r.losses>=r.firstTo?'loss':'void');
}
