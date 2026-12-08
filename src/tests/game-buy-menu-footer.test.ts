import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const css=readFileSync(new URL('../ui/buyMenu.css',import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
const rules=(sel:string)=>[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].split(',').map(s=>s.trim()).includes(sel)).map(m=>m[2]);
const last=(sel:string,prop:string)=>rules(sel).map(b=>b.match(new RegExp(`(?:^|;)\\s*${prop}:([^;]+)`))?.[1]?.trim()).filter(Boolean).at(-1);

describe('buy menu key-hint footer never sits on top of the weapon cards',()=>{
 it('lays the shop out as header, growing body, footer inside one scrolling panel',()=>{
  expect(last('.buy-menu','grid-template-rows')).toBe('auto 1fr auto');
  expect(last('.buy-menu','overflow')).toBe('auto');
 });
 it('lets the body row grow to its content instead of spilling under the footer on short screens',()=>{
  // min-height:0 on the 1fr row shrank it to the space left (1280×720, 1024×768, 800×600), so cards overflowed under the footer.
  const winning=[last('.buy-menu-body','min-height'),last('.buy-menu>.buy-menu-body','min-height')].filter(Boolean).at(-1);
  expect(last('.buy-menu>.buy-menu-body','min-height')).toBe('auto');expect(winning).toBe('auto');
 });
});
