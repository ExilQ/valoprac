import {describe,it,expect} from 'vitest';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {ReplayRecorder} from '../engine/replay/recording';
import {ReplayPlayer} from '../engine/replay/playback';
import {DEFAULT_FLASH_OPTIONS,FLASH_ABOVE_CUE_DEGREES,FLASH_SIDE_CUE_DEGREES,FLASH_BELOW_CLEARANCE_METERS,type FlashCue,type FlashOptions} from '../training/exercises/types';
import {flashCueTitle} from '../ui/ExerciseTraining';

// 13.10 content: in the full mix a vertical dodge leaves the view pitched, and the next side cue was placed level with
// the horizon, 60° round the world's up axis. From a view pitched 45° it then started 69° away (an easier cue) and
// was labelled above or below. A full-mix side cue now turns about the view's own up axis: it starts 60° beside the
// view at any pitch, reads as left or right, and stays over the floor.
const DT=1/120,DEG=180/Math.PI;
const angle=(a:{x:number,y:number,z:number},b:{x:number,y:number,z:number})=>Math.acos(Math.max(-1,Math.min(1,a.x*b.x+a.y*b.y+a.z*b.z)))*DEG;
type Cue=FlashCue&{source:{x:number,y:number,z:number}};
/** The player dodges each cue and leaves the view there: vertical cues pitch it, side and front cues turn it. */
function run(seed:number){
 const options:FlashOptions={...DEFAULT_FLASH_OPTIONS,cueDirection:'all',turnThresholdDegrees:80};
 const s=new Simulation('free','rifleA',{...structuredClone(DEFAULT_SETTINGS),seed},{exercise:options}),recorder=new ReplayRecorder(s);s.running=true;
 const gain=s.settings.sensitivity*s.settings.degreesPerCount,cues:Cue[]=[];let turned=0;
 for(let n=0;n<7200;n++){const cue=s.exercise!.currentCue as Cue|null;
  if(cue&&cue.id!==turned&&s.time-cue.cueTime>=.25-1e-9){turned=cue.id;cues.push(structuredClone(cue));
   const t=flashCueTitle(cue),pitch=s.viewPitch*DEG;
   // Vertical dodges stack: the view runs up to the pitch limit and stays there until a cue sends it back.
   const [yaw,dp]=t.startsWith('위쪽')?[0,-50]:t.startsWith('아래쪽')?[0,50]:t.startsWith('오른쪽')?[45,0]:t.startsWith('왼쪽')?[-45,0]:[110,0];
   void pitch;s.look(-yaw/gain,-dp/gain);}
  s.step(DT,emptyInput());}
 return {cues,recorder,floor:s.movement.position.y,report:s.exercise!.snapshot()};
}
describe('13.10 flash full mix: side cues beside a pitched view',()=>{
 it('starts every side cue 60° beside the view, labelled left or right, over the floor',async()=>{
  let pitched=0;
  for(const seed of [1,2,3,4]){const {cues,floor,recorder,report}=run(seed);
   for(const c of cues){const t=flashCueTitle(c);
    expect(c.source.y-floor).toBeGreaterThan(FLASH_BELOW_CLEARANCE_METERS-1e-6);
    if(!c.sourceDirection||!/^(왼쪽|오른쪽)/.test(t))continue;
    expect(angle(c.initialDirection,c.sourceDirection)).toBeCloseTo(FLASH_SIDE_CUE_DEGREES,6);
    if(Math.abs(Math.asin(c.initialDirection.y)*DEG)>20)pitched++;}
   // Every cue that is not a front cue starts 60° beside or 40° over or under the view, and is labelled so. A view
   // left near the 85° pitch limit used to clamp an above or below cue onto itself (0.2° away, labelled a side cue).
   for(const c of cues)if(c.sourceDirection){const a=angle(c.initialDirection,c.sourceDirection),t=flashCueTitle(c);
    const side=Math.abs(a-FLASH_SIDE_CUE_DEGREES)<1e-6;expect(side||Math.abs(a-FLASH_ABOVE_CUE_DEGREES)<1e-6,`start ${a}°`).toBe(true);
    expect(t).toMatch(side?/^(왼쪽|오른쪽)/:/^(위쪽|아래쪽)/);}
   // Scoring is covered in flash-all-cue-1306: near the pitch limit a yaw turn barely moves this player's view.
   expect(report.flash!.events.length).toBeGreaterThan(20);
   if(seed===1)expect((await new ReplayPlayer(recorder.finish()!).verify()).passed).toBe(true);}
  // The dodges really left the view pitched for a good share of the side cues.
  expect(pitched).toBeGreaterThan(10);
 },60000);
 it('labels a cue by the start view frame',()=>{
  const p=45/DEG,v={x:0,y:Math.sin(p),z:-Math.cos(p)};
  // 60° to the right about the pitched view's up axis: higher than the horizon, level on the screen.
  const right={x:Math.sin(60/DEG),y:v.y*Math.cos(60/DEG),z:v.z*Math.cos(60/DEG)};
  expect(flashCueTitle({initialDirection:v,sourceDirection:right})).toBe('오른쪽 신호 · 왼쪽으로 돌리세요');
  // A level side cue (the other settings) beside a view pitched 29° up reads as a side cue, not a below cue.
  const q=29/DEG,w={x:0,y:Math.sin(q),z:-Math.cos(q)};
  expect(flashCueTitle({initialDirection:w,sourceDirection:{x:-Math.sin(60/DEG),y:0,z:-Math.cos(60/DEG)}})).toBe('왼쪽 신호 · 오른쪽으로 돌리세요');
 });
});
