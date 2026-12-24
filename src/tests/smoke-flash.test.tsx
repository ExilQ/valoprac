import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync,readdirSync} from 'node:fs';
import {renderToStaticMarkup} from 'react-dom/server';
import {Mesh,PerspectiveCamera,Raycaster,Vector3} from 'three';
import {useApp} from '../app/store';
import {applyEntries,PREFERENCES} from '../app/sync/entries';
import {FLASH_COVER,flashStyle} from '../components/FlashOverlay';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {FLASH_VIEW_KEY,loadFlashView,storeFlashView} from '../config/flashView';
import {FLASH_SOUNDS} from '../engine/audio/flashSound';
import {renderSound} from '../engine/audio/soundBank';
import {SmokeMarks,VEIL_MARGIN} from '../engine/rendering/SmokeMarks';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {deterministicState,simulationChecksum} from '../engine/replay/integrity';
import {validateReplay} from '../engine/replay/validation';
import {Simulation} from '../engine/simulation/Simulation';
import {levelFor} from '../engine/tactical/levels';
import {inSmoke,smokeBetween,type Smoke} from '../engine/tactical/smoke';
import {emptyInput,type SessionData,type Settings} from '../engine/types';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import {ADAPTIVE_TRAININGS,firstAdaptiveState,type AdaptiveOptions} from '../training/adaptive/adaptive';
import {adaptiveText,useAdaptive} from '../training/adaptive/useAdaptive';
import {challengeFromSession} from '../training/challenge/challenge';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {laneProblems} from '../training/smoke/smokeCheck';
import {isSmokeMap,SMOKE_LANES,smokeOf} from '../training/smoke/smokeLanes';
import {reviewSmoke} from '../training/smoke/smokeReview';
import {BLIND_FADE,BLIND_HOLD,blindness,flashExposure,SmokeSession} from '../training/smoke/SmokeSession';
import {SMOKE_BOTS,SMOKE_RULES,SMOKE_TASKS,smokeSettings,smokeTraining,type FlashSound,type SmokeBots,type SmokeRecord,type SmokeRound,type SmokeTask} from '../training/smoke/smokeTypes';
import {SquadRounds} from '../training/squad/SquadRounds';
import {conditionOf} from '../training/weekly/report';
import {SmokeHud,SmokeReport,SmokeSetup} from '../ui/SmokeTraining';
import {trainingDescription} from '../ui/trainingPresentation';
import {PLAYERS,VirtualSmokePlayer} from './support/virtualPlayer';

const MAPS=Object.keys(SMOKE_LANES);
const settings=(map:string,patch:Partial<Settings>={})=>sanitizeSettings({...DEFAULT_SETTINGS,...smokeSettings(map as Settings['practiceMap']),seed:11,
  defenderSkill:'expert',defenderAuto:false,...patch});
const start=(task:SmokeTask,map='ascent',bots:SmokeBots=1,patch:Partial<Settings>={},adaptive?:AdaptiveOptions)=>{
  const sim=new Simulation('free','rifleA',settings(map,patch),{smoke:{version:1,task,bots},...(adaptive?{adaptive}:{})});sim.running=true;return sim;};
const adaptiveFor=(task:SmokeTask,bots:SmokeBots):AdaptiveOptions=>({version:1,training:smokeTraining(task,bots),state:firstAdaptiveState('normal')});
const tick=(sim:Simulation,seconds:number,each?:()=>void)=>{for(let i=0;i<Math.round(seconds*120);i++){sim.step(1/120,emptyInput());each?.();}};
const inner=(sim:Simulation)=>sim as unknown as {eliminateTarget:(t:unknown)=>void};
const bots=(sim:Simulation)=>sim.targets.filter(t=>t.enabled&&t.active);
/** The bots neither see nor meet the player. */
const blind=(sim:Simulation)=>{(sim.defenders as unknown as {detect:()=>void}).detect=()=>{};return sim;};
const clear=(sim:Simulation)=>{for(const t of bots(sim))inner(sim).eliminateTarget(t);};
const eyeOf=(sim:Simulation)=>{const {position:p,eyeHeight}=sim.movement;return{x:p.x,y:p.y+eyeHeight,z:p.z};};
const initial={...useApp.getInitialState()};
beforeEach(()=>{const items=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>items.get(k)??null,setItem:(k:string,v:string)=>{items.set(k,v);},removeItem:(k:string)=>{items.delete(k);}});
  useAdaptive.setState({trainings:{}});});
