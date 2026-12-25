import {storeAimKey} from '../../config/aimKey';
import {storeArenaTone,type ArenaTone} from '../../config/arenaTone';
import {CROSSHAIR_PROFILE_KEY,MAX_CROSSHAIR_PROFILES} from '../../config/crosshairCodes';
import {storeEnemyHighlight,type EnemyHighlight} from '../../config/enemyHighlight';
import {FLASH_VIEW_KEY,isFlashView,storeFlashView} from '../../config/flashView';
import {storeInspectKey} from '../../config/inspectKey';
import {storeUseKey} from '../../config/useKey';
import {CURRENT_SETTINGS_REVISION,DEFAULT_SETTINGS,loadSettings,sanitizeSettings,SETTINGS_KEY,upgradeEliminationRule} from '../../config/settings';
import {equipKnifeSkin} from '../../config/weaponFinishes';
import {CALIBRATION_PROFILE_LIMIT,CALIBRATION_PROFILES_KEY} from '../../aim/precision/profiles';
import type {KnifeSkinId,Settings} from '../../engine/types';
import {DAILY_STORAGE_KEY} from '../../training/daily/daily';
import {joinSkillTests,parseSkillTest,SKILL_TEST_STORAGE_KEY} from '../../training/skillTest/skillTest';
import {useSkillTest} from '../../training/skillTest/useSkillTest';
import {joinTaskRecords,parseTaskRecords,WEAPON_TASKS_STORAGE_KEY,writeTaskRecords} from '../../training/weaponTasks/records';
import {useWeaponTasks} from '../../training/weaponTasks/useWeaponTasks';
import {WEEKLY_SEEN_KEY} from '../../training/weekly/week';
import {mergeProblems,PROBLEMS_STORAGE_KEY,useProblems} from '../../training/coach/problems/useProblems';
import {ADAPTIVE_STORAGE_KEY,adaptiveText,mergeAdaptive,parseAdaptive,useAdaptive} from '../../training/adaptive/useAdaptive';
import {useDaily} from '../../training/daily/useDaily';
import {useWelcome,WELCOME_KEY} from '../welcome';
import {isThemePreference,setThemePreference} from '../../ui/theme/theme';
import {preferencesArrived} from '../../ui/useStored';

/**
 * 13.32: the player's preferences as a flat list of named values, for the account and for the settings file.
 * `settings/<field>` is one field of the settings profile; `store/<key>` is a preference with a storage key of its own.
 * Each value merges by itself, so a sensitivity changed here and a crosshair changed elsewhere both survive.
 */
export type Entries=Record<string,unknown>;
export interface SettingsDocument {schema:1;app:'VALOPRAC';kind:'settings';revision:number;entries:Entries;}

/** Fields that belong to one computer (its GPU and screen), or to the training being set up, not to the player. */
export const LOCAL_FIELDS:ReadonlySet<keyof Settings>=new Set<keyof Settings>([
 'gameplayRevision','graphicsPreset','shadowQuality','textureQuality','postProcessing','ambientOcclusion','effectsQuality','premiumTheme','autoGraphics',
 'renderScale','antialias','frameLimit','dynamicResolution','framePacing','aspectRatio','aspectFit',
 'engineProfiler','inputDiagnostics','physicsDiagnostics','botDiagnostics','penetrationDiagnostics',
 'practiceMap','drill','duration','seed','targetCount','targetSize','targetSpeed','targetDistance','spawnInterval','behavior','analysisWall','peekingTimed','peekScenario',
]);
export const SYNCED_FIELDS=(Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]).filter(field=>!LOCAL_FIELDS.has(field));

type Merge=(mine:string,theirs:string)=>string;
interface Preference {key:string;limit:number;apply?:(raw:string)=>void;/** Combines two versions that both changed; without it, this browser's wins. */merge?:Merge;}
const parsed=(raw:string):unknown=>{try{return JSON.parse(raw);}catch{return null;}};
const rows=(value:unknown)=>(Array.isArray(value)?value:[]).filter((r):r is Record<string,unknown>=>!!r&&typeof r==='object');
const union=(mine:Record<string,unknown>[],theirs:Record<string,unknown>[],id:string,limit:number)=>{
 const held=new Set(mine.map(r=>r[id]));return[...mine,...theirs.filter(r=>!held.has(r[id]))].slice(0,limit);};
