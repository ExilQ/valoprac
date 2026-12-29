import {describe,expect,it} from 'vitest';
import {parseScene,Sandbox,sceneObstacles,serializeScene,Vec3,type Obstacle as EngineObstacle} from '@vwe/physics';
import {mapScene,mapTitle,SCENE_MAPS} from '../engine/tactical/mapScene';
import {MapBuilder,sceneOf,withSolids} from '../engine/collision/mapBuilder';
import {obstaclesFor} from '../engine/tactical/map';
import {rangeConsoleObstacles} from '../training/range/RangeConsole';
import {ENVIRONMENT} from '../engine/collision/environment';
import {levelFor} from '../engine/tactical/levels';
import {Movement} from '../engine/movement/Movement';
import {emptyInput} from '../engine/types';

const facts=(o:EngineObstacle)=>[o.box.min.x,o.box.min.y,o.box.min.z,o.box.max.x,o.box.max.y,o.box.max.z,o.kind,o.material??null,o.surfaceId??null,o.ramp??null];
const still={...emptyInput(),yaw:0,pitch:0};
describe('VWE 11.2: training maps are VWE scenes',()=>{
  it.each(SCENE_MAPS)('%s is a valid file with the very solids of the training',id=>{
    const read=parseScene(serializeScene(mapScene(id)));expect(read.ok?[]:read.errors).toEqual([]);if(!read.ok)return;
    expect(sceneObstacles(read.scene).map(facts)).toEqual(obstaclesFor(id).map(facts));
    expect(JSON.stringify(read.scene)).not.toContain('"art"');expect(mapTitle(id)).not.toBe(id);
    // The start is free, and every target stands where a bot does and stays up.
    const s=new Sandbox(read.scene),level=levelFor(id);for(let i=0;i<240;i++)s.step(still);
    const {x,z}=read.scene.spawn.position.reduce((p,v,i)=>({...p,['xyz'[i]]:v}),{} as Record<string,number>);
    expect(Math.hypot(s.player.position.x-x,s.player.position.z-z)).toBeLessThan(.01);expect(s.player.grounded).toBe(true);
    const targets=read.scene.objects.filter(o=>o.target);expect(targets.length).toBe(level?.angles.length??0);
    for(const o of targets)expect(s.bodies.get(o.id)!.position(new Vec3()).distanceTo({x:o.position[0],y:o.position[1],z:o.position[2]}),o.id).toBeLessThan(.06);
  });
  it('walks in the engine mode exactly as in the training',()=>{
    const scene={...mapScene('ascent'),zones:[]};scene.objects=scene.objects.filter(o=>o.motion==='static');
    const s=new Sandbox(scene),m=new Movement(undefined,obstaclesFor('ascent')),[x,y,z]=scene.spawn.position;m.reset({x,y,z},0,true);for(let i=0;i<30;i++){s.step(still);m.step(still,0,1/120,i/120);}
    for(let i=0;i<1200;i++){const yaw=Math.floor(i/200)*1.1,input={...emptyInput(),forward:1,strafe:i%300<100?1:0,jump:i%150<4,jumpHeld:i%150<4,jumpPresses:i%150===0?1:0};
      s.step({...input,yaw,pitch:0});m.step(input,yaw,1/120,(i+30)/120);
      if(i%60===0)expect(Math.hypot(s.player.position.x-m.position.x,s.player.position.z-m.position.z),`tick ${i}`).toBeLessThan(1e-6);}
    expect(Math.hypot(m.position.x-x,m.position.z-z)).toBeGreaterThan(5);
  });
  it('carries the player through the doorway between two places',()=>{
    const id=SCENE_MAPS.find(m=>levelFor(m)?.transfer)!,scene=mapScene(id),{entry,exit}=levelFor(id)!.transfer!;
    const s=new Sandbox({...scene,spawn:{position:[entry.x,entry.y,entry.z],yaw:0}});for(let i=0;i<3;i++)s.step(still);
    expect(Math.hypot(s.player.position.x-exit.x,s.player.position.z-exit.z)).toBeLessThan(.1);
  });
  it('keeps the solids of a map when the range console is added behind them',()=>{
    const list=rangeConsoleObstacles(ENVIRONMENT);expect(list.slice(0,ENVIRONMENT.length)).toEqual(ENVIRONMENT);expect(list.length).toBe(ENVIRONMENT.length+2);
    expect(list.every((o,i)=>i>=ENVIRONMENT.length||o===ENVIRONMENT[i])).toBe(true);expect(sceneOf(list).objects.slice(-2).map(o=>o.id)).toEqual(['console-ledge','console-panel']);
    expect(()=>sceneOf([])).toThrow();expect(withSolids(ENVIRONMENT,new MapBuilder('none'))).toHaveLength(ENVIRONMENT.length);
  });
});
