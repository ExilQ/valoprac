import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {DEFAULT_SETTINGS,sanitizeSettings} from '../config/settings';
import {VALORANT_REFERENCE} from '../config/valorantReference';
import {Movement} from '../engine/movement/Movement';
import {simulationChecksum} from '../engine/replay/integrity';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {Simulation} from '../engine/simulation/Simulation';
import {CURRENT_SIMULATION_RULES,type SimulationRulesId,usesFootworkRules} from '../engine/simulation/rules';
import {BOT_KINEMATICS,BOT_MOVEMENT_STYLE_IDS,type BotMovementChoice} from '../engine/tactical/botMovementStyles';
import {BotBody,brakeDistance,brakeSeconds} from '../engine/tactical/footwork/BotBody';
import type {FootworkController} from '../engine/tactical/footwork/FootworkController';
import {standingSpace,visibleBetween} from '../engine/tactical/levels';
import {emptyInput,type Behavior,type InputState,type Settings} from '../engine/types';

// docs/BOT_FOOTWORK_V20.md. Bots used to move with their own acceleration and stop for a drawn time; the default one
// stood still for a whole fight. Now they press keys on the player's movement solver and brake for the shot.
const DT=1/120,RUN=5.4,DEADZONE=VALORANT_REFERENCE.deadzone*RUN;
const FOOTWORK=CURRENT_SIMULATION_RULES;

/** A bot on an open floor, driven by hand. */
function runner(){
 const movement=new Movement();
 const body={position:new Vector3(),velocity:new Vector3(),crouch:0,anchor:new Vector3()},legs=new BotBody(movement,RUN);
 const world={ground:()=>0,standing:()=>true,clear:()=>true};let time=0;
 return{body,drive(x:number,z=0,edge?:number){
  legs.drive(body,{x,z},0,1,DT,time,edge===undefined?world:{...world,ground:(px:number)=>px>edge?null:0});time+=DT;}};
}
interface Scene {sim:Simulation;bot:Simulation['targets'][number];feet:()=>FootworkController;face:{x:number;z:number}}
/** One bot of a style, with the player standing in the open on its angle. */
function scene(botMovement:BotMovementChoice,patch:Partial<Settings>={},rules:SimulationRulesId=FOOTWORK):Scene{
 const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap:'site',combatMode:'gunfight',exposureEnabled:false,
  botMovement,seed:3,targetCount:1,infiniteReserve:true,...patch}),{},rules);
 sim.running=true;const ai=sim.defenders!,bot=sim.targets.find(t=>t.enabled)!,m=ai.memories[bot.id],face=m.holdingFace,{anchor}=bot;
 const place=[13,11,9].map(d=>({x:anchor.x+face.x*d,y:0,z:anchor.z+face.z*d}))
  .find(p=>standingSpace(sim.obstacles,p,.3)&&visibleBetween(sim.obstacles,{...p,y:1.6},{x:anchor.x,y:1.5,z:anchor.z}))!;
 sim.movement.position.set(place.x,0,place.z);
 return{sim,bot,face,feet:()=>m.feet!};
}
interface Fight {shots:number;inaccurate:number;still:number;range:number;flips:number;moves:Set<string|null>;top:number;inside:number;crouched:number;stops:number[]}
function fight(style:BotMovementChoice,seconds=14,patch:Partial<Settings>={}):Fight{
 const {sim,bot,face,feet}=scene(style,patch),ai=sim.defenders!;
 const r:Fight={shots:0,inaccurate:0,still:0,range:0,flips:0,moves:new Set(),top:0,inside:0,crouched:0,stops:[]};
 const speed=()=>Math.hypot(bot.velocity.x,bot.velocity.z);let ticks=0,low=Infinity,high=-Infinity,last=0,stop=0;
 ai.onShot=()=>{r.shots++;if(speed()>DEADZONE+1e-6&&!(bot.crouch>.5&&speed()<=RUN*BOT_KINEMATICS.crouchSpeed+.05))r.inaccurate++;};
 for(let i=0;i<seconds/DT;i++){
  ai.health=1e9;sim.step(DT,emptyInput());ticks++;
  const v=speed(),side=(bot.position.x-bot.anchor.x)*-face.z+(bot.position.z-bot.anchor.z)*face.x,dir=Math.sign(bot.velocity.x*-face.z+bot.velocity.z*face.x);
  low=Math.min(low,side);high=Math.max(high,side);r.top=Math.max(r.top,v);r.moves.add(feet().current);
  if(!standingSpace(sim.obstacles,bot.position,.29))r.inside++;if(bot.crouch>.5)r.crouched+=1;
  if(v<.3){r.still++;stop+=DT;}else if(stop){r.stops.push(stop);stop=0;}
  if(v>1&&dir!==last){r.flips++;last=dir;}
 }
 r.still/=ticks;r.crouched/=ticks;r.range=high-low;return r;
}

