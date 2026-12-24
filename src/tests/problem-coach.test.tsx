import {afterEach,beforeEach,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {parseRoute,TAB_PATHS} from '../app/navigation';
import {useApp} from '../app/store';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import type {SessionData} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale,translateText} from '../i18n/locale';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {absorbResults,buildRoutine,nextAction,rankCauses,readRecords,routineToday,testProgress,type ProblemCase} from '../training/coach/problems/analysis';
import {BROAD_PROBLEMS,PROBLEMS,problemById} from '../training/coach/problems/catalog';
import {respond,take,type Situation} from '../training/coach/problems/chat';
import {startProblemRun} from '../training/coach/problems/problemRun';
import {STEPS,TESTS,compareRuns,isRun,measure} from '../training/coach/problems/runs';
import {minutesIn,readMessage} from '../training/coach/problems/understand';
import {readProblems,useProblems} from '../training/coach/problems/useProblems';
import {ProblemCard} from '../ui/ProblemCard';
import {ProblemCoach} from '../ui/ProblemCoach';
import {TrainingViews} from '../ui/TrainingViews';

const NOW=new Date(2026,11,24,12).getTime();
const initial=useApp.getState();
beforeEach(()=>useApp.setState(initial,true));
afterEach(async()=>{useApp.setState(initial,true);await setLocale('ko');});

/** The session a run leaves behind, as the app starts it, with chosen results. */
function played(run:Parameters<typeof startProblemRun>[1],at:number,patch:(s:SessionData)=>void=()=>{}):SessionData{
  startProblemRun('t',run);
  const {mode,weapon,settings,sessionOptions}=useApp.getState();
  const s={...new Simulation(mode,weapon,settings,validateSessionOptions(sessionOptions)).snapshot(),id:`s${at}`,createdAt:at} as SessionData;
  s.duration=settings.duration;if(s.exercise)s.exercise={...s.exercise,completed:true};if(s.weaponTask)s.weaponTask={...s.weaponTask,completed:true};
  s.summary={...s.summary,shots:100,heads:30};patch(s);
  useApp.getState().menu();
  return s;
}
const situation=(patch:Partial<Situation>={}):Situation=>({cases:[],active:null,records:readRecords([]),now:NOW,...patch});
const topOf=(text:string)=>{const t=readMessage(text).topics[0];
  return !t?'none':t.kind==='problem'?t.problem:t.kind==='broad'?`broad/${t.broad}`:t.kind==='help'?`guide/${t.article}`:t.intent;};

describe('reading a complaint',()=>{
  // Phrasings held out on purpose: do not copy them into the catalog.
  it.each([
    ['랭크에서 헤드가 진짜 안 떠요','headshot'],['머리 말고 자꾸 몸만 맞춰요','headshot'],['초탄이 자꾸 빗나감','firstShot'],
    ['코너 피킹할 때마다 먼저 죽어요','peek'],['각을 잡고 있는데도 상대 스윙에 져요','hold'],['뛰면서 쏘는 버릇을 못 고치겠어요','moving'],
    ['밴달 반동 못잡겠음','spray'],['좌우 무빙치는 적 못맞춤','tracking'],['적이 보이는데 늦게 쏴요','reaction'],['플릭할 때 자꾸 지나쳐요','flick'],
    ['에임이 덜덜 떨려요','micro'],['롱 거리에서 싸우면 져요','long'],['가까이서 싸우면 항상 져요','close'],['두명 나오면 한명만 잡고 죽어요','multi'],
    ['클리어링 순서를 모르겠어요','clear'],['연습장에선 잘되는데 경쟁전만 가면 안맞아요','panic'],['쏠 때 자꾸 앉게 돼요','crouch'],
    ['플래시를 못 피하겠어요','flash'],['오퍼 들면 하나도 못 맞춰요','operator'],['컨디션마다 에임이 너무 달라요','consistency'],['발소리 내다가 들켜서 죽어요','sound'],
    ['1대1 하면 항상 져요','broad/fights'],['에임이 너무 구려요','broad/aim'],['골드에서 못 올라가겠어요','broad/stuck'],
    ['qksehdsms ahtwkqrpTdj','spray'],
    ['내 약점 분석해줘','performance'],['이번 주 어땠어','weekly'],['감도 변환 방법 알려줘','guide/sensitivity'],['비트코인 오를까','none'],
  ])('%s → %s',(text,want)=>expect(topOf(text)).toBe(want));
  it('finds a problem in every line the catalog teaches',()=>{
    for(const p of PROBLEMS)for(const line of p.says)expect(readMessage(line).topics.slice(0,3).map(t=>t.kind==='problem'&&t.problem),line).toContain(p.id);
  });
  it('reads the time a player has',()=>{
    expect([minutesIn('10분만 할래'),minutesIn('한 1시간 정도'),minutesIn('시간이 별로 없어'),minutesIn('반동')]).toEqual([10,60,10,null]);
  });
});

