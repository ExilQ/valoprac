import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const read=(path:string)=>readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const luminance=(hex:string)=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*c[0]+.7152*c[1]+.0722*c[2];};
const contrast=(a:string,b:string)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const token=(theme:'light'|'dark',name:string)=>{const css=read('src/ui/tokens.css'),split=css.indexOf(':root[data-theme="dark"]');
 return (theme==='light'?css.slice(0,split):css.slice(split)).match(new RegExp(name+':\\s*(#[0-9a-f]{6})','i'))![1];};

describe('form controls keep a visible boundary (WCAG 1.4.11, 3:1 non-text contrast)',()=>{
 it('separates control borders from the divider colour in both themes',()=>{
  for(const theme of ['light','dark'] as const)for(const bg of ['--bg','--surface','--surface-raised']){
   expect(contrast(token(theme,'--control-border'),token(theme,bg))).toBeGreaterThanOrEqual(3);
   // --line is a divider: too faint to be the only edge of a control.
   expect(contrast(token(theme,'--line'),token(theme,bg))).toBeLessThan(3);
  }
 });
 it('outlines the static guides’ language select with the control border',()=>{
  const css=read('public/language/selector.css');
  expect(css).toMatch(/\.site-language select\{[^}]*border:1px solid var\(--control-border,#7c8793\)/);
  expect(css).not.toMatch(/\.site-language select\{[^}]*var\(--line/);
 });
 it('restores the file picker button that the global reset leaves as bare text',()=>{
  expect(read('src/ui/interfaceRefinement.css')).toMatch(/\ninput\[type=file\]::file-selector-button\{[^}]*border:1px solid var\(--control-border\)/);
 });
 it('gives the scenario editor’s label-buttons a boundary and a keyboard ring',()=>{
  // The real input is a transparent 1px box, so the label must carry both.
  expect(read('src/ui/scenarios.css')).toContain('.scenario-file-input input{position:absolute;width:1px;height:1px;opacity:0}');
  const css=read('src/ui/interfaceRefinement.css');
  expect(css).toContain(':root[data-theme] .scenario-file-input{border-color:var(--control-border);color:var(--ink)}');
  expect(css).toContain(':root[data-theme] .scenario-file-input:has(input:focus-visible){outline:2px solid var(--focus);outline-offset:2px}');
 });
});