describe('the legs of a bot (footwork-v20)',()=>{
 it('run, let go and counter-strafe exactly like the player',()=>{
  const player=new Movement(),{body,drive}=runner();player.setWeaponContext('bot',RUN,false);
  const press=(strafe:number,ticks:number,from:number)=>{for(let i=0;i<ticks;i++){
   const input:InputState={...emptyInput(),strafe};player.step(input,0,DT,(from+i)*DT);drive(strafe);
   expect(body.velocity.x).toBeCloseTo(player.velocity.x,9);}};
  press(1,80,0);expect(body.velocity.x).toBeCloseTo(RUN,2);press(-1,8,80);press(0,30,88);press(-1,60,118);expect(body.velocity.x).toBeLessThan(-5);
 });
 it('know how long and how far they brake',()=>{
  const {body,drive}=runner();for(let i=0;i<90;i++)drive(1);
  const from=body.velocity.x,start=body.position.x,time=brakeSeconds(from,DEADZONE),way=brakeDistance(from);let ticks=0;
  while(body.velocity.x>DEADZONE){drive(-1);ticks++;}
  expect(Math.abs(ticks*DT-time)).toBeLessThan(2*DT);
  while(body.velocity.x>.35)drive(-1);while(body.velocity.x>.01)drive(0);
  expect(Math.abs(body.position.x-start-way)).toBeLessThan(.06);
  expect(brakeSeconds(from,DEADZONE,false)).toBeGreaterThanOrEqual(time);expect(brakeSeconds(DEADZONE,DEADZONE)).toBe(0);
 });
 it('stop at a ledge',()=>{const {body,drive}=runner();for(let i=0;i<240;i++)drive(1,0,2);expect(body.position.x).toBeGreaterThan(1);expect(body.position.x).toBeLessThanOrEqual(2);});
});

describe('bots in a fight (footwork-v20)',()=>{
 it('the default defender strafes and stops to shoot instead of standing in the open',()=>{
  const now=fight('off');
  expect(now.still).toBeLessThan(.45);expect(now.range).toBeGreaterThan(1.5);expect(now.flips).toBeGreaterThan(6);
  expect(now.shots).toBeGreaterThan(20);expect(now.moves.size).toBeGreaterThanOrEqual(4);
  // Under the rules before it stood on its spot.
  const {sim,bot}=scene('off',{},'stance-v19');sim.defenders!.health=1e9;let far=0;
  for(let i=0;i<8/DT;i++){sim.step(DT,emptyInput());far=Math.max(far,bot.position.distanceTo(bot.anchor));}
  expect(far).toBeLessThan(.6);expect(sim.defenders!.memories[bot.id].feet).toBeUndefined();
 },30000);
 it('every style shoots only when accurate, keeps to the floor and to the weapon\'s run speed',()=>{
  for(const id of ['off',...BOT_MOVEMENT_STYLE_IDS] as const){
   const r=fight(id,8);expect(r.shots,id).toBeGreaterThan(5);expect(r.inaccurate,id).toBe(0);expect(r.inside,id).toBe(0);expect(r.top,id).toBeLessThanOrEqual(RUN+1e-6);
  }
 },60000);
 it('styles stay different from one another',()=>{
  const of=(id:BotMovementChoice)=>fight(id,12),poppin=of('poppin'),wide=of('wideSwing'),rush=of('closeRush'),flash=of('flashback'),karon=of('karon'),texture=of('texture');
  expect(poppin.range).toBeGreaterThan(5);expect(poppin.flips).toBeLessThan(rush.flips);expect(wide.range).toBeGreaterThan(rush.range+1);
  expect(flash.crouched).toBeGreaterThan(.9);expect(karon.crouched).toBeGreaterThan(.2);for(const r of [wide,poppin,texture])expect(r.crouched).toBe(0);
 },60000);
 it('stops are not one length, and a stop ends soon after the shots',()=>{
  const {stops}=fight('off',20),sorted=[...stops].sort((a,b)=>a-b),median=sorted[Math.floor(sorted.length/2)];
  expect(stops.length).toBeGreaterThan(10);expect(median).toBeLessThan(.6);expect(sorted[Math.floor(sorted.length*.85)]-sorted[Math.floor(sorted.length*.15)]).toBeGreaterThan(.08);
 },30000);
});

describe('what a bot knows',()=>{
 it('a player who moved behind cover is not followed: two hidden places give the same bot',()=>{
  const run=(x:number)=>{const {sim,bot}=scene('off'),path:number[]=[];
   for(let i=0;i<6/DT;i++){
    sim.defenders!.health=1e9;if(i===240)sim.movement.position.set(x,0,sim.movement.position.z+400);sim.step(DT,emptyInput());path.push(bot.position.x,bot.position.z);}
   return path;};
  expect(run(-300)).toEqual(run(300));
 });
});

