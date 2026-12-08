import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const css=readFileSync(new URL('../ui/precisionHud.css',import.meta.url),'utf8');
const rule=(selector:string)=>css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\{([^}]*)\\}'))?.[1]??'';

describe('in-game left dock keeps the live movement readout on screen',()=>{
 it('treats the map and footstep panels as the dock’s flex items',()=>{
  // The wrapper is display:contents, so rules on it (or on dock>*) never reach the panels.
  expect(rule('.game-stage .precision-hud .footstep-hud')).toContain('display:contents');
  expect(readFileSync(new URL('../ui/FootstepHUD.tsx',import.meta.url),'utf8')).toContain('className="footstep-hud"');
 });
 it('lets opened explanations scroll inside their panel instead of pushing the dock off screen',()=>{
  const panels=rule('.game-stage .precision-hud .hud-left-dock :is(.hearing-map,.footstep-gauge)');
  for(const part of ['flex-shrink:1','min-height:0','overflow-y:auto'])expect(panels).toContain(part);
 });
 it('pins the movement and accuracy panel to the bottom at full size',()=>{
  const braking=rule('.game-stage .precision-hud .hud-left-dock>.braking-hud');
  expect(braking).toContain('flex-shrink:0');expect(braking).toContain('margin-top:auto');
  // The dock itself must stay bounded by its grid area for the shrink to happen.
  expect(rule('.game-stage .precision-hud .hud-left-dock,.game-stage .precision-hud .hud-right-dock')).toContain('min-height:0');
 });
});
