import {describe,expect,it} from 'vitest';
import {DynamicResolution,DYNAMIC_RESOLUTION} from '../engine/rendering/DynamicResolution';
import {GRAPHICS_PRESETS} from '../config/settings';

const run=(d:DynamicResolution,ms:number,seconds:number)=>{let changes=0;for(let t=0;t<seconds*1000;t+=ms)if(d.sample(ms))changes++;return changes;};

describe('12.49 Minimum dynamic resolution',()=>{
 it('lowers the scale step by step to the floor while frames miss the budget',()=>{
  const d=new DynamicResolution({floor:DYNAMIC_RESOLUTION.floor,budgetMs:1000/60});
  run(d,40,1.2);expect(d.factor).toBeCloseTo(.85,5);
  run(d,40,10);expect(d.factor).toBe(DYNAMIC_RESOLUTION.floor);
  // Effective Minimum scale never drops below 40% of the window.
  expect(GRAPHICS_PRESETS.minimum.renderScale!*DYNAMIC_RESOLUTION.floor).toBeGreaterThanOrEqual(.4);
 });
 it('recovers once frames fit the budget, and never above the chosen scale',()=>{
  const d=new DynamicResolution({floor:DYNAMIC_RESOLUTION.floor,budgetMs:1000/60});
  run(d,40,10);run(d,16,30);expect(d.factor).toBe(1);
 });
 it('does not change more than once a second or react to pauses',()=>{
  const d=new DynamicResolution({floor:DYNAMIC_RESOLUTION.floor,budgetMs:1000/60});
  expect(run(d,40,3)).toBeLessThanOrEqual(3);
  const before=d.factor;for(let i=0;i<50;i++)d.sample(1000);expect(d.factor).toBe(before);
 });
 it('holds steady inside the band between fast and slow',()=>{
  const d=new DynamicResolution({floor:DYNAMIC_RESOLUTION.floor,budgetMs:1000/60});
  run(d,40,2);const settled=d.factor;run(d,1000/60*1.12,10);expect(d.factor).toBe(settled);
 });
});
