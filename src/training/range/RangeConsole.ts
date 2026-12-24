import {Box3,Vector3} from 'three';
import type {Obstacle} from '../../engine/collision/environment';
import {registerStaticObstacles} from '../../engine/collision/StaticBroadphase';
import type {Behavior,Settings} from '../../engine/types';
import {SeededRandom} from '../../engine/simulation/random';

/**
 * 13.14 range console: a waist-high ledge on the free range's boundary line
 * with a panel of buttons in its middle. Shooting a button changes a setting
 * or starts a 30-kill flick drill, so the player never leaves the range.
 *
 * The console is an initial session condition (SimulationOptions.rangeConsole),
 * so recordings made before it replay on the open range as they were.
 */
export const RANGE_CONSOLE_VERSION=1;
export type FlickDifficulty='easy'|'normal'|'hard';
export type RangeConsoleButtonId='sens-down-coarse'|'sens-down'|'sens-up'|'sens-up-coarse'|'targets-down'|'targets-up'|'distance-down'|'distance-up'
 |'flick-easy'|'flick-normal'|'flick-hard'|'flick-stop'|'strafe'|'head-only'|'infinite-magazine'|'reset-targets';

/** Ledge across the whole range on the old boundary line (z = 0). */
export const RANGE_LEDGE={xMin:-12,xMax:12,zMin:-.2,zMax:.2,height:.8} as const;
/** Panel on top of the ledge, centred left to right, buttons facing the player (+z). */
export const RANGE_PANEL={xMin:-3.2,xMax:3.2,yMin:RANGE_LEDGE.height,yMax:1.3,zMin:.06,zMax:.2,header:.1} as const;
export const RANGE_CONSOLE_COLUMNS=8;
export const RANGE_CONSOLE_ROWS=2;
/** Free targets stay this far behind the ledge so they never stand inside it. */
export const RANGE_CONSOLE_TARGET_Z=-1.2;
export const RANGE_CONSOLE_BUTTONS:readonly (readonly RangeConsoleButtonId[])[]=Object.freeze([
 Object.freeze(['sens-down-coarse','sens-down','sens-up','sens-up-coarse','targets-down','targets-up','distance-down','distance-up'] as const),
 Object.freeze(['flick-easy','flick-normal','flick-hard','flick-stop','strafe','head-only','infinite-magazine','reset-targets'] as const)
]);
export const FLICK_KILLS=30;
export interface FlickProfile {label:string;size:number;lifetime:number;gap:number;halfWidth:number;nearest:number;farthest:number;shift:number;}
/** Easy: big, close and patient targets. Hard: small, far, quick to vanish. */
export const FLICK_PROFILES:Readonly<Record<FlickDifficulty,FlickProfile>>=Object.freeze({
 easy:Object.freeze({label:'쉬움',size:1.2,lifetime:3,gap:.45,halfWidth:5.5,nearest:9,farthest:14,shift:2.5}),
 normal:Object.freeze({label:'중간',size:1,lifetime:2,gap:.35,halfWidth:8.5,nearest:11,farthest:20,shift:3.5}),
 hard:Object.freeze({label:'어려움',size:.8,lifetime:1.3,gap:.25,halfWidth:10.5,nearest:13,farthest:26,shift:4.5})
});
const PLAYER_Z=5;
const DIFFICULTY_BY_BUTTON:Partial<Record<RangeConsoleButtonId,FlickDifficulty>>={'flick-easy':'easy','flick-normal':'normal','flick-hard':'hard'};

