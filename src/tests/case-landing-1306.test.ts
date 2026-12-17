import {describe,expect,it} from 'vitest';
import {readFileSync} from 'fs';
import * as T from 'three';
import {CASE_GRAVITY,CASE_LIFETIME,CASE_POOL,caseIntoWorld,stepCase} from '../engine/rendering/shellEjection';
import {viewmodelVerticalFov} from '../engine/rendering/viewmodel';
import {cameraVerticalFov} from '../engine/rendering/projection';
import type {Obstacle} from '../engine/collision/environment';

// 13.13 audit M77: M76's world-space cases fell through everything. Standing at 1.6 m a case reached the floor 0.65 s
// after the shot and spent its last 0.16 s under it (0.92 m deep at most); crouched and looking down it spent 0.35 s
// under the floor and sank 1.87 m. They also flew through walls and crates. A case now lands, bounces and rests.
const ASPECT=16/9,DT=1/120,R=.006;
const box=(x:number,y:number,z:number,w:number,h:number,d:number):Obstacle=>({box:new T.Box3(new T.Vector3(x-w/2,y-h/2,z-d/2),new T.Vector3(x+w/2,y+h/2,z+d/2)),color:0,kind:'cover'});
function shot(eye:number,pitch:number){
 const c=new T.PerspectiveCamera(cameraVerticalFov(103,1,ASPECT),ASPECT,.05,180);c.rotation.order='YXZ';c.rotation.set(pitch,0,0);c.position.set(0,eye,0);
 const p=new T.Vector3(.14,-.11,-.33),v=new T.Vector3(1.45,1.12,.35);caseIntoWorld(p,v,viewmodelVerticalFov(ASPECT),c);return {p,v};
}
function fly(p:T.Vector3,v:T.Vector3,obstacles:Obstacle[]){
 let low=Infinity,restAt=-1;
 for(let t=0;t<CASE_LIFETIME;t+=DT){if(stepCase(p,v,DT,obstacles,R)){restAt=t;break;}low=Math.min(low,p.y);}
 return {low:Math.min(low,p.y),restAt};
}
describe('spent cases land on what they fall on',()=>{
 it('a case never goes under the floor and comes to rest on it, standing or crouched, level or looking down',()=>{
  for(const eye of [1.6,1.05])for(const pitch of [0,-.6,-1.05]){
   const {p,v}=shot(eye,pitch),{low,restAt}=fly(p,v,[]);
   expect(low).toBeGreaterThanOrEqual(R-1e-9);expect(restAt).toBeGreaterThan(0);expect(restAt).toBeLessThan(CASE_LIFETIME-.2);
   expect(p.y).toBeCloseTo(R,9);expect(v.length()).toBe(0);
  }
 });
 it('the old free fall sank under the floor in the same throws',()=>{
  const {p,v}=shot(1.05,-1.05);let low=Infinity;
  for(let t=0;t<.8;t+=DT){v.y-=CASE_GRAVITY*DT;p.addScaledVector(v,DT);low=Math.min(low,p.y);}
  expect(low).toBeLessThan(-1.5);
 });
 it('a case bounces lower each time before it rests',()=>{
  const p=new T.Vector3(0,1,0),v=new T.Vector3(0,0,0);const peaks:number[]=[];let up=false,peak=0;
  for(let t=0;t<2;t+=DT){if(stepCase(p,v,DT,[],R))break;if(v.y>0)up=true;if(up){peak=Math.max(peak,p.y);if(v.y<=0){peaks.push(peak);up=false;peak=0;}}}
  expect(peaks.length).toBeGreaterThanOrEqual(1);expect(peaks[0]).toBeLessThan(.15);
  for(let i=1;i<peaks.length;i++)expect(peaks[i]).toBeLessThan(peaks[i-1]);
 });
 it('a case that falls onto a crate or a deck rests on its top',()=>{
  for(const [x,h] of [[1.4,.9],[1.4,1.2],[.6,.45]]){
   const crate=box(x,h/2,0,1.6,h,1.6),{p,v}=shot(1.6+(h>1?1.2:0),-.6);
   const {low,restAt}=fly(p,v,[crate]);
   if(p.x>crate.box.min.x&&p.x<crate.box.max.x){expect(p.y).toBeCloseTo(h+R,9);expect(low).toBeGreaterThanOrEqual(h+R-1e-9);}
   else expect(p.y).toBeCloseTo(R,9);
   expect(restAt).toBeGreaterThan(0);
  }
 });
 it('a case thrown at a wall stops at its face and drops in front of it',()=>{
  const wall=box(.6,1.5,0,.4,3,6),{p,v}=shot(1.6,0);
  let maxX=-Infinity;for(let t=0;t<CASE_LIFETIME;t+=DT){const rest=stepCase(p,v,DT,[wall],R);maxX=Math.max(maxX,p.x);if(rest)break;}
  expect(maxX).toBeLessThanOrEqual(wall.box.min.x-R+1e-9);expect(p.y).toBeCloseTo(R,9);
 });
 it('a case thrown from inside a wall is let out instead of caught',()=>{
  const wall=box(0,1.5,0,1,3,1),p=new T.Vector3(.2,1.4,0),v=new T.Vector3(3,0,0);
  for(let t=0;t<.5;t+=DT)stepCase(p,v,DT,[wall],R);
  expect(p.x).toBeGreaterThan(wall.box.max.x);
 });
 it('cases stay long enough to land and the pool holds the fastest gun\'s cases',()=>{
  expect(CASE_LIFETIME).toBeGreaterThanOrEqual(1.2);expect(CASE_POOL).toBeGreaterThanOrEqual(Math.ceil(16*CASE_LIFETIME));
  const src=readFileSync('src/engine/rendering/RangeRenderer.ts','utf8');
  expect(src).toContain('shell.until=this.simulation.time+CASE_LIFETIME');expect(src).toContain('i<CASE_POOL;i++');
  expect(src).toContain('stepCase(shell.mesh.position,shell.velocity,dt,s.obstacles,shell.radius)');
  expect(src).not.toMatch(/shell\.until=this\.simulation\.time\+0\.8/);
 });
});
