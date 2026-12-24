/** Watches a real-time 1:1 again: my eyes, the other player's eyes or from above, with what each round shows. */
import {useEffect,useMemo,useRef,useState} from 'react';
import {ConeGeometry,Mesh,MeshBasicMaterial,Plane,Vector3} from 'three';
import {useApp} from '../app/store';
import {message} from '../i18n/locale';
import {automaticGraphicsPatch} from '../config/graphicsPolicy';
import {ALL_WEAPONS} from '../config/weapons';
import {RangeRenderer} from '../engine/rendering/RangeRenderer';
import type {ReplayEvent} from '../engine/replay/types';
import type {WeaponId} from '../engine/types';
import {decodeMatch,encodeMatch,matchDuration,type MatchRecording} from '../versus/replay/format';
import {firstWins,matchRounds,MatchPlayer,type RoundInsight} from '../versus/replay/playback';
import {MatchStage,type MatchCamera} from '../versus/replay/stage';
import {ReplaySights} from './ReplaySights';
import {TrainingMapPlan} from './TrainingMapPlan';
import {RulesSummary} from './VersusRules';
import {botViewCamera,inspectionCamera,inspectionCutawayHeight,ReplayTransport,REPLAY_SPEEDS,replayTime,timelineMarkers} from './replayTransport';
import './homeUtility.css';
import './replayViewer.css';

const CAMERAS:readonly {id:MatchCamera;label:string}[]=[{id:'first-person',label:'내 시점'},{id:'opponent',label:'상대 시점'},{id:'top-down',label:'위에서 보기'}];
const WHO={me:'나',foe:'상대',both:'거의 동시'} as const;
/** Start a little before what a round button points at (s). */
const LEAD=1;

/** Round ends and hits; the hit that ended a round would cover the round's own mark. */
function matchEvents(r:MatchRecording):ReplayEvent[]{
 return [...r.rounds.map((round,i):ReplayEvent=>({time:round.end,kind:round.won?'kill':'death',label:message(round.won?'match.roundWon':'match.roundLost',{round:i+1})})),
  ...r.shots.filter(s=>s.zone!=='miss'&&!r.rounds.some(round=>Math.abs(round.end-s.time)<.1))
   .map((s):ReplayEvent=>({time:s.time,kind:'shot',label:s.mine?'내 사격 명중':'상대 사격 명중'}))].sort((a,b)=>a.time-b.time);
}
interface Shown {
 time:number;playing:boolean;ready:boolean;weapon:WeaponId;aim:number;zoom:number;health:number;alive:boolean;reloading:boolean;foeWeapon:WeaponId;foeAlive:boolean;foePlaying:boolean;}
function shownState(stage:MatchStage,transport:ReplayTransport|null,ready:boolean):Shown{
 const {me,foe}=stage;
 return {time:transport?.time??0,playing:transport?.playing??false,ready,weapon:me.weapon,aim:me.aim,zoom:me.zoom,health:me.health,alive:me.alive,reloading:me.reloading,
  foeWeapon:foe.weapon,foeAlive:foe.alive,foePlaying:foe.playing};
}