afterEach(async()=>{storeFlashView('bright');Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();vi.unstubAllGlobals();});

describe('places',()=>{
  it('opens on four maps, five places for each training',()=>{
    expect(MAPS).toEqual(['ascent','sunset','lotus','corrode']);expect(isSmokeMap('range')).toBe(false);
    for(const map of MAPS)for(const task of SMOKE_TASKS)expect(SMOKE_LANES[map][task]).toHaveLength(5);
  });
  it.each(MAPS)('%s: bots start out of sight and come out where the training says',map=>{
    const level=levelFor(map)!;for(const task of SMOKE_TASKS)for(const lane of SMOKE_LANES[map][task])expect(laneProblems(level,task,lane)).toEqual([]);
    const [lane]=SMOKE_LANES[map].exit;expect(laneProblems(level,'edge',lane).length).toBeGreaterThan(0);
    expect(laneProblems(level,'exit',{...lane,routes:[{...lane.routes[0],from:lane.player},lane.routes[1]]}).length).toBeGreaterThan(0);
  });
});

describe('smoke',()=>{
  const ball:Smoke={x:0,y:1,z:0,r:3.2};
  it('blocks a line that touches the ball, whichever way it is asked',()=>{
    const at=(x:number,z:number,y=1)=>({x,y,z});
    for(const [a,b,blocked] of [[at(0,9),at(0,-9),true],[at(3.1,9),at(3.1,-9),true],[at(3.3,9),at(3.3,-9),false],[at(0,9),at(0,4),false],[at(0,9),at(0,3),true],[at(0,0),at(0,.5),true],
      [at(0,9,4.3),at(0,-9,4.3),false],[at(1,1),at(1,1),true],[at(5,5),at(5,5),false]] as const){expect(smokeBetween(ball,a,b)).toBe(blocked);expect(smokeBetween(ball,b,a)).toBe(blocked);}
    expect(inSmoke(ball,at(0,3))).toBe(true);expect(inSmoke(ball,at(0,3.3))).toBe(false);
  });
  it('is drawn with its edge within ten centimetres of the one that is reckoned with, from every place',()=>{
    let worst=0;
    for(const map of MAPS)for(const task of ['edge','exit'] as const)for(const lane of SMOKE_LANES[map][task]){
      const smoke=smokeOf(lane)!,sim={smoke:{smoke,index:0,flying:()=>null},time:0} as unknown as Simulation,marks=new SmokeMarks();marks.update(sim);marks.root.updateMatrixWorld(true);
      const eye=new Vector3(lane.player[0],lane.player[1]+1.64,lane.player[2]),to=new Vector3(smoke.x,smoke.y,smoke.z).sub(eye),far=to.length();to.normalize();
      const side=new Vector3(-to.z,0,to.x).normalize(),up=new Vector3().crossVectors(side,to),ray=new Raycaster();
      // The edge as the eye sees it: the widest line at each of four turns round the ball that still meets it.
      const edge=(turn:number,blocked:(dir:Vector3)=>boolean)=>{
        const away=side.clone().multiplyScalar(Math.cos(turn)).addScaledVector(up,Math.sin(turn));let low=0,high=Math.PI/3;
        for(let i=0;i<15;i++){const mid=(low+high)/2;if(blocked(to.clone().multiplyScalar(Math.cos(mid)).addScaledVector(away,Math.sin(mid))))low=mid;else high=mid;}
        return Math.sin(low)*far;};
      for(let k=0;k<4;k++){const turn=k*Math.PI/2+.4;
        const seen=edge(turn,dir=>{ray.set(eye,dir);return ray.intersectObject(marks.ball,false).length>0;}),reckoned=edge(turn,dir=>smokeBetween(smoke,eye,eye.clone().addScaledVector(dir,far*2)));
        worst=Math.max(worst,Math.abs(seen-reckoned));}
      marks.dispose();
    }
    expect(worst).toBeLessThan(.1);expect(worst).toBeLessThan(.01);expect(VEIL_MARGIN).toBeLessThan(.1);
  });
  it('is opaque and covers the whole picture from inside, whatever the graphics settings are',()=>{
    const marks=new SmokeMarks(),material=(mesh:Mesh)=>mesh.material as unknown as {transparent:boolean;depthWrite:boolean;fragmentShader:string;vertexShader:string};
    expect(material(marks.ball)).toMatchObject({transparent:false,depthWrite:true});
    for(const mesh of [marks.ball,marks.veil]){expect(material(mesh).fragmentShader).toMatch(/gl_FragColor=vec4\(.*,1\.\);/);expect(material(mesh).fragmentShader).not.toContain('discard');
      expect(material(mesh).fragmentShader.match(/^#include <(tonemapping|colorspace)_fragment>$/gm)).toHaveLength(2);}
    expect(marks.veil.renderOrder).toBeGreaterThan(41);expect(marks.veil.frustumCulled).toBe(false);
    // The veil is a shell round the camera that draws, for every pass alike: there in the smoke, gone outside it.
    const camera=new PerspectiveCamera(75,16/9,.05),size=(x:number)=>{
      camera.position.set(x,1.6,0);camera.updateMatrixWorld(true);
      marks.veil.onBeforeRender(null as never,null as never,camera,null as never,null as never,null as never);
      return new Vector3().setFromMatrixScale(marks.veil.matrixWorld).x;};
    marks.update({smoke:{smoke:ball,index:0,flying:()=>null},time:0} as unknown as Simulation);expect([size(0),size(3),size(3.4),size(9)]).toEqual([1,1,0,0]);
    // Ambient occlusion is left out exactly where the veil is, or it paints the picture black.
    expect([0,3,3.4,9].map(x=>{size(x);return marks.veiled(camera);})).toEqual([true,true,false,false]);
    size(1);expect(new Vector3().setFromMatrixPosition(marks.veil.matrixWorld).toArray()).toEqual([1,1.6,0]);
    // The near plane never cuts into the ball before the veil is up.
    expect(new PerspectiveCamera(75,16/9,.05).near).toBeLessThan(VEIL_MARGIN);
    marks.dispose();
  });
  it('hides both sides from each other: a bot sees the player only when the player could see it',()=>{
    for(const map of MAPS){
      const sim=start('exit',map,2);let hidden=0,seen=0;
      for(let i=0;i<120*14&&sim.smoke!.running;i++){sim.step(1/120,emptyInput());const smoke=sim.smoke!.smoke!,eye=eyeOf(sim);
        for(const t of bots(sim)){const m=sim.defenders!.memories[t.id],head=t.headPosition(new Vector3());
          if(!inSmoke(smoke,head))continue;
          hidden++;expect(m.visible).toBe(0);expect(sim.playerSees(t)&&smokeBetween(smoke,eye,head)&&smokeBetween(smoke,eye,{...head,y:head.y-.48} as Vector3)).toBe(false);}
        if(sim.defenders!.memories.some(m=>m.visible>0))seen++;}
      expect(hidden).toBeGreaterThan(20);expect(seen).toBeGreaterThan(0);
    }
  });
  it('makes a bot lose a player who steps behind it, and never shows where they went',()=>{
    const sim=start('exit','ascent',1),{defenders}=sim,t=sim.targets[0],smoke=sim.smoke!.smoke!;
    // Bot and player on two sides of the smoke, looking at each other.
    const eye=eyeOf(sim),k=2,behind={x:smoke.x+(smoke.x-eye.x)*k/8,z:smoke.z+(smoke.z-eye.z)*k/8};
    const visible=(smoked:boolean)=>{const ai=defenders as unknown as {visible:(...a:unknown[])=>number;setSmoke:(s:Smoke|null)=>void};
      t.spawn(behind.x,behind.z,sim.time,0);t.updatePose(sim.time);const m=defenders!.memories[0],dx=eye.x-behind.x,dz=eye.z-behind.z,d=Math.hypot(dx,dz);m.face={x:dx/d,y:0,z:dz/d};
      ai.setSmoke(smoked?smoke:null);const p={position:sim.movement.position,velocity:sim.movement.velocity,eyeHeight:sim.movement.eyeHeight,crouch:0,grounded:true,yaw:0,pitch:0};
      const out=ai.visible(t,p,m);ai.setSmoke(smoke);return out;};
    expect(visible(true)).toBe(0);expect(visible(false)).toBeGreaterThan(0);
  });
  it('lets sound and bullets through',()=>{
    const sim=blind(start('exit','ascent',1)),t=sim.targets[0],eye=eyeOf(sim),smoke=sim.smoke!.smoke!;
    t.spawn(smoke.x,smoke.z,sim.time,0);t.updatePose(sim.time);t.velocity.set(0,0,0);
    const head=t.headPosition(new Vector3());expect(smokeBetween(smoke,eye,head)).toBe(true);expect(sim.playerSees(t)).toBe(false);
    sim.yaw=Math.atan2(eye.x-head.x,eye.z-head.z);sim.pitch=Math.atan2(head.y-eye.y,Math.hypot(head.x-eye.x,head.z-eye.z));
    for(let i=0;i<200&&!sim.shots.length;i++)sim.step(1/120,{...emptyInput(),fire:sim.time>1.2,firePresses:sim.time>1.2?1:0});
    expect(sim.shots[0].targetId).toBe(0);
    const heard=start('exit','ascent',1),at=heard.movement.position;heard.targets[0].spawn(smoke.x,smoke.z,0,0);
    heard.defenders!.hear({id:1,timestamp:0,position:{x:at.x,y:at.y,z:at.z},radius:40,speed:5,material:'concrete'} as never);expect(heard.defenders!.memories[0].lastHeard).toBe(0);
  });
  it('is asked about in every place that asks about sight',()=>{
    const ai=readFileSync('src/engine/tactical/DefenderAI.ts','utf8').split('\n').filter(l=>l.includes('visibleBetween(')&&!l.startsWith('import'));
    // The one place that defines sight, and hearing.
    expect(ai).toHaveLength(2);expect(ai[0]).toContain('private sight(');expect(ai[1]).toContain('source');
    for(const file of readdirSync('src/ui').filter(f=>f.endsWith('.tsx')))if(readFileSync(`src/ui/${file}`,'utf8').includes('visibleBetween(s.obstacles,eye'))
    expect(readFileSync(`src/ui/${file}`,'utf8')).toContain('s.smoke?s.playerSees(t)');
  });
});

describe('what the bots know',()=>{
  it.each(SMOKE_TASKS)('%s: they take the same way wherever an unnoticed player is',task=>{
    const ways=[0,3,6].map(move=>{const sim=blind(start(task,'lotus',2)),way:unknown[]=[];sim.movement.position.x+=move*.1;sim.movement.previous.copy(sim.movement.position);
      tick(sim,8,()=>way.push(sim.targets.slice(0,2).map(t=>t.position.toArray())));return JSON.stringify(way);});
    expect(new Set(ways).size).toBe(1);
  });
  it.each(MAPS)('%s: every bot waits, then walks its way in every round',map=>{
    for(const task of SMOKE_TASKS){const sim=blind(start(task,map,2));
      for(let round=0;round<5;round++){
        const from=sim.targets.slice(0,2).map(t=>t.position.clone()),smoke=sim.smoke!.smoke;let crossed=0,seen=0;
        tick(sim,1.3);sim.targets.slice(0,2).forEach((t,i)=>expect(t.position.distanceTo(from[i])).toBeLessThan(.05));
        tick(sim,7,()=>{for(const t of bots(sim)){if(smoke&&inSmoke(smoke,t.headPosition(new Vector3())))crossed++;if(sim.playerSees(t))seen++;}});
        expect(seen).toBeGreaterThan(30);if(task==='exit')expect(crossed).toBeGreaterThan(20);
        clear(sim);tick(sim,SMOKE_RULES.pause+.02);
      }}
  });
});

describe('flash',()=>{
  const gaze=(degrees:number)=>({eye:{x:0,y:1.6,z:0},yaw:degrees*Math.PI/180,pitch:0}),at={x:0,y:1.6,z:-6};
  it('gets into the eyes by the angle it is looked at, not at all from a hundred degrees',()=>{
    expect([0,50,75,100,180].map(d=>flashExposure(gaze(d),at))).toEqual([1,expect.closeTo(1,6),expect.closeTo(.5,6),expect.closeTo(0,6),0]);
    expect(flashExposure({...gaze(0),pitch:Math.PI/2},at)).toBeCloseTo(.2,6);
  });
  it('blinds for as long as it got in, and ends',()=>{
    expect(blindness(0,0)).toBe(0);expect(blindness(1,-.1)).toBe(0);expect(blindness(1,.5)).toBe(1);
    expect(blindness(1,BLIND_HOLD+BLIND_FADE)).toBeCloseTo(0,9);expect(blindness(.5,.4)).toBeCloseTo(.7,9);
    expect(blindness(.5,1.1)).toBe(0);
  });
  it.each(MAPS)('%s: comes round the corner in every round, and the bots only after it',map=>{
    const sim=blind(start('flash',map,2)),sounds:FlashSound[]=[],moved:number[]=[];sim.onFlashSound=s=>sounds.push(s);
    for(let round=0;round<5;round++){
      const from=sim.targets.slice(0,2).map(t=>t.position.clone()),begun=sim.time;sounds.length=0;let first=Infinity;
      tick(sim,6,()=>{if(first===Infinity&&sim.targets.slice(0,2).some((t,i)=>t.position.distanceTo(from[i])>.05))first=sim.time;});
      expect(sounds.map(s=>s.kind)).toEqual(['throw','pop']);const [thrown,pop]=sounds;expect(thrown.time-begun).toBeGreaterThan(1.39);expect(pop.time-thrown.time).toBeGreaterThan(.5);
      expect(first).toBeGreaterThanOrEqual(pop.time-.02);moved.push(first-pop.time);
      clear(sim);tick(sim,SMOKE_RULES.pause+.02);
    }
    expect(Math.max(...moved)).toBeLessThan(1);
    for(const {flash} of sim.smoke!.record().rounds)expect(flash!.exposure).toBeGreaterThan(.99);
  });
  it('is dodged by turning round or by a wall, and the time to the first shot is measured from it',()=>{
    const session=new SmokeSession('ascent',{version:1,task:'flash',bots:1},3);
    const play=(degrees:number,open=true)=>{const {player,yaw}=session.next('expert',undefined);session.begin(0);let pop=0;const eye={x:player.x,y:1.64,z:player.z};
      for(let i=1;i<=1200&&pop===0;i++)
      session.observe({time:i/120,dt:1/120,x:player.x,z:player.z,watching:0,inView:0,gaze:{eye,yaw:yaw+degrees*Math.PI/180,pitch:0}},()=>open,s=>{if(s.kind==='pop')pop=s.time;});
      session.shot(pop+.2,false);
      session.observe({time:pop+.5,dt:.1,x:player.x,z:player.z,watching:0,inView:1,gaze:{eye,yaw,pitch:0}},()=>true,()=>{});
      session.shot(pop+.9,true);session.finish('win',pop+1);return session.record().rounds.at(-1)!;};
    expect(play(0).flash!.exposure).toBeGreaterThan(.99);expect(play(180).flash).toEqual({exposure:0,answer:expect.closeTo(.9,1)});expect(play(0,false).flash!.exposure).toBe(0);
    expect(play(180)).toMatchObject({shots:2,wasted:1,blind:1,react:expect.closeTo(.4,1)});
  });
  it('never goes off more than three times in a second, however fast the rounds are won',()=>{
    const sim=blind(start('flash','sunset',1)),pops:number[]=[];sim.onFlashSound=s=>{if(s.kind==='pop'){pops.push(s.time);clear(sim);}};
    tick(sim,60);expect(pops).toHaveLength(SMOKE_RULES.rounds);for(let i=1;i<pops.length;i++)expect(pops[i]-pops[i-1]).toBeGreaterThan(3);
    // One flash rises once and falls once.
    let turns=0,up=true;for(let i=1,last=0;i<300;i++){const v=blindness(.8,i/120);if(v<last&&up){up=false;turns++;}else if(v>last&&!up){up=true;turns++;}last=v;}
    expect(turns).toBe(1);
  });
  it('can be shown dark instead of bright, and covers the same either way',()=>{
    expect(loadFlashView()).toBe('bright');storeFlashView('dark');expect(loadFlashView()).toBe('dark');expect(localStorage.getItem(FLASH_VIEW_KEY)).toBe('dark');
    const luminance=(hex:string)=>[1,3,5].reduce((sum,i,k)=>sum+parseInt(hex.slice(i,i+2),16)*[.2126,.7152,.0722][k],0)/255;
    for(const blind of [0,.4,1])expect(flashStyle('dark',blind).opacity).toBe(flashStyle('bright',blind).opacity);
    expect(flashStyle('dark',1).opacity).toBe(FLASH_COVER);expect(luminance(flashStyle('dark',1).background)).toBeLessThan(.05);expect(luminance(flashStyle('bright',1).background)).toBeLessThan(.92);
    applyEntries({[`store/${FLASH_VIEW_KEY}`]:'bright'},()=>{});expect(loadFlashView()).toBe('bright');expect(PREFERENCES.some(p=>p.key===FLASH_VIEW_KEY)).toBe(true);
  });
  it('has two sounds of its own, none silent or clipped',()=>{
    for(const kind of FLASH_SOUNDS){const [pcm]=renderSound(`flash:${kind}`,48000)!,peak=Math.max(...pcm.map(Math.abs));expect(peak).toBeGreaterThan(.1);expect(peak).toBeLessThan(.95);
      expect(Math.abs(pcm.at(-1)!)).toBeLessThan(.001);}
    expect(renderSound('flash:other',48000)).toBeNull();
  });
  it('is drawn on its way from the corner, and goes out',()=>{
    const sim=blind(start('flash','ascent',1)),marks=new SmokeMarks();let flown=0;
    marks.update(sim);expect(marks.orb.visible).toBe(false);expect(marks.ball.visible).toBe(false);expect(marks.veil.visible).toBe(false);
    tick(sim,6,()=>{marks.update(sim);if(marks.orb.visible)flown++;});expect(flown).toBeGreaterThan(50);expect(marks.orb.visible).toBe(false);marks.dispose();
  });
});

describe('sessions',()=>{
  it('ends after ten rounds and saves them, every place twice',()=>{
    const sim=blind(start('edge','ascent',2)),places:string[]=[];let ended=0;sim.onFinish=()=>{ended++;};
    for(let i=0;i<SMOKE_RULES.rounds;i++){places.push(JSON.stringify(sim.smoke!.smoke));clear(sim);tick(sim,SMOKE_RULES.pause+.05);}
    expect(ended).toBeGreaterThan(0);expect(new Set(places.slice(0,5)).size).toBe(5);expect(new Set(places).size).toBe(5);
    expect(sim.snapshot().smoke).toMatchObject({version:1,task:'edge',map:'ascent',bots:2,rounds:{length:10}});
  });
  it('is lost when the clock runs out',()=>{
    const sim=blind(start('exit','ascent',1));tick(sim,SMOKE_RULES.limit+.05);expect(sim.smoke!.record().rounds[0]).toMatchObject({result:'timeout',react:null,shots:0,wasted:0});
  });
  it('lets the automatic bot follow the results, each training and number of bots on its own',()=>{
    const sim=start('exit','ascent',1,{defenderAuto:true},adaptiveFor('exit',1)),before=sim.adaptive!.live().difficulty;clear(sim);
    expect(sim.adaptive!.live().difficulty).toBeGreaterThan(before);expect(sim.snapshot().adaptive).toMatchObject({training:'exit1',rounds:[{result:'win'}]});
    const long={...firstAdaptiveState('normal')} as Record<string,number>;for(const key of Object.keys(long))if(typeof long[key]==='number')long[key]=-.12345678901234567;
    expect(adaptiveText(Object.fromEntries(ADAPTIVE_TRAININGS.map(id=>[id,long])) as never).length).toBeLessThan(PREFERENCES.find(p=>p.key==='valoprac-adaptive-v1')!.limit);
  });
  it('costs well under the 2 ms a tick may take',()=>{
    const sim=blind(start('edge','ascent',2));tick(sim,1);const from=performance.now();tick(sim,12);expect((performance.now()-from)/(12*120)).toBeLessThan(2);
  });
  it('takes the options it knows and no others',()=>{
    for(const task of SMOKE_TASKS)for(const n of SMOKE_BOTS){const smoke={version:1,task,bots:n};expect(validateSessionOptions({smoke})).toEqual({smoke});
      expect(validateSessionOptions({smoke,adaptive:adaptiveFor(task,n)}).adaptive?.training).toBe(`${task}${n}`);}
    const smoke={version:1,task:'edge',bots:1};
    for(const bad of [{smoke:{...smoke,bots:3}},{smoke:{...smoke,version:2}},{smoke:{...smoke,more:1}},{smoke:null},{smoke:{...smoke,task:'other'}},{smoke,clutch:{version:1,bots:3}},
      {smoke,adaptive:adaptiveFor('edge',2)},{smoke,site:{version:1,task:'defend',bots:3},adaptive:adaptiveFor('edge',1)},
        {adaptive:adaptiveFor('edge',1)}])expect(()=>validateSessionOptions(bad)).toThrow();
    expect(()=>start('edge','split')).toThrow();
  });
  it('leaves nothing behind in other trainings',()=>{
    for(const options of [{},{clutch:{version:1,bots:2}},{site:{version:1,task:'defend',bots:3}}] as const){
      const sim=new Simulation('free','rifleA',settings('ascent'),options);sim.running=true;tick(sim,1);
      expect(JSON.stringify(deterministicState(sim))).not.toMatch(/smoke/i);expect('smoke' in sim.snapshot()).toBe(false);expect((sim.defenders as unknown as {smoke?:Smoke}).smoke).toBeUndefined();}
  });
  it.each(SMOKE_TASKS)('%s: replays to the same end',async task=>{
    const sim=start(task,'corrode',2,{defenderAuto:true},adaptiveFor(task,2));
    // As in the game: with a picture, and with the steps of the bots played.
    let steps=0;sim.renderedTargets.attach();sim.defenders!.onFootstep=()=>{steps++;};
    const recorder=new ReplayRecorder(sim),player=new VirtualSmokePlayer(sim,3,PLAYERS.strong);
    // The scripted player turns the view itself; a recording knows only the mouse.
    const {yaw,pitch}=sim;sim.look(1,1);const across=sim.yaw-yaw,down=sim.pitch-pitch;
    for(let i=0;i<120*20;i++){const from={yaw:sim.yaw,pitch:sim.pitch},input=player.input(),to={yaw:sim.yaw,pitch:sim.pitch};
      Object.assign(sim,from);sim.look((to.yaw-from.yaw)/across,(to.pitch-from.pitch)/down);sim.step(1/120,input);}
    expect(sim.shots.length).toBeGreaterThan(0);expect(steps).toBeGreaterThan(0);
    const recording=recorder.snapshot()!;recorder.dispose();validateReplay(recording);
    const replay=new ReplayPlayer(recording);expect(await replay.verify()).toMatchObject({passed:true});
    await replay.seek(recording.duration);expect(simulationChecksum(replay.simulation)).toBe(recording.final.checksum);
    expect(replay.simulation.smoke!.record()).toEqual(sim.smoke!.record());
    const elsewhere=structuredClone(recording);elsewhere.header.map='split';elsewhere.header.initial.settings.practiceMap='split';expect(()=>validateReplay(elsewhere)).toThrow();
  });
});

const round=(index:number,patch:Partial<SmokeRound>={}):SmokeRound=>({
  index,result:'win',duration:8,one:1,many:0,react:.4,shots:4,wasted:2,blind:0,downs:[{at:5,x:-20,z:-30,alone:true,moved:null}],...patch});
const six=(task:SmokeTask,patch:(i:number)=>Partial<SmokeRound>):SmokeRecord=>({version:1,task,map:'ascent',bots:1,rounds:Array.from({length:6},(_,i)=>round(i,patch(i)))});
describe('results',()=>{
  it('names what cost the rounds, and nothing before five of them',()=>{
    const late=six('edge',i=>i%2?{react:1.2}:{react:null,shots:0,wasted:0});expect(reviewSmoke(late)).toMatchObject({rounds:6,react:expect.closeTo(1.2,9),silent:3,advice:['late']});
    expect(reviewSmoke({rounds:late.rounds.slice(0,4)}).advice).toEqual([]);
    expect(reviewSmoke(six('exit',()=>({shots:10,wasted:8,blind:6})))).toMatchObject({shots:60,wasted:48,blind:36,advice:['blind']});
    expect(reviewSmoke(six('exit',()=>({shots:10,wasted:9,blind:1}))).advice).toEqual(['spread']);
    expect(reviewSmoke(six('flash',i=>({flash:{exposure:i<4?.9:.1,answer:4}})))).toMatchObject({flashes:6,dodged:2,answer:4,advice:['eyes','answer']});
    expect(reviewSmoke(six('edge',()=>({}))).advice).toEqual([]);expect(reviewSmoke({rounds:[]}).winRate).toBeNull();
  });
  it('is not offered as a challenge and is compared only with the same training and number of bots',()=>{
    const [a,b,c]=[start('edge').snapshot(),start('exit').snapshot(),start('edge','ascent',2).snapshot()];
    expect(challengeFromSession(a)).toBeNull();expect(new Set([a,b,c].map(conditionOf)).size).toBe(3);
  });
  it('starts from the menu with borrowed settings and gives them back',()=>{
    useApp.setState({settings:sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'range',eliminationRule:'any',defenderAuto:true})});
    useApp.getState().startSmoke('sunset','flash',2);
    expect(useApp.getState()).toMatchObject({
      screen:'training',mode:'free',sessionOptions:{smoke:{version:1,task:'flash',bots:2},adaptive:{training:'flash2'}},settings:{practiceMap:'sunset',eliminationRule:'damage'}});
    useApp.getState().menu();expect(useApp.getState().settings).toMatchObject({practiceMap:'range',eliminationRule:'any'});
  });
  it('shows the setup, the round and the results in English without a Korean word left',async()=>{
    await setLocale('en');clearMissingTranslations();
    const rounds=new SquadRounds(SMOKE_RULES,2);rounds.begin(0);const live=rounds.live(20,1);
    const hud=(task:SmokeTask,last:SmokeRound|null)=><SmokeHud live={live} smoke={{task,last}}/>;
    const bad=six('exit',i=>({result:i?'loss':'win',react:i%2?1.2:null,shots:10,wasted:9,blind:6,many:3,fall:{x:-25,z:-30,alone:false},downs:[{at:4,x:-20,z:-30,alone:false,moved:null}]}));
    const dazzled=six('flash',()=>({flash:{exposure:.9,answer:4},shots:10,wasted:9,blind:1}));
    const tasks=SMOKE_TASKS.map(task=>{Object.assign(useApp.getInitialState(),{history:[{id:'a',createdAt:1,smoke:{...bad,task}}]});return renderToStaticMarkup(<SmokeSetup/>);});
    const pages=[...tasks,...[hud('edge',null),hud('edge',round(0)),hud('exit',round(0,{react:null})),hud('flash',round(0,{flash:{exposure:.3,answer:1.2}})),
      <SmokeReport record={bad} sessions={[]}/>,<SmokeReport record={bad} sessions={[{id:'a',createdAt:1,smoke:bad} as SessionData]}/>,<SmokeReport record={dazzled} sessions={[]}/>,
      <SmokeReport record={six('edge',i=>({react:1.2,fall:{x:-25,z:-30,alone:true},index:i}))} sessions={[]}/>,<SmokeReport record={six('edge',()=>({}))} sessions={[]}/>,
      <SmokeReport record={{...bad,rounds:bad.rounds.slice(0,2)}} sessions={[]}/>,<SmokeReport record={{...bad,rounds:[]}} sessions={[]}/>,
      <>{SMOKE_TASKS.map(task=>trainingDescription('free',settings('ascent'),{smoke:{version:1,task,bots:2}}))}
      {SMOKE_TASKS.map(task=>trainingDescription('free',settings('ascent'),{smoke:{version:1,task,bots:1}}))}</>].map(page=>renderToStaticMarkup(page))];
    expect(pages.join('\n').match(/[가-힣]+/g)).toBeNull();expect(missingTranslations()).toEqual([]);
    expect(tasks[0]).toContain('edge');expect(tasks[2]).toContain('Flash display');expect(tasks[0]).not.toContain('Flash display');
  });
});
