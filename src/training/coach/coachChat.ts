import {DRILLS,type ChatReply,type UiAction,type ValopracAI} from '@valoprac/ai';
import {useApp} from '../../app/store';
import type {Settings} from '../../engine/types';
import {getThemeState,setThemePreference} from '../../ui/theme/theme';
import {SETTINGS_TAB_LABELS,requestSetting} from '../../ui/settingsIndex';
import {TAB_PATHS} from '../../app/navigation';
import {REVIEW_LAB_URL} from '../../ui/reviewLabTransfer';
import {guidePath,learnHistory,loadCoach,readCard,saveCoach,type CoachCard} from './aiCoach';
import {coachChange,coachValues,settingPlace,type CoachChange,type CoachValues} from './coachSettings';
import {CHALLENGE_PANEL} from './coachPlaces';
import {startNamedRun} from './coachRuns';
import {coachDrill,coachTraining,type CoachStart} from './coachTraining';
import {useProblems} from './problems/useProblems';
import {isHoldMap} from '../../config/mapCourses';
import {useRanking} from '../../ranking/useRanking';
import {useWelcome} from '../../app/welcome';
import {holdOptions} from '../hold/holdTypes';
import {hasMouse} from '../../app/inputDevice';

/**
 * 13.49: what the chat window does with the assistant's answers. The assistant only proposes; every action is checked
 * here and carried out through the same store calls as the site's own buttons. Runs in the browser; nothing is sent.
 */
export interface ChatLink {href:string;label:string}
/** Something the coach can do, with a line to say for it. */
export interface ChatExample {what:string;say:string}
export interface ChatAnswer {text:string;examples?:ChatExample[];card:CoachCard|null;quick:string[];notes:string[];link:ChatLink|null;/** The screen changed. */moved:boolean}
interface Done {notes:string[];link:ChatLink|null;moved:boolean}

const QUESTIONS:Record<Extract<UiAction,{type:'askAI'}>['intent'],string>={performance:'내 약점 분석해줘',plan:'오늘 훈련 계획 짜줘',progress:'훈련 진행 상황 알려줘',
  bot_status:'지금 봇 난이도 어때',bot_harder:'봇 더 어렵게 해줘',bot_easier:'봇 더 쉽게 해줘'};
const now=():CoachValues=>{const {settings,weapon}=useApp.getState();return{settings,weapon,theme:getThemeState().preference};};

async function ready():Promise<ValopracAI>{
  const ai=loadCoach();
  if(!useApp.getState().history.length)await useApp.getState().refreshHistory();
  if(learnHistory(ai,useApp.getState().history))saveCoach(ai);
  return ai;
}
/** What changes that moved more than one setting replaced, oldest first, so that taking one back also brings back hand-picked values. */
let replaced:{key:string;value:unknown;patch:Partial<Settings>}[]=[];
const REPLACED_KEPT=20;
function applyChange(key:string,change:CoachChange,restores=false){
  const app=useApp.getState();
  if('patch' in change){
    const {settings}=app,keys=Object.keys(change.patch) as (keyof Settings)[];
    if(restores){
      const at=replaced.map(r=>r.key===key&&r.value===change.patch[key as keyof Settings]).lastIndexOf(true);
      app.updateSettings(at<0?change.patch:replaced[at].patch);
      if(at>=0)replaced=replaced.slice(0,at);
      return;
    }
    if(keys.length>1)replaced=[...replaced,{key,value:settings[key as keyof Settings],patch:Object.fromEntries(keys.map(k=>[k,settings[k]]))}].slice(-REPLACED_KEPT);
    app.updateSettings(change.patch);
  }else if('weapon' in change)app.setWeapon(change.weapon);
  else setThemePreference(change.theme);
}
/** Every training runs under borrowed conditions: the player's own settings and weapon come back when it ends. */
function begin(action:CoachStart):Done|null{
  const app=useApp.getState();
  if(startNamedRun(action.settings.practiceMap))return{notes:[],link:null,moved:true};
  const drill=action.type==='startDrill'?action.drillId:null,training=action.type==='startDrill'?coachDrill(action):coachTraining(action,app.settings);
  if(!training)return null;
  const {mode,settings,notes}=training,options=drill?{coach:{version:1 as const,drill}}:isHoldMap(settings.practiceMap??'range')?{hold:holdOptions(app.history,{...app.settings,...settings})}:{};
  app.startBorrowed({id:drill??'chat',mode,settings,options,...(training.weapon?{weapon:training.weapon}:{})});
  return{notes,link:null,moved:true};
}
/** Null when this site has nothing for the action. */
function carryOut(action:UiAction,restores=false):Done|null{
  const app=useApp.getState(),done=(more:Partial<Done>={}):Done=>({notes:[],link:null,moved:false,...more});
  switch(action.type){
    case 'startDrill':case 'startMode':return begin(action);
    case 'setSetting':{const change=coachChange(action.key,action.value,now());if(!change)return null;
      const manual=!restores&&action.key==='defenderSkill'&&app.settings.defenderAuto;
      applyChange(action.key,change,restores);return done({notes:manual?['봇 실력 자동 조절은 껐어요.']:[]});}
    case 'openSetting':{
      const place=settingPlace(action.key);
      if(!place){app.setTab('settings');return done({moved:true});}
      if('page' in place){app.setTab(place.page);return done({moved:true,notes:place.page==='training'?['훈련 화면의 ‘훈련 조건’에 있어요.']:[]});}
      app.setTab('settings',place.entry.tab);requestSetting(place.entry);
      return done({moved:true,notes:[`설정 → ${SETTINGS_TAB_LABELS[place.entry.tab]}에 있어요.`]});
    }
    case 'openPage':{
      const tab=({home:'training',settings:'settings',history:'history',scenarioEditor:'tools'} as const)[action.page as 'home'];
      if(tab){app.setTab(tab);return done({moved:true});}
      if(action.page==='reviewLab')return done({link:{href:REVIEW_LAB_URL,label:'복기 연구실 열기'}});
      // Opened, never started: a ranked run uses up one of the day's three.
      if(action.url?.endsWith(CHALLENGE_PANEL)){
        // The first visit's steps stand in the training page's place.
        useWelcome.getState().close();useRanking.setState({shown:true});app.setTab('training');return done({moved:true});
      }
      const guide=guidePath(action.url),own=Object.entries(TAB_PATHS).find(([,path])=>path===guide)?.[0] as keyof typeof TAB_PATHS|undefined;
      if(own){app.setTab(own);return done({moved:true});}
      return guide?done({link:{href:guide,label:'안내 문서 열기'}}):null;
    }
    // The answer already holds the article.
    case 'openHelp':return done();
    default:return null;
  }
}
function carryOutAll(actions:readonly UiAction[],restores=false):Done{
  const all:Done={notes:[],link:null,moved:false};
  for(const action of actions){
    const done=carryOut(action,restores);
    if(done){all.notes.push(...done.notes);all.link=done.link??all.link;all.moved||=done.moved;}
    else all.notes.push('이 부분은 여기서 바로 할 수 없어요.');
  }
  return all;
}
/** Long or structured answers are drawn as a card; a sentence or two stays a sentence. */
const structured=(reply:ChatReply)=>!!reply.ui&&(reply.text.includes('\n')||reply.text.length>=220);

