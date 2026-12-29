import {useSyncExternalStore} from 'react';

export type Locale='ko'|'en';
export const LOCALE_STORAGE_KEY='valoprac-locale-v1';
export interface LocaleState {locale:Locale;loading:boolean;error:string|null;revision:number;}
type Entry={id:string;source:string;en:string};
type Trie={next:Map<string,Trie>;text?:string};
let locale:Locale='ko',loading=false,error:string|null=null;
let patchTranslations:Record<string,{title:string;description:string;changes:string[]}>={};
export function englishPatch(version:string){return locale==='en'?patchTranslations[version]:undefined;}
let catalog:Map<string,string>|null=null,entries:Entry[]=[],trie:Trie={next:new Map()};
let request:Promise<void>|null=null,epoch=0,revision=0;
const listeners=new Set<()=>void>(),missing=new Set<string>();
let snapshot:LocaleState={locale,loading,error,revision};
function publish(){snapshot={locale,loading,error,revision:++revision};for(const listener of listeners)listener();}
export function subscribeLocale(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
export function getLocale(){return locale;}
export function localeTag(){return locale==='en'?'en-US':'ko-KR';}
export function getLocaleState(){return snapshot;}
export function useLocale(){return useSyncExternalStore(subscribeLocale,getLocale,()=> 'ko' as Locale);}
export function useLocaleState(){return useSyncExternalStore(subscribeLocale,getLocaleState,getLocaleState);}
function remember(next:Locale){try{localStorage.setItem(LOCALE_STORAGE_KEY,next);}catch{/* Selection still works without writable storage. */}}
function documentLanguage(){if(typeof document!=='undefined')document.documentElement.lang=locale;}
async function loadEnglish(){
 if(catalog)return;if(!request)request=Promise.all([import('./catalog.en.json'),import('./patches.en.json')]).then(([module,patches])=>{
  patchTranslations=patches.default;entries=module.default.entries;catalog=new Map();trie={next:new Map()};
  for(const entry of entries){catalog.set(entry.source,entry.en);
    let node=trie;
    for(const c of entry.source){let child=node.next.get(c);
    if(!child){child={next:new Map()};
    node.next.set(c,child);}
    node=child;}
    node.text=entry.en;}
 }).finally(()=>{request=null;});await request;
}
/** Language changes affect presentation only; no game settings or state reset. */
export async function setLocale(next:Locale){
 if(next!=='ko'&&next!=='en')throw new Error('Unsupported interface language');
 const current=++epoch;error=null;
 if(next==='ko'){loading=false;locale='ko';remember(locale);documentLanguage();publish();return;}
 loading=true;publish();try{await loadEnglish();if(current!==epoch)return;locale='en';loading=false;remember(locale);documentLanguage();publish();}
 catch{if(current!==epoch)return;loading=false;error='언어 파일을 불러오지 못했습니다. 다시 선택하세요.';publish();}
}
const HANGUL=/[가-힣ㄱ-ㅎㅏ-ㅣ]/;
/** Known source fragments handle legacy composed labels. The split leaves the
 * fewest Hangul characters untranslated; ties keep the longest fragment at each
 * position, so a leading "· 감도" cannot swallow the start of "감도 탐색". Unknown
 * text remains visible and is retained locally for coverage checks, never uploaded. */
export function translateText(value:string):string{
 if(locale==='ko'||!catalog||!HANGUL.test(value))return value;
 const match=value.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
 const exact=catalog.get(match[2]);if(exact!==undefined)return match[1]+exact+match[3];
 const n=value.length,cost=new Int32Array(n+1),choice=new Int32Array(n),text:(string|undefined)[]=new Array(n);
 for(let index=n-1;index>=0;index--){
  // Default: keep this character as is.
  cost[index]=cost[index+1]+(HANGUL.test(value[index])?1:0);choice[index]=index+1;text[index]=undefined;
  let node=trie;
  for(let cursor=index;cursor<n;cursor++){const next=node.next.get(value[cursor]);
    if(!next)break;
    node=next;
    const embeddedSingle=cursor===index&&(HANGUL.test(value[index-1]??'')||HANGUL.test(value[cursor+1]??''));
    // Later (longer) fragments win ties, matching the previous greedy choice.
    if(node.text!==undefined&&!embeddedSingle&&cost[cursor+1]<=cost[index]){cost[index]=cost[cursor+1];choice[index]=cursor+1;text[index]=node.text;}}
 }
 // Separate a number from an adjacent translated word ("3초" -> "3 s"), but only
 // where a translated fragment meets other text: fragments such as "p95",
 // "1v1" or "2.5x" and untranslated input keep their own spelling.
 let output='',joined=false;for(let index=0;index<n;){const end=choice[index],piece=text[index]??value.slice(index,end),translated=text[index]!==undefined;
  if(output&&(translated||joined)){const a=output[output.length-1],b=piece[0];if(/[A-Za-z]/.test(a)&&/\d/.test(b)||/\d/.test(a)&&/[A-CE-WYZa-ce-wyz]/.test(b))output+=' ';}
  output+=piece;joined=translated;index=end;}
 if(HANGUL.test(output)&&missing.size<2000)missing.add(value.slice(0,1000));
 return output;
}
const MESSAGES={
 'rotation.counts':{ko:'{count} 카운트',en:'{count} counts'},
 'rotation.distance':{ko:'{distance} 센티미터',en:'{distance} cm'},
 'score.eliminations':{ko:'{count}개 제거',en:'{count} eliminations'},
 'time.seconds':{ko:'{seconds}초',en:'{seconds} s'},
 'time.minutes':{ko:'{minutes}분',en:'{minutes} min'},
 'time.minutesSeconds':{ko:'{minutes}분 {seconds}초',en:'{minutes} min {seconds} s'},
 'session.duration':{ko:'{title} · {seconds}초',en:'{title} · {seconds} s'},
 'match.sawFirst':{ko:'내가 먼저 본 {first}라운드 중 {won}라운드를 이겼습니다.',en:'Rounds you won after seeing your opponent first: {won} of {first}.'},
 'match.firedFirst':{ko:'내가 먼저 쏜 {first}라운드 중 {won}라운드를 이겼습니다.',en:'Rounds you won after firing first: {won} of {first}.'},
 'match.watchRound':{ko:'{round}라운드 보기',en:'Watch round {round}'},
 'match.roundWon':{ko:'{round}라운드 승리',en:'Round {round} won'},
 'match.roundLost':{ko:'{round}라운드 패배',en:'Round {round} lost'},
 'theme.toLight':{ko:'밝은 테마로 바꾸기',en:'Switch to the light theme'},
 'theme.toDark':{ko:'어두운 테마로 바꾸기',en:'Switch to the dark theme'},
 'locale.loading':{ko:'영어 화면을 불러옵니다…',en:'Loading the English interface…'},
} as const;
export function message(id:keyof typeof MESSAGES,values:Record<string,string|number>={}){
 return MESSAGES[id][locale].replace(/\{([a-z]+)\}/gi,(_,key:string)=>values[key]===undefined?`{${key}}`:String(values[key]));
}
export function missingTranslations(){return [...missing];}
export function clearMissingTranslations(){missing.clear();}
export function localeCatalogInfo(){return{locale,loaded:!!catalog,entries:entries.length,missing:missing.size};}
export function initializeKoreanInterface(){void setLocale('ko');}

/** Reuse the same presentation preference on training, reviews and guides. */
export async function initializeLocale(){
 let saved:Locale='ko';
 try{if(localStorage.getItem(LOCALE_STORAGE_KEY)==='en')saved='en';}catch{/* Korean remains the default. */}
 await setLocale(saved);
}

if(typeof window!=='undefined'){
 documentLanguage();
 window.addEventListener('storage',event=>{
  if(event.key===LOCALE_STORAGE_KEY&&(event.newValue==='ko'||event.newValue==='en')&&event.newValue!==locale)void setLocale(event.newValue);
 });
}
