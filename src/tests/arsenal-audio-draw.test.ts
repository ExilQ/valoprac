import {describe,it,expect} from 'vitest';
import {ALL_GUNS,ALL_WEAPONS} from '../config/weapons';
import {ARSENAL_IDS} from '../config/arsenal';
import {RACK_AT,RAISE_END,cycleAction,drawPose,drawStyle} from '../config/draw';
import {gunSoundKeys,prefetchOrder,renderSound} from '../engine/audio/soundBank';
import {poseViewmodel} from '../engine/rendering/viewmodel';
import type {Pcm} from '../engine/audio/dsp';

const RATE=8000;
const peak=(c:Pcm[])=>Math.max(...c.map(ch=>ch.reduce((m,v)=>Math.max(m,Math.abs(v)),0)));
/** Time of the loudest 10 ms window after `from` seconds. */
const loudest=(ch:Pcm,from:number,to=ch.length/RATE)=>{const w=RATE/100;let best=0,at=from;for(let i=Math.floor(from*RATE);i+w<Math.min(ch.length,to*RATE);i+=w/2){let e=0;
  for(let k=0;k<w;k++)e+=ch[i+k]*ch[i+k];if(e>best){best=e;at=i/RATE;}}return at;};

describe('13.01 arsenal sound and weapon swap',()=>{
 it('renders every firearm sound key, including all 16 arsenal weapons',()=>{
  for(const gun of ALL_GUNS)for(const key of gunSoundKeys(gun)){
   const pcm=renderSound(key,RATE);expect(pcm,key).not.toBeNull();
   for(const ch of pcm!)expect(ch.every(Number.isFinite),key).toBe(true);
   expect(peak(pcm!),key).toBeGreaterThan(.05);
  }
  expect(prefetchOrder('classic','range').slice(1,3)).toEqual(['classic:fire:0','classic:fire:1']);
 });
 it('fits each reload sound to that weapon\'s reload time and missing rounds',()=>{
  for(const id of ARSENAL_IDS){
   const p=ALL_WEAPONS[id],len=renderSound(`${id}:reload`,RATE)![0].length/RATE;
   if(p.reloadPerRound)expect(len,id).toBeCloseTo(p.magazine*p.reloadPerRound+.15,1);
   else expect(len,id).toBeCloseTo(p.reloadTime,2);
  }
  expect(renderSound('bucky:reload:1',RATE)![0].length/RATE).toBeCloseTo(.65,2);
  expect(renderSound('marshal:reload:3',RATE)![0].length/RATE).toBeCloseTo(1.65,2);
  const one=renderSound('outlaw:reload:1',RATE)![0],two=renderSound('outlaw:reload:2',RATE)![0];
  expect(one.length).toBe(two.length);expect(peak([one])).toBeGreaterThan(.05);
 });
 it('plays the swap rack cue when the viewmodel works the action',()=>{
  for(const id of ALL_GUNS){
   const style=drawStyle(id),E=ALL_WEAPONS[id].equipTime,ch=renderSound(`${id}:equip`,RATE)![0];
   // The loudest moment comes after the weapon is raised, near the rack.
   const t=loudest(ch,RAISE_END[style]*E+.02);
   expect(Math.abs(t-RACK_AT[style]*E),id).toBeLessThan(.13*E+.06);
   // The sound never outlasts the draw by much.
   expect(ch.length/RATE,id).toBeLessThan(E+.35);
  }
 });
 it('draws every weapon from below into the exact hip pose by its equip time',()=>{
  const pose=(id:typeof ALL_GUNS[number],equip:number)=>{const o={p:[0,0,0],r:[0,0,0]};poseViewmodel(id,0,0,equip,0,0,0,0,0,{position:{set:(x,y,z)=>{o.p=[x,y,z];}},rotation:{set:(x,y,z)=>{o.r=[x,y,
    z];}}});return o;};
  for(const id of ALL_GUNS){
   const ready=pose(id,0),start=pose(id,1),mid=pose(id,.5);
   expect(start.p[1],id).toBeLessThan(ready.p[1]-.15);
   expect(Math.abs(mid.p[1]-ready.p[1]),id).toBeLessThan(.03);
   const end=drawPose(drawStyle(id),1);expect(Object.values(end).every(v=>v===0),id).toBe(true);
   // The action is worked once, around RACK_AT.
   let worked=0;for(let k=0;k<=200;k++)worked=Math.max(worked,drawPose(drawStyle(id),k/200).action);
   if(drawStyle(id)!=='break')expect(worked,id).toBeGreaterThan(.9);
  }
 });
 it('cycles the Bucky pump and Marshal bolt inside their fire interval',()=>{
  for(const id of ['bucky','marshal'] as const){
   const interval=1/ALL_WEAPONS[id].fireRate;let max=0;
   for(let t=0;t<interval;t+=.005)max=Math.max(max,cycleAction(id,t));
   expect(max).toBeGreaterThan(.99);expect(cycleAction(id,interval)).toBe(0);expect(cycleAction(id,0)).toBe(0);
  }
  expect(cycleAction('classic',.3)).toBe(0);
 });
});
