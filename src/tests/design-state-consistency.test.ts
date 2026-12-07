import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const read=(path:string)=>readFileSync(new URL('../ui/'+path,import.meta.url),'utf8');

describe('scenario editor buttons read as buttons',()=>{
 it('styles the alternative-position delete action like the other editor actions',()=>{
  // It rendered as ink-coloured plain text beside the inputs, indistinguishable from a label.
  const editor=read('ScenarioEditor.tsx'),at=editor.indexOf('aria-label={`대체 위치 ${index+1} 삭제`}');
  expect(at).toBeGreaterThan(0);
  expect(editor.slice(editor.lastIndexOf('<button',at),at)).toContain('className="secondary-button"');
 });
 it('keeps that button flush with the coordinate inputs',()=>{
  const css=read('scenarios.css');
  // .secondary-button carries margin:16px 0, which lifted it 16px above the inputs.
  expect(css).toContain('.scenario-coordinate-row button{margin:0;align-self:end}');
  expect(css).not.toContain('.scenario-coordinate-row button{height:35px}');
 });
 it('styles the remaining unclassed editor buttons through their containers',()=>{
  const css=read('scenarios.css')+read('orbitPreview.css');
  expect(css).toMatch(/\.scenario-map-views button\s*\{/);
  expect(css).toMatch(/\.scenario-sharing \.scenario-route-actions>button\{[^}]*border:1px solid/);
 });
});