export function MatchReplayViewer({recording,initialTime=0,onClose}:{recording:MatchRecording;initialTime?:number;onClose?:()=>void}){
 const settings=useApp(s=>s.settings),host=useRef<HTMLDivElement>(null);
 const transport=useRef<ReplayTransport|null>(null),cameraRef=useRef<MatchCamera>('first-person'),jumped=useRef(true);
 const display=useMemo(()=>({...settings,autoGraphics:true}),[settings]);
 // A stage has bodies and weapons but no picture yet, so it can also answer who could see whom.
 const stage=useMemo(()=>new MatchStage(recording,display),[recording]);
 const rounds=useMemo(()=>matchRounds(recording,stage.visible),[stage]);
 const duration=matchDuration(recording),markers=useMemo(()=>timelineMarkers(matchEvents(recording),duration),[recording]);
 const [camera,setCamera]=useState<MatchCamera>('first-person'),[speed,setSpeed]=useState(1);
 const [problem,setMessage]=useState(''),[ui,setUi]=useState<Shown>(()=>shownState(stage,null,false));
 useEffect(()=>{
  if(!host.current)return;let disposed=false,frame=0,last=0,published=0,drawn='';
  const player=new MatchPlayer(recording),t=transport.current=new ReplayTransport(player,duration,player.ticks);
  let r:RangeRenderer;
  try{r=new RangeRenderer(host.current,stage.simulation,display,{recordFrames:false});}
  catch{setMessage('그래픽을 준비하지 못했습니다. 하드웨어 가속 설정을 확인하세요.');return;}
  r.applySettings({...display,...automaticGraphicsPatch(display,r.capabilities.recommendLow)});
  const cutaway=new Plane(new Vector3(0,-1,0),1e6);r.renderer.clippingPlanes=[cutaway];r.scene.fog=null;
  const cone=new ConeGeometry(.23,.6,3),arrows=[0x8ac9c5,0xef5261].map(color=>{const a=new Mesh(cone,new MeshBasicMaterial({color,depthTest:false,transparent:true,opacity:.9}));
   a.rotation.order='YXZ';a.rotation.x=-Math.PI/2;a.renderOrder=1000;r.scene.add(a);return a;});
  const publish=()=>setUi(shownState(stage,t,r.preparationReady));
  const draw=(now:number)=>{
   if(disposed)return;const elapsed=last?(now-last)/1000:0;last=now;frame=requestAnimationFrame(draw);
   if(!r.preparationReady)return;
   try{
    t.advance(elapsed);
    const view=cameraRef.current,s=stage.simulation,key=`${t.time}|${view}|${r.camera.aspect}`;
    if(key!==drawn||r.drawRequested||jumped.current){
     drawn=key;s.running=t.playing;
     if(jumped.current)r.clearImpacts();
     const shots=stage.show(t.time,view,jumped.current);jumped.current=false;
     const foe=stage.opponentView();
     r.inspectionCamera=view==='opponent'?botViewCamera(foe.eye,s.movement.position,foe.direction)
      :view==='top-down'?inspectionCamera(s.movement.position,view,{targets:[s.targets[0].position],aspect:r.camera.aspect}):null;
     r.hiddenTarget=view==='opponent'?0:null;cutaway.constant=view==='top-down'?inspectionCutawayHeight(s.movement.position,s.targets):1e6;
     [stage.me,stage.foe].forEach((p,i)=>{const a=arrows[i];a.visible=view==='top-down'&&p.alive;a.position.set(p.position.x,p.position.y+.035,p.position.z);a.rotation.y=p.yaw;});
     for(const shot of shots)if(shot.mine&&view==='first-person'&&shot.weapon!=='knife')r.addShot(stage.ownShot(shot));
      else if(shot.weapon!=='knife')r.addDefenderShot(shot);
     r.render(1,elapsed,false,s.ads);
    }
    if(now-published>=100){published=now;publish();}
   }catch(error){console.error(error);t.pause();setMessage('재생을 중단했습니다. 창을 닫고 다시 열어 보세요.');cancelAnimationFrame(frame);}
  };
  void r.prepare().then(()=>{if(disposed)return;last=0;if(!document.hidden)t.play();publish();})
   .catch(()=>{if(!disposed)setMessage('그래픽을 준비하지 못했습니다. 하드웨어 가속 설정을 확인하세요.');});
  void t.seek(initialTime);jumped.current=true;frame=requestAnimationFrame(draw);
  const hide=()=>{if(document.hidden){t.pause();last=0;publish();}};document.addEventListener('visibilitychange',hide);
  return()=>{disposed=true;cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',hide);t.dispose();transport.current=null;
   for(const a of arrows){a.removeFromParent();a.material.dispose();}cone.dispose();r.dispose();};
 },[stage]);
 /** Jumps to `time`; a round button also starts playing. */
 const go=async(time:number,play=transport.current?.playing??false)=>{const t=transport.current;if(!t)return;
  if(await t.seek(time)){jumped.current=true;if(play)t.play();setUi(shown=>({...shown,time:t.time,playing:t.playing}));}};
 const toggle=()=>{const t=transport.current;if(!t)return;if(t.playing)t.pause();else if(t.time>=duration)void go(0,true);else t.play();setUi(shown=>({...shown,playing:t.playing}));};
 const look=(id:MatchCamera)=>{cameraRef.current=id;setCamera(id);jumped.current=true;};
 const current=rounds.find(x=>ui.time<=x.end)??rounds.at(-1)!,won=rounds.filter(x=>x.end<=ui.time&&x.won).length,lost=rounds.filter(x=>x.end<=ui.time&&!x.won).length;
 const down=camera==='opponent'?!ui.foeAlive:camera==='first-person'&&!ui.alive,state=down?' · 쓰러짐':camera==='opponent'&&!ui.foePlaying?' · 일시정지 중':'';
 return <section className="replay-viewer" aria-label="1:1 대결 리플레이">
  <header className="replay-heading"><div><h2>1:1 대결 리플레이</h2><RulesSummary setup={recording.setup}/></div>{onClose&&<button type="button" onClick={onClose}>닫기</button>}</header>
  <div className="replay-viewport"><div className="replay-canvas-host" ref={host}/>
   <span className="replay-viewport-label">{CAMERAS.find(c=>c.id===camera)!.label}{state}</span>
   {camera==='first-person'&&<ReplaySights weapon={ui.weapon} ads={ui.aim>.5} amount={ui.aim} zoom={ui.zoom} settings={settings}/>}
   {/* The other player's own crosshair never reaches this computer: a plain dot marks where it aimed. */}
   {camera==='opponent'&&<i className="match-aim-dot" aria-hidden="true"/>}
   {!ui.ready&&!problem&&<div className="replay-preparing" role="status">리플레이를 준비합니다…</div>}
  </div>
  <div className="replay-controls">
   <button type="button" disabled={!ui.ready} onClick={toggle}>{ui.playing?'일시정지':ui.time>=duration?'처음부터 재생':'재생'}</button>
   <label>재생 속도<select aria-label="리플레이 재생 속도" value={speed} onChange={e=>{const value=+e.target.value;transport.current?.setSpeed(value);setSpeed(value);}}>
    {REPLAY_SPEEDS.map(n=><option key={n} value={n}>{n}배</option>)}</select></label>
   {CAMERAS.map(c=><button key={c.id} type="button" aria-pressed={camera===c.id} onClick={()=>look(c.id)}>{c.label}</button>)}
   <span className="replay-clock"><strong>{replayTime(ui.time)}</strong> / {replayTime(duration)}</span>
  </div>
  <div className="replay-timeline"><input type="range" aria-label="리플레이 시간 탐색" min={0} max={duration} step={1/30} value={ui.time} onChange={e=>{void go(+e.target.value);}}/>
   <div className="replay-marker-track">{markers.map(m=><button type="button" key={m.id} className="replay-marker" data-kind={m.kind} style={{left:`${m.percent}%`}}
    title={`${m.label} · ${replayTime(m.time)}`} aria-label={`${m.label} ${replayTime(m.time)}로 이동`} onClick={()=>{void go(Math.max(0,m.time-LEAD));}}/>)}</div></div>
  <div className="replay-summary"><span>라운드<strong>{current.index}</strong></span><span>점수<strong data-locale="literal">{won} : {lost}</strong></span>
   <span>내 체력<strong>{ui.health}</strong></span>
   <span>내 무기<strong>{ALL_WEAPONS[ui.weapon].name}</strong>{ui.reloading&&<em> 장전 중</em>}</span><span>상대 무기<strong>{ALL_WEAPONS[ui.foeWeapon].name}</strong></span></div>
  {problem&&<p className="replay-error" role="alert">{problem}</p>}
  <MatchRounds rounds={rounds} map={recording.setup.map} onWatch={round=>{void go(Math.max(round.start,(round.sawAt??round.start)-LEAD),true);}}/>
  <p className="replay-note">상대의 움직임은 내 컴퓨터에 도착한 그대로입니다. 지연 때문에 상대가 본 화면과 조금 다를 수 있습니다.
   먼저 본 쪽도 이 위치와 시야로 계산한 값입니다.</p>
  <div className="replay-controls"><SaveMatch recording={recording}/></div>
 </section>;
}

