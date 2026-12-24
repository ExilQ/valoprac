import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {PREFERENCES} from '../app/sync/entries';
import {aimKeyProblem,resolveAimKey} from '../config/aimKey';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {resolveUseKey,storeUseKey,useKeyProblem} from '../config/useKey';
import {BEACON_SOUNDS} from '../engine/audio/beaconSound';
import {renderSound} from '../engine/audio/soundBank';
import {SiteMarks} from '../engine/rendering/SiteMarks';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {deterministicState,simulationChecksum} from '../engine/replay/integrity';
import {packInput,unpackInput,USE_FLAG} from '../engine/replay/types';
import {validateReplay} from '../engine/replay/validation';
import {Simulation} from '../engine/simulation/Simulation';
import {levelFor} from '../engine/tactical/levels';
import {emptyInput,type SessionData,type Settings} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import {ADAPTIVE_TRAININGS,firstAdaptiveState,type AdaptiveOptions} from '../training/adaptive/adaptive';
import {adaptiveText,useAdaptive} from '../training/adaptive/useAdaptive';
import {challengeFromSession} from '../training/challenge/challenge';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {siteProblems} from '../training/site/siteCheck';
import {inZone,isSiteMap,SITE_LAYOUTS} from '../training/site/siteLayouts';
import {SiteMind} from '../training/site/SiteMind';
import {reviewSite} from '../training/site/siteReview';
import {SiteSession} from '../training/site/SiteSession';
import {DEFUSE_KEPT,DEFUSE_TIME,PLANT_TIME,SITE_BOTS,SITE_RULES,siteSettings,siteTraining,type SiteRecord,type SiteRound,type SiteTask} from '../training/site/siteTypes';
import {navGridFor} from '../training/squad/NavGrid';
import {squadSpots} from '../training/squad/SquadMind';
import {SquadRounds} from '../training/squad/SquadRounds';
import {conditionOf} from '../training/weekly/report';
import {SiteHud,SiteReport,SiteSetup} from '../ui/SiteTraining';
import {trainingDescription} from '../ui/trainingPresentation';
import {PLAYERS,VirtualSitePlayer} from './support/virtualPlayer';

const MAPS=Object.keys(SITE_LAYOUTS);
const settings=(map:string,patch:Partial<Settings>={})=>sanitizeSettings({...DEFAULT_SETTINGS,...siteSettings(map as Settings['practiceMap']),seed:11,defenderSkill:'expert',defenderAuto:false,
  ...patch});
const start=(task:SiteTask,map='ascent',bots:number=SITE_BOTS[task][0],patch:Partial<Settings>={},adaptive?:AdaptiveOptions)=>{
  const sim=new Simulation('free','rifleA',settings(map,patch),{site:{version:1,task,bots},...(adaptive?{adaptive}:{})});sim.running=true;return sim;};
const adaptiveFor=(task:SiteTask,bots:number):AdaptiveOptions=>({version:1,training:siteTraining(task,bots),state:firstAdaptiveState('normal')});
const tick=(sim:Simulation,seconds:number,each?:()=>void,use=false)=>{for(let i=0;i<Math.round(seconds*120);i++){sim.step(1/120,use?{...emptyInput(),use:true}:emptyInput());each?.();}};
const inner=(sim:Simulation)=>sim as unknown as {eliminateTarget:(t:unknown)=>void};
const bots=(sim:Simulation)=>sim.targets.filter(t=>t.enabled&&t.active);
const mind=(sim:Simulation)=>sim.defenders!.squad as SiteMind;
/** The bots neither see nor meet the player. */
const blind=(sim:Simulation)=>{(sim.defenders as unknown as {detect:()=>void}).detect=()=>{};return sim;};
const stand=(sim:Simulation,p:{x:number;y:number;z:number})=>{sim.movement.position.set(p.x,p.y,p.z);sim.movement.previous.copy(sim.movement.position);};
const clear=(sim:Simulation)=>{for(const t of bots(sim))inner(sim).eliminateTarget(t);};
const initial={...useApp.getInitialState()};
beforeEach(()=>{const items=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);},removeItem:(k:string)=>{items.delete(k);}});
  useAdaptive.setState({trainings:{}});});
