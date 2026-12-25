import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {useApp} from '../app/store';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ListenMarks} from '../engine/rendering/ListenMarks';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {validateReplay} from '../engine/replay/validation';
import {Simulation} from '../engine/simulation/Simulation';
import {visibleBetween} from '../engine/tactical/levels';
import {emptyInput,type HudView} from '../engine/types';
import {composeDaily,completeStep,readDaily,withoutHearing,type DailyBlock} from '../training/daily/daily';
import {challengeFromSession} from '../training/challenge/challenge';
import {directionError,directionPoints} from '../training/listen/ListenSession';
import {APART,listenPlan} from '../training/listen/listenPlan';
import {LISTEN_BANDS,LISTEN_DRILL,LISTEN_STAGES,STAGE_NAMES,listenSummary,sideName,wrapDegrees,type ListenOptions,type ListenSound} from '../training/listen/listenTypes';
import {judgeSoundCheck,soundCheckOrder,soundCheckPassed,storeSoundCheck} from '../training/listen/soundCheck';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import {ListenHud} from '../ui/ListenHud';
import {ListenSetup} from '../ui/ListenSetup';
import {STAGE_NOTES} from '../training/listen/listenTypes';
import {trainingDescription} from '../ui/trainingPresentation';
import {GameHUD} from '../ui/GameHUD';
import {ListenReport} from '../ui/ListenReport';
import {INITIAL_TELEMETRY} from '../engine/Runtime';

const DT=1/120,DEG=180/Math.PI;
const make=(options:ListenOptions={version:1},seed=77)=>new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{listen:options});
interface Hooks {sound?:(e:ListenSound)=>void;tick?:(s:Simulation)=>void;/** Degrees added to a correct aim. */off?:number;silent?:boolean;until?:number;replay?:boolean;}
/** Plays the drill: turns to the last sound of the person asked about, shoots, then presses the right keys. */
function play(s:Simulation,hooks:Hooks={}){
  const last=new Map<number,ListenSound>();let question=-1,again=false;
  s.onListenSound=e=>{last.set(e.source,e);hooks.sound?.(e);};s.running=true;
  while(!s.completed&&s.ticks<120*(hooks.until??600)){
    const live=s.listen!.live(s.time),input=emptyInput();
    if(live.index!==question){question=live.index;last.clear();again=false;}
    if(!hooks.silent&&live.phase==='direction'){
      if(hooks.replay&&!again){again=true;input.reload=true;}
      else if(!hooks.replay||last.size&&live.left<9.99){
        const {x,z}=last.get(live.person-1)!.position,p=s.movement.position,target=Math.atan2(-(x-p.x),-(z-p.z))-(hooks.off??0)/DEG;
        // Through look(), as the mouse does it, so the recorder sees it.
        const before=s.yaw;s.look(100,0);const gain=(s.yaw-before)/100;s.look((target-s.yaw)/gain,0);
        input.fire=true;input.firePresses=1;
      }
    }else if(!hooks.silent&&live.phase==='distance'){
      const at=last.get(live.person-1)!.position,p=s.movement.position,d=Math.hypot(at.x-p.x,at.y-p.y,at.z-p.z);s.answerListen(d<9.5?1:d<16?2:3);
    }else if(!hooks.silent&&live.phase==='floor'){
      const y=last.get(0)!.position.y;s.answerListen(y>2.5?1:y<-1?3:2);
    }
    s.step(DT,input);hooks.tick?.(s);
  }
  return s;
}
afterEach(()=>{vi.unstubAllGlobals();useApp.setState(useApp.getInitialState());});

