import {useApp} from '../../app/store';
import {TACTICAL_COURSES} from '../../config/mapCourses';
import type {Settings} from '../../engine/types';
import {DEATHMATCH_BOTS,DEATHMATCH_TITLE,isDeathmatchBots} from '../deathmatch/deathmatchTypes';
import {CLUTCH_BOTS,CLUTCH_TITLE,isClutchBots} from '../clutch/clutchTypes';
import {isClutchMap} from '../clutch/clutchStarts';
import {LISTEN_DRILL,LISTEN_TITLE} from '../listen/listenTypes';
import {isSiteMap} from '../site/siteLayouts';
import {SITE_BOTS,SITE_TITLES,isSiteBots,type SiteTask} from '../site/siteTypes';
import {isSmokeMap} from '../smoke/smokeLanes';
import {SMOKE_BOTS,SMOKE_TITLES,isSmokeBots,type SmokeTask} from '../smoke/smokeTypes';
import {taskFor,weaponTask,type WeaponTaskId} from '../weaponTasks/conditions';
import {openRun} from './problems/problemRun';
import {STEPS,TESTS} from './problems/runs';
import type {ProblemRun} from './problems/types';

/** 13.49: the site's own trainings, for the chat to start by name. Each starts as its button on the training page does. */
interface NamedRun {id:string;said:RegExp;title:string;
  /** What it trains, for "~이 뭐야?". */
  what?:string;
  /** The numbers of bots it can be played with. */
  bots?:readonly number[];start:(bots:number|null)=>void}
type Map=Settings['practiceMap'];
const app=()=>useApp.getState();
/** The map of the last session of that kind, or the first one that has it, as the training page picks it. */
const mapOf=(last:string|undefined,fits:(map:string)=>boolean)=>(last&&fits(last)?last:TACTICAL_COURSES.find(c=>fits(c.id))!.id) as Map;

const task=(id:WeaponTaskId,said:RegExp):NamedRun=>({id:`task-${id}`,said,title:weaponTask(id).title,what:weaponTask(id).how,start:()=>app().startWeaponTask(id)});
const site=(id:SiteTask,said:RegExp,what:string):NamedRun=>({id:`site-${id}`,said,title:SITE_TITLES[id],what,bots:SITE_BOTS[id],start:bots=>{
  const last=app().history.find(h=>h.site)?.site,count=bots??(last?.task===id?last.bots:null);
  app().startSite(mapOf(last?.map,isSiteMap),id,isSiteBots(id,count)?count:SITE_BOTS[id][0]);
}});
const smoke=(id:SmokeTask,said:RegExp,what:string):NamedRun=>({id:`smoke-${id}`,said,title:SMOKE_TITLES[id],what,bots:SMOKE_BOTS,start:bots=>{
  const last=app().history.find(h=>h.smoke)?.smoke,count=bots??last?.bots;
  app().startSmoke(mapOf(last?.map,isSmokeMap),id,isSmokeBots(count)?count:1);
}});
const run=(id:string,said:RegExp,title:string,opens:ProblemRun,what?:string):NamedRun=>({id,said,title,...(what?{what}:{}),start:()=>openRun(title,opens)});

