/** 13.10: friend challenges. A finished session becomes a link that carries the
 * drill's conditions and the sender's score; opening it offers the same drill.
 * The payload lives in the URL fragment, so it is never sent to the server, and
 * it is plain JSON: every field is validated and personal preferences
 * (sensitivity, crosshair, key bindings, graphics, audio) are never copied. */
import type {Mode,Settings,SessionData,WeaponId} from '../../engine/types';
import type {SimulationOptions} from '../platform/SessionOptions';

export const CHALLENGE_PREFIX='VP-C1.';
/** Longer links break in chat apps; such sessions offer no challenge. */
export const MAX_CHALLENGE_CODE_LENGTH=6000;
const ORIGIN='https://valoprac.trade/';
const MODES:readonly Mode[]=['precision','braking','spray','tracking','free'];
const poison=new Set(['__proto__','prototype','constructor']);

/** Settings that define the drill itself. Everything else stays the player's own. */
export const CHALLENGE_SETTING_KEYS=[
 'movementPhysics','csMovementPreset','combatMode','defenderSkill','defenderAimSpeed','defenderAimAcceleration','defenderStability',
 'defenderFirstShotError','defenderRecoilControl','defenderTactics','peekingTimed','peekScenario','defenderWeapon','defenderReaction',
 'defenderAccuracy','defenderReposition','randomDefenders','practiceMap','drill','botDifficulty','exposureEnabled','exposureLimit',
 'exposureMode','botMovement','targetCount','targetSize','targetSpeed','targetDistance','spawnInterval','eliminationRule',
 'infiniteReserve','autoReload','infiniteMagazine','botRespawn','botRespawnDelay','duration','seed','behavior',
] as const satisfies readonly (keyof Settings)[];
type ChallengeSettingKey=typeof CHALLENGE_SETTING_KEYS[number];
export type ChallengeSettings=Partial<Pick<Settings,ChallengeSettingKey>>;

export interface ChallengeScore {headshotAccuracy:number;eliminations:number;duration:number;}
export interface Challenge {
 mode:Mode;weapon:WeaponId;settings:ChallengeSettings;options?:SimulationOptions;score:ChallengeScore;
}

function fail():never{throw new Error('유효한 도전 링크가 아닙니다.');}
function plain(value:unknown):value is Record<string,unknown>{
 return!!value&&typeof value==='object'&&!Array.isArray(value)&&(Object.getPrototypeOf(value)===Object.prototype||Object.getPrototypeOf(value)===null);
}
function base64url(text:string){
 const bytes=new TextEncoder().encode(text);let binary='';for(const byte of bytes)binary+=String.fromCharCode(byte);
 return btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function fromBase64url(payload:string){
 if(!/^[A-Za-z0-9_-]+$/.test(payload)||payload.length%4===1)fail();
 let binary:string;try{binary=atob(payload.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-payload.length%4)%4));}catch{fail();}
 return new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(binary,c=>c.charCodeAt(0)));
}
/** One decimal place, the precision shown on the results screen. */
function round1(value:number){return Math.round(value*10)/10;}
function finite(value:unknown,min:number,max:number){if(typeof value!=='number'||!Number.isFinite(value)||value<min||value>max)fail();return value;}

/** Only primitive drill settings whose type matches the defaults are kept;
 * sanitizeSettings then applies the usual ranges when the drill starts. */
export function pickChallengeSettings(source:unknown,reference:Settings):ChallengeSettings{
 const picked:Record<string,unknown>={};if(!plain(source))return picked;
 for(const key of CHALLENGE_SETTING_KEYS){const value=source[key];
  if(value===undefined||value===null||typeof value==='object')continue;
  if(typeof value!==typeof reference[key])continue;
  if(typeof value==='number'&&!Number.isFinite(value))continue;
  picked[key]=value;}
 return picked as ChallengeSettings;
}

export function challengeFromSession(session:SessionData):Challenge|null{
 // A link carries the plain mode only, so the targets of a coach drill, a skill test or a weapon task, an adaptive bot, clutch, site and smoke rounds would not reach the friend.
 if(session.runtime==='unreal'||session.sessionOptions?.coach||session.sessionOptions?.skillTest||session.sessionOptions?.listen||session.sessionOptions?.adaptive||
  session.sessionOptions?.weaponTask||session.sessionOptions?.clutch||session.sessionOptions?.site||session.sessionOptions?.smoke||session.sessionOptions?.deathmatch||
  !MODES.includes(session.mode))return null;
 const options=session.sessionOptions&&(session.sessionOptions.exercise||session.sessionOptions.scenario)?session.sessionOptions:undefined;
 return {mode:session.mode,weapon:session.weapon,settings:pickChallengeSettings(session.settings,session.settings),...(options?{options}:{}),
  score:{headshotAccuracy:round1(session.summary.headshotAccuracy),eliminations:session.summary.eliminations,duration:Math.round(session.duration)}};
}

