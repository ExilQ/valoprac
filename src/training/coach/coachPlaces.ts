import type {Ability} from '@valoprac/ai';
import {TAB_PATHS} from '../../app/navigation';
import {SETTINGS_INDEX,type SettingsEntry} from '../../ui/settingsIndex';
import {INDEX_KEY} from './coachSettings';

/** 13.31: pages and settings only this site has, for the chat to open. */
type Page=keyof typeof TAB_PATHS;
const PAGES:readonly [RegExp,Page,string][]=[
  [/1\s*(:|대|vs)\s*1|일대일|결투|대전|친구(랑|와|하고)/i,'versus','1:1 대결 화면을 열게요. 다른 사람과 실시간으로, 또는 봇과 라운드제로 싸울 수 있어요.'],
  [/감도\s*(연구실|실험|비교)|정밀\s*감도/,'aim','감도 연구실을 열게요. 후보 감도를 번갈아 쏴 보고 비교할 수 있어요.'],
  [/맵\s*(고르|골라|선택|목록|보여|열|바꿔|바꾸|뭐)/,'maps','맵 고르기 화면을 열게요.'],
  [/무기\s*(고르|골라|선택|목록|보여|열|화면)/,'weapons','무기 화면을 열게요.'],
];
/** Asking about results, not for the page. */
const RESULTS=/이겼|이긴|졌|져|승률|기록|몇|왜|어때|어땠|비교해/;
const pages:Ability<number>={
  id:'site_page',offer:['1:1 대결, 감도 연구실, 맵 화면 열기','친구랑 1:1 하고 싶어'],
  read({text}){const at=PAGES.findIndex(([said])=>said.test(text));return at<0||RESULTS.test(text)?null:{fit:1.35,args:at};},
  run(at){const [,page,text]=PAGES[at];return{text,actions:[{type:'openPage',page:'guide',url:`https://valoprac.trade${TAB_PATHS[page]}`}]};},
};

const plain=(text:string)=>text.toLowerCase().replace(/[\s·]/g,'');
/** The settings index entry named in a text; its search words count only when settings are asked for. */
export function namedEntry(text:string):{entry:SettingsEntry;fit:number}|null{
  const said=plain(text),longest=(found:{entry:SettingsEntry;size:number}[])=>found.sort((a,b)=>b.size-a.size)[0]?.entry;
  const byName=longest(SETTINGS_INDEX.filter(e=>said.includes(plain(e.label))).map(entry=>({entry,size:entry.label.length})));
  if(byName)return{entry:byName,fit:.9};
  if(!/설정|어디|초기화/.test(text))return null;
  const byWord=longest(SETTINGS_INDEX.flatMap(entry=>(entry.words??'').split(' ').filter(w=>/[가-힣]{3,}/.test(w)&&said.includes(w)).map(w=>({entry,size:w.length}))));
  return byWord?{entry:byWord,fit:.7}:null;
}
const settings:Ability<SettingsEntry>={
  id:'site_setting',
  read({text}){const found=namedEntry(text);return found&&{fit:found.fit,args:found.entry};},
  run:entry=>({text:`설정에서 ‘${entry.label}’ 항목을 보여 드릴게요.`,actions:[{type:'openSetting',key:INDEX_KEY+entry.label}]}),
};
export const PLACE_ABILITIES:readonly Ability[]=[pages,settings];
