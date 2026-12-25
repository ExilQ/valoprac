import {ALL_WEAPONS} from '../../config/weapons';
import {sanitizeSettings} from '../../config/settings';
import type {SessionData} from '../../engine/types';
import {summaryOnly} from '../../storage/history';
import {MODES} from '../../training/modes/modes';

/** 13.32: training results as they are kept in the account. One file per browser and ten-day period, so two browsers
 * never write the same file, and finishing a session sends only the current period again. */
export const periodOf=(at:number)=>{const d=new Date(at),third='abc'[Math.min(2,Math.floor((d.getUTCDate()-1)/10))];
 return`${d.getUTCFullYear()}${String(d.getUTCMonth()+1).padStart(2,'0')}${third}`;};
export const historyFile=(device:string,period:string)=>`history-${device}-${period}`;
const finite=(n:unknown)=>typeof n==='number'&&Number.isFinite(n);
const COUNTS=['shots','heads','bodies','limbs','misses','eliminations','headshotAccuracy','firstShotAccuracy','firstShotHeadshot','missRate','averageEliminationTime'] as const;
function readSession(raw:unknown):SessionData|null{
 const s=raw as SessionData|null;
 if(!s||typeof s!=='object'||typeof s.id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(s.id)||!finite(s.createdAt)||!finite(s.duration))return null;
 if(!Object.hasOwn(MODES,s.mode)||!Object.hasOwn(ALL_WEAPONS,s.weapon)||!s.settings||typeof s.settings!=='object'||!s.summary||!s.tracking)return null;
 if(!COUNTS.every(key=>finite(s.summary[key]))||!Array.isArray(s.summary.reactionTimes)||!s.summary.spray||!s.summary.neutral||!s.summary.opposite)return null;
 return summaryOnly({...s,settings:sanitizeSettings(s.settings)});
}
export function writeSessions(sessions:readonly SessionData[]){
 return JSON.stringify({schema:1,app:'VALOPRAC',kind:'history',sessions:sessions.map(summaryOnly)});
}
/** Sessions this version cannot show are skipped, not an error: a newer version may have written them. */
export function readSessions(text:string):SessionData[]{
 let value:{schema?:unknown;kind?:unknown;sessions?:unknown}|null=null;try{value=JSON.parse(text);}catch{return[];}
 if(value?.schema!==1||value.kind!=='history'||!Array.isArray(value.sessions))return[];
 return value.sessions.map(readSession).filter((s):s is SessionData=>!!s);
}