function firstLine(rounds:readonly RoundInsight[],key:'sawFirst'|'firstShot'){
 const counts=firstWins(rounds,key);return counts.first?message(key==='sawFirst'?'match.sawFirst':'match.firedFirst',counts):null;
}
/** Per round: who saw the other first, who fired first, and on the plan where I fell. */
export function MatchRounds({rounds,map,onWatch}:{rounds:readonly RoundInsight[];map:string;onWatch?:(round:RoundInsight)=>void}){
 const lost=rounds.filter(r=>!r.won),lines=[firstLine(rounds,'sawFirst'),firstLine(rounds,'firstShot')].filter(Boolean);
 return <section className="match-rounds" aria-label="라운드별 분석">
  <h3>라운드별 분석</h3>{lines.length>0&&<p>{lines.map(line=><span key={line}>{line} </span>)}</p>}
  <div className="match-rounds-grid">
   <div className="match-table"><table>
    <thead><tr><th scope="col">라운드</th><th scope="col">결과</th><th scope="col">먼저 본 쪽</th><th scope="col">첫 발</th><th scope="col">거리</th><th/></tr></thead>
    <tbody>{rounds.map(r=><tr key={r.index} data-won={r.won}><th scope="row">{r.index}</th><td>{r.won?'승리':'패배'}</td>
     <td>{r.sawFirst?WHO[r.sawFirst]:'—'}</td><td>{r.firstShot?WHO[r.firstShot]:'—'}</td>
     <td>{r.distance.toFixed(0)}미터</td>
     <td>{onWatch&&<button type="button" aria-label={message('match.watchRound',{round:r.index})} onClick={()=>onWatch(r)}>보기</button>}</td></tr>)}</tbody></table></div>
   {lost.length>0&&<figure className="match-places"><TrainingMapPlan map={map}>{lost.map(r=><g key={r.index}><circle cx={r.place.x} cy={r.place.z} r="1"/>
     <text x={r.place.x} y={r.place.z} dy=".45" textAnchor="middle" fontSize="1.3" data-locale="literal">{r.index}</text></g>)}</TrainingMapPlan>
    <figcaption>숫자는 그 라운드에 내가 쓰러진 위치입니다.</figcaption></figure>}
  </div>
 </section>;
}

