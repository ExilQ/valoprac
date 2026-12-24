import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {TACTICAL_COURSES} from '../config/mapCourses';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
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
import {ClutchSession} from '../training/clutch/ClutchSession';
import {CLUTCH_STARTS,isClutchMap} from '../training/clutch/clutchStarts';
import {CLUTCH_RULES,clutchSettings,clutchTraining,type ClutchBots,type ClutchRecord} from '../training/clutch/clutchTypes';
import {reviewClutch} from '../training/clutch/clutchReview';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {navGridFor} from '../training/squad/NavGrid';
import {BOT_ROOM,SHARE_DELAY,squadSpots} from '../training/squad/SquadMind';
import {SquadRounds,type SquadRound} from '../training/squad/SquadRounds';
import {startProblems} from '../training/squad/starts';
import {conditionOf} from '../training/weekly/report';
import {ClutchHud,ClutchReport,ClutchSetup} from '../ui/ClutchTraining';
import {PLAYERS,VirtualClutcher} from './support/virtualPlayer';

const settings=(map:string,patch:Partial<Settings>={})=>sanitizeSettings({...DEFAULT_SETTINGS,
  ...clutchSettings(map as Settings['practiceMap']),seed:11,defenderSkill:'expert',defenderAuto:false,...patch});
const clutch=(map='ascent',bots:ClutchBots=4,patch:Partial<Settings>={},adaptive?:AdaptiveOptions)=>{
  const sim=new Simulation('free','rifleA',settings(map,patch),{clutch:{version:1,bots},...(adaptive?{adaptive}:{})});sim.running=true;return sim;};
const adaptiveFor=(bots:ClutchBots):AdaptiveOptions=>({version:1,training:clutchTraining(bots),state:firstAdaptiveState('normal')});
const tick=(sim:Simulation,seconds:number,each?:()=>void)=>{for(let i=0;i<Math.round(seconds*120);i++){sim.step(1/120,emptyInput());each?.();}};
const inner=(sim:Simulation)=>sim as unknown as {eliminateTarget:(t:unknown)=>void};
const bots=(sim:Simulation)=>sim.targets.filter(t=>t.enabled&&t.active);
/** The bots neither see nor meet the player, so a search goes on for as long as a test needs. */
const blind=(sim:Simulation)=>{(sim.defenders as unknown as {detect:()=>void}).detect=()=>{};return sim;};
const stand=(sim:Simulation,p:{x:number;y:number;z:number})=>{sim.movement.position.set(p.x,p.y,p.z);sim.movement.previous.copy(sim.movement.position);};
const initial={...useApp.getInitialState()};
beforeEach(()=>{const items=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);},removeItem:(k:string)=>{items.delete(k);}});
  useAdaptive.setState({trainings:{}});});
afterEach(async()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();vi.unstubAllGlobals();});

describe('starts',()=>{
  it.each(Object.keys(CLUTCH_STARTS))('%s: every start has room, a way to the player and nobody in view',map=>{
    const level=levelFor(map)!;expect(TACTICAL_COURSES.some(c=>c.id===map)).toBe(true);
    expect(CLUTCH_STARTS[map].length).toBeGreaterThanOrEqual(4);
    for(const start of CLUTCH_STARTS[map])expect(startProblems(level,start)).toEqual([]);
  });
  it('tells what is wrong with a start',()=>{
    const level=levelFor('ascent')!,[start]=CLUTCH_STARTS.ascent;
    expect(startProblems(level,{...start,bots:[start.player,...start.bots.slice(1)]}).length).toBeGreaterThan(0);
    expect(startProblems(level,{...start,bots:[start.bots[0],start.bots[0],start.bots[2],start.bots[3]]}).join()).toContain('close');
    expect(startProblems(level,{...start,player:[500,0,500]}).join()).toContain('no room');
  });
  it('plays every start once before one comes again',()=>{
    const session=new ClutchSession('split',{version:1,bots:3},5),seen=Array.from({length:CLUTCH_STARTS.split.length},()=>JSON.stringify(session.next('normal').player));
    expect(new Set(seen).size).toBe(CLUTCH_STARTS.split.length);
  });
  it('sends easy bots one at a time and hard ones in pairs',()=>{
    const plan=(skill:Settings['defenderSkill'],difficulty?:number)=>new ClutchSession('split',{version:1,bots:4},5).next(skill,difficulty).plan;
    expect([plan('beginner').group,plan('normal').group,plan('advanced').group,plan('expert').group]).toEqual([1,1,2,2]);
    expect(plan('beginner').gap).toBeGreaterThan(plan('expert').gap);expect(plan('beginner',.9).group).toBe(2);
    const easy=clutch('ascent',4,{defenderSkill:'beginner'}),hard=clutch('ascent',4);
    expect([easy.defenders!.squad!.released,hard.defenders!.squad!.released]).toEqual([1,2]);
    tick(blind(easy),21);expect(easy.defenders!.squad!.released).toBe(2);
    // The next one does not wait long once nobody is left.
    inner(easy).eliminateTarget(easy.targets[0]);inner(easy).eliminateTarget(easy.targets[1]);tick(easy,3);
    expect(easy.defenders!.squad!.released).toBe(3);
  });
});

