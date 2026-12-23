import type { GunId } from '../types';
import type { AudioAction } from '../../config/audio';
import {Rng,unit,band,biquad,envelope,fadeEdges,glideTone,matchLoudness,mixInto,modal,noise,normalize,samplesFor,saturate,scale,sweepLowpass,toMono,windowRms,type Mode} from './dsp';
import type {Pcm} from './dsp';
import {ALL_WEAPONS} from '../../config/weapons';
import {RACK_AT,RAISE_END,cycleCue,drawStyle} from '../../config/draw';

/* Independently synthesized weapon audio (12.24). Each shot is built the way
 * game weapon sounds are layered: mechanism click, muzzle crack, mid body,
 * low punch with a falling pitch, and a short dry tail. The room tail comes
 * from the runtime's convolution reverb so every map can colour it. Four
 * round-robin variants per shot avoid the machine-gun repetition of a single
 * buffer. Nothing is sampled from, or matched to, recordings of any game. */

export type Perspective='first'|'third';
export const FIRE_VARIANTS=4;

interface GunRecipe {
  seconds:number;seed:number;drive:number;width:number;
  mech:{modes:readonly Mode[];level:number};
  crack:{lo:number;hi:number;decay:number;level:number};
  body:{freq:number;q:number;decay:number;level:number};
  punch:{f0:number;f1:number;glide:number;decay:number;level:number};
  ring?:{modes:readonly Mode[];level:number};
  tail:{decay:number;level:number;cutoff:number};
  /** 12.56 enemy (third-person) signature: what makes each gun identifiable
   * from across the map. `crackHi` scales the crack's top band, `lowpass` is
   * the final darkening, `mech` keeps the action audible, `slap` adds a
   * weapon-specific mid "voice", `bolt` schedules distant bolt clacks (s). */
  /** Optional for the 13.01 arsenal, whose enemy signature is derived from the recipe (thirdOf). */
  third?:{crackHi:number;crackLevel:number;lowpass:number;mech:number;tail:number;slap:{freq:number;q:number;decay:number;level:number};bolt?:readonly number[]};
}

const m=(freq:number,decayMs:number,amp:number):Mode=>({freq,decay:decayMs/1000,amp});
/** Enemy signature for a recipe without an authored one: the crack carries,
 * the near mechanism drops out and the body becomes a low slap at its own pitch. */
const thirdOf=(r:GunRecipe):NonNullable<GunRecipe['third']>=>r.third??{crackHi:.8,crackLevel:.9,lowpass:10500,mech:0,tail:1.2,slap:{freq:Math.max(180,r.body.freq*.55),q:1,decay:Math.min(.12,
  r.body.decay*.8),level:.75}};
/** 13.23 feel (first person). A shot lands as one dense, springy blow, built from four things:
 * - `low`: where its weight sits (Hz). One tone drops onto it from about four times higher within some
 *   20 ms, the give that makes a shot feel elastic. On 13.20 the weight sat at 35-90 Hz, under most headsets.
 * - a centred low-mid pressure burst (120-400 Hz), 3-8 dB short on 13.20, which made shots loud but thin.
 * - `hold` and `rest`: full for `hold` seconds, then the body closes quickly to `rest` of its level, so a
 *   shot ends instead of washing out and automatic fire stays separate.
 * - `bolt`: the action closing this many seconds later, a short second beat. Revolvers and break actions have
 *   none; the pump and the bolts are worked later (cycleCue). */
