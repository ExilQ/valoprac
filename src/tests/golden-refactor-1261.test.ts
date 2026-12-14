import {describe,expect,it} from 'vitest';
import {readdirSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {Simulation} from '../engine/simulation/Simulation';
import {simulationChecksum} from '../engine/replay/integrity';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {emptyInput,type Mode,type Settings} from '../engine/types';
import {FACING_FIELD_GEOMETRY} from '../engine/targets/characterProfile';

/**
 * 12.61 behaviour pins. The checksums equal those of the production code
 * before Simulation.step was split into phases (checked under native math on
 * Node 22, where portable math is bit-identical), so any refactor that changes
 * behaviour, including the early exit when the player dies, fails here.
 * They run under portable math: CI's Node 24 produced a different native
 * checksum for the duel case, which is exactly the engine dependence that
 * portable math removes.
 */
const CASES:[string,Mode,Partial<Settings>,string,string][]=[
  ['range','free',{targetCount:5,behavior:'random'},'13ef1b295e6c6bbd','f31a40d684b1abde'],
  ['duel','free',{practiceMap:'duel',targetCount:1,botMovement:'random',combatMode:'gunfight'},'4d416a61c6e52349','948ada612678666b'],
  ['complex gunfight','free',{practiceMap:'complex',combatMode:'gunfight'},'31f2ac033e185f79','d22bb941a3f87d3b'],
  ['complex exposure','free',{practiceMap:'complex',combatMode:'exposure'},'7397f6f1a1dc290b','6c49ac3f90d202c9'],
  ['tactical gunfight','free',{practiceMap:'tactical',combatMode:'gunfight'},'f9380fa75799a18d','c2f8091e9caf5b4e'],
  ['ascent gunfight','free',{practiceMap:'ascent',combatMode:'gunfight'},'aa6213e13755bf57','55201dc5e4a362b5'],
  ['precision','precision',{},'6f8e02b33bed6e39','fe6b72c85ac18a5a'],
  ['tracking','tracking',{},'163ce16c3e880752','cb72828172c1f191'],
  ['bunny','free',{practiceMap:'bunny'},'54c674e0d4cb296c','24bfb6478b6efb0f'],
  ['complex exposure push','free',{practiceMap:'complex',combatMode:'exposure',peekingTimed:false},'30bec23e2f10e5a6','1ceb97dc718ead24'],
  ['complex gunfight push','free',{practiceMap:'complex',combatMode:'gunfight',defenderSkill:'expert'},'38459e31d621410b','183e9c9b0380f249'],
  ['tactical gunfight push','free',{practiceMap:'tactical',combatMode:'gunfight',defenderSkill:'expert'},'ce238ac5014da931','bf0f2f7cf2581db2'],
  ['garage exposure death','free',{practiceMap:'garage',combatMode:'exposure',targetCount:3,defenderReaction:1.5,exposureEnabled:true,exposureLimit:.5},'4c7375250e9aa47d','7915894f0e279f3f'],
  ['garage gunfight death','free',{practiceMap:'garage',combatMode:'gunfight',targetCount:3,defenderReaction:.3,defenderSkill:'expert'},'89798a3744a9d6a7','7efeaa01a85398e5'],
];

/**
 * 13.01: the first checksum is pinned under contact-v13 (the 12.61 values,
 * unchanged); the second under arsenal-v14. Their deterministic states differ
 * only in the rules label and the idle state of the 16 arsenal guns.
 * 13.06: the pins stay on field-agent-5, the body these checksums were taken
 * with; field-agent-6 (two-handed defender hold) moves the arm hit boxes.
 * 13.13: and on grid-1 course collision; architecture-2 rebuilds the tactical courses.
 */
describe('12.61 refactors keep the simulation bit-identical',()=>{
  for(const [label,mode,patch,expectedV13,expectedV14] of CASES)for(const [rules,expected] of [['contact-v13',expectedV13],['arsenal-v14',expectedV14]] as const)it(`${label} (${rules})`,()=>{
    const sim=new Simulation(mode,'rifleA',sanitizeSettings({...DEFAULT_SETTINGS,...patch} as Settings),{},rules,FACING_FIELD_GEOMETRY,'portable-1','grid-1');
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
