import {afterEach,describe,expect,it,vi} from 'vitest';
import {createElement as h} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {Simulation} from '../engine/simulation/Simulation';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {HOLD_COURSES,courseFor} from '../config/mapCourses';
import {emptyInput,type Settings} from '../engine/types';
import {HoldSession} from '../training/hold/hold';
import {holdDirection,holdMemory,type HoldOptions,type HoldRecord} from '../training/hold/holdTypes';
import {analyzeHold} from '../training/hold/holdReview';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {HoldHud,HoldSetup} from '../ui/HoldSetup';
import {useApp} from '../app/store';

/** 13.25: the side the hold-practice bot comes from is set before the session and never changes in it. */
const DT=1/120,settings=(map:string,seed=1)=>sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:map as Settings['practiceMap'],targetCount:1,seed,analysisWall:false});
const plans=(map:string,seed:number,options:HoldOptions|undefined,rounds=60)=>{
  const session=new HoldSession(courseFor(map as Settings['practiceMap'])!,seed,'rifleA',options);return Array.from({length:rounds},(_,i)=>session.begin(i*20));};

describe('13.25 hold practice: a set direction',()=>{
  for(const course of HOLD_COURSES)for(const side of [1,-1] as const)it(`${course.id}: every round comes ${side===1?'from the left':'from the right'}, at any of the three angles`,()=>{
    const all=[1,2,3].flatMap(seed=>plans(course.id,seed,{version:1,recent:'',side}));
    for(const plan of all){expect(plan.edge.side).toBe(side);expect(Math.sign(plan.to.x-plan.from.x)).toBe(side);}
    expect(new Set(all.map(p=>p.edge.angle)).size).toBe(3);expect(new Set(all.map(p=>p.kind)).size).toBe(5);
    expect(Math.max(...all.map(p=>p.wait))-Math.min(...all.map(p=>p.wait))).toBeGreaterThan(3);
  });
  it('is what the bot really does: it is only ever seen moving out that way',()=>{
    for(const side of [1,-1] as const){
      const sim=new Simulation('free','rifleA',settings('hold-close',6),{hold:{version:1,recent:'',side}});sim.running=true;const bot=sim.targets[0];
      let plan=sim.hold!.plan,furthest=0;const out:number[]=[];
      for(let i=0;i<120*90;i++){sim.step(DT,emptyInput());
        if(sim.hold!.plan!==plan){out.push(furthest);plan=sim.hold!.plan;furthest=0;}
        furthest=Math.max(furthest,(bot.position.x-plan.edge.x)*side);}
      expect(out.length).toBeGreaterThan(5);for(const distance of out)expect(distance).toBeGreaterThan(0);
      const record=sim.hold!.snapshot();expect(record.direction).toBe(side);expect(record.rounds.every(r=>r.side===side)).toBe(true);
    }
  },30000);
  it('leaves sessions recorded without a direction as they were',()=>{
    const old=plans('hold-mid',7,{version:1,recent:''});expect(new Set(old.map(p=>p.edge.side)).size).toBe(2);
    // Read from the code before 13.25.
    expect(old.slice(0,12).map(p=>`${p.edge.booth}${p.edge.side===1?'+':'-'}${p.kind[0]}`).join(' ')).toBe('0+q 2-t 3-t 3-j 1-w 1+t 2-t 1+w 1-w 2-w 3-j 3+q');
    const session=new HoldSession(courseFor('hold-mid')!,7,'rifleA');session.begin(0);
    expect('direction' in session.record).toBe(false);expect('direction' in session.live(0)).toBe(false);
  });
  it('replays to the same checksum, and accepts nothing but the two sides',async()=>{
    const sim=new Simulation('free','rifleA',settings('hold-long',17),{hold:{version:1,recent:'Wt',side:-1}}),recorder=new ReplayRecorder(sim);sim.running=true;
    for(let n=0;n<120*15;n++)sim.step(DT,{...emptyInput(),fire:n%90<4});
    const recording=recorder.finish()!;expect(recording.header.initial.options.hold!.side).toBe(-1);expect((await new ReplayPlayer(recording).verify()).passed).toBe(true);
    expect(validateSessionOptions({hold:{version:1,recent:'',side:1}})).toEqual({hold:{version:1,recent:'',side:1}});
    for(const side of [0,2,'left',null,undefined])expect(()=>validateSessionOptions({hold:{version:1,recent:'',side}} as never)).toThrow();
  },30000);
});
describe('13.25 hold practice: choosing the direction',()=>{
  afterEach(()=>{vi.unstubAllGlobals();useApp.setState({settings:DEFAULT_SETTINGS,sessionOptions:{},screen:'menu'});});
  it('is a saved setting that the session starts with',()=>{
    const plain={holdRounds:0,holdAdaptive:false};
    expect(DEFAULT_SETTINGS.holdSide).toBe('left');expect(sanitizeSettings({holdSide:'right'}).holdSide).toBe('right');expect(sanitizeSettings({holdSide:'up'}).holdSide).toBe('left');
    expect([holdDirection('left'),holdDirection('right')]).toEqual([1,-1]);expect(holdMemory([],-1)).toEqual({version:1,recent:'',side:-1});
    for(const [holdSide,side] of [['left',1],['right',-1]] as const){
      useApp.setState({mode:'free',settings:sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'hold-mid',holdSide,...plain})});useApp.getState().start();
      expect(useApp.getState().sessionOptions.hold).toEqual({version:1,recent:'',side});
    }
  });
  it('is offered in the setup, shown on the scoreboard and known to the advice',()=>{
    const setup=renderToStaticMarkup(h(HoldSetup));expect(setup).toContain('aria-label="봇이 나오는 방향"');expect(setup).toContain('왼쪽에서 오른쪽으로');expect(setup).toContain('오른쪽에서 왼쪽으로');
    const live={round:1,wins:0,losses:0,draws:0,between:false,resumeIn:0,last:null};
    expect(renderToStaticMarkup(h(HoldHud,{live:{...live,direction:-1}}))).toContain('오른쪽에서 왼쪽으로');expect(renderToStaticMarkup(h(HoldHud,{live}))).not.toContain('왼쪽으로');
    const round=(index:number)=>({index,start:0,end:1,result:'loss' as const,angle:'door' as const,side:1 as const,wait:2,damageTaken:150,
      sample:{outcome:'loss' as const,kind:'wide' as const,held:{gap:3,height:0},head:[],shot:null,early:0,sweep:0}});
    const record:HoldRecord={version:1,weapon:'rifleA',arena:'hold-mid',rounds:Array.from({length:10},(_,i)=>round(i))},advice=(r:HoldRecord)=>analyzeHold(r).plan.find(p=>p.id==='elsewhere')!.advice;
    expect(advice(record)).toContain('한쪽을 정해');expect(advice({...record,direction:1})).toContain('고른 방향으로만');
  });
});
