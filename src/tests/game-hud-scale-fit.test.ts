import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {effectiveHudScale} from '../ui/hudScale';

describe('HUD size setting is capped to what a narrow stage can hold',()=>{
 it('keeps the chosen size where the HUD fits (measured at 1024 px and wider)',()=>{
  expect(effectiveHudScale(1.25,1024,768)).toBe(1.25);expect(effectiveHudScale(1.25,1280,600)).toBe(1.25);expect(effectiveHudScale(1.25,1920,1080)).toBe(1.25);
 });
 it('shrinks a larger HUD on narrow stages where the hints reached the reticle and covered the weapon slots',()=>{
  expect(effectiveHudScale(1.25,800,600)).toBe(1);expect(effectiveHudScale(1.25,960,540)).toBeCloseTo(1.2);expect(effectiveHudScale(1.25,854,480)).toBeLessThan(1.1);
 });
 it('never shrinks below 1× and leaves smaller sizes and unmeasured stages alone',()=>{
  expect(effectiveHudScale(1.25,640,360)).toBe(1);expect(effectiveHudScale(.75,640,360)).toBe(.75);expect(effectiveHudScale(1,640,360)).toBe(1);expect(effectiveHudScale(1.25,0,0)).toBe(1.25);
 });
 it('feeds the capped value, not the raw setting, to the stage',()=>{
  const src=readFileSync(new URL('../components/GameStage.tsx',import.meta.url),'utf8');
  expect(src).toMatch(/useEffectiveHudScale\(host,settings\.hudScale\)/);expect(src).not.toMatch(/'--hud-scale':settings\.hudScale/);
 });
});
