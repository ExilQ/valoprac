import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {angularGain} from '../engine/input/sensitivity';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {deterministicState,simulationChecksum} from '../engine/replay/integrity';
import {validateReplay} from '../engine/replay/validation';
import {Simulation} from '../engine/simulation/Simulation';
import {levelFor} from '../engine/tactical/levels';
import {emptyInput,type SessionData,type Settings} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import {firstAdaptiveState,type AdaptiveOptions} from '../training/adaptive/adaptive';
import {useAdaptive} from '../training/adaptive/useAdaptive';
import {challengeFromSession} from '../training/challenge/challenge';
import {CLUTCH_STARTS} from '../training/clutch/clutchStarts';
import {namedRun} from '../training/coach/coachRuns';
import {BACK_FROM_BOTS,BACK_FROM_PLAYER,DeathmatchSession} from '../training/deathmatch/DeathmatchSession';
import {BOT_BACK,deathmatchSettings,HINT_SPREAD,PLAYER_BACK,type DeathmatchBots,type DeathmatchMinutes} from '../training/deathmatch/deathmatchTypes';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {navGridFor} from '../training/squad/NavGrid';
import {flat} from '../training/squad/SquadMind';
import {inViewAtStart,placeOf} from '../training/squad/starts';
import {conditionOf} from '../training/weekly/report';
import {DeathmatchHud,DeathmatchReport,DeathmatchSetup} from '../ui/DeathmatchTraining';
import {PLAYERS,VirtualClutcher} from './support/virtualPlayer';

const settings=(map:string,patch:Partial<Settings>={})=>sanitizeSettings({...DEFAULT_SETTINGS,
  ...deathmatchSettings(map as Settings['practiceMap']),seed:11,defenderSkill:'normal',defenderAuto:false,...patch});
const match=(map='ascent',bots:DeathmatchBots=3,minutes:DeathmatchMinutes=3,adaptive?:AdaptiveOptions)=>{
  const sim=new Simulation('free','rifleA',settings(map,{defenderAuto:!!adaptive}),{deathmatch:{version:1,bots,minutes},...(adaptive?{adaptive}:{})});sim.running=true;return sim;};
const adaptiveFor=(bots:DeathmatchBots):AdaptiveOptions=>({version:1,training:`deathmatch${bots}`,state:firstAdaptiveState('normal')});
const tick=(sim:Simulation,seconds:number)=>{for(let i=0;i<Math.round(seconds*120);i++)sim.step(1/120,emptyInput());};
const inner=(sim:Simulation)=>sim as unknown as {eliminateTarget:(t:unknown)=>void};
const alive=(sim:Simulation)=>sim.targets.filter(t=>t.enabled&&t.active);
/** Bots that notice nobody, so nothing but the test decides who falls. */
const blind=(sim:Simulation)=>{(sim.defenders as unknown as {detect:()=>void}).detect=()=>{};return sim;};
const kill=(sim:Simulation,id:number)=>inner(sim).eliminateTarget(sim.targets[id]);
const fall=(sim:Simulation)=>{const {position:{x,y,z}}=sim.movement;
  sim.defenders!.health=0;sim.defenders!.death={bot:0,weapon:'rifleA',region:'head',duration:0,time:sim.time,player:{x,y,z},defender:{x,y,z}} as never;tick(sim,.02);};
const initial={...useApp.getInitialState()};
beforeEach(()=>{const items=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);},removeItem:(k:string)=>{items.delete(k);}});
  useAdaptive.setState({trainings:{}});});
afterEach(async()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();vi.unstubAllGlobals();});

