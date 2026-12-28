import {readFileSync} from 'node:fs';
import {describe,expect,it} from 'vitest';
import {emptyScene,parseScene,Sandbox,SCENE_LIMITS,serializeScene,type Scene,type Triple,Vec3} from '@vwe/physics';
import {clearSpot,Editor} from '../engine-mode/model';
import {PIECES,SAMPLES,type PieceId,type SampleId} from '../engine-mode/pieces';
import {groundPoint,pickScene,SPAWN} from '../engine-mode/pick';
import {PlaySession} from '../engine-mode/play';
import {fill,WORDS} from '../engine-mode/strings';

const KEYS={forward:'KeyW',backward:'KeyS',left:'KeyA',right:'KeyD',walk:'ShiftLeft',crouch:'ControlLeft',jump:'Space'};
const pieces=Object.keys(PIECES) as PieceId[],samples=Object.keys(SAMPLES) as SampleId[];
const valid=(scene:Scene)=>{const r=parseScene(serializeScene(scene));return r.ok?[]:r.errors;};
const isCrate=(o:Scene['objects'][number])=>o.motion==='dynamic'&&o.type==='box'&&o.size[0]===.6&&o.size[1]===.6;
const middle=(s:PlaySession,id:string)=>{const b=s.sandbox.bodies.get(id)!.bounds([]);return[0,1,2].map(i=>((b[i] as number)+(b[i+3] as number))/2);};
const run=(session:PlaySession,seconds:number)=>{for(let i=0;i<seconds*60;i++)session.frame(1/60);};

describe('engine mode: pieces and samples',()=>{
 it.each(pieces)('%s can be placed twice, saved, read back and run',id=>{
  const editor=new Editor(emptyScene());expect(editor.insert(PIECES[id](),[4,0,-6])).toBeTruthy();expect(editor.insert(PIECES[id](),[-6,0,-6])).toBeTruthy();
  expect(valid(editor.scene)).toEqual([]);const s=new PlaySession(editor.scene,'watch',KEYS);run(s,1);
  for(const b of s.sandbox.bodies.values())expect(b.speed).toBeLessThan(40);
 });
 it.each(samples)('the %s sample is a valid file and plays',id=>{
  const scene=SAMPLES[id]('map');expect(valid(scene)).toEqual([]);const s=new PlaySession(scene,'walk',KEYS);run(s,1);
  expect(s.sandbox.player.position.y).toBeGreaterThan(-.01);expect(s.stats.bodies).toBe(scene.objects.filter(o=>o.motion!=='static').length);
 });
 it('towers and pyramids of the playground stand still until something touches them',()=>{
  const s=new PlaySession(SAMPLES.playground('map'),'watch',KEYS);run(s,3);
  const crates=s.scene.objects.filter(isCrate);expect(crates.length).toBeGreaterThan(40);
  for(const o of crates)expect(Math.hypot(...middle(s,o.id).map((v,i)=>v-o.position[i]))).toBeLessThan(.05);
 });
});