afterEach(async()=>{storeUseKey('');Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();vi.unstubAllGlobals();});

describe('sites',()=>{
  it('opens on four maps',()=>{expect(MAPS).toHaveLength(4);expect(isSiteMap('range')).toBe(false);});
  it.each(MAPS)('%s: both ways lead in, every start is hidden, and no corner of the zone is out of sight',map=>{
    const level=levelFor(map)!,layout=SITE_LAYOUTS[map];expect(siteProblems(level,layout)).toEqual([]);
    expect(siteProblems(level,{...layout,plants:[[500,0,500]]}).length).toBeGreaterThan(0);
  });
  it('uses both ways in equally often, and noise on the wrong side only when the bots are difficult',()=>{
    const session=new SiteSession('ascent',{version:1,task:'defend',bots:4},7),count=[0,0],ways=SITE_LAYOUTS.ascent.ways;let feints=0,easy=0;
    for(let i=0;i<40;i++){
      const plan=session.next('expert',undefined,[]).plan.entry!,at=plan.ways.at(-1)!.at(-1)!;count[ways.findIndex(w=>w.at[0]===at.x&&w.at[2]===at.z)]++;
      expect(plan.ways.every(way=>way.at(-1)===at)).toBe(true);if(plan.quiet)feints++;
    }
    for(let i=0;i<20;i++)if(session.next('normal',undefined,[]).plan.entry!.quiet)easy++;
    expect(count).toEqual([20,20]);expect(feints).toBeGreaterThan(12);expect(feints).toBeLessThan(36);expect(easy).toBe(0);
  });
});

describe('what the bots know',()=>{
  it.each(['defend','retake'] as const)('%s: is the same wherever a player nobody has noticed is',task=>{
    let unnoticed=0;const seen=new Set<string>();
    for(const spot of squadSpots(navGridFor(levelFor('lotus')!)).filter((_,i)=>i%4===0)){
      const sim=start(task,'lotus',3),way:unknown[]=[];stand(sim,spot);
      for(let i=0;i<120*6&&sim.defenders!.memories.every(m=>!m.known);i++){sim.step(1/120,emptyInput());
        if(i%30===0)way.push(sim.targets.slice(0,3).map(t=>[t.position.toArray(),t.velocity.toArray()]),sim.defenders!.memories.slice(0,3).map(m=>m.face));}
      if(sim.defenders!.memories.some(m=>m.known))continue;
      unnoticed++;seen.add(JSON.stringify([way,mind(sim)]));
    }
    expect(unnoticed).toBeGreaterThan(4);expect(seen.size).toBe(1);
  });
});