describe('coming back',()=>{
  it.each(Object.keys(CLUTCH_STARTS))('%s: a bot returns out of view, with a way to the player and away from the others',map=>{
    const level=levelFor(map)!,session=new DeathmatchSession(map,{version:1,bots:5,minutes:3},3),grid=navGridFor(level);
    for(const start of CLUTCH_STARTS[map])for(let i=0;i<4;i++){
      const player=placeOf(start.player),others=start.bots.map(placeOf),at=session.comeBack(level,player,others);
      expect(inViewAtStart(level,player,at)).toBe(false);expect(grid.path(at,player)).not.toBeNull();
      expect(flat(at,player)).toBeGreaterThanOrEqual(BACK_FROM_PLAYER);for(const other of others)expect(flat(at,other)).toBeGreaterThanOrEqual(BACK_FROM_BOTS);
    }
  });
  it('brings a bot back after its wait, and gives the player full health for the kill',()=>{
    const sim=blind(match());tick(sim,1);sim.defenders!.health=40;kill(sim,1);
    expect(sim.defenders!.health).toBe(150);expect(alive(sim)).toHaveLength(2);
    tick(sim,BOT_BACK-.1);expect(alive(sim)).toHaveLength(2);tick(sim,.2);expect(alive(sim)).toHaveLength(3);
    expect(sim.targets[1].health).toBe(150);expect(sim.deathmatch!.live(sim.time,3)).toMatchObject({wins:1,losses:0,deathmatch:true});
  });
  it('tells a returning bot only roughly where the player was, and nobody passes anything on',()=>{
    const sim=blind(match('split'));tick(sim,1);kill(sim,0);tick(sim,BOT_BACK+.05);
    const {mates}=sim.defenders!.squad!,own=mates[0].own!,{x,z}=sim.movement.position;
    expect(Math.max(Math.abs(own.x-x),Math.abs(own.z-z))).toBeLessThanOrEqual(HINT_SPREAD);expect(sim.time-own.at).toBeLessThan(.1);
    const m=sim.defenders!.memories[0];m.known={x:3,y:0,z:-9};m.lastHeardPoint={x:3,y:0,z:-9};m.lastHeard=sim.time;tick(sim,2);
    expect(mates.every(mate=>mate.told===null)).toBe(true);
  });
});

describe('the session',()=>{
  it('goes on elsewhere after a fall and keeps every kill',()=>{
    const sim=blind(match()),place=sim.movement.position.clone();kill(sim,0);kill(sim,1);fall(sim);
    expect(sim.deathmatch!.live(sim.time,1)).toMatchObject({wins:2,losses:1,last:'loss'});
    tick(sim,PLAYER_BACK+.05);
    expect(sim.movement.position.distanceTo(place)).toBeGreaterThan(3);expect(alive(sim)).toHaveLength(3);expect(sim.defenders!.health).toBe(150);
    kill(sim,2);expect(sim.snapshot().deathmatch).toMatchObject({kills:3,deaths:1,streak:2,rounds:[{result:'loss'},{result:'timeout'}]});
  });
  it('ends with the clock, also while the player is down, and never by clearing the map',()=>{
    for(const down of [false,true]){
      const sim=blind(match());let ended=0;sim.onFinish=()=>{ended++;};
      for(let i=0;i<3;i++)kill(sim,i);tick(sim,170);expect(ended).toBe(0);tick(sim,9.5);if(down)fall(sim);
      expect(ended).toBe(0);tick(sim,1);expect(ended).toBe(1);expect(sim.deathmatch!.done).toBe(true);
      expect(sim.snapshot().deathmatch).toMatchObject({kills:3,deaths:down?1:0});expect(sim.time).toBeLessThan(180.1);
    }
  },30_000);
  it('keeps the kills when a setting of the bots starts the life over, and cannot be restarted out of a fall',()=>{
    const sim=blind(match());tick(sim,1);kill(sim,0);sim.configure({defenderWeapon:'operator'});
    expect(sim.deathmatch!.kills).toBe(1);const life=sim.lifeGeneration;sim.retryTactical();expect(sim.lifeGeneration).toBe(life);
  });
  it('lets the automatic bot follow every kill and every fall',()=>{
    const sim=blind(match('ascent',4,3,adaptiveFor(4))),before=sim.adaptive!.live().difficulty;kill(sim,0);kill(sim,1);
    expect(sim.adaptive!.live().difficulty).toBeGreaterThan(before);fall(sim);
    expect(sim.snapshot().adaptive).toMatchObject({training:'deathmatch4',rounds:[{result:'win'},{result:'win'},{result:'loss'}]});
  });
  it('gives a player who fights steady work',()=>{
    const sim=match('split',5),player=new VirtualClutcher(sim,11,PLAYERS.strong);
    for(let i=0;i<120*60;i++)sim.step(1/120,player.input());
    const {kills,deaths}=sim.snapshot().deathmatch!;expect(kills+deaths).toBeGreaterThan(4);
  });
});

