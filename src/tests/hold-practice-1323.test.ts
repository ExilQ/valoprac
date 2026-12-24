import {afterEach,describe,expect,it} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Simulation} from '../engine/simulation/Simulation';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {HOLD_COURSES,courseFor} from '../config/mapCourses';
import {emptyInput,type InputState,type SessionData,type Settings} from '../engine/types';
import {visibleBetween} from '../engine/tactical/levels';
import {holdArena,sightLimit} from '../training/hold/holdArena';
import {HOLD_ROUND_PAUSE,HOLD_TIME_LIMIT} from '../training/hold/hold';
import {holdMemory,type HoldOptions,type HoldRecord,type HoldRound} from '../training/hold/holdTypes';
import {analyzeHold} from '../training/hold/holdReview';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {HoldReport} from '../ui/HoldReport';
import {HoldHud,HoldSetup} from '../ui/HoldSetup';
import {clearMissingTranslations,missingTranslations,setLocale,translateText} from '../i18n/locale';

const DT=1/120,settings=(map:string,skill:Settings['defenderSkill'],seed:number)=>
  sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map as Settings['practiceMap'],targetCount:1,defenderSkill:skill,seed,analysisWall:false});
interface Watch {firstSeen:number[];setOff:number[];shotSpeed:number[];lead:number[];blind:number;}
/** A scripted player who aims past the corner, reacts to what it saw `react` seconds ago and taps at the head. */
class Holder {
  private k:number;private round=-1;private seenAt:number|null=null;private react=.27;private next=0;private ex=0;private ey=0;private past:{x:number;y:number;z:number}[]=[];
  readonly watch:Watch={firstSeen:[],setOff:[],shotSpeed:[],lead:[],blind:0};private movingAt=0;private botShot=false;
  constructor(readonly sim:Simulation,seed:number,private readonly opt:{shoots?:boolean;offset?:number;lift?:number}={}){
    this.k=seed*7919+1;const t=sim.targets[0];
    sim.defenders!.onShot=e=>{
      const speed=Math.hypot(t.velocity.x,t.velocity.z);if(this.seenAt===null)this.watch.blind++;
      if(!this.botShot){this.botShot=true;this.watch.shotSpeed.push(speed);this.watch.lead.push(e.time-this.movingAt);}
    };
  }
  private u(){this.k=this.k*48271%2147483647;return this.k/2147483647;}
  private g(){return Math.sqrt(-2*Math.log(this.u()+1e-12))*Math.cos(6.283185*this.u());}
  input():InputState{
    const {sim,past}=this,hold=sim.hold!,p=hold.plan,m=sim.movement,t=sim.targets[0],input=emptyInput();
    if(this.round!==p.setOffAt){this.round=p.setOffAt;this.seenAt=null;past.length=0;this.botShot=false;this.react=Math.max(.17,.27+this.g()*.04);this.ex=this.g()*.12;this.ey=this.g()*.08;}
    const eye={x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z},head=t.headPosition(sim.origin.clone());past.push({x:head.x,y:head.y,z:head.z});
    if(Math.hypot(t.velocity.x,t.velocity.z)>1)this.movingAt=sim.time;
    const sees=t.active&&!hold.between&&visibleBetween(sim.obstacles,eye,head);
    if(sees&&this.seenAt===null){this.seenAt=sim.time;this.next=sim.time+this.react;this.watch.firstSeen.push(sim.time);this.watch.setOff.push(p.setOffAt);}
    const limit=sightLimit(p.edge,holdArena(courseFor(sim.practiceMap)!),eye,p.from.z);
    let aim={x:p.edge.x+p.edge.side*(limit+(this.opt.offset??.5)),y:1.68+(this.opt.lift??0),z:p.from.z};
    if(this.opt.shoots!==false&&this.seenAt!==null&&sim.time>this.next-.09){
      const old=past[Math.max(0,past.length-13)];aim={x:old.x+this.ex,y:old.y+this.ey,z:old.z};
      if(sees&&sim.time>=this.next){input.fire=true;input.firePresses=1;this.next=sim.time+.17+this.u()*.06;this.ex=this.g()*.11;this.ey=this.g()*.11;}
    }
    const dx=aim.x-eye.x,dy=aim.y-eye.y,dz=aim.z-eye.z,yaw=Math.atan2(-dx,-dz),pitch=Math.atan2(dy,Math.hypot(dx,dz)),turn=Math.PI*2;
    let d=(yaw-sim.yaw)%turn;if(d>Math.PI)d-=turn;if(d<-Math.PI)d+=turn;
    sim.yaw+=d;sim.pitch=pitch;return input;
  }
}
function play(map:string,skill:Settings['defenderSkill'],seed:number,rounds:number,opt:{shoots?:boolean;offset?:number;lift?:number}={},hold?:HoldOptions){
  const sim=new Simulation('free','rifleA',settings(map,skill,seed),hold?{hold}:{});sim.running=true;const holder=new Holder(sim,seed,opt);
  for(let i=0;i<120*60*20&&sim.hold!.record.rounds.length<rounds;i++)sim.step(DT,holder.input());
  return{sim,watch:holder.watch,rounds:sim.hold!.record.rounds as HoldRound[]};
}
const share=(r:HoldRound[],result:string)=>r.filter(x=>x.result===result).length/r.length,median=(v:number[])=>[...v].sort((a,b)=>a-b)[v.length>>1];