describe('questions',()=>{
  it('asks 20 questions, five from every quarter around the player, for any seed',()=>{
    for(let seed=1;seed<=400;seed++){
      const plan=listenPlan(seed),counts=[0,0,0,0];expect(plan).toHaveLength(20);
      for(const q of plan)counts[Math.round((wrapDegrees(q.people[0].bearing)+360)/90)%4]++;
      // A bearing right on the border of two quarters may round either way.
      for(const n of counts){expect(n).toBeGreaterThanOrEqual(4);expect(n).toBeLessThanOrEqual(6);}
      const right=plan.reduce((n,q)=>n+Math.sign(Math.sin(q.people[0].bearing/DEG)),0),front=plan.reduce((n,q)=>n+Math.sign(Math.cos(q.people[0].bearing/DEG)),0);
      expect(Math.abs(right)).toBeLessThanOrEqual(10);expect(Math.abs(front)).toBeLessThanOrEqual(10);
    }
  });
  it('has no favourite side over many sessions',()=>{
    let x=0,z=0,n=0;for(let seed=1;seed<=2000;seed++)for(const q of listenPlan(seed))for(const p of q.people){x+=Math.sin(p.bearing/DEG);z+=Math.cos(p.bearing/DEG);n++;}
    expect(Math.abs(x/n)).toBeLessThan(.02);expect(Math.abs(z/n)).toBeLessThan(.02);
  });
  it('goes through the stages in order and keeps people, steps and gunfire apart',()=>{
    for(let seed=1;seed<=300;seed++){
      const plan=listenPlan(seed);expect(plan.map(q=>q.stage)).toEqual(LISTEN_STAGES.flatMap(s=>[s,s,s,s]));
      for(const q of plan){
        for(const p of q.people){const [near,far]=LISTEN_BANDS[p.band];expect(p.distance).toBeGreaterThanOrEqual(near);expect(p.distance).toBeLessThanOrEqual(far);
          if(q.stage!==3)expect(p.floor).toBe(2);}
        if(q.stage===4)expect(Math.abs(wrapDegrees(q.people[0].bearing-q.people[1].bearing))).toBeGreaterThanOrEqual(APART);
        const shots=q.sounds.filter(s=>s.kind==='gunfire');expect(shots.length>0).toBe(q.stage===5);
        if(shots.length)expect(Math.abs(wrapDegrees(Math.atan2(shots[0].right,shots[0].ahead)*DEG-q.people[0].bearing))).toBeGreaterThanOrEqual(APART-1e-6);
        // The last sound of each person is where the answer says.
        q.people.forEach((p,i)=>{const s=q.sounds.filter(e=>e.source===i).at(-1)!;
          expect(wrapDegrees(Math.atan2(s.right,s.ahead)*DEG-p.bearing)).toBeCloseTo(0,6);expect(Math.hypot(s.right,s.ahead,s.up)).toBeCloseTo(p.distance,6);});
      }
    }
    expect(new Set(listenPlan(5,3).map(q=>q.stage))).toEqual(new Set([3]));
  });
});