describe('session option',()=>{
  it('takes three to five bots and three or five minutes, alone or with its own automatic difficulty',()=>{
    expect(validateSessionOptions({deathmatch:{version:1,bots:3,minutes:5}})).toEqual({deathmatch:{version:1,bots:3,minutes:5}});
    expect(validateSessionOptions({deathmatch:{version:1,bots:5,minutes:3},adaptive:adaptiveFor(5)}).adaptive?.training).toBe('deathmatch5');
    const good={version:1,bots:3,minutes:3};
    for(const bad of [{...good,bots:2},{...good,bots:6},{...good,minutes:4},{...good,version:2},{...good,more:1},null])expect(()=>validateSessionOptions({deathmatch:bad})).toThrow();
    expect(()=>validateSessionOptions({deathmatch:good,clutch:{version:1,bots:3}})).toThrow();
    expect(()=>validateSessionOptions({deathmatch:good,adaptive:adaptiveFor(4)})).toThrow();
    expect(()=>new Simulation('free','rifleA',{...settings('ascent'),practiceMap:'range'},{deathmatch:{version:1,bots:3,minutes:3}})).toThrow();
  });
  it('leaves nothing behind in other trainings',()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'ascent'}));
    expect('deathmatch' in (deterministicState(sim) as object)).toBe(false);expect('deathmatch' in sim.snapshot()).toBe(false);
  });
  it('replays to the same end through kills, returns and falls',async()=>{
    const sim=match('lotus',5,3,adaptiveFor(5)),recorder=new ReplayRecorder(sim),player=new VirtualClutcher(sim,3,PLAYERS.strong);
    // The scripted player sets the view itself, which no recorder sees: turn by the same amount with the mouse instead.
    const turn=180/Math.PI/angularGain(sim.settings);
    for(let i=0;i<120*45;i++){
      const {yaw,pitch}=sim,input=player.input(),right=yaw-sim.yaw,down=pitch-sim.pitch;
      sim.yaw=yaw;sim.pitch=pitch;sim.look(right*turn,down*turn);sim.step(1/120,input);
    }
    expect(sim.deathmatch!.deaths).toBeGreaterThan(0);expect(sim.deathmatch!.kills).toBeGreaterThan(0);
    const recording=recorder.snapshot()!;recorder.dispose();validateReplay(recording);
    const replay=new ReplayPlayer(recording);expect(await replay.verify()).toMatchObject({passed:true});
    await replay.seek(recording.duration);expect(simulationChecksum(replay.simulation)).toBe(recording.final.checksum);
  },30_000);
});

describe('screens',()=>{
  it('starts with borrowed settings, gives them back, and is neither a challenge nor compared across lengths',()=>{
    useApp.setState({settings:sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'range',infiniteReserve:false,defenderAuto:true})});
    useApp.getState().startDeathmatch('haven',5,3);
    expect(useApp.getState()).toMatchObject({screen:'training',mode:'free',
      sessionOptions:{deathmatch:{version:1,bots:5,minutes:3},adaptive:{training:'deathmatch5'}},settings:{practiceMap:'haven',infiniteReserve:true}});
    useApp.getState().menu();expect(useApp.getState().settings).toMatchObject({practiceMap:'range',infiniteReserve:false});
    expect(challengeFromSession(match().snapshot())).toBeNull();
    expect(conditionOf(match('ascent',3,3).snapshot())).not.toBe(conditionOf(match('ascent',3,5).snapshot()));
  });
  it('is started by name in the coach chat',()=>{
    expect(namedRun('데스매치 5명으로 하자')).toMatchObject({id:'deathmatch',bots:5});expect(namedRun('데스매치 2명')).toMatchObject({bots:null,refused:[3,4,5]});
  });
  it('shows the setup, the fight and the results in English without a Korean word left',async()=>{
    await setLocale('en');clearMissingTranslations();
    const sim=blind(match());kill(sim,0);kill(sim,1);fall(sim);const live=sim.squadLive()!,record=sim.snapshot().deathmatch!;
    const bad={...record,rounds:Array.from({length:6},(_,index)=>({index,result:'loss' as const,duration:20,one:3,many:4,
      downs:[{at:5,x:0,z:0,alone:false,moved:false}],fall:{x:10,z:-8,alone:false}}))};
    const past={id:'a',createdAt:1,duration:180,deathmatch:record} as SessionData;
    const pages=[<DeathmatchSetup/>,<DeathmatchHud live={live}/>,<DeathmatchReport record={record} seconds={180} sessions={[]}/>,
      <DeathmatchReport record={bad} seconds={180} sessions={[past]}/>,<DeathmatchReport record={{...record,kills:0,deaths:0,rounds:[]}} seconds={3} sessions={[]}/>].map(p=>renderToStaticMarkup(p));
    expect(pages.join('\n').match(/[가-힣]+/g)).toBeNull();expect(missingTranslations()).toEqual([]);
  });
});