export interface ShotFeel {low:number;hold:number;rest:number;bolt?:number}
export const SHOT_FEEL:Readonly<Record<GunId,ShotFeel>>={
  rifleA:{low:110,hold:.032,rest:.5,bolt:.046},rifleB:{low:105,hold:.022,rest:.45,bolt:.04},
  bulldog:{low:122,hold:.026,rest:.48,bolt:.043},guardian:{low:82,hold:.036,rest:.52,bolt:.058},
  warden:{low:92,hold:.034,rest:.5,bolt:.052},
  marshal:{low:78,hold:.04,rest:.55},operator:{low:65,hold:.055,rest:.68},outlaw:{low:60,hold:.05,rest:.64},
  classic:{low:145,hold:.022,rest:.42,bolt:.038},shorty:{low:68,hold:.036,rest:.5},frenzy:{low:155,hold:.02,rest:.42,bolt:.032},
  ghost:{low:135,hold:.02,rest:.42,bolt:.036},bandit:{low:98,hold:.03,rest:.48,bolt:.05},sheriff:{low:72,hold:.038,rest:.58},
  stinger:{low:150,hold:.02,rest:.42,bolt:.03},spectre:{low:130,hold:.02,rest:.42,bolt:.034},
  bucky:{low:62,hold:.044,rest:.55},judge:{low:74,hold:.036,rest:.5,bolt:.07},
  ares:{low:98,hold:.026,rest:.48,bolt:.042},odin:{low:88,hold:.026,rest:.45,bolt:.046},
};
const SUPPRESSED:readonly GunId[]=['rifleB','ghost','spectre'];
/** 0 for the lightest sidearms, 1 for the shotguns and snipers. */
const heft=(r:GunRecipe)=>Math.min(1,Math.max(0,(r.punch.level-.3)/.5));
export const GUN_RECIPES:Readonly<Record<GunId,GunRecipe>>={
  // Full-power rifle: hard crack, a wide mid blast and a tight low punch.
  rifleA:{seconds:.62,seed:2303,drive:1.4,width:.55,
    mech:{modes:[m(2300,18,.5),m(3650,12,.35),m(5200,8,.25)],level:.3},
    crack:{lo:1700,hi:9500,decay:.02,level:1},body:{freq:720,q:.55,decay:.075,level:1},
    punch:{f0:150,f1:55,glide:.02,decay:.06,level:.62},tail:{decay:.22,level:.3,cutoff:2800},
    // Enemy Vandal: a heavy, chesty "thock" (low-mid slap) under a full crack.
    third:{crackHi:.85,crackLevel:1,lowpass:11000,mech:0,tail:1.15,slap:{freq:340,q:1.1,decay:.05,level:.85}}},
  // Suppressed rifle: little crack, a soft "pfft" of air and a prominent bolt clack.
  rifleB:{seconds:.44,seed:2606,drive:1.15,width:.45,
    mech:{modes:[m(2600,15,.55),m(4100,10,.35),m(1500,26,.32)],level:.62},
    crack:{lo:3200,hi:12000,decay:.009,level:.38},body:{freq:1050,q:.75,decay:.045,level:1},
    punch:{f0:125,f1:60,glide:.016,decay:.04,level:.42},tail:{decay:.12,level:.18,cutoff:2100},
    // Enemy Phantom: a tight, higher "ptk" with the bolt clack still audible.
    third:{crackHi:.7,crackLevel:.5,lowpass:9000,mech:.42,tail:.9,slap:{freq:1350,q:1.6,decay:.022,level:.7}}},
  // Heavy revolver: big blast, longer punch and a ringing frame.
  sheriff:{seconds:1.15,seed:101,drive:1.6,width:.6,
    mech:{modes:[m(1900,26,.6),m(3150,15,.4)],level:.32},
    crack:{lo:1500,hi:10500,decay:.026,level:1},body:{freq:520,q:.55,decay:.12,level:1},
    punch:{f0:160,f1:48,glide:.026,decay:.09,level:.68},
    ring:{modes:[m(1150,150,.12),m(2330,110,.08),m(3470,80,.05)],level:.2},tail:{decay:.42,level:.36,cutoff:3200},
    third:{crackHi:.75,crackLevel:.85,lowpass:9500,mech:0,tail:1.3,slap:{freq:520,q:.9,decay:.06,level:.5}}},
  // Bolt-action sniper: massive low boom and a long rolling tail.
  operator:{seconds:1.8,seed:9017,drive:1.6,width:.65,
    mech:{modes:[m(1700,30,.5),m(2850,20,.35)],level:.26},
    crack:{lo:1200,hi:9000,decay:.034,level:1},body:{freq:480,q:.5,decay:.2,level:1.15},
    punch:{f0:115,f1:36,glide:.04,decay:.15,level:.76},tail:{decay:.7,level:.45,cutoff:2400},
    // Enemy Operator: a supersonic crack, a deep boom with a long roll and the
    // bolt cycling afterwards, so a sniper is recognisable on its own.
    third:{crackHi:1,crackLevel:1.2,lowpass:12000,mech:0,tail:1.5,slap:{freq:210,q:.8,decay:.12,level:.9},bolt:[.62,.86]}},
  // 13.01 arsenal. Each recipe is an original design built from weapon type:
  // sidearms are short and bright, silenced weapons trade crack for air and
  // mechanism, shotguns add a wide low boom, snipers a long rolling tail.
  classic:{seconds:.5,seed:3101,drive:1.25,width:.45,mech:{modes:[m(2800,12,.5),m(4300,8,.3)],level:.34},
    crack:{lo:2200,hi:11000,decay:.014,level:.9},body:{freq:880,q:.6,decay:.05,level:.85},punch:{f0:170,f1:70,glide:.014,decay:.035,level:.42},tail:{decay:.18,level:.24,cutoff:3000}},
  shorty:{seconds:.85,seed:3121,drive:1.7,width:.7,mech:{modes:[m(1500,30,.5),m(2400,20,.35)],level:.3},
    crack:{lo:900,hi:7500,decay:.03,level:.95},body:{freq:360,q:.45,decay:.11,level:1.1},punch:{f0:120,f1:40,glide:.03,decay:.1,level:.78},tail:{decay:.36,level:.38,cutoff:2200}},
  frenzy:{seconds:.36,seed:3141,drive:1.2,width:.4,mech:{modes:[m(3100,10,.45),m(4700,7,.3)],level:.36},
    crack:{lo:2600,hi:11500,decay:.011,level:.85},body:{freq:960,q:.65,decay:.04,level:.8},punch:{f0:180,f1:80,glide:.012,decay:.03,level:.36},tail:{decay:.14,level:.2,cutoff:3200}},
  ghost:{seconds:.32,seed:3161,drive:1.05,width:.35,mech:{modes:[m(3300,12,.6),m(5000,8,.4),m(1800,20,.3)],level:.66},
    crack:{lo:3800,hi:12000,decay:.007,level:.3},body:{freq:1250,q:.8,decay:.035,level:.9},punch:{f0:150,f1:80,glide:.012,decay:.028,level:.28},tail:{decay:.09,level:.14,cutoff:2000}},
  bandit:{seconds:.72,seed:3181,drive:1.45,width:.5,mech:{modes:[m(2100,20,.5),m(3400,13,.35)],level:.3},
    crack:{lo:1800,hi:10500,decay:.02,level:1},body:{freq:640,q:.55,decay:.08,level:.95},punch:{f0:165,f1:58,glide:.02,decay:.06,level:.55},tail:{decay:.28,level:.3,cutoff:3000}},
  stinger:{seconds:.3,seed:3201,drive:1.2,width:.4,mech:{modes:[m(3400,9,.45),m(5200,6,.3)],level:.38},
    crack:{lo:2800,hi:12000,decay:.01,level:.82},body:{freq:1100,q:.7,decay:.035,level:.78},punch:{f0:190,f1:90,glide:.01,decay:.025,level:.32},tail:{decay:.12,level:.18,cutoff:3300}},
  spectre:{seconds:.3,seed:3221,drive:1.05,width:.38,mech:{modes:[m(3000,11,.6),m(4600,8,.38),m(1700,18,.3)],level:.64},
    crack:{lo:3600,hi:12000,decay:.007,level:.32},body:{freq:1180,q:.8,decay:.034,level:.9},punch:{f0:140,f1:75,glide:.012,decay:.028,level:.3},tail:{decay:.1,level:.15,cutoff:2000}},
  bucky:{seconds:1.1,seed:3241,drive:1.75,width:.72,mech:{modes:[m(1300,40,.55),m(2100,28,.4),m(900,60,.3)],level:.34},
    crack:{lo:800,hi:7000,decay:.034,level:.95},body:{freq:330,q:.45,decay:.13,level:1.15},punch:{f0:110,f1:36,glide:.034,decay:.12,level:.82},tail:{decay:.45,level:.4,cutoff:2100}},
  judge:{seconds:.8,seed:3261,drive:1.7,width:.68,mech:{modes:[m(1600,26,.5),m(2600,18,.35)],level:.3},
    crack:{lo:950,hi:7600,decay:.028,level:.95},body:{freq:380,q:.45,decay:.1,level:1.1},punch:{f0:125,f1:42,glide:.028,decay:.09,level:.74},tail:{decay:.32,level:.35,cutoff:2300}},
  bulldog:{seconds:.55,seed:3281,drive:1.35,width:.5,mech:{modes:[m(2400,16,.5),m(3800,11,.33)],level:.32},
    crack:{lo:1900,hi:10000,decay:.017,level:.95},body:{freq:780,q:.55,decay:.065,level:.95},punch:{f0:155,f1:60,glide:.018,decay:.05,level:.55},tail:{decay:.2,level:.28,cutoff:2900}},
  guardian:{seconds:.85,seed:3301,drive:1.5,width:.58,mech:{modes:[m(2000,22,.5),m(3300,15,.35)],level:.3},
    crack:{lo:1500,hi:11000,decay:.024,level:1},body:{freq:600,q:.5,decay:.1,level:1},punch:{f0:150,f1:50,glide:.024,decay:.075,level:.64},tail:{decay:.36,level:.34,cutoff:3100}},
  warden:{seconds:.75,seed:3321,drive:1.5,width:.56,mech:{modes:[m(2150,20,.5),m(3500,14,.34)],level:.3},
    crack:{lo:1600,hi:10500,decay:.022,level:1},body:{freq:640,q:.52,decay:.09,level:1},punch:{f0:145,f1:50,glide:.022,decay:.07,level:.66},tail:{decay:.3,level:.32,cutoff:3000}},
  marshal:{seconds:1.25,seed:3341,drive:1.5,width:.6,mech:{modes:[m(1800,28,.5),m(3000,18,.35)],level:.3},
    crack:{lo:1400,hi:10000,decay:.028,level:1},body:{freq:540,q:.5,decay:.13,level:1.05},punch:{f0:130,f1:42,glide:.03,decay:.1,level:.68},tail:{decay:.5,level:.4,cutoff:2700}},
  outlaw:{seconds:1.6,seed:3361,drive:1.65,width:.68,mech:{modes:[m(1500,34,.52),m(2500,22,.36),m(4100,12,.22)],level:.3},
    crack:{lo:1100,hi:9000,decay:.034,level:1},body:{freq:430,q:.48,decay:.18,level:1.12},punch:{f0:112,f1:34,glide:.04,decay:.14,level:.8},tail:{decay:.62,level:.46,cutoff:2400}},
  ares:{seconds:.42,seed:3381,drive:1.4,width:.55,mech:{modes:[m(2100,14,.5),m(3200,10,.36),m(1200,24,.25)],level:.36},
    crack:{lo:1700,hi:9500,decay:.014,level:.9},body:{freq:700,q:.55,decay:.055,level:1},punch:{f0:150,f1:62,glide:.016,decay:.045,level:.58},tail:{decay:.18,level:.28,cutoff:2700}},
  odin:{seconds:.4,seed:3401,drive:1.5,width:.58,mech:{modes:[m(1900,14,.5),m(2900,10,.36),m(1100,26,.28)],level:.36},
    crack:{lo:1500,hi:9000,decay:.014,level:.95},body:{freq:620,q:.5,decay:.055,level:1.05},punch:{f0:140,f1:52,glide:.016,decay:.048,level:.64},tail:{decay:.18,level:.3,cutoff:2600}},
};