describe('13.23 hold arenas',()=>{
  for(const course of HOLD_COURSES.filter(c=>c.id!=='hold-mixed'))it(`${course.id}: four booths, six corners, and a bot that cannot be seen before it sets off`,()=>{
    const arena=holdArena(course);
    expect(arena.edges.map(e=>[e.booth,e.angle,e.side])).toEqual([[0,'edge',1],[1,'both',-1],[1,'both',1],[2,'edge',-1],[3,'door',1],[3,'door',-1]]);
    const {watch,rounds}=play(course.id,'normal',5,25);
    expect(rounds).toHaveLength(25);expect(watch.firstSeen.length).toBeGreaterThan(20);
    watch.firstSeen.forEach((t,i)=>expect(t).toBeGreaterThan(watch.setOff[i]));
    expect(watch.blind,'shots before the bot was in view').toBe(0);
  },30000);
});
describe('13.23 hold rounds',()=>{
  it('ends and restarts every round, varies the wait, the angle and the way out, and records what was held',()=>{
    const {sim,rounds}=play('hold-mid','normal',3,70);
    expect(new Set(rounds.map(r=>r.sample.kind)).size).toBe(5);expect(new Set(rounds.map(r=>r.angle)).size).toBe(3);
    for(const [i,r] of rounds.entries()){
      expect(r.wait).toBeGreaterThanOrEqual(1.6);expect(r.wait).toBeLessThanOrEqual(7);expect(r.end-r.start).toBeLessThanOrEqual(r.wait+HOLD_TIME_LIMIT+.05);
      if(i)expect(r.start-rounds[i-1].end).toBeCloseTo(HOLD_ROUND_PAUSE,1);
    }
    expect(Math.max(...rounds.map(r=>r.wait))-Math.min(...rounds.map(r=>r.wait))).toBeGreaterThan(3);
    const held=rounds.flatMap(r=>r.sample.held?[r.sample.held]:[]);expect(median(held.map(x=>x.gap))).toBeCloseTo(.5,1);expect(median(held.map(x=>x.height))).toBeCloseTo(0,1);
    const saved=sim.snapshot();expect(saved.hold!.rounds).toHaveLength(70);expect(saved.duel).toBeUndefined();
  },30000);
  it('is a contest that gets harder with bot skill, and is played to a result without a shot from the player',()=>{
    const lost=(skill:Settings['defenderSkill'])=>share([11,12,13].flatMap(s=>play('hold-mid',skill,s,60).rounds),'loss');
    const beginner=lost('beginner'),expert=lost('expert');expect(expert).toBeGreaterThan(beginner+.1);expect(expert).toBeLessThan(.75);
    const passive=play('hold-close','advanced',4,12,{shoots:false}).rounds;expect(share(passive,'loss')).toBeGreaterThan(.8);
  },60000);
  it('couples feet and aim: the first shot goes when the bot has just stopped',()=>{
    const {watch}=play('hold-mid','expert',21,80);
    expect(watch.shotSpeed.length).toBeGreaterThan(20);expect(median(watch.shotSpeed)).toBeLessThan(1.7);expect(median(watch.lead)).toBeLessThan(.09);
  },30000);
  it('lets a manual restart drop the unfinished round',()=>{
    const {sim}=play('hold-mid','normal',8,2),setOff=sim.hold!.plan.setOffAt;
    sim.retryTactical();sim.running=true;for(let i=0;i<30;i++)sim.step(DT,emptyInput());
    expect(sim.hold!.record.rounds).toHaveLength(2);expect(sim.hold!.plan.setOffAt).not.toBe(setOff);expect(sim.hold!.between).toBe(false);
  });
});
describe('13.23 memory of what works against the player',()=>{
  const round=(kind:HoldRound['sample']['kind'],result:HoldRound['result'])=>({result,sample:{kind}}) as HoldRound;
  it('turns saved rounds into a short option, oldest first',()=>{
    const session=(createdAt:number,rounds:HoldRound[])=>({createdAt,hold:{version:1,weapon:'rifleA',arena:'hold-mid',rounds} as HoldRecord});
    expect(holdMemory([session(2,[round('wide','loss')]),session(1,[round('tight','win'),round('quiet','draw'),round('crouch','loss')]),{createdAt:3}])).toEqual({version:1,recent:'tCW'});
    expect(holdMemory([session(1,Array.from({length:99},()=>round('jiggle','win')))]).recent).toHaveLength(60);
  });
  it('repeats a way out that beat the player',()=>{
    const wide=(recent:string)=>[1,2,3].flatMap(s=>play('hold-close','normal',s,30,{},{version:1,recent}).rounds.slice(0,30)).filter(r=>r.sample.kind==='wide').length;
    expect(wide('WWWWWWWWWWttttttjjjjjjqqqqqqcccccc')).toBeGreaterThan(wide('wwwwwwwwwwTTTTTTJJJJJJQQQQQQCCCCCC')*1.5);
  },60000);
  it('accepts only this option, alone',()=>{
    expect(validateSessionOptions({hold:{version:1,recent:'wT'}})).toEqual({hold:{version:1,recent:'wT'}});
    for(const bad of [{hold:{version:2,recent:''}},{hold:{version:1,recent:'x'}},{hold:{version:1}},{hold:{version:1,recent:'w'.repeat(61)}},{hold:{version:1,recent:''},rangeConsole:1}])
      expect(()=>validateSessionOptions(bad as never)).toThrow();
  });
  it('replays a session to the same checksum, with its memory',async()=>{
    const sim=new Simulation('free','rifleA',settings('hold-long','expert',17),{hold:{version:1,recent:'WtJq'}}),recorder=new ReplayRecorder(sim);sim.running=true;
    for(let n=0;n<120*20;n++)sim.step(DT,{...emptyInput(),fire:n%90<4,strafe:n%240<60?1:0});
    const recording=recorder.finish()!;expect((await new ReplayPlayer(recording).verify()).passed).toBe(true);
    expect(sim.hold!.record.rounds.length).toBeGreaterThan(0);
  },30000);
});
describe('13.23 hold analysis and screens',()=>{
  afterEach(async()=>{await setLocale('ko');clearMissingTranslations();});
  const advice=(opt:{offset?:number;lift?:number})=>analyzeHold(play('hold-mid','normal',9,30,opt).sim.hold!.snapshot()).plan.map(p=>p.id);
  it('names the mistake that was made, and none when the angle is held well',()=>{
    expect(advice({lift:-.4})).toContain('low');expect(advice({lift:.4})).toContain('high');
    expect(advice({offset:.02})).toContain('hugging');expect(advice({offset:1.7})).toContain('elsewhere');
    for(const id of ['low','high','hugging','wide','early','moving','sweeping'])expect(advice({offset:1})).not.toContain(id);
  },60000);
  it('renders setup, score and result in Korean and in complete English',async()=>{
    const {sim}=play('hold-mid','expert',9,30,{lift:-.4,offset:1}),record=sim.hold!.snapshot();
    const all={...record,rounds:record.rounds.map((r,i)=>({...r,result:i%9===0?'draw' as const:r.result}))};
    const ko=renderToStaticMarkup(h(HoldReport,{record}));expect(ko).toContain('조준선이 머리보다 낮음');expect(ko).toContain('봇이 나온 방식별 승률');
    await setLocale('en');clearMissingTranslations();
    renderToStaticMarkup(h(HoldSetup));renderToStaticMarkup(h(HoldReport,{record:all}));renderToStaticMarkup(h(HoldReport,{record:{...record,rounds:[]}}));
    renderToStaticMarkup(h(HoldReport,{record:{...record,rounds:record.rounds.slice(0,3)}}));
    for(const [i,last] of all.rounds.slice(0,10).entries())renderToStaticMarkup(h(HoldHud,{live:{round:i+1,wins:1,losses:2,draws:0,between:i%2===0,resumeIn:1.2,last}}));
    const ids=['low','high','hugging','wide','early','moving','sweeping'] as const;
    const samples=[{lift:.4},{offset:.02},{offset:1.7}].map(o=>analyzeHold(play('hold-mid','normal',9,30,o).sim.hold!.snapshot()));
    for(const item of samples.flatMap(a=>a.plan)){
      expect([...ids,'peek','elsewhere']).toContain(item.id);for(const text of [item.title,item.evidence,item.advice,item.drill?.label??''])translateText(text);
    }
    // Mistakes the scripted player does not make: moved, fired early, swept, aimed wide, and lost to one kind only.
    const base=record.rounds.filter(r=>r.sample.held&&r.sample.shot).slice(0,12),change=(f:(r:HoldRound,i:number)=>object)=>
      analyzeHold({...record,rounds:base.map((r,i)=>({...r,sample:{...r.sample,held:{gap:.7,height:0},head:[[0,0],[.1,.1]],early:0,sweep:0,...f(r,i)}}) as HoldRound)}).plan;
    const made=[change(()=>({held:{gap:1.4,height:0}})),change(r=>({shot:{...r.sample.shot,speed:3}})),change(()=>({early:2})),change(()=>({sweep:2})),
      ...(['wide','tight','jiggle','quiet','crouch'] as const).map(kind=>change((_,i)=>({kind:i<6?kind:kind==='wide'?'tight':'wide',outcome:i<6?'loss':'win'})))];
    expect(made.map(plan=>plan.map(p=>p.id))).toEqual([['wide'],['moving'],['early'],['sweeping'],['peek'],['peek'],['peek'],['peek'],['peek']]);
    for(const item of made.flat())for(const text of [item.title,item.evidence,item.advice,item.drill?.label??''])translateText(text);
    expect(missingTranslations()).toEqual([]);
    expect(translateText('기다릴 때 조준선이 봇 머리보다 24cm 낮았습니다(중앙값).')).toBe("While you waited, your crosshair sat 24cm below the bot's head (median).");
  },60000);
  it('keeps the field out of every other session',()=>{
    const session:SessionData=new Simulation('free','rifleA',settings('duel','normal',1)).snapshot();expect('hold' in session).toBe(false);
  });
});
