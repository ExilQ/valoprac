import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {encodeReplay} from '../engine/replay/codec';
import type {ReplayRecording} from '../engine/replay/types';
import {CURRENT_SIMULATION_RULES} from '../engine/simulation/rules';
import type {SessionData,Settings} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale,translateText} from '../i18n/locale';
import {RankingApi,RankingError,type BoardAnswer} from '../ranking/api';
import {canPlay,CHALLENGE_CONDITIONS,CHALLENGE_TASKS,challengeDay,challengeSettings,challengeTask,dayBefore,dayEnd,
 isDay,keepsConditions,planDay,standing,type ChallengeDay} from '../ranking/challenge';
import {nameProblem,nameSkeleton} from '../ranking/names';
import {CHALLENGE_DRILL,createRanking,parseIdentity,RANKING_STORAGE_KEY,useRanking,type OutcomeState} from '../ranking/useRanking';
import {verifyFile,verifyRecording} from '../ranking/verify';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {useApp} from '../app/store';
import {ChallengeOutcome} from '../ui/ChallengeOutcome';
import {TodayChallenge} from '../ui/TodayChallenge';
import {playChallenge} from './support/challengePlayer';

const saved=new Map<string,string>();
beforeEach(()=>{saved.clear();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
 getItem:(k:string)=>saved.get(k)??null,setItem:(k:string,v:string)=>{saved.set(k,v);},removeItem:(k:string)=>{saved.delete(k);}}});});
afterEach(async()=>{Reflect.deleteProperty(globalThis,'localStorage');await setLocale('ko');clearMissingTranslations();});
const SEED=20261224,dayOf=(task:string):ChallengeDay=>({day:'2026-12-24',conditions:CHALLENGE_CONDITIONS,task,rules:CURRENT_SIMULATION_RULES});
const played=new Map<string,ReplayRecording>();
const run=(task='exposure')=>{if(!played.has(task))played.set(task,playChallenge(dayOf(task),SEED).recording);return structuredClone(played.get(task)!);};

describe('the day',()=>{
 it('starts at midnight in Korea and gives everyone the next task in turn',()=>{
  expect(challengeDay(Date.parse('2026-12-24T14:59:59Z'))).toBe('2026-12-24');expect(challengeDay(Date.parse('2026-12-24T15:00:00Z'))).toBe('2026-12-25');
  expect(dayEnd('2026-12-24')).toBe(Date.parse('2026-12-24T15:00:00Z'));expect(dayBefore('2027-01-01')).toBe('2026-12-31');
  const tasks=['24','25','26','27','28'].map(d=>planDay('2026-12-'+d).task);expect(new Set(tasks).size).toBe(CHALLENGE_TASKS.length);
  expect(isDay('2026-02-30')).toBe(false);expect(canPlay({...planDay('2026-12-24'),conditions:99})).toBe(false);
 });
 it('has tasks whose settings the site keeps as they are, whatever was trained before',()=>{
  for(const task of CHALLENGE_TASKS){
   expect(validateSessionOptions(task.options)).toEqual(task.options);
   const fixed=challengeSettings(task,SEED),mine=sanitizeSettings({...DEFAULT_SETTINGS,sensitivity:1.7,practiceMap:'site',eliminationRule:'any',...fixed} as Settings);
   expect(keepsConditions(mine,fixed),task.id).toBe(true);expect(mine.sensitivity).toBe(1.7);
  }
 });
});

describe('checking a run',()=>{
 it.each(CHALLENGE_TASKS.map(t=>t.id))('gives the same score again: %s',task=>{
  const recording=run(task),verdict=verifyRecording(recording,dayOf(task),SEED);
  expect(verdict).toMatchObject({ok:true,run:{score:recording.final.score,signals:[]}});
 },30_000);
 it('refuses changed scores, inputs, conditions and versions',async()=>{
  const refused=(change:(r:ReplayRecording)=>void)=>{const r=run();change(r);const v=verifyRecording(r,dayOf('exposure'),SEED);return v.ok?'ok':v.reason;};
  expect(refused(r=>{r.final.score+=1;})).toBe('mismatch');
  expect(refused(r=>{const i=r.commands.findIndex((c,at)=>at>3000&&c[0]===1);(r.commands[i] as number[])[1]+=25;})).toBe('mismatch');
  expect(refused(r=>{r.header.initial.settings.targetSize=2;})).toBe('conditions');
  expect(refused(r=>{r.header.initial.weapon='operator';})).toBe('conditions');
  expect(refused(r=>{r.header.initial.options={exercise:{...r.header.initial.options!.exercise!,exposureSeconds:1.6} as never};})).toBe('conditions');
  expect(refused(r=>{r.header.gameVersion='11.0.0';})).toBe('version');
  expect(refused(r=>{r.commands.splice(500,0,[5,{eliminationRule:'any'}] as never);})).toBe('conditions');
  expect(verifyRecording(run(),dayOf('wide'),SEED)).toEqual({ok:false,reason:'conditions'});expect(verifyRecording(run(),dayOf('exposure'),SEED+1)).toEqual({ok:false,reason:'conditions'});
  expect(await verifyFile(new Uint8Array([31,139,0,1]),dayOf('exposure'),SEED)).toEqual({ok:false,reason:'file'});
  expect((await verifyFile(await encodeReplay(run()),dayOf('exposure'),SEED)).ok).toBe(true);
 },30_000);
 it('accepts the player\'s own settings, refuses leaving the spot, and marks a program',()=>{
  const day=dayOf('exposure'),own=playChallenge(day,SEED,{personal:{sensitivity:.9,volume:.2,adsMode:'hold'} as Partial<Settings>}).recording;
  expect(verifyRecording(own,day,SEED).ok).toBe(true);
  expect(verifyRecording(playChallenge(day,SEED,{walk:true}).recording,day,SEED)).toEqual({ok:false,reason:'conditions'});
  expect(verifyRecording(playChallenge(day,SEED,{aimer:'program'}).recording,day,SEED)).toMatchObject({ok:true,run:{signals:expect.arrayContaining(['snap'])}});
 },30_000);
 it('plays standing: the page drops the movement keys only',()=>{
  expect(standing({forward:1,strafe:-1,walk:true,crouch:true,jump:true,jumpPresses:2,fire:true,ads:true,reload:false,firePresses:1}))
   .toMatchObject({forward:0,strafe:0,jump:false,jumpPresses:0,crouch:true,fire:true,ads:true,firePresses:1});
 });
});

