import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {DEFAULT_SETTINGS} from '../config/settings';
import {ReplayPlayer} from '../engine/replay/playback';
import {ReplayRecorder} from '../engine/replay/recording';
import {Simulation} from '../engine/simulation/Simulation';
import {obstaclesFor} from '../engine/tactical/map';
import {emptyInput,type Settings} from '../engine/types';
import {validateSessionOptions} from '../training/platform/SessionOptions';
import {FLICK_KILLS,FLICK_PROFILES,RANGE_PANEL,rangeConsoleButtonAt,rangeConsoleLayout,rangeConsolePatch,type RangeConsoleButtonId} from '../training/range/RangeConsole';
import {rangeConsoleLabel,rangeConsoleStatus} from '../engine/rendering/RangeConsoleView';
import {angularGain} from '../engine/input/sensitivity';

const settings=(patch:Partial<Settings>={}):Settings=>({...structuredClone(DEFAULT_SETTINGS),behavior:'stationary',targetCount:3,targetDistance:20,...patch});
const consoleRange=(patch:Partial<Settings>={})=>{const s=new Simulation('free','rifleA',settings(patch),{rangeConsole:1});s.running=true;return s;};
const eye=(s:Simulation)=>new Vector3(s.movement.position.x,s.movement.position.y+s.movement.eyeHeight,s.movement.position.z);
function aim(s:Simulation,point:Vector3){const d=point.clone().sub(eye(s)).normalize();s.yaw=Math.atan2(-d.x,-d.z);s.pitch=Math.asin(d.y);}
function settle(s:Simulation,seconds=.8){for(let i=0;i<Math.round(seconds*120);i++)s.step(1/120,emptyInput());}
function fire(s:Simulation){const before=s.shots.length;s.step(1/120,{...emptyInput(),fire:true,firePresses:1});expect(s.shots.length).toBe(before+1);return s.shots[s.shots.length-1];}
function press(s:Simulation,id:RangeConsoleButtonId){const b=rangeConsoleLayout().find(button=>button.id===id)!;
  aim(s,new Vector3((b.xMin+b.xMax)/2,(b.yMin+b.yMax)/2,RANGE_PANEL.zMax));const shot=fire(s);settle(s);return shot;}

