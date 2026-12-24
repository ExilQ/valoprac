import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {applyEntries,mergeEntries,readEntries} from '../app/sync/entries';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {resolveBotProfile,resolveDifficultyProfile} from '../engine/tactical/BotAimMotor';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {deterministicState,simulationChecksum} from '../engine/replay/integrity';
import {validateReplay} from '../engine/replay/validation';
import {Simulation} from '../engine/simulation/Simulation';
import {emptyInput,type SessionData,type Settings} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import {ADAPTIVE_STEP,ADAPTIVE_TARGET,AdaptiveBot,canShift,firstAdaptiveState,readAdaptiveState,shifted,type AdaptiveOptions,type AdaptiveRecord} from '../training/adaptive/adaptive';
import {ADAPTIVE_STORAGE_KEY,mergeAdaptive,parseAdaptive,useAdaptive} from '../training/adaptive/useAdaptive';
import {challengeFromSession} from '../training/challenge/challenge';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {conditionOf} from '../training/weekly/report';
import {AdaptiveHud,AdaptivePause,AdaptiveResult} from '../ui/AdaptiveBot';
import {CombatControls} from '../ui/CombatControls';
import {DuelReport,DuelSetup} from '../ui/DuelReport';
import {openPlaces,VirtualDuelist} from './support/virtualPlayer';

const SKILLS=['beginner','normal','advanced','expert'] as const;
const option=(state=firstAdaptiveState('normal')):AdaptiveOptions=>({version:1,training:'duel',state});
const duelSettings=(patch:Partial<Settings>={})=>sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel-mid',botMovement:'random',seed:11,
  targetCount:1,infiniteReserve:true,eliminationRule:'damage',...patch});
const duel=(patch:Partial<Settings>={},adaptive:AdaptiveOptions|null=option())=>new Simulation('free','rifleA',duelSettings(patch),adaptive?{adaptive}:{});
function play(sim:Simulation,rounds:number,skill={aim:.27,react:.34}){
  const places=openPlaces(sim),player=new VirtualDuelist(sim,sim.settings.seed,skill);sim.running=true;
  for(let i=0;i<120*4000&&sim.duel!.record.rounds.length<rounds;i++)sim.step(1/120,player.input(places));
  return sim.snapshot();
}
/** Ends the round without a fight: the bot falls. */
const winRound=(sim:Simulation)=>{sim.running=true;(sim as unknown as {eliminateTarget:(t:unknown)=>void}).eliminateTarget(sim.targets[0]);};
const nextRound=(sim:Simulation)=>{const life=sim.lifeGeneration;for(let i=0;i<600&&sim.lifeGeneration===life;i++)sim.step(1/120,emptyInput());};
const initial={...useApp.getInitialState()};
/** Static markup reads the initial state of a store. */
const show=(settings:Settings)=>{Object.assign(useApp.getInitialState(),{settings});useApp.setState({settings});};
beforeEach(()=>{const items=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);},removeItem:(k:string)=>{items.delete(k);}});
  useAdaptive.setState({trainings:{}});});
afterEach(async()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();vi.unstubAllGlobals();});

describe('difficulty between the four skills',()=>{
  it('is each skill at its mark and moves every value together in between',()=>{
    SKILLS.forEach((defenderSkill,i)=>{
      const fixed=resolveBotProfile({...DEFAULT_SETTINGS,defenderSkill},'rifleA'),marked=resolveDifficultyProfile(i/3,'rifleA');
      expect(marked.skill).toBe(fixed.skill);
      for(const [key,value] of Object.entries(fixed)){const other=marked[key as keyof typeof marked];
        if(typeof value==='number')expect(other,`${defenderSkill} ${key}`).toBeCloseTo(value,9);
        // The held reaction exists only for the hardest skill.
        else if(key==='heldReaction')expect(other===null).toBe(value===null);}
    });
    const steps=Array.from({length:101},(_,i)=>resolveDifficultyProfile(i/100,'rifleA'));
    for(let i=1;i<steps.length;i++){const a=steps[i-1],b=steps[i];
      expect(b.reaction).toBeLessThan(a.reaction);expect(b.maxSpeed).toBeGreaterThan(a.maxSpeed);expect(b.initialError).toBeLessThan(a.initialError);
      expect(b.compensationGain).toBeGreaterThanOrEqual(a.compensationGain);
      if(a.heldReaction!==null)expect(b.heldReaction!).toBeLessThan(a.heldReaction);}
  });
  it('never goes beyond the hardest skill or below the easiest',()=>{
    expect(resolveDifficultyProfile(4,'rifleA')).toEqual(resolveDifficultyProfile(1,'rifleA'));
    expect(resolveDifficultyProfile(-1,'rifleA')).toEqual(resolveDifficultyProfile(0,'rifleA'));
  });
});

