import {afterEach,describe,expect,it} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Simulation} from '../engine/simulation/Simulation';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {HoldMarks} from '../engine/rendering/HoldMarks';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {courseFor} from '../config/mapCourses';
import {emptyInput,type InputState,type SessionData,type Settings} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {holdArena,sightLimit} from '../training/hold/holdArena';
import {HoldSession,type HoldPlan} from '../training/hold/hold';
import {idealGap,holdSummary,nextHoldStep,placed,roundCue} from '../training/hold/holdCoach';
import {HOLD_PROGRAMS,holdOptions,type HoldCue,type HoldOptions,type HoldRecord,type HoldRound} from '../training/hold/holdTypes';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {HoldReport} from '../ui/HoldReport';
import {HoldChoices,HoldHud,cueText} from '../ui/HoldSetup';
import {useApp} from '../app/store';
import {clearMissingTranslations,missingTranslations,setLocale,translateText} from '../i18n/locale';

const DT=1/120,base:HoldOptions={version:1,recent:'',side:1};
const settings=(map:string,seed:number,patch:Partial<Settings>={})=>sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map as Settings['practiceMap'],targetCount:1,seed,analysisWall:false,...patch});
const plans=(map:string,seed:number,options:HoldOptions,rounds=80,result?:(p:HoldPlan)=>'win'|'loss')=>{
  const session=new HoldSession(courseFor(map)!,seed,'rifleA',options);
  return{session,plans:Array.from({length:rounds},(_,i)=>{const p=session.begin(i*20);if(result)session.finish(result(p),i*20+9);return p;})};
};
/** A scripted player: holds past the corner at head height, reacts to what it sees and taps at the head. */
class Player {
  private k:number;private plan:HoldPlan|null=null;private target=-1;private next=Infinity;private ex=0;private ey=0;
  constructor(readonly sim:Simulation,seed:number,private readonly react=.27,private readonly error=.11){this.k=seed*7919+1;}
  private u(){this.k=this.k*48271%2147483647;return this.k/2147483647;}
  private g(){return Math.sqrt(-2*Math.log(this.u()+1e-12))*Math.cos(6.283185*this.u());}
  input():InputState{
    const {sim}=this,hold=sim.hold!,p=hold.plan,m=sim.movement,input=emptyInput();
    if(this.plan!==p){this.plan=p;this.target=-1;}
    const eye={x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z},head=(i:number)=>sim.targets[i].headPosition(sim.origin.clone());
    const sees=(i:number)=>sim.targets[i].active&&visibleBetween(sim.obstacles,eye,head(i));
    if(this.target<0||!sim.targets[this.target].active){
      this.target=[0,1].find(i=>sim.targets[i].enabled&&sees(i))??-1;this.next=sim.time+Math.max(.17,this.react+this.g()*.03);this.ex=this.g()*this.error;this.ey=this.g()*this.error;}
    const limit=sightLimit(p.edge,holdArena(courseFor(sim.practiceMap)!),eye,p.from.z);
    let aim={x:p.edge.x+p.edge.side*(limit+.7),y:hold.headHeight,z:p.from.z};
    if(this.target>=0){const at=head(this.target);
      if(sim.time>this.next-.09)aim={x:at.x+this.ex,y:at.y+this.ey,z:at.z};
      if(sim.time>=this.next&&!hold.between){input.fire=true;input.firePresses=1;this.next=sim.time+.2;this.ex=this.g()*this.error;this.ey=this.g()*this.error;}}
    const dx=aim.x-eye.x,dy=aim.y-eye.y,dz=aim.z-eye.z,yaw=Math.atan2(-dx,-dz);
    sim.yaw+=Math.atan2(Math.sin(yaw-sim.yaw),Math.cos(yaw-sim.yaw));sim.pitch=Math.atan2(dy,Math.hypot(dx,dz));return input;
  }
}
function play(map:string,options:HoldOptions,rounds:number,seed=5,skill:[react?:number,error?:number]=[],patch:Partial<Settings>={}){
  const sim=new Simulation('free','rifleA',settings(map,seed,patch),{hold:options});sim.running=true;const player=new Player(sim,seed,...skill);
  for(let i=0;i<120*60*20&&!sim.completed&&sim.hold!.record.rounds.length<rounds;i++)sim.step(DT,player.input());
  return{sim,record:sim.hold!.snapshot()};
}
const mean=(v:number[])=>v.reduce((a,b)=>a+b,0)/v.length;

