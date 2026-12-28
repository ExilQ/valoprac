import type {SandboxEvent,Vec3Like} from '@vwe/physics';

/** Short synthesized sounds for the sandbox: no files to load, nothing before the first click. */
export class SandboxSound {
 private context:AudioContext|null=null;private noise:AudioBuffer|null=null;private out:GainNode|null=null;private busy=0;
 constructor(public volume:number){}
 private ready():AudioContext|null{
  if(this.volume<=0||typeof AudioContext==='undefined')return null;
  if(!this.context){const c=this.context=new AudioContext(),limit=c.createDynamicsCompressor();this.out=c.createGain();this.out.connect(limit).connect(c.destination);
   this.noise=c.createBuffer(1,c.sampleRate*.6,c.sampleRate);const d=this.noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;}
  if(this.context.state==='suspended')void this.context.resume();this.out!.gain.value=this.volume*.7;return this.context;
 }
 private burst(frequency:number,seconds:number,level:number,type:BiquadFilterType='lowpass',tone=0){
  const c=this.ready();if(!c||this.busy>14)return;const t=c.currentTime,g=c.createGain(),f=c.createBiquadFilter(),s=c.createBufferSource();this.busy++;s.onended=()=>{this.busy--;};
  s.buffer=this.noise;f.type=type;f.frequency.setValueAtTime(frequency,t);f.frequency.exponentialRampToValueAtTime(Math.max(40,frequency*.3),t+seconds);
  g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.0008,t+seconds);s.connect(f).connect(g).connect(this.out!);s.start(t,Math.random()*.2,seconds+.02);
  if(tone)this.tone(tone,seconds,level*.6);
 }
 private tone(frequency:number,seconds:number,level:number,delay=0,end=frequency*.6){
  const c=this.ready();if(!c)return;const t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();o.frequency.setValueAtTime(frequency,t);o.frequency.exponentialRampToValueAtTime(end,t+seconds);
  g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.0008,t+seconds);o.connect(g).connect(this.out!);o.start(t);o.stop(t+seconds+.02);
 }
 play(events:readonly SandboxEvent[],ear:Vec3Like){
  let thuds=0;
  for(const e of events){
   if(e.type==='shot')this.burst(2600,.13,.42,'lowpass',150);
   else if(e.type==='blast'){const d=Math.hypot(e.position.x-ear.x,e.position.y-ear.y,e.position.z-ear.z);this.burst(900,.55,Math.min(1,6/(d+4)),'lowpass',60);}
   else if(e.type==='target')this.tone(1250,.12,.22,0,1180);
   else if(e.type==='zone'&&e.kind==='jump')this.tone(260,.18,.25,0,620);
   else if(e.type==='zone'&&e.kind==='teleport')this.tone(880,.22,.2,0,330);
   else if(e.type==='goal')[523,659,784].forEach((f,i)=>this.tone(f,.3,.22,i*.1,f));
   else if(e.type==='impact'&&thuds<4){const d=Math.hypot(e.position.x-ear.x,e.position.y-ear.y,e.position.z-ear.z),level=Math.min(.5,Math.sqrt(e.impulse)*.028)/(1+d*.12);
    if(level>.02){thuds++;this.burst(Math.max(180,1100-Math.sqrt(e.impulse)*22),.09,level);}}
  }
 }
 dispose(){void this.context?.close();this.context=null;}
}