/** One gunshot. First person: stereo, with the mechanism up close. Third
 * person (other shooters): mono for the 3D panner, no mechanism, darker. */
/** Loudness of variant 0 per unit level, by weapon, rate and perspective. */
const SHOT_REFERENCE=new Map<string,number>();
const SHOT_WINDOW=.25;
export function synthesizeShot(weapon:GunId,rate:number,variant=0,perspective:Perspective='first'):Pcm[]{
  const {channels,level}=renderShot(weapon,rate,variant,perspective),key=`${weapon}:${rate}:${perspective}`;
  if(variant===0){SHOT_REFERENCE.set(key,windowRms(channels,rate,SHOT_WINDOW)/level);return channels;}
  if(!SHOT_REFERENCE.has(key))synthesizeShot(weapon,rate,0,perspective);
  // Keep only the designed ±0.7 dB level jitter between round-robin variants.
  return matchLoudness(channels,rate,SHOT_WINDOW,SHOT_REFERENCE.get(key)!*level,.96);
}
function renderShot(weapon:GunId,rate:number,variant:number,perspective:Perspective):{channels:Pcm[];level:number}{
  const r=GUN_RECIPES[weapon],rng=new Rng(r.seed+variant*7919+(perspective==='third'?31:0)),length=samplesFor(r.seconds,rate);
  const pitch=1+rng.range(-.025,.025),level=1+rng.range(-.08,.08),mechDelay=rng.range(0,.0015);
  // Common layers (identical in both ears): the transient must stay centred.
  const common=new Float32Array(length);
  // Every layer is normalised to unit peak first, so the recipe levels are
  // true relative levels regardless of how much filtering removed.
  const third=perspective==='third'?thirdOf(r):null;
  if(!third||third.mech>0)mixInto(common,unit(modal(samplesFor(.06,rate),rate,r.mech.modes,rng,.0002,pitch)),third?third.mech:r.mech.level,mechDelay,rate);
  const crack=band(noise(samplesFor(r.crack.decay*6,rate),rng),rate,r.crack.lo*pitch,Math.min(rate*.45,r.crack.hi*(third?third.crackHi:1)));
  for(let i=0;i<crack.length;i++)crack[i]*=envelope(i/rate,.0002,r.crack.decay);
  mixInto(common,unit(crack),r.crack.level*(third?third.crackLevel:1),.0015,rate);
  if(third){
    const slap=biquad(noise(samplesFor(third.slap.decay*6,rate),rng),rate,'bandpass',third.slap.freq*pitch,third.slap.q);
    for(let i=0;i<slap.length;i++)slap[i]*=envelope(i/rate,.0006,third.slap.decay);
    mixInto(common,unit(slap),third.slap.level,.002,rate);
    for(const at of third.bolt??[])if(at<r.seconds-.08)mixInto(common,unit(modal(samplesFor(.07,rate),rate,r.mech.modes,rng,.0003,pitch*.92)),.16,at,rate);
  }
  const own=third?null:SHOT_FEEL[weapon];
  const thump=biquad(noise(length,rng),rate,'lowpass',180,.9);for(let i=0;i<length;i++)thump[i]*=envelope(i/rate,.001,r.punch.decay*.6);
  if(!own)mixInto(common,glideTone(length,rate,r.punch.f0*pitch,r.punch.f1*pitch,r.punch.glide,r.punch.decay),r.punch.level,.0015,rate);
  mixInto(common,unit(thump),r.punch.level*.5,.0015,rate);
  if(r.ring)mixInto(common,unit(modal(length,rate,r.ring.modes,rng,.001,pitch)),r.ring.level,.002,rate);
  // Body and tail are decorrelated per ear for width.
  const channels=perspective==='first'?2:1,out:Pcm[]=[],shared=new Float32Array(length);
  for(let c=0;c<channels;c++){
    const ear=new Rng(r.seed*13+variant*101+c*7),side=new Float32Array(length);
    const body=biquad(noise(length,ear),rate,'bandpass',r.body.freq*pitch,r.body.q);for(let i=0;i<length;i++)body[i]*=envelope(i/rate,.0015,r.body.decay);
    biquad(body,rate,'peaking',r.body.freq*2.1*pitch,1,4);biquad(body,rate,'lowpass',5200,.7);
    mixInto(side,unit(body),r.body.level,.0015,rate);
    const tail=noise(length,ear);for(let i=0;i<length;i++)tail[i]*=envelope(i/rate,.012,r.tail.decay);
    band(tail,rate,120,r.tail.cutoff,1);sweepLowpass(tail,rate,t=>r.tail.cutoff*Math.exp(-t*3)+220);sweepLowpass(tail,rate,t=>r.tail.cutoff*Math.exp(-t*3)+220);
    mixInto(side,unit(tail),r.tail.level*(third?third.tail:1),.004,rate);
    // Each ear gets its own body/tail noise; `width` sets how much of it is
    // ear-specific versus shared, so the transient and punch stay centred.
    const ch=new Float32Array(length),wide=channels===2?r.width:0;
    for(let i=0;i<length;i++)ch[i]=common[i]+side[i]*(1-wide)+side[i]*wide;
    if(c===0)shared.set(side);else for(let i=0;i<length;i++)ch[i]=common[i]+shared[i]*(1-wide)+side[i]*wide;
    if(third)biquad(ch,rate,'lowpass',Math.min(rate*.45,third.lowpass),.7);
    biquad(ch,rate,'highpass',own?own.low*.6:28,.7);
    out.push(ch);
  }
  if(own){const soft=SUPPRESSED.includes(weapon),h=heft(r),rng1=new Rng(r.seed*31+variant*977);
    // The burst follows the gun's own body length, so automatic fire stays clear between shots.
    const blast=noise(length,rng1);biquad(blast,rate,'bandpass',(350-100*h)*pitch,.6);biquad(blast,rate,'lowpass',900,.7);
    const decay=Math.min(.1,.022+r.body.decay*.5);for(let i=0;i<length;i++)blast[i]*=envelope(i/rate,.0012,decay);
    // One tone carries both the drop and the weight: two tones a few Hz apart cancel each other.
    const spring=glideTone(length,rate,own.low*(3.7+.8*h)*pitch,own.low*pitch,.009+.005*h,Math.max(.042,r.punch.decay*.95),.0008);
    const front=band(noise(samplesFor(.03,rate),rng1),rate,700,6500,1);
    for(let i=0;i<front.length;i++)front[i]*=envelope(i/rate,.0004,.0035);
    unit(blast);unit(front);
    const beat=own.bolt?boltBeat(rate,rng1,r,pitch,soft):null;
    // Ear-identical, so the blow stays centred while the recipe's body and tail keep the width.
    for(const ch of out){mixInto(ch,blast,soft?.6:.7+.2*h,.0012,rate);mixInto(ch,spring,soft?.78:1.08-.48*h,.0012,rate);
      // A cut where a shot turns harsh and the edge given back above it, then saturation glues the layers
      // and evens the peaks out: density instead of spikes.
      biquad(ch,rate,'peaking',2700,.8,-6);biquad(ch,rate,'highshelf',4900,.7,soft?8.5:7.5-2.5*h);
      mixInto(ch,front,soft?.15:.2+.2*h,.0012,rate);saturate(ch,r.drive*1.1);
      for(let i=0;i<length;i++){const t=i/rate-own.hold;if(t>0)ch[i]*=own.rest+(1-own.rest)*Math.exp(-t/.016);}
      // The top closes with the body, which leaves room for the bolt's second beat.
      const shut=ch.slice();sweepLowpass(shut,rate,t=>1500+16000*Math.exp(-Math.max(0,t-own.hold*.6)/.012));
      for(let i=0;i<length;i++)ch[i]=shut[i]*.7+ch[i]*.3;
      if(beat)mixInto(ch,beat,.42+.16*h,own.bolt,rate);}
  }else for(const ch of out)saturate(ch,r.drive);
  for(const ch of out)fadeEdges(ch,rate,.0002,.04);
  // Manual actions are worked after every shot (Bucky pump, Marshal bolt), in
  // step with the viewmodel's cycle (config/draw.ts).
  const cue=perspective==='first'?cycleCue(weapon):null;
  if(cue){const work=CYCLE_FOLEY(rate,weapon,cue,length/rate);for(const ch of out)mixInto(ch,work,.3,0,rate);}
  normalize(out,.89*level);
  return {channels:out,level};
}