function SaveMatch({recording}:{recording:MatchRecording}){
 const [failed,setFailed]=useState(false);
 const save=async()=>{try{
  setFailed(false);const bytes=await encodeMatch(recording),url=URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
  const link=document.createElement('a');link.href=url;link.download='valoprac-1v1.vpm';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }catch{setFailed(true);}};
 return <><button type="button" onClick={()=>{void save();}}>리플레이 파일 저장</button>{failed&&<span role="alert">파일을 저장하지 못했습니다.</span>}</>;
}

/** Checks a saved or imported match before anything of it is shown. `sessionTime` is a time in the saved result. */
export function MatchReplayFile({bytes,sessionTime,onClose}:{bytes:Uint8Array;sessionTime?:number;onClose:()=>void}){
 const [state,setState]=useState<{recording?:MatchRecording;error?:string}>({});
 useEffect(()=>{let live=true;setState({});decodeMatch(bytes).then(recording=>{if(live)setState({recording});},
  error=>{if(live)setState({error:(error as Error).message});});return()=>{live=false;};},[bytes]);
 if(state.error)return <p className="replay-error" role="alert">{state.error}</p>;
 if(!state.recording)return <p role="status">리플레이를 준비합니다…</p>;
 const {start}=state.recording;
 return <MatchReplayViewer recording={state.recording} initialTime={sessionTime===undefined?0:Math.max(0,sessionTime-start-LEAD)} onClose={onClose}/>;
}