describe('the catalog',()=>{
  it('names only problems, steps and tests that exist, and never practises with the test itself',()=>{
    for(const p of PROBLEMS){
      expect(TESTS[p.test]).toBeDefined();
      for(const c of p.causes){expect(c.steps.length).toBeGreaterThan(0);
        for(const id of c.steps)expect(JSON.stringify(STEPS[id].run),`${p.id}/${id}`).not.toBe(JSON.stringify(TESTS[p.test].run));}
    }
    for(const b of BROAD_PROBLEMS)for(const o of b.options)expect(problemById(o.problem),o.label).toBeDefined();
  });
  it('starts every test and step under conditions the app accepts and finds again in the records',()=>{
    for(const {run,title} of [...Object.values(TESTS),...Object.values(STEPS)]){
      const s=played(run,NOW);expect(isRun(s,run),title).toBe(true);
      if('settings' in run&&run.settings)expect(sanitizeSettings({...DEFAULT_SETTINGS,...run.settings})).toMatchObject(run.settings);
    }
  });
});

describe('the conversation',()=>{
  it('opens the problem with a cause the player named, and keeps one case per problem',()=>{
    const first=respond('반동을 못 잡겠어요',situation());
    expect(first.cases).toHaveLength(1);expect(first.reply.caseId).toBe(first.active);
    const next=respond('빗나가도 끝까지 연사해요',situation({cases:first.cases,active:first.active}));
    expect(next.cases[0]).toMatchObject({problem:'spray',cause:'long'});
    const other=respond('섬광을 못 피하겠어요',situation({cases:next.cases,active:next.active}));
    expect(other.cases.map(c=>c.problem)).toEqual(['flash','spray']);
    expect(respond('반동을 못 잡겠어요',situation({cases:other.cases,active:other.active})).cases).toHaveLength(2);
  });
  it('asks back when the complaint is too broad, and follows the choice',()=>{
    const s=situation(),asked=respond('에임이 안 좋아요',s);
    expect(asked.cases).toEqual([]);expect(asked.reply.choices!.length).toBeGreaterThan(2);
    expect(take(asked.reply.choices![0],s).cases[0].problem).toBe('headshot');
  });
  it('fits the routine to the time given',()=>{
    const {cases,active}=respond('반동을 못 잡겠어요',situation());
    expect(respond('10분만 할 수 있어',situation({cases,active})).cases[0].minutes).toBe(10);
  });
  it('does not invent an answer to something else, and takes distress seriously',()=>{
    expect(respond('피자 먹고 싶다',situation())).toMatchObject({cases:[],reply:{text:expect.stringContaining('잘 모르겠어요')}});
    expect(respond('그냥 죽고 싶어',situation()).reply.text).toContain('109');
  });
});

describe('causes, routine and test',()=>{
  const c=(patch:Partial<ProblemCase>={}):ProblemCase=>({id:'a',problem:'spray',said:'',createdAt:NOW,minutes:15,results:[],...patch});
  it('puts the chosen cause first, then what the records support',()=>{
    const flash=played(TESTS.exposure.run,NOW,s=>{s.exercise!.exposure={...s.exercise!.exposure!,eliminations:5,escaped:25};});
    const reaction=problemById('firstShot')!,records=readRecords([flash]);
    expect(rankCauses(reaction,records)[0]).toMatchObject({cause:{id:'placement'},evidence:{state:'supports'}});
    expect(rankCauses(reaction,records,'moving')[0].cause.id).toBe('moving');
  });
  it('fills about the minutes asked for',()=>{
    for(const p of PROBLEMS)for(const minutes of [10,15,25]){
      const total=buildRoutine(rankCauses(p,readRecords([])),minutes).reduce((sum,x)=>sum+x.minutes,0);
      expect(Math.abs(total-minutes),`${p.id} ${minutes} → ${total}`).toBeLessThanOrEqual(4);
    }
  });
  it('leads from the first test through the routine to the second test, and compares them',()=>{
    const spray=(at:number,radius:number)=>played(TESTS.spray.run,at,s=>{s.summary.spray={...s.summary.spray,count:80,meanRadius:radius};});
    const problem=problemById('spray')!,routine=buildRoutine(rankCauses(problem,readRecords([])),15);
    let history:SessionData[]=[],k=c();
    const next=()=>{k=absorbResults(k,problem.test,history);return nextAction(k,routineToday(k,routine,history,NOW),NOW);};
    expect(next()).toEqual({kind:'test',again:false});
    history=[spray(NOW+1,.8)];expect(next()).toEqual({kind:'step',index:0});
    routine.forEach((part,i)=>{for(let n=0;n<(part.sets??1);n++)history.push(played(part.step.run,NOW+100*(i+1)+n,s=>{if(part.sets===null)s.duration=part.minutes*60;}));});
    expect(next()).toEqual({kind:'test',again:true});
    history.push(spray(NOW+9000,.5));expect(next()).toEqual({kind:'rest'});
    expect(testProgress(k,problem.test)).toMatchObject({verdict:'better',runs:2});
    // The records drop old sessions; the case keeps its results.
    expect(absorbResults(k,problem.test,[])).toBe(k);
  });
  it('calls a small difference what it is',()=>{
    const rate=(value:number,trials:number)=>({kind:'rate' as const,value,trials});
    expect(compareRuns(TESTS.exposure,rate(50,30),rate(60,30))).toBe('same');
    expect(compareRuns(TESTS.exposure,rate(40,30),rate(80,30))).toBe('better');
    expect(compareRuns(TESTS.braking,rate(10,60),rate(45,60))).toBe('worse');
  });
  it('does not read a result out of a nearly empty session',()=>{
    for(const t of Object.values(TESTS))expect(measure(t,played(t.run,NOW,s=>{s.summary.shots=0;s.summary.heads=0;})),t.id).toBeNull();
  });
});

