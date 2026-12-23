import {describe,expect,it} from 'vitest';
import {FIRE_VARIANTS,GUN_RECIPES,synthesizeShot} from '../engine/audio/synthesis';
import {biquad,peakOf,windowRms,type Pcm} from '../engine/audio/dsp';
import type {GunId} from '../engine/types';

// 13.23: a shot hits at once. On the 13.20 set the loudest sample came 3-38 ms in and 120-400 Hz
// sat up to 11 dB under the mid band.
const RATE=48000,dB=(x:number)=>20*Math.log10(x),guns=Object.keys(GUN_RECIPES) as GunId[];
const rms=(x:Pcm,from:number,to:number)=>windowRms([x.slice(Math.round(from*RATE),Math.round(to*RATE)) as Pcm],RATE,to-from);
const bandLevel=(x:Pcm,lo:number,hi:number)=>{const y=x.slice(0,Math.round(.06*RATE)) as Pcm;
 for(let k=0;k<2;k++){biquad(y,RATE,'highpass',lo);biquad(y,RATE,'lowpass',hi);}return dB(rms(y,0,.06));};
describe('13.23 gunshot impact (first person)',()=>{
 it.each(guns)('%s peaks at once, keeps its front over the body and fills the chest band',gun=>{
  let front=0,chest=0;
  for(let v=0;v<FIRE_VARIANTS;v++){const channels=synthesizeShot(gun,RATE,v),x=channels[0],peak=peakOf([x]);
   expect(peakOf(channels)).toBeLessThanOrEqual(.99);
   expect(x.findIndex(s=>Math.abs(s)>=peak)/RATE*1000,`variant ${v} peak (ms)`).toBeLessThan(5);
   front+=(dB(rms(x,0,.005))-dB(rms(x,.02,.06)))/FIRE_VARIANTS;
   chest+=(bandLevel(x,120,400)-bandLevel(x,400,2000))/FIRE_VARIANTS;}
  expect(front,'first 5 ms over 20-60 ms (dB)').toBeGreaterThan(1);
  expect(chest,'120-400 Hz over 400-2000 Hz (dB)').toBeGreaterThan(-3);
 });
 it('leaves enemy shots as they were tuned for telling guns apart (12.56)',()=>{
  // The rifle's enemy shot has no first-person front: its loudest sample still comes with the slap.
  const x=synthesizeShot('rifleA',RATE,0,'third')[0],peak=peakOf([x]);
  expect(x.findIndex(s=>Math.abs(s)>=peak)/RATE*1000).toBeCloseTo(3.6,1);
 });
});