/** The action closing behind the shot: the gun's own mechanism an octave down, short and dry. */
function boltBeat(rate:number,rng:Rng,r:GunRecipe,pitch:number,soft:boolean):Pcm{
  const out=modal(samplesFor(.05,rate),rate,r.mech.modes.map(x=>m(x.freq*.5,Math.min(14,x.decay*700),x.amp)),rng,.0004,pitch);
  const tick=band(noise(samplesFor(.02,rate),rng),rate,900,soft?5200:4200);for(let i=0;i<tick.length;i++)tick[i]*=envelope(i/rate,.0004,.004);
  mixInto(unit(out),unit(tick),.55,0,rate);return unit(out);
}

/* ---------- handling foley ---------- */
const click=(rate:number,rng:Rng,freqs:readonly number[],decayMs=10,level=1)=>{
  const out=modal(samplesFor(decayMs/1000*6,rate),rate,freqs.map((f,i)=>m(f*rng.range(.97,1.03),decayMs*(1-i*.15),1/(i+1))),rng,.0002);
  const tick=band(noise(samplesFor(.006,rate),rng),rate,2500,9000);for(let i=0;i<tick.length;i++)tick[i]*=envelope(i/rate,.0001,.0012);
  mixInto(out,unit(tick),.45,0,rate);return scale(unit(out),level*.7);
};
/** Metal-on-polymer seat: magazine in, cylinder closed, bolt locked. */
const clack=(rate:number,rng:Rng,low:number,level=1)=>{
  const out=modal(samplesFor(.12,rate),rate,[m(low,28,.9),m(low*2.37,18,.55),m(low*4.1,12,.35),m(low*6.8,7,.2)],rng,.0003);
  const knock=biquad(noise(out.length,rng),rate,'bandpass',low*1.6,1.1);for(let i=0;i<knock.length;i++)knock[i]*=envelope(i/rate,.0003,.012);
  mixInto(out,unit(knock),.9,0,rate);return scale(unit(out),level);
};
/** Friction: magazine or slide travelling against metal. */
const slide=(rate:number,rng:Rng,seconds:number,from:number,to:number,level=1)=>{
  const out=band(noise(samplesFor(seconds,rate),rng),rate,350,3800);
  sweepLowpass(out,rate,t=>from+(to-from)*Math.min(1,t/seconds));
  biquad(out,rate,'peaking',(from+to)/4,1.2,5);
  for(let i=0;i<out.length;i++){const x=i/out.length;out[i]*=Math.sin(Math.PI*x)**1.5*(1+.35*Math.sin(i/rate*2*Math.PI*38));}
  return scale(unit(out),level*.55);
};
/** Cloth and grip movement under every equip and reload. */
const cloth=(rate:number,rng:Rng,seconds:number,level=1)=>{
  const out=band(noise(samplesFor(seconds,rate),rng),rate,200,2400);
  for(let i=0;i<out.length;i++){const x=i/out.length;out[i]*=Math.sin(Math.PI*x)**2;}
  return scale(unit(out),level*.4);
};