describe('nicknames',()=>{
 it('keep out links, false authority, insults and look-alikes',()=>{
  for(const ok of ['가을바람','Player 7','시발점','grape','한_글-1'])expect(nameProblem(ok),ok).toBeNull();
  const wrong:[string,string][]=[['가','length'],['1234567890123','length'],['www-abc','link'],['a.kr','link'],['운영자','reserved'],['V4L0RANT','reserved'],
   ['시1발','rude'],['f_u_c_k','rude'],['<b>x','letters'],['ㅋㅋㅋ','letters']];
  for(const [name,problem] of wrong)expect(nameProblem(name),name).toBe(problem);
  expect(nameSkeleton('PIayer l')).toBe(nameSkeleton('player1'));
 });
});

const board=(patch:Partial<BoardAnswer>={}):BoardAnswer=>({now:Date.now(),open:true,busy:false,yesterday:'2026-12-23',me:{name:'나무',tag:'me',masked:false,left:2},
 board:{...dayOf('exposure'),ends:Date.now()+3_600_000*5,players:3,mine:{rank:3,score:12,accuracy:.5},entries:[{rank:1,tag:'a',name:'하늘',score:30,accuracy:.81},
  {rank:2,tag:'b',name:null,score:20,accuracy:.6},
  {rank:3,tag:'me',name:'나무',score:12,accuracy:.5,mine:true}]},...patch});
const session=(patch:Partial<SessionData>={})=>({id:'s1',duration:60,exercise:{completed:true},replay:{},...patch}) as unknown as SessionData;
/** The service as a list of answers; an Error is thrown. */
function fake(over:Record<string,unknown[]>={}){
 const calls:string[]=[],next=(what:string,usual:unknown)=>async()=>{calls.push(what);const list=over[what],v=list?.length?list.shift():usual;if(v instanceof Error)throw v;return v;};
 const api={board:next('board',board()),name:next('name',{name:'나무'}),ticket:next('ticket',{...dayOf('exposure'),ticket:'t.t',run:'r1',seed:5,expires:Date.now()+600_000,left:2}),
  submit:next('submit',{run:'r1'}),
  run:next('run',{run:'r1',state:'counted',reason:null,score:12,best:{rank:3,score:12,accuracy:.5}}),report:next('report',{ok:true}),leave:next('leave',{ok:true})} as unknown as RankingApi;
 return {calls,ranking:createRanking(api,{encode:async()=>new Uint8Array([31,139]),pause:async()=>{}})};
}
const settled=(r:ReturnType<typeof fake>['ranking'],state:OutcomeState)=>vi.waitFor(()=>expect(r.getState().outcome?.state).toBe(state));