const listMerge=(id:string,limit:number):Merge=>(mine,theirs)=>JSON.stringify(union(rows(parsed(mine)),rows(parsed(theirs)),id,limit));
/** Personal bests: the higher score of each task. */
const bestScores:Merge=(mine,theirs)=>{
 const best=new Map<unknown,Record<string,unknown>>();
 for(const row of [...rows(parsed(mine)),...rows(parsed(theirs))]){const held=best.get(row.key);if(!held||Number(row.score)>Number(held.score))best.set(row.key,row);}
 const list=[...best.values()].sort((a,b)=>Number(b.recordedAt)-Number(a.recordedAt)).slice(0,64);
 while(list.length>1&&JSON.stringify(list).length>64000)list.pop();
 return JSON.stringify(list);
};
const calibrationMerge:Merge=(mine,theirs)=>{
 const a=parsed(mine) as {profiles?:unknown;selectedId?:unknown}|null,b=parsed(theirs) as {profiles?:unknown}|null;
 return JSON.stringify({schema:1,profiles:union(rows(a?.profiles),rows(b?.profiles),'id',CALIBRATION_PROFILE_LIMIT),selectedId:a?.selectedId??null});
};
/** The coach that has seen more sessions knows the player better; two memories cannot be added up. */
const coachMerge:Merge=(mine,theirs)=>{
 const seen=(raw:string)=>{const value=parsed(raw) as {sessions?:unknown}|null;return Array.isArray(value?.sessions)?value.sessions.length:0;};
 return seen(theirs)>seen(mine)?theirs:mine;
};
/** Today's training: every finished day counts, and of two routines for one day the one further along goes on. */
const dailyMerge:Merge=(mine,theirs)=>{
 type Daily={days?:unknown;run?:{day?:unknown;steps?:unknown}|null};
 const a=parsed(mine) as Daily|null,b=parsed(theirs) as Daily|null;if(!a||!b)return a?mine:theirs;
 const days=[a.days,b.days].flatMap(d=>Array.isArray(d)?d:[]).filter(d=>typeof d==='string');
 const done=(d:Daily)=>rows(d.run?.steps).filter(step=>step.done===true).length,dayOf=(d:Daily)=>String(d.run?.day??'');
 const run=dayOf(a)===dayOf(b)?done(b)>done(a)?b.run:a.run:dayOf(b)>dayOf(a)?b.run:a.run;
 return JSON.stringify({...a,run:run??null,days:[...new Set(days)].sort()});
};
const problemMerge:Merge=(mine,theirs)=>JSON.stringify(mergeProblems(parsed(mine),parsed(theirs)));
export const PREFERENCES:readonly Preference[]=[
 {key:'valoprac-aim-key-v1',limit:16,apply:storeAimKey},
 {key:'valoprac-inspect-key-v1',limit:16,apply:storeInspectKey},
 {key:'valoprac-use-key-v1',limit:16,apply:storeUseKey},
 {key:'valoprac-enemy-highlight-v1',limit:16,apply:raw=>storeEnemyHighlight(raw as EnemyHighlight)},
 {key:'valoprac-arena-tone-v1',limit:16,apply:raw=>{storeArenaTone(raw as ArenaTone);}},
 {key:'valoprac-arena-patterns-v1',limit:500},
 {key:'valoprac-weapon-finishes-v1',limit:512},
 {key:'valoprac-knife-skin-v1',limit:32,apply:raw=>{equipKnifeSkin(raw as KnifeSkinId);}},
 {key:FLASH_VIEW_KEY,limit:16,apply:raw=>{if(isFlashView(raw))storeFlashView(raw);}},
 {key:'valoprac-interface-theme-v1',limit:16,apply:raw=>{if(isThemePreference(raw))setThemePreference(raw);}},
 {key:CROSSHAIR_PROFILE_KEY,limit:64_000,merge:listMerge('id',MAX_CROSSHAIR_PROFILES)},
 {key:CALIBRATION_PROFILES_KEY,limit:200_000,merge:calibrationMerge},
 {key:'valoprac-saved-drills-v1',limit:1_400_000,merge:listMerge('code',40)},
 {key:'valoprac-exercise-records-v1',limit:64_000,merge:bestScores},
 {key:'valoprac-ai-coach-v1',limit:2_000_000,merge:coachMerge},
 {key:DAILY_STORAGE_KEY,limit:64_000,apply:raw=>useDaily.getState().adopt(raw),merge:dailyMerge},
 {key:WELCOME_KEY,limit:8,apply:()=>useWelcome.getState().markSeen()},
 {key:SKILL_TEST_STORAGE_KEY,limit:200_000,apply:raw=>useSkillTest.getState().adopt(raw),
  merge:(mine,theirs)=>JSON.stringify({version:1,...joinSkillTests(parseSkillTest(mine),parseSkillTest(theirs))})},
 {key:WEAPON_TASKS_STORAGE_KEY,limit:400_000,apply:raw=>useWeaponTasks.getState().adopt(raw),
  merge:(mine,theirs)=>writeTaskRecords(joinTaskRecords(parseTaskRecords(mine),parseTaskRecords(theirs)))},
 {key:WEEKLY_SEEN_KEY,limit:16,merge:(mine,theirs)=>mine>theirs?mine:theirs},
 {key:ADAPTIVE_STORAGE_KEY,limit:4096,apply:raw=>useAdaptive.getState().adopt(raw),merge:(mine,theirs)=>adaptiveText(mergeAdaptive(parseAdaptive(mine),parseAdaptive(theirs)))},
 {key:PROBLEMS_STORAGE_KEY,limit:200_000,apply:raw=>useProblems.getState().adopt(raw),merge:problemMerge},
];
const byEntry=new Map(PREFERENCES.map(p=>['store/'+p.key,p]));
const fieldOf=(name:string)=>{const field=name.startsWith('settings/')?name.slice(9) as keyof Settings:null;return field&&SYNCED_FIELDS.includes(field)?field:null;};