describe('what the bots know',()=>{
  it.each(['split','abyss'])('%s: is the same wherever a player nobody has noticed is',map=>{
    let unnoticed=0;const ways=new Set<string>();
    for(const spot of squadSpots(navGridFor(levelFor(map)!)).filter((_,i)=>i%4===0)){
      const sim=clutch(map),way:unknown[]=[];stand(sim,spot);
      for(let i=0;i<120*6&&sim.defenders!.memories.every(m=>!m.known);i++){sim.step(1/120,emptyInput());
        if(i%30===0)way.push(sim.targets.slice(0,4).map(t=>[t.position.toArray(),t.velocity.toArray()]),sim.defenders!.memories.slice(0,4).map(m=>m.face));}
      if(sim.defenders!.memories.some(m=>m.known))continue;
      unnoticed++;ways.add(JSON.stringify([way,sim.defenders!.squad]));
    }
    expect(unnoticed).toBeGreaterThan(4);expect(ways.size).toBe(1);
  });
  it('reaches the others 0.6 seconds later, and never from a bot that fell before',()=>{
    for(const falls of [false,true]){
      const sim=blind(clutch('ascent',3));tick(sim,.1);
      const {squad,memories}=sim.defenders!,at=sim.time,point={x:3,y:0,z:-9};
      memories[0].known={...point};memories[0].lastHeardPoint={...point};memories[0].lastHeard=at;
      tick(sim,SHARE_DELAY-.05);expect(squad!.mates[0].own).toMatchObject({...point,at});expect(squad!.mates[1].told).toBeNull();
      if(falls)inner(sim).eliminateTarget(sim.targets[0]);
      tick(sim,.1);
      if(falls)expect(squad!.mates[1].told).toBeNull();else for(const i of [1,2])expect(squad!.mates[i].told).toEqual({...point,at});
    }
  });
});

describe('bots on the way',()=>{
  it.each(Object.keys(CLUTCH_STARTS))('%s: four bots search without standing in a wall, in each other, or still',map=>{
    const sim=blind(clutch(map));
    const from=sim.targets.map(t=>t.position.clone()),far=[0,0,0,0],still=[0,0,0,0];let gap=9,longest=0,walls=0,n=0;
    // Where each one last was a metre away from, and the longest it stayed there: a bot that keeps setting off without moving counts too.
    const mark=from.map(p=>p.clone()),since=[0,0,0,0];let stay=0;
    tick(sim,40,()=>{const list=bots(sim);n++;
      for(const t of list){const mate=sim.defenders!.squad!.mates[t.id];far[t.id]=Math.max(far[t.id],t.position.distanceTo(from[t.id]));
        if(!mate.released||t.position.distanceTo(mark[t.id])>1){mark[t.id].copy(t.position);since[t.id]=sim.time;}stay=Math.max(stay,sim.time-since[t.id]);
        still[t.id]=mate.going&&Math.hypot(t.velocity.x,t.velocity.z)<.2?still[t.id]+1:0;longest=Math.max(longest,still[t.id]);
        for(const o of list)if(o.id<t.id)gap=Math.min(gap,t.position.distanceTo(o.position));
        if(n%12===0&&sim.obstacles.some(o=>!o.ramp&&t.position.y<o.box.max.y-.31&&t.position.y+1.5>o.box.min.y&&
          t.position.x>o.box.min.x&&t.position.x<o.box.max.x&&t.position.z>o.box.min.z&&t.position.z<o.box.max.z))walls++;}});
    expect(gap).toBeGreaterThan(BOT_ROOM-.01);expect(walls).toBe(0);
    expect(longest/120).toBeLessThan(3.5);
    expect(stay).toBeLessThan(10);for(const metres of far)expect(metres).toBeGreaterThan(8);
  });
  it('costs well under the 2 ms a tick may take with four bots',()=>{
    const sim=blind(clutch('split'));tick(sim,3);
    const start=performance.now();tick(sim,15);
    expect((performance.now()-start)/(15*120)).toBeLessThan(2);
  });
  it('comes to a player who waits',()=>{
    const sim=clutch('sunset');tick(sim,60);
    expect(sim.clutch!.rounds.length).toBeGreaterThan(0);expect(sim.clutch!.rounds[0].result).toBe('loss');
  });
});

