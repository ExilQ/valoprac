import {spawnSync} from 'node:child_process';
import {describe,expect,it} from 'vitest';

// The Unreal staging data is generated from the browser sources. The exporter
// must keep running as those sources grow (13.01 split weapons.ts and added
// skinned arms to the weapon view), and the committed output must match it.
describe('Unreal data export',()=>{
 it('runs and matches the committed calibration, meshes and sounds',()=>{
  const run=spawnSync(process.execPath,['scripts/export-unreal-data.mjs','--check'],{encoding:'utf8',timeout:120000});
  expect(run.stderr).toBe('');
  expect(run.status).toBe(0);
 },150000);
 it('matches the committed map geometry and lighting',()=>{
  const run=spawnSync(process.execPath,['scripts/export-unreal-maps.mjs','--check'],{encoding:'utf8',timeout:120000});
  expect(run.stderr).toBe('');
  expect(run.status).toBe(0);
 },150000);
});
