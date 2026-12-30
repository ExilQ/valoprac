import {describe,it,expect} from 'vitest';
// @ts-expect-error plain ESM build script without types
import {findOverridden} from '../../scripts/css-overridden-declarations.mjs';

describe('13.70 style cleanup ratchet',()=>{
 it('keeps no declaration that a later same-selector rule always overrides',()=>{
  const {dead}=findOverridden() as {dead:{file:string;decl:{toString():string}}[]};
  expect(dead.map(d=>`${d.file}: ${d.decl.toString()}`)).toEqual([]);
 },30000);
});