/** Reads the saved profile, not the running one: a coach drill plays with temporary settings that are never saved. */
export function readEntries(storage:Pick<Storage,'getItem'>=localStorage):Entries{
 const saved=loadSettings({getItem:key=>storage.getItem(key)}),entries:Entries={};
 // An unsaved profile runs in damage mode, not on the stored default (see upgradeEliminationRule).
 const settings=storage.getItem(SETTINGS_KEY)===null?upgradeEliminationRule(saved):saved;
 for(const field of SYNCED_FIELDS)entries['settings/'+field]=settings[field];
 for(const {key,limit} of PREFERENCES){const raw=storage.getItem(key);if(raw!==null&&raw.length<=limit)entries['store/'+key]=raw;}
 return entries;
}
export const settingsDocument=(entries:Entries):SettingsDocument=>({schema:1,app:'VALOPRAC',kind:'settings',revision:CURRENT_SETTINGS_REVISION,entries});
export class SettingsFileError extends Error {}
/** Keeps only entries this version knows, each within its size. Throws when the text is not a settings document. */
export function parseSettingsDocument(text:string):SettingsDocument{
 const value=parsed(text) as Partial<SettingsDocument>|null;
 if(!value||value.schema!==1||value.app!=='VALOPRAC'||value.kind!=='settings'||!Number.isSafeInteger(value.revision)||!value.entries||typeof value.entries!=='object')
  throw new SettingsFileError('VALOPRAC 설정 파일이 아닙니다.');
 if(value.revision!>CURRENT_SETTINGS_REVISION)throw new SettingsFileError('더 새로운 버전에서 만든 설정입니다. 페이지를 새로 고친 뒤 다시 시도하세요.');
 // The profile's own rules decide what each field may hold; fields the document lacks are left out, not reset.
 const given:Record<string,unknown>={},entries:Entries={};
 for(const [name,v] of Object.entries(value.entries)){const field=fieldOf(name);if(field)given[field]=v;}
 const clean=sanitizeSettings({...given,gameplayRevision:value.revision});
 for(const field of Object.keys(given) as (keyof Settings)[])entries['settings/'+field]=clean[field];
 for(const [name,preference] of byEntry){const raw=(value.entries as Entries)[name];if(typeof raw==='string'&&raw.length<=preference.limit)entries[name]=raw;}
 return settingsDocument(entries);
}
/** Puts entries in place. `update` is the store's updateSettings, so the running site follows at once. */
export function applyEntries(entries:Entries,update:(patch:Partial<Settings>)=>void){
 const patch:Record<string,unknown>={};
 for(const [name,value] of Object.entries(entries)){
  const field=fieldOf(name),preference=byEntry.get(name);
  if(field)patch[field]=value;
  else if(preference&&typeof value==='string'){
   if(preference.apply)preference.apply(value);
   else try{localStorage.setItem(preference.key,value);}catch{/* storage full: the next sync offers it again */}
  }
 }
 if(Object.keys(patch).length)update(patch as Partial<Settings>);
 preferencesArrived();
}