export function encodeChallenge(challenge:Challenge):string{
 return CHALLENGE_PREFIX+base64url(JSON.stringify({v:1,m:challenge.mode,w:challenge.weapon,s:challenge.settings,...(challenge.options?{o:challenge.options}:{}),r:challenge.score}));
}
/** Null when the session cannot be shared as a reasonably short link. */
export function challengeURL(challenge:Challenge,base=ORIGIN):string|null{
 const code=encodeChallenge(challenge);if(code.length>MAX_CHALLENGE_CODE_LENGTH)return null;
 const url=new URL(base);url.search='';url.hash=new URLSearchParams({challenge:code}).toString();return url.toString();
}

/** Structural decode. Session options (scenario/exercise) are checked separately
 * by validateChallengeOptions so this module stays free of the scenario validator. */
export function decodeChallenge(raw:unknown,isWeapon:(id:string)=>boolean,reference:Settings):Challenge{
 if(typeof raw!=='string')fail();const code=raw.trim();
 if(!code.startsWith(CHALLENGE_PREFIX)||code.length>MAX_CHALLENGE_CODE_LENGTH)fail();
 let value:unknown;try{value=JSON.parse(fromBase64url(code.slice(CHALLENGE_PREFIX.length)),(key,item)=>{if(poison.has(key))fail();return item;});}catch{fail();}
 if(!plain(value)||value.v!==1)fail();
 const mode=value.m,weapon=value.w,score=value.r;
 if(typeof mode!=='string'||!MODES.includes(mode as Mode))fail();
 if(typeof weapon!=='string'||!isWeapon(weapon))fail();
 if(!plain(score))fail();
 const challenge:Challenge={mode:mode as Mode,weapon:weapon as WeaponId,settings:pickChallengeSettings(value.s,reference),
  score:{headshotAccuracy:round1(finite(score.headshotAccuracy,0,100)),eliminations:Math.round(finite(score.eliminations,0,100000)),duration:Math.round(finite(score.duration,0,86400))}};
 if(value.o!==undefined){if(!plain(value.o))fail();challenge.options=value.o as SimulationOptions;}
 return challenge;
}

/** Reads the challenge code from a location hash such as "#challenge=VP-C1.…". */
export function challengeCodeFromHash(hash:string):string|null{
 const values=new URLSearchParams(hash.replace(/^#/,'')).getAll('challenge');return values.length===1?values[0]:null;
}

export type ChallengeVerdict='win'|'loss'|'tie'|'different';
/** JSON with sorted keys, so two equal options read the same whatever order they were built in. */
function canonical(value:unknown){
 return JSON.stringify(value??null,(_,item)=>plain(item)?Object.fromEntries(Object.entries(item).sort(([a],[b])=>a<b?-1:1)):item);
}
/** The same task under the same conditions. The seed is left out: it only places the bots, and a later attempt may draw another. */
function sameDrill(session:SessionData,challenge:Challenge){
 const own=challengeFromSession(session);if(!own||own.mode!==challenge.mode)return false;
 if(canonical(own.options)!==canonical(challenge.options))return false;
 return CHALLENGE_SETTING_KEYS.every(key=>key==='seed'||challenge.settings[key]===undefined||own.settings[key]===challenge.settings[key]);
}
/** Same drill and length: more eliminations wins, then headshot accuracy. */
export function compareWithChallenge(session:SessionData,challenge:Challenge):ChallengeVerdict{
 if(!sameDrill(session,challenge)||Math.abs(Math.round(session.duration)-challenge.score.duration)>1)return 'different';
 const mine=session.summary,theirs=challenge.score;
 if(mine.eliminations!==theirs.eliminations)return mine.eliminations>theirs.eliminations?'win':'loss';
 const accuracy=round1(mine.headshotAccuracy);
 if(accuracy!==theirs.headshotAccuracy)return accuracy>theirs.headshotAccuracy?'win':'loss';
 return 'tie';
}
