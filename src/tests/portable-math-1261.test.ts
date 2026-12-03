import {afterEach,describe,expect,it} from 'vitest';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import ts from 'typescript';
import * as P from '../engine/math/portable';
import {CURRENT_MATH_MODE,inPortableMath,resetEngineMathCheck,simPow,withMath} from '../engine/math/deterministic';
import {Simulation} from '../engine/simulation/Simulation';
import {simulationChecksum} from '../engine/replay/integrity';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {validateReplay} from '../engine/replay/validation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput,type Settings} from '../engine/types';

const NAMES=['sin','cos','tan','asin','acos','atan','atan2','exp','log','pow','hypot'] as const;
const original=Object.fromEntries(NAMES.map(n=>[n,Math[n]])) as Record<(typeof NAMES)[number],(...a:number[])=>number>;
afterEach(()=>{for(const n of NAMES)(Math as unknown as Record<string,unknown>)[n]=original[n];});

const view=new DataView(new ArrayBuffer(8));
const hex=(x:number)=>{view.setFloat64(0,x);return view.getBigUint64(0).toString(16).padStart(16,'0');};
let seed=20261203;const random=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;

/** Make the engine's own Math disagree with V8 in the last bits, as another browser might. */
function perturbNativeMath(){
  for(const n of NAMES){const f=original[n];(Math as unknown as Record<string,unknown>)[n]=(...a:number[])=>{const r=f(...a);return Number.isFinite(r)&&r!==0?r*(1+2**-50):r;};}
}

function session(patch:Partial<Settings>,ticks=900){
  const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,...patch}));sim.running=true;const input=emptyInput();
  for(let i=0;i<ticks;i++){input.strafe=(i>>6)%2?1:-1;
    input.forward=(i>>7)%3===0?1:0;
    input.jump=i%97===0;
    input.crouch=(i>>8)%2===1;
    input.fire=i%23<5;
    input.firePresses=i%23===0?1:0;
    sim.step(1/120,input);
    }
  return {sim,checksum:simulationChecksum(sim)};
}
const SESSIONS:[string,Partial<Settings>][]=[
  ['range',{targetCount:5,behavior:'random'}],
  ['duel',{practiceMap:'duel',targetCount:1,botMovement:'random',combatMode:'gunfight'}],
  ['tactical gunfight',{practiceMap:'complex',combatMode:'gunfight',botMovement:'random'}],
  ['course map',{practiceMap:'ascent' as Settings['practiceMap'],combatMode:'gunfight'}],
];