type Cue=readonly [time:number,make:(rate:number,rng:Rng)=>Pcm,gain:number];
function foley(rate:number,seconds:number,seed:number,cues:readonly Cue[],peak=.72){
  const out=new Float32Array(samplesFor(seconds,rate)),rng=new Rng(seed);
  for(const [time,make,gain] of cues)mixInto(out,make(rate,rng),gain,time,rate);
  biquad(out,rate,'highpass',70);fadeEdges(out,rate,.0005,.02);
  return normalize([out],peak)[0];
}

const RIFLE_RELOAD=(rate:number,seed:number,seconds:number,low:number):Pcm=>foley(rate,seconds,seed,([
  [.02,(r,g)=>cloth(r,g,.3,.5),1],
  [.4,(r,g)=>click(r,g,[3100,5200,7400],7),.55],         // magazine release
  [.46,(r,g)=>slide(r,g,.16,5000,1500),.45],             // magazine out
  [.56,(r,g)=>clack(r,g,low*1.4,.35),.5],                // empty magazine knocks free
  [1.25,(r,g)=>slide(r,g,.14,1800,5200),.4],             // new magazine slides in
  [1.4,(r,g)=>clack(r,g,low,1),1],                       // and seats
  [1.95,(r,g)=>slide(r,g,.1,2500,6000),.5],              // charging handle back
  [2.06,(r,g)=>click(r,g,[2400,3900,6100],12),.6],
  [2.12,(r,g)=>clack(r,g,low*1.8,.9),.85],               // released forward
] as Cue[]).map(([t,f,g])=>[Math.min(t as number,seconds-.15),f,g] as Cue));

const SIDEARM_RELOAD=(rate:number,seconds:number):Pcm=>foley(rate,seconds,515,[
  [.02,(r,g)=>cloth(r,g,.25,.45),1],
  [.12,(r,g)=>click(r,g,[2700,4400],9),.6],              // cylinder release
  [.2,(r,g)=>slide(r,g,.12,3000,1200),.4],               // cylinder swings out
  ...[0,1,2,3,4,5].map(k=>[.55+k*.035,(r:number,g:Rng)=>click(r,g,[4200+k*130,6900+k*90],22,.6),.5] as Cue), // spent cases
  [1.25,(r,g)=>slide(r,g,.1,1500,4500),.35],             // fresh rounds in
  [1.4,(r,g)=>clack(r,g,520,.6),.6],
  [1.9,(r,g)=>clack(r,g,640,1),1],                       // cylinder snaps shut
  [1.96,(r,g)=>click(r,g,[3300,5600],8),.5],
]);

const BOLT_CYCLE=(rate:number,seconds:number,seed:number):Pcm=>foley(rate,seconds,seed,([
  [.2,(r,g)=>click(r,g,[1900,3300,5100],16),.8],         // bolt handle lifts
  [.28,(r,g)=>slide(r,g,.17,2200,5200),.6],              // pulled back
  [.48,(r,g)=>clack(r,g,560,.55),.55],                   // case ejected, bolt stops
  [.95,(r,g)=>slide(r,g,.15,5200,2200),.55],             // pushed forward
  [1.12,(r,g)=>clack(r,g,480,1),1],                      // locked down
] as Cue[]).map(([t,f,g])=>[Math.min((t as number)*seconds/1.5,seconds-.12),f,g] as Cue));

/** Weapon swap: cloth, the grip settling into the hands, then the action is
 * worked once at the moment the viewmodel works it (config/draw.ts). */
