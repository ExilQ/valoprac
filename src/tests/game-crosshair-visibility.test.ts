import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {DEFAULT_CROSSHAIR_DESIGN} from '../config/crosshair';

const lum=(c:number[])=>{const f=(x:number)=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);};
const contrast=(a:number[],b:number[])=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const hex=(v:string)=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
const over=(rgb:number[],alpha:number,under:number[])=>rgb.map((v,i)=>v*alpha+under[i]*(1-alpha));
// Scene colours sampled behind the reticle in live play: sky, pale wall, beige band, floor, dark beam.
const SCENE=[[181,208,230],[232,220,181],[236,224,196],[150,152,140],[24,52,58],[13,16,19]];
const separation=(line:number[],edgeAlpha:number,bg:number[])=>Math.max(contrast(line,bg),contrast(over([0,0,0],edgeAlpha,bg),bg));

describe('reticle and hit marker separate from the 3D scene (3:1 non-text)',()=>{
 it('keeps the default reticle visible on every sampled background through its outline',()=>{
  const d=DEFAULT_CROSSHAIR_DESIGN;expect(d.outline).toBe(true);
  for(const bg of SCENE)expect(separation(hex(d.color),d.outlineOpacity,bg)).toBeGreaterThanOrEqual(3);
 });
 it('edges the hit diamond so it does not vanish on pale walls and sky',()=>{
  const css=readFileSync(new URL('../components/crosshair.css',import.meta.url),'utf8');
  const rule=css.match(/\.crosshair\.crosshair-hit:after\{([^}]*)\}/)?.[1]??'';
  const edge=rule.match(/0 0 0 1px rgba\(0,0,0,([\d.]+)\),inset 0 0 0 1px rgba\(0,0,0,([\d.]+)\)/);
  expect(edge).not.toBeNull();
  const line=[242,255,231];
  for(const bg of SCENE)expect(separation(line,Number(edge![1]),bg)).toBeGreaterThanOrEqual(3);
  // Without the edge the bare line measured ~1.2:1 against the beige band.
  expect(contrast(line,[236,224,196])).toBeLessThan(1.5);
 });
});
