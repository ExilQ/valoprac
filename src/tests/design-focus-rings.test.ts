import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const read=(path:string)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const luminance=(hex:string)=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*c[0]+.7152*c[1]+.0722*c[2];};
const contrast=(a:string,b:string)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const token=(theme:'light'|'dark',name:string)=>{const css=read('src/ui/tokens.css'),split=css.indexOf(':root[data-theme="dark"]');
 return (theme==='light'?css.slice(0,split):css.slice(split)).match(new RegExp(name+':\\s*(#[0-9a-f]{6})','i'))![1];};

describe('keyboard focus rings stay visible (WCAG 2.4.7, 3:1 non-text contrast)',()=>{
 it('draws the aim mode card ring inside its clipping group',()=>{
  // .precision-mode-options has overflow:hidden; a ring offset outward was cut off entirely.
  expect(read('src/aim/ui/aim.css')).toMatch(/\.precision-mode-options\{[^}]*overflow:hidden/);
  expect(read('src/aim/ui/aim.css')).toContain(':root[data-theme] .precision-mode-options button:focus-visible{outline:2px solid var(--accent,#146d73);outline-offset:-6px}');
 });
 it('uses the theme accent in the scenario editor and on themed guide pages',()=>{
  expect(read('src/ui/scenarios.css')).toContain('.scenario-editor :is(button,input,select,textarea):focus-visible{outline:2px solid var(--accent,#84b7b2)');
  expect(read('public/precision-docs.css')).toContain(':root[data-theme] .search-page :is(a,summary):focus-visible,:root[data-theme] .site-intro a:focus-visible{outline:2px solid var(--doc-accent)');
  for(const theme of ['light','dark'] as const)expect(contrast(token(theme,'--accent'),token(theme,'--bg'))).toBeGreaterThanOrEqual(3);
  // The colours these rings replaced: 2.2:1 and 1.3:1 on white.
  expect(contrast('#84b7b2','#ffffff')).toBeLessThan(3);expect(contrast('#b6efd1','#ffffff')).toBeLessThan(3);
 });
 it('uses a light ring on the fixed dark replay-route panel',()=>{
  expect(read('src/ui/interfaceRefinement.css')).toContain(':root[data-theme] .scenario-motion-entry :is(a,button,input,select,summary):focus-visible{outline-color:#f7f2e9}');
  expect(contrast('#f7f2e9','#202832')).toBeGreaterThanOrEqual(3);
  expect(contrast(token('light','--focus'),'#202832')).toBeLessThan(3);
 });
});
