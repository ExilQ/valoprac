import {HELP_ARTICLES,ValopracAI,renderWeekly,renderSessionExplanation,type SkillId} from '@valoprac/ai';
import {broadById,problemById} from './catalog';
import {rankCauses,testProgress,type ProblemCase,type Records} from './analysis';
import {TESTS,showMeasurement} from './runs';
import {SURE,inCrisis,minutesIn,readMessage,type Topic} from './understand';

// One turn of the conversation, as a function of the message, the cases and the records.
// It decides which problem is meant; the card on screen is drawn from the case itself.

export type Choice={label:string}&({problem:string;cause?:string}|{broad:string}|{cause:string;problem?:undefined});
export interface CoachMessage {from:'me'|'coach';text:string;
  /** Shows this case's card under the message. */
  caseId?:string;
  choices?:Choice[];link?:{label:string;href:string}}
export interface Turn {reply:CoachMessage;cases:ProblemCase[];active:string|null}
export interface Situation {cases:readonly ProblemCase[];active:string|null;records:Records;now:number}

export const DEFAULT_MINUTES=15;
export const MAX_CASES=12;
const SAID_LIMIT=300;
const SKILL_PROBLEM:Record<SkillId,string>={headshot:'headshot',firstShot:'firstShot',braking:'moving',spray:'spray',tracking:'tracking',reaction:'reaction'};
const COMMON=['headshot','peek','hold','spray','moving'];
const problemChoice=(id:string):Choice=>({label:problemById(id)!.title,problem:id});
export const starterChoices=():Choice[]=>COMMON.map(problemChoice);
const topicChoice=(t:Topic):Choice|null=>t.kind==='problem'?{...problemChoice(t.problem),...(t.cause?{cause:t.cause}:{})} as Choice
  :t.kind==='broad'?{label:broadById(t.broad)!.title,broad:t.broad}:null;

const coach=(text:string,extra:Partial<CoachMessage>={}):CoachMessage=>({from:'coach',text,...extra});

function askBroad(id:string,s:Situation):Turn{
  const broad=broadById(id)!;
  return {reply:coach(broad.question,{choices:broad.options.map(o=>({...o}))}),cases:[...s.cases],active:s.active};
}

/** Opens a problem: the case already going on when there is one, so its first test result is kept. */
export function openProblem(id:string,said:string,s:Situation,options:{cause?:string;lead?:string;also?:Choice[]}={}):Turn{
  const problem=problemById(id)!,known=s.cases.find(c=>c.problem===id);
  const c:ProblemCase=known?{...known,...(options.cause?{cause:options.cause}:{})}
    :{id:`${id}-${s.now}`,problem:id,said:said.slice(0,SAID_LIMIT),createdAt:s.now,minutes:DEFAULT_MINUTES,results:[],...(options.cause?{cause:options.cause}:{})};
  const cases=[c,...s.cases.filter(x=>x.id!==c.id)].slice(0,MAX_CASES);
  const [top]=rankCauses(problem,s.records,c.cause),lines=[options.lead??`'${problem.title}' 고민이군요.`];
  if(known)lines.push('전에 하던 기록에 이어서 볼게요.');
  if(c.cause)lines.push(`말씀하신 대로라면 원인은 이쪽일 가능성이 커요. ${top.cause.label}.`);
  else if(top.evidence.state==='supports')lines.push(`기록을 보면 이 원인이 가장 유력해요. ${top.cause.label}.`);
  else lines.push('기록만으로는 원인을 하나로 좁히기 어려워요. 아래에서 가장 비슷한 느낌을 골라 주시면 루틴을 맞춰 드릴게요.');
  if(!c.results.length)lines.push('먼저 테스트로 지금 상태를 재 두면, 훈련 뒤에 얼마나 나아졌는지 비교할 수 있어요.');
  return {reply:coach(lines.join(' '),{caseId:c.id,...(options.also?.length?{choices:options.also}:{})}),cases,active:c.id};
}

export function chooseCause(cause:string,s:Situation):Turn{
  const c=s.cases.find(x=>x.id===s.active),found=c&&problemById(c.problem)?.causes.find(x=>x.id===cause);
  if(!c||!found)return {reply:unknown(),cases:[...s.cases],active:s.active};
  return {reply:coach(`그렇다면 이 원인부터 고쳐 봐요. ${found.label}. ${found.fix} 루틴도 여기에 맞춰 바꿨어요.`,{caseId:c.id}),
    cases:s.cases.map(x=>x===c?{...c,cause}:x),active:c.id};
}
export function take(choice:Choice,s:Situation):Turn{
  if('broad' in choice)return askBroad(choice.broad,s);
  return choice.problem!==undefined?openProblem(choice.problem,choice.label,s,{cause:choice.cause}):chooseCause(choice.cause!,s);
}

const unknown=()=>coach('어떤 고민인지 잘 모르겠어요. 언제, 어떻게 지는지 한 문장으로 적어 주세요. 예를 들면 "각을 잡고 있어도 먼저 죽어요"처럼요.',{choices:starterChoices()});

function describeProgress(c:ProblemCase):string{
  const problem=problemById(c.problem)!,test=TESTS[problem.test],p=testProgress(c,problem.test);
  if(!p.first)return `'${problem.title}'은 아직 첫 테스트 전이에요. ${test.title}부터 해 보세요.`;
  const first=showMeasurement(test,p.first.result);
  if(!p.latest)return `첫 테스트에서 ${test.metric} ${first}였어요. 루틴을 마친 뒤 다시 재면 비교해 드릴게요.`;
  const change=`${test.metric}: ${first}에서 ${showMeasurement(test,p.latest.result)}로 바뀌었어요.`;
  return `${change} ${p.verdict==='better'?'분명히 좋아졌어요.':p.verdict==='worse'?'지금은 떨어졌어요. 피곤한 날일 수도 있으니 내일 다시 재 보세요.'
    :'아직은 우연으로도 생길 수 있는 차이예요. 며칠 더 하고 다시 재 보세요.'}`;
}

