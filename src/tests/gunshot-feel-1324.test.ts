import {describe,expect,it} from 'vitest';
import {FIRE_VARIANTS,GUN_RECIPES,SHOT_FEEL,synthesizeShot} from '../engine/audio/synthesis';
import {biquad,peakOf,windowRms,type Pcm} from '../engine/audio/dsp';
import type {GunId} from '../engine/types';

// 13.24: a player's own shot is one dense, springy blow. The 13.20 set was thin (120-400 Hz up to 8 dB under
// the mid band), had no drop in pitch, no second beat, and washed out instead of closing.
const RATE=48000,dB=(x:number)=>20*Math.log10(x),guns=Object.keys(GUN_RECIPES) as GunId[];
const heavy:readonly GunId[]=['sheriff','operator','marshal','outlaw','shorty','bucky','judge','guardian','warden'];
const rms=(x:Pcm,from:number,to:number)=>windowRms([x.slice(Math.round(from*RATE),Math.round(to*RATE)) as Pcm],RATE,to-from);
const band=(x:Pcm,lo:number,hi:number)=>{const y=x.slice() as Pcm;for(let k=0;k<2;k++){if(lo)biquad(y,RATE,'highpass',lo);biquad(y,RATE,'lowpass',hi);}return y;};
const level=(x:Pcm,lo:number,hi:number)=>dB(rms(band(x,lo,hi),0,.1));
/** Mean frequency of a stretch, from the size of its slope. */
const pitchOf=(x:Pcm,from:number,to:number)=>{let e=0,d=0;for(let i=Math.round(from*RATE)+1;i<to*RATE;i++){e+=x[i]**2;d+=(x[i]-x[i-1])**2;}return Math.sqrt(d/e)*RATE/2/Math.PI;};
const mean=(gun:GunId,of:(x:Pcm)=>number)=>Array.from({length:FIRE_VARIANTS},(_,v)=>of(synthesizeShot(gun,RATE,v)[0])).reduce((a,b)=>a+b)/FIRE_VARIANTS;

describe('13.24 gunshot feel (first person)',()=>{
 it.each(guns)('%s is full, not harsh, and strikes at once without a spike',gun=>{
  for(let v=0;v<FIRE_VARIANTS;v++){const channels=synthesizeShot(gun,RATE,v),x=channels[0];
   expect(peakOf(channels)).toBeLessThanOrEqual(.97);
   // A 4 ms window within 3 dB of the loudest one opens within 3 ms (12.24's own limit for the transient).
   const levels=Array.from({length:60},(_,k)=>rms(x,k/1000,k/1000+.004)),top=Math.max(...levels);
   expect(levels.findIndex(l=>l>top*Math.SQRT1_2),`variant ${v} onset (ms)`).toBeLessThanOrEqual(3);}
  expect(mean(gun,x=>level(x,120,400)-level(x,400,2000)),'120-400 Hz over 400-2000 Hz (dB)').toBeGreaterThan(-2.5);
  expect(mean(gun,x=>level(x,2000,5000)-level(x,400,2000)),'2-5 kHz over 400-2000 Hz (dB)').toBeLessThan(-5.5);
  expect(mean(gun,x=>dB(rms(x,0,.005)/rms(x,.005,.02))),'first 5 ms over the next 15 (dB)').toBeLessThan(.5);
 });
 it.each(guns)('%s drops in pitch, closes quickly and lands its bolt as a second beat',gun=>{
  const {bolt}=SHOT_FEEL[gun],big=heavy.includes(gun);
  expect(mean(gun,x=>{const y=band(x,0,700);return pitchOf(y,.001,.01)/pitchOf(y,.03,.06);}),'pitch of the first 10 ms over 30-60 ms').toBeGreaterThan(big?1.05:1.15);
  expect(mean(gun,x=>dB(rms(x,.005,.025)/rms(x,.07,.1))),'5-25 ms over 70-100 ms (dB)').toBeGreaterThan(big?5:12);
  if(bolt)expect(mean(gun,x=>{const y=band(x,800,5000),at=bolt+.001;return dB(rms(y,at,at+.006)/rms(y,at-.009,at-.002));}),'bolt over what precedes it (dB)').toBeGreaterThan(1);
 });
 it.each(guns)('%s carries its weight where SHOT_FEEL puts it',gun=>{
  // Loudest 5 Hz step under 250 Hz of the four variants together, first 200 ms. 13.20 sat at 35-60 Hz on most guns.
  const shots=Array.from({length:FIRE_VARIANTS},(_,v)=>synthesizeShot(gun,RATE,v)[0]),{low}=SHOT_FEEL[gun];let top=0,at=0;
  for(let hz=30;hz<=250;hz+=5){let power=0;const w=2*Math.PI*hz/RATE;
   for(const x of shots){let re=0,im=0;for(let i=0;i<.2*RATE;i++){re+=x[i]*Math.cos(w*i);im+=x[i]*Math.sin(w*i);}power+=re*re+im*im;}
   if(power>top){top=power;at=hz;}}
  expect(at/low).toBeGreaterThan(.85);expect(at/low).toBeLessThan(1.25);
 });
 it('leaves enemy shots as they were tuned for telling guns apart (12.56)',()=>{
  const x=synthesizeShot('rifleA',RATE,0,'third')[0],peak=peakOf([x]);
  expect(x.findIndex(s=>Math.abs(s)>=peak)/RATE*1000).toBeCloseTo(3.6,1);
 });
});