describe('a session',()=>{
  it('keeps every sound behind the wall and scores a perfect listener 100',()=>{
    const sounds:ListenSound[]=[],s=make();play(s,{sound:e=>{sounds.push(e);const p=s.movement.position;
      expect(visibleBetween(s.obstacles,{x:p.x,y:p.y+s.movement.eyeHeight,z:p.z},e.position)).toBe(false);}});
    expect(s.completed).toBe(true);const record=s.snapshot().listen!;expect(record.results).toHaveLength(20);
    const sum=listenSummary(record.results);expect(sum.score).toBeCloseTo(100,6);expect(sum.error).toBeLessThan(.01);expect(sum.mirrored).toBe(0);
    expect(sum.band.right).toBe(sum.band.asked);expect(sum.floor).toEqual({right:4,asked:4});expect(sum.people).toBe(24);
    expect(new Set(sounds.map(e=>e.kind))).toEqual(new Set(['step','landing','reload','gunfire']));
  });
  it('turns the questions with the player, wherever they look',()=>{
    const s=make({version:1,stage:1});s.yaw=2.1;const heard:ListenSound[]=[];s.onListenSound=e=>heard.push(e);s.running=true;
    while(s.listen!.live(s.time).phase!=='direction')s.step(DT,emptyInput());
    const {bearing}=listenPlan(77^0x115E,1)[0].people[0],{x,z}=heard.at(-1)!.position;
    expect(wrapDegrees((2.1-Math.atan2(-x,-z))*DEG-bearing)).toBeCloseTo(0,5);
  });
  it('shows nothing of the answer before it is given',()=>{
    const marks=new ListenMarks();let hidden=0,shown=0;
    play(make(),{tick:s=>{
      const live=s.listen!.live(s.time);marks.update(s);
      expect(s.targets.some(t=>t.enabled||t.active)).toBe(false);
      if(live.phase==='reveal'){shown++;expect(live.result).toBeDefined();if(!s.listen!.done)expect(marks.people.some(p=>p.visible)).toBe(true);return;}
      hidden++;expect(live.result).toBeUndefined();expect(s.listen!.revealed()).toEqual([]);expect(marks.people.some(p=>p.visible)).toBe(false);
      expect(Object.keys(live).sort()).toEqual(['goal','index','left','people','person','phase','replaysLeft','stage']);
    }});
    expect(hidden).toBeGreaterThan(1000);expect(shown).toBeGreaterThan(1000);marks.dispose();
  });
  it('draws only the drill panel in every view of the training screen',()=>{
    const s=make();s.running=true;while(s.listen!.live(s.time).phase!=='direction')s.step(DT,emptyInput());
    for(const hudView of ['focus','basic','analysis','custom'] as HudView[]){
      const settings={...s.settings,hudView,soundMinimap:true,footstepHud:true,brakingHud:true,practiceHud:true};
      const html=renderToStaticMarkup(h(GameHUD,{runtime:{simulation:s,input:{} as never},settings,telemetry:{...INITIAL_TELEMETRY,listen:s.listen!.live(s.time)},mode:'free',weapon:'rifleA'}));
      expect(html).toContain('소리가 난 쪽을 쏘세요');expect(html).not.toMatch(/발소리|minimap|canvas|hud-left-dock|hud-right-dock/);
    }
  });
  it('fires nothing and does not move the player',()=>{
    const s=make({version:1,stage:1});s.running=true;const start=s.movement.position.clone();
    for(let i=0;i<600;i++)s.step(DT,{...emptyInput(),forward:1,strafe:1,jump:true,jumpPresses:1,fire:true,firePresses:i%20?0:1});
    expect(s.stats.shots).toBe(0);expect(s.shots).toEqual([]);expect(s.movement.position.distanceTo(start)).toBeLessThan(1e-9);expect(s.weapon.ammo).toBe(s.weapon.profile.magazine);
    s.resetTargets();s.configure({targetCount:5});expect(s.targets.some(t=>t.enabled)).toBe(false);
    expect(s.trainingAction({type:'save'} as never).ok).toBe(false);
  });
  it('plays a sound again at most twice, from the same place, and counts it',()=>{
    const heard:ListenSound[]=[],s=play(make({version:1,stage:1}),{replay:true,sound:e=>heard.push(e),until:30});
    const {results}=s.listen!.snapshot();expect(results.length).toBeGreaterThan(1);expect(results.every(r=>r.replays===1)).toBe(true);
    const only=make({version:1,stage:1});let count=0;only.onListenSound=()=>count++;only.running=true;
    while(only.listen!.live(only.time).phase!=='direction')only.step(DT,emptyInput());
    const once=count;for(let i=0;i<5*120;i++)only.step(DT,{...emptyInput(),reload:i%110===0});
    expect(count).toBe(once*3);expect(only.listen!.live(only.time).replaysLeft).toBe(0);
  });
  it('books an unanswered question and moves on',()=>{
    const s=play(make({version:1,stage:2}),{silent:true,until:20}),{results}=s.listen!.snapshot();
    expect(results[0]).toMatchObject({points:0,seconds:null});expect(results[0].sources[0].answer).toBeNull();
    const sum=listenSummary(results);expect(sum).toMatchObject({error:null,seconds:null,answered:0});expect(sum.score).toBe(0);
  });
  it('accepts two people in either order',()=>{
    const s=make({version:1,stage:4}),last=new Map<number,ListenSound>();s.onListenSound=e=>last.set(e.source,e);s.running=true;
    while(!s.listen!.snapshot().results.length){
      const live=s.listen!.live(s.time),input=emptyInput();
      if(live.phase==='direction'){const {x,z}=last.get(live.person===1?1:0)!.position;s.yaw=Math.atan2(-x,-z);input.firePresses=1;input.fire=true;}
      else if(live.phase==='distance'){const p=last.get(live.person===1?1:0)!.position,d=Math.hypot(p.x,p.z);s.answerListen(d<9.5?1:d<16?2:3);}
      s.step(DT,input);
    }
    expect(s.listen!.snapshot().results[0].points).toBeCloseTo(100,4);
  });
});