describe('defence',()=>{
  it.each(MAPS)('%s: unseen bots come in, and one sets the beacon up in four seconds',map=>{
    const sim=blind(start('defend',map,5)),sounds:string[]=[];sim.onSiteSound=s=>sounds.push(s.kind);let from=-1,knelt=0;
    tick(sim,40,()=>{const {planting}=mind(sim);if(planting===null||!sim.site!.running)return;
      if(from<0)from=sim.time;const t=sim.targets[planting];knelt=Math.max(knelt,Math.hypot(t.velocity.x,t.velocity.z));expect(inZone(SITE_LAYOUTS[map],t.position,.5)).toBe(true);});
    const [round]=sim.site!.record().rounds;expect(round).toMatchObject({end:'planted',result:'loss',contact:null});
    expect(round.duration-from).toBeCloseTo(PLANT_TIME,1);expect(round.duration).toBeLessThan(30);expect(knelt).toBeLessThan(.6);
    expect(sounds.filter(k=>k==='plant').length).toBeGreaterThan(6);expect(sounds).toContain('done');
  });
  it('starts again from nothing when the bot at the beacon falls or sees the player',()=>{
    const sim=blind(start('defend','sunset',4));for(let i=0;i<120*40&&mind(sim).planting===null;i++)sim.step(1/120,emptyInput());
    tick(sim,2);expect(sim.site!.siteLive()).toMatchObject({busy:true});expect(sim.site!.siteLive().progress).toBeGreaterThan(.4);
    inner(sim).eliminateTarget(sim.targets[mind(sim).planting!]);tick(sim,.1);
    expect(sim.site!.siteLive()).toMatchObject({busy:false,progress:0});
    for(let i=0;i<120*20&&mind(sim).planting===null;i++)sim.step(1/120,emptyInput());
    const next=mind(sim).planting!;expect(next).not.toBeNull();sim.defenders!.memories[next].visible=.2;
    mind(sim).guide(next,sim.targets,sim.defenders!.memories[next],{phase:'fight'} as never,sim.time);
    expect(mind(sim).planting).toBeNull();
  });
  it('is won by holding out for 60 seconds, or with nobody left',()=>{
    const sim=blind(start('defend','corrode',3));clear(sim);expect(sim.site!.record().rounds[0]).toMatchObject({end:'clear',result:'win'});
    tick(sim,SITE_RULES.defend.pause+.05);expect(sim.site!.rounds).toHaveLength(1);
    // Nobody sets it up: the carrier is never chosen.
    (mind(sim) as unknown as {chooseAt:number}).chooseAt=1e9;tick(sim,SITE_RULES.defend.limit+.1);
    expect(sim.site!.record().rounds[1]).toMatchObject({end:'held',result:'win',left:0});
  });
  it('makes noise on one side while the others walk in quietly on the other',()=>{
    let sim=blind(start('defend','ascent',4));
    for(let seed=1;!(mind(sim) as unknown as {site:{entry:{quiet:boolean}}}).site.entry.quiet;seed++)sim=blind(start('defend','ascent',4,{seed}));
    const {entry}=(mind(sim) as unknown as {site:{entry:{ways:{x:number;z:number}[][]}}}).site,top=[0,0,0,0];
    expect(entry.ways.map(w=>w.length)).toEqual([3,1,1,1]);
    tick(sim,5,()=>sim.targets.slice(0,4).forEach((t,i)=>{top[i]=Math.max(top[i],Math.hypot(t.velocity.x,t.velocity.z));}));
    expect(top[0]).toBeGreaterThan(4);for(const v of top.slice(1))expect(v).toBeLessThan(2.71);
  });
  it('measures how long the player took to look at the way in',()=>{
    const layout=SITE_LAYOUTS.ascent,session=new SiteSession('ascent',{version:1,task:'defend',bots:3},3);
    const play=(yawAt:(t:number,right:number)=>number)=>{
      const {plan,player}=session.next('normal',undefined,[]),at=plan.entry!.ways[0].at(-1)!,right=Math.atan2(player.x-at.x,player.z-at.z);
      session.begin(0);for(let i=1;i<=80;i++){const time=i/10;session.observe({time,dt:.1,x:player.x,z:player.z,watching:0,yaw:yawAt(time,right),arrivedAt:time>=5?5:null});}
      session.close('fell',8);return session.record().rounds.at(-1)!;};
    expect(layout.ways).toHaveLength(2);
    expect(play((_,right)=>right).noticed).toBeLessThan(.11);expect(play((_,right)=>right+Math.PI).noticed).toBeNull();
    expect(play((t,right)=>t<7?right+Math.PI:right).noticed).toBeCloseTo(2,0);
  });
});