describe('estimate',()=>{
  it('starts at the skill chosen so far and moves at most 5 points a round',()=>{
    SKILLS.forEach((skill,i)=>expect(firstAdaptiveState(skill).difficulty).toBeCloseTo(i/3,9));
    const bot=new AdaptiveBot(option());let before=bot.difficulty!;
    for(let i=0;i<60;i++){bot.begin();bot.finish(i<30?'win':'loss');const now=bot.difficulty!;
      expect(Math.abs(now-before)).toBeLessThanOrEqual(ADAPTIVE_STEP+1e-12);expect(now).toBeGreaterThanOrEqual(0);expect(now).toBeLessThanOrEqual(1);
      if(i<30)expect(now).toBeGreaterThanOrEqual(before);before=now;}
    expect(bot.snapshot()).toMatchObject({from:1/3,before:0,state:{fights:60}});
  });
  it('counts a round once, and not one that saw a fixed skill or was left',()=>{
    const bot=new AdaptiveBot(option());
    bot.begin();bot.finish('win');bot.finish('win');bot.begin();bot.begin();bot.setActive(false);bot.setActive(true);bot.finish('loss');
    expect(bot.snapshot().rounds).toHaveLength(1);bot.begin();bot.finish('loss');expect(bot.snapshot().rounds).toHaveLength(2);
  });
  it('follows a request at once and stops at its limits',()=>{
    const start=firstAdaptiveState('normal'),harder=shifted(start,'harder');
    expect(harder.difficulty).toBeGreaterThan(start.difficulty);expect(harder.targetWinRate).toBeCloseTo(ADAPTIVE_TARGET-.1,9);
    const back=shifted(harder,'easier');expect(back.difficulty).toBeCloseTo(start.difficulty,9);expect(back.targetWinRate).toBeCloseTo(ADAPTIVE_TARGET,9);
    for(const direction of ['harder','easier'] as const){let state=start;for(let i=0;i<20;i++)state=shifted(state,direction);
      expect(canShift(state,direction)).toBe(false);expect(shifted(state,direction)).toEqual(state);expect(readAdaptiveState(state)).toEqual(state);}
  });
  it('accepts only an exact saved estimate as a session condition',()=>{
    expect(validateSessionOptions({adaptive:option()})).toEqual({adaptive:option()});
    const state=firstAdaptiveState('normal');
    for(const bad of [{...option(),version:2},{...option(),training:'hold'},{...option(),extra:1},{...option(),state:{...state,difficulty:1.2}},{...option(),state:{...state,targetWinRate:.95}},
      {...option(),state:{...state,more:1}},{...option(),state:null},null])expect(()=>validateSessionOptions({adaptive:bad})).toThrow();
    expect(()=>validateSessionOptions({adaptive:option(),rangeConsole:1})).toThrow();
  });
});