describe('rounds',()=>{
  it('is won when every bot is down, and the next one starts elsewhere after the pause',()=>{
    const sim=clutch('ascent',2),place=sim.movement.position.clone(),life=sim.lifeGeneration;
    inner(sim).eliminateTarget(sim.targets[0]);expect(sim.clutch!.rounds).toHaveLength(0);
    inner(sim).eliminateTarget(sim.targets[1]);expect(sim.clutch!.rounds[0]).toMatchObject({result:'win',downs:[{alone:true},{moved:null}]});
    tick(sim,CLUTCH_RULES.pause+.05);
    expect(sim.lifeGeneration).toBe(life+1);expect(bots(sim)).toHaveLength(2);expect(sim.movement.position.distanceTo(place)).toBeGreaterThan(3);
    expect(sim.defenders!.health).toBe(150);
  });
  it('is lost at the end of its time, and the session ends after ten',()=>{
    const sim=blind(clutch('ascent',2));let ended=0;sim.onFinish=()=>{ended++;};
    tick(sim,CLUTCH_RULES.limit+.05);expect(sim.clutch!.rounds[0].result).toBe('timeout');
    for(let i=1;i<CLUTCH_RULES.rounds;i++){tick(sim,CLUTCH_RULES.pause+.05);for(const t of bots(sim))inner(sim).eliminateTarget(t);}
    expect(sim.clutch!.done).toBe(true);expect(ended).toBe(0);tick(sim,CLUTCH_RULES.pause+.05);expect(ended).toBeGreaterThan(0);
    expect(sim.snapshot().clutch).toMatchObject({version:1,map:'ascent',bots:2,rounds:{length:CLUTCH_RULES.rounds}});
  });
  it('starts over at a new place when a setting of the bots changes',()=>{
    const sim=clutch('ascent',3);tick(sim,2);const life=sim.lifeGeneration;sim.configure({defenderWeapon:'operator'});
    expect(sim.lifeGeneration).toBe(life+1);expect(sim.clutch!.rounds).toHaveLength(0);expect(sim.defenders!.memories[0].weapon).toBe('operator');
  });
  it('counts one watcher, several, and leaving the spot after a kill',()=>{
    const r=new SquadRounds({rounds:3,limit:90,pause:2},3);r.begin(0);let time=0;
    const run=(seconds:number,x:number,watching:number)=>{for(let i=0;i<Math.round(seconds*10);i++){time+=.1;r.sample({time,dt:.1,x,z:0,watching});}};
    run(2,0,1);r.down(time,0);run(1,3,0);run(1,3,2);r.down(time,1);run(2,3,1);r.finish('loss',time);
    expect(r.rounds[0]).toMatchObject({one:4,many:1,downs:[{alone:true,moved:true},{alone:false,moved:null}],fall:{x:3,alone:true}});
    r.begin(time);run(1,0,1);r.down(time,0);run(1,.5,0);run(.5,.5,1);r.finish('timeout',time);
    expect(r.rounds[1].downs[0].moved).toBe(false);
  });
  it('lets the automatic bot follow the results, each number of bots on its own',()=>{
    const sim=clutch('ascent',2,{defenderAuto:true},adaptiveFor(2)),before=sim.adaptive!.live().difficulty;
    for(const t of bots(sim))inner(sim).eliminateTarget(t);
    expect(sim.adaptive!.live().difficulty).toBeGreaterThan(before);
    const session=sim.snapshot();expect(session.adaptive).toMatchObject({training:'clutch2',rounds:[{result:'win'}]});
    useAdaptive.getState().complete(session);expect(Object.keys(useAdaptive.getState().trainings)).toEqual(['clutch2']);
  });
});

describe('session option',()=>{
  it('takes two to four bots, alone or with their own automatic difficulty',()=>{
    expect(validateSessionOptions({clutch:{version:1,bots:3}})).toEqual({clutch:{version:1,bots:3}});
    expect(validateSessionOptions({clutch:{version:1,bots:3},adaptive:adaptiveFor(3)}).adaptive?.training).toBe('clutch3');
    for(const bad of [{clutch:{version:1,bots:5}},{clutch:{version:1,bots:1}},{clutch:{version:2,bots:2}},{clutch:{version:1,bots:2,more:1}},
      {clutch:null},{clutch:{version:1,bots:2},hold:{version:1,recent:''}},
      {clutch:{version:1,bots:2},adaptive:adaptiveFor(3)},{clutch:{version:1,bots:2},adaptive:{...adaptiveFor(2),training:'duel'}},
      {adaptive:adaptiveFor(2)}])expect(()=>validateSessionOptions(bad)).toThrow();
    expect(()=>new Simulation('free','rifleA',{...settings('ascent'),practiceMap:'range'},{clutch:{version:1,bots:2}})).toThrow();
  });
  it('leaves nothing behind in other trainings',()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'ascent'}));
    const state=deterministicState(sim) as Record<string,unknown>;
    expect('clutch' in state).toBe(false);expect('squad' in (state.defenders as object)).toBe(false);expect('clutch' in sim.snapshot()).toBe(false);
  });
  it('replays to the same end',async()=>{
    const sim=clutch('lotus',3,{defenderAuto:true},adaptiveFor(3)),recorder=new ReplayRecorder(sim),player=new VirtualClutcher(sim,3,PLAYERS.strong);
    for(let i=0;i<120*20;i++)sim.step(1/120,player.input());
    const recording=recorder.snapshot()!;recorder.dispose();validateReplay(recording);
    const replay=new ReplayPlayer(recording);expect(await replay.verify()).toMatchObject({passed:true});
    await replay.seek(recording.duration);expect(simulationChecksum(replay.simulation)).toBe(recording.final.checksum);
    const elsewhere=structuredClone(recording);elsewhere.header.map='range';elsewhere.header.initial.settings.practiceMap='range';
    expect(()=>validateReplay(elsewhere)).toThrow();
  });
});

