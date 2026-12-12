import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const read=(path:string)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
/** Rules inside every `@media(forced-colors:active)` block of a stylesheet. */
const forcedRules=(css:string)=>[...css.matchAll(/@media\s*\(forced-colors:\s*active\)\s*\{([\s\S]*?)\n\}/g)].map(m=>m[1]).join('\n');
/** Choice groups whose selected item is shown only by a background, which forced colours remove. */
const groups:[string,string][]=[
 ['combat-mode-options','src/ui/CombatControls.tsx'],['target-speed-options','src/ui/PracticeControls.tsx'],
 ['tactical-map-grid','src/ui/TacticalMapSelection.tsx'],['practice-buttons','src/ui/FootstepSettings.tsx'],
 ['precision-mode-options','src/aim/ui/PrecisionProtocol.tsx'],['scenario-map-views','src/ui/ScenarioEditor.tsx']];

describe('selected choices stay visible in forced colours (Windows contrast themes)',()=>{
 const css=forcedRules(read('src/ui/interfaceRefinement.css'));
 const selected=css.match(/:root\[data-theme\] :is\(([^)]*)\) \[aria-pressed=true\]\{([^}]*)\}/);
 const focused=css.match(/:root\[data-theme\] :is\(([^)]*)\) \[aria-pressed=true\]:focus-visible\{([^}]*)\}/);
 it('marks the pressed item in every group with the system selection colour',()=>{
  expect(selected).not.toBeNull();
  for(const [group,source] of groups){
   expect(read(source)).toContain(group);
   expect(selected![1].split(',').map(s=>s.trim())).toContain('.'+group);
  }
  expect(selected![2]).toMatch(/outline:\d+px solid Highlight/);
  // Inset, because .precision-mode-options clips anything drawn outside its buttons.
  expect(selected![2]).toMatch(/outline-offset:-\d+px/);
 });
 it('keeps keyboard focus visible on the pressed item without hiding its selection',()=>{
  expect(focused).not.toBeNull();
  expect(focused![1]).toBe(selected![1]);
  // A different line style than both the plain selection (solid) and the ordinary focus ring.
  expect(focused![2]).toMatch(/outline:\d+px double Highlight/);
  expect(focused![2]).toMatch(/outline-offset:-\d+px/);
 });
});