describe('the page and the service',()=>{
 it('joins, starts with a ticket, sends the replay and shows the rank',async()=>{
  const {ranking,calls}=fake();expect(await ranking.getState().begin()).toBe('no-name');
  expect(await ranking.getState().join('나무')).toBeNull();expect(parseIdentity(saved.get(RANKING_STORAGE_KEY)!).key).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(await ranking.getState().begin()).toBeNull();expect(ranking.getState().run).toMatchObject({seed:5,ticket:'t.t'});
  ranking.getState().complete(session());await settled(ranking,'counted');expect(ranking.getState().outcome?.best?.rank).toBe(3);expect(calls).toContain('submit');
  expect(await ranking.getState().leave()).toBeNull();expect(saved.size).toBe(0);
 });
 it('tries again while the service is away or busy, and keeps the run for a try by hand',async()=>{
  const busy=()=>new RankingError('busy',503),away=()=>new RankingError('offline');
  const some=fake({submit:[busy(),away(),new RankingError('used',409)]});await some.ranking.getState().join('나무');await some.ranking.getState().begin();
  some.ranking.getState().complete(session());await settled(some.ranking,'counted');
  const none=fake({submit:Array.from({length:7},away)});await none.ranking.getState().join('나무');await none.ranking.getState().begin();
  none.ranking.getState().complete(session());await settled(none.ranking,'unsent');none.ranking.getState().resend();await settled(none.ranking,'counted');
 });
 it('says why a run did not count, and never sends practice or a broken-off run',async()=>{
  const no=fake({run:[{run:'r1',state:'refused',reason:'mismatch',best:null}]});await no.ranking.getState().join('나무');await no.ranking.getState().begin();
  no.ranking.getState().complete(session());await settled(no.ranking,'refused');expect(no.ranking.getState().outcome?.reason).toBe('mismatch');
  const {ranking,calls}=fake();await ranking.getState().join('나무');
  ranking.getState().practise();ranking.getState().complete(session());expect(ranking.getState().outcome?.state).toBe('practice');
  await ranking.getState().begin();ranking.getState().complete(session({exercise:{completed:false} as never}));expect(ranking.getState().outcome?.state).toBe('stopped');
  await ranking.getState().begin();ranking.getState().complete(session({replay:undefined}));expect(ranking.getState().outcome?.state).toBe('unrecorded');
  expect(calls).not.toContain('submit');
 });
 it('leaves training alone while the service does not answer or does not exist',async()=>{
  const down=fake({board:[new RankingError('offline')],ticket:[new RankingError('offline')]});await down.ranking.getState().load();expect(down.ranking.getState().status).toBe('down');
  down.ranking.getState().practise();expect(down.ranking.getState().run?.ticket).toBeNull();
  const send=vi.fn(async()=>{throw new TypeError('network');});await expect(new RankingApi('https://x.example',send as never).board(null)).rejects.toMatchObject({code:'offline'});
  const none=createRanking(null);expect(none.getState().status).toBe('off');await none.getState().load();expect(none.getState().status).toBe('off');
 });
});

describe('playing it',()=>{
 it('borrows the conditions, pins the seed, goes to the results, and gives everything back',async()=>{
  useApp.setState({settings:sanitizeSettings({...DEFAULT_SETTINGS,sensitivity:.77,targetCount:5,eliminationRule:'any'}),borrowed:{},drill:null,
   screen:'menu',weapon:'operator',primaryWeapon:'operator'});
  useRanking.getState().practise();const {seed,task}=useRanking.getState().run!;useApp.getState().startChallenge();
  let s=useApp.getState();expect(s).toMatchObject({screen:'training',seedPinned:true,weapon:challengeTask(task)!.weapon,drill:{id:CHALLENGE_DRILL}});
  expect(s.settings.seed).toBe(seed);expect(keepsConditions(s.settings,challengeSettings(challengeTask(task)!,seed))).toBe(true);expect(s.settings.sensitivity).toBe(.77);
  useApp.getState().menu();s=useApp.getState();expect(s.settings).toMatchObject({targetCount:5,eliminationRule:'any',sensitivity:.77});expect(s.weapon).toBe('operator');
 });
});

describe('what the player reads',()=>{
 /** Rendering to text reads a store's first state. */
 const put=(patch:object)=>Object.assign(useRanking.getInitialState(),patch);
 const show=(patch:object)=>{put(patch);return renderToStaticMarkup(h(TodayChallenge));};
 it('names the limit of the check, and works without a service',()=>{
  const off=show({status:'off',answer:null,name:null});expect(off).toContain('순위표는 아직 열지 않았습니다');expect(off).toContain('연습하기');
  expect(off).toContain('완전히 막을 수 없습니다');expect(off).not.toContain('순위 도전 시작');
  const on=show({status:'ready',answer:board(),name:'나무',key:'k'});expect(on).toContain('순위 도전 시작');expect(on).toContain('하늘');expect(on).toContain('숨긴 이름');
 });
 it('is all in English too',async()=>{
  await setLocale('en');clearMissingTranslations();
  for(const answer of [board(),board({open:false,busy:true}),board({open:false}),board({me:{name:'나무',tag:'me',masked:true,left:0}}),board({board:{...board().board,entries:[],conditions:99}}),
   ...CHALLENGE_TASKS.map(t=>board({board:{...board().board,task:t.id}}))])
   for(const name of ['나무',null])for(const status of ['ready','down','loading','off'] as const)show({status,answer:status==='ready'?answer:null,name});
  for(const state of ['practice','stopped','unrecorded','sending','checking','counted','review','refused','unsent'] as const)
   for(const reason of ['file','version','conditions','unfinished','mismatch','copy','slow','expired','early','used','size','other'])
    {put({outcome:{session:'s1',state,reason,score:12,best:{rank:3,score:14,accuracy:.5}}});renderToStaticMarkup(h(ChallengeOutcome));}
  expect(missingTranslations()).toEqual([]);
  expect(['오늘 2번 남음','5시간 뒤 새 과제','3명 참여','이번 점수 12 · 오늘 최고 점수 14'].map(translateText)).toEqual(['Today 2 left','5 h until the next task','3 players','This score 12 · Best today 14']);
 });
});