describe('13.14 free-range console',()=>{
 it('is an initial session option that only the live free range accepts',()=>{
  expect(validateSessionOptions({rangeConsole:1})).toEqual({rangeConsole:1});
  expect(()=>validateSessionOptions({rangeConsole:2})).toThrow();
  expect(()=>validateSessionOptions({rangeConsole:1,exercise:'reaction'})).toThrow();
  const plain=new Simulation('free','rifleA',settings());
  expect(plain.rangeConsole).toBeNull();
  expect(plain.obstacles).toBe(obstaclesFor('range',plain.mapGeometry));
  const range=consoleRange();
  expect(range.rangeConsole).not.toBeNull();
  expect(range.obstacles.length).toBe(plain.obstacles.length+2);
  const tactical=new Simulation('free','rifleA',settings({practiceMap:'tactical'}),{rangeConsole:1});
  expect(tactical.rangeConsole).toBeNull();
 });
 it('keeps free targets behind the ledge',()=>{
  const s=consoleRange({targetDistance:5,targetCount:4});
  for(const t of s.targets.filter(t=>t.enabled))expect(t.position.z).toBeLessThanOrEqual(-1.2);
 });
 it('writes absolute, clamped settings so a repeated patch changes nothing',()=>{
  const base=settings({sensitivity:.35,targetCount:12,targetDistance:5});
  expect(rangeConsolePatch('sens-up',base)).toEqual({sensitivity:.36});
  expect(rangeConsolePatch('sens-down-coarse',{...base,sensitivity:.03})).toEqual({sensitivity:.01});
  expect(rangeConsolePatch('targets-up',base)).toEqual({targetCount:12});
  expect(rangeConsolePatch('distance-down',base)).toEqual({targetDistance:5});
  expect(rangeConsolePatch('strafe',base)).toEqual({behavior:'strafe'});
  expect(rangeConsolePatch('flick-easy',base)).toBeNull();
  expect(rangeConsoleButtonAt({x:0,y:1,z:RANGE_PANEL.zMax-.2})).toBeNull();
 });
 it('changes a setting when its button is shot, and the panel stops the round',()=>{
  const s=consoleRange(),saved:Partial<Settings>[]=[];s.onRangeConsole=patch=>saved.push(patch);
  const shot=press(s,'sens-up');
  expect(shot.hit).toBe('wall');expect(shot.targetId).toBeNull();
  expect(s.settings.sensitivity).toBeCloseTo(.36,10);
  press(s,'sens-up-coarse');
  expect(s.settings.sensitivity).toBeCloseTo(.41,10);
  expect(saved).toEqual([{sensitivity:.36},{sensitivity:.41}]);
  press(s,'targets-down');
  expect(s.settings.targetCount).toBe(2);expect(s.targets.filter(t=>t.enabled)).toHaveLength(2);
  press(s,'strafe');
  expect(s.settings.behavior).toBe('strafe');expect(s.targets[0].behavior).toBe('strafe');
  press(s,'head-only'); // 13.25: off means body damage counts, not one-hit kills.
  expect(s.settings.eliminationRule).toBe('damage');
  expect(s.stats.eliminations).toBe(0);
  const snapshot=s.rangeConsole!.snapshot(s.settings,s.time);
  expect(rangeConsoleLabel('strafe',snapshot)).toEqual(['좌우 이동','켬']);
  expect(rangeConsoleStatus(snapshot)[0]).toBe('감도 0.41 · 표적 2개 · 거리 20m');
 });
 it('runs a 30-kill flick drill on one target and then returns the range',()=>{
  const s=consoleRange({targetSize:1,infiniteMagazine:true});
  press(s,'flick-hard');
  expect(s.rangeConsole!.flick?.difficulty).toBe('hard');
  expect(s.targets.filter(t=>t.enabled).map(t=>t.id)).toEqual([0]);
  const target=s.targets[0],head=new Vector3();
  expect(target.scale).toBe(FLICK_PROFILES.hard.size);
  const xs=new Set<number>();
  for(let guard=0;s.rangeConsole!.flick&&guard<400;guard++){
   if(!target.active){s.step(1/120,emptyInput());continue;}
   xs.add(Math.round(target.position.x*10));
   target.headPosition(head);aim(s,head);fire(s);settle(s,.5);
  }
  expect(s.rangeConsole!.flick).toBeNull();
  expect(s.rangeConsole!.result).toMatchObject({difficulty:'hard',kills:FLICK_KILLS});
  expect(s.rangeConsole!.result!.seconds).toBeGreaterThan(0);
  expect(xs.size).toBeGreaterThan(10);
  expect(s.targets.filter(t=>t.enabled)).toHaveLength(3);
  expect(rangeConsoleStatus(s.rangeConsole!.snapshot(s.settings,s.time))[1]).toMatch(/^플릭 어려움 완료/);
 });
 it('counts a flick target that times out and can be stopped',()=>{
  const s=consoleRange();
  press(s,'flick-easy');
  settle(s,FLICK_PROFILES.easy.lifetime+.2);
  expect(s.rangeConsole!.flick!.timeouts).toBeGreaterThanOrEqual(1);
  press(s,'flick-stop');
  expect(s.rangeConsole!.flick).toBeNull();
  expect(s.targets.filter(t=>t.enabled)).toHaveLength(3);
 });
 it('replays a console session with its presses and flick kills',async()=>{
  const s=new Simulation('free','rifleA',settings(),{rangeConsole:1}),recorder=new ReplayRecorder(s);s.running=true;
  // Replays only see aim that arrives through look(), so this test turns the view with mouse counts.
  const look=(point:Vector3)=>{for(let pass=0;pass<4;pass++){const d=point.clone().sub(eye(s)).normalize(),gain=angularGain(s.settings,s.ads,s.weapon.profile.adsZoom)*Math.PI/180;
   s.look(-(Math.atan2(-d.x,-d.z)-s.yaw)/gain,-(Math.asin(d.y)-s.pitch)/gain);}};
  const button=(id:RangeConsoleButtonId)=>{const b=rangeConsoleLayout().find(entry=>entry.id===id)!;
   look(new Vector3((b.xMin+b.xMax)/2,(b.yMin+b.yMax)/2,RANGE_PANEL.zMax));fire(s);settle(s);};
  button('sens-down');button('strafe');button('flick-normal');
  expect(s.settings.sensitivity).toBeCloseTo(.34,10);expect(s.rangeConsole!.flick?.difficulty).toBe('normal');
  const head=new Vector3();
  for(let i=0;i<4;i++){for(let wait=0;wait<240&&!s.targets[0].active;wait++)s.step(1/120,emptyInput());
   s.targets[0].headPosition(head);look(head);fire(s);settle(s,.2);}
  expect(s.rangeConsole!.flick!.shots).toBe(4);
  const record=recorder.finish()!;
  expect(record.header.initial.options).toEqual({rangeConsole:1});
  const player=new ReplayPlayer(record);
  expect(player.simulation.rangeConsole).not.toBeNull();
  expect(await player.verify()).toMatchObject({passed:true});
 });
});
