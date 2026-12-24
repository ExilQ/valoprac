import {useRef,useState} from 'react';
import {useApp} from '../app/store';
import {applyEntries,parseSettingsDocument,readEntries,settingsDocument,SettingsFileError} from '../app/sync/entries';
import './replayViewer.css';

const MAX_FILE=5_000_000;
function save(){
 const url=URL.createObjectURL(new Blob([JSON.stringify(settingsDocument(readEntries()),null,1)],{type:'application/json'})),link=document.createElement('a');
 link.href=url;link.download='valoprac-settings.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
/** 13.33: the same preferences the account sync carries, as a file for a backup or another computer. */
export function SettingsFile(){
 const picker=useRef<HTMLInputElement>(null),update=useApp(s=>s.updateSettings),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
 const open=async(file:File|undefined)=>{if(!file)return;
  try{if(file.size>MAX_FILE)throw new SettingsFileError('VALOPRAC 설정 파일이 아닙니다.');
   applyEntries(parseSettingsDocument(await file.text()).entries,update);setFailed(false);setMessage('설정 파일을 적용했습니다.');}
  catch(error){setFailed(true);setMessage(error instanceof SettingsFileError?error.message:'파일을 열지 못했습니다.');}};
 return <div className="settings-file">
  <div><button type="button" className="secondary-button" onClick={save}>설정 파일 저장</button>
   <button type="button" className="secondary-button" onClick={()=>picker.current?.click()}>설정 파일 불러오기</button></div>
  <input ref={picker} type="file" hidden accept=".json,application/json" onChange={e=>{void open(e.target.files?.[0]);e.currentTarget.value='';}}/>
  <p className="field-note">감도, 조준점, 키, 화면 정보, 소리와 저장한 배치를 담습니다. 그래픽 품질과 화면 비율은 컴퓨터마다 달라 담지 않습니다.</p>
  {message&&<p className={failed?'replay-error':'field-note'} role={failed?'alert':'status'}>{message}</p>}
 </div>;
}
