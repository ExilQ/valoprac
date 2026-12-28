import {readFileSync} from 'node:fs';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {INTERFACE_SOUND_SECONDS,createInterfaceSamples,installInterfaceAudio} from '../ui/interfaceClick';
import {roomCodeFromInput} from '../versus/protocol';
import {durationText} from '../ui/Results';
import {setLocale} from '../i18n/locale';

/** Power of one frequency in the PCM (Goertzel). */
function tone(pcm:Float32Array,rate:number,freq:number){
 const w=2*Math.PI*freq/rate,c=2*Math.cos(w);let s1=0,s2=0;
 for(const x of pcm){const s=x+c*s1-s2;s2=s1;s1=s;}
 return s1*s1+s2*s2-c*s1*s2;
}

afterEach(async()=>{vi.unstubAllGlobals();await setLocale('ko');});

describe('13.53 tab change sound',()=>{
 it('is one short A4 tock, not the two-note E5 to A5 chime',()=>{
  for(const rate of [44100,48000]){
   const pcm=createInterfaceSamples('nav',rate);
   expect(pcm.length/rate).toBeCloseTo(INTERFACE_SOUND_SECONDS.nav,3);expect(INTERFACE_SOUND_SECONDS.nav).toBeLessThan(.1);
   expect(tone(pcm,rate,440)).toBeGreaterThan(tone(pcm,rate,880)*20);
   expect(tone(pcm,rate,440)).toBeGreaterThan(tone(pcm,rate,659.26)*4);
   // Loudest in the first 20 ms, then only falling: a single onset.
   const window=Math.round(rate*.005),energy:number[]=[];
   for(let i=0;i+window<=pcm.length;i+=window){let e=0;for(let j=i;j<i+window;j++)e+=pcm[j]**2;energy.push(e);}
   const peak=energy.indexOf(Math.max(...energy));expect(peak*window/rate).toBeLessThan(.02);
   for(let i=peak+2;i<energy.length;i++)expect(energy[i],`${rate} window ${i}`).toBeLessThanOrEqual(energy[i-1]*1.05);
  }
 });
 it('wakes the suspended context on the press, so the click plays without waiting for a resume',async()=>{
  const resumes:number[]=[];
  class Ctx{static made:Ctx[]=[];state='suspended';currentTime=0;sampleRate=48000;destination={};sources:unknown[]=[];
   constructor(){Ctx.made.push(this);}
   createBuffer(_c:number,length:number,rate:number){return {duration:length/rate,getChannelData:()=>new Float32Array(length)};}
   createBufferSource(){const n={buffer:null,onended:null,connect:(x:unknown)=>x,disconnect(){},start(){}};this.sources.push(n);return n;}
   createGain(){return {gain:{value:1},connect:(x:unknown)=>x,disconnect(){}};}
   resume(){resumes.push(this.sources.length);this.state='running';return Promise.resolve();}
   suspend(){this.state='suspended';return Promise.resolve();}close(){return Promise.resolve();}}
  class El{closest(sel:string){return sel.includes('button')?this:null;}matches(){return false;}getAttribute(){return null;}}
  vi.stubGlobal('AudioContext',Ctx);vi.stubGlobal('Element',El);
  const target=new EventTarget(),button=new El(),dispose=installInterfaceAudio(target as Document,()=>({volume:1,interfaceVolume:1}));
  const send=(type:string)=>{const e=new Event(type);Object.defineProperties(e,{target:{value:button},button:{value:0},detail:{value:1}});target.dispatchEvent(e);};
  send('pointerdown');expect(Ctx.made).toHaveLength(1);expect(resumes).toEqual([0]);
  await Promise.resolve();send('click');await Promise.resolve();await Promise.resolve();
  expect(resumes).toHaveLength(1);expect(Ctx.made[0].sources).toHaveLength(1);dispose();
 });
});

describe('13.53 join box',()=>{
 it('keeps the code from a pasted invite link, lower case or separators',()=>{
  expect(roomCodeFromInput('https://valoprac.trade/#versus=AB3CD9')).toBe('AB3CD9');
  expect(roomCodeFromInput('ab3-cd9')).toBe('AB3CD9');
  expect(roomCodeFromInput(' ab3cd9xyz')).toBe('AB3CD9');
 });
});

describe('13.53 results and tabs',()=>{
 it('writes long sessions in minutes and seconds',async()=>{
  expect(durationText(42.4)).toBe('42초');expect(durationText(125)).toBe('2분 5초');expect(durationText(1200)).toBe('20분');
  await setLocale('en');expect(durationText(125)).toBe('2 min 5 s');
 });
 it('draws the training tab bar without a stray vertical scroll bar',()=>{
  const css=readFileSync('src/ui/trainingViews.css','utf8');
  expect(css).not.toMatch(/\.training-views a\{[^}]*margin-bottom:-/);
  expect(css).toMatch(/\.training-views\{[^}]*overflow:auto hidden/);
 });
});