const EQUIP=(rate:number,weapon:GunId):Pcm=>{
  const E=ALL_WEAPONS[weapon].equipTime,style=drawStyle(weapon),R=RACK_AT[style]*E,low=weapon==='sheriff'?700:weapon==='operator'?430:LOW[weapon]??520;
  const cues:Cue[]=[[0,(r,g)=>cloth(r,g,Math.min(.5,E*.5),.7),1],[RAISE_END[style]*E,(r,g)=>clack(r,g,low*.62,.4),.35]];
  switch(style){
    case 'pistol':cues.push([R-.09*E,(r,g)=>slide(r,g,.07,2600,6200),.5],[R,(r,g)=>clack(r,g,low*1.5,1),.9],[R+.012,(r,g)=>click(r,g,[3600,5900],7),.45]);break;
    case 'revolver':for(let k=0;k<6;k++)cues.push([RAISE_END[style]*E+.05+k*.045,(r,g)=>click(r,g,[4200+k*90,6800],12,.6),.45]);cues.push([R+.05*E,(r,g)=>clack(r,g,low,.7),.6]);break;
    case 'pump':cues.push([R-.12*E,(r,g)=>slide(r,g,.09,1400,4200),.6],[R-.03*E,(r,g)=>clack(r,g,low*.9,.8),.75],[R-.01*E,(r,g)=>slide(r,g,.07,4200,1600),.5],[R+.05*E,(r,g)=>clack(r,g,low*1.1,1),1]);
      break;
    case 'bolt':cues.push([R-.14*E,(r,g)=>click(r,g,[1900,3300,5100],16),.7],[R-.12*E,(r,g)=>slide(r,g,.12,2200,5200),.55],[R-.01*E,(r,g)=>clack(r,g,560,.55),.5],[R+.02*E,(r,g)=>slide(r,g,.1,5200,
      2200),.5],[R+.11*E,(r,g)=>clack(r,g,480,1),1]);break;
    case 'break':cues.push([R-.02,(r,g)=>click(r,g,[2200,3700],14),.5],[R,(r,g)=>clack(r,g,low*.8,1),1]);break;
    default:{const h=style==='heavy';cues.push([R-.1*E,(r,g)=>slide(r,g,.1,2500,6000),.5],[R-.035*E,(r,g)=>click(r,g,[2400,3900,6100],12),.6],[R,(r,g)=>clack(r,g,low*(h?1.2:1.8),.9),.85]);
      if(h)cues.push([R+.07*E,(r,g)=>clack(r,g,low*.7,.7),.6]);}
  }
  const seconds=Math.max(...cues.map(c=>c[0]))+.2;
  return foley(rate,seconds,weapon.length*977+E*100,cues,.6);
};

/** Size of the mechanism, as the fundamental of its seating "clack". */
const LOW:Partial<Record<GunId,number>>={classic:640,shorty:430,frenzy:660,ghost:620,bandit:560,stinger:600,spectre:560,bucky:420,judge:440,bulldog:500,guardian:480,warden:470,marshal:470,outlaw:400,
  ares:400,odin:360};

/** Pump or bolt worked after a shot: [back, forward] cue times. */
const CYCLE_FOLEY=(rate:number,weapon:GunId,[back,forward]:readonly [number,number],seconds:number):Pcm=>weapon==='bucky'
  ?foley(rate,seconds,4111,[[back,(r,g)=>slide(r,g,.1,1400,4200),.6],[back+.1,(r,g)=>clack(r,g,380,.8),.8],[forward-.05,(r,g)=>slide(r,g,.08,4200,1600),.5],[forward+.04,(r,g)=>clack(r,g,460,1),1]],.7)
  :foley(rate,seconds,4133,[[back-.03,(r,g)=>click(r,g,[1900,3300,5100],14),.7],[back,(r,g)=>slide(r,g,.1,2200,5200),.55],[back+.11,(r,g)=>clack(r,g,560,.55),.5],[forward-.02,(r,g)=>slide(r,g,.08,
    5200,2200),.5],[forward+.08,(r,g)=>clack(r,g,480,1),1]],.7);