describe('around the training',()=>{
  it('borrows the conditions and gives the player\'s own back',()=>{
    useApp.setState({mode:'tracking',weapon:'sheriff',settings:{...DEFAULT_SETTINGS,duration:90,targetSize:1.6,practiceMap:'split'}});
    startProblemRun('t',TESTS.operator.run);
    expect(useApp.getState()).toMatchObject({screen:'training',weapon:'operator',sessionOptions:{exercise:{kind:'exposure'}}});
    useApp.getState().menu();
    expect(useApp.getState()).toMatchObject({mode:'tracking',weapon:'sheriff',settings:{duration:90,targetSize:1.6,practiceMap:'split'}});
  });
  it('keeps an exercise under its conditions on its result, so it can start again there',async()=>{
    useApp.setState({weapon:'sheriff',settings:{...DEFAULT_SETTINGS,duration:90,practiceMap:'split'}});
    startProblemRun('t',TESTS.operator.run);
    const {settings,mode,weapon,sessionOptions}=useApp.getState();
    await useApp.getState().finish(new Simulation(mode,weapon,settings,validateSessionOptions(sessionOptions)).snapshot(),true);
    expect(useApp.getState()).toMatchObject({screen:'training',weapon:'operator',settings:{practiceMap:settings.practiceMap,duration:settings.duration}});
    useApp.getState().menu();
    expect(useApp.getState()).toMatchObject({drill:null,weapon:'sheriff',settings:{duration:90,practiceMap:'split'}});
  });
  it('reads back only usable saved cases',()=>{
    const good:ProblemCase={id:'a',problem:'spray',said:'x',createdAt:1,minutes:10,cause:'long',results:[{session:'s',at:2,bots:'normal',result:{kind:'value',value:.5}}]};
    expect(readProblems({version:1,cases:[good,{id:'b',problem:'gone',createdAt:1},{...good,minutes:9999,cause:'no',results:[{}]},null]}).cases)
      .toEqual([good,{id:'a',problem:'spray',said:'x',createdAt:1,minutes:60,results:[]}]);
    for(const raw of [null,[],{version:2,cases:[good]},'x'])expect(readProblems(raw).cases).toEqual([]);
  });
  it('follows the player to another browser with the results of both',async()=>{
    const {applyEntries,mergeEntries}=await import('../app/sync/entries'),name='store/valoprac-problems-v1';
    const result=(session:string,at:number)=>({session,at,bots:'normal',result:{kind:'value' as const,value:at/10}});
    const one=(id:string,createdAt:number,...results:ReturnType<typeof result>[]):ProblemCase=>({id,problem:'spray',said:'x',createdAt,minutes:10,results});
    const saved=(...cases:ProblemCase[])=>JSON.stringify({version:1,cases});
    const merged=mergeEntries({[name]:saved(one('a',1,result('s1',1),result('s3',3)))},{[name]:saved(one('b',2),one('a',1,result('s1',1),result('s2',2)))},{});
    applyEntries(merged,()=>{});
    expect(useProblems.getState().cases).toEqual([one('b',2),one('a',1,result('s1',1),result('s2',2),result('s3',3))]);
    useProblems.setState({cases:[],active:null});
  });
  it('has its own address and a place among the training views',async()=>{
    expect(parseRoute('/coach.html')).toEqual({screen:'menu',activeTab:'coach'});expect(TAB_PATHS.coach).toBe('/coach.html');
    expect(renderToStaticMarkup(<TrainingViews current="coach"/>)).toContain('AI 코치에게 묻기');
    expect(renderToStaticMarkup(<ProblemCoach/>)).toContain('고민 적기');
    await setLocale('en');clearMissingTranslations();
    renderToStaticMarkup(<TrainingViews current="coach"/>);translateText('AI 코치는 아직 한국어로만 대화할 수 있습니다.');
    expect(missingTranslations()).toEqual([]);
  });
  it('shows causes, fixes, the test and the routine of a case',()=>{
    const html=renderToStaticMarkup(<ProblemCard c={{id:'a',problem:'hold',said:'',createdAt:NOW,minutes:15,results:[]}} history={[]} onCause={()=>{}}/>);
    for(const part of ['예상 원인','이렇게 고쳐 보세요','테스트','오늘의 루틴','대기샷 10라운드','지금 상태 재기'])expect(html).toContain(part);
  });
});