export async function askCoach(message:string):Promise<ChatAnswer>{
  const ai=await ready(),reply=await ai.chat(message,{current:coachValues(now())}),done=carryOutAll(reply.actions??[],reply.intent==='followup');
  saveCoach(ai);
  // The problem coach's own page answers, and keeps the case with its routine and tests.
  if(reply.intent==='site_problem'||reply.parts?.some(p=>p.intent==='site_problem'))useProblems.getState().say(message,useApp.getState().history);
  if(reply.intent==='abilities')return{text:'이런 걸 할 수 있어요. 눌러 보거나 직접 말해 보세요. “되돌려줘”, “조금 더”, “그걸로 시작”처럼 이어서 말해도 돼요.',card:null,
    examples:ai.agent.abilities.flatMap(a=>a.offer?[{what:a.offer[0],say:a.offer[1]}]:[]),quick:[],...done};
  return{text:reply.text,card:structured(reply)?readCard(reply.ui!.program):null,quick:reply.quick??[],...done};
}

/** A button on a card. Some of them are questions: those come back as text to ask. */
export function pressCoachCommand(commandId:string):{ask:string}|Done{
  const ai=loadCoach(),command=ai.commands.get(commandId),action=command?.action;
  if(!command||!action)return{notes:[],link:null,moved:false};
  if(action.type==='askAI')return{ask:QUESTIONS[action.intent]};
  if(action.type==='openHelp')return{ask:command.title};
  ai.recordCommandUse(commandId);saveCoach(ai);
  return carryOutAll([action]);
}

/** The start button of a practice on a card. */
export function startCoachDrill(drillId:string):Done{
  const drill=DRILLS.find(d=>d.id===drillId);
  return drill&&begin({type:'startDrill',drillId,mode:drill.mode,settings:{...drill.settings}})||{notes:[],link:null,moved:false};
}

export interface ChatOpening {text:string;quick:string[]}
/** First words: what was left to do, or what fits this player's records. */
export async function openCoachChat(back=false):Promise<ChatOpening>{
  const ai=await ready(),next=ai.suggestions()[0];
  if(next?.id==='chat:next')return{text:`${next.title}. 이어서 할까요?`,quick:['다음','내 진행 상황 어때?']};
  if(back)return{text:'방금 훈련 기록도 봤어요. 결과를 풀어 드릴까요?',quick:['방금 판 어땠어?','이제 뭐 하면 좋아?']};
  return ai.records.length
    ?{text:'기록을 보고 답하고, 설정을 바꾸고, 훈련을 열어 드려요. 무엇을 할까요?',
      quick:['방금 판 어땠어?','내 약점 분석해줘','30분 있는데 뭐 연습할까','뭐 할 수 있어?']}
    :{text:'설정을 바꾸고 훈련을 열어 드려요. 훈련을 한 번 마치면 기록도 분석해요.',quick:['오늘 뭐 연습할까',hasMouse()?'헤드샷 1분 시작해줘':'잘 안되는 점이 있어','뭐 할 수 있어?']};
}
