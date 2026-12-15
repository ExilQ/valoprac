import {describe,expect,it} from 'vitest';
import {Recoil} from '../engine/recoil/Recoil';
import {ALL_WEAPONS} from '../config/weapons';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';

const fields=(r:Recoil)=>[r.pitch,r.yaw,r.cameraPitch,r.cameraYaw];
const same=(a:number[],b:number[])=>a.every((v,i)=>Object.is(v,b[i]));

// VWE 4.4: a gun at rest skips recovery only where recovering would write the values it already holds.
describe('VWE 4.4 idle weapons',()=>{
  it('recovering a recoil at rest changes nothing, for every gun profile',()=>{
    for(const profile of Object.values(ALL_WEAPONS)){
      if(!('recoil' in profile)||!profile.recoil)continue;
      const r=new Recoil();expect(r.atRest(profile)).toBe(true);
      const before=fields(r);r.recover(1/128,profile,10);expect(same(fields(r),before),profile.id).toBe(true);
    }
  });
  it('signed zeros and leftover recoil are not at rest',()=>{
    const profile=Object.values(ALL_WEAPONS).find(p=>'recoil' in p&&p.recoil)!;
    const r=new Recoil();r.pitch=-0;expect(r.atRest(profile)).toBe(false);
    r.pitch=0;r.yaw=1e-300;expect(r.atRest(profile)).toBe(false);
    r.yaw=0;r.cameraYaw=-0;expect(r.atRest(profile)).toBe(false);
  });
  it('a simulation that fires and switches guns matches one that always recovers, bit for bit',()=>{
    const run=(skip:boolean)=>{
      const original=Recoil.prototype.atRest;if(!skip)Recoil.prototype.atRest=()=>false;
      try{
        const sim=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,targetCount:2});sim.running=true;const trace:number[]=[];
        const step=(fire:boolean)=>{const input=emptyInput();input.fire=fire;sim.step(1/128,input);
          for(const w of Object.values(sim.weapons))if('recoil' in w)trace.push(...fields(w.recoil),w.bloom);};
        for(let i=0;i<60;i++)step(true);
        sim.switchWeapon('sheriff');for(let i=0;i<40;i++)step(i%10===0);
        sim.switchWeapon('rifleA');for(let i=0;i<1500;i++)step(i<30);
        const idle=Object.entries(sim.weapons).filter(([id,w])=>id!=='rifleA'&&id!=='sheriff'&&'recoil' in w);
        return {trace,rest:idle.length>0&&idle.every(([,w])=>w.recoil.atRest(w.profile))};
      }finally{Recoil.prototype.atRest=original;}
    };
    const fast=run(true),full=run(false);
    expect(fast.trace.length).toBe(full.trace.length);
    expect(same(fast.trace,full.trace)).toBe(true);
    // Guns never fired stay exactly at rest, so they are the ones that skip the update.
    expect(fast.rest).toBe(true);
  });
});