/** A short fingerprint (53-bit cyrb53) of a value: enough to see that it changed since the last sync. */
export function fingerprint(value:unknown){
 const text=stable(value);let a=0xdeadbeef,b=0x41c6ce57;
 for(let i=0;i<text.length;i++){const c=text.charCodeAt(i);a=Math.imul(a^c,2654435761);b=Math.imul(b^c,1597334677);}
 a=Math.imul(a^a>>>16,2246822507)^Math.imul(b^b>>>13,3266489909);b=Math.imul(b^b>>>16,2246822507)^Math.imul(a^a>>>13,3266489909);
 return(4294967296*(2097151&b)+(a>>>0)).toString(36);
}
function stable(value:unknown):string{
 if(!value||typeof value!=='object')return JSON.stringify(value)??'null';
 if(Array.isArray(value))return'['+value.map(stable).join(',')+']';
 return'{'+Object.entries(value).sort(([a],[b])=>a<b?-1:1).map(([k,v])=>JSON.stringify(k)+':'+stable(v)).join(',')+'}';
}
export type Base=Record<string,string>;
export const baseOf=(entries:Entries):Base=>Object.fromEntries(Object.entries(entries).map(([name,value])=>[name,fingerprint(value)]));
/** The base for a browser and an account that never met: the side given yields. Lists and records belong to neither
 * side alone, so they have no base and are combined. */
export const firstBase=(yields:Entries):Base=>baseOf(Object.fromEntries(Object.entries(yields).filter(([name])=>!byEntry.get(name)?.merge)));
/**
 * Three-way merge by entry. `base` is what both sides held after the last sync: the side that differs from it
 * changed. When both did, lists are combined and a single value keeps this browser's, the one in use.
 */
export function mergeEntries(mine:Entries,theirs:Entries,base:Base):Entries{
 const merged:Entries={...theirs,...mine};
 for(const [name,theirValue] of Object.entries(theirs)){
  if(!Object.hasOwn(mine,name))continue;
  const here=fingerprint(mine[name]),there=fingerprint(theirValue);if(here===there)continue;
  const merge=byEntry.get(name)?.merge;
  if(here===base[name])merged[name]=theirValue;
  else if(there!==base[name]&&merge)merged[name]=merge(String(mine[name]),String(theirValue));
 }
 return merged;
}
/** Entries that differ between a browser and an account that never met, where the browser's is a choice, not a default. */
export function openChoices(mine:Entries,theirs:Entries):string[]{
 const standard=upgradeEliminationRule(DEFAULT_SETTINGS);
 return Object.keys(theirs).filter(name=>{
  if(!Object.hasOwn(mine,name)||fingerprint(mine[name])===fingerprint(theirs[name]))return false;
  const field=fieldOf(name),preference=byEntry.get(name);
  if(field)return fingerprint(mine[name])!==fingerprint(standard[field]);
  return!!preference&&!preference.merge;
 });
}
