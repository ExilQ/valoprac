import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {homeFor,useWelcome,WELCOME_DRILL,WELCOME_KEY} from '../app/welcome';
import {detectMouse,hasMouse} from '../app/inputDevice';
import {applyEntries,PREFERENCES,openChoices} from '../app/sync/entries';
import {DEFAULT_SETTINGS} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import type {SessionData} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import {challengeFromSession} from '../training/challenge/challenge';
import {drillConditions} from '../training/coach/drillConditions';
import {ChallengeInvite,useChallenge} from '../ui/ChallengeCard';
import {Home} from '../ui/Home';
import {PhoneHome,PhoneStage} from '../ui/PhoneHome';
import {Results} from '../ui/Results';
import {SettingsPanel} from '../ui/SettingsPanel';
import {Welcome} from '../ui/Welcome';
import {strength} from '../ui/welcomeStrength';

const app=useApp.getState(),welcome=useWelcome.getState();
const storage=new Map<string,string>();
/** Static rendering reads the initial state, so a test's state goes there too. */
const sync=()=>{Object.assign(useApp.getInitialState(),useApp.getState());Object.assign(useWelcome.getInitialState(),useWelcome.getState());};
const html=(node:React.ReactElement)=>{sync();return renderToStaticMarkup(node);};
const originalApp={...useApp.getInitialState()},originalWelcome={...useWelcome.getInitialState()};
beforeEach(()=>{storage.clear();vi.stubGlobal('localStorage',{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>{storage.set(k,v);},removeItem:(k:string)=>{storage.delete(k);
 }});});
afterEach(async()=>{
 Object.assign(useApp.getInitialState(),originalApp);Object.assign(useWelcome.getInitialState(),originalWelcome);
 useWelcome.setState({...welcome,seen:false},true);useApp.setState({...app},true);useChallenge.setState({challenge:null,error:''});
 vi.unstubAllGlobals();detectMouse();await setLocale('ko');clearMissingTranslations();});
function device(precise:boolean){
 const moves=new Set<(e:{pointerType:string})=>void>();
 vi.stubGlobal('window',{matchMedia:()=>({matches:precise,addEventListener(){}}),addEventListener:(_:string,f:never)=>moves.add(f),removeEventListener:(_:string,f:never)=>moves.delete(f),
  location:{origin:'https://valoprac.trade',href:'https://valoprac.trade/versus.html#versus=ABC234',hash:'',pathname:'/',search:''},history:{pushState(){},replaceState(){},state:null},
   dispatchEvent(){}});
 detectMouse();return(pointerType:string)=>moves.forEach(f=>f({pointerType}));
}
function session(patch:Partial<SessionData['summary']>={}):SessionData{
 const {mode,weapon,settings}=useApp.getState(),s={...new Simulation(mode,weapon,settings).snapshot(),id:'trial',createdAt:Date.now()} as SessionData;
 s.sessionOptions={coach:{version:1,drill:WELCOME_DRILL}};s.duration=60;s.summary={...s.summary,shots:60,heads:30,eliminations:24,headshotAccuracy:50,hitAccuracy:75,firstShotHeadshot:40,...patch};
  return s;
}

describe('who sees the first-visit guide',()=>{
 const fresh={seen:false,reopened:false};
 it('greets only a new player who came on their own',()=>{
  expect(homeFor(fresh,'ready',0,false)).toBe('welcome');
  expect(homeFor(fresh,'loading',0,false)).toBe('wait');
  expect(homeFor(fresh,'ready',1,false)).toBe('menu');
  expect(homeFor(fresh,'ready',0,true)).toBe('menu');
  expect(homeFor(fresh,'failed',0,false)).toBe('menu');
  expect(homeFor({seen:true,reopened:false},'ready',0,false)).toBe('menu');
  expect(homeFor({seen:true,reopened:true},'ready',9,true)).toBe('welcome');
 });
 it('counts anyone with records as seen, also after the records are deleted',()=>{
  useApp.setState({history:[session()]});expect(useWelcome.getState().seen).toBe(true);expect(storage.get(WELCOME_KEY)).toBe('1');
  useApp.setState({history:[]});expect(homeFor(useWelcome.getState(),'ready',0,false)).toBe('menu');
 });
 it('follows the linked account and never asks which side to keep',()=>{
  expect(PREFERENCES.some(p=>p.key===WELCOME_KEY)).toBe(true);
  const entry={['store/'+WELCOME_KEY]:'1'};applyEntries(entry,()=>{});
  expect(useWelcome.getState().seen).toBe(true);expect(storage.get(WELCOME_KEY)).toBe('1');expect(openChoices(entry,entry)).toEqual([]);
 });
});

