import {describe,expect,it} from 'vitest';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS,GRAPHICS_PRESETS_1222,GRAPHICS_PRESETS_VWE75,SETTINGS_KEY,loadSettingsForApplication,upgradeGraphicsPreset,upgradeLowScale} from '../config/settings';
import {automaticGraphicsPatch} from '../config/graphicsPolicy';
import {DynamicResolution} from '../engine/rendering/DynamicResolution';
import {GPU_RESOLUTION_FLOORS,LOW_INTERVAL_FLOOR} from '../engine/rendering/GpuResolution';
import type {Settings} from '../engine/types';

function memory(initial:Record<string,string>={}){
 const data=new Map(Object.entries(initial));
 return {data,getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
}
const oldLow=()=>({...structuredClone(DEFAULT_SETTINGS),...GRAPHICS_PRESETS_VWE75.low}) as Settings;
/** Feed `seconds` of frames at a fixed interval; returns the factor after. */
function run(d:DynamicResolution,ms:number,seconds:number){for(let t=0;t<seconds*1000;t+=ms)d.sample(ms);return d.factor;}

describe('VWE 7.6 sharp Low',()=>{
 it('draws Low at full scale, Minimum unchanged',()=>{
  expect(GRAPHICS_PRESETS.low.renderScale).toBe(.9);
  expect(GRAPHICS_PRESETS_VWE75.low.renderScale).toBe(.8);
  expect(GRAPHICS_PRESETS.minimum.renderScale).toBe(.67);
  const auto={...structuredClone(DEFAULT_SETTINGS),autoGraphics:true} as Settings;
  expect(automaticGraphicsPatch(auto,true,'integrated').renderScale).toBe(.9);
  expect(automaticGraphicsPatch(auto,true,'software').renderScale).toBe(.5);
 });
 it('moves untouched 80% Low profiles to 90% once and keeps customised ones',()=>{
  expect(upgradeGraphicsPreset(oldLow()).renderScale).toBe(.9);
  expect(upgradeLowScale(oldLow()).renderScale).toBe(.9);
  const custom={...oldLow(),antialias:true};
  expect(upgradeGraphicsPreset(custom)).toBe(custom);
  expect(upgradeLowScale(custom)).toBe(custom);
  const store=memory({[SETTINGS_KEY]:JSON.stringify(oldLow())});
  expect(loadSettingsForApplication(store).renderScale).toBe(.9);
  expect(JSON.parse(store.data.get(SETTINGS_KEY)!).renderScale).toBe(.9);
  store.setItem(SETTINGS_KEY,JSON.stringify(oldLow()));
  expect(loadSettingsForApplication(store).renderScale).toBe(.8);
 });
 it('leaves other presets alone on profiles that already ran the v3 migration',()=>{
  const ultra={...structuredClone(DEFAULT_SETTINGS),...GRAPHICS_PRESETS_1222.ultra} as Settings;
  const store=memory({[SETTINGS_KEY]:JSON.stringify(ultra),'valoprac-graphics-presets-v3':'1'});
  expect(loadSettingsForApplication(store)).toMatchObject({postProcessing:true,ambientOcclusion:true});
  const low=memory({[SETTINGS_KEY]:JSON.stringify(oldLow()),'valoprac-graphics-presets-v3':'1'});
  expect(loadSettingsForApplication(low).renderScale).toBe(.9);
 });
 it('keeps the same lowest scale as before on timer-query browsers',()=>{
  expect(GPU_RESOLUTION_FLOORS.low!*GRAPHICS_PRESETS.low.renderScale!).toBeCloseTo(.6*.8);
 });
 it('falls back to frame intervals without timer queries: only slow frames scale down, never below 80%',()=>{
  const d=new DynamicResolution({floor:LOW_INTERVAL_FLOOR,budgetMs:1000/60});
  expect(run(d,1000/60,5)).toBe(1);
  expect(run(d,1000/144,5)).toBe(1);
  expect(run(d,30,10)).toBe(LOW_INTERVAL_FLOOR);
  expect(LOW_INTERVAL_FLOOR*GRAPHICS_PRESETS.low.renderScale!).toBeCloseTo(.8);
  expect(run(d,1000/60,10)).toBe(1);
 });
});