describe('12.61 portable math matches Chromium and never depends on the browser',()=>{
  it('returns exactly what V8 (Chrome, Edge, Whale) returns for every ported function except pow',()=>{
    const gens:Record<string,()=>number[]>={sin:()=>[(random()-.5)*400],cos:()=>[(random()-.5)*400],tan:()=>[(random()-.5)*6],asin:()=>[random()*2-1],acos:()=>[random()*2-1],
      atan:()=>[(random()-.5)*80],atan2:()=>[(random()-.5)*400,(random()-.5)*400],exp:()=>[(random()-.5)*1500],log:()=>[random()*1e4],hypot:()=>[(random()-.5)*400,(random()-.5)*400,(random()-.5)*4]};
    for(const [name,gen] of Object.entries(gens)){
      const ported=(P as unknown as Record<string,(...a:number[])=>number>)[name],native=original[name as keyof typeof original];
      let mismatches=0;for(let i=0;i<100000;i++){const a=gen();if(!Object.is(ported(...a),native(...a)))mismatches++;}
      expect(mismatches,name).toBe(0);
    }
  });
  it('handles the special values the specification defines',()=>{
    expect([P.sin(0),P.sin(-0),P.cos(0),P.sin(Infinity),P.cos(NaN)].map(String)).toEqual(['0','0','1','NaN','NaN']);
    expect(Object.is(P.sin(-0),-0)).toBe(true);expect(Object.is(P.atan2(-0,1),-0)).toBe(true);
    expect([P.atan2(0,-1),P.atan2(-0,-1),P.atan2(1,0),P.atan2(Infinity,-Infinity)]).toEqual([Math.PI,-Math.PI,Math.PI/2,3*Math.PI/4]);
    expect([P.exp(-Infinity),P.exp(Infinity),P.exp(800),P.exp(-800),P.log(0),P.log(-1),P.log(1)]).toEqual([0,Infinity,Infinity,0,-Infinity,NaN,0]);
    expect([P.asin(2),P.acos(-1),P.hypot(),P.hypot(NaN,Infinity),P.hypot(3,4)]).toEqual([NaN,Math.PI,0,Infinity,5]);
    expect([P.pow(2,10),P.pow(-8,1/3),P.pow(0,-1),P.pow(NaN,0),P.pow(4,.5),P.pow(1,Infinity)]).toEqual([1024,NaN,Infinity,1,2,NaN]);
  });
  it('pins golden bit patterns so any engine running this test must produce the same bits',()=>{
    const values=[P.sin(1),P.cos(1),P.tan(.5),P.asin(.3),P.acos(-.7),P.atan2(3,-4),P.exp(1),P.log(10),P.pow(.37,.8),P.hypot(1e-3,2,7)].map(hex);
    expect(values).toEqual([
      '3feaed548f090cee','3fe14a280fb5068c','3fe17b4f5bf3474a','3fd380159e14f6ff','4002c501446cd5f2',
      '4003fc176b7a8560','4005bf0a8b145769','40026bb1bbb55516','3fdce3bc0f80c753','401d1ed52512e6fc',
    ]);
  });
  it('gives a portable session the same checksum when the browser Math differs',()=>{
    expect(CURRENT_MATH_MODE).toBe('portable-1');
    for(const [label,patch] of SESSIONS){
      const reference=session(patch).checksum;perturbNativeMath();
      expect(session(patch).checksum,label).toBe(reference);
      for(const n of NAMES)(Math as unknown as Record<string,unknown>)[n]=original[n];
    }
  },120000);
  it('is a sensitive test: a native-math session does change when the browser Math differs',()=>{
    const run=()=>{const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel',targetCount:1,botMovement:'random'}),{},undefined,undefined,'native');
      sim.running=true;
      const input=emptyInput();
      for(let i=0;i<600;i++){input.strafe=(i>>6)%2?1:-1;
      sim.step(1/120,input);
      }return simulationChecksum(sim);
      };
    const reference=run();perturbNativeMath();expect(run()).not.toBe(reference);
  });
  it('restores the browser Math after every simulation call, even when one throws',()=>{
    const sim=new Simulation('free','rifleA',DEFAULT_SETTINGS);sim.running=true;sim.step(1/120,emptyInput());
    expect(inPortableMath()).toBe(false);expect(Math.sin).toBe(original.sin);
    expect(()=>withMath('portable-1',()=>{expect(Math.sin).toBe(P.sin);throw new Error('boom');})).toThrow('boom');
    expect(Math.sin).toBe(original.sin);expect(simPow(.37,.8)).toBe(.37**.8);
  });
  it('records portable sessions as such and still verifies them',async()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel',targetCount:1,botMovement:'random'}));
    const recorder=new ReplayRecorder(sim);sim.running=true;const input=emptyInput();
    for(let i=0;i<360;i++){input.strafe=(i>>5)%2?1:-1;input.fire=i%30<4;sim.step(1/120,input);}
    const record=recorder.finish()!;expect(record.header.mathVersion).toBe('portable-1');
    const copy=JSON.parse(JSON.stringify(record));validateReplay(copy);
    perturbNativeMath();
    expect(await new ReplayPlayer(copy).verify()).toMatchObject({passed:true});
  });
  it('matches V8 on awkward inputs too: thresholds, poles, subnormals, ±0, infinities',()=>{
    const view2=new DataView(new ArrayBuffer(8));const fromHi=(hi:number,lo=0)=>{view2.setUint32(0,hi>>>0);view2.setUint32(4,lo>>>0);return view2.getFloat64(0);};
    const pts=new Set<number>([0,-0,1,-1,.5,2,10,1e-300,5e-324,-5e-324,2.2250738585072014e-308,Infinity,-Infinity,NaN,Math.PI,Math.E,709.7827128933840,-745.1332191019411]);
    for(let k=-60;k<=19;k++)pts.add(2**k);for(let n=-40;n<=40;n++){pts.add(n*Math.PI/2);pts.add(n/8);}
    const thresholds=[0x3e400000,0x3fe921fb,0x4002d97c,0x3e300000,0x3fe59428,0x3fdc0000,0x3fe60000,0x3ff30000,0x40038000,0x44100000,
      0x3fe00000,0x3fef3333,0x3c600000,0x40862e42,0x3fd62e42,0x3ff0a2b2,0x00100000,0x3fd33333,0x3fe90000];
    for(const t of thresholds)
      for(const d of [-1,0,1])for(const lo of [0,1,0xffffffff]){const x=fromHi(t+d,lo);pts.add(x);pts.add(-x);}
    const xs=[...pts];const bad:string[]=[];
    // Trig arguments are checked below 2^19·π/2, the range the medium reduction covers exactly (the simulation stays under 50 rad).
    const ported=P as unknown as Record<string,(v:number)=>number>;
    for(const n of ['sin','cos','tan','asin','acos','atan','exp','log'] as const)for(const x of xs){
      const trig=['sin','cos','tan'].includes(n);
      if((!trig||Math.abs(x)<823550)&&!Object.is(ported[n](x),original[n](x)))bad.push(`${n}(${x})`);
    }
    for(const x of xs)for(const y of xs.slice(0,120)){if(!Object.is(P.atan2(x,y),original.atan2(x,y)))bad.push(`atan2(${x},${y})`);
      if(!Object.is(P.hypot(x,y),original.hypot(x,y)))bad.push(`hypot(${x},${y})`);
      }
    expect(bad).toEqual([]);
  });
  it('re-checks a pre-12.61 Chromium recording in a browser whose Math differs',async()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'duel',targetCount:1,botMovement:'random'}),{},undefined,undefined,'native');
    const recorder=new ReplayRecorder(sim);sim.running=true;const input=emptyInput();
    for(let i=0;i<360;i++){input.strafe=(i>>5)%2?1:-1;input.fire=i%30<4;sim.step(1/120,input);}
    const record=JSON.parse(JSON.stringify(recorder.finish()!));expect(record.header.mathVersion).toBeUndefined();
    expect(await new ReplayPlayer(record).verify()).toMatchObject({passed:true});
    perturbNativeMath();resetEngineMathCheck();
    try{expect(await new ReplayPlayer(record).verify()).toMatchObject({passed:true,chromiumMath:true});}finally{resetEngineMathCheck();}
  });
  it('keeps the ** operator out of simulation code (it cannot be made portable)',()=>{
    const found:string[]=[];
    const walk=(dir:string)=>{for(const name of readdirSync(dir)){const p=join(dir,name);if(statSync(p).isDirectory())walk(p);else if(/\.tsx?$/.test(name)){
      const sf=ts.createSourceFile(p,readFileSync(p,'utf8'),ts.ScriptTarget.Latest,true);
      const power=new Set([ts.SyntaxKind.AsteriskAsteriskToken,ts.SyntaxKind.AsteriskAsteriskEqualsToken]);
      const visit=(n:ts.Node)=>{
        if(ts.isBinaryExpression(n)&&power.has(n.operatorToken.kind))found.push(`${p}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line+1}`);
        ts.forEachChild(n,visit);
        };
        visit(sf);
        }}};
    for(const dir of ['simulation','movement','collision','tactical','targets','weapons','recoil','footsteps','combat','replay'])walk(`src/engine/${dir}`);walk('src/training');
    expect(found).toEqual([]);
  });
});