describe('in the duel',()=>{
  const profile=(sim:Simulation)=>sim.defenders!.memories[0].profile;
  it('changes the bot when a round ends, never within one',()=>{
    const sim=duel(),start=sim.adaptive!.difficulty!,reaction=profile(sim).reaction;
    winRound(sim);expect(sim.adaptive!.difficulty).toBeGreaterThan(start);expect(profile(sim).reaction).toBe(reaction);
    nextRound(sim);expect(profile(sim).reaction).toBeLessThan(reaction);
    expect(profile(sim)).toEqual(resolveDifficultyProfile(sim.adaptive!.difficulty!,sim.defenders!.memories[0].weapon));
    expect(sim.snapshot().adaptive).toMatchObject({training:'duel',from:start,rounds:[{difficulty:start,result:'win'}]});
  });
  it('gives way to a fixed skill at once and leaves that round out',()=>{
    const sim=duel();sim.running=true;sim.configure({defenderAuto:false,defenderSkill:'expert'});expect(profile(sim).skill).toBe('expert');
    winRound(sim);expect(sim.snapshot().adaptive!.rounds).toHaveLength(0);
    sim.configure({defenderAuto:true});nextRound(sim);winRound(sim);expect(sim.snapshot().adaptive!.rounds).toHaveLength(1);
  });
  it('leaves a round out that was started again',()=>{
    const sim=duel();sim.running=true;sim.step(1/120,emptyInput());sim.retryTactical();expect(sim.snapshot().adaptive!.rounds).toHaveLength(0);
  });
  it('leaves sessions without the option as they were',()=>{
    const plain=duel({},null),fixed=duel({defenderAuto:false},null);
    expect(plain.adaptive).toBeNull();expect(simulationChecksum(plain)).toBe(simulationChecksum(fixed));
    const text=JSON.stringify(deterministicState(plain));expect(text).not.toContain('adaptive');expect(text).not.toContain('defenderAuto');
    expect((deterministicState(plain).defenders as Record<string,unknown>)).not.toHaveProperty('difficulty');
    expect(plain.snapshot()).not.toHaveProperty('adaptive');
  });
  it('is reproduced by its replay, with the requests made on the way',async()=>{
    const sim=duel(),recorder=new ReplayRecorder(sim);sim.running=true;
    // Walks into the bot until it falls, through the recorded entry points only.
    const rounds=(n:number)=>{for(let i=0;i<120*300&&sim.adaptive!.snapshot().rounds.length<n;i++){if(i%240===0)sim.look(40,0);sim.step(1/120,{...emptyInput(),forward:1});}};
    rounds(2);sim.shiftDifficulty('harder');rounds(4);sim.shiftDifficulty('easier');expect(sim.adaptive!.snapshot().rounds).toHaveLength(4);
    const replay=recorder.finish()!;recorder.dispose();
    expect(replay.commands.filter(c=>c[0]===14)).toEqual([[14,'harder'],[14,'easier']]);
    const copy=JSON.parse(JSON.stringify(replay));validateReplay(copy);
    const player=new ReplayPlayer(copy);expect(await player.verify()).toMatchObject({passed:true});
    await player.seek(replay.duration);expect(player.simulation.snapshot().adaptive).toEqual(sim.snapshot().adaptive);
    for(const broken of [[14,'more'],[14],[13,1]])expect(()=>validateReplay({...copy,commands:[broken,...copy.commands],
      checkpoints:copy.checkpoints.map((c:{command:number})=>({...c,command:c.command+1}))})).toThrow();
  },60000);
  // Three aims and reaction times, from slow to fast. The averages over more seeds are in docs/ADAPTIVE_BOT.md.
  it.each([['slow',.75,.62,'duel-close'],['middle',.45,.46,'duel-mid'],['fast',.27,.34,'duel-mid']] as const)('settles the %s player at 45 to 65 percent within 100 rounds',(_,aim,react,practiceMap)=>{
    const {rounds}=play(duel({practiceMap}),100,{aim,react}).adaptive!,late=rounds.slice(50);
    expect(rounds).toHaveLength(100);
    const rate=late.filter(r=>r.result==='win').length/late.length;expect(rate).toBeGreaterThanOrEqual(.45);expect(rate).toBeLessThanOrEqual(.65);
  },120000);
});

