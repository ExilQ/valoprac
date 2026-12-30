import {describe,it,expect} from 'vitest';
// @ts-expect-error plain ESM build script without types
import {findOverridden} from '../../scripts/css-overridden-declarations.mjs';

describe('13.71 style cleanup ratchet',()=>{
 it('keeps no declaration that a later same-selector rule always overrides',()=>{
  const {dead}=findOverridden() as {dead:{file:string;decl:{toString():string}}[]};
  expect(dead.map(d=>`${d.file}: ${d.decl.toString()}`)).toEqual([]);
 },30000);
});

describe('13.72 entry pages list every style import, also several on one line',()=>{
 it('reads all three imports of the scenario page and keeps its light-theme root colours',async()=>{
  // @ts-expect-error plain ESM build script without types
  const {entryOrder}=await import('../../scripts/css-overridden-declarations.mjs');
  expect((entryOrder as (f:string)=>string[])('src/dev/scenario.tsx')).toEqual(['src/ui/styles.css','src/ui/tokens.css','src/ui/tactical.css']);
  expect((entryOrder as (f:string)=>string[])('src/dev/ui-audit.tsx')).toHaveLength(11);
  const {readFileSync}=await import('node:fs');
  expect(readFileSync('src/ui/tactical.css','utf8')).toMatch(/:root\{[^}]*color:var\(--ink\)[^}]*\}/);
 });
});
