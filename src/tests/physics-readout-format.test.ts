import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {CS2_PHYSICS,VALORANT_PHYSICS,formatPhysicsReadout} from '../config/movement';

describe('physics diagnostic readouts',()=>{
 it('rounds derived values to at most two decimals',()=>{
  expect(formatPhysicsReadout(7.113367697511496)).toBe('7.11');
  expect(formatPhysicsReadout(3.5)).toBe('3.5');
  expect(formatPhysicsReadout(20.32)).toBe('20.32');
  expect(formatPhysicsReadout(-0.001)).toBe('0');
  expect(formatPhysicsReadout(Number.NaN)).toBe('—');
  for(const profile of [VALORANT_PHYSICS,CS2_PHYSICS])for(const value of [profile.jumpImpulse,profile.gravity,profile.friction,profile.maxSpeed])
   expect(formatPhysicsReadout(value)).toMatch(/^-?\d+(\.\d{1,2})?$/);
 });
 it('never renders a raw physics number in the settings panel',()=>{
  const source=readFileSync(new URL('../ui/SettingsPanel.tsx',import.meta.url),'utf8');
  expect(source.match(/\{physics\.[A-Za-z]+\}/g)??[]).toEqual([]);
 });
});

describe('narrow-screen containment rules',()=>{
 const css=readFileSync(new URL('../ui/interfaceRefinement.css',import.meta.url),'utf8');
 it('lets action rows and single-column grids shrink to the viewport',()=>{
  const rules=[
   '.practice-buttons{flex-wrap:wrap}',
   '.utility-advanced-layout>*{min-width:0}',
   '.scenario-editor-layout>*{min-width:0}',
   '.valorant-import label{grid-template-columns:minmax(0,1fr)}',
   '.precision-accept .primary-button{min-width:0;white-space:normal}',
  ];
  for(const rule of rules)expect(css).toContain(rule);
 });
});