describe('scoring',()=>{
  it('reads a front/back mix-up as its mirror image and leaves the sides alone',()=>{
    expect(directionError(20,160)).toMatchObject({error:0,mirrored:true});expect(directionError(-150,-35)).toMatchObject({mirrored:true});expect(directionError(-150,-35).error).toBeCloseTo(5);
    expect(directionError(20,-20)).toMatchObject({error:40,mirrored:false});expect(directionError(85,95)).toMatchObject({error:10,mirrored:false});
    expect(directionError(179,-179).error).toBeCloseTo(2);
    expect([directionPoints(5),directionPoints(10),directionPoints(35),directionPoints(60),directionPoints(120)]).toEqual([100,100,50,0,0]);
  });
  it('names sides clockwise from ahead',()=>{expect([0,45,90,180,-90,-45,360].map(sideName)).toEqual(['앞','오른쪽 앞','오른쪽','뒤','왼쪽','왼쪽 앞','앞']);});
  it('counts mix-ups apart from the score',()=>{
    // Off by 180° at the mirror axis is not a mix-up; a constant offset costs points.
    const s=play(make({version:1,stage:1}),{off:35}),sum=listenSummary(s.listen!.snapshot().results);
    expect(sum.error).toBeGreaterThan(20);expect(sum.score).toBeLessThan(80);
  });
});

describe('replays and options',()=>{
  it('verifies a recorded session with its number keys',async()=>{
    const s=make(),recorder=new ReplayRecorder(s);play(s);const recording=recorder.finish()!;
    expect(recording.commands.some(c=>c[0]===13)).toBe(true);expect(recording.events.filter(e=>e.label==='소리 문제')).toHaveLength(20);
    const heard:string[]=[];expect(()=>validateReplay(recording)).not.toThrow();
    const verified=await new ReplayPlayer(recording).verify();expect(verified.mismatches).toEqual([]);expect(verified.passed).toBe(true);
    const player=new ReplayPlayer(recording);player.simulation.onListenSound=e=>heard.push(`${e.kind}:${e.position.x}`);player.advanceToTick(recording.ticks);
    expect(player.simulation.listen!.snapshot()).toEqual(s.listen!.snapshot());expect(heard.length).toBeGreaterThan(40);
    const without=structuredClone(recording) as {header:{initial:{options:object}}};without.header.initial.options={};expect(()=>validateReplay(without)).toThrow();
  },60_000);
  it('rejects the answer command outside the drill and the room without its option',()=>{
    const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS)),r=new ReplayRecorder(s);s.running=true;s.step(DT,emptyInput());const recording=r.finish()!;
    expect('listen' in s.snapshot()).toBe(false);
    recording.commands.splice(1,0,[13,1]);recording.checkpoints.forEach(c=>{c.command++;});expect(()=>validateReplay(recording)).toThrow();
    expect(new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'listen'}).practiceMap).toBe('range');
  });
  it('accepts only its own option',()=>{
    expect(validateSessionOptions({listen:{version:1,stage:4}})).toEqual({listen:{version:1,stage:4}});expect(validateSessionOptions({listen:{version:1}})).toEqual({listen:{version:1}});
    for(const bad of [{version:2},{version:1,stage:6},{version:1,stage:0},{version:1,seed:3},null,{}])expect(()=>validateSessionOptions({listen:bad})).toThrow();
    expect(()=>validateSessionOptions({listen:{version:1},coach:{version:1,drill:'x'}})).toThrow();
  });
});

describe('sound check',()=>{
  const memory=()=>{const m=new Map<string,string>();return {getItem:(k:string)=>m.get(k)??null,setItem:(k:string,v:string)=>{m.set(k,v);},removeItem:(k:string)=>{m.delete(k);}};};
  it('tells a pass from swapped earphones and from speakers',()=>{
    const order=soundCheckOrder();expect([...order].sort()).toEqual(['left','left','right','right']);
    expect(judgeSoundCheck(order,order)).toBe('passed');expect(judgeSoundCheck(order,order.map(s=>s==='left'?'right':'left'))).toBe('swapped');
    expect(judgeSoundCheck(order,['left','left','left','left'])).toBe('unclear');expect(judgeSoundCheck(order,order.map(()=>'unsure'))).toBe('unclear');
  });
  it('holds for a week and is taken back by a failed check',()=>{
    const store=memory(),day=86_400_000;expect(soundCheckPassed(0,store)).toBe(false);storeSoundCheck(true,1000,store);
    expect(soundCheckPassed(1000+6*day,store)).toBe(true);expect(soundCheckPassed(1000+7*day,store)).toBe(false);expect(soundCheckPassed(999,store)).toBe(false);
    storeSoundCheck(false,2000,store);expect(soundCheckPassed(3000,store)).toBe(false);
  });
});