describe('saved estimate',()=>{
  const start=(patch:Partial<Settings>={},more:Record<string,unknown>={})=>{
    useApp.setState({...initial,mode:'free',settings:duelSettings(patch),...more});useApp.getState().start();return useApp.getState().sessionOptions;};
  it('starts a bot duel with the estimate, and nothing else',()=>{
    expect(start()).toEqual({adaptive:option()});
    expect(start({defenderAuto:false})).toEqual({});expect(start({combatMode:'learning'})).toEqual({});expect(start({practiceMap:'range'})).toEqual({});
    expect(start({},{seedPinned:true})).toEqual({});expect(start({},{mode:'precision'})).toEqual({});
    expect(start({practiceMap:'hold-mid'})).not.toHaveProperty('adaptive');
  });
  it('goes on from a finished session, in this browser and after a reload',()=>{
    const sim=duel();winRound(sim);const session=sim.snapshot();useAdaptive.getState().complete(session);
    expect(start()).toEqual({adaptive:option(session.adaptive!.state)});
    expect(parseAdaptive(localStorage.getItem(ADAPTIVE_STORAGE_KEY))).toEqual({duel:session.adaptive!.state});
    useAdaptive.getState().complete(duel({},null).snapshot());expect(useAdaptive.getState().trainings.duel).toEqual(session.adaptive!.state);
  });
  it('drops what it cannot read',()=>{
    for(const raw of [null,'','{','[]','{"version":2,"trainings":{}}','{"version":1,"trainings":{"duel":{"difficulty":7}}}'])expect(parseAdaptive(raw)).toEqual({});
  });
  it('syncs with the account, and the estimate with more rounds stays',()=>{
    const few=firstAdaptiveState('normal'),many={...firstAdaptiveState('expert'),fights:40};
    expect(mergeAdaptive({duel:few},{duel:many})).toEqual({duel:many});expect(mergeAdaptive({duel:many},{duel:few})).toEqual({duel:many});expect(mergeAdaptive({},{duel:few})).toEqual({duel:few});
    const name='store/'+ADAPTIVE_STORAGE_KEY;useAdaptive.getState().adopt(JSON.stringify({version:1,trainings:{duel:few}}));
    const mine=readEntries(),theirs={...mine,[name]:JSON.stringify({version:1,trainings:{duel:many}})},merged=mergeEntries(mine,theirs,{});
    applyEntries({[name]:merged[name]},()=>{});expect(useAdaptive.getState().trainings.duel).toEqual(many);
  });
  it('keeps the skill of a player who had chosen one before',()=>{
    expect(sanitizeSettings(null).defenderAuto).toBe(true);expect(sanitizeSettings({defenderSkill:'normal'}).defenderAuto).toBe(true);
    expect(sanitizeSettings({defenderSkill:'advanced'}).defenderAuto).toBe(false);expect(sanitizeSettings({defenderSkill:'advanced',defenderAuto:true}).defenderAuto).toBe(true);
  });
  it('is not shared as a challenge and is compared with bots about as hard',()=>{
    const session=duel().snapshot(),at=(difficulty:number):SessionData=>({...session,adaptive:{...session.adaptive!,rounds:[{difficulty,result:'win'}]}});
    expect(challengeFromSession(session)).toBeNull();expect(challengeFromSession(duel({},null).snapshot())).not.toBeNull();
    expect(conditionOf(at(.41))).toBe(conditionOf(at(.44)));expect(conditionOf(at(.2))).not.toBe(conditionOf(at(.8)));
  });
});

describe('screens',()=>{
  const live={difficulty:.42,target:.55,fights:30,active:true,harder:true,easier:true};
  const record:AdaptiveRecord={version:1,training:'duel',from:.35,before:30,rounds:[{difficulty:.35,result:'win'},{difficulty:.4,result:'loss'}],
    state:{...firstAdaptiveState('normal'),difficulty:.42,fights:32}};
  const text=(html:string)=>html.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ');
  it('offers the choice where the bot skill is chosen',()=>{
    show(duelSettings());
    expect(renderToStaticMarkup(<DuelSetup/>)).toContain('<option value="auto" selected="">');expect(text(renderToStaticMarkup(<DuelSetup/>))).toContain('측정 중 0 / 10');
    expect(renderToStaticMarkup(<CombatControls/>)).toContain('value="auto"');
    show(duelSettings({practiceMap:'mid'}));expect(renderToStaticMarkup(<CombatControls/>)).not.toContain('value="auto"');
    show(duelSettings({defenderAuto:false}));expect(renderToStaticMarkup(<DuelSetup/>)).not.toContain('adaptive-line');
  });
  it('shows today’s difficulty and the change, with buttons only right after the session',()=>{
    const old=renderToStaticMarkup(<AdaptiveResult record={record}/>);expect(text(old)).toContain('42 / 100');expect(text(old)).toContain('+7');expect(old).not.toContain('<button');
    expect(renderToStaticMarkup(<AdaptiveResult record={record} fresh/>)).toContain('<button');
    expect(text(renderToStaticMarkup(<AdaptiveResult record={{...record,before:0}}/>))).toContain('첫 측정');
  });
  it('is complete in English',async()=>{
    await setLocale('en');clearMissingTranslations();
    show(duelSettings());const duelRecord=duel().snapshot().duel!;
    for(const node of [<DuelSetup/>,<CombatControls/>,<AdaptivePause live={live} onShift={()=>{}}/>,<AdaptivePause live={{...live,active:false}} onShift={()=>{}}/>,
      <AdaptiveHud live={live}/>,<AdaptiveHud live={{...live,fights:3}}/>,
      <AdaptiveResult record={record} fresh/>,<AdaptiveResult record={{...record,from:.42}}/>,<AdaptiveResult record={{...record,before:0,state:{...record.state,difficulty:0}}}/>,
      <AdaptiveResult record={{...record,state:{...record.state,difficulty:1}}}/>,<DuelReport record={duelRecord} adaptive/>])renderToStaticMarkup(node);
    show(duelSettings({combatMode:'learning'}));renderToStaticMarkup(<DuelSetup/>);
    expect(missingTranslations()).toEqual([]);
  });
});
