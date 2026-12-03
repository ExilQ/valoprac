import {describe,expect,it} from 'vitest';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {Simulation} from '../engine/simulation/Simulation';
import {simulationChecksum} from '../engine/replay/integrity';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput,type Mode,type Settings} from '../engine/types';

/**
 * 12.61 behaviour pins. The checksums equal those of the production code
 * before Simulation.step was split into phases (checked under native math on
 * Node 22, where portable math is bit-identical), so any refactor that changes
 * behaviour, including the early exit when the player dies, fails here.
 * They run under portable math: CI's Node 24 produced a different native
 * checksum for the duel case, which is exactly the engine dependence that
 * portable math removes.
 */
const CASES:[string,Mode,Partial<Settings>,string][]=[
  ['range','free',{targetCount:5,behavior:'random'},'13ef1b295e6c6bbd'],
  ['duel','free',{practiceMap:'duel',targetCount:1,botMovement:'random',combatMode:'gunfight'},'4d416a61c6e52349'],
  ['complex gunfight','free',{practiceMap:'complex',combatMode:'gunfight'},'31f2ac033e185f79'],
  ['complex exposure','free',{practiceMap:'complex',combatMode:'exposure'},'7397f6f1a1dc290b'],
  ['tactical gunfight','free',{practiceMap:'tactical',combatMode:'gunfight'},'f9380fa75799a18d'],
  ['ascent gunfight','free',{practiceMap:'ascent',combatMode:'gunfight'},'aa6213e13755bf57'],
  ['precision','precision',{},'6f8e02b33bed6e39'],
  ['tracking','tracking',{},'163ce16c3e880752'],
  ['bunny','free',{practiceMap:'bunny'},'54c674e0d4cb296c'],
  ['complex exposure push','free',{practiceMap:'complex',combatMode:'exposure',peekingTimed:false},'30bec23e2f10e5a6'],
  ['complex gunfight push','free',{practiceMap:'complex',combatMode:'gunfight',defenderSkill:'expert'},'38459e31d621410b'],
  ['tactical gunfight push','free',{practiceMap:'tactical',combatMode:'gunfight',defenderSkill:'expert'},'ce238ac5014da931'],
  ['garage exposure death','free',{practiceMap:'garage',combatMode:'exposure',targetCount:3,defenderReaction:1.5,exposureEnabled:true,exposureLimit:.5},'4c7375250e9aa47d'],
  ['garage gunfight death','free',{practiceMap:'garage',combatMode:'gunfight',targetCount:3,defenderReaction:.3,defenderSkill:'expert'},'89798a3744a9d6a7'],
];

describe('12.61 refactors keep the simulation bit-identical',()=>{
  for(const [label,mode,patch,expected] of CASES)it(label,()=>{
    const sim=new Simulation(mode,'rifleA',sanitizeSettings({...DEFAULT_SETTINGS,...patch} as Settings),{},undefined,undefined,'portable-1');
    sim.running=true;const input=emptyInput();const push=label.endsWith('push');
    for(let i=0;i<120*25;i++){
      input.strafe=push?0:(i>>6)%2?1:-1;input.forward=push?1:(i>>8)%4===0?1:0;
      input.jump=i%151===0;input.fire=i%37<3;input.firePresses=i%37===0?1:0;
      if(label.endsWith('death')&&i===300){sim.movement.position.set(0,0,5);sim.movement.previous.copy(sim.movement.position);}
      sim.step(1/120,input);
    }
    expect(simulationChecksum(sim)).toBe(expected);
  });
});

describe('12.61 code shape ratchet',()=>{
  it('never adds lines over 200 characters (existing ones may only go down)',()=>{
    const baseline=JSON.parse(readFileSync('src/tests/fixtures/long-lines-baseline.json','utf8')) as Record<string,number>;
    const worse:string[]=[];
    const walk=(dir:string)=>{for(const name of readdirSync(dir)){const p=join(dir,name);
      if(statSync(p).isDirectory())walk(p);
      else if(/\.tsx?$/.test(name)){const n=readFileSync(p,'utf8').split('\n').filter(l=>l.length>200).length;if(n>(baseline[p]??0))worse.push(`${p}: ${n} > ${baseline[p]??0}`);}}};
    walk('src');
    expect(worse).toEqual([]);
  });
});
