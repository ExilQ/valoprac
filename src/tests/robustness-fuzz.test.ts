import {describe,expect,it} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {Weapon} from '../engine/weapons/Weapon';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ALL_GUNS,ALL_WEAPONS} from '../config/weapons';
import {emptyInput,type InputState} from '../engine/types';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {validateReplay} from '../engine/replay/validation';
import {ReplayError} from '../engine/replay/types';
import {SeededRandom} from '../engine/simulation/random';

const DT=1/120;
const input=(patch:Partial<InputState>={}):InputState=>({...emptyInput(),...patch});

describe('Robustness under random input',()=>{
 it('keeps every gun inside its ammo, reload, equip and fire-rate limits',()=>{
  const issues:string[]=[];
  for(const id of ALL_GUNS){const p=ALL_WEAPONS[id],fastest=Math.max(p.fireRate,p.adsFireRate,p.alt?.burst?.rate??0,p.spinUp?.to??0,p.alt?.rate??0);
   for(let seed=1;seed<=12;seed++){
    const w=new Weapon(p,seed),r=new SeededRandom(seed*77);w.infiniteReserve=seed%2===0;w.autoReload=seed%3!==0;w.equip(0);
    let fire=false,ads=false,last=-1,t=0;
    for(let n=0;n<120*10;n++){t+=DT;if(r.next()<.03)fire=!fire;if(r.next()<.01)ads=!ads;
     const i=input({fire,ads,reload:r.next()<.002,firePresses:r.next()<.02?1:0,scopePresses:r.next()<.01?1:0}),reloading=w.reloadingUntil;
     w.updateScope(t,DT,i);
     w.step(t,DT,i,()=>{if(reloading!==null&&t<reloading-1e-9)issues.push(`${id} fired while reloading`);if(t<w.equipUntil-1e-9)issues.push(`${id} fired while equipping`);
      if(last>=0&&t-last<1/fastest-DT-1e-6)issues.push(`${id} fired ${t-last}s apart`);last=t;});
     if(w.ammo<0||w.ammo>p.magazine||w.reserve<0||!Number.isFinite(w.bloom+w.recoil.pitch+w.recoil.yaw+w.nextShot))issues.push(`${id} invalid state`);
    }}}
  expect([...new Set(issues)]).toEqual([]);
 });
 it('rejects or replays mutated recordings without crashing, and never verifies a changed outcome',async()=>{
  const s=new Simulation('free','judge',{...structuredClone(DEFAULT_SETTINGS),practiceMap:'range' as never}),recorder=new ReplayRecorder(s);s.running=true;
  for(let n=0;n<360;n++){if(n===160)s.switchWeapon('classic');if(n===260)s.switchWeapon('odin');
   s.step(DT,input({fire:n%50<20,firePresses:n%50===0?1:0,ads:n>260,scopePresses:n>160&&n<260&&n%60===30?1:0,
    strafe:n%200<60?1:0,forward:n%300<100?1:0,jump:n%170===0,crouch:n%90<20}));}
  const record=recorder.finish()!;
  const paths:(string|number)[][]=[];
  const walk=(v:unknown,at:(string|number)[])=>{if(at.length)paths.push(at);
   if(v&&typeof v==='object'&&paths.length<20000)for(const [k,c] of Object.entries(v))walk(c,[...at,Array.isArray(v)?Number(k):k]);};
  walk(record,[]);
  const values=[0,-1,1,1e9,-1e9,1e308,.5,'x','',null,true,[],{},2**31,1e-12],r=new SeededRandom(91),crashes:string[]=[];
  for(let n=0;n<150;n++){
   const forged=structuredClone(record) as unknown as Record<string,unknown>,path=paths[Math.floor(r.next()*paths.length)],value=values[Math.floor(r.next()*values.length)];
   let parent=forged as Record<string|number,unknown>;for(const key of path.slice(0,-1))parent=parent[key] as Record<string|number,unknown>;
   parent[path.at(-1)!]=value;
   try{validateReplay(forged);}catch(error){if(!(error instanceof ReplayError))crashes.push(`validate ${path.join('.')}: ${(error as Error).message}`);continue;}
   try{const result=await new ReplayPlayer(forged as never).verify();
    // A forged final outcome must never pass.
    const original=(record.final as unknown as Record<string,unknown>)[path[1]];
    if(path[0]==='final'&&path.length===2&&['score','shots','hits','deaths','checksum'].includes(String(path[1]))&&JSON.stringify(value)!==JSON.stringify(original))
     expect(result.passed).toBe(false);}
   catch(error){crashes.push(`verify ${path.join('.')}: ${(error as Error).message}`);}
  }
  expect(crashes).toEqual([]);
 },60_000);
});