/** Reload foley built from the weapon's mechanism, as long as its reload. */
function reloadFor(weapon:GunId,rate:number,rounds:number):Pcm{
  const p=ALL_WEAPONS[weapon],T=p.reloadTime,low=LOW[weapon]??520,style=drawStyle(weapon);
  const at=(x:number)=>x*T;
  if(style==='pistol')return foley(rate,T,weapon.length*311+3,[
    [.02,(r,g)=>cloth(r,g,.22,.45),1],
    [at(.16),(r,g)=>click(r,g,[3200,5400],8),.55],                 // magazine release
    [at(.2),(r,g)=>slide(r,g,.1,4800,1500),.4],                    // magazine drops
    [at(.55),(r,g)=>slide(r,g,.09,1800,5200),.4],                  // fresh magazine in
    [at(.64),(r,g)=>clack(r,g,low,1),1],                           // seated
    [at(.84),(r,g)=>clack(r,g,low*1.5,.9),.8],                     // slide released forward
    [at(.84)+.012,(r,g)=>click(r,g,[3600,5900],7),.4],
  ]);
  if(style==='break'){
    const n=Math.max(1,Math.min(2,rounds));
    const cues:Cue[]=[[.02,(r,g)=>cloth(r,g,.25,.45),1],[at(.08),(r,g)=>click(r,g,[2200,3700],14),.55],[at(.12),(r,g)=>slide(r,g,.12,1800,800),.45],
      [at(.24),(r,g)=>clack(r,g,1400,.5),.45],[at(.27),(r,g)=>clack(r,g,1250,.5),.4]];  // hinge open, spent cases out
    for(let k=0;k<n;k++)cues.push([at(.42+k*.2),(r,g)=>slide(r,g,.08,1500,3800),.45],[at(.48+k*.2),(r,g)=>clack(r,g,low*1.3,.6),.55]);
    cues.push([at(.88),(r,g)=>clack(r,g,low*.8,1),1],[at(.88)+.015,(r,g)=>click(r,g,[2600,4300],9),.45]);
    return foley(rate,T,weapon.length*313+n,cues);
  }
  if(p.reloadPerRound){
    const n=Math.max(1,Math.min(p.magazine,rounds)),per=p.reloadPerRound,seconds=n*per+.15,bolt=weapon==='marshal';
    const cues:Cue[]=[[.02,(r,g)=>cloth(r,g,.2,.4),1]];
    if(bolt)cues.push([.04,(r,g)=>click(r,g,[1900,3300,5100],16),.6],[.08,(r,g)=>slide(r,g,.1,2200,5200),.5]);
    for(let k=0;k<n;k++){const t=k*per;cues.push([t+per*.45,(r,g)=>slide(r,g,.08,1600,4400),.4],[t+per*.7,(r,g)=>clack(r,g,bolt?low*1.4:low*1.2,.7),.7],[t+per*.72,(r,g)=>click(r,g,[3900,6100],6,.6),
      .35]);}
    if(bolt)cues.push([n*per-.1,(r,g)=>slide(r,g,.08,5200,2200),.45],[n*per-.02,(r,g)=>clack(r,g,480,1),1]);
    return foley(rate,seconds,weapon.length*317+n,cues);
  }
  if(p.magazine>=100){
    // Belt feed: cover up, box out, new box, belt laid over the tray, cover slammed, handle racked.
    const links=Array.from({length:7},(_,k)=>[at(.52)+k*.028,(r:number,g:Rng)=>click(r,g,[3800+k*60,6200],9,.5),.3] as Cue);
    return foley(rate,T,7319,[[.02,(r,g)=>cloth(r,g,.4,.5),1],[at(.08),(r,g)=>click(r,g,[2000,3400],12),.6],[at(.1),(r,g)=>clack(r,g,820,.6),.55],
      [at(.2),(r,g)=>slide(r,g,.2,4200,1200),.45],[at(.3),(r,g)=>clack(r,g,300,.6),.5],[at(.4),(r,g)=>slide(r,g,.18,1200,4200),.45],[at(.47),(r,g)=>clack(r,g,low,1),.9],
      ...links,[at(.72),(r,g)=>clack(r,g,700,1),1],[at(.88),(r,g)=>slide(r,g,.1,2500,6000),.5],[at(.93),(r,g)=>clack(r,g,low*1.4,.9),.85]]);
  }
  // Magazine-fed long guns: the rifle cue sheet scaled to this reload time.
  const scaleT=T/2.5;
  return foley(rate,T,weapon.length*311+7,([
    [.02,(r,g)=>cloth(r,g,.3,.5),1],
    [.4,(r,g)=>click(r,g,[3100,5200,7400],7),.55],
    [.46,(r,g)=>slide(r,g,.16,5000,1500),.45],
    [.56,(r,g)=>clack(r,g,low*1.4,.35),.5],
    [1.25,(r,g)=>slide(r,g,.14,1800,5200),.4],
    [1.4,(r,g)=>clack(r,g,low,1),1],
    [1.95,(r,g)=>slide(r,g,.1,2500,6000),.5],
    [2.06,(r,g)=>click(r,g,[2400,3900,6100],12),.6],
    [2.12,(r,g)=>clack(r,g,low*1.8,.9),.85],
  ] as Cue[]).map(([t,f,g])=>[Math.min(t*scaleT,T-.15),f,g] as Cue));
}

/** Scope in/out: a short lens "fwip" and a detent click. */
const SCOPE=(rate:number):Pcm=>foley(rate,.18,733,[
  [0,(r,g)=>{const o=band(noise(samplesFor(.07,r),g),r,1200,5500);for(let i=0;i<o.length;i++)o[i]*=Math.sin(Math.PI*i/o.length)**2;return scale(o,1.4);},.8],
  [.05,(r,g)=>click(r,g,[2800,4700],7),.7],
],.5);

/** Mono reference signal for every weapon/action (tests, the Unreal export
 * and the custom-asset fallback); the runtime plays the stereo/variant forms. */
export function synthesize(weapon:GunId,action:AudioAction,rate:number):Pcm{
  return toMono(synthesizeAction(weapon,action,rate));
}
export function synthesizeAction(weapon:GunId,action:AudioAction,rate:number,variant=0,rounds=0):Pcm[]{
  switch(action){
    case 'fire':return synthesizeShot(weapon,rate,variant,'first');
    case 'reload':return [weapon==='sheriff'?SIDEARM_RELOAD(rate,2.25):weapon==='rifleA'||weapon==='rifleB'||weapon==='operator'?RIFLE_RELOAD(rate,weapon.length*311+7,weapon==='operator'?3.7:2.5,
      weapon==='rifleB'?470:weapon==='operator'?400:520):reloadFor(weapon,rate,rounds||ALL_WEAPONS[weapon].magazine)];
    case 'bolt':return [BOLT_CYCLE(rate,1.5,weapon.length*53)];
    case 'equip':return [EQUIP(rate,weapon)];
    case 'scope':return [SCOPE(rate)];
    case 'elimination':return [synthesizeFeedback('headshot',rate)];
  }
}

/* ---------- hit and kill feedback ---------- */
/** 12.53 adds incoming-fire cues: a bullet passing close by (whiz) and damage taken (hurt). */
export type FeedbackSound='headshot'|'body'|'kill'|'whiz'|'hurt'|'lowammo'|'shieldbreak';
/** Headshot: a bright, short metallic "dink" readable over gunfire.
 * Body hit: a dull, muffled thwack. Kill: a clean two-note confirm. */