/** The first one named wins, so the narrower names come first. */
const RUNS:readonly NamedRun[]=[
  {id:'skill-test',said:/(실력|에임)\s*(측정|테스트|검사|진단)/,title:'실력 측정',what:'같은 조건으로 여섯 가지 기술을 재서 예전 결과와 비교해요.',start:()=>app().startSkillTest()},
  {id:'clutch',said:/클러치|1\s*(대|vs|:)\s*[2-4](?!\d)|일대(이|삼|사)/i,title:CLUTCH_TITLE,what:'혼자 남은 상황에서 나를 찾아다니는 봇 2~4명을 한 명씩 끊어 싸워요.',bots:CLUTCH_BOTS,start:bots=>{
    const last=app().history.find(h=>h.clutch)?.clutch,count=bots??last?.bots;
    app().startClutch(mapOf(last?.map,isClutchMap),isClutchBots(count)?count:2);
  }},
  {id:'deathmatch',said:/데스\s*매치|데매/,title:DEATHMATCH_TITLE,what:'쓰러져도 계속 돌아오는 봇들과 시간이 끝날 때까지 싸워요.',bots:DEATHMATCH_BOTS,start:bots=>{
    const last=app().history.find(h=>h.deathmatch)?.deathmatch,count=bots??last?.bots;
    app().startDeathmatch(mapOf(last?.map,isClutchMap),isDeathmatchBots(count)?count:3,last?.minutes??5);
  }},
  site('retake',/탈환|리테이크|거점\s*(을\s*)?되찾|해체/,'봇이 차지한 거점에 들어가 신호기를 끄는 훈련이에요.'),
  site('defend',/(거점|사이트)\s*(을\s*)?(방어|수비|지키|막|훈련|연습)|설치\s*(를\s*)?막/,'두 진입로 가운데 하나로 들어오는 봇을 알아차리고 막아요.'),
  run('flash-dodge',/(플래시|플래쉬|섬광)\s*(회피|피하기)/,'플래시 회피',TESTS.flash.run,TESTS.flash.how),
  smoke('flash',/섬광|플래시|플래쉬/,'모서리에서 날아오는 섬광을 피하고, 바로 뒤따라 나오는 봇과 싸워요.'),
  smoke('exit',/(연막|스모크)\s*(에서|뚫고)\s*나오/,'연막을 뚫고 나오는 봇을 보이는 순간 쏴요.'),
  smoke('edge',/연막|스모크/,'연막 가장자리에 조준을 두고 나오는 봇을 먼저 쏴요. 총알은 연막을 지나가요.'),
  {id:'listen',said:/소리(로|만)?\s*(듣고\s*)?(위치|방향)?\s*(를\s*)?(맞히|맞추|찾)|청음|(발소리|소리)\s*(듣기|구분)?\s*(훈련|연습)/,title:LISTEN_TITLE,what:'벽 너머 소리를 듣고 방향과 거리, 층을 맞혀요.',start:()=>app().startDrill(LISTEN_DRILL)},
  task('sniper',/(저격총?|스나|스나이퍼|오퍼)\s*(의\s*)?과제|한\s*발\s*끊기/),
  task('rifle',/(소총|라이플)\s*(의\s*)?과제|조준\s*옮기기/),
  task('sidearm',/(권총|피스톨)\s*(의\s*)?과제/),
  task('close',/(근거리|샷건|산탄총|기관단총)\s*(의\s*)?과제/),
  run('braking',/브레이킹|카운터\s*스트레/,TESTS.braking.title,TESTS.braking.run),
  run('flick',/플릭/,STEPS.flickPlaza.title,STEPS.flickPlaza.run,STEPS.flickPlaza.how),
  run('micro',/미세\s*조정/,STEPS.microLane.title,STEPS.microLane.run,STEPS.microLane.how),
  run('preaim',/프리\s*에임/,STEPS.preaim.title,STEPS.preaim.run,STEPS.preaim.how),
  run('angles',/각\s*체크\s*정원|클리어링/,STEPS.angles.title,STEPS.angles.run,STEPS.angles.how),
  run('vertical',/수직\s*각?|고저차/,'수직 각체크 훈련',{kind:'training',training:'vertical'},'계단과 고저차에서 달라지는 머리 높이를 확인하며 각을 열어요.'),
  run('mixed',/복합\s*전술/,'복합 전술 훈련',{kind:'training',training:'mixed'},'고저차와 여러 진입로를 한 번에 다뤄요.'),
  run('exposure',/노출\s*반응/,'노출 반응',TESTS.exposure.run,TESTS.exposure.how),
  run('warmup',/워밍\s*업|몸\s*풀기/,'1분 워밍업',TESTS.crossing.run,TESTS.crossing.how),
];
const BOTS=/([1-5])\s*(명|마리|봇)|1\s*(?:대|vs|:)\s*([2-4])/i;
export interface RunChoice {id:string;title:string;what:string|null;bots:number|null;/** A number of bots that was asked for and does not exist here. */refused:readonly number[]|null}
export function namedRun(text:string):RunChoice|null{
  // "무기별 과제": the one for the gun in hand.
  const byGun=/무기(별)?\s*과제/.test(text)?`task-${taskFor(app().weapon)?.id??'rifle'}`:null;
  const found=RUNS.find(r=>byGun?r.id===byGun:r.said.test(text));if(!found)return null;
  const said=BOTS.exec(text),count=said&&found.bots?Number(said[1]??said[3]):null,fits=count===null||found.bots!.includes(count);
  return{id:found.id,title:found.title,what:found.what??null,bots:fits?count:null,refused:fits?null:found.bots!};
}
/** A start action can only name a map, so a named training travels in its place. */
const PREFIX='run:';
export const runKey=(id:string,bots:number|null)=>`${PREFIX}${id}:${bots??''}`;
/** Starts the training a key names; false when it names none. */
export function startNamedRun(key:unknown):boolean{
  if(typeof key!=='string'||!key.startsWith(PREFIX))return false;
  const [,id,bots]=key.split(':'),found=RUNS.find(r=>r.id===id);
  found?.start(bots?Number(bots):null);
  return !!found;
}
