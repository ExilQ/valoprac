import {it} from 'vitest';
import {Simulation} from '../../src/engine/simulation/Simulation';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../../src/config/settings';
import {emptyInput,type Mode,type Settings} from '../../src/engine/types';
const CASES:[string,Mode,Partial<Settings>][]=[
  ['range','free',{targetCount:5,behavior:'random'}],
  ['duel','free',{practiceMap:'duel',targetCount:1,botMovement:'random',combatMode:'gunfight'}],
  ['complex gunfight','free',{practiceMap:'complex',combatMode:'gunfight'}],
  ['tactical gunfight','free',{practiceMap:'tactical',combatMode:'gunfight'}],
  ['ascent gunfight','free',{practiceMap:'ascent',combatMode:'gunfight'}],
];
it('tick cost',()=>{
  const out:string[]=[];
  for(const [name,mode,patch] of CASES){
    const best:number[]=[];
    for(let rep=0;rep<5;rep++){
      const sim=new Simulation(mode,'rifleA',sanitizeSettings({...DEFAULT_SETTINGS,...patch} as Settings));sim.running=true;
      const input={...emptyInput(),forward:true};let worst=0;const t0=performance.now();
      for(let i=0;i<2400;i++){const a=performance.now();if(i%240<120){input.forward=true;input.strafe=0;input.fire=i%12===0;}else{input.forward=false;input.strafe=-1;input.fire=false;}
        sim.look(1.3,0.1);sim.step(1/120,input as never);const d=performance.now()-a;if(i>240&&d>worst)worst=d;}
      best.push((performance.now()-t0)/2400*1000);if(rep===4)out.push(`${name}: median ${best.sort((a,b)=>a-b)[2].toFixed(1)}µs/tick, worst after warmup ${worst.toFixed(2)}ms`);
    }
  }
  console.log(out.join('\n'));
},120000);
