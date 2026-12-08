import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const lum=(c:number[])=>{const f=(x:number)=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);};
const contrast=(a:number[],b:number[])=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const hex=(v:string)=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
const over=(rgb:number[],alpha:number,under:number[])=>rgb.map((v,i)=>v*alpha+under[i]*(1-alpha));
// Scene colours behind the label in live play (mid-grey wall where bare text fell to ~2.5:1), plus extremes.
const SCENE=[[105,110,102],[109,117,108],[236,224,196],[181,208,230],[13,16,19],[255,255,255]];
const css=readFileSync(new URL('../ui/precisionHud.css',import.meta.url),'utf8');
const rule=(sel:string)=>css.match(new RegExp(sel.replace(/\./g,'\\.')+'\\{([^}]*)\\}'))?.[1]??'';
const prop=(body:string,name:string)=>body.match(new RegExp(`(?:^|;)${name}:([^;]+)`))?.[1]?.trim()??'';

describe('hit confirmation label stays readable over the 3D scene',()=>{
 const base=rule('.game-stage .hit-confirm'),head=rule('.game-stage .hit-confirm.head');
 it('sits on an instrument backplate',()=>{
  const m=prop(base,'background').match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);
  expect(m).not.toBeNull();expect(Number(m![4])).toBeGreaterThanOrEqual(.8);
 });
 it('uses fixed gameplay colours, not the menu theme accent',()=>{
  expect(prop(base,'color')).toMatch(/^#[0-9a-f]{6}$/i);expect(prop(head,'color')).toMatch(/^#[0-9a-f]{6}$/i);
 });
 it('keeps body and headshot labels at 4.5:1 or more on every sampled background',()=>{
  const m=prop(base,'background').match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/)!;const plate=[1,2,3].map(i=>Number(m[i]));const a=Number(m[4]);
  for(const bg of SCENE){const under=over(plate,a,bg);
   expect(contrast(hex(prop(base,'color')),under)).toBeGreaterThanOrEqual(4.5);
   expect(contrast(hex(prop(head,'color')),under)).toBeGreaterThanOrEqual(4.5);}
 });
});

describe('early-shot warning stays readable over the 3D scene',()=>{
 const body=rule('.game-stage .early-feedback');
 it('uses the backplate and a fixed colour at 4.5:1 or more on every sampled background',()=>{
  const m=prop(body,'background').match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);expect(m).not.toBeNull();
  const color=prop(body,'color');expect(color).toMatch(/^#[0-9a-f]{6}$/i);
  const plate=[1,2,3].map(i=>Number(m![i]));
  for(const bg of SCENE)expect(contrast(hex(color),over(plate,Number(m![4]),bg))).toBeGreaterThanOrEqual(4.5);
 });
});