describe('hold practice programs',()=>{
  it('plays more rounds in the same time in the fast program',()=>{
    const pace=(options:HoldOptions)=>holdSummary(play('hold-mid',options,40).record).perMinute!;
    const match=pace(base),fast=pace({...base,program:'fast'});
    expect(fast).toBeGreaterThan(match*1.6);
  },30000);
  it('starts the learning program with the two plain ways out',()=>{
    const {plans:all}=plans('hold-mid',3,{...base,program:'learn'},60,()=>'win');
    expect(new Set(all.slice(0,8).map(p=>p.kind)).size).toBeLessThanOrEqual(2);expect(all.slice(0,8).every(p=>p.kind==='wide'||p.kind==='tight')).toBe(true);
    expect(new Set(all.map(p=>p.kind)).size).toBe(5);expect(Math.max(...all.map(p=>p.wait))).toBeLessThanOrEqual(3);
  });
  it('brings the weak spot more often, and a lost round back after two others',()=>{
    const beaten=(p:HoldPlan)=>p.edge.angle==='door'&&p.kind==='crouch',share=(all:HoldPlan[])=>all.filter(beaten).length/all.length;
    const lose=(p:HoldPlan)=>beaten(p)?'loss' as const:'win' as const;
    const weak=mean([1,2,3].map(s=>share(plans('hold-mid',s,{...base,program:'weak',cells:'dCdCdCewewew'},80,lose).plans)));
    expect(weak).toBeGreaterThan(3/15);
    const {plans:all}=plans('hold-mid',4,{...base,program:'weak',cells:''},12,p=>p.setOffAt<20?'loss':'win');
    expect([all[3].edge.angle,all[3].kind]).toEqual([all[0].edge.angle,all[0].kind]);
  });
  it('sends two bots, and a round is won only when both are down',()=>{
    const {sim,record}=play('hold-mid',{...base,program:'double'},40,7,[.2,.05],{defenderSkill:'beginner'});
    expect(sim.targets.filter(t=>t.enabled)).toHaveLength(2);
    const won=record.rounds.filter(r=>r.result==='win');expect(won.length).toBeGreaterThan(5);
    for(const r of won)expect(r.follow).toBeGreaterThanOrEqual(0);
    expect(sim.kills.length).toBeGreaterThanOrEqual(won.length*2);expect(record.rounds.some(r=>r.result==='loss')).toBe(true);
    for(const p of plans('hold-close',2,{...base,program:'double'}).plans){
      expect(p.second!.setOffAt).toBeGreaterThan(p.setOffAt);expect(Math.abs(p.second!.to.x-p.to.x)+Math.abs(p.second!.setOffAt-p.setOffAt)).toBeGreaterThan(.3);
      expect((p.second!.from.x-p.edge.x)*p.edge.side).toBeLessThan(0);}
  },30000);
  it('follows the level of the player',()=>{
    const level=(skill:[number,number])=>play('hold-mid',{...base,program:'fast',level:4},50,3,skill).record;
    const strong=level([.17,.05]),slow=level([.5,.2]);
    expect(strong.level!).toBeGreaterThan(slow.level!+1);expect(strong.rounds[0].level).toBe(4);
    for(const r of [...strong.rounds,...slow.rounds]){expect(r.level).toBeGreaterThanOrEqual(1);expect(r.level).toBeLessThanOrEqual(7);}
  },30000);
  it('ends the session after the chosen number of rounds',()=>{
    const sim=new Simulation('free','rifleA',settings('hold-close',3),{hold:{...base,program:'fast',rounds:3}});sim.running=true;let finished=0;sim.onFinish=()=>{finished++;};
    for(let i=0;i<120*90&&!sim.completed;i++)sim.step(DT,emptyInput());
    expect(finished).toBe(1);expect(sim.completed).toBe(true);expect(sim.hold!.record.rounds).toHaveLength(3);
  },30000);
  it('replays every program to the same checksum',async()=>{
    for(const program of [undefined,'learn','fast','weak','double'] as const){
      const options:HoldOptions={...base,level:3,rounds:4,...(program?{program}:{}),...(program==='weak'?{cells:'dCew'}:{})};
      const sim=new Simulation('free','rifleA',settings('hold-mixed',17),{hold:options}),recorder=new ReplayRecorder(sim);sim.running=true;
      for(let n=0;n<120*14;n++)sim.step(DT,{...emptyInput(),fire:n%90<4});
      expect((await new ReplayPlayer(recorder.finish()!).verify()).passed,program).toBe(true);
    }
  },60000);
  it('accepts only options it knows',()=>{
    const all={...base,program:'weak',level:7,rounds:20,cells:'eWdq'} as const;expect(validateSessionOptions({hold:all})).toEqual({hold:all});
    for(const bad of [{program:'match'},{program:'x'},{level:0},{level:8},{level:1.5},{rounds:0},{rounds:201},{cells:'ew'},{program:'fast',cells:'ew'},{program:'weak',cells:'e'},{other:1}])
      expect(()=>validateSessionOptions({hold:{...base,...bad}} as never),JSON.stringify(bad)).toThrow();
  });
});
describe('hold arena with changing distance and height',()=>{
  const course=courseFor('hold-mixed')!,arena=holdArena(course);
  it('has ground and raised lanes on both sides, and starts at many distances',()=>{
    for(const side of [1,-1] as const){
      const edges=arena.edges.filter(e=>e.side===side);expect(edges.some(e=>e.floor)).toBe(true);expect(edges.some(e=>!e.floor)).toBe(true);
      expect(new Set(edges.map(e=>e.angle)).size).toBe(3);
      const {plans:all}=plans('hold-mixed',2,{...base,side});const distance=all.map(p=>p.player.z-arena.near);
      expect(Math.min(...distance)).toBeLessThan(10);expect(Math.max(...distance)).toBeGreaterThan(18);
      for(const p of all){expect(p.from.y).toBe(p.edge.floor??0);expect(distance.every(d=>d>=8&&d<=20)).toBe(true);}
    }
  });
  it('keeps the bot hidden until it sets off, then brings it out on its own floor',()=>{
    const sim=new Simulation('free','rifleA',settings('hold-mixed',9),{hold:base});sim.running=true;const seen=new Set<number>();
    for(let i=0;i<120*120;i++){sim.step(DT,emptyInput());
      const {plan,between}=sim.hold!,bot=sim.targets[0],m=sim.movement.position;if(between||!bot.active)continue;
      expect(bot.position.y).toBeCloseTo(plan.edge.floor??0,3);
      const sees=visibleBetween(sim.obstacles,{x:m.x,y:m.y+sim.movement.eyeHeight,z:m.z},bot.headPosition(sim.origin.clone()));
      if(sim.time<plan.setOffAt)expect(sees).toBe(false);else if(sees)seen.add(plan.edge.floor??0);}
    expect([...seen].sort()).toEqual([0,1.1]);
  },30000);
});
describe('hold feedback',()=>{
  afterEach(async()=>{await setLocale('ko');clearMissingTranslations();useApp.setState({settings:DEFAULT_SETTINGS});});
  const round=(over:Partial<HoldRound['sample']>={},r:Partial<HoldRound>={}):HoldRound=>({index:0,start:0,end:4,result:'win',angle:'edge',side:1,wait:2,damageTaken:0,...r,
    sample:{outcome:'win',kind:'wide',held:{gap:.75,height:0},head:[[0,0],[.1,.3],[.2,.6],[.3,.75]],shot:{after:.3,head:true,speed:0},early:0,sweep:0,...over}});
  const record=(rounds:HoldRound[],over:Partial<HoldRecord>={}):HoldRecord=>({version:1,weapon:'rifleA',arena:'hold-mid',direction:1,rounds,...over});
  it('names the first thing that went wrong in a round',()=>{
    const id=(over:Partial<HoldRound['sample']>)=>roundCue(round(over),.75).id;
    expect(id({})).toBe('good');expect(id({early:1})).toBe('early');expect(id({held:null})).toBe('unseen');expect(id({held:{gap:3,height:0}})).toBe('elsewhere');
    expect(id({held:{gap:.75,height:-.3}})).toBe('low');expect(id({held:{gap:.75,height:.3}})).toBe('high');expect(id({held:{gap:0,height:0}})).toBe('hugging');
    expect(id({held:{gap:1.3,height:0}})).toBe('wide');expect(id({shot:{after:.3,head:false,speed:3}})).toBe('moving');expect(id({shot:{after:.7,head:false,speed:0}})).toBe('slow');
  });
  it('fits the spot to the first shots of the player, and agrees with one who holds well',()=>{
    const {record:r}=play('hold-mid',{...base,program:'fast'},40),ideal=idealGap(r.rounds),after=(t:number)=>idealGap(Array.from({length:8},()=>round({shot:{after:t,head:true,speed:0}})));
    expect(idealGap([])).toBe(.8);expect(after(.4)).toBeGreaterThan(after(.28));expect(after(2)).toBeLessThanOrEqual(1.05);expect(after(.05)).toBeGreaterThanOrEqual(.6);
    expect(r.rounds.filter(x=>placed(x,ideal)).length/r.rounds.length).toBeGreaterThan(.6);
  },30000);
  it('chooses the next set from what the last one showed',()=>{
    const many=(n:number,f:(i:number)=>HoldRound)=>Array.from({length:n},(_,i)=>f(i)),next=(r:HoldRecord)=>nextHoldStep(r)?.id;
    expect(next(record(many(5,()=>round())))).toBeUndefined();
    expect(next(record(many(12,()=>round({held:{gap:.75,height:-.4}}))))).toBe('learn');
    expect(next(record(many(12,i=>i<5?round({kind:'crouch'},{result:'loss',angle:'door'}):round())))).toBe('weak');
    expect(next(record(many(12,()=>round({shot:{after:.55,head:true,speed:0},head:[[0,0],[.3,.75]]}))))).toBe('fast');
    expect(next(record(many(12,()=>round())))).toBe('mixed');expect(next(record(many(12,()=>round()),{arena:'hold-mixed'}))).toBe('double');
    expect(next(record(many(12,()=>round()),{arena:'hold-mixed',program:'double'}))).toBe('repeat');
  });
  it('fills the options from the settings and the saved rounds',()=>{
    const s={...DEFAULT_SETTINGS,holdProgram:'weak' as const,holdRounds:40,defenderSkill:'advanced' as const};
    expect(holdOptions([],s)).toEqual({version:1,recent:'',side:1,program:'weak',level:5,rounds:40,cells:''});
    const past=[{createdAt:2,hold:record([round({kind:'jiggle'},{result:'loss',angle:'both'})],{level:6})},{createdAt:1,hold:record([round(),round({},{side:-1})],{level:2})}];
    expect(holdOptions(past,s)).toMatchObject({recent:'wwJ',cells:'ewbJ',level:6});
    expect(holdOptions([],{...s,holdProgram:'match',holdRounds:0,holdAdaptive:false})).toEqual({version:1,recent:'',side:1});
    expect(sanitizeSettings({holdProgram:'x',holdRounds:7,holdAdaptive:3})).toMatchObject({holdProgram:'match',holdRounds:20,holdAdaptive:true});
  });
  it('shows the spot while learning and the crosshair after a round, without touching the simulation',()=>{
    const sim=new Simulation('free','rifleA',settings('hold-mixed',5),{hold:{...base,program:'learn'}});sim.running=true;const player=new Player(sim,5),marks=new HoldMarks('hold-mixed');
    let waiting=0,review=0;
    for(let i=0;i<120*60;i++){sim.step(DT,player.input());marks.update(sim);const {hold}=sim;
      if(hold!.waiting&&hold!.record.rounds.length<6){waiting++;expect(marks.root.visible).toBe(true);
        expect(marks.dot.visible).toBe(false);expect(marks.ring.position.y).toBeCloseTo(hold!.headHeight,5);}
      else if(hold!.between&&hold!.record.rounds.at(-1)!.sample.held){review++;expect(marks.dot.visible).toBe(true);expect(marks.dot.position.distanceTo(marks.ring.position)).toBeLessThan(1);}
      else if(!hold!.waiting&&!hold!.between)expect(marks.root.visible).toBe(false);}
    expect(waiting).toBeGreaterThan(100);expect(review).toBeGreaterThan(100);marks.dispose();
    const match=new Simulation('free','rifleA',settings('hold-mid',5),{hold:base}),plain=new HoldMarks('hold-mid');plain.update(match);expect(plain.root.visible).toBe(false);
  },30000);
  it('reads in Korean and in complete English',async()=>{
    const set=play('hold-mixed',{...base,program:'double',level:4,rounds:20},20,5).record;
    const sessions=[1,2].map(createdAt=>({createdAt,hold:play('hold-mid',{...base,program:'fast'},12,createdAt).record}) as SessionData);
    const ko=renderToStaticMarkup(h(HoldReport,{record:set,createdAt:9,sessions}));expect(ko).toContain('지난 세트와 비교');expect(ko).toContain('다음 세트:');expect(ko).toContain('두 번째 봇까지');
    await setLocale('en');clearMissingTranslations();
    renderToStaticMarkup(h(HoldReport,{record:set,createdAt:9,sessions}));
    for(const holdProgram of HOLD_PROGRAMS){useApp.setState({settings:{...DEFAULT_SETTINGS,holdProgram}});renderToStaticMarkup(h(HoldChoices,{arena:'hold-mixed',onArena:()=>{}}));}
    for(const id of ['good','early','unseen','elsewhere','low','high','hugging','wide','moving','slow'] as HoldCue['id'][]){
      const cue={id,good:id==='good',value:.42};expect(translateText(cueText(cue))).not.toMatch(/[가-힣]/);
      renderToStaticMarkup(h(HoldHud,{live:{round:3,goal:20,level:4,placedStreak:3,cue,wins:1,losses:1,draws:0,between:true,resumeIn:1,last:round()}}));}
    const steps=[record(Array.from({length:12},()=>round({held:{gap:.75,height:-.4}}))),record(Array.from({length:12},(_,i)=>i<5?round({kind:'crouch'},{result:'loss',angle:'door'}):round())),
      record(Array.from({length:12},()=>round({shot:{after:.55,head:true,speed:0},head:[[0,0],[.3,.75]]}))),record(Array.from({length:12},()=>round())),
      record(Array.from({length:12},()=>round()),{arena:'hold-mixed'}),record(Array.from({length:12},()=>round()),{arena:'hold-mixed',program:'double'})];
    for(const r of steps){expect(translateText(nextHoldStep(r)!.reason)).not.toMatch(/[가-힣]/);renderToStaticMarkup(h(HoldReport,{record:r}));}
    expect(missingTranslations()).toEqual([]);
  },60000);
});