function solid(xMin:number,yMin:number,zMin:number,xMax:number,yMax:number,zMax:number,surfaceId:'concrete'|'reinforced',color:number):Obstacle{
 return{box:new Box3(new Vector3(xMin,yMin,zMin),new Vector3(xMax,yMax,zMax)),color,kind:'cover',material:surfaceId,surfaceId};
}
/** The panel does not let rounds through: a button press never hits a target behind it. */
const CONSOLE_OBSTACLES:readonly Obstacle[]=Object.freeze([
 solid(RANGE_LEDGE.xMin,0,RANGE_LEDGE.zMin,RANGE_LEDGE.xMax,RANGE_LEDGE.height,RANGE_LEDGE.zMax,'concrete',0x56636a),
 solid(RANGE_PANEL.xMin,RANGE_PANEL.yMin,RANGE_PANEL.zMin,RANGE_PANEL.xMax,RANGE_PANEL.yMax,RANGE_PANEL.zMax,'reinforced',0x2b3439)
]);
const withConsole=new WeakMap<readonly Obstacle[],Obstacle[]>();
/** The map's obstacles plus the ledge and panel. One array per map, so the static index is built once. */
export function rangeConsoleObstacles(base:readonly Obstacle[]):Obstacle[]{
 let list=withConsole.get(base);
 if(!list){list=[...base,...CONSOLE_OBSTACLES];registerStaticObstacles(list);withConsole.set(base,list);}
 return list;
}
export interface ButtonRect {id:RangeConsoleButtonId;row:number;column:number;xMin:number;xMax:number;yMin:number;yMax:number;}
/** Button rectangles on the panel face, in world metres. Row 0 sits under the header strip. */
export function rangeConsoleLayout():ButtonRect[]{
 const width=(RANGE_PANEL.xMax-RANGE_PANEL.xMin)/RANGE_CONSOLE_COLUMNS,height=(RANGE_PANEL.yMax-RANGE_PANEL.yMin-RANGE_PANEL.header)/RANGE_CONSOLE_ROWS;
 return RANGE_CONSOLE_BUTTONS.flatMap((row,r)=>row.map((id,c)=>{const top=RANGE_PANEL.yMax-RANGE_PANEL.header-r*height;
  return{id,row:r,column:c,xMin:RANGE_PANEL.xMin+c*width,xMax:RANGE_PANEL.xMin+(c+1)*width,yMin:top-height,yMax:top};}));
}
const LAYOUT=rangeConsoleLayout();
/** The button under an impact point on the panel's front face, if any. */
export function rangeConsoleButtonAt(point:{x:number;y:number;z:number}):RangeConsoleButtonId|null{
 if(Math.abs(point.z-RANGE_PANEL.zMax)>.02)return null;
 for(const b of LAYOUT)if(point.x>=b.xMin&&point.x<b.xMax&&point.y>=b.yMin&&point.y<b.yMax)return b.id;
 return null;
}
const round=(value:number)=>Math.round(value*1000)/1000;
const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
export const strafeOn=(s:Pick<Settings,'behavior'>)=>s.behavior!=='stationary';
/** The settings a button writes. Values are absolute, so applying a patch twice changes nothing. */
export function rangeConsolePatch(id:RangeConsoleButtonId,s:Settings):Partial<Settings>|null{
 switch(id){
  case 'sens-down-coarse':return{sensitivity:clamp(round(s.sensitivity-.05),.01,5)};
  case 'sens-down':return{sensitivity:clamp(round(s.sensitivity-.01),.01,5)};
  case 'sens-up':return{sensitivity:clamp(round(s.sensitivity+.01),.01,5)};
  case 'sens-up-coarse':return{sensitivity:clamp(round(s.sensitivity+.05),.01,5)};
  case 'targets-down':return{targetCount:clamp(s.targetCount-1,1,12)};
  case 'targets-up':return{targetCount:clamp(s.targetCount+1,1,12)};
  case 'distance-down':return{targetDistance:clamp(s.targetDistance-2,5,32)};
  case 'distance-up':return{targetDistance:clamp(s.targetDistance+2,5,32)};
  case 'strafe':return{behavior:strafeOn(s)?'stationary':'strafe'};
  case 'head-only':return{eliminationRule:s.eliminationRule==='head'?'damage':'head'};
  case 'infinite-magazine':return{infiniteMagazine:!s.infiniteMagazine};
  default:return null;
 }
}
export interface FlickRun {difficulty:FlickDifficulty;startedAt:number;kills:number;timeouts:number;shots:number;hits:number;lastX:number;}
export interface FlickResult {difficulty:FlickDifficulty;seconds:number;kills:number;timeouts:number;shots:number;hits:number;}
export interface RangeConsoleSnapshot {
 sensitivity:number;targets:number;distance:number;strafe:boolean;headOnly:boolean;infiniteMagazine:boolean;
 flick:{difficulty:FlickDifficulty;kills:number;goal:number;seconds:number;timeouts:number}|null;result:FlickResult|null;pressed:RangeConsoleButtonId|null;pressedAge:number;
}
export interface RangeConsolePress {patch:Partial<Settings>|null;resetTargets:boolean;}
/** Console state the simulation owns: the flick run, its last result and the last press. */
export class RangeConsole {
 flick:FlickRun|null=null;result:FlickResult|null=null;pressed:RangeConsoleButtonId|null=null;pressedAt=-100;presses=0;
 private readonly rng:SeededRandom;
 constructor(seed:number){this.rng=new SeededRandom((seed^0x7A9C1)>>>0);}
 press(id:RangeConsoleButtonId,s:Settings,time:number):RangeConsolePress{
  this.pressed=id;this.pressedAt=time;this.presses++;
  const difficulty=DIFFICULTY_BY_BUTTON[id];
  if(difficulty){this.flick={difficulty,startedAt:time,kills:0,timeouts:0,shots:0,hits:0,lastX:0};return{patch:null,resetTargets:true};}
  if(id==='flick-stop'){const running=!!this.flick;this.flick=null;return{patch:null,resetTargets:running};}
  if(id==='reset-targets')return{patch:null,resetTargets:true};
  return{patch:rangeConsolePatch(id,s),resetTargets:false};
 }
 get profile(){return this.flick?FLICK_PROFILES[this.flick.difficulty]:null;}
 /** Only one target is out during a flick run. */
 targetEnabled(id:number){return id===0;}
 behavior(s:Pick<Settings,'behavior'>):Behavior{return strafeOn(s)?'strafe':'stationary';}
 get respawnDelay(){return this.profile?.gap??0;}
 /** Next flick target: across the lane from the last one, inside the profile's band. */
 placement(accept:(x:number,z:number)=>boolean):{x:number;z:number}{
  const run=this.flick!,p=FLICK_PROFILES[run.difficulty];let x=0,z=PLAYER_Z-p.nearest;
  for(let attempt=0;attempt<24;attempt++){
   x=this.rng.range(-p.halfWidth,p.halfWidth);z=PLAYER_Z-this.rng.range(p.nearest,p.farthest);
   if(Math.abs(x-run.lastX)>=p.shift&&accept(x,z))break;
  }
  run.lastX=x;return{x,z};
 }
 expired(spawnAt:number,time:number){const p=this.profile;return!!p&&time-spawnAt>=p.lifetime;}
 timedOut(){if(this.flick)this.flick.timeouts++;}
 shot(hit:boolean){if(!this.flick)return;this.flick.shots++;if(hit)this.flick.hits++;}
 /** Counts a kill; true when the run reached its goal and the range should return to normal. */
 killed(time:number){
  const run=this.flick;if(!run)return false;run.kills++;
  if(run.kills<FLICK_KILLS)return false;
  this.result={difficulty:run.difficulty,seconds:time-run.startedAt,kills:run.kills,timeouts:run.timeouts,shots:run.shots,hits:run.hits};this.flick=null;return true;
 }
 snapshot(s:Settings,time:number):RangeConsoleSnapshot{
  const run=this.flick;
  return{sensitivity:s.sensitivity,targets:s.targetCount,distance:s.targetDistance,strafe:strafeOn(s),headOnly:s.eliminationRule==='head',infiniteMagazine:s.infiniteMagazine,
   flick:run?{difficulty:run.difficulty,kills:run.kills,goal:FLICK_KILLS,seconds:time-run.startedAt,timeouts:run.timeouts}:null,result:this.result?{...this.result}:null,
   pressed:this.pressed,pressedAge:time-this.pressedAt};
 }
}