describe('the way through the guide',()=>{
 it('shows the sensitivity, then the trial, and can be skipped at both',()=>{
  useApp.setState({records:'ready'});
  let page=html(<Home/>);expect(page).toContain('내 감도 맞추기');expect(page).toContain('건너뛰기');expect(page).toContain('aria-label="발로란트 감도"');
  useWelcome.getState().setStep('trial');page=html(<Home/>);expect(page).toContain('1분 체험 시작');expect(page).toContain('건너뛰기');
  useWelcome.getState().close();page=html(<Home/>);expect(page).toContain('오늘의 훈련');expect(page).not.toContain('건너뛰기');expect(storage.get(WELCOME_KEY)).toBe('1');
 });
 it('runs one minute of the coach and gives the player back their own conditions',async()=>{
  expect(drillConditions(WELCOME_DRILL)).toMatchObject({mode:'precision',settings:{duration:60,targetCount:5,behavior:'stationary'}});
  const own={...useApp.getState().settings,duration:120,targetCount:9};useApp.setState({settings:own});
  useWelcome.getState().startTrial();expect(useApp.getState()).toMatchObject({screen:'training',mode:'precision'});
  await useApp.getState().finish(session());
  expect(useApp.getState().screen).toBe('results');expect(useWelcome.getState()).toMatchObject({session:'trial',running:false,seen:true});
  expect(useApp.getState().settings).toMatchObject({duration:120,targetCount:9});
  const page=html(<Results/>);expect(page).toContain('첫 훈련을 마쳤습니다');expect(page).toContain('오늘의 훈련 시작');expect(page).not.toContain('코치 훈련 목표');
 });
 it('returns to the trial step when the trial is left without a result, and later runs of the drill are ordinary',async()=>{
  useApp.setState({records:'ready'});useWelcome.getState().setStep('trial');useWelcome.getState().startTrial();useApp.getState().menu();
  expect(useWelcome.getState()).toMatchObject({running:false,seen:false});expect(html(<Home/>)).toContain('1분 체험 시작');
  useApp.getState().startDrill(WELCOME_DRILL);await useApp.getState().finish(session());
  expect(useWelcome.getState().session).toBeNull();expect(html(<Results/>)).not.toContain('첫 훈련을 마쳤습니다');
 });
 it('offers the trial again when nothing was hit',async()=>{
  useWelcome.getState().startTrial();await useApp.getState().finish(session({shots:0,eliminations:0,headshotAccuracy:0,hitAccuracy:0,firstShotHeadshot:0}));
  const page=html(<Results/>);expect(page).toContain('1분 체험 다시 하기');expect(page).toContain('훈련장으로 가기');
 });
 it('praises the best rate, and does not dress up a modest one',()=>{
  const s={shots:60,eliminations:20,headshotAccuracy:20,hitAccuracy:50,firstShotHeadshot:20};
  expect(strength(s)).toEqual({kind:'started',value:20});
  expect(strength({...s,headshotAccuracy:45})).toEqual({kind:'headshot',value:45});
  expect(strength({...s,headshotAccuracy:45,firstShotHeadshot:60})).toEqual({kind:'firstShot',value:60});
  expect(strength({...s,shots:4,hitAccuracy:100})).toEqual({kind:'started',value:20});
  expect(strength({...s,eliminations:0})).toBeNull();
 });
 it('opens again from the settings page, but not from a paused training',()=>{
  expect(html(<SettingsPanel initialTab="general" routed/>)).toContain('안내 다시 보기');
  const paused=html(<SettingsPanel initialTab="general"/>);expect(paused).toContain('첫 방문 안내');expect(paused).not.toContain('안내 다시 보기');
  useWelcome.setState({seen:true});useWelcome.getState().reopen();useApp.setState({records:'ready'});expect(html(<Home/>)).toContain('내 감도 맞추기');
 });
});

describe('without a mouse',()=>{
 it('is decided by the pointer: a finger never counts, a real mouse does at once and stays',()=>{
  const move=device(false);expect(hasMouse()).toBe(false);
  move('touch');move('pen');expect(hasMouse()).toBe(false);
  move('mouse');expect(hasMouse()).toBe(true);
  device(true);expect(hasMouse()).toBe(true);
 });
 it('puts what a phone can do in place of starting a training',()=>{
  device(false);useApp.setState({records:'ready'});const page=html(<Home/>);
  for(const text of ['링크 복사','훈련 기록','주간 리포트','리플레이','AI 코치에게 묻기','조준선 만들기','훈련 소개와 사용 방법'])expect(page).toContain(text);
  for(const text of ['훈련 시작','오늘의 훈련 시작','건너뛰기','type="email"'])expect(page).not.toContain(text);
 });
 it('sends a challenge on instead of starting it',()=>{
  device(false);const challenge=challengeFromSession({...session(),sessionOptions:undefined,settings:DEFAULT_SETTINGS})!;useChallenge.setState({challenge});
  Object.assign(useChallenge.getInitialState(),{challenge});
  const page=html(<ChallengeInvite/>);expect(page).toContain('링크 복사');expect(page).not.toContain('같은 조건으로 도전');
  Object.assign(useChallenge.getInitialState(),{challenge:null});
 });
});

it('is complete in English',async()=>{
 await setLocale('en');clearMissingTranslations();
 html(<Welcome/>);useWelcome.setState({step:'trial'});html(<Welcome/>);html(<SettingsPanel initialTab="general" routed/>);html(<SettingsPanel initialTab="general"/>);
 useWelcome.getState().startTrial();await useApp.getState().finish(session());
 for(const patch of [{},{headshotAccuracy:90},{hitAccuracy:100,headshotAccuracy:0,firstShotHeadshot:0},{shots:2},
  {eliminations:0}]){useApp.setState({result:{...session(),summary:{...session().summary,...patch}}});html(<Results/>);}
 const history=[session()];device(false);html(<PhoneHome/>);useApp.setState({history});html(<PhoneHome/>);html(<PhoneStage versus/>);html(<PhoneStage versus={false}/>);
  html(<SettingsPanel initialTab="general"/>);
 expect(missingTranslations()).toEqual([]);
});
