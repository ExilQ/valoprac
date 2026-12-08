import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {trappedTabTarget} from '../ui/focusTrap';

const read=(path:string)=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

describe('in-game shop and pause menu keep keyboard focus inside',()=>{
 it('wraps Tab at both ends and pulls stray focus back in',()=>{
  expect(trappedTabTarget(5,4,false)).toBe(0);
  expect(trappedTabTarget(5,0,true)).toBe(4);
  expect(trappedTabTarget(5,2,false)).toBeNull();
  expect(trappedTabTarget(5,2,true)).toBeNull();
  // Focus that escaped to the HUD underneath (index -1) returns to the menu.
  expect(trappedTabTarget(5,-1,false)).toBe(0);
  expect(trappedTabTarget(5,-1,true)).toBe(4);
  expect(trappedTabTarget(0,-1,false)).toBeNull();
 });
 it('applies the trap to both modal menus that cover the HUD',()=>{
  // Live play: Tab left the shop for the patch-notes button and HUD summaries,
  // and B then failed to re-lock the mouse and dropped into the pause menu.
  for(const [file,cls] of [['ui/BuyMenu.tsx','buy-menu'],['ui/PauseMenu.tsx','pause-menu']]){
   const src=read(file);
   expect(src).toContain('useFocusTrap(root)');
   expect(src).toMatch(new RegExp(`className="${cls}" role="dialog" aria-modal="true"[^>]*ref=\\{root\\}`));
  }
 });
});