describe('retake',()=>{
  const atBeacon=(sim:Simulation)=>{stand(sim,sim.site!.beacon);return sim;};
  it('is won by holding the key for seven seconds at the beacon, whoever is left',()=>{
    const sim=atBeacon(blind(start('retake','lotus',2))),sounds:string[]=[];sim.onSiteSound=s=>sounds.push(s.kind);
    tick(sim,DEFUSE_TIME-.1,undefined,true);expect(sim.site!.rounds).toHaveLength(0);tick(sim,.2,undefined,true);
    expect(sim.site!.record().rounds[0]).toMatchObject({end:'defused',result:'win',cuts:0});expect(bots(sim)).toHaveLength(2);
    expect(sounds).toEqual(expect.arrayContaining(['signal','defuse','done']));
  });
  it('keeps the first half, and nothing less',()=>{
    const sim=atBeacon(blind(start('retake','lotus',2)));
    tick(sim,DEFUSE_KEPT-.5,undefined,true);tick(sim,.1);expect(sim.site!.siteLive().progress).toBe(0);
    tick(sim,DEFUSE_KEPT+1,undefined,true);tick(sim,.1);expect(sim.site!.siteLive()).toMatchObject({progress:.5,kept:true,busy:false});
    tick(sim,DEFUSE_KEPT+.1,undefined,true);expect(sim.site!.record().rounds[0]).toMatchObject({end:'defused',cuts:2});
  });
  it('holds the player still and quiet, and does nothing away from the beacon',()=>{
    const sim=atBeacon(blind(start('retake','lotus',2))),at=sim.movement.position.clone(),input=()=>({...emptyInput(),forward:1,fire:true,firePresses:1,use:true as const});
    for(let i=0;i<120;i++)sim.step(1/120,input());
    expect(sim.movement.position.distanceTo(at)).toBeLessThan(.01);expect(sim.shots).toHaveLength(0);
    const away=blind(start('retake','lotus',2));for(let i=0;i<240;i++)away.step(1/120,input());
    expect(away.site!.siteLive()).toMatchObject({progress:0,busy:false,near:false});expect(away.shots.length).toBeGreaterThan(0);
  });
  it('is lost when the clock runs out, even with nobody left',()=>{
    const sim=blind(start('retake','ascent',2));clear(sim);expect(sim.site!.running).toBe(true);tick(sim,SITE_RULES.retake.limit+.05);
    const [round]=sim.site!.record().rounds;expect(round).toMatchObject({end:'late',result:'timeout'});expect(round.idle).toBeCloseTo(SITE_RULES.retake.limit,0);
  });
  it.each([['expert',true],['beginner',false]] as const)('%s bots come out for the sound of the beacon: %s',(defenderSkill,come)=>{
    const sim=blind(start('retake','corrode',3,{defenderSkill})),{beacon}=sim.site!,from=sim.targets.slice(0,3).map(t=>t.position.clone());atBeacon(sim);
    tick(sim,1);expect(mind(sim).released).toBe(0);tick(sim,3,undefined,true);
    expect(mind(sim).released).toBe(come?3:0);
    const moved=sim.targets.slice(0,3).filter((t,i)=>t.position.distanceTo(from[i])>1.5||t.position.distanceTo(beacon as never)<1.6).length;
    if(come)expect(moved).toBeGreaterThan(0);else expect(moved).toBe(0);
  });
});

