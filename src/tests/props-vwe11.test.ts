import {describe,expect,it} from 'vitest';
import {Box3,BufferGeometry,Euler,Matrix4,Mesh,Quaternion,Vector3} from 'three';
import {CasingPhysics,DROP_SECONDS,DroppedGun,DroppedGuns,type CasingMesh} from '../engine/rendering/PropPhysics';
import {CASING_SIZE,SHELL_LIFE} from '../engine/rendering/ShellCasings';
import {defenderWeaponGeometry} from '../engine/rendering/DefenderWeaponGeometry';
import type {Obstacle} from '../engine/collision/environment';
import {obstaclesFor} from '../engine/tactical/map';
import {WEAPON_ORDER} from '../config/weapons';

const box=(x:number,y:number,z:number,X:number,Y:number,Z:number):Obstacle=>({box:new Box3(new Vector3(x,y,z),new Vector3(X,Y,Z)),color:0,kind:'cover'});
const casing=(x:number,y:number,z:number):CasingMesh=>{const mesh=new Mesh(new BufferGeometry());mesh.position.set(x,y,z);mesh.quaternion.setFromEuler(new Euler(-Math.PI/2,0,0));
 return {mesh,body:null,until:0};};
const thrown=(map:Obstacle[],c:CasingMesh,v:Vector3,seconds=SHELL_LIFE,kind:keyof typeof CASING_SIZE='rifle')=>{
 const physics=new CasingPhysics(),path:Vector3[]=[];physics.throw(map,c,v,...CASING_SIZE[kind]);
 for(let i=0;i<seconds*60;i++){physics.update(1/60);path.push(c.mesh.position.clone());}
 return path;};

describe('VWE 11.3 casings as rigid bodies',()=>{
 for(const kind of ['pistol','rifle','shotgun'] as const)it(`lands on the floor, bounces and settles: ${kind}`,()=>{
  const path=thrown([],casing(0,1.5,0),new Vector3(1.5,1.8,0),3,kind),radius=CASING_SIZE[kind][1],last=path.at(-1)!;
  expect(Math.min(...path.map(p=>p.y))).toBeGreaterThan(radius*.6);expect(last.y).toBeLessThan(radius+.003);
  const landed=path.findIndex(p=>p.y<.05);expect(Math.max(...path.slice(landed).map(p=>p.y))).toBeGreaterThan(.03);
  expect(last.distanceTo(path.at(-10)!)).toBeLessThan(.02);
 });
 it('lands on a crate, is stopped by a wall and rolls down a ramp',()=>{
  expect(thrown([box(-2,0,-2,2,1,2)],casing(0,2.5,0),new Vector3()).at(-1)!.y).toBeCloseTo(1+CASING_SIZE.rifle[1],2);
  // A wall 40 cm to the right: before, the casing flew through it.
  for(const p of thrown([box(.4,0,-3,.6,3,3)],casing(0,1.5,0),new Vector3(1.5,1.8,0)))expect(p.x).toBeLessThan(.4);
  const ramp:Obstacle={...box(-4,0,-1,4,2,1),ramp:{axis:'x',low:0,high:2,ascending:1}},path=thrown([ramp],casing(0,2.2,0),new Vector3());
  expect(path.at(-1)!.x).toBeLessThan(-.05);for(const p of path)expect(p.y).toBeGreaterThan(Math.max(0,(p.x+4)/4)-.002);
 });
 it('gives the same path for the same throw and stands still while nothing moves it',()=>{
  const go=()=>thrown(obstaclesFor('ascent') as Obstacle[],casing(0,1.5,8),new Vector3(1.5,1.8,-.3));expect(go()).toEqual(go());
  const physics=new CasingPhysics(),c=casing(0,1.5,0);physics.throw([],c,new Vector3(1,1,0),...CASING_SIZE.rifle);physics.update(0);expect(c.mesh.position.y).toBe(1.5);
  physics.remove(c);expect(c.body).toBeNull();physics.update(1);expect(c.mesh.position.y).toBe(1.5);
 });
});

describe('VWE 11.3 dropped guns as rigid bodies',()=>{
 const held=(pitch=0,yaw=0,y=1.3)=>new Matrix4().compose(new Vector3(1,y,2),new Quaternion().setFromEuler(new Euler(pitch,yaw,0,'YXZ')),new Vector3(1,1,1));
 const bounds=new Map(WEAPON_ORDER.map(id=>{const g=defenderWeaponGeometry(id);g.computeBoundingBox();const b=g.boundingBox!.clone();g.dispose();return [id,b];}));
 const up=(m:Matrix4)=>Math.abs(new Vector3(0,1,0).transformDirection(m).y);
 const corners=(b:Box3,m:Matrix4)=>[0,1,2,3,4,5,6,7].map(i=>new Vector3(i&1?b.max.x:b.min.x,i&2?b.max.y:b.min.y,i&4?b.max.z:b.min.z).applyMatrix4(m));
 it('leaves the hands where it was held',()=>{const m=held(.3,1),out=new Matrix4();new DroppedGun([],0,m,bounds.get('rifleA')!,0).pose(0,out);
  out.elements.forEach((v,i)=>expect(v).toBeCloseTo(m.elements[i],6));});
 it('ends flat on its side on the floor, whichever gun and aim',()=>{const bad:string[]=[],out=new Matrix4();
  for(const [id,b] of bounds)for(const pitch of [-.6,0,.75])for(const yaw of [0,1.1,2.7])for(const seed of [0,1,2]){const gun=new DroppedGun([],0,held(pitch,yaw),b,seed);let least=9;
   for(let age=0;age<=DROP_SECONDS+1e-9;age+=1/60){gun.pose(age,out);least=Math.min(least,...corners(b,out).map(p=>p.y));}
   const top=Math.max(...corners(b,out).map(p=>p.y));
   if(least<-.03||up(out)>.35)bad.push(`${id} ${pitch} ${yaw} ${seed}: lowest ${least.toFixed(3)} top ${top.toFixed(3)} up ${up(out).toFixed(2)}`);}
  expect(bad).toEqual([]);});
 it('lands on what is under it and is stopped by a wall',()=>{const b=bounds.get('rifleA')!,out=new Matrix4(),crate=new DroppedGun([box(-1,0,0,3,.8,4)],0,held(),b,0);
  crate.pose(DROP_SECONDS,out);expect(Math.min(...corners(b,out).map(p=>p.y))).toBeGreaterThan(.78);
  const wall=box(-1,0,2+b.max.z+.05,3,3,4),stopped=new DroppedGun([wall],0,held(),b,1);
  for(let age=0;age<DROP_SECONDS;age+=1/30){stopped.pose(age,out);expect(Math.max(...corners(b,out).map(p=>p.z))).toBeLessThan(wall.box.min.z+.02);}});
 it('depends on its age only: playing, jumping ahead and jumping back show the same pose',()=>{
  const b=bounds.get('vandal' as never)??bounds.get('rifleA')!,map:Obstacle[]=[box(0,0,1,2,.4,3)],guns=new DroppedGuns(),played=new Matrix4(),jumped=new Matrix4();
  for(let age=0;age<.7;age+=.0101)guns.pose(3,map,5,age,held(),b,played);guns.pose(3,map,5,.7,held(),b,played);
  new DroppedGun(map,5,held(),b,3).pose(.7,jumped);expect(jumped.elements).toEqual(played.elements);
  guns.pose(3,map,5,1.1,held(),b,played);guns.pose(3,map,5,.7,held(),b,played);played.elements.forEach((v,i)=>expect(v).toBeCloseTo(jumped.elements[i],9));});
});