const round=(index:number,patch:Partial<SquadRound>={}):SquadRound=>({index,result:'win',duration:40,one:3,many:0,
  downs:[{at:9,x:0,z:0,alone:true,moved:true},{at:20,x:4,z:-3,alone:true,moved:null}],...patch});
const record=(rounds:SquadRound[]):ClutchRecord=>({version:1,map:'ascent',bots:3,rounds});
describe('results',()=>{
  it('names what cost the rounds, and nothing before five of them',()=>{
    const bad=Array.from({length:6},(_,i)=>round(i,{result:'loss',many:4,downs:[{at:5,x:0,z:0,alone:false,moved:false}],fall:{x:10+i*.5,z:-8,alone:false}}));
    const r=reviewClutch(record(bad));
    expect(r).toMatchObject({rounds:6,wins:0,alone:0,moved:0,many:4,place:{count:6}});expect(r.advice).toHaveLength(3);expect(r.advice).toEqual(expect.arrayContaining(['several','stayed','place']));
    expect(reviewClutch(record(bad.slice(0,4))).advice).toEqual([]);
    expect(reviewClutch(record(Array.from({length:8},(_,i)=>round(i)))).advice).toEqual([]);
    expect(reviewClutch(record([])).winRate).toBeNull();
    const slow=Array.from({length:6},(_,i)=>round(i,i<3?{result:'timeout'}:{}));expect(reviewClutch(record(slow)).advice).toEqual(['time']);
  });
  it('is not offered as a challenge and is compared only with the same number of bots',()=>{
    const session=(n:ClutchBots)=>clutch('ascent',n).snapshot();
    expect(challengeFromSession(session(2))).toBeNull();expect(conditionOf(session(2))).not.toBe(conditionOf(session(3)));
  });
  it('starts from the menu with borrowed settings and gives them back',()=>{
    useApp.setState({settings:sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'range',eliminationRule:'any',defenderAuto:true})});
    useApp.getState().startClutch('haven',4);
    expect(useApp.getState()).toMatchObject({screen:'training',mode:'free',
      sessionOptions:{clutch:{version:1,bots:4},adaptive:{training:'clutch4'}},settings:{practiceMap:'haven',eliminationRule:'damage'}});
    useApp.getState().menu();expect(useApp.getState().settings).toMatchObject({practiceMap:'range',eliminationRule:'any'});
    expect(isClutchMap('range')).toBe(false);
  });
  it('shows the setup, the round and the results in English without a Korean word left',async()=>{
    await setLocale('en');clearMissingTranslations();
    const live=new SquadRounds(CLUTCH_RULES,3);live.begin(0);
    const rounds=Array.from({length:6},(_,i)=>round(i,i%2?{}:{result:i?'loss':'timeout',many:3,downs:[{at:5,x:0,z:0,alone:false,moved:false}],...(i?{fall:{x:10,z:-8,alone:false}}:{})}));
    const past={id:'a',createdAt:1,clutch:record(rounds)} as SessionData;
    const pages=[<ClutchSetup/>,<ClutchHud live={live.live(80,2)}/>,<ClutchHud live={{...live.live(80,2),last:'timeout'}}/>,
      <ClutchReport record={record(rounds)} sessions={[]}/>,<ClutchReport record={record(rounds)} sessions={[past]}/>,
      <ClutchReport record={record(rounds.slice(0,2))} sessions={[]}/>,<ClutchReport record={record([])} sessions={[]}/>].map(page=>renderToStaticMarkup(page));
    expect(pages.join('\n').match(/[가-힣]+/g)).toBeNull();expect(missingTranslations()).toEqual([]);
    expect(pages[1]).toContain('0:10');
  });
});