describe('sessions',()=>{
  it('ends after ten rounds and saves them',()=>{
    const sim=blind(start('defend','ascent',3));let ended=0;sim.onFinish=()=>{ended++;};
    for(let i=0;i<SITE_RULES.defend.rounds;i++){clear(sim);tick(sim,SITE_RULES.defend.pause+.05);}
    expect(ended).toBeGreaterThan(0);const {site}=sim.snapshot();expect(site).toMatchObject({version:1,task:'defend',map:'ascent',bots:3,rounds:{length:10}});
    const ways=site!.rounds.map(r=>r.way);expect(Math.abs(ways.filter(w=>w===0).length-5)).toBeLessThanOrEqual(1);
  });
  it('lets the automatic bot follow the results, each task and number of bots on its own',()=>{
    const sim=start('defend','ascent',3,{defenderAuto:true},adaptiveFor('defend',3)),before=sim.adaptive!.live().difficulty;clear(sim);
    expect(sim.adaptive!.live().difficulty).toBeGreaterThan(before);expect(sim.snapshot().adaptive).toMatchObject({training:'defend3',rounds:[{result:'win'}]});
    // Every estimate together still fits what the account keeps.
    const long={...firstAdaptiveState('normal')} as Record<string,number>;for(const key of Object.keys(long))if(typeof long[key]==='number')long[key]=-.12345678901234567;
    const limit=PREFERENCES.find(p=>p.key==='valoprac-adaptive-v1')!.limit;
    expect(adaptiveText(Object.fromEntries(ADAPTIVE_TRAININGS.map(id=>[id,long])) as never).length).toBeLessThan(limit);
  });
  it('costs well under the 2 ms a tick may take with five bots',()=>{
    const sim=blind(start('defend','ascent',5));tick(sim,1);const from=performance.now();tick(sim,12);
    expect((performance.now()-from)/(12*120)).toBeLessThan(2);
  });
  it('takes the options it knows and no others',()=>{
    expect(validateSessionOptions({site:{version:1,task:'retake',bots:3}})).toEqual({site:{version:1,task:'retake',bots:3}});
    expect(validateSessionOptions({site:{version:1,task:'defend',bots:5},adaptive:adaptiveFor('defend',5)}).adaptive?.training).toBe('defend5');
    const site={version:1,task:'defend',bots:3};
    for(const bad of [{site:{...site,bots:2}},{site:{...site,task:'retake',bots:4}},{site:{...site,version:2}},{site:{...site,more:1}},{site:null},{site:{...site,task:'other'}},
      {site,clutch:{version:1,bots:3}},{site,adaptive:adaptiveFor('defend',4)},{site,clutch:{version:1,bots:3},adaptive:adaptiveFor('defend',3)},{adaptive:adaptiveFor('defend',
        3)}])expect(()=>validateSessionOptions(bad)).toThrow();
    expect(()=>start('defend','split')).toThrow();
  });
  it('leaves nothing behind in other trainings',()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'ascent'})),state=deterministicState(sim) as Record<string,unknown>;
    expect('site' in state).toBe(false);expect('site' in sim.snapshot()).toBe(false);expect(JSON.stringify(state)).not.toContain('kneel');
    // The key changes nothing there, and an input without it packs as it always did.
    sim.running=true;const other=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'ascent'}));other.running=true;
    tick(sim,1,undefined,true);tick(other,1);expect(simulationChecksum(sim)).toBe(simulationChecksum(other));
    expect(packInput(emptyInput())[2]&USE_FLAG).toBe(0);expect('use' in unpackInput(packInput(emptyInput()))).toBe(false);expect(unpackInput(packInput({...emptyInput(),use:true})).use).toBe(true);
  });
  it.each(['defend','retake'] as const)('%s: replays to the same end',async task=>{
    const sim=start(task,'corrode',3,{defenderAuto:true},adaptiveFor(task,3)),recorder=new ReplayRecorder(sim),player=new VirtualSitePlayer(sim,3,PLAYERS.strong);
    // The scripted player turns the view itself; a recording knows only the mouse.
    const {yaw,pitch}=sim;sim.look(1,1);const across=sim.yaw-yaw,down=sim.pitch-pitch;
    for(let i=0;i<120*20;i++){const from={yaw:sim.yaw,pitch:sim.pitch},input=player.input(),to={yaw:sim.yaw,pitch:sim.pitch};
      Object.assign(sim,from);sim.look((to.yaw-from.yaw)/across,(to.pitch-from.pitch)/down);sim.step(1/120,input);}
    expect(sim.shots.length).toBeGreaterThan(0);
    const recording=recorder.snapshot()!;recorder.dispose();validateReplay(recording);
    const replay=new ReplayPlayer(recording);expect(await replay.verify()).toMatchObject({passed:true});
    await replay.seek(recording.duration);expect(simulationChecksum(replay.simulation)).toBe(recording.final.checksum);
    const elsewhere=structuredClone(recording);elsewhere.header.map='split';elsewhere.header.initial.settings.practiceMap='split';expect(()=>validateReplay(elsewhere)).toThrow();
  });
  it('records the key, and refuses it in a recording of another training',()=>{
    const sim=blind(start('retake','lotus',2)),recorder=new ReplayRecorder(sim);tick(sim,1,undefined,true);const recording=recorder.snapshot()!;recorder.dispose();
    const flags=recording.commands.flatMap(c=>c[0]===0?[(c[1] as number[])[2]]:[]);expect(flags.every(f=>f&USE_FLAG)).toBe(true);validateReplay(recording);
    const plain=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'lotus'}));plain.running=true;const other=new ReplayRecorder(plain);tick(plain,1,undefined,true);
    const wrong=other.snapshot()!;other.dispose();expect(()=>validateReplay(wrong)).toThrow();
  });
});

