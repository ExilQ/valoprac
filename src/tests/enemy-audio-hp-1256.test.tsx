import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {synthesizeShot,synthesizeFeedback} from '../engine/audio/synthesis';
import {prefetchOrder} from '../engine/audio/soundBank';
import {AUDIO_MIX} from '../engine/audio/Audio';
import {AUDIBLE_OCCLUSION} from '../engine/audio/occlusion';
import {WEAPON_ORDER} from '../config/weapons';
import {VITALS,VITALS_TOTAL,splitVitals,displayVitals,damageEvent,damageDirection,DamageFeed} from '../engine/combat/vitals';
import {DamageOverlay,flashStrength} from '../components/DamageOverlay';
import {bandPower} from './helpers/spectrum';

const RATE=48000;
const window=(pcm:Float32Array,from:number,to:number)=>pcm.subarray(Math.round(from*RATE),Math.round(to*RATE));
const rms=(pcm:Float32Array)=>{let s=0;for(const v of pcm)s+=v*v;return Math.sqrt(s/Math.max(1,pcm.length));};
/** Seconds until the 10 ms RMS falls under 5% of its peak. */
function ring(pcm:Float32Array){const step=.01,levels:number[]=[];for(let t=0;t+step<=pcm.length/RATE;t+=step)levels.push(rms(window(pcm,t,t+step)));const peak=Math.max(...levels);let last=0;levels.forEach((l,i)=>{if(l>peak*.05)last=i;});return (last+1)*step;}

describe('12.56 enemy gunfire is identifiable and audible',()=>{
  const signature=(gun:'rifleA'|'rifleB'|'operator')=>{const pcm=synthesizeShot(gun,RATE,0,'third')[0],b=bandPower(window(pcm,0,.25),RATE);return {pcm,vector:[b.below250,b.from250To4000,b.above4000,ring(pcm)/2]};};
  it('gives the Vandal, Phantom and Operator clearly different distant signatures',()=>{
    const s={rifleA:signature('rifleA'),rifleB:signature('rifleB'),operator:signature('operator')};
    const pairs=[['rifleA','rifleB'],['rifleA','operator'],['rifleB','operator']] as const;
    for(const [a,b] of pairs){const d=Math.hypot(...s[a].vector.map((v,i)=>v-s[b].vector[i]));expect(d,`${a}/${b} ${JSON.stringify([s[a].vector,s[b].vector])}`).toBeGreaterThan(.1);}
    // The Phantom keeps its short, suppressed character; the Operator rolls on longest.
    expect(ring(s.rifleB.pcm)).toBeLessThan(ring(s.rifleA.pcm));expect(ring(s.operator.pcm)).toBeGreaterThan(ring(s.rifleA.pcm));
  });
  it('lets a distant Operator be heard cycling its bolt after the shot',()=>{
    const pcm=synthesizeShot('operator',RATE,0,'third')[0];
    expect(rms(window(pcm,.615,.66))).toBeGreaterThan(rms(window(pcm,.57,.615)));
  });
  it('mixes enemy fire louder and clearer than before without changing other sounds',()=>{
    expect(AUDIO_MIX.remoteFireGain).toBeGreaterThan(AUDIO_MIX.playerFireGain);
    expect(AUDIO_MIX.rolloff.remoteFiring.ref).toBeGreaterThan(AUDIO_MIX.rolloff.firing.ref);
    expect(AUDIO_MIX.rolloff.remoteFiring.factor).toBeLessThan(AUDIO_MIX.rolloff.firing.factor);
    expect(AUDIO_MIX.reverbSend.remoteFiring).toBeLessThanOrEqual(.3);
    expect(AUDIO_MIX.remoteFireOcclusion.gain).toBeGreaterThan(AUDIBLE_OCCLUSION.gain);
    expect(AUDIBLE_OCCLUSION).toMatchObject({gain:.45,cutoffHz:2200});
  });
  it('prepares every enemy gun before the other first-person guns',()=>{
    const order=prefetchOrder('rifleA','indoor'),lastEnemy=Math.max(...WEAPON_ORDER.map(g=>order.indexOf(`${g}:fire3p:1`)));
    expect(lastEnemy).toBeGreaterThan(0);expect(lastEnemy).toBeLessThan(order.indexOf('rifleB:fire:0'));
    expect(order).toContain('feedback:shieldbreak');expect(order).toContain('feedback:hurt:2');
  });
  it('synthesises a distinct shield-break and an armoured hit',()=>{
    const brk=synthesizeFeedback('shieldbreak',RATE),armour=synthesizeFeedback('hurt',RATE,2),flesh=synthesizeFeedback('hurt',RATE,0);
    for(const pcm of [brk,armour])expect(pcm.every(Number.isFinite)&&Math.max(...pcm.map(Math.abs))<=.97).toBe(true);
    expect(bandPower(brk,RATE).above4000).toBeGreaterThan(bandPower(flesh,RATE).above4000);expect(armour).not.toEqual(flesh);
  });
});

