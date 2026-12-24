import type {SiteSoundKind} from '../../training/site/siteTypes';

/** Sounds of the beacon in site rounds, authored mathematically for this trainer. */
export const BEACON_SOUNDS:readonly SiteSoundKind[]=['signal','plant','defuse','done'];
const LENGTH:Readonly<Record<SiteSoundKind,number>>={signal:.16,plant:.24,defuse:.3,done:.7};
const wave=(hz:number,t:number)=>Math.sin(2*Math.PI*hz*t);
/** A struck tone: a short rise, then a decay. */
const struck=(hz:number,t:number,decay:number)=>t<0?0:Math.min(1,t/.003)*Math.exp(-decay*t)*(wave(hz,t)+.3*wave(hz*2.76,t)*Math.exp(-decay*t));
const VOICE:Readonly<Record<SiteSoundKind,(t:number)=>number>>={
 // A dull wooden knock with a hum under it.
 signal:t=>.34*struck(392,t,34)+.12*struck(196,t,18),
 // Two rising knocks: something is being put together.
 plant:t=>.26*struck(523,t,40)+.3*struck(659,t-.1,36),
 // A slow falling ratchet: something is being wound down.
 defuse:t=>[0,.07,.14].reduce((sum,at,i)=>sum+.24*struck(330-i*45,t-at,55),0),
 done:t=>.2*struck(262,t,7)+.17*struck(392,t-.08,7)+.14*struck(494,t-.16,7),
};
export function synthesizeBeacon(kind:SiteSoundKind,sampleRate:number):Float32Array {
 const rate=Number.isFinite(sampleRate)&&sampleRate>=8000?sampleRate:48000,samples=new Float32Array(Math.round(rate*LENGTH[kind])),voice=VOICE[kind],fade=rate*.02;
 for(let i=0;i<samples.length;i++)samples[i]=voice(i/rate)*Math.min(1,(samples.length-1-i)/fade);
 return samples;
}