/** The record questions the package already answers, from the sessions read here. */
function fromRecords(kind:'weekly'|'session',s:Situation):string{
  const ai=new ValopracAI({utcOffsetMinutes:-new Date(s.now).getTimezoneOffset(),now:()=>s.now});
  for(const session of [...s.records.sessions].reverse())ai.ingestSession(session);
  if(kind==='weekly')return renderWeekly(ai.weekly());
  const e=ai.explainSession();
  return e?renderSessionExplanation(e):'아직 저장된 훈련 기록이 없어요. 아무 훈련이나 한 번 마치면 결과를 풀어서 설명해 드릴게요.';
}

/** "What is my weak point": the weakest measured skill, opened as a problem. */
function weakest(said:string,s:Situation):Turn{
  const top=s.records.diagnosis.findings[0];
  if(top)return openProblem(SKILL_PROBLEM[top.skill],said,s,{lead:`기록에서 가장 약한 부분은 이거예요. ${top.headline}.`});
  if(!s.records.diagnosis.strengths.length)
    return {reply:coach('약점을 말하기에는 기록이 아직 부족해요. 느끼는 고민을 골라 주시면 거기서부터 시작할게요.',{choices:starterChoices()}),cases:[...s.cases],active:s.active};
  return {reply:coach('측정한 기술은 모두 목표에 가까워요. 실전에서 지는 장면을 말해 주시면 그쪽을 볼게요.',{choices:broadById('fights')!.options.map(o=>({...o}))}),
    cases:[...s.cases],active:s.active};
}

/** Also what the chat in the top bar answers. */
export const CRISIS_ANSWER='많이 힘드신 것 같아 걱정돼요. 게임 이야기가 아니라 정말 그런 마음이 든다면, 자살예방상담전화 109에서 24시간 이야기를 들어줘요. '
  +'가까운 사람에게도 꼭 말해 주세요. 게임 고민이었다면 편하게 다시 적어 주세요.';
export function respond(message:string,s:Situation):Turn{
  const text=message.trim(),stay=(reply:CoachMessage):Turn=>({reply,cases:[...s.cases],active:s.active});
  if(inCrisis(text))return stay(coach(CRISIS_ANSWER));
  const open=s.cases.find(c=>c.id===s.active),{topics,causes}=readMessage(text,open?.problem),top=topics[0];
  const minutes=minutesIn(text);
  if(open&&minutes!==null&&(!top||top.score<SURE||top.kind==='record'))
    return {reply:coach(`하루 ${minutes}분에 맞춰 루틴을 다시 짰어요.`,{caseId:open.id}),cases:s.cases.map(c=>c===open?{...c,minutes}:c),active:open.id};
  const no=/(^|\s)(아니|그게\s*아니|다른\s*(고민|문제))/.test(text);
  if(open&&!no&&causes[0]?.score>=SURE&&causes[0].score>=(top?.score??0)-.25)return chooseCause(causes[0].id,s);
  if(open&&/(테스트|결과|좋아졌|나아졌|늘었|진행)/.test(text)&&(!top||top.kind!=='problem'||top.score<SURE))return stay(coach(describeProgress(open),{caseId:open.id}));

  if(!top||top.kind==='record'&&top.intent==='unknown')return stay(unknown());
  if(top.kind==='record')switch(top.intent){
    case 'greeting':return stay(coach('안녕하세요. 게임하면서 잘 안되는 점을 편하게 말해 주세요. 원인을 찾고, 훈련 루틴과 테스트를 만들어 드릴게요.',{choices:starterChoices()}));
    case 'weekly':case 'session':return stay(coach(fromRecords(top.intent==='weekly'?'weekly':'session',s)));
    case 'progress':return stay(open?coach(describeProgress(open),{caseId:open.id}):coach('아직 시작한 고민이 없어요. 하나를 골라 볼까요?',{choices:starterChoices()}));
    case 'performance':case 'plan':return weakest(text,s);
    default:return stay(coach('봇 난이도는 훈련 화면의 훈련 조건에서 바꿀 수 있어요. 봇에게 어떻게 지는지 말해 주시면 원인도 찾아 드릴게요.',{choices:broadById('fights')!.options.map(o=>({...o}))}));
  }
  if(top.kind==='help'){
    const a=HELP_ARTICLES.find(x=>x.id===top.article)!;
    return stay(coach(a.body,a.link?{link:{label:a.title,href:a.link}}:{}));
  }
  const others=topics.slice(1).filter(t=>t.kind==='problem'||t.kind==='broad');
  if(top.score<SURE||no){
    const options=(no?topics.filter(t=>t.kind!=='problem'||t.problem!==open?.problem):topics).map(topicChoice).filter(c=>c!==null).slice(0,3);
    return stay(options.length?coach('혹시 이런 고민인가요? 가장 가까운 것을 골라 주세요.',{choices:options}):unknown());
  }
  if(top.kind==='broad')return askBroad(top.broad,s);
  const also=others.filter(t=>t.score>=SURE+.05&&t.kind==='problem').slice(0,2).map(topicChoice).filter(c=>c!==null);
  return openProblem(top.problem,text,s,{cause:top.cause,also});
}