describe('12.56 VALORANT-style health and shield',()=>{
  it('splits the 150 pool into 100 health and a 50 shield that takes 66%',()=>{
    expect(VITALS_TOTAL).toBe(150);
    expect(splitVitals(150)).toEqual({health:100,shield:50,total:150});
    const v=splitVitals(100);expect(v.health).toBeCloseTo(83);expect(v.shield).toBeCloseTo(17);
    expect(splitVitals(0)).toEqual({health:0,shield:0,total:0});
    expect(displayVitals(.2)).toEqual({health:1,shield:0});
  });
  it('kills on exactly the same hit as a per-hit shield model, so replays are unchanged',()=>{
    let seed=7;const random=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;
    for(let run=0;run<400;run++){
      let hp=VITALS.health,shield=VITALS.shield,pool=VITALS_TOTAL,hits=0;
      for(;;){hits++;const damage=Math.round(10+random()*150);
        const absorbed=Math.min(shield,damage*VITALS.absorption);shield-=absorbed;hp-=damage-absorbed;pool-=damage;
        expect((hp<=1e-9)===(pool<=1e-9)).toBe(true);
        if(pool>0){const s=splitVitals(pool);expect(s.health).toBeCloseTo(hp,6);expect(s.shield).toBeCloseTo(shield,6);}
        if(pool<=0||hits>20)break;}
    }
  });
  it('reports shield breaks and lethal hits',()=>{
    expect(damageEvent(1,0,40,false,{x:0,y:0,z:0},110).shieldBroken).toBe(false);
    expect(damageEvent(2,0,40,false,{x:0,y:0,z:0},70).shieldBroken).toBe(true);
    expect(damageEvent(3,0,160,true,{x:0,y:0,z:0},-10)).toMatchObject({lethal:true,shieldBroken:true,before:150});
  });
  it('points the damage arc at the shooter relative to where you look',()=>{
    const eye={x:0,y:1.6,z:0};
    expect(damageDirection({x:0,y:0,z:-10},eye,0)).toBeCloseTo(0);
    expect(damageDirection({x:10,y:0,z:0},eye,0)).toBeCloseTo(Math.PI/2);
    expect(Math.abs(damageDirection({x:0,y:0,z:10},eye,0))).toBeCloseTo(Math.PI);
    // Turning right by 90° puts a shooter that was on the right straight ahead.
    expect(damageDirection({x:10,y:0,z:0},eye,-Math.PI/2)).toBeCloseTo(0);
  });
  it('flashes harder for head, big and lethal hits',()=>{
    expect(flashStrength({damage:40,head:true,lethal:false})).toBeGreaterThan(flashStrength({damage:40,head:false,lethal:false}));
    expect(flashStrength({damage:120,head:false,lethal:false})).toBeGreaterThan(flashStrength({damage:20,head:false,lethal:false}));
    expect(flashStrength({damage:5,head:false,lethal:true})).toBe(1);
  });
  it('publishes damage to subscribers and keeps a short history',()=>{
    const feed=new DamageFeed(),seen:number[]=[],off=feed.subscribe(e=>seen.push(e.id));
    for(let i=0;i<20;i++)feed.push(i,10,false,{x:1,y:0,z:0},140-i*10);
    off();feed.push(21,10,false,{x:1,y:0,z:0},0);
    expect(seen).toHaveLength(20);expect(feed.recent).toHaveLength(16);expect(feed.recent.at(-1)!.lethal).toBe(true);
  });
  it('renders a low-health edge only when health is low',()=>{
    expect(renderToStaticMarkup(<DamageOverlay runtime={null} health={150}/>)).not.toContain('low-health-vignette');
    expect(renderToStaticMarkup(<DamageOverlay runtime={null} health={25}/>)).toContain('low-health-vignette');
    expect(renderToStaticMarkup(<DamageOverlay runtime={null} health={0}/>)).not.toContain('low-health-vignette');
  });
});
