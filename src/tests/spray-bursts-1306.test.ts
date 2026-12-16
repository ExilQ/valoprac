import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {renderToStaticMarkup} from 'react-dom/server';
import {createElement} from 'react';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ALL_WEAPONS} from '../config/weapons';
import {emptyInput} from '../engine/types';
import {FIXED_DT} from '../engine/simulation/FixedClock';
import {summarize} from '../training/analytics/statistics';
import {burstCompensation,chartedBursts,sprayBursts} from '../training/analytics/sprayBursts';
import {SprayPlot} from '../ui/SprayPlot';

const WALL=new Vector3(0,1.64,-30),TARGET=new Vector3(-4,1,-19);
function aim(s:Simulation,p:Vector3){
 const d=p.clone().sub(new Vector3(s.movement.position.x,s.movement.position.y+s.movement.eyeHeight,s.movement.position.z)).normalize();
 s.yaw=Math.atan2(-d.x,-d.z);s.pitch=Math.asin(d.y);}
/** Seven-shot bursts (0.71 s of fire, then 1 s off) at the wall or at the fixed target's chest. */
function spray(plan:readonly ('wall'|'target')[],clean=false,idealCompensation=false){
 const s=new Simulation('spray','rifleA',{...DEFAULT_SETTINGS,duration:30,infiniteMagazine:true,idealCompensation});s.running=true;
 if(clean)s.weapon.profile={...s.weapon.profile,firstSpread:0,movementSpread:0,airSpread:0,randomness:0,bloomPerShot:0};
 for(const p of plan){aim(s,p==='wall'?WALL:TARGET);
  for(let i=0;i<85;i++)s.step(FIXED_DT,{...emptyInput(),fire:true});for(let i=0;i<120;i++)s.step(FIXED_DT,emptyInput());}
 return s;}
const onWall=(x:{hit:string;impact:{x:number;z:number}})=>x.hit==='wall'&&x.impact.z<=-29.9&&Math.abs(x.impact.x)<12;
const summary=(shots:Simulation['shots'])=>summarize(shots,[],[],{samples:0,onHead:0,errorSquared:0});

describe('C34 spray analysis reads each burst on its own',()=>{
 it('splits bursts on every shot, not on wall impacts only',()=>{
  const s=spray(['target','wall','target','wall','target','wall']),bursts=sprayBursts(s.shots);
  expect(bursts.map(b=>b.length)).toEqual([7,7,7,7,7,7]);
  // The target bursts start on the target and climb onto the wall: their wall tails must not be read as bursts.
  const tails=bursts.filter((_,i)=>i%2===0).flat().filter(onWall).length;expect(tails).toBeGreaterThan(5);
  const pure=bursts.filter((_,i)=>i%2===1).flat();
  expect(summary(s.shots).spray.consistency).toBeCloseTo(summary(pure).spray.consistency!,9);
 });
 it('keeps the consistency of a run at the wall alone',()=>{
  const s=spray(['wall','wall','wall','wall']),r=summary(s.shots).spray;
  expect(r.count).toBe(28);expect(r.consistency).toBeGreaterThan(.05);expect(r.consistency).toBeLessThan(.5);
 });
 it('puts the ideal compensation one kick behind each shot, from zero on the first',()=>{
  const s=spray(['wall','wall'],true),table=ALL_WEAPONS.rifleA.recoil;
  expect(s.weapon.profile.recoil).toEqual(table);
  const bursts=sprayBursts(s.shots);expect(bursts.map(b=>b.length)).toEqual([7,7]);
  for(const burst of bursts)expect(burstCompensation(burst)[0].ideal).toEqual({pitch:0,yaw:0});
  // With no randomness and no mouse input, the recoil a shot of the first burst flies with is the recoil after the
  // kick before it (later bursts also carry what the 1 s pause has not yet recovered).
  const first=bursts[0],points=burstCompensation(first);
  for(let i=1;i<points.length;i++){expect(points[i].ideal.pitch).toBeCloseTo(-first[i-1].recoil.pitch,6);
   expect(points[i].ideal.yaw).toBeCloseTo(-first[i-1].recoil.yaw,6);}
 });
 it('draws one compensation path per burst and numbers impacts within their burst',()=>{
  const s=spray(['wall','wall','wall'],false,true),session=s.snapshot(),html=renderToStaticMarkup(createElement(SprayPlot,{session}));
  expect(chartedBursts(session.shots).length).toBe(3);
  const lines=[...html.matchAll(/<polyline points="([^"]*)"([^>]*)>/g)];
  const dashed=(m:RegExpMatchArray)=>m[2].includes('stroke-dasharray="4 4"');
  expect(lines.filter(dashed).length).toBe(3);expect(lines.filter(m=>!dashed(m)).length).toBe(3);
  for(const m of lines)expect(m[1].split(' ')[0]).toBe('490,155');
  const labels=[...html.matchAll(/font-size="10"[^>]*>(\d+)<\/text>/g)].map(m=>+m[1]);
  expect(labels).toEqual([1,2,3,4,5,6,7,1,2,3,4,5,6,7,1,2,3,4,5,6,7]);
 });
});