describe('training targets (footwork-v20)',()=>{
 it('range targets speed up and brake within what the player can do, and reach the same span as before',()=>{
  const run=(behavior:Behavior,rules:SimulationRulesId)=>{
   const sim=new Simulation('tracking','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,behavior,seed:4}),{},rules),before=new Vector3();sim.running=true;
   const t=sim.targets.find(x=>x.enabled&&x.active)!;let speedUp=0,brake=0,reach=0;
   for(let i=0;i<2400;i++){
    before.copy(t.velocity);sim.step(DT,emptyInput());const a=t.velocity.x,b=before.x;
    // Speeding up from a stand, and letting go or pressing the other way.
    if(a*b>=0&&Math.abs(a)>Math.abs(b))speedUp=Math.max(speedUp,(Math.abs(a)-Math.abs(b))/DT);
    if(a*b>0&&Math.abs(a)<Math.abs(b))brake=Math.max(brake,(Math.abs(b)-Math.abs(a))/DT);
    reach=Math.max(reach,Math.abs(t.position.x-t.anchor.x));}
   return{speedUp,brake,reach};};
  const {braking,counterStrafe}=VALORANT_REFERENCE,most=Math.max(braking.friction*RUN+braking.deceleration,counterStrafe.friction*RUN+counterStrafe.deceleration);
  const player=new Movement().profile.groundAcceleration;
  for(const behavior of ['strafe','long','wide'] as const){
   const now=run(behavior,FOOTWORK),old=run(behavior,'stance-v19');
   expect(now.speedUp,behavior).toBeLessThanOrEqual(player+1e-6);expect(old.speedUp,behavior).toBeGreaterThan(player*1.5);
   expect(now.brake,behavior).toBeLessThanOrEqual(most+1e-6);expect(Math.abs(now.reach-old.reach),behavior).toBeLessThan(.4);
  }
 });
 it('older rulesets move range, hearing and fundamentals targets as before',()=>{
  // Taken on the code before training targets changed.
  const cases=[['tracking',{behavior:'mixed'},'9dafe1785d9c027e'],['tracking',{behavior:'wide'},'5147158200d354cc'],['free',{practiceMap:'tactical'},'7070610c2d572822'],
   ['free',{practiceMap:'fd-angles'},'65004ab705625c43'],['free',{practiceMap:'fd-micro'},'b6ad8d3840a0229c']] as const;
  for(const [mode,patch,checksum] of cases){
   const sim=new Simulation(mode,'rifleA',sanitizeSettings({...DEFAULT_SETTINGS,...patch,seed:20} as Settings),{},'stance-v19');sim.running=true;
   for(let i=0;i<1800;i++)sim.step(DT,{...emptyInput(),strafe:i%240<100?1:i%240<200?-1:0,fire:i%90<20,firePresses:i%90===0?1:0});
   expect(simulationChecksum(sim),JSON.stringify(patch)).toBe(checksum);
  }
 },30000);
});

describe('weapons and duels',()=>{
 it('a Sheriff is still fired one deliberate shot at a time, whatever the style',()=>{
  for(const style of ['off','closeRush','canezerra'] as const){
   const {sim}=scene(style,{defenderWeapon:'sheriff'}),times:number[]=[];sim.defenders!.onShot=s=>times.push(s.time);
   for(let i=0;i<8/DT;i++){sim.defenders!.health=1e9;sim.step(DT,emptyInput());}
   expect(times.length,style).toBeGreaterThan(4);for(let i=1;i<times.length;i++)expect(times[i]-times[i-1],style).toBeGreaterThanOrEqual(.6);
  }
 },30000);
});

describe('footwork and replays',()=>{
 it('is the current ruleset, deterministic, and verifies a recording for every kind of map',async()=>{
  expect(usesFootworkRules(CURRENT_SIMULATION_RULES)).toBe(true);expect(usesFootworkRules('stance-v19')).toBe(false);
  for(const [practiceMap,botMovement] of [['site','off'],['mid','random'],['duel','random']] as const){
   const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap,botMovement,combatMode:'gunfight',seed:9})),recorder=new ReplayRecorder(sim);sim.running=true;
   for(let n=0;n<1200;n++)sim.step(DT,{...emptyInput(),strafe:n%90<40?1:n%90<45?-1:0,fire:n%30<2,firePresses:n%30===0?1:0});
   expect((await new ReplayPlayer(recorder.finish()!).verify()).passed,practiceMap).toBe(true);
  }
 },60000);
 it('older rulesets move their bots as before',()=>{
  // Taken on 13.30, before footwork-v20 existed.
  for(const [rules,practiceMap,botMovement,checksum] of PINNED){
   const sim=new Simulation('free','rifleA',sanitizeSettings({...DEFAULT_SETTINGS,practiceMap,botMovement,combatMode:'gunfight',exposureEnabled:false,seed:20}),{},rules);sim.running=true;
   for(let i=0;i<120*15;i++)sim.step(DT,{...emptyInput(),strafe:i%240<100?1:i%240<200?-1:0,fire:i%90<20,firePresses:i%90===0?1:0});
   expect(simulationChecksum(sim),`${rules} ${practiceMap}`).toBe(checksum);
  }
 },60000);
});
const PINNED=[
 ['combat-v18','site','off','4f681a65ad9e0a0f'],['combat-v18','mid','random','416e6b645cd55c3e'],['combat-v18','duel','random','402b4a03cd64c629'],
 ['stance-v19','site','off','7b98594586b7004f'],['stance-v19','mid','random','887a6136615755de'],['stance-v19','duel','random','2014672b8be30729'],
] as const;
