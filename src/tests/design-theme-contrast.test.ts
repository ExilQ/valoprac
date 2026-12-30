import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const read=(path:string)=>readFileSync(new URL('../ui/'+path,import.meta.url),'utf8');
const refinement=read('interfaceRefinement.css');
function tokens(theme:'light'|'dark'){
 const css=read('tokens.css');
 const block=theme==='light'?css.slice(0,css.indexOf(':root[data-theme="dark"]')):css.slice(css.indexOf(':root[data-theme="dark"]'));
 return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m=>[m[1],m[2]]));
}
const luminance=(hex:string)=>{const c=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);
 return .2126*c[0]+.7152*c[1]+.0722*c[2];};
const contrast=(a:string,b:string)=>{const [x,y]=[luminance(a),luminance(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};

describe('map cards follow the theme',()=>{
 // premium.css makes the cards transparent; tactical.css's #edf4f3 text was
 // written for a dark card and disappeared on light surfaces (12px, ratio 1.1).
 it('override the dark-only card colours with theme tokens',()=>{
  expect(read('premium.css')).toContain('.tactical-map-grid button{background:transparent');
  expect(refinement).toContain(':root[data-theme] .tactical-map-grid>button{color:var(--ink)}');
  expect(refinement).toContain(':root[data-theme] .tactical-map-grid>button small{color:var(--muted)}');
  // 13.70: the selected card's surface is set once, by gameLook.css (loaded later); refinement keeps its text colour.
  expect(refinement).toContain(':root[data-theme] .tactical-map-grid>button[aria-pressed=true]{color:var(--accent)}');
  expect(read('gameLook.css')).toMatch(/:root\[data-theme\] \.tactical-map-grid>button\[aria-pressed=true\]\{[^}]*background:var\(--accent-soft\)/);
 });
 it('those tokens read at WCAG AA on the card surface in both themes',()=>{
  for(const theme of ['light','dark'] as const){const t=tokens(theme);
   expect(contrast(t['--ink'],t['--surface'])).toBeGreaterThanOrEqual(4.5);
   expect(contrast(t['--muted'],t['--surface'])).toBeGreaterThanOrEqual(4.5);
   expect(contrast(t['--accent'],t['--accent-soft'])).toBeGreaterThanOrEqual(4.5);}
 });
});

describe('fixed dark panels',()=>{
 it('let the replay-route heading inherit the panel text colour',()=>{
  // The global h1–h3 rule paints var(--ink); on this always-dark panel that
  // was #20262d on #202832 in the light theme (ratio 1.03).
  expect(read('scenarios.css')).toMatch(/\.scenario-motion-entry\s*\{[^}]*background:\s*#202832;[^}]*color:\s*#f7f2e9;/);
  expect(refinement).toContain('.scenario-motion-entry h3{color:inherit}');
  expect(contrast('#f7f2e9','#202832')).toBeGreaterThanOrEqual(4.5);
 });
});
