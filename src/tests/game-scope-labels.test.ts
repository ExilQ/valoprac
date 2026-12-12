import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const lum=(c:number[])=>{const f=(x:number)=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);};
const contrast=(a:number[],b:number[])=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const hex=(v:string)=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
const over=(rgb:number[],alpha:number,under:number[])=>rgb.map((v,i)=>v*alpha+under[i]*(1-alpha));
const SCENE=[[124,132,116],[236,224,196],[181,208,230],[13,16,19],[255,255,255]];
const css=readFileSync(new URL('../ui/operator.css',import.meta.url),'utf8');
const esc=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const lastRule=(sel:string,source=css)=>[...source.matchAll(new RegExp(esc(sel)+'\\{([^}]*)\\}','g'))].at(-1)?.[1]??'';
const prop=(body:string,name:string)=>body.match(new RegExp(`(?:^|;)${name}:([^;]+)`))?.[1]?.trim()??'';
// "calc(50% + min(41vh,35vw)*k + c px)" → offset from the lens centre in px for a viewport.
const top=(v:string,w:number,h:number)=>{const m=v.match(/^calc\(50% ([+-]) min\(41vh,35vw\)\*([\d.]+) ([+-]) (\d+)px\)$/);if(!m)throw new Error(v);
 const R=Math.min(h*.41,w*.35);return {R,y:(m[1]==='+'?1:-1)*R*Number(m[2])+(m[3]==='+'?1:-1)*Number(m[4])};};
const short=css.match(/@media\(max-height:(\d+)px\),\(max-width:(\d+)px\)\{(\.sniper-scope \.scope-status\{[^}]*\})\}/);

describe('scope labels stay inside the lens and readable',()=>{
 const base=short?css.replace(short[0],''):css;
 const status=lastRule('.sniper-scope .scope-status',base),mag=lastRule('.sniper-scope .scope-reticle small');
 it('does not pin the status line to the screen bottom where the hint bar and frame-rate line sit',()=>{
  expect(prop(status,'bottom')).toBe('auto');expect(prop(status,'top')).toContain('min(41vh,35vw)');expect(short).not.toBeNull();
 });
 it('keeps a 190px-wide status plate inside the lens at common and short viewports',()=>{
  const sizes=[[1280,720],[1366,768],[1024,768],[1920,1080],[2560,1080],[800,600],[854,480],[1024,640],[1280,800]];
  for(const [w,h] of sizes){
   const small=h<=Number(short![1])||w<=Number(short![2]);
   const {R,y}=top(prop(small?lastRule('.sniper-scope .scope-status',short![3]):status,'top'),w,h);
   for(const dy of [y,y+23])expect(Math.hypot(95,dy),`${w}x${h}`).toBeLessThanOrEqual(R);
  }
 });
 it('puts the status line and magnification mark on a backplate at 4.5:1 or more',()=>{
  for(const body of [status,mag]){const m=prop(body,'background').match(/rgba\((\d+),(\d+),(\d+),([\d.]+)\)/);expect(m).not.toBeNull();
   const plate=[1,2,3].map(i=>Number(m![i]));for(const bg of SCENE)expect(contrast(hex(prop(body,'color')),over(plate,Number(m![4]),bg))).toBeGreaterThanOrEqual(4.5);}
 });
});
