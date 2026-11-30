import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {levelFor} from '../engine/tactical/levels';
import {ENVIRONMENT} from '../engine/collision/environment';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS} from '../config/settings';
import {nativeProfile} from '../config/nativeProfile';

const maps=JSON.parse(readFileSync(resolve('unreal/VALOPRAC/Content/Data/maps.json'),'utf8'));
const cpp=readFileSync(resolve('unreal/VALOPRAC/Source/VALOPRAC/Private/ValopracNative.cpp'),'utf8');

describe('12.50 Unreal native tier',()=>{
 it('exports every browser map with identical obstacle boxes',()=>{
  expect(maps.schema).toBe(1);
  expect(maps.maps.range.obstacles).toHaveLength(ENVIRONMENT.length);
  for(const [id,map] of Object.entries<any>(maps.maps)){
   if(id==='range')continue;
   const level=levelFor(id as never)!;
   expect(level,id).toBeTruthy();
   expect(map.obstacles,id).toHaveLength(level.obstacles.length);
   const first=level.obstacles[0];
   if(first)expect(map.obstacles[0].min[0],id).toBeCloseTo(first.box.min.x,3);
   expect(map.spawn).toEqual(level.spawn);
  }
 });
 it('keeps the browser→Unreal axis conversion in the native loader',()=>{
  // Browser metres (+Y up, -Z forward) → Unreal centimetres (X forward, Y right, Z up).
  expect(cpp).toContain('FVector(-Z * 100., X * 100., Y * 100.)');
  expect(cpp).toMatch(/SpawnYaw = -FMath::RadiansToDegrees/);
 });
 it('hands the browser profile to the native client',()=>{
  const profile=nativeProfile({...DEFAULT_SETTINGS,...GRAPHICS_PRESETS.ultra,sensitivity:.42,adsSensitivity:.9,fov:100},'sheriff','12.50');
  expect(profile).toMatchObject({schema:1,weapon:'sheriff',quality:'ultra',sensitivity:.42,adsSensitivity:.9,fieldOfView:100});
  expect(nativeProfile({...DEFAULT_SETTINGS,...GRAPHICS_PRESETS.high},'operator' as never,'12.50')).toMatchObject({weapon:'rifleA',quality:'high'});
  expect(maps.maps[profile.map]).toBeTruthy();
 });
});
