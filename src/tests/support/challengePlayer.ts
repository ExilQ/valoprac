import {Vector3} from 'three';
import {captureReplayFrame} from '../../engine/replay/playback';
import {ReplayRecorder} from '../../engine/replay/recording';
import type {ReplayRecording} from '../../engine/replay/types';
import {angularGain} from '../../engine/input/sensitivity';
import {Simulation} from '../../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../../config/settings';
import {emptyInput,type Settings} from '../../engine/types';
import {challengeSettings,challengeTask,type ChallengeDay} from '../../ranking/challenge';

const DEG=Math.PI/180,wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
/** hand: sees late, sweeps with a speed that rises and falls, lands a little off. program: jumps onto the exact middle the step it fires. */
export type Aimer='hand'|'program';
/**
 * Plays one run of the day's challenge the way the page does: the mouse arrives as look commands, a picture is shown
 * every other step, and a click is judged against the last one shown.
 */
export function playChallenge(day:ChallengeDay,seed:number,{aimer='hand',luck=1,personal={},walk=false,before}:
 {aimer?:Aimer;luck?:number;personal?:Partial<Settings>;walk?:boolean;before?:(sim:Simulation,tick:number)=>void}={}):{recording:ReplayRecording;sim:Simulation}{
 const task=challengeTask(day.task)!,settings={...structuredClone(DEFAULT_SETTINGS),...personal,...challengeSettings(task,seed)} as Settings;
 const sim=new Simulation('free',task.weapon,settings,task.options,day.rules);sim.renderedTargets.attach();
 const recorder=new ReplayRecorder(sim);sim.running=true;
 let k=luck*7919%2147483646+1;const u=()=>{k=k*48271%2147483647;return k/2147483647;},g=()=>Math.sqrt(-2*Math.log(u()+1e-12))*Math.cos(2*Math.PI*u());
 const head=new Vector3();let target=-1,generation=-1,start=0,length=0,ex=0,ey=0,from={yaw:0,pitch:0},frame=0,ready=0;
 const turnTo=(yaw:number,pitch:number)=>{const per=angularGain(sim.settings,sim.ads,sim.weapon.profile.adsZoom)*DEG;sim.look(-wrap(yaw-sim.yaw)/per,-(pitch-sim.pitch)/per);};
 for(let tick=0;tick<120*70&&!sim.completed;tick++){
  before?.(sim,tick);
  const now=sim.time,stamp=1000+tick*1000/120,input=emptyInput();
  if(tick%2===0)captureReplayFrame(sim,++frame,stamp,.5,sim.ticks);
  const plan=()=>{start=now+(aimer==='program'?.02:.2+.07*Math.abs(g()));length=aimer==='program'?0:.14+.12*u();
   ex=aimer==='program'?0:g()*.22;ey=aimer==='program'?0:g()*.17;from={yaw:sim.yaw,pitch:sim.pitch};};
  const held=sim.targets[target];
  if(!held?.enabled||!held.active||held.generation!==generation){
   target=-1;let best=Infinity;
   for(const t of sim.targets)if(t.enabled&&t.active){t.headPosition(head);
     const a=Math.abs(wrap(Math.atan2(sim.movement.position.x-head.x,sim.movement.position.z-head.z)-sim.yaw));if(a<best){best=a;target=t.id;}}
   if(target>=0){generation=sim.targets[target].generation;plan();}
  }
  if(target>=0&&now>=start){
   sim.targets[target].headPosition(head);const m=sim.movement,r=sim.weapon.recoil,dx=head.x-m.position.x,dy=head.y-(m.position.y+m.eyeHeight),dz=head.z-m.position.z;
   const yaw=Math.atan2(-dx,-dz)+(ex-r.yaw)*DEG,pitch=Math.atan2(dy,Math.hypot(dx,dz))+(ey-r.pitch)*DEG;
   const x=length?Math.min(1,(now-start)/length):1,share=x*x*x*(10-15*x+6*x*x);
   turnTo(from.yaw+wrap(yaw-from.yaw)*share,from.pitch+(pitch-from.pitch)*share);
   if(x>=1&&now>=ready){sim.captureFireView(stamp);input.fire=true;input.firePresses=1;ready=now+(task.weapon==='sheriff'?.45:.24);if(aimer==='hand')plan();}
  }
  if(walk)input.forward=1;
  sim.step(1/120,input);sim.clearFireView();
 }
 const recording=recorder.finish();if(!recording)throw new Error('no recording: '+recorder.status.reason);
 return {recording,sim};
}
