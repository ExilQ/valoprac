import {describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {threeImports} from './staticGraph';

// Pages that have no 3D view must open without downloading Three.js.
// (Map library, training platform and results use the simulation geometry and
// legitimately load it; the 3D previews on these pages stay behind lazy()/import().)
const THREE_FREE_PAGES=['src/ui/SettingsPanel.tsx','src/streaming/StreamingStage.tsx','src/ui/History.tsx','src/ui/WeaponSelection.tsx','src/aim/ui/AimDashboard.tsx'];

describe('12.55 audit: route weight and hygiene',()=>{
  for(const page of THREE_FREE_PAGES)it(`${page} opens without Three.js`,()=>{
    const found=threeImports(page);
    expect(found,found.join('\n')).toEqual([]);
  });
  it('type-checks with noUnusedLocals so dead code fails the build',()=>{
    const config=JSON.parse(readFileSync('tsconfig.json','utf8'));
    expect(config.compilerOptions.noUnusedLocals).toBe(true);
  });
  it('never commits local wrangler dev state',()=>{
    expect(readFileSync('.gitignore','utf8').split('\n')).toContain('.wrangler/');
  });
});
