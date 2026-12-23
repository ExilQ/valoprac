import {describe,expect,it} from 'vitest';
import {FIRE_VARIANTS,GUN_RECIPES,synthesizeShot} from '../engine/audio/synthesis';
import {biquad,peakOf,windowRms,type Pcm} from '../engine/audio/dsp';
import type {GunId} from '../engine/types';

// 13.23: a player's own shot is one dense, heavy blow. On the 13.20 set 120-400 Hz sat up to 8 dB under
// the mid band (thin). A first attempt with a sharp front fixed the onset but stuck out over its own body.
const RATE=48000,dB=(x:number)=>20*Math.log10(x),guns=Object.keys(GUN_RECIPES) as GunId[];
const rms=(x:Pcm,from:number,to:number)=>windowRms([x.slice(Math.round(from*RATE),Math.round(to*RATE)) as Pcm],RATE,to-from);
const band=(x:Pcm,lo:number,hi:number)=>{const y=x.slice(0,Math.round(.1*RATE)) as Pcm;
 for(let k=0;k<2;k++){biquad(y,RATE,'highpass',lo);biquad(y,RATE,'lowpass',hi);}return dB(rms(y,0,.1));};
describe('13.23 gunshot weight (first person)',()=>{
 it.each(guns)('%s is full in the low mids, not harsh, and strikes without a spike',gun=>{
  let mass=0,harsh=0,front=0;
  for(let v=0;v<FIRE_VARIANTS;v++){const channels=synthesizeShot(gun,RATE,v),x=channels[0],mid=band(x,400,2000);
   expect(peakOf(channels)).toBeLessThanOrEqual(.97);
   // The blow is there at once: a 4 ms window within 3 dB of the loudest one opens in the first 2 ms.
   const levels=Array.from({length:60},(_,k)=>rms(x,k/1000,k/1000+.004)),top=Math.max(...levels);
   expect(levels.findIndex(l=>l>top*Math.SQRT1_2),`variant ${v} onset (ms)`).toBeLessThanOrEqual(2);
   mass+=(band(x,120,400)-mid)/FIRE_VARIANTS;harsh+=(band(x,2000,5000)-mid)/FIRE_VARIANTS;
   front+=(dB(rms(x,0,.005))-dB(rms(x,.02,.06)))/FIRE_VARIANTS;}
  expect(mass,'120-400 Hz over 400-2000 Hz (dB)').toBeGreaterThan(-2.5);
  expect(harsh,'2-5 kHz over 400-2000 Hz (dB)').toBeLessThan(-6);
  expect(front,'first 5 ms over 20-60 ms (dB)').toBeGreaterThan(-.5);
  expect(front,'first 5 ms over 20-60 ms (dB)').toBeLessThan(6.5);
 });
 it.each([['rifleA',100,140],['operator',58,75]] as const)('%s carries its weight at %i-%i Hz, where a headset can play it',(gun,lo,hi)=>{
  // Was 60 Hz (Vandal) and 40 Hz (Operator). Loudest 5 Hz step of the four variants together, first 300 ms.
  const shots=Array.from({length:FIRE_VARIANTS},(_,v)=>synthesizeShot(gun,RATE,v)[0]);let top=0,at=0;
  for(let hz=30;hz<=400;hz+=5){let power=0;const w=2*Math.PI*hz/RATE;
   for(const x of shots){let re=0,im=0;for(let i=0;i<.3*RATE;i++){re+=x[i]*Math.cos(w*i);im+=x[i]*Math.sin(w*i);}power+=re*re+im*im;}
   if(power>top){top=power;at=hz;}}
  expect(at).toBeGreaterThanOrEqual(lo);expect(at).toBeLessThanOrEqual(hi);
 });
 it('leaves enemy shots as they were tuned for telling guns apart (12.56)',()=>{
  const x=synthesizeShot('rifleA',RATE,0,'third')[0],peak=peakOf([x]);
  expect(x.findIndex(s=>Math.abs(s)>=peak)/RATE*1000).toBeCloseTo(3.6,1);
 });
});
