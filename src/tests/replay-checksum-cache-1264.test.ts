import {describe,expect,it} from 'vitest';
import {Simulation,DETAIL_LIMIT} from '../engine/simulation/Simulation';
import {checksumText,deterministicState,integrityHash,simulationChecksum} from '../engine/replay/integrity';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput,type Mode,type Settings,type WeaponId} from '../engine/types';

/**
 * 12.64 checksum cache. simulationChecksum splices cached per-shot JSON into
 * the text; it must equal the reference JSON.stringify of the full state at
 * every checkpoint, or older replays would stop verifying.
 */
const CASES:[string,Mode,WeaponId,Partial<Settings>][]=[
  ['range rifle','free','rifleA',{targetCount:5}],
  ['range phantom counter-strafe','free','rifleB',{targetCount:5}],
  ['sheriff taps','free','sheriff',{targetCount:5}],
  ['operator','free','operator',{targetCount:3}],
  ['complex gunfight','free','rifleA',{practiceMap:'complex',combatMode:'gunfight'}],
  ['duel','free','rifleA',{practiceMap:'duel',targetCount:1,combatMode:'gunfight'}],
  ['tactical exposure','free','rifleB',{practiceMap:'tactical',combatMode:'exposure'}],
  ['ascent','free','rifleA',{practiceMap:'ascent',combatMode:'gunfight'}],
  ['braking drill','braking','rifleA',{}],
  ['precision','precision','rifleA',{}],
  ['tracking','tracking','rifleB',{}],
  ['spray','spray','rifleA',{}],
];

function drive(sim:Simulation,ticks:number,check:(tick:number)=>void){
  const input=emptyInput();sim.running=true;
  for(let t=1;t<=ticks;t++){
    const i=t%96;
    // Counter-strafe: move, release, fire just as the stop lands (braking records
    // stay pending across several ticks), plus sprays and taps.
    input.strafe=i<30?1:i<34?-1:i<60?-1:i<64?1:0;input.forward=(t>>9)%3===0?1:0;
    input.fire=(i>=33&&i<37)||(i>=63&&i<67)||(t%480<40);input.firePresses=i===33||i===63||t%480===0?1:0;
    input.jump=t%701===0;input.ads=(t>>10)%2===1;input.reload=t%2900===0;
    sim.look(Math.sin(t*.031)*6,Math.cos(t*.017)*2);
    sim.step(1/120,input);
    if(t%120===0)check(t);
  }
}

describe('12.64 checksum cache is byte-identical to the reference serialisation',()=>{
  for(const [label,mode,weapon,patch] of CASES)it(label,()=>{
    const sim=new Simulation(mode,weapon,sanitizeSettings({...DEFAULT_SETTINGS,infiniteReserve:true,...patch} as Settings),{});
    let compared=0;
    drive(sim,120*150,()=>{
      const reference=JSON.stringify(deterministicState(sim));
      expect(checksumText(sim)).toBe(reference);
      expect(simulationChecksum(sim)).toBe(integrityHash(deterministicState(sim)));
      compared++;
    });
    expect(compared).toBe(150);
  },120000);

  it('stays identical across the shot-log trim at DETAIL_LIMIT',()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,infiniteReserve:true,targetCount:5} as Settings),{});
    const input=emptyInput();sim.running=true;let maxShots=0,trims=0,previous=0;
    for(let t=1;t<=120*600;t++){
      input.reload=sim.weapon.ammo===0;input.fire=true;input.firePresses=t%120===1?1:0;input.strafe=(t>>7)%2?1:-1;sim.look(Math.sin(t*.02)*3,0);sim.step(1/120,input);
      if(sim.shots.length<previous)trims++;previous=sim.shots.length;maxShots=Math.max(maxShots,sim.shots.length);
      if(t%120===0)expect(checksumText(sim)).toBe(JSON.stringify(deterministicState(sim)));
    }
    expect(maxShots).toBe(DETAIL_LIMIT);expect(trims).toBeGreaterThan(0);
  },300000);

  it('re-serialises the shot still waiting for its braking result (checked every tick)',()=>{
    const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,infiniteReserve:true,targetCount:5} as Settings),{});
    const input=emptyInput();sim.running=true;let pendingTicks=0;
    for(let t=0;t<120*40;t++){const i=t%150;
      // Walk forward, release and hold fire through the stop: one shot stays
      // pending while several newer shots are logged after it.
      input.forward=i<60?1:0;input.fire=i>=60&&i<130;input.firePresses=i===60?1:0;
      sim.step(1/120,input);
      const pending=(sim as unknown as {pendingBrakeShot:object|null}).pendingBrakeShot;
      if(pending)pendingTicks++;
      // Warm the cache first, then compare: a stale cached pending shot would differ.
      checksumText(sim);
      expect(checksumText(sim)).toBe(JSON.stringify(deterministicState(sim)));
    }
    expect(pendingTicks).toBeGreaterThan(100);
  },300000);
});

import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
describe('12.64 checkpoint hashing spread over steps',()=>{
  it('records the same checkpoint checksums as hashing at the checkpoint tick, and the replay verifies',async()=>{
    const s=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,infiniteReserve:true,targetCount:5,seed:5} as Settings),{});
    const recorder=new ReplayRecorder(s);s.running=true;
    const expected:[number,string][]=[];let deferred=0;const input=emptyInput();
    for(let t=1;t<=120*120;t++){
      input.reload=s.weapon.ammo===0;input.fire=t%240<200;input.firePresses=t%240===0?1:0;input.strafe=(t>>6)%2?1:-1;
      s.look(Math.sin(t*.02)*3,Math.cos(t*.013));s.step(1/120,input);
      if(t%120===0){expected.push([t,simulationChecksum(s)]);
        const queued=(recorder as unknown as {hashing:{checkpoint:{tick:number;checksum:string}}[]}).hashing;
        if(queued.some(job=>job.checkpoint.tick===t&&job.checkpoint.checksum===''))deferred++;}
    }
    expect(deferred).toBeGreaterThan(60);
    const record=recorder.finish()!;
    const byTick=new Map(record.checkpoints.map(c=>[c.tick,c.checksum]));
    for(const [tick,checksum] of expected)expect(byTick.get(tick)).toBe(checksum);
    expect(record.checkpoints.every(c=>/^[0-9a-f]{16}$/.test(c.checksum))).toBe(true);
    expect((await new ReplayPlayer(record).verify()).passed).toBe(true);
  },300000);
});
