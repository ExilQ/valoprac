import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore,type PointerEvent as ReactPointerEvent} from 'react';
import {Box,ChevronsRight,Circle,CopyPlus,DoorOpen,Flag,Focus,FolderOpen,Gauge,HelpCircle,Layers,LogIn,Maximize2,Move3d,Orbit,Pause,Pill,Play,Redo2,RotateCcw,RotateCw,Rotate3d,SkipForward,Square,
 StretchHorizontal,Target,Trash2,Triangle,Undo2,Eye,Wind,ArrowUpFromLine,Sparkles,Link,Pyramid,Rows3} from 'lucide-react';
import {parseScene,SCENE_LIMITS,serializeScene,Vec3,type Scene,type Triple} from '@vwe/physics';
import {loadSettingsForApplication} from '../config/settings';
import {hasMouse} from '../app/inputDevice';
import {LanguageSelect} from '../i18n/LanguageSelect';
import {clearSpot,Editor} from './model';
import {PIECES,SAMPLES,type PieceId} from './pieces';
import {Autosave,type SaveState} from './autosave';
import {PlaySession,SPEEDS,TOOLS,type Tool} from './play';
import {SandboxSound} from './sound';
import {EngineView,type GizmoMode,type Overlays} from './view';
import {Inspector} from './Inspector';
import {HelpDialog,SceneDialog} from './SceneDialog';
import {fileName,lastSceneId,loadScene,newSceneId,saveScene} from './storage';
import {fill,useWords} from './strings';
import {SPAWN} from './pick';
import './engineMode.css';

const SHELF=[
 ['terrain',[['wall',Square],['floor',StretchHorizontal],['ramp',Triangle],['stairs',Rows3]]],
 ['things',[['crate',Box],['ball',Circle],['capsule',Pill],['target',Target]]],
 ['sets',[['tower',Layers],['pyramid',Pyramid],['dominoes',Rows3],['chain',Link],['door',DoorOpen]]],
 ['devices',[['mover',Move3d],['jump',ArrowUpFromLine],['speed',ChevronsRight],['wind',Wind],['gravity',Orbit],['teleport',Sparkles],['goal',Flag]]],
] as const satisfies readonly (readonly ['terrain'|'things'|'sets'|'devices',readonly (readonly [PieceId,typeof Box])[]])[];
const SNAPS=[0,.1,.25,.5,1] as const;
type Phase='edit'|'walk'|'watch';
interface Readout {fps:number;ms:number;awake:number;bodies:number;contacts:number;seconds:number;}
const inField=(t:EventTarget|null)=>t instanceof HTMLElement&&(t.matches('input,select,textarea')||t.isContentEditable);
const xyz=(v:{x:number;y:number;z:number}):Triple=>[v.x,v.y,v.z];