describe("today's training",()=>{
  const plan:DailyBlock[]=[{kind:'warmup',drill:'fs-warm',skill:'firstShot'},{kind:'focus',drill:'fs-adv',skill:'firstShot'}] as never;
  it('has the hearing drill only when the sound check was passed',()=>{
    const without=composeDaily(plan,null,{},20,0),run=composeDaily(plan,null,{},20,0,true);
    expect(without.steps.some(s=>s.kind==='listen')).toBe(false);expect(run.steps.filter(s=>s.kind==='listen')).toHaveLength(1);
    expect(run.steps.findIndex(s=>s.kind==='listen')).toBe(run.steps.filter(s=>s.kind==='warmup').length);
    expect(withoutHearing(run).steps.some(s=>s.kind==='listen')).toBe(false);
  });
  it('starts, books and restores the step',()=>{
    const run={...composeDaily(plan,null,{},20,0,true)};run.steps=[{kind:'listen',drill:LISTEN_DRILL,done:false}];
    const before=structuredClone(useApp.getState().settings);useApp.getState().startDrill(LISTEN_DRILL,0);
    const state=useApp.getState();expect(state.sessionOptions).toEqual({listen:{version:1}});expect(state.settings.practiceMap).toBe('listen');
    const saved=readDaily(JSON.parse(JSON.stringify({minutes:20,run,days:[]})));expect(saved.run?.steps).toEqual(run.steps);
    const session=play(make()).snapshot(),result=completeStep(saved,session,0);expect(result?.counted).toBe(true);expect(result?.state.days).toHaveLength(1);
    const early=play(make(),{until:10}).snapshot();expect(completeStep(saved,early,0)?.counted).toBe(false);
    useApp.getState().menu();expect(useApp.getState().settings).toEqual(before);
  });
});

it('gives the borrowed map back after a session started from the menu',()=>{
  const before=structuredClone(useApp.getState().settings);useApp.getState().startSession({listen:{version:1,stage:2}});
  expect(useApp.getState().settings.practiceMap).toBe('listen');useApp.getState().menu();expect(useApp.getState().settings).toEqual(before);
});
it('reports angle, mix-ups, distance, floor and time, and makes no challenge link',()=>{
  const session=play(make()).snapshot(),html=renderToStaticMarkup(h(ListenReport,{session,record:session.listen!}));
  for(const label of ['각도 오차','거리 정답률','층 정답률','답한 시간','앞뒤를 바꿔 들은 횟수 (총점 제외)',...Object.values(STAGE_NAMES)])expect(html).toContain(label);
  expect(challengeFromSession(session)).toBeNull();
});

it('has English for every line of the drill',async()=>{
  await setLocale('en');clearMissingTranslations();
  const markup=[renderToStaticMarkup(h(ListenSetup,{onStart:()=>{}}))],lives=new Map<string,ReturnType<NonNullable<Simulation['listen']>['live']>>();
  for(const off of [0,50,180]){
    const session=play(make(),{off,tick:s=>{const live=s.listen!.live(s.time);lives.set(`${off}:${live.index}:${live.phase}:${live.person}`,live);}}).snapshot();
    markup.push(renderToStaticMarkup(h(ListenReport,{session,record:session.listen!})));
  }
  for(const live of lives.values())markup.push(renderToStaticMarkup(h(ListenHud,{live})));
  for(const note of [...Object.values(STAGE_NOTES),trainingDescription('free',DEFAULT_SETTINGS,{listen:{version:1}})])markup.push(renderToStaticMarkup(h('p',null,note)));
  const missing=missingTranslations();await setLocale('ko');expect(lives.size).toBeGreaterThan(200);expect(missing).toEqual([]);
});
