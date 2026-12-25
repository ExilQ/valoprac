import type {Settings} from '../../engine/types';
import type {AdaptiveTraining} from '../adaptive/adaptive';
import type {SquadRound,SquadRules} from '../squad/SquadRounds';

/** 13.45 clutch rounds: alone against two to four bots that come looking (docs/CLUTCH_ROUNDS.md). */
export const CLUTCH_TITLE='클러치 훈련';
export const CLUTCH_BOTS=[2,3,4] as const;
export type ClutchBots=(typeof CLUTCH_BOTS)[number];
export const isClutchBots=(v:unknown):v is ClutchBots=>CLUTCH_BOTS.includes(v as ClutchBots);
export const CLUTCH_RULES:SquadRules={rounds:10,limit:90,pause:2};
export interface ClutchOptions {readonly version:1;readonly bots:ClutchBots;}
export interface ClutchRecord {version:1;map:string;bots:ClutchBots;rounds:SquadRound[];}
/** A win against four says something else than one against two, so each keeps its own automatic difficulty. */
export const clutchTraining=(bots:ClutchBots):AdaptiveTraining=>`clutch${bots}`;
/** What a clutch session needs of the settings. Borrowed: the player's own come back afterwards. */
export const clutchSettings=(map:Settings['practiceMap']):Partial<Settings>=>({practiceMap:map,drill:'none',combatMode:'gunfight',eliminationRule:'damage',exposureEnabled:false,analysisWall:false,
  targetSize:1,targetSpeed:1,behavior:'stationary'});
