import {describe,expect,it} from 'vitest';
import {bindMathMode,inPortableMath,type MathMode} from '../engine/math/deterministic';
import {emptyGaitPose,gaitPose} from '../engine/targets/gait';

// VWE 4.3: bots pose into scratch objects and wrapped simulation methods no longer build rest arrays.
describe('VWE 4.3 pose and wrapper allocations',()=>{
  it('gaitPose written into a pose matches a fresh pose, standing and in the crouch stance',()=>{
    const into=emptyGaitPose();
    for(const stance of [false,true])for(let i=0;i<60;i++){
      const args=[i*.37,Math.sin(i)*5.4,Math.cos(i*1.7)*3,(i%7)/6,stance,(i%5)/4,Math.sin(i*.3)*.6,(i%3)-1] as const;
      const fresh=gaitPose(...args),reused=gaitPose(...args,into);
      expect(reused).toBe(into);expect({...reused}).toEqual(fresh);
      for(const key of Object.keys(fresh) as (keyof typeof fresh)[])expect(Object.is(reused[key],fresh[key]),key).toBe(true);
    }
  });
  it('wrapped methods, getters and setters still get every argument and their instance',()=>{
    class Probe{mode:MathMode='portable-1';seen:unknown[]=[];stored=0;
      many(a:number,b?:string,...rest:number[]){this.seen=[a,b,rest,arguments.length,inPortableMath()];return a+(rest[0]??0);}
      none(){return arguments.length;}
      get value(){return this.stored*2;}
      set value(v:number){this.stored=v;}}
    bindMathMode(Probe,p=>p.mode);
    const p=new Probe();
    expect(p.many(1,'x',5,6)).toBe(6);expect(p.seen).toEqual([1,'x',[5,6],4,true]);
    expect(p.none()).toBe(0);p.value=4;expect(p.value).toBe(8);
    p.mode='native';p.many(2);expect(p.seen).toEqual([2,undefined,[],1,false]);
  });
});
