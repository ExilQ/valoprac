import type {FlashSoundKind} from '../../training/smoke/smokeTypes';

/** Sounds of the flash in smoke and flash rounds, authored mathematically for this trainer. */
export const FLASH_SOUNDS:readonly FlashSoundKind[]=['throw','pop'];
const LENGTH:Readonly<Record<FlashSoundKind,number>>={throw:.34,pop:.55};
const wave=(hz:number,t:number)=>Math.sin(2*Math.PI*hz*t);
/** Repeatable noise between -1 and 1, one value per step. */
const grain=(i:number)=>{const v=Math.sin(i*127.1+11.7)*43758.5453;return 2*(v-Math.floor(v))-1;};
const VOICE:Readonly<Record<FlashSoundKind,(t:number,i:number)=>number>>={
 // A latch, then a hollow whistle that climbs while it flies.
 throw:t=>.3*Math.exp(-90*t)*wave(1240,t)+.16*Math.min(1,Math.max(0,t-.04)/.05)*Math.exp(-5*t)*wave(420+520*t,t),
 // A dull knock and a short crackle. Not loud: the ears of the player matter too.
 pop:(t,i)=>.4*Math.min(1,t/.002)*Math.exp(-22*t)*wave(150-90*t,t)+.16*Math.exp(-38*t)*grain(i)+.1*Math.exp(-7*t)*(wave(988,t)+.5*wave(1481,t)),
};
export function synthesizeFlash(kind:FlashSoundKind,sampleRate:number):Float32Array {
 const rate=Number.isFinite(sampleRate)&&sampleRate>=8000?sampleRate:48000,samples=new Float32Array(Math.round(rate*LENGTH[kind])),voice=VOICE[kind],fade=rate*.02;
 for(let i=0;i<samples.length;i++)samples[i]=voice(i/rate,i)*Math.min(1,(samples.length-1-i)/fade);
 return samples;
}