describe('key, sounds and marks',()=>{
  it('switches off with G unless another control has it, and never with a key in use',()=>{
    const s=DEFAULT_SETTINGS;expect(resolveUseKey(null,s)).toBe('KeyG');expect(resolveUseKey('KeyH',s)).toBe('KeyH');
    for(const code of ['KeyE','KeyF','KeyW','KeyC','KeyR','Digit1','Space'])expect(useKeyProblem(code,s)).not.toBeNull();
    expect(useKeyProblem('KeyH',s)).toBeNull();expect(resolveAimKey(null,s)).toBe('KeyE');expect(aimKeyProblem('KeyG',s)).toBeNull();
    const taken={...s,bindings:{...s.bindings,walk:'KeyG'}};expect(resolveUseKey(null,taken)).toBe('KeyH');
    expect(PREFERENCES.some(p=>p.key==='valoprac-use-key-v1')).toBe(true);
  });
  it('has four sounds of its own, none silent or clipped',()=>{
    const heard=BEACON_SOUNDS.map(kind=>{const [pcm]=renderSound(`beacon:${kind}`,48000)!,peak=Math.max(...pcm.map(Math.abs));expect(peak).toBeGreaterThan(.1);expect(peak).toBeLessThan(.95);
    expect(Math.abs(pcm.at(-1)!)).toBeLessThan(.001);return pcm.length+peak;});
    expect(new Set(heard).size).toBe(4);expect(renderSound('beacon:other',48000)).toBeNull();
  });
  it('shows the beacon from the start of a retake, and in a defence once it is being set up',()=>{
    const retake=blind(start('retake','lotus',2)),marks=new SiteMarks(retake.site!.site);marks.update(retake);
    expect(marks.beacon.visible).toBe(true);expect(marks.marker.visible).toBe(true);expect(marks.beacon.position.x).toBe(retake.site!.beacon.x);
    const defend=blind(start('defend','lotus',5)),other=new SiteMarks(defend.site!.site);other.update(defend);expect(other.beacon.visible).toBe(false);
    for(let i=0;i<120*40&&mind(defend).planting===null;i++)defend.step(1/120,emptyInput());tick(defend,1);other.update(defend);expect(other.beacon.visible).toBe(true);
    expect(other.marker.visible).toBe(false);
    marks.dispose();other.dispose();
  });
});

const round=(index:number,patch:Partial<SiteRound>={}):SiteRound=>({index,result:'win',end:'clear',duration:30,left:30,one:2,many:0,contact:9,cuts:0,downs:[{at:9,x:-20,z:-30,alone:true,
  moved:null}],...patch});
