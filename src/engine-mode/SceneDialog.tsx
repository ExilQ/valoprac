import {useEffect,useRef,useState} from 'react';
import type {Scene} from '@vwe/physics';
import {SAMPLES,type SampleId} from './pieces';
import {deleteScene,listScenes,loadScene,type SavedScene} from './storage';
import {translateText} from '../i18n/locale';
import {fill,type EngineWords} from './strings';

interface Props {words:EngineWords;current:string;onClose:()=>void;onOpen:(scene:Scene,id:string|null)=>void;onExport:()=>void;onImport:(file:File)=>void;}
type Maps=typeof import('../engine/tactical/mapScene');
/** The training maps. Their code comes only when this dialog opens. */
function TrainingMaps({words:w,onOpen}:Pick<Props,'words'|'onOpen'>){
 const [maps,setMaps]=useState<Maps|null>(null),[id,setId]=useState('');
 useEffect(()=>{let gone=false;void import('../engine/tactical/mapScene').then(m=>{if(!gone)setMaps(m);}).catch(()=>{});return()=>{gone=true;};},[]);
 const chosen=maps?.SCENE_MAPS.find(m=>m===id)??maps?.SCENE_MAPS[0];
 return <><h3>{w.trainingMaps}</h3><p className="em-note">{w.trainingMapsHint}</p><div className="em-maps">
  <select aria-label={w.trainingMaps} disabled={!maps} value={chosen??''} onChange={e=>setId(e.target.value)}>
   {maps?.SCENE_MAPS.map(m=><option key={m} value={m}>{translateText(maps.mapTitle(m))}</option>)}</select>
  <button type="button" disabled={!chosen} onClick={()=>{if(maps&&chosen)onOpen(maps.mapScene(chosen,translateText(maps.mapTitle(chosen))),null);}}>{w.open}</button></div></>;
}
/** Samples, training maps, the maps kept in this browser, and files. */
export function SceneDialog({words:w,current,onClose,onOpen,onExport,onImport}:Props){
 const dialog=useRef<HTMLDialogElement>(null),file=useRef<HTMLInputElement>(null),[list,setList]=useState<SavedScene[]|null>(null),[asking,setAsking]=useState<string|null>(null),
  [off,setOff]=useState(false);
 useEffect(()=>{dialog.current?.showModal();void listScenes().then(setList).catch(()=>{setList([]);setOff(true);});},[]);
 const open=async(id:string)=>{const scene=await loadScene(id).catch(()=>null);if(scene)onOpen(scene,id);};
 const remove=async(id:string)=>{await deleteScene(id).catch(()=>{});setAsking(null);setList(l=>l&&l.filter(s=>s.id!==id));};
 return <dialog ref={dialog} className="em-dialog" aria-label={w.menuTitle} onClose={onClose} onClick={e=>{if(e.target===dialog.current)dialog.current?.close();}}><div>
  <header><h2>{w.menuTitle}</h2><button type="button" onClick={()=>dialog.current?.close()}>{w.close}</button></header>
  <h3>{w.samples}</h3><ul className="em-samples">{(Object.keys(SAMPLES) as SampleId[]).map(id=>
   <li key={id}><button type="button" onClick={()=>onOpen(SAMPLES[id](w.sampleName[id]),null)}><strong>{w.sampleName[id]}</strong><span>{w.sampleHint[id]}</span></button></li>)}</ul>
  <TrainingMaps words={w} onOpen={onOpen}/>
  <h3>{w.mine}</h3>{off&&<p className="em-note">{w.storageOff}</p>}{list&&!list.length&&!off&&<p className="em-note">{w.noneSaved}</p>}
  <ul className="em-saved">{list?.map(s=><li key={s.id} aria-current={s.id===current||undefined}>
   <span><strong>{s.name}</strong> {fill(w.things2,{count:s.objects})} · {new Date(s.updatedAt).toLocaleString(document.documentElement.lang||undefined)}</span>
   {asking===s.id?<><em>{w.deleteAsk}</em><button type="button" className="em-danger" onClick={()=>void remove(s.id)}>{w.deleteScene}</button>
    <button type="button" onClick={()=>setAsking(null)}>{w.keep}</button></>
    :<><button type="button" disabled={s.id===current} onClick={()=>void open(s.id)}>{w.open}</button>
     <button type="button" disabled={s.id===current} onClick={()=>setAsking(s.id)}>{w.deleteScene}</button></>}</li>)}</ul>
  <footer><button type="button" onClick={onExport}>{w.exportFile}</button><button type="button" onClick={()=>file.current?.click()}>{w.importFile}</button>
   <input ref={file} type="file" accept=".json,application/json" hidden onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)onImport(f);}}/></footer></div></dialog>;
}
export function HelpDialog({words:w,onClose}:{words:EngineWords;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null);useEffect(()=>{dialog.current?.showModal();},[]);
 const rows=(list:readonly (readonly string[])[])=><dl>{list.map(([key,text])=><div key={key}><dt>{key}</dt><dd>{text}</dd></div>)}</dl>;
 return <dialog ref={dialog} className="em-dialog em-help" aria-label={w.help} onClose={onClose} onClick={e=>{if(e.target===dialog.current)dialog.current?.close();}}><div>
  <header><h2>{w.help}</h2><button type="button" onClick={()=>dialog.current?.close()}>{w.close}</button></header>
  <h3>{w.helpEdit}</h3>{rows(w.helpEditRows)}<h3>{w.helpPlay}</h3>{rows(w.helpPlayRows)}<p className="em-note">{w.helpNote}</p></div></dialog>;
}
