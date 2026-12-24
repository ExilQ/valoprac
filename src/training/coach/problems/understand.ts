import {HELP_ARTICLES,Understanding,repairLayout,type HelpArticle,type Intent} from '@valoprac/ai';
import {BROAD_PROBLEMS,PROBLEMS} from './catalog';

// Reads what a message is about. The package's index compares typed keys, so typos and text typed
// with the keyboard left in English still match. Problems, their causes, the questions about records
// and the help articles share one index: the nearest line decides.

export type Topic=
  |{kind:'problem';problem:string;cause?:string;score:number}
  |{kind:'broad';broad:string;score:number}
  |{kind:'help';article:string;score:number}
  |{kind:'record';intent:Exclude<Intent,'help'|'command'>;score:number};
export interface Reading {
  /** What the message is about, best first; one entry per problem. */
  topics:Topic[];
  /** Causes of the problem on the table that the message describes, best first. */
  causes:{id:string;score:number}[];
}

/** Below this nothing known is close enough. */
export const KNOWN=.3;
/** At or above this the match is taken without asking back. */
export const SURE=.42;

const article=(id:string,title:string,asks:readonly string[]):HelpArticle=>({id,title,keywords:[],asks:[...asks],body:''});
let index:Understanding|null=null;
const shared=()=>index??=new Understanding([
  ...PROBLEMS.map(p=>article(`problem/${p.id}`,plain(p.title),p.says.map(plain))),
  ...PROBLEMS.flatMap(p=>p.causes.map(c=>article(`cause/${p.id}/${c.id}`,plain(c.sign),[...c.says,c.label].map(plain)))),
  ...BROAD_PROBLEMS.map(b=>article(`broad/${b.id}`,plain(b.title),b.says.map(plain))),
  ...HELP_ARTICLES.map(a=>({...a,id:`guide/${a.id}`})),
]);

/** Words that name a problem by themselves, however the rest of the sentence is put. */
const CUES:Readonly<Record<string,RegExp>>={
  headshot:/헤드|머리(를|에|가|\s*말고)|몸샷|몸만/,firstShot:/첫\s*(발|탄|총알)|초탄|원탭/,peek:/피킹|피크|엔트리|진입/,
  hold:/각.{0,3}(잡|지키)|수비|대기|기다리|홀드|스윙/,moving:/(뛰|움직이|무빙\s*하)면서.{0,4}(쏘|쏴|사격)|무빙샷|브레이킹|스트레이|카운터/,
  spray:/반동|스프레이|연사/,tracking:/움직이는|무빙\s*(치|하는)|트래킹|추적|날아다/,reaction:/반응|반속|순발력/,flick:/플릭|옆에서/,
  micro:/떨[려리림]|미세|흔들/,long:/장거리|원거리|멀[리면]|먼\s*(거리|적)|롱/,close:/근거리|근접|가까[이우]|코앞|샷건/,
  multi:/(여러|두|세|2|3)\s*명|여럿|클러치|트레이드/,clear:/클리어링|각\s*정리|구석|프리에임/,panic:/긴장|당황|실전|경쟁전|사격장|연습장/,
  crouch:/앉/,flash:/섬광|플래시|플래쉬|눈뽕|실명/,operator:/오퍼|저격|스나이퍼/,consistency:/기복|들쭉날쭉|컨디션|슬럼프|어제|어떤\s*날/,sound:/발소리|소리\s*(내|듣)/,
};
const CUE=.22;
/** Words that carry feeling or frequency, not the subject. They would only thin out the match. */
const FILLERS=/(^|\s)(저는|제가|나는|내가|진짜|정말|너무|자꾸|맨날|항상|매번|계속|완전|좀|요즘|막|그냥|약간|하나도|제발|아무리|엄청|되게|많이)(?=\s|$)/g;
const plain=(text:string)=>text.replace(FILLERS,' ').replace(/\s+/g,' ').trim()||text;

/** "~가 뭐야", "~하는 법", "어디서 바꿔": wants an explanation, not a diagnosis. */
const ASKS_HOW=/(뭐야|뭔가요|뭐예요|무엇|하는\s*법|방법|어디서|어디\s*있|바꾸는|설정)/;
const CLAUSES=/[.!?\n,;~]+|\s(?:그리고|근데|그런데|게다가|또한|또)\s/;

function topicOf(target:string,score:number,how:boolean):Topic{
  const [group,id,cause]:(string|undefined)[]=target.replace(/^help\//,'').split('/');
  if(group==='problem')return {kind:'problem',problem:id!,score:how?score*.8:score};
  if(group==='cause')return {kind:'problem',problem:id!,cause,score:(how?.8:.95)*score};
  if(group==='broad')return {kind:'broad',broad:id!,score:how?score*.8:score};
  // A complaint is answered as a problem before a help page about the same words.
  if(group==='guide')return {kind:'help',article:id!,score:how?score:score*.85};
  // Why fights are lost is asked back first: the records of bot fights alone cannot tell.
  if(group==='duels')return {kind:'broad',broad:'fights',score:score*.95};
  return {kind:'record',intent:group as Exclude<Intent,'help'|'command'>,score:score*.95};
}
const keyOf=(t:Topic)=>t.kind==='problem'?t.problem:t.kind==='broad'?`broad/${t.broad}`:t.kind==='help'?`guide/${t.article}`:t.intent;

export function readMessage(message:string,openProblem?:string):Reading{
  const text=repairLayout(message)??message;
  const how=ASKS_HOW.test(text),parts=[text,...text.split(CLAUSES)].map(s=>s.trim()).filter((s,i,all)=>s.length>1&&all.indexOf(s)===i).slice(0,12);
  const best=new Map<string,Topic>(),causes=new Map<string,number>();
  for(const part of parts)for(const {target,score} of shared().rank(plain(part))){
    if(score<.2)break;
    const topic=topicOf(target,score,how),key=keyOf(topic),known=best.get(key);
    if(!known||topic.score>known.score)best.set(key,topic);
    if(topic.kind==='problem'&&topic.cause&&topic.problem===openProblem)causes.set(topic.cause,Math.max(causes.get(topic.cause)??0,score));
  }
  if(!how)for(const {id} of PROBLEMS){
    if(!CUES[id]?.test(text))continue;
    const known=best.get(id);
    if(known)known.score+=CUE;else best.set(id,{kind:'problem',problem:id!,score:KNOWN});
  }
  return {topics:[...best.values()].filter(t=>t.score>=KNOWN).sort((a,b)=>b.score-a.score),
    causes:[...causes].map(([id,score])=>({id,score})).sort((a,b)=>b.score-a.score)};
}

/** Minutes named in a message ("10분만 할래", "시간이 별로 없어"), or null. */
export function minutesIn(text:string):number|null{
  const hours=/(\d+)\s*시간/.exec(text),minutes=/(\d+)\s*분/.exec(text);
  if(hours||minutes)return Math.min(60,Math.max(5,60*Number(hours?.[1]??0)+Number(minutes?.[1]??0)));
  if(/(시간이?\s*(별로|많이|거의)?\s*없|짧게|간단히|줄여)/.test(text))return 10;
  return /(길게|오래\s*하고|늘려|더\s*하고\s*싶)/.test(text)?25:null;
}
export const inCrisis=(text:string)=>/(자살|자해|죽고\s*싶|살기\s*싫|목숨을\s*끊)/.test(text);