/** The engine mode: build a map, then walk into it. One canvas serves both. */
export function EngineMode(){
 const w=useWords(),editor=useMemo(()=>new Editor(SAMPLES.playground('')),[]),state=useSyncExternalStore(editor.subscribe,editor.get,editor.get);
 const settings=useMemo(()=>loadSettingsForApplication(),[]),canvas=useRef<HTMLCanvasElement>(null),view=useRef<EngineView|null>(null),session=useRef<PlaySession|null>(null),
  sound=useRef<SandboxSound|null>(null);
 const [phase,setPhase]=useState<Phase>('edit'),[locked,setLocked]=useState(false),[dragLook,setDragLook]=useState(false),[paused,setPaused]=useState(false),
  [tool,setTool]=useState<Tool>('gun'),[speed,setSpeed]=useState<number>(1);
 const [mode,setMode]=useState<GizmoMode>('translate'),[snap,setSnap]=useState<number>(.25),[overlays,setOverlays]=useState<Overlays>({shapes:false,contacts:false,velocity:false});
 const [dialog,setDialog]=useState<'files'|'help'|null>(null),[notice,setNotice]=useState(''),[failed,setFailed]=useState(false),
  [saved,setSaved]=useState<SaveState>('off'),[readout,setReadout]=useState<Readout|null>(null);
 const sceneId=useRef(''),live=useRef({phase,locked,dragLook,overlays,awakeUntil:0}),words=useRef(w);words.current=w;
 Object.assign(live.current,{phase,locked,dragLook,overlays});
 const autosave=useMemo(()=>new Autosave(saveScene,setSaved),[]);
 /** While editing, frames are drawn only for a moment after something happened. */
 const stir=useCallback(()=>{live.current.awakeUntil=performance.now()+900;},[]);
 const say=useCallback((text:string)=>{setNotice(text);},[]);
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),4200);return()=>clearTimeout(t);},[notice]);

 // ------------------------------------------------ the view and its frame loop
 useEffect(()=>{
  let v:EngineView;let drag=0;
  try{v=new EngineView(canvas.current!,{
   onMove:by=>{if(editor.get().selection.includes(SPAWN)){const s=editor.scene.spawn;editor.spawnAt([s.position[0]+by[0],s.position[1]+by[1],s.position[2]+by[2]],s.yaw);
    }else editor.move(editor.get().selection,by,`drag-${drag}`);},
   onTurn:rotation=>editor.patchObjects(editor.get().selection,o=>({...o,rotation}),`drag-${drag}`),
   onResize:(size,position,changed)=>{const id=editor.get().selection[0];if(id)editor.resize(id,size,position,`drag-${drag}`,changed);},
   onDragEnd:()=>{drag++;editor.settle();stir();}});}
  catch{setFailed(true);return;}
  view.current=v;const heard=sound.current=new SandboxSound(settings.volume);v.setScene(editor.scene,editor.get().selection);v.focus([]);stir();
  let frame=0,last=performance.now(),count=0,since=last;const eye=new Vec3();
  const loop=(now:number)=>{
   frame=requestAnimationFrame(loop);const dt=Math.min(.25,(now-last)/1000);last=now;const l=live.current,s=session.current;
   if(!s){if(now<l.awakeUntil||v.dragging)v.render(dt);return;}
   const alpha=s.frame(dt),ear=l.phase==='walk'?s.eye(alpha,eye):eye.set(v.camera.position.x,v.camera.position.y,v.camera.position.z);
   const events=s.takeEvents();heard.play(events,ear);
   for(const e of events){
    if(e.type==='shot')v.shot(l.phase==='walk'?[ear.x+Math.cos(s.yaw)*.18,ear.y-.16,ear.z-Math.sin(s.yaw)*.18]:xyz(e.from),xyz(e.to));
    else if(e.type==='blast')v.blast(xyz(e.position),e.radius);
    else if(e.type==='goal')say(fill(words.current.goal,{seconds:e.seconds.toFixed(2)}));
    else if(e.type==='respawn'&&e.reason!=='asked')say(words.current[e.reason]);}
   if(l.phase==='walk'){v.camera.position.set(ear.x,ear.y,ear.z);v.camera.rotation.set(s.pitch,s.yaw,0,'YXZ');}
   v.updateBodies(s.sandbox,alpha,l.overlays);v.render(dt);
   count++;if(now-since>300){const q=s.stats;setReadout({fps:Math.round(count*1000/(now-since)),ms:q.physicsMs,awake:q.awake,bodies:q.bodies,contacts:q.contacts,seconds:q.seconds});count=0;since=now;}
  };
  frame=requestAnimationFrame(loop);const observer=new ResizeObserver(stir);observer.observe(canvas.current!);
  return()=>{cancelAnimationFrame(frame);observer.disconnect();v.dispose();heard.dispose();view.current=null;session.current=null;};
 },[editor,say,settings,stir]);
 useEffect(()=>{if(phase==='edit')view.current?.setScene(state.scene,state.selection);stir();},[state,phase,stir]);
 useEffect(()=>{view.current?.setMode(mode);stir();},[mode,stir]);useEffect(()=>{view.current?.setSnap(snap);},[snap]);

 // ------------------------------------------------ keeping the map
 const open=useCallback((scene:Scene,id:string|null,imported=false)=>
  {sceneId.current=id??newSceneId();autosave.open(sceneId.current,scene,imported);editor.open(scene);view.current?.setScene(scene,[]);
  view.current?.focus([]);
  setDialog(null);},[autosave,editor]);
 useEffect(()=>{let gone=false;const id=lastSceneId();const start=()=>{if(!gone)open(SAMPLES.playground(words.current.sampleName.playground),null);};
  if(id)loadScene(id).then(scene=>{if(gone)return;if(scene)open(scene,id);else start();}).catch(start);else start();return()=>{gone=true;};},[open]);
 useEffect(()=>{
  // Effects of an older render may still run after another map was opened.
  if(state.scene===editor.scene)autosave.changed(state.scene);
 },[autosave,editor,state.scene]);
 useEffect(()=>{const leave=()=>autosave.flush();window.addEventListener('pagehide',leave);return()=>{window.removeEventListener('pagehide',leave);leave();};},[autosave]);
 const exportFile=()=>{const url=URL.createObjectURL(new Blob([serializeScene(editor.scene)],{type:'application/json'})),a=document.createElement('a');a.href=url;
  a.download=fileName(editor.scene.name);a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);say(w.exported);};
 const importFile=async(file:File)=>{
  const result=file.size>SCENE_LIMITS.bytes?parseScene(' '.repeat(SCENE_LIMITS.bytes+1)):parseScene(await file.text().catch(()=>''));setDialog(null);
  if(result.ok){open(result.scene,null,true);say(w.imported);}else{const e=result.errors[0];say(`${w.importFailed} ${w.errors[e.code]}${e.path?` (${e.path})`:''}`);}
 };

 // ------------------------------------------------ editing
 const refused=useCallback(()=>say(editor.refused==='outside'?words.current.outside:fill(words.current.tooMany,{dynamic:SCENE_LIMITS.dynamic})),[editor,say]);
 const insert=useCallback((id:PieceId,x?:number,y?:number)=>{
  const v=view.current;if(!v)return;const piece=PIECES[id](),at=v.dropPoint(x,y);
  if(!editor.insert(piece,x===undefined?clearSpot(editor.scene,piece,at):at))refused();
 },[editor,refused]);
 const duplicate=useCallback(()=>{if(!editor.duplicate())refused();},[editor,refused]);
 const press=useRef<{x:number;y:number}|null>(null);
 const pointerDown=(e:ReactPointerEvent)=>{stir();
  if(phase==='edit'){if(e.button===0&&!view.current?.onHandle)press.current={x:e.clientX,y:e.clientY};return;}
  const s=session.current;if(phase!=='walk'||!s)return;
  if(!locked&&!dragLook){grabMouse();return;}
  if(e.button===0){if(!s.press())say(w.noRoom);}else if(e.button===2)s.alternate();
 };
 const pointerUp=(e:ReactPointerEvent)=>{stir();session.current?.release();const p=press.current;press.current=null;
  if(!p||phase!=='edit'||e.button!==0||Math.hypot(e.clientX-p.x,e.clientY-p.y)>5)return;const hit=view.current?.pick(e.clientX,e.clientY);
  if(e.shiftKey&&hit&&hit.id!==SPAWN)editor.toggle(hit.id);else if(!e.shiftKey)editor.select(hit?[hit.id]:[]);};
 /** Drag a toolbar button onto the map; a plain click is left to onClick. */
 const shelfDrag=(e:ReactPointerEvent<HTMLButtonElement>,id:PieceId)=>{
  if(e.button!==0)return;const from={x:e.clientX,y:e.clientY},up=(u:PointerEvent)=>{window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up);
   if(u.type==='pointerup'&&Math.hypot(u.clientX-from.x,u.clientY-from.y)>12&&document.elementFromPoint(u.clientX,u.clientY)===canvas.current)insert(id,u.clientX,u.clientY);};
  window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up);
 };

 // ------------------------------------------------ playing
 const pause=useCallback((on:boolean)=>{const s=session.current;if(!s)return;s.paused=on;s.releaseKeys();setPaused(on);},[]);
 const hadMouse=useRef(false);
 const grabMouse=useCallback(()=>{
  const c=canvas.current;if(!c)return;const fallback=()=>{setDragLook(true);pause(false);say(words.current.lookFallback);};
  // A browser that has just let go of the mouse refuses it for about a second.
  const refusal=(later:()=>void)=>()=>{if(!hadMouse.current){later();return;}hadMouse.current=false;setTimeout(()=>{if(session.current)grabMouse();},1300);};
  if(!c.requestPointerLock){fallback();return;}
  try{const r=c.requestPointerLock({unadjustedMovement:true}) as Promise<void>|undefined;
   r?.catch?.((error:DOMException)=>{if(error.name!=='NotSupportedError'){refusal(fallback)();return;}
    const again=c.requestPointerLock() as Promise<void>|undefined;again?.catch?.(refusal(fallback));});}catch{fallback();}
 },[pause,say]);
 const start=useCallback((next:'walk'|'watch')=>{
  if(next==='walk'&&!hasMouse()){say(words.current.needMouse);return;}
  const v=view.current;if(!v)return;const b=settings.bindings;editor.select([]);v.setScene(editor.scene,[]);
  session.current=new PlaySession(editor.scene,next,{forward:b.forward,backward:b.backward,left:b.left,right:b.right,walk:b.walk,crouch:b.crouch,jump:b.jump});
  v.setEditing(false);v.orbit.enabled=next==='watch';setPhase(next);setPaused(false);setSpeed(1);setTool('gun');setDragLook(false);setReadout(null);
  // The site's field of view is horizontal at 16:9; the camera's is vertical.
  if(next==='walk'){v.camera.fov=2*Math.atan(Math.tan(settings.fov*Math.PI/360)*9/16)*180/Math.PI;v.camera.updateProjectionMatrix();grabMouse();}
  (document.activeElement as HTMLElement|null)?.blur();
 },[editor,grabMouse,say,settings]);
 const stop=useCallback(()=>{
  const v=view.current;session.current=null;if(document.pointerLockElement)document.exitPointerLock();setPhase('edit');setLocked(false);if(!v)return;
  if(live.current.phase==='walk'){v.camera.fov=60;v.camera.updateProjectionMatrix();v.home();v.focus([]);}
  v.setEditing(true);v.setScene({...editor.scene},editor.get().selection);v.setScene(editor.scene,editor.get().selection);stir();
 },[editor,stir]);
 const restart=useCallback(()=>{const s=session.current,v=view.current;if(!s||!v)return;s.restart();v.setScene({...editor.scene},[]);},[editor]);
 const pickTool=useCallback((t:Tool)=>{if(session.current)session.current.tool=t;setTool(t);},[]);
 const pickSpeed=useCallback((n:number)=>{if(session.current)session.current.speed=n;setSpeed(n);},[]);
 const keepPile=()=>{const s=session.current;if(!s)return;const next=s.settled();stop();if(editor.commit(next,[]))say(w.kept);else refused();};
 useEffect(()=>{const change=()=>{const on=document.pointerLockElement===canvas.current&&canvas.current!==null;setLocked(on);const s=session.current;
  if(!on&&s&&live.current.phase==='walk'&&!live.current.dragLook)pause(true);if(on){hadMouse.current=true;pause(false);}};
  const away=()=>{if(document.hidden)session.current?.releaseKeys();};document.addEventListener('pointerlockchange',change);document.addEventListener('visibilitychange',away);
  return()=>{document.removeEventListener('pointerlockchange',change);document.removeEventListener('visibilitychange',away);};},[pause]);
 useEffect(()=>{const perCount=settings.sensitivity*settings.degreesPerCount*Math.PI/180;
  const move=(e:MouseEvent)=>{const s=session.current,l=live.current;
   if(!s||l.phase!=='walk')return;if(l.locked)s.look(e.movementX,e.movementY,perCount);else if(l.dragLook&&e.buttons)s.look(e.movementX,e.movementY,.004);};
  window.addEventListener('mousemove',move);return()=>window.removeEventListener('mousemove',move);},[settings]);

 // ------------------------------------------------ keys
 useEffect(()=>{
  const editKeys=(e:KeyboardEvent)=>{
   if(inField(e.target)||dialog)return;const command=e.ctrlKey||e.metaKey,ids=editor.get().selection;let used=true;
   if(command&&e.code==='KeyZ'){if(e.shiftKey)editor.redo();else editor.undo();}else if(command&&e.code==='KeyY')editor.redo();else if(command&&e.code==='KeyD')duplicate();
   else if(command&&e.code==='KeyA')editor.select([...editor.scene.objects,...editor.scene.zones].map(o=>o.id));
   else if(command||e.altKey)return;
   else if(e.code==='KeyW')setMode('translate');else if(e.code==='KeyE')setMode('rotate');else if(e.code==='KeyR')setMode('scale');else if(e.code==='KeyQ')editor.quarterTurn();
   else if(e.code==='KeyF')view.current?.focus(ids);else if(e.code==='Delete'||e.code==='Backspace')editor.remove();else if(e.code==='Escape')editor.select([]);
   else if(e.code==='Enter'&&!(e.target instanceof HTMLButtonElement)&&!(e.target instanceof HTMLAnchorElement))start('walk');
   else{const s=snap||.05,by:Record<string,Triple>={ArrowLeft:[-s,0,0],ArrowRight:[s,0,0],ArrowUp:[0,0,-s],ArrowDown:[0,0,s],PageUp:[0,s,0],PageDown:[0,-s,0]},d=by[e.code];
    if(d&&ids.length&&!(e.target instanceof HTMLElement&&e.target.closest('.em-inspector')))editor.move(ids,d,'nudge');else used=false;}
   if(used){e.preventDefault();stir();}
  };
  const playKeys=(e:KeyboardEvent)=>{
   const s=session.current;if(!s||inField(e.target)||dialog)return;
   if(e.code==='Escape'){if(!live.current.locked){e.preventDefault();stop();}return;}
   if(e.repeat&&e.code!=='Period')return;const n=['Digit1','Digit2','Digit3','Digit4'].indexOf(e.code);let used=true;
   // Movement keys come first: a rebound key must keep moving the player.
   if(live.current.phase==='walk'&&!s.paused&&s.key(e.code,true)){e.preventDefault();return;}
   if(n>=0&&live.current.phase==='walk')pickTool(TOOLS[n]);else if(e.code==='KeyP'){
    if(s.paused&&live.current.phase==='walk'&&!live.current.locked&&!live.current.dragLook)grabMouse();else pause(!s.paused);}
   else if(e.code==='Period'){s.stepOnce();setPaused(true);}else if(e.code==='KeyT')s.sandbox.respawn();else if(e.code==='Backspace')restart();
   else if(e.code==='BracketLeft'||e.code==='BracketRight'){const i=SPEEDS.indexOf(s.speed as typeof SPEEDS[number])+(e.code==='BracketLeft'?1:-1);if(SPEEDS[i])pickSpeed(SPEEDS[i]);}else used=false;
   if(used)e.preventDefault();
  };
  const down=(e:KeyboardEvent)=>{if(live.current.phase==='edit')editKeys(e);else playKeys(e);},up=(e:KeyboardEvent)=>{session.current?.key(e.code,false);};
  window.addEventListener('keydown',down);window.addEventListener('keyup',up);const blur=()=>session.current?.releaseKeys();window.addEventListener('blur',blur);
  return()=>{window.removeEventListener('keydown',down);window.removeEventListener('keyup',up);window.removeEventListener('blur',blur);};
 },[dialog,duplicate,editor,grabMouse,pause,pickSpeed,pickTool,restart,snap,start,stir,stop]);

 useEffect(()=>{document.title=`${w.title} | VALOPRAC`;},[w]);
 const playing=phase!=='edit',has=state.selection.length>0&&!state.selection.includes(SPAWN),savedText=saved==='saved'?w.saved:saved==='saving'?w.saving:saved==='failed'?w.saveFailed:'';
 if(failed)return <main className="engine-mode em-failed"><h1>{w.title}</h1><p>{w.noWebgl}</p><p>{w.noWebglHelp}</p><a href="/">{w.back}</a></main>;
 return <div className="engine-mode" data-phase={phase}>
  {!playing&&<header className="em-bar"><a className="em-back" href="/">{w.back}</a><h1>{w.title}</h1>
   <input className="em-name" aria-label={w.sceneName} value={state.scene.name} maxLength={60} placeholder={w.untitled} onChange={e=>editor.rename(e.target.value)}/>
    <span className="em-saved-state" role="status">{savedText}</span>
   <div className="em-group"><button type="button" title={w.undo} aria-label={w.undo} disabled={!state.canUndo} onClick={()=>editor.undo()}><Undo2 size={17}/></button>
    <button type="button" title={w.redo} aria-label={w.redo} disabled={!state.canRedo} onClick={()=>editor.redo()}><Redo2 size={17}/></button></div>
   <div className="em-group em-right"><button type="button" title={w.file} aria-label={w.file} onClick={()=>setDialog('files')}><FolderOpen size={16}/>{w.file}</button>
    <button type="button" title={w.help} aria-label={w.help} onClick={()=>setDialog('help')}><HelpCircle size={16}/>{w.help}</button><LanguageSelect/>
    <button type="button" title={w.watch} aria-label={w.watch} onClick={()=>start('watch')}><Eye size={16}/>{w.watch}</button>
     <button type="button" className="em-primary" onClick={()=>start('walk')}><LogIn size={16}/>{w.enter}</button></div></header>}
  <main className="em-stage"><canvas ref={canvas} tabIndex={-1} aria-label={w.title} onPointerDown={pointerDown} onPointerUp={pointerUp} onPointerMove={stir} onWheel={stir}
   onContextMenu={e=>e.preventDefault()}/>
   {!playing&&<div className="em-tools" role="toolbar" aria-label={w.move}>
    {([['translate',w.move,Move3d],['rotate',w.turn,Rotate3d],['scale',w.size,Maximize2]] as const).map(([id,label,Icon])=>
     <button key={id} type="button" aria-pressed={mode===id} onClick={()=>setMode(id)}><Icon size={16}/>{label}</button>)}
    <i/><button type="button" disabled={!has} onClick={()=>editor.quarterTurn()}><RotateCw size={16}/>{w.quarter}</button>
     <button type="button" disabled={!has} onClick={duplicate}><CopyPlus size={16}/>{w.copy}</button>
    <button type="button" disabled={!has} onClick={()=>editor.remove()}><Trash2 size={16}/>{w.remove}</button>
     <button type="button" onClick={()=>{view.current?.focus(state.selection);stir();}}><Focus size={16}/>{w.frame}</button>
    <i/><label>{w.snap}<select value={snap} onChange={e=>setSnap(Number(e.target.value))}>{SNAPS.map(n=><option key={n} value={n}>{n?`${n} ${w.meters}`:w.snapOff}</option>)}</select></label></div>}
   {playing&&<PlayHud words={w} phase={phase} free={locked||dragLook||phase==='watch'} paused={paused} tool={tool} speed={speed} overlays={overlays} readout={readout}
    onTool={pickTool} onSpeed={pickSpeed}
     onPause={()=>pause(!paused)} onStep={()=>{session.current?.stepOnce();setPaused(true);}} onRestart={restart} onStop={stop} onResume={grabMouse} onKeep={keepPile} onOverlays={setOverlays}/>}
   {notice&&<p className="em-notice" role="status">{notice}</p>}
  </main>
  {!playing&&<nav className="em-shelf" aria-label={w.things}><p className="em-note">{w.addHint}</p>{SHELF.map(([group,items])=><section key={group}><h2>{w[group]}</h2><div>{items.map(([id,Icon])=>
    <button key={id} type="button" onPointerDown={e=>shelfDrag(e,id)} onClick={()=>insert(id)}><Icon size={18} strokeWidth={1.6}/>{w.pieces[id]}</button>)}</div></section>)}</nav>}
  {/* Letting go of a slider or a key ends that step of undo. */}
  {!playing&&<aside className="em-inspector" aria-label={w.world} onPointerUp={()=>editor.settle()} onKeyUp={()=>editor.settle()}><Inspector editor={editor} state={state} words={w}/></aside>}
  {dialog==='files'&&<SceneDialog words={w} current={sceneId.current} onClose={()=>setDialog(null)} onOpen={(scene,id)=>{open(scene,id);say(w.opened);}} onExport={exportFile}
   onImport={file=>void importFile(file)}/>}
  {dialog==='help'&&<HelpDialog words={w} onClose={()=>setDialog(null)}/>}
 </div>;
}

