import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const css=readFileSync(new URL('../ui/precisionHud.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const SEL='.game-stage .precision-hud .weapon-slots-hud';
const last=(prop:string)=>[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].split(',').map(s=>s.trim()).includes(SEL))
 .map(m=>m[2].match(new RegExp(`(?:^|;)${prop}:([^;]+)`))?.[1]?.trim()).filter(Boolean).at(-1);

describe('weapon slot row stays inside its dock',()=>{
 it('wraps instead of spilling into the centre column on narrow docks (4:3 letterbox at 1280×720, English)',()=>{
  expect(last('flex-wrap')).toBe('wrap');expect(last('max-width')).toBe('100%');expect(last('justify-content')).toBe('flex-end');
 });
});
