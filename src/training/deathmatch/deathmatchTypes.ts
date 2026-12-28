import type {Settings} from '../../engine/types';
import type {AdaptiveTraining} from '../adaptive/adaptive';
import {clutchSettings} from '../clutch/clutchTypes';
import type {SquadRound} from '../squad/SquadRounds';

/** Deathmatch against bots that keep coming back (docs/DEATHMATCH.md). */
export const DEATHMATCH_TITLE='데스매치';
export const DEATHMATCH_BOTS=[3,4,5] as const;
export const DEATHMATCH_MINUTES=[3,5] as const;
export type DeathmatchBots=(typeof DEATHMATCH_BOTS)[number];
export type DeathmatchMinutes=(typeof DEATHMATCH_MINUTES)[number];
export const isDeathmatchBots=(v:unknown):v is DeathmatchBots=>DEATHMATCH_BOTS.includes(v as DeathmatchBots);
export const isDeathmatchMinutes=(v:unknown):v is DeathmatchMinutes=>DEATHMATCH_MINUTES.includes(v as DeathmatchMinutes);
/** Seconds until the player, and until a bot, is back. */
export const PLAYER_BACK=2,BOT_BACK=3;
/** A bot that comes back is told where the player was, up to this many metres off. */
export const HINT_SPREAD=10;
/** Health after a kill. */
export const KILL_HEALTH=150;
export interface DeathmatchOptions {readonly version:1;readonly bots:DeathmatchBots;readonly minutes:DeathmatchMinutes;}
/** Every round is one life; its downs are the kills of that life. */
export interface DeathmatchRecord {version:1;map:string;bots:DeathmatchBots;minutes:DeathmatchMinutes;kills:number;deaths:number;/** Most kills in one life. */streak:number;rounds:SquadRound[];}
export const deathmatchTraining=(bots:DeathmatchBots):AdaptiveTraining=>`deathmatch${bots}`;
/** What a deathmatch needs of the settings. Borrowed: the player's own come back afterwards. */
export const deathmatchSettings=(map:Settings['practiceMap']):Partial<Settings>=>({...clutchSettings(map),infiniteReserve:true});
