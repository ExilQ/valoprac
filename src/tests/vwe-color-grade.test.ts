import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {applyColorGrade,colorGradeFor,gradedPreset,isNeutralGrade,MAP_GRADES,NEUTRAL_GRADE} from '../config/colorGrade';
import {LIGHT_MOODS} from '../config/arenaAppearance';
import {installUnrealFilmic} from '../engine/rendering/UnrealLook';

const LUMA=[.2126,.7152,.0722];
const luma=(c:readonly number[])=>c[0]*LUMA[0]+c[1]*LUMA[1]+c[2]*LUMA[2];
const maps=[...Object.keys(LIGHT_MOODS),'range','complex','long','site','tower'];

describe('VWE 7.5 per-map colour grade',()=>{
 it('gives every lit map its own grade and keeps it close to neutral',()=>{
  for(const map of Object.keys(LIGHT_MOODS))expect(Object.hasOwn(MAP_GRADES,map)).toBe(true);
  for(const map of maps)for(const tone of ['vivid','comfort'] as const){
   const grade=colorGradeFor(map,tone);
   expect(isNeutralGrade(grade)).toBe(false);
   expect(grade.saturation).toBeGreaterThanOrEqual(.95);expect(grade.saturation).toBeLessThanOrEqual(1.2);
   expect(grade.contrast).toBeGreaterThanOrEqual(1);expect(grade.contrast).toBeLessThanOrEqual(1.12);
   for(const tint of [grade.shadows,grade.highlights]){
    expect(luma(tint)).toBeCloseTo(1,6);
    for(const v of tint){expect(v).toBeGreaterThan(.86);expect(v).toBeLessThan(1.12);}
   }
  }
 });
 it('keeps mid grey and overall brightness within a few percent (enemies read the same)',()=>{
  for(const map of maps){const grade=colorGradeFor(map,'vivid');
   expect(luma(applyColorGrade([.18,.18,.18],grade))/.18).toBeGreaterThan(.97);
   expect(luma(applyColorGrade([.18,.18,.18],grade))/.18).toBeLessThan(1.03);
   // Shade 0.05 (sRGB ~25%) loses at most a fifth, so enemies in shadow stay readable.
   for(const v of [.05,.1,.3,.5]){const out=luma(applyColorGrade([v,v,v],grade))/v;expect(out).toBeGreaterThan(.8);expect(out).toBeLessThan(1.2);}
  }
 });
 it('grades Medium, High and Ultra only',()=>{
  expect(['minimum','low','medium','high','ultra'].map(gradedPreset)).toEqual([false,false,true,true,true]);
 });
 it('comfort tone (the default) keeps three quarters of the colour shift and half the contrast',()=>{
  const vivid=colorGradeFor('sunset','vivid'),comfort=colorGradeFor('sunset','comfort');
  expect(comfort.saturation-1).toBeCloseTo((vivid.saturation-1)*.75,6);expect(comfort.contrast-1).toBeCloseTo((vivid.contrast-1)*.5,6);
 });
 it('neutral grade is the identity on the CPU and emits no shader code',()=>{
  expect(applyColorGrade([.3,.2,.1],NEUTRAL_GRADE).map(v=>+v.toFixed(6))).toEqual([.3,.2,.1]);
  expect(installUnrealFilmic(NEUTRAL_GRADE)).toBe(true);
  expect(THREE.ShaderChunk.tonemapping_pars_fragment).not.toContain('gradeLuma');
 });
 it('swaps the grade in the filmic chunk without duplicating the curve',()=>{
  expect(installUnrealFilmic(colorGradeFor('sunset','vivid'))).toBe(true);
  const sunset=THREE.ShaderChunk.tonemapping_pars_fragment;
  expect(sunset.match(/SRGB_TO_AP1 =/g)).toHaveLength(1);expect(sunset).toContain('gradeLuma');
  expect(installUnrealFilmic(colorGradeFor('icebox','vivid'))).toBe(true);
  const icebox=THREE.ShaderChunk.tonemapping_pars_fragment;
  expect(icebox).not.toBe(sunset);expect(icebox.match(/CustomToneMapping\(/g)).toHaveLength(1);
  installUnrealFilmic();
 });
});

describe('VWE 8 fast filmic curve (Low)',()=>{
  it('stays within one 8-bit step of the full curve after sRGB encoding',async()=>{
    const {ueFilmicGrey,ueFilmicFastGrey}=await import('../engine/rendering/UnrealLook');
    const srgb=(c:number)=>c<=.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-.055;let worst=0;
    for(let i=0;i<=400;i++){const x=Math.pow(10,-3.5+5*i/400);worst=Math.max(worst,Math.abs(srgb(Math.min(1,ueFilmicGrey(x)))-srgb(ueFilmicFastGrey(x))));}
    expect(worst).toBeLessThan(.005);
  });
});