describe('engine mode: editing',()=>{
 it('undoes and redoes, and a drag is one step',()=>{
  const e=new Editor(emptyScene()),[id]=e.insert(PIECES.crate(),[0,0,0])!,start=e.scene;
  for(let i=0;i<5;i++)e.move([id],[.25,0,0],'drag');e.settle();expect(e.scene.objects[0].position[0]).toBeCloseTo(start.objects[0].position[0]+1.25);
  e.undo();expect(e.scene).toBe(start);e.undo();expect(e.scene.objects).toHaveLength(0);e.redo();e.redo();expect(e.scene.objects[0].position[0]).toBeCloseTo(1.25);
 });
 it('never moves a thing under the floor',()=>{
  const e=new Editor(emptyScene()),[id]=e.insert(PIECES.crate(),[0,0,0])!;e.move([id],[0,-5,0]);
  const o=e.scene.objects[0];expect(o.position[1]-o.size[1]/2).toBeGreaterThanOrEqual(-1e-9);
 });
 it('takes the joints along when a jointed thing is copied or deleted',()=>{
  const e=new Editor(emptyScene()),ids=e.insert(PIECES.chain(),[0,0,0])!,joints=e.scene.joints.length;expect(joints).toBeGreaterThan(0);
  e.select(ids);expect(e.duplicate()).toBe(true);expect(e.scene.joints).toHaveLength(joints*2);expect(valid(e.scene)).toEqual([]);
  e.remove();expect(e.scene.joints).toHaveLength(joints);expect(valid(e.scene)).toEqual([]);
 });
 it('four quarter turns bring everything back',()=>{
  const e=new Editor(emptyScene()),ids=e.insert(PIECES.stairs(),[2,0,1])!,before=structuredClone(e.scene.objects);e.select(ids);for(let i=0;i<4;i++)e.quarterTurn();
  e.scene.objects.forEach((o,i)=>{o.position.forEach((v,k)=>expect(v).toBeCloseTo(before[i].position[k]));expect(o.size).toEqual(before[i].size);});
 });
 it('refuses more loose objects than a scene may hold and keeps the map as it was',()=>{
  const e=new Editor(emptyScene());let steps=0;while(e.insert(PIECES.tower(),[steps*3,0,0]))steps++;
  expect(e.scene.objects.filter(o=>o.motion==='dynamic').length).toBeLessThanOrEqual(SCENE_LIMITS.dynamic);expect(valid(e.scene)).toEqual([]);
 });
 it('puts a new thing beside what already stands there, not inside it',()=>{
  const e=new Editor(emptyScene());for(const id of ['tower','ramp','wall','ball','crate'] as const){
   const piece=PIECES[id](),at=clearSpot(e.scene,piece,[0,0,0]);
   for(const p of piece.objects!)for(const o of e.scene.objects)
    expect([0,1,2].some(i=>Math.abs(p.position[i]+at[i]-o.position[i])>=(p.size[i]+o.size[i])/2-.011)).toBe(true);
   e.insert(piece,at);}
  expect(clearSpot(emptyScene(),PIECES.crate(),[3,0,2])).toEqual([3,0,2]);
 });
});

describe('engine mode: pointing',()=>{
 const down=(x:number,z:number):[Triple,Triple]=>[[x,20,z],[0,-1,0]];
 it('picks the nearest thing, the start marker, and zones last',()=>{
  const e=new Editor(emptyScene()),[wind]=e.insert(PIECES.wind(),[5,0,0])!,[crate]=e.insert(PIECES.crate(),[5,0,0])!,s=e.scene.spawn.position;
  expect(pickScene(e.scene,...down(5,0))?.id).toBe(crate);expect(pickScene(e.scene,...down(5.9,.9))?.id).toBe(wind);
  expect(pickScene(e.scene,...down(s[0],s[2]))?.id).toBe(SPAWN);expect(pickScene(e.scene,...down(40,40))).toBeNull();
 });
 it('stands new things on top of the terrain under the pointer',()=>{
  const e=new Editor(emptyScene());e.insert(PIECES.floor(),[0,0,-20]);const o=e.scene.objects[0],top=o.position[1]+o.size[1]/2;
  expect(groundPoint(e.scene,...down(0,-20))[1]).toBeCloseTo(top);expect(groundPoint(e.scene,...down(30,30))[1]).toBe(0);
 });
});

