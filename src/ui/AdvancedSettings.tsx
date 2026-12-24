import {GraphicsQuality} from './GraphicsQuality';
import {OperatorScopeControls,usedByMovementTools} from './OperatorScopeControls';
import { useEffect, useState } from 'react';
import { useApp } from '../app/store';
import {WEAPON_ORDER, ALL_WEAPONS} from '../config/weapons';
import { AUDIO_PROFILES,AUDIO_ACTIONS,type AudioAction } from '../config/audio';
import { readAudioAssets,saveAudioAsset,deleteAudioAsset,type LocalAudioAsset } from '../storage/audioAssets';
import { BINDING_ACTIONS,type Settings } from '../engine/types';
import { InspectKeyField } from './InspectKeyField';
import { AimKeyField } from './AimKeyField';
import { isBindableKey } from '../config/settings';
const actions:Record<AudioAction,string>={fire:'발사',reload:'재장전',equip:'장착',elimination:'제거 확인',bolt:'볼트 회복',scope:'스코프 조작'};
const bindings:Record<typeof BINDING_ACTIONS[number],string>={forward:'앞으로',backward:'뒤로',left:'왼쪽',right:'오른쪽',walk:'걷기',crouch:'앉기',jump:'점프',reload:'재장전',weapons:'무기 선택'};
/** Why a key cannot be bound to an action, or null when it can. */
export function bindingKeyProblem(code:string,action:typeof BINDING_ACTIONS[number],s:Pick<Settings,'bindings'|'operatorZoomBinding'>&Partial<Pick<Settings,'movementTools'>>){
 if(['Digit1','Digit2','Digit3','Digit4'].includes(code))return '숫자 1·2·3·4는 무기 전환에 사용합니다.';
 if(!isBindableKey(code))return '이 키는 지정할 수 없습니다. 영문자, 숫자 0·5~9, 공백, Shift·Ctrl·Alt, 방향키를 사용하세요.';
 if(code===s.operatorZoomBinding)return '오퍼레이터 배율 전환에 사용 중인 키입니다.';
 if(Object.entries(s.bindings).some(([a,c])=>a!==action&&c===code))return '이미 사용 중인 키입니다.';
 if(usedByMovementTools(code,s))return '이동 도구에 사용 중인 키입니다.';
 return null;
}
export function AdvancedSettings({section='all'}:{section?:'all'|'graphics'|'controls'|'sensitivity'|'bindings'|'audio'}){
 const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings);const [assets,setAssets]=useState<LocalAudioAsset[]>([]),[authorized,setAuthorized]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{if(section==='all'||section==='audio')void readAudioAssets().then(setAssets).catch(()=>{});},[section]);
 const slider=(key:'adsSensitivity'|'scopeSensitivity25'|'scopeSensitivity5'|'firingVolume'|'handlingVolume'|'feedbackVolume',label:string,min:number,max:number)=><label className="range-field"><span>{label}<b>{s[key].toFixed(2)}</b></span><input type="range" aria-label={label} min={min} max={max} step="0.05" value={s[key]} onChange={e=>update({[key]:+e.target.value})}/></label>;
 return <div className="advanced-settings">{(section==='all'||section==='graphics')&&<GraphicsQuality/>}
 {(section==='all'||section==='controls'||section==='sensitivity'||section==='bindings')&&<section className="settings-card"><h3>{section==='sensitivity'?'정조준 감도와 스코프':section==='bindings'?'키 지정과 자세':'정조준과 키 설정'}</h3>{section!=='bindings'&&<>{slider('adsSensitivity','소총 1.25배 감도 배율',0.1,2)}{slider('scopeSensitivity25','오퍼레이터 2.5배 감도 배율',0.1,2)}{slider('scopeSensitivity5','오퍼레이터 5배 감도 배율',0.1,2)}<label className="practice-select">소총 정조준 방식<select aria-label="소총 정조준 방식" value={s.adsMode} onChange={e=>update({adsMode:e.target.value as Settings['adsMode']})}><option value="toggle">토글 · 다시 클릭할 때까지</option><option value="hold">누르고 유지</option></select></label>
 <OperatorScopeControls/></>}{section!=='sensitivity'&&<><label className="practice-select">앉기 방식<select value={s.crouchMode} onChange={e=>update({crouchMode:e.target.value as Settings['crouchMode']})}><option value="hold">누르고 유지</option><option value="toggle">토글</option></select></label>{(section==='all'||section==='controls')&&<><label className="range-field"><span>정조준 점 크기<b>{s.adsDotSize}픽셀</b></span><input type="range" min="1" max="4" step=".5" value={s.adsDotSize} aria-label="정조준 점 크기" onChange={e=>update({adsDotSize:+e.target.value})}/></label><label className="practice-toggle"><span>입력 진단 표시</span><input type="checkbox" checked={s.inputDiagnostics} onChange={e=>update({inputDiagnostics:e.target.checked})}/></label></>}<p className="field-note">기본 앉기는 C입니다. Ctrl도 지원하지만 Ctrl+W는 브라우저 탭을 닫을 수 있습니다. 훈련 시작 화면의 전체화면·키 잠금은 지원 브라우저에서만 단축키를 캡처합니다. Esc는 계속 사용할 수 있습니다. 마우스 원시 입력은 요청 결과와 실제 센서 경로를 구분합니다.</p><div className="binding-grid">{BINDING_ACTIONS.map(k=><label key={k}>{bindings[k]}<input aria-label={`${bindings[k]} 키`} readOnly value={s.bindings[k].replace('Key','').replace('Left',' 왼쪽').replace('Right',' 오른쪽').replace('Space','공백')} onKeyDown={e=>{if(e.key==='Tab')return;
   if(e.code==='Escape'){e.currentTarget.blur();
   return;}
   e.preventDefault();
   const problem=bindingKeyProblem(e.code,k,s);
   if(problem){setMessage(problem);
   return;}
   update({bindings:{...s.bindings,[k]:e.code}});
   setMessage('');}}/></label>)}
   <AimKeyField onProblem={setMessage}/><InspectKeyField onProblem={setMessage}/></div>
   <p className="field-note">입력칸을 선택한 뒤 사용할 키를 누르세요. 숫자 1·2·3·4는 무기 전환, 탈출 키는 마우스 잠금 해제입니다. {section!=='bindings'&&' 정조준 감도는 기본 감도 × 해당 배율의 설정값 ÷ 줌 배율로 적용됩니다. 2.5배와 5배는 독립적으로 저장됩니다.'}</p></>}</section>}
 {(section==='all'||section==='audio')&&<section className="settings-card audio-settings"><h3>사운드 설정 · 무기별 자체 제작음</h3>{slider('firingVolume','발사음 크기',0,1)}{slider('handlingVolume','장착·재장전 크기',0,1)}{slider('feedbackVolume','명중·제거 크기',0,1)}
 <p className="field-note">기본 음원은 모두 자체 제작 대체음입니다. 라이엇 원본 녹음이 아닙니다. 아래 프로필에 권한이 있는 파일을 등록하면 이 브라우저에서만 사용합니다.</p><label className="practice-toggle"><span>선택할 음원을 사용할 권한이 있습니다</span><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/></label>
 <div className="audio-profiles">{WEAPON_ORDER.map(id=><article key={id}><h4>{ALL_WEAPONS[id].name} <small>자체 제작 음원 프로필</small></h4><p>{AUDIO_PROFILES[id].alternative}</p>{AUDIO_ACTIONS.map(action=>{const local=assets.find(a=>a.id===`${id}:${action}`);return <div className="audio-asset" key={action}><span>{actions[action]}</span><label className={`audio-file ${!authorized?'disabled':''}`}><span>{local?'등록된 파일 변경':'권한 있는 음원 선택'}</span><input aria-label={`${ALL_WEAPONS[id].name} ${actions[action]} 음원`} type="file" accept=".wav,.mp3,.ogg,.m4a,.flac" disabled={!authorized} onChange={e=>{const file=e.target.files?.[0];if(!file)return;setMessage('음원 확인 중…');void saveAudioAsset(id,action,file,authorized).then(readAudioAssets).then(a=>{setAssets(a);setMessage('저장했습니다. 다음 훈련부터 적용됩니다.');}).catch(err=>setMessage(err instanceof Error?err.message:'저장하지 못했습니다.'));e.target.value='';}}/></label>{local&&<button onClick={()=>{void deleteAudioAsset(local.id).then(readAudioAssets).then(setAssets).catch(()=>setMessage('음원 삭제에 실패했습니다.'));}}>기본음 복원</button>}<small>{local?`사용자 음원 · ${local.name}`:'자체 제작 대체음'}</small></div>;})}</article>)}</div><p className="field-note">파일당 2메가바이트·8초 이하. 업로드한 파일은 서버로 전송하지 않습니다. 브라우저 데이터 삭제 시 함께 지워집니다.</p></section>}{message&&<p className="inline-notice" role="status">{message}</p>}</div>;
}
