import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const src=readFileSync(new URL('../components/GameStage.tsx',import.meta.url),'utf8');

describe('briefing card hands keyboard focus to the start button',()=>{
 it('attaches a ref to the start button',()=>{
  expect(src).toMatch(/<button ref=\{launch\} className="primary-button training-launch"/);
 });
 it('focuses it when the briefing or retry card opens and graphics are ready, without stealing focus',()=>{
  expect(src).toMatch(/const briefing=!preview&&!locked&&!inspectHud&&!shop&&!exerciseResult&&\(!started\|\|!!death\)/);
  const effect=src.match(/useEffect\(\(\)=>\{if\(!briefing\|\|!launchReady\)return;([\s\S]*?)\},\[briefing,launchReady\]\);/)?.[1]??'';
  expect(effect).toContain('active!==document.body');
  expect(effect).toContain('button.focus({preventScroll:true})');
  // Shows the button at 800×600 / 854×480 where it sat below the fold, scrolling no more than needed.
  expect(effect).toContain("button.scrollIntoView({block:'nearest'})");
 });
});