interface HudProps {words:ReturnType<typeof useWords>;phase:Phase;free:boolean;paused:boolean;tool:Tool;speed:number;overlays:Overlays;readout:Readout|null;
 onTool:(t:Tool)=>void;onSpeed:(n:number)=>void;
 onPause:()=>void;onStep:()=>void;onRestart:()=>void;onStop:()=>void;onResume:()=>void;onKeep:()=>void;onOverlays:(o:Overlays)=>void;}
function PlayHud({words:w,phase,free,paused,tool,speed,overlays,readout:r,onTool,onSpeed,onPause,onStep,onRestart,onStop,onResume,onKeep,onOverlays}:HudProps){
 const walking=phase==='walk',panel=!walking||!free||paused;
 return <>{walking&&free&&!paused&&<div className="em-crosshair" aria-hidden="true"/>}
  {r&&<p className="em-readout" data-low={!walking||undefined}><Gauge size={14}/>{fill(w.frames,{fps:r.fps})} · {fill(w.physics,{ms:r.ms<.01?'0.00':r.ms.toFixed(2)})} · {
   fill(w.awake,{awake:r.awake,bodies:r.bodies})} · {fill(w.touching,{contacts:r.contacts})}</p>}
  {walking&&!panel&&<div className="em-hotbar" role="toolbar" aria-label={w.things}>
   {TOOLS.map((t,i)=><button key={t} type="button" aria-pressed={tool===t} onClick={()=>onTool(t)}><kbd>{i+1}</kbd>{w.toolName[t]}</button>)}<i/><span>{w.toolHint[tool]}</span></div>}
  {panel&&<div className="em-playbar" data-centered={walking||undefined}>
   {walking&&<button type="button" className="em-primary" onClick={onResume}><Play size={16}/>{w.resume}</button>}
   {!walking&&<button type="button" className="em-primary" onClick={onPause}>{paused?<Play size={16}/>:<Pause size={16}/>}{paused?w.resume:w.pause}</button>}
   <button type="button" onClick={onStep}><SkipForward size={16}/>{w.step}</button><button type="button" onClick={onRestart}><RotateCcw size={16}/>{w.restart}</button>
    <button type="button" onClick={onStop}><Box size={16}/>{w.toEditor}</button>
   <button type="button" onClick={onKeep}><Layers size={16}/>{w.keepPile}</button>
   <div className="em-choice" role="group" aria-label={w.speed}><span>{w.speed}</span>
    <div>{SPEEDS.map(n=><button key={n} type="button" aria-pressed={speed===n} onClick={()=>onSpeed(n)}>{n}×</button>)}</div></div>
   <div className="em-choice" role="group" aria-label={w.overlays}><span>{w.overlays}</span>
    <div>{(['shapes','contacts','velocity'] as const).map(k=>
     <button key={k} type="button" aria-pressed={overlays[k]} onClick={()=>onOverlays({...overlays,[k]:!overlays[k]})}>{w[k]}</button>)}</div></div>
   {walking&&<p className="em-note">{w.clickToLook}</p>}</div>}
 </>;
}
