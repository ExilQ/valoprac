import {ZONE_STRENGTH,SCENE_LIMITS,SURFACE_IDS,type SceneJointType,type SceneObject,type SceneZone,type SurfaceId,type Triple} from '@vwe/physics';
import {fitPosition,objectMass,shapeSize,zoneStrength,type Editor,type EditorState} from './model';
import {Choice,NumberField,Section,SliderField,TextField,VectorField} from './Fields';
import {fill,type EngineWords} from './strings';
import {SPAWN} from './pick';

const E=SCENE_LIMITS.extent;
const GRAVITY=[['valorant',20.45],['earth',9.81],['moon',1.62],['none',0]] as const;
/** The value all of them share, or null. */
function common<T,V>(list:readonly T[],read:(t:T)=>V):V|null{const v=read(list[0]);return list.every(t=>read(t)===v)?v:null;}
const with_=(t:Triple,k:0|1|2,v:number):Triple=>t.map((n,i)=>i===k?v:n) as Triple;
const heading=(yaw:number)=>Math.round((((yaw*180/Math.PI)%360)+360)%360);

function WorldPanel({editor,words:w,state}:{editor:Editor;words:EngineWords;state:EditorState}){
 const s=state.scene.settings,near=GRAVITY.find(([,g])=>Math.abs(g-s.gravity)<.005);
 return <><h2>{w.world}</h2><p className="em-note">{fill(w.counts,{objects:state.scene.objects.length+state.scene.zones.length,dynamic:state.scene.objects.filter(o=>o.motion==='dynamic').length})}</p>
  <Section title={w.gravity}><Choice label={w.gravity} value={near?near[0]:null} options={GRAVITY.map(([id])=>({id,label:w.gravityName[id]}))}
   onChange={id=>editor.settings({gravity:GRAVITY.find(g=>g[0]===id)![1]})}/>
   <SliderField label={w.gravity} value={s.gravity} min={0} max={40} step={.05} text={`${s.gravity} ${w.perSecond2}`} onChange={gravity=>editor.settings({gravity},'gravity')}/></Section>
  <Section title={w.movement}><Choice label={w.movement} value={s.movement} options={(['valorant','cs2','sourceClassic'] as const).map(id=>({id,label:w.movementName[id]}))}
   onChange={movement=>editor.settings({movement})}/>
   <SliderField label={w.runSpeed} value={s.runSpeed} min={1} max={20} step={.1} text={`${s.runSpeed} ${w.perSecond}`} onChange={runSpeed=>editor.settings({runSpeed},'run')}/>
   <SliderField label={w.jumpSpeed} value={s.jumpSpeed} min={0} max={20} step={.1} text={`${s.jumpSpeed} ${w.perSecond}`} onChange={jumpSpeed=>editor.settings({jumpSpeed},'jump')}/>
   {s.gravity>0&&<p className="em-note">{w.jumpHeight} {(s.jumpSpeed**2/2/s.gravity).toFixed(2)} {w.meters}</p>}
   <SliderField label={w.pushForce} value={s.pushForce} min={0} max={5000} step={50} text={`${s.pushForce} ${w.newtons}`} onChange={pushForce=>editor.settings({pushForce},'push')}/></Section>
  <p className="em-note">{w.selectHint}</p></>;
}
function SpawnPanel({editor,words:w,state}:{editor:Editor;words:EngineWords;state:EditorState}){
 const s=state.scene.spawn;return <><h2>{w.spawn}</h2>
  <VectorField label={w.position} value={s.position} min={-E} max={E} step={.25} onChange={(k,v)=>editor.spawnAt(with_(s.position,k,k===1?Math.max(0,v):v),s.yaw)}/>
  <NumberField label={w.facing} value={heading(s.yaw)} min={0} max={360} step={15} unit={w.degrees} onChange={v=>editor.spawnAt(s.position,v*Math.PI/180)}/></>;
}
function ObjectPanel({editor,words:w,objects}:{editor:Editor;words:EngineWords;objects:SceneObject[]}){
 const ids=objects.map(o=>o.id),one=objects.length===1?objects[0]:null,dynamic=objects.every(o=>o.motion==='dynamic'),boxes=objects.every(o=>o.type==='box'),type=common(objects,o=>o.type);
 const patch=(change:Partial<SceneObject>,key='')=>editor.patchObjects(ids,o=>({...o,...change}),key);
 const axes=(k:0|1|2)=>common(objects,o=>o.position[k]),place=[axes(0),axes(1),axes(2)];
 const size=(k:0|1|2,v:number)=>editor.patchObjects(ids,o=>{
  const s=shapeSize(o.type,with_(o.size,k,v),k);return{...o,size:s,position:fitPosition([o.position[0],o.position[1]+(s[1]-o.size[1])/2,o.position[2]],s)};});
 const mass=objects.reduce((sum,o)=>sum+objectMass(o),0),uphill=one?.ramp?(one.ramp.axis+(one.ramp.ascending===1?'+':'-')):null;
 return <>
  {one&&<TextField label={w.name} value={one.name??''} placeholder={w.shapeName[one.type]} onChange={name=>patch({name:name.trim()||undefined})}/>}
  <VectorField label={w.position} value={place.includes(null)&&!one?null:place as Triple} min={-E} max={E} step={.25}
   onChange={(k,v)=>{if(one)editor.move(ids,with_([0,0,0],k,v-one.position[k]));else editor.patchObjects(ids,o=>({...o,position:fitPosition(with_(o.position,k,v),o.size)}));}}/>
  {type==='sphere'?<NumberField label={w.diameter} value={common(objects,o=>o.size[0])} min={.05} max={200} step={.1} unit={w.meters} onChange={v=>size(0,v)}/>
   :type==='capsule'?<><NumberField label={w.diameter} value={common(objects,o=>o.size[0])} min={.05} max={200} unit={w.meters} onChange={v=>size(0,v)}/>
    <NumberField label={w.tall} value={common(objects,o=>o.size[1])} min={.05} max={200} unit={w.meters} onChange={v=>size(1,v)}/></>
   :<VectorField label={w.extent} value={one?one.size:null} min={.05} max={200} step={.25} onChange={size}/>}
  {uphill&&<Choice label={w.uphill} value={uphill as 'x+'|'x-'|'z+'|'z-'} options={(['x+','x-','z+','z-'] as const).map(id=>({id,label:({'x+':'→','x-':'←','z+':'↓','z-':'↑'} as const)[id]}))}
    onChange={id=>editor.patchObjects(ids,o=>({...o,ramp:{axis:id[0] as 'x'|'z',ascending:id[1]==='+'?1:-1}}))}/>}
  {boxes&&<Choice label={w.motion} value={common(objects,o=>o.motion)} options={(['static','dynamic','mover'] as const).map(id=>({id,label:w.motionName[id]}))} onChange={m=>editor.setMotion(ids,m)}/>}
  {one?.motion==='dynamic'&&one.rotation&&<button type="button" className="em-wide" onClick={()=>editor.patchObjects(ids,({rotation:_r,...o})=>{void _r;return o;})}>{w.resetTurn}</button>}
  <Section title={w.surface}><div className="em-row"><label>{w.surface}
   <select value={common(objects,o=>o.surface??'')??''} onChange={e=>patch({surface:(e.target.value||undefined) as SurfaceId|undefined})}><option value=""/>
     {SURFACE_IDS.map(id=><option key={id} value={id}>{w.surfaces[id]}</option>)}</select></label>
    <label>{w.color}<input type="color" value={common(objects,o=>o.color??'#8f9aa5')??'#8f9aa5'} onChange={e=>patch({color:e.target.value},'color')}/></label></div>
   {dynamic&&<><p className="em-note">{w.weight} {mass>=10?Math.round(mass).toLocaleString():mass.toFixed(1)} {w.kilograms}</p>
    <SliderField label={w.density} value={common(objects,o=>o.density??300)} min={10} max={8000} step={10} onChange={density=>patch({density},'density')}/>
    <SliderField label={w.friction} value={common(objects,o=>o.friction??.6)} min={0} max={2} step={.05} onChange={friction=>patch({friction},'friction')}/>
    <SliderField label={w.bounce} value={common(objects,o=>o.restitution??0)} min={0} max={1} step={.05} onChange={restitution=>patch({restitution},'bounce')}/>
    <SliderField label={w.gravityScale} value={common(objects,o=>o.gravityScale??1)} min={-1} max={3} step={.05} onChange={gravityScale=>patch({gravityScale},'gscale')}/>
    <label className="em-check"><input type="checkbox" checked={objects.every(o=>o.target)} onChange={e=>patch({target:e.target.checked||undefined})}/>{w.target}</label></>}</Section>
  {one?.path&&<Section title={w.path}><VectorField label={w.pathTo} value={one.path.to} min={-E} max={E} step={.25}
   onChange={(k,v)=>patch({path:{...one.path!,to:fitPosition(with_(one.path!.to,k,v),one.size)}})}/>
    <NumberField label={w.pathSeconds} value={one.path.seconds} min={.2} max={120} step={.1} unit={w.seconds} onChange={seconds=>patch({path:{...one.path!,seconds}})}/>
    <NumberField label={w.pathWait} value={one.path.wait} min={0} max={60} step={.1} unit={w.seconds} onChange={wait=>patch({path:{...one.path!,wait}})}/></Section>}
 </>;
}
function ZonePanel({editor,words:w,zone:z}:{editor:Editor;words:EngineWords;zone:SceneZone}){
 const patch=(change:Partial<SceneZone>,key='')=>editor.patchZones([z.id],q=>({...q,...change}),key),range=ZONE_STRENGTH[z.type],
  unit={jump:w.perSecond,speed:w.times,wind:w.perSecond2,gravity:w.times,teleport:'',goal:''}[z.type];
 return <><TextField label={w.name} value={z.name??''} placeholder={w.zoneName[z.type]} onChange={name=>patch({name:name.trim()||undefined})}/>
  <VectorField label={w.position} value={z.position} min={-E} max={E} step={.25} onChange={(k,v)=>patch({position:fitPosition(with_(z.position,k,v),z.size)})}/>
  <VectorField label={w.extent} value={z.size} min={.05} max={200} step={.25} onChange={(k,v)=>editor.resize(z.id,with_(z.size,k,v),z.position)}/>
  {range&&<SliderField label={w.strength} value={zoneStrength(z)} min={range[0]} max={range[1]} step={range[1]>10?.5:.05} text={`${zoneStrength(z)} ${unit}`}
   onChange={strength=>patch({strength},'strength')}/>}
  {z.type==='wind'&&<VectorField label={w.direction} value={z.direction??[0,1,0]} min={-1} max={1} step={.1} onChange={(k,v)=>patch({direction:with_(z.direction??[0,1,0],k,v)})}/>}
  {z.type==='teleport'&&<VectorField label={w.destination} value={z.target??[0,0,0]} min={-E} max={E} step={.25}
   onChange={(k,v)=>patch({target:with_(z.target??[0,0,0],k,k===1?Math.max(0,v):v)})}/>}</>;
}
export function Inspector({editor,state,words:w}:{editor:Editor;state:EditorState;words:EngineWords}){
 if(state.selection.includes(SPAWN))return <SpawnPanel editor={editor} words={w} state={state}/>;
 const selected=editor.selected,objects=selected.flatMap(e=>e.kind==='object'?[e.value]:[]),zones=selected.flatMap(e=>e.kind==='zone'?[e.value]:[]);
 if(!selected.length)return <WorldPanel editor={editor} words={w} state={state}/>;
 const loose=objects.filter(o=>o.motion!=='static'),ids=new Set(state.selection),joints=state.scene.joints.filter(j=>ids.has(j.a)||j.b!==null&&ids.has(j.b));
 const label=(id:string|null)=>{if(id===null)return w.toWorld;const o=state.scene.objects.find(x=>x.id===id);return o?o.name??w.shapeName[o.type]:id;};
 return <><h2>{selected.length>1?fill(w.selectedMany,{count:selected.length}):objects[0]?objects[0].name??w.shapeName[objects[0].type]:zones[0].name??w.zoneName[zones[0].type]}</h2>
  {objects.length>0&&!zones.length&&<ObjectPanel editor={editor} words={w} objects={objects}/>}
  {zones.length===1&&!objects.length&&<ZonePanel editor={editor} words={w} zone={zones[0]}/>}
  {loose.length>0&&<Section title={w.connections} open={joints.length>0||objects.length===2}><p className="em-note">{w.connectHint}</p>
   <div className="em-buttons">{(['ball','hinge','rod','rope'] as SceneJointType[]).map(type=>
    <button key={type} type="button" disabled={loose.length>2} onClick={()=>editor.connect(type)}>{w.jointName[type]}</button>)}</div>
   <ul className="em-joints">{joints.slice(0,30).map(j=><li key={j.id}><span>{w.jointName[j.type]}: {label(j.a)} · {label(j.b)}</span>
    <button type="button" onClick={()=>editor.removeJoint(j.id)}>{w.unhook}</button></li>)}</ul></Section>}
 </>;
}
