import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const read=(path:string)=>readFileSync(new URL('../ui/'+path,import.meta.url),'utf8');

// WCAG 2.2 SC 2.5.8: pointer targets at least 24×24 CSS px (or spaced apart).
describe('scenario editor target sizes',()=>{
 const editor=read('ScenarioEditor.tsx');
 it('styles the defender row actions like their neighbouring button',()=>{
  // Unclassed, these rendered as 21px-tall bare text pressed against each other.
  for(const label of ['대체 위치 추가','수비수 삭제']){
   const start=editor.lastIndexOf('<button',editor.indexOf('>'+label+'</button>'));
   expect(editor.slice(start,editor.indexOf('>'+label+'</button>'))).toContain('className="secondary-button"');
  }
  expect(editor).toContain('className="secondary-button" disabled={definition.bots.length>=12}');
 });
 it('gives checkbox rows a 24px minimum height (they were 18px)',()=>{
  expect(read('scenarios.css')).toMatch(/\.scenario-editor \.scenario-checkbox\{[^}]*min-height:24px/);
 });
});
