import type {Ability,Start} from '@valoprac/ai';
import {TAB_PATHS} from '../../app/navigation';
import {useApp} from '../../app/store';
import {ALL_WEAPONS} from '../../config/weapons';
import {SETTINGS_INDEX,type SettingsEntry} from '../../ui/settingsIndex';
import {namedRun,runKey,type RunChoice} from './coachRuns';
import {INDEX_KEY} from './coachSettings';
import {CRISIS_ANSWER} from './problems/chat';
import {broadById,problemById} from './problems/catalog';
import {SURE,inCrisis,readMessage} from './problems/understand';

/** 13.49: pages, trainings and settings only this site has, for the chat to open. */
type Page=keyof typeof TAB_PATHS|'challenge';
/** Today's challenge is a panel of the training page, so its address says which one. */
export const CHALLENGE_PANEL='#challenge';
const pathOf=(page:Page)=>page==='challenge'?TAB_PATHS.training+CHALLENGE_PANEL:TAB_PATHS[page];
const open=(page:Page)=>[{type:'openPage' as const,page:'guide' as const,url:`https://valoprac.trade${pathOf(page)}`}];
const PAGES:readonly [RegExp,Page,string][]=[
  [/1\s*(:|대|vs)\s*1(?!\d)|일대일|결투|대전|친구(랑|와|하고)/i,'versus','1:1 대결 화면을 열게요. 다른 사람과 실시간으로, 또는 봇과 라운드제로 싸울 수 있어요.'],
  [/오늘의?\s*도전|순위|랭킹|리더보드/,'challenge','오늘의 도전을 열게요. 모두가 같은 1분 과제를 하고, 아래에서 순위표도 볼 수 있어요. 순위 도전은 하루에 세 번이에요.'],
  [/감도\s*(연구실|실험|비교)|정밀\s*감도/,'aim','감도 연구실을 열게요. 후보 감도를 번갈아 쏴 보고 비교할 수 있어요.'],
  [/고민\s*(상담|있|말|적|들어)|잘\s*안\s*되는\s*점/,'coach','AI 코치에게 묻기 화면을 열게요. 잘 안되는 점을 적으면 원인과 루틴을 정리해 드려요.'],
  [/맵\s*(고르|골라|선택|목록|보여|열|바꿔|바꾸|뭐)/,'maps','맵 고르기 화면을 열게요.'],
  [/무기\s*(고르|골라|선택|목록|보여|열|화면)/,'weapons','무기 화면을 열게요.'],
];
/** Asking about results, not for the page or the training. */
const RESULTS=/이겼|이긴|졌|져|승률|기록|몇|왜|어때|어땠|비교해/;
/** "열지 마", "안 할래": named, and not wanted. */
const REFUSED=/지\s*(마|말|않)|(^|\s)안\s*(할|해|열|갈|가|쓸|볼)|필요\s*없|그만/;
const pages:Ability<number>={
  id:'site_page',offer:['1:1 대결, 오늘의 도전, 감도 연구실, 맵 화면 열기','친구랑 1:1 하고 싶어'],
  read({text}){const at=PAGES.findIndex(([said])=>said.test(text));return at<0||PAGES[at][1]!=='challenge'&&RESULTS.test(text)||REFUSED.test(text)?null:{fit:1.35,args:at};},
  run(at){const [,page,text]=PAGES[at];return{text,actions:open(page)};},
};