describe('engine mode: playing',()=>{
 it('walks with the bound keys, pauses and advances by single ticks',()=>{
  const s=new PlaySession(SAMPLES.empty('map'),'walk',KEYS),z=s.sandbox.player.position.z;expect(s.key('KeyW',true)).toBe(true);expect(s.key('KeyG',true)).toBe(false);run(s,1);
  expect(z-s.sandbox.player.position.z).toBeGreaterThan(4);s.paused=true;const ticks=s.sandbox.ticks;run(s,.5);expect(s.sandbox.ticks).toBe(ticks);
  s.stepOnce();s.frame(1/60);expect(s.sandbox.ticks).toBe(ticks+1);
 });
 it('slow motion runs fewer ticks for the same time',()=>{
  const a=new PlaySession(SAMPLES.empty('map'),'watch',KEYS),b=new PlaySession(SAMPLES.empty('map'),'watch',KEYS);b.speed=.25;run(a,1);run(b,1);
  expect(b.sandbox.ticks/a.sandbox.ticks).toBeCloseTo(.25,1);
 });
 it('grabs, throws and drops without touching the scene file',()=>{
  const e=new Editor(emptyScene()),at=e.scene.spawn;e.insert(PIECES.crate(),[at.position[0],0,at.position[2]-2.2]);const text=serializeScene(e.scene);
  const s=new PlaySession(e.scene,'walk',KEYS);run(s,.2);s.look(0,30,.01);run(s,.1);s.tool='hand';s.press();expect(s.sandbox.holding).toBeTruthy();
  run(s,.3);s.press();expect(s.sandbox.holding).toBeFalsy();s.tool='drop';s.press();expect(s.dropped).toHaveLength(1);run(s,1);
  expect(serializeScene(e.scene)).toBe(text);s.restart();expect(s.dropped).toHaveLength(0);expect(s.sandbox.bodies.size).toBe(1);
 });
 it('keeps a fallen pile: the kept scene is valid and stays where it was',()=>{
  const s=new PlaySession(SAMPLES.playground('map'),'watch',KEYS);s.sandbox.blast(new Vec3(0,.5,-5));run(s,6);const kept=s.settled();expect(valid(kept)).toEqual([]);
  const moved=kept.objects.filter((o,i)=>isCrate(o)&&Math.hypot(...o.position.map((v,k)=>v-s.scene.objects[i].position[k]))>.5);expect(moved.length).toBeGreaterThan(5);
  const again=new PlaySession(kept,'watch',KEYS);run(again,.5);
  for(const o of moved)expect(Math.hypot(...middle(again,o.id).map((v,i)=>v-o.position[i]))).toBeLessThan(.1);
 });
 it('the same inputs give the same run',()=>{
  const play=()=>{const s=new PlaySession(SAMPLES.playground('map'),'walk',KEYS);s.key('KeyW',true);run(s,.5);s.tool='blast';s.press();run(s,1);return JSON.stringify(s.sandbox.save());};
  expect(play()).toBe(play());
 });
 it('leaves the sandbox untouched when only looking on',()=>{expect(new Sandbox(SAMPLES.empty('map')).player.position.x).toBe(SAMPLES.empty('map').spawn.position[0]);});
});

describe('engine mode: words and page',()=>{
 it('has every word in both languages with the same blanks',()=>{
  const walk=(a:unknown,b:unknown,path:string)=>{
   if(typeof a==='string'){expect(typeof b,path).toBe('string');expect(b,path).not.toMatch(/[가-힣]/);
    expect((String(b).match(/\{\w+\}/g)??[]).sort(),path).toEqual((a.match(/\{\w+\}/g)??[]).sort());return;}
   expect(Object.keys(b as object).sort(),path).toEqual(Object.keys(a as object).sort());
    for(const k of Object.keys(a as object))walk((a as Record<string,unknown>)[k],(b as Record<string,unknown>)[k],`${path}.${k}`);};
  walk(WORDS.ko,WORDS.en,'words');expect(fill('{a} of {b}',{a:1,b:2})).toBe('1 of 2');
 });
 it('is exported as a page of its own and linked from the tools page',()=>{
  expect(readFileSync('scripts/export-routes.mjs','utf8')).toContain("'engine'");expect(readFileSync('src/ui/TrainingPlatform.tsx','utf8')).toContain('href="/engine.html"');
 });
});
