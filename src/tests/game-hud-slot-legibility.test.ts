import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';

const css=readFileSync(new URL('../ui/precisionHud.css',import.meta.url),'utf8');
const token=(name:string)=>css.match(new RegExp(name+':([^;}]+)'))![1].trim();
const rgb=(v:string)=>{if(v.startsWith('#'))return [1,3,5].map(i=>parseInt(v.slice(i,i+2),16)).concat(1);return v.match(/[\d.]+/g)!.map(Number);};
const lum=(c:number[])=>{const f=(x:number)=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;};return .2126*f(c[0])+.7152*f(c[1])+.0722*f(c[2]);};
const contrast=(a:number[],b:number[])=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
const over=(top:number[],under:number[])=>[0,1,2].map(i=>top[i]*top[3]+under[i]*(1-top[3]));
const rule=(selector:string)=>css.match(new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\{([^}]*)\\}'))?.[1]??'';

describe('in-game weapon slots stay legible over the 3D scene',()=>{
 const slot=rule('.game-stage .precision-hud .weapon-slots-hud li');
 it('backs every slot with the HUD panel instead of fading inactive ones',()=>{
  expect(slot).toContain('background:var(--hud-panel)');
  // A translucent label on bare scene measured 1.6:1 against the sky in live play.
  expect(slot).not.toMatch(/opacity:/);
  expect(rule('.game-stage .precision-hud .weapon-slots-hud li[data-active]')).not.toMatch(/opacity:/);
 });
 it('keeps muted and active slot text above 4.5:1 on the panel over any scene colour',()=>{
  const panel=rgb(token('--hud-panel'));
  for(const scene of [[255,255,255],[236,224,196],[0,0,0]])for(const ink of ['--hud-muted','--hud-ink'])
   expect(contrast(rgb(token(ink)),over(panel,scene))).toBeGreaterThanOrEqual(4.5);
 });
 it('still marks the active slot apart from the others',()=>{
  expect(rule('.game-stage .precision-hud .weapon-slots-hud li[data-active]')).toContain('border-bottom-color:var(--hud-accent)');
  expect(rule('.game-stage .precision-hud .weapon-slots-hud li:not([data-active]) kbd')).toContain('border-color:var(--hud-line)');
 });
});
