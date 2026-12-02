import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {staticGraph} from './staticGraph';
import {PEEK_ZONES,activeAngles} from '../engine/tactical/complex';
import {PEEK_ZONE_SUMMARY,activeAngleCount} from '../engine/tactical/peekZoneSummary';
import {levelFor} from '../engine/tactical/levels';
import {ENVIRONMENT} from '../engine/collision/environment';
import {mapPlanFor} from '../ui/mapPlanData';
import type {PeekScenario} from '../engine/types';

describe('12.54 audit: first-load weight',()=>{
  it('keeps Three.js out of the app entry (menus, settings and maps load without the 3D engine)',()=>{
    const {external}=staticGraph('src/main.tsx');
    const three=[...external].filter(([name])=>name==='three'||name.startsWith('three/'));
    expect(three,three.map(([n,f])=>`${f} imports ${n}`).join('\n')).toEqual([]);
  });
  it('keeps the menu peek-zone summary identical to the peek lab',()=>{
    expect(PEEK_ZONE_SUMMARY.map(z=>({id:z.id,scenario:z.scenario,name:z.name,angles:z.angles}))).toEqual(PEEK_ZONES.map(z=>({id:z.id,scenario:z.scenario,name:z.name,angles:activeAngles(z.scenario).length})));
    for(const scenario of ['free','operator','wide','slicing','mixed'] as PeekScenario[])expect(activeAngleCount(scenario),scenario).toBe(activeAngles(scenario).length);
  });
  it('keeps public/map-plans.json identical to the real levels (run scripts/export-map-plans.mjs after map changes)',()=>{
    const file=JSON.parse(readFileSync('public/map-plans.json','utf8'));
    expect(file.schema).toBe(1);
    for(const [id,plan] of Object.entries(file.maps))expect(plan,id).toEqual(JSON.parse(JSON.stringify(mapPlanFor(id==='range'?null:levelFor(id as never),ENVIRONMENT))));
    for(const id of ['range','long','duel','complex','bunny'])expect(file.maps[id],id).toBeTruthy();
  });
});