const defence=(rounds:SiteRound[]):SiteRecord=>({version:1,task:'defend',map:'ascent',bots:3,rounds}),retake=(rounds:SiteRound[]):SiteRecord=>({version:1,task:'retake',map:'ascent',bots:3,rounds});
const six=(patch:(i:number)=>Partial<SiteRound>)=>Array.from({length:6},(_,i)=>round(i,patch(i)));
describe('results',()=>{
  it('names what cost the rounds, and nothing before five of them',()=>{
    const late=defence(six(i=>({result:'loss',end:i<2?'planted':'fell',way:i%2 as 0|1,feint:false,noticed:i%2?null:2})));
    expect(reviewSite(late)).toMatchObject({rounds:6,wins:0,ways:[3,3],noticed:2,missed:3,arrivals:6,tooLate:2,contact:9});expect(reviewSite(late).advice).toEqual(['way','plant']);
    expect(reviewSite(defence(late.rounds.slice(0,4))).advice).toEqual([]);
    expect(reviewSite(defence(six(i=>({way:0,noticed:0,...(i<3?{feint:true,result:'loss',end:'fell'}:{feint:false})})))).advice).toEqual(['feint']);
    expect(reviewSite(retake(six(i=>i<3?{result:'timeout',end:'late',cuts:2,idle:null,left:0}:{end:'defused',idle:6,left:4})))).toMatchObject({tooLate:3,cuts:6,idle:6,left:4,advice:['cuts',
      'late','idle']});
    expect(reviewSite(defence(six(()=>({way:0,feint:false,noticed:0})))).advice).toEqual([]);expect(reviewSite(defence([])).winRate).toBeNull();
  });
  it('is not offered as a challenge and is compared only with the same task and number of bots',()=>{
    const a=start('defend','ascent',3).snapshot(),b=start('retake','ascent',3).snapshot();
    expect(challengeFromSession(a)).toBeNull();expect(conditionOf(a)).not.toBe(conditionOf(b));
  });
  it('starts from the menu with borrowed settings and gives them back',()=>{
    useApp.setState({settings:sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'range',eliminationRule:'any',defenderAuto:true})});
    useApp.getState().startSite('sunset','retake',3);
    expect(useApp.getState()).toMatchObject({screen:'training',mode:'free',sessionOptions:{site:{version:1,task:'retake',bots:3},adaptive:{training:'retake3'}},settings:{practiceMap:'sunset',
      eliminationRule:'damage'}});
    useApp.getState().menu();expect(useApp.getState().settings).toMatchObject({practiceMap:'range',eliminationRule:'any'});
  });
  it('shows the setup, the round and the results in English without a Korean word left',async()=>{
    await setLocale('en');clearMissingTranslations();
    const rounds=new SquadRounds(SITE_RULES.retake,3);rounds.begin(0);const live=rounds.live(30,2),site={progress:.6,near:true,busy:false,kept:true,end:null};
    const hud=(task:SiteTask,patch={})=><SiteHud live={live} site={{task,...site,...patch}} settings={DEFAULT_SETTINGS}/>;
    const bad=defence(six(i=>({result:i?'loss':'win',end:i?'planted':'clear',way:i%2 as 0|1,feint:i<4,noticed:3,many:3,fall:{x:-25,z:-30,alone:false},downs:[{at:4,x:-20,z:-30,alone:false,
      moved:null}]})));
    const slow=retake(six(i=>i<3?{result:'timeout',end:'late',cuts:2,idle:null,left:0}:{end:'defused',idle:6,left:4})),past={id:'a',createdAt:1,site:bad} as SessionData;
    useApp.setState({history:[]});const first=renderToStaticMarkup(<SiteSetup/>);Object.assign(useApp.getInitialState(),{history:[{...past,site:slow}]});
    const second=renderToStaticMarkup(<SiteSetup/>);
    const pages=[first,second,...[hud('retake'),hud('retake',{busy:true}),hud('defend',{busy:true}),...(['clear','held','planted','defused','late','fell'] as const).map(end=>hud('defend',{end})),
      <SiteReport record={bad} sessions={[]}/>,<SiteReport record={bad} sessions={[past]}/>,<SiteReport record={slow} sessions={[]}/>,<SiteReport record={defence(bad.rounds.slice(0,
        2))} sessions={[]}/>,<SiteReport record={retake([])} sessions={[]}/>,
      <>{(['defend','retake'] as const).map(task=>trainingDescription('free',settings('ascent'),{site:{version:1,task,bots:3}}))}</>].map(page=>renderToStaticMarkup(page))];
    expect(pages.join('\n').match(/[가-힣]+/g)).toBeNull();expect(missingTranslations()).toEqual([]);
    expect(first).toContain('Site defence');expect(second).toContain('7 seconds');expect(pages[2]).toContain('<kbd>G</kbd>');
  });
});