export function synthesizeFeedback(kind:FeedbackSound,rate:number,step=0):Pcm{
  const rng=new Rng(kind==='headshot'?4410:kind==='body'?2205:kind==='whiz'?6150:kind==='hurt'?3170+step:kind==='lowammo'?5120:kind==='shieldbreak'?7340:8820);
  if(kind==='headshot'){
    const out=modal(samplesFor(.2,rate),rate,[m(2960,55,1),m(3075,48,.45),m(4410,38,.62),m(6230,26,.4),m(8120,16,.22)],rng,.0002);
    const tick=band(noise(samplesFor(.01,rate),rng),rate,3000,12000);for(let i=0;i<tick.length;i++)tick[i]*=envelope(i/rate,.0001,.0015);
    mixInto(out,tick,1.2,0,rate);
    const thud=glideTone(samplesFor(.08,rate),rate,260,140,.02,.025);mixInto(out,thud,.35,0,rate);
    fadeEdges(out,rate,.0002,.02);return normalize([out],.7)[0];
  }
  if(kind==='body'){
    const out=biquad(noise(samplesFor(.12,rate),rng),rate,'bandpass',900,.9);for(let i=0;i<out.length;i++)out[i]*=envelope(i/rate,.0008,.018);
    scale(out,3);mixInto(out,glideTone(out.length,rate,190,95,.02,.035),.9,0,rate);
    biquad(out,rate,'lowpass',3200,.7);fadeEdges(out,rate,.0003,.02);return normalize([out],.55)[0];
  }
  if(kind==='whiz'){
    // A round passing close by: the supersonic snap (a short N-wave) and the
    // air of its flight, whose band falls as it goes past.
    const out=new Float32Array(samplesFor(.2,rate));
    for(let i=0,n=samplesFor(.0007,rate);i<n;i++)out[i]=1-2*i/n;
    const snap=band(noise(samplesFor(.03,rate),rng),rate,2400,9000);for(let i=0;i<snap.length;i++)snap[i]*=envelope(i/rate,.0001,.006);
    mixInto(out,unit(snap),.75,0,rate);
    const air=noise(out.length,rng);for(let i=0;i<air.length;i++)air[i]*=envelope(i/rate,.004,.05);
    band(air,rate,600,4200,1);sweepLowpass(air,rate,t=>3200*Math.exp(-t*14)+700);
    mixInto(out,unit(air),.45,.002,rate);
    fadeEdges(out,rate,.0001,.03);return normalize([out],.62)[0];
  }
  if(kind==='lowammo'){
    // Low magazine: a dry metallic tick from the action, mixed after the shot.
    const out=modal(samplesFor(.06,rate),rate,[m(3150,22,1),m(5120,14,.55),m(7400,9,.3)],rng,.0001);
    fadeEdges(out,rate,.0001,.01);return normalize([out],.42)[0];
  }
  if(kind==='hurt'){
    // Damage taken: a dull body hit; a head hit adds a hard metallic tick.
    const out=glideTone(samplesFor(.22,rate),rate,150,58,.03,.07);
    const thud=biquad(noise(out.length,rng),rate,'lowpass',420,.8);for(let i=0;i<thud.length;i++)thud[i]*=envelope(i/rate,.0008,.035);
    mixInto(out,unit(thud),.8,0,rate);
    const tick=band(noise(samplesFor(.02,rate),rng),rate,1400,4200);for(let i=0;i<tick.length;i++)tick[i]*=envelope(i/rate,.0002,.004);
    mixInto(out,unit(tick),.35,0,rate);
    if(step===1)mixInto(out,modal(samplesFor(.16,rate),rate,[m(2380,60,1),m(3960,40,.5),m(5710,24,.3)],rng,.0002),.5,0,rate);
    // 12.56: a hit the shield absorbed: a hollow plate knock over the thud.
    if(step===2)mixInto(out,modal(samplesFor(.12,rate),rate,[m(820,45,1),m(1730,30,.55),m(2950,18,.3)],rng,.0002),.45,0,rate);
    biquad(out,rate,'highpass',40,.7);fadeEdges(out,rate,.0003,.03);return normalize([out],.6)[0];
  }
  if(kind==='shieldbreak'){
    // 12.56 shield broken: a brittle crack, glassy fragments and a falling sweep.
    const out=new Float32Array(samplesFor(.42,rate));
    const crackle=band(noise(samplesFor(.05,rate),rng),rate,1800,9500);for(let i=0;i<crackle.length;i++)crackle[i]*=envelope(i/rate,.0001,.009);
    mixInto(out,unit(crackle),1,0,rate);
    for(const [at,f] of [[.006,3520],[.03,4180],[.058,2790],[.09,4960]] as const)mixInto(out,unit(modal(samplesFor(.14,rate),rate,[m(f,40,1),m(f*1.51,26,.5)],rng,.0002)),.42,at,rate);
    mixInto(out,glideTone(samplesFor(.36,rate),rate,1400,320,.3,.16),.35,.01,rate);
    biquad(out,rate,'highpass',180,.7);fadeEdges(out,rate,.0002,.06);return normalize([out],.6)[0];
  }
  // 12.53 kill confirm, layered like a game kill banner sound: a sharp snap, a
  // short metallic shing, the rising two-note chime and a low thump for weight.
  // The chime rises a whole tone per consecutive kill (up to four steps).
  const ratio=Math.pow(2,Math.min(4,Math.max(0,step))*2/12),out=new Float32Array(samplesFor(.5,rate));
  const snap=band(noise(samplesFor(.02,rate),rng),rate,2500,10000);for(let i=0;i<snap.length;i++)snap[i]*=envelope(i/rate,.0001,.0035);
  mixInto(out,unit(snap),.7,0,rate);
  mixInto(out,unit(modal(samplesFor(.3,rate),rate,[m(1568*ratio,150,1),m(1568*ratio*2.76,80,.5),m(1568*ratio*5.4,45,.28),m(1568*ratio*8.93,26,.16)],rng,.0002)),.38,.002,rate);
  for(const [time,f] of [[0,880],[.065,1318.5]] as const){
    const tone=modal(samplesFor(.32,rate),rate,[m(f*ratio,150,1),m(f*ratio*2,70,.3),m(f*ratio*3.01,34,.12)],rng,.002);
    mixInto(out,unit(tone),time?1:.82,time+.004,rate);
  }
  mixInto(out,glideTone(samplesFor(.12,rate),rate,170,80,.03,.05),.5,0,rate);
  const shimmer=biquad(noise(out.length,rng),rate,'highpass',6000,.7);for(let i=0;i<shimmer.length;i++)shimmer[i]*=envelope(i/rate,.01,.12);
  mixInto(out,unit(shimmer),.08,.01,rate);
  fadeEdges(out,rate,.0003,.05);return normalize([out],.66)[0];
}