const WANTS=/(훈련|연습|과제|테스트|측정|방어|탈환|클러치|리테이크|워밍\s*업|되찾기|맞히기|피하기|끊기|옮기기)\s*([\d.]+\s*(분|초|명|판|마리))?\s*[.!~]*$|하고\s*싶|할래|하자|할게/;
/** About how something looks or sounds, not a training. */
const LOOKS=/표시|설정|색|크기|음량|밝기|바꿔|바꾸/;
const startOf=(run:RunChoice):Start=>({title:run.title,action:{type:'startMode',mode:'free',settings:{practiceMap:runKey(run.id,run.bots) as never}}});
const trainings:Ability<{start:Start;more:string[]}>={
  id:'site_training',offer:['이 사이트의 훈련 열기: 실력 측정, 클러치, 거점, 연막과 섬광, 소리, 무기별 과제','클러치 3명으로 시작해줘'],
  read({text,imperative}){
    const named=[REFUSED,RESULTS,LOOKS].some(r=>r.test(text))||!(imperative||WANTS.test(text))?null:namedRun(text);if(!named)return null;
    // These set their own length and use the gun in hand, so what was asked for and is not done gets said.
    const gun=Object.values(ALL_WEAPONS).find(w=>text.includes(w.name)),more=[
      named.refused?`봇은 ${named.refused.join(', ')}명 가운데서 고를 수 있어요.`:'',
      gun&&gun.id!==useApp.getState().weapon?`무기를 바꾸려면 먼저 “${gun.name}으로 바꿔줘”라고 말해 주세요.`:'',
      /\d\s*(분|초)/.test(text)?'시간은 이 훈련에 정해진 대로예요.':''].filter(Boolean);
    return{fit:1.3,args:{start:startOf(named),more}};
  },
  run:({start,more})=>({text:[`${start.title} 시작할게요.`,...more].join(' '),start}),
};
const about:Ability<RunChoice>={
  id:'site_about',
  read({text}){const named=/뭐야|뭐예요|뭔가요|뭔데|뭐지|무엇|어떤\s*(훈련|연습|거)|설명해/.test(text)?namedRun(text):null;return named?.what?{fit:1.3,args:named}:null;},
  run:named=>({text:`‘${named.title}’${named.title.endsWith('훈련')?'이':' 훈련이'} 있어요. ${named.what} 해 보려면 “그걸로 시작”이라고 말해 주세요.`,offers:[startOf(named)]}),
};

/** Tells what goes wrong, rather than asking for something. */
const COMPLAINT=/(^|\s)(안|못)\s*\S|[지]\s*(않|못)|안\s*(돼|되)|(져|졌|지는|죽|빗나|밀려|밀리|떨[려리]|늦|느려|튀|튄|흔들|놓[쳐치]|약해|어려|힘들|구려|모르겠|들켜|막혔|기복|들쭉)/;
const problems:Ability<string>={
  id:'site_problem',offer:['잘 안되는 점의 원인과 훈련 루틴 찾기','각을 잡고 있어도 먼저 죽어요'],
  read({text,imperative},{ai}){
    if(imperative||!COMPLAINT.test(text)||/기록|몇\s*(판|번|%)|퍼센트|설정/.test(text))return null;
    const [top]=readMessage(text).topics;
    // Why fights are lost in general is answered from the rounds against bots, once there are some.
    if(!top||top.score<SURE||!(top.kind==='problem'||top.kind==='broad'&&!(top.broad==='fights'&&ai.duelReview())))return null;
    return{fit:1.32,args:top.kind==='problem'?problemById(top.problem)!.title:broadById(top.broad)!.title};
  },
  run:title=>({text:`‘${title}’ 고민이군요. AI 코치에게 묻기 화면에서 원인과 훈련 루틴을 정리했어요.`,actions:open('coach')}),
};
/** Not about the game: answered here, before anything else. */
const care:Ability<null>={id:'site_care',read:({text})=>inCrisis(text)?{fit:3,args:null}:null,run:()=>({text:CRISIS_ANSWER})};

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
  read({text}){const found=REFUSED.test(text)?null:namedEntry(text);return found&&{fit:found.fit,args:found.entry};},
  run:entry=>({text:`설정에서 ‘${entry.label}’ 항목을 보여 드릴게요.`,actions:[{type:'openSetting',key:INDEX_KEY+entry.label}]}),
};
export const PLACE_ABILITIES:readonly Ability[]=[care,pages,trainings,about,problems,settings];
