import {readFileSync} from 'node:fs';
import {describe,expect,it,vi} from 'vitest';
import {emptyScene,moverCenter,parseScene,Sandbox,SCENE_LIMITS,serializeScene,type Scene,type Triple,Vec3} from '@vwe/physics';
import {clearSpot,Editor} from '../engine-mode/model';
import {PIECES,SAMPLES,type PieceId,type SampleId} from '../engine-mode/pieces';
import {groundPoint,pickScene,SPAWN} from '../engine-mode/pick';
import {Autosave,type SaveState} from '../engine-mode/autosave';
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
 it('gives copies ids that a file may hold, however long the original is',()=>{
  const e=new Editor(emptyScene()),long='a'.repeat(40),[first]=e.insert(PIECES.crate(),[0,0,0])!;
  e.open({...e.scene,objects:e.scene.objects.map(o=>o.id===first?{...o,id:long}:o)});e.select([long]);e.duplicate();e.duplicate();
  expect(new Set(e.scene.objects.map(o=>o.id)).size).toBe(3);expect(valid(e.scene)).toEqual([]);
 });
 it('takes the joints along when a jointed thing is copied or deleted',()=>{
  const e=new Editor(emptyScene()),ids=e.insert(PIECES.chain(),[0,0,0])!,joints=e.scene.joints.length;expect(joints).toBeGreaterThan(0);
  e.select(ids);expect(e.duplicate()).toBe(true);expect(e.scene.joints).toHaveLength(joints*2);expect(valid(e.scene)).toEqual([]);
  e.remove();expect(e.scene.joints).toHaveLength(joints);expect(valid(e.scene)).toEqual([]);
 });
 it('keeps where a pin holds each thing when only one of them is moved',()=>{
  const e=new Editor(emptyScene());e.insert(PIECES.chain(),[0,0,0]);const pin=e.scene.joints.find(j=>j.b!==null&&j.type==='ball')!;expect(pin.anchorB).toBeUndefined();
  const [x,y,z]=pin.anchorA,of=()=>e.scene.joints.find(j=>j.id===pin.id)!;e.move([pin.b!],[1,0,0]);expect(of().anchorA).toEqual([x,y,z]);expect(of().anchorB).toEqual([x+1,y,z]);
  e.undo();e.move([pin.a],[1,0,0]);expect(of().anchorA).toEqual([x+1,y,z]);expect(of().anchorB).toEqual([x,y,z]);
  e.undo();e.move([pin.a,pin.b!],[1,0,0]);expect(of().anchorA).toEqual([x+1,y,z]);expect(of().anchorB).toBeUndefined();expect(valid(e.scene)).toEqual([]);
 });
 it('takes joints and paths along when several things get one coordinate',()=>{
  const e=new Editor(emptyScene()),links=e.insert(PIECES.chain(),[0,0,0])!,mover=e.insert(PIECES.mover(),[3,0,0])!,before=e.scene;
  e.align([...links,...mover],0,5);const world=(s:Scene)=>s.joints.find(j=>j.b===null)!,path=(s:Scene)=>s.objects.find(o=>o.path)!;
  for(const o of e.scene.objects)expect(o.position[0]).toBe(5);
  const gone=5-before.objects.find(o=>o.id===links[0])!.position[0];expect(world(e.scene).anchorA[0]).toBeCloseTo(world(before).anchorA[0]+gone);
  for(const j of e.scene.joints)expect(j.anchorB).toEqual(before.joints.find(o=>o.id===j.id)!.anchorB&&expect.anything());
  expect(path(e.scene).path!.to[0]-5).toBeCloseTo(path(before).path!.to[0]-path(before).position[0]);expect(valid(e.scene)).toEqual([]);
  const now=e.scene;e.align([...links,...mover],0,5);expect(e.scene).toBe(now);e.undo();expect(e.scene).toBe(before);
 });
 it('turns a hinge with its door, back again too, and lets the far end of a rope stay',()=>{
  const e=new Editor(emptyScene());e.insert(PIECES.door(),[0,0,0]);
   const door=e.scene.objects.find(o=>o.motion==='dynamic')!,h=Math.SQRT1_2,joint=()=>e.scene.joints[0],at=joint().anchorA,near=(a:Triple,b:Triple)=>a.forEach((n,k)=>expect(n).toBeCloseTo(b[k],5));
  e.patchObjects([door.id],o=>({...o,rotation:[0,h,0,h]}));const reach=at[0]-door.position[0];
  near(joint().anchorA,[door.position[0],at[1],door.position[2]-reach]);near(joint().axis!,[0,1,0]);expect(joint().anchorB).toBeUndefined();
  // Tipped over, the axis lies down with it.
  e.patchObjects([door.id],o=>({...o,rotation:[0,0,h,h]}));near(joint().axis!,[-1,0,0]);
  e.patchObjects([door.id],({rotation:_r,...o})=>{void _r;return o;});near(joint().anchorA,at);near(joint().axis!,[0,1,0]);
  // Wider, with the far edge held: the hinge keeps to its edge. A new colour changes no joint.
  const joints=e.scene.joints;e.patchObjects([door.id],o=>({...o,color:'#123456'}));expect(e.scene.joints).toBe(joints);
  const w=door.size[0];e.resize(door.id,[w+1,door.size[1],door.size[2]],[door.position[0]-.5,door.position[1],door.position[2]]);near(joint().anchorA,[at[0]-1-(reach+w/2)/w,at[1],at[2]]);
  const r=new Editor(emptyScene());r.insert(PIECES.crate(),[0,4,0]);r.connect('rope');const {anchorA,anchorB}=r.scene.joints[0],c=r.scene.objects[0];
  r.patchObjects([c.id],o=>({...o,rotation:[h,0,0,h]}));expect(r.scene.joints[0].anchorB).toEqual(anchorB);
   near(r.scene.joints[0].anchorA,[c.position[0],c.position[1],c.position[2]+anchorA[1]-c.position[1]]);
 });
 it('parts a shared pin when one side turns, and leaves it when one side only grows',()=>{
  const e=new Editor(emptyScene()),[one]=e.insert(PIECES.crate(),[0,4,0])!,[two]=e.insert(PIECES.crate(),[2,4,0])!;e.select([one,two]);e.connect('ball');
   const pin=e.scene.joints[0],a=e.scene.objects[0];
  e.resize(one,[1.5,1.5,1.5],a.position);expect(e.scene.joints[0]).toEqual(pin);e.undo();
  e.quarterTurn([one]);const p=e.scene.joints[0];expect(p.anchorB).toEqual(pin.anchorA);expect(p.anchorA[2]).toBeCloseTo(a.position[2]-(pin.anchorA[0]-a.position[0]));
   expect(valid(e.scene)).toEqual([]);
 });
 it('keeps a turned hinge axis within what files take, and one pulled axis through a whole drag',()=>{
  const e=new Editor(emptyScene());e.insert(PIECES.door(),[0,0,0]);const door=e.scene.objects.find(o=>o.motion==='dynamic')!;
   e.commit({...e.scene,joints:e.scene.joints.map(j=>({...j,axis:[1,1,0] as Triple}))});
  const a=Math.PI/8;e.patchObjects([door.id],o=>({...o,rotation:[0,0,Math.sin(a),Math.cos(a)]}));expect(e.scene.joints[0].axis![1]).toBeCloseTo(1);expect(valid(e.scene)).toEqual([]);
  const b=new Editor(emptyScene()),[ball]=b.insert(PIECES.ball(),[0,2,0])!,o=b.scene.objects[0],d=o.size[0];
  for(const y of [1.2,1.5,2])b.resize(ball,[d,d*y,d],o.position,'drag',1);expect(b.scene.objects[0].size).toEqual([d*2,d*2,d*2]);b.undo();expect(b.scene.objects[0].size).toEqual(o.size);
 });
 it('lets things fall on the start spot when nobody is there to be hit',()=>{
  const e=new Editor(emptyScene()),[x,,z]=e.scene.spawn.position;e.insert(PIECES.crate(),[x,3,z]);const s=new PlaySession(e.scene,'watch',KEYS);run(s,3);
  const now=s.settled(),p=now.objects[0].position;expect(Math.hypot(p[0]-x,p[2]-z)).toBeLessThan(.02);expect(now.spawn).toEqual(e.scene.spawn);
  s.restart();run(s,3);expect(Math.hypot(...([0,2] as const).map(k=>s.settled().objects[0].position[k]-[x,0,z][k]))).toBeLessThan(.02);
 });
 it('moves a fallen thing along the floor without lifting it',()=>{
  const h=Math.SQRT1_2,e=new Editor({...emptyScene(),objects:[{id:'fallen',type:'box',motion:'dynamic',position:[0,.1,0],size:[.2,4,.2],rotation:[0,0,h,h]},
   {id:'tube',type:'capsule',motion:'dynamic',position:[0,.2,3],size:[.4,2,.4],rotation:[h,0,0,h]},{id:'block',type:'box',motion:'static',position:[4,.5,0],size:[1,1,1]}]});
  const where=()=>e.scene.objects.map(o=>o.position);e.move(['fallen','tube','block'],[1,0,0]);expect(where()).toEqual([[1,.1,0],[1,.2,3],[5,.5,0]]);
  e.align(['fallen','tube'],2,-2);expect(where().slice(0,2)).toEqual([[1,.1,-2],[1,.2,-2]]);e.move(['fallen'],[0,-3,0]);expect(where()[0]).toEqual([1,.1,-2]);
  e.resize('fallen',[.6,4,.2],[1,.3,-2]);expect(where()[0]).toEqual([1,.3,-2]);
 });
 it('lets a crouching player pass under a ball, and keeps weightless things still in a gravity zone',()=>{
  const e=new Editor({...emptyScene(),spawn:{position:[0,0,0],yaw:0},objects:[{id:'low',type:'sphere',motion:'dynamic',position:[0,1.65,0],size:[.2,.2,.2],gravityScale:0},
   {id:'still',type:'sphere',motion:'dynamic',position:[6,10,0],size:[.5,.5,.5],gravityScale:0}],zones:[{id:'g',type:'gravity',position:[6,10,0],size:[4,4,4],strength:.25}]});
  const s=new PlaySession({...e.scene,spawn:{position:[0,0,3],yaw:0}},'walk',KEYS),y=(id:string)=>s.sandbox.bodies.get(id)!.position(new Vec3()).y;s.key(KEYS.crouch,true);run(s,1);
   s.key(KEYS.forward,true);run(s,2);
  expect(s.sandbox.player.position.z).toBeLessThan(-.5);expect(y('low')).toBeCloseTo(1.65,6);expect(y('still')).toBeCloseTo(10,6);
 });
 it('keeps a thing placed in a zone without gravity where it is',()=>{
  const s=new PlaySession({...emptyScene(),objects:[{id:'b',type:'sphere',motion:'dynamic',position:[6,10,0],size:[.5,.5,.5]}],
   zones:[{id:'g',type:'gravity',position:[6,10,0],size:[4,4,4],strength:0}]},'watch',KEYS);
  run(s,3);expect(s.sandbox.bodies.get('b')!.position(new Vec3()).y).toBeCloseTo(10,6);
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

describe('engine mode: the edge of the world',()=>{
 it('never builds a map that could be saved but not opened again',()=>{
  const e=new Editor(emptyScene()),[id]=e.insert(PIECES.crate(),[499,0,0])!,size=e.scene.objects[0].size[0];e.move([id],[5,0,0]);expect(e.scene.objects[0].position[0]).toBe(500);
  e.select([id]);expect(e.duplicate()).toBe(true);expect(e.scene.objects[1].position[0]).toBeCloseTo(500-size);expect(valid(e.scene)).toEqual([]);
  const before=e.scene;expect(e.insert(PIECES.chain(),[505,0,0])).toBeNull();expect(e.refused).toBe('outside');expect(e.scene).toBe(before);
  expect(e.insert(PIECES.crate(),[0,0,0])).toBeTruthy();expect(e.refused).toBeNull();
 });
});

describe('engine mode: saving by itself',()=>{
 const setup=()=>{vi.useFakeTimers();const written:[string,Scene][]=[],states:SaveState[]=[];
  return{written,states,a:new Autosave(async(id,scene)=>{written.push([id,scene]);},s=>states.push(s))};};
 it('writes edits once, also the one that undoes everything, and never an untouched map',async()=>{
  const {written,states,a}=setup(),first=emptyScene('a'),second=emptyScene('b');a.open('m',first);a.changed(first);await vi.runAllTimersAsync();expect(written).toEqual([]);
  a.changed(second);await vi.runAllTimersAsync();a.changed(first);await vi.runAllTimersAsync();expect(written.map(w=>w[1])).toEqual([second,first]);expect(states.at(-1)).toBe('saved');
   vi.useRealTimers();
 });
 it('keeps an imported map that nobody edits, once, also when the page is left right away',async()=>{
  const {written,states,a}=setup(),file=emptyScene('file');a.open('new',file,true);a.changed(file);expect(states.at(-1)).toBe('saving');await vi.runAllTimersAsync();
  expect(written).toEqual([['new',file]]);expect(states.at(-1)).toBe('saved');a.changed(file);await vi.runAllTimersAsync();expect(written).toHaveLength(1);
  a.open('next',file,true);a.flush();expect(written).toHaveLength(2);vi.useRealTimers();
 });
 it('writes a waiting edit before another map opens',async()=>{
  const {written,states,a}=setup(),edit=emptyScene('edit');a.open('one',emptyScene());a.changed(edit);a.open('two',emptyScene());
  expect(written).toEqual([['one',edit]]);await vi.runAllTimersAsync();expect(written).toHaveLength(1);expect(states.at(-1)).toBe('off');vi.useRealTimers();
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
 it('stands new things on the slope of a ramp',()=>{
  const e=new Editor(emptyScene());e.insert(PIECES.ramp(),[0,0,0]);const o=e.scene.objects[0];expect(o.type).toBe('ramp');
  expect(groundPoint(e.scene,...down(o.position[0],o.position[2]))[1]).toBeCloseTo(o.size[1]/2);
  e.quarterTurn([o.id]);const r=e.scene.objects[0],k=r.ramp!.axis==='x'?0:2,at:[number,number]=[r.position[0],r.position[2]];at[k?1:0]+=r.size[k]/4*r.ramp!.ascending;
  expect(groundPoint(e.scene,...down(...at))[1]).toBeCloseTo(r.size[1]*.75);
 });
});

describe('engine mode: playing',()=>{
 it('aims where the player looks while paused',()=>{
  const s=new PlaySession(SAMPLES.empty('map'),'walk',KEYS);run(s,.1);s.paused=true;s.look(-157.08,20,.01);s.tool='gun';s.press();s.release();
  const shot=s.takeEvents().find(e=>e.type==='shot')!;expect(shot.type==='shot'&&shot.to.x-shot.from.x).toBeLessThan(-1);
 });
 it('never drops a thing through a wall the player stands at',()=>{
  const e=new Editor(emptyScene()),at=e.scene.spawn.position;e.insert({objects:[{id:'wall',type:'box',motion:'static',position:[0,1.5,0],size:[4,3,.3]}]},[at[0],0,at[2]-.6]);
  const s=new PlaySession(e.scene,'walk',KEYS);run(s,.1);s.tool='drop';expect(s.press()).toBe(false);expect(s.dropped).toHaveLength(0);s.look(314.16,0,.01);expect(s.press()).toBe(true);
 });
 it('gives dropped things ids that fixed objects do not have',()=>{
  const e=new Editor(emptyScene());e.open({...e.scene,objects:[{id:'spawned-1',type:'box',motion:'static',position:[0,1,-30],size:[1,2,1]}]});
  const s=new PlaySession(e.scene,'walk',KEYS);run(s,.1);s.tool='drop';s.press();expect(s.dropped[0].id).not.toBe('spawned-1');expect(s.sandbox.bodies.size).toBe(1);
 });
 it('keeps the platform one sees and the one one stands on together, however fast it is set',()=>{
  const e=new Editor(emptyScene());e.open({...e.scene,objects:[{id:'lift',type:'box',motion:'mover',position:[0,1,-40],size:[2,.4,2],path:{to:[100,1,-40],seconds:.2,wait:0}}]});
  expect(valid(e.scene)).toEqual([]);const s=new PlaySession(e.scene,'watch',KEYS);let gap=0;
  for(let i=0;i<120;i++){run(s,1/60);gap=Math.max(gap,Math.abs(middle(s,'lift')[0]-moverCenter({from:[0,1,-40],to:[100,1,-40],seconds:150/140,wait:0},s.sandbox.time)[0]));}
  expect(gap).toBeLessThan(1.5);expect(s.scene.objects[0].path!.seconds).toBe(.2);
 });
 it('turns down a kept scene that a file could not hold',()=>{
  const e=new Editor(emptyScene()),[a]=e.insert(PIECES.crate(),[-300,0,0])!,[b]=e.insert(PIECES.crate(),[300,0,0])!;e.select([a,b]);e.connect('rope');expect(valid(e.scene)).toEqual([]);
  const kept=new PlaySession(e.scene,'watch',KEYS).settled();expect(e.commit(kept,[])).toBe(false);expect(valid(e.scene)).toEqual([]);
 });
 it('keeps things dropped while playing',()=>{
  const s=new PlaySession(SAMPLES.empty('map'),'walk',KEYS);s.look(0,30,.01);run(s,.1);s.tool='drop';s.press();s.alternate();run(s,.3);s.press();run(s,2);
  const kept=s.settled();expect(kept.objects.map(o=>o.type)).toEqual(['box','sphere']);expect(valid(kept)).toEqual([]);expect(kept.objects[0].position[1]).toBeCloseTo(.3,1);
 });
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
