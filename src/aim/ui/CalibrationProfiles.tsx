import {useMemo,useState} from 'react';
import {useApp} from '../../app/store';
import type {AimRecord,AimSetup} from '../types';
import {calibrationFromSettings,compareCalibration,sensitivityTravel,CALIBRATION_LIMITATIONS} from '../precision/calibration';
import {createCalibrationProfile,loadCalibrationProfiles,saveCalibrationProfile,selectCalibrationProfile,deleteCalibrationProfile,exportCalibrationProfiles,importCalibrationProfiles} from '../precision/profiles';
import {number} from './AimCharts';
import {useStored} from '../../ui/useStored';
export function CalibrationProfiles({setup,setSetup,records}:{setup:AimSetup;setSetup:(setup:AimSetup)=>void;records:AimRecord[]}){
 const settings=useApp(s=>s.settings),[collection,setCollection]=useStored(()=>loadCalibrationProfiles()),[name,setName]=useState('내 기본 입력 환경'),[notice,setNotice]=useState(''),config=useMemo(()=>calibrationFromSettings(settings,{dpi:setup.dpi,viewport:typeof window!=='undefined'?[window.innerWidth,window.innerHeight]:[1920,1080],weapon:'neutral',ads:false}),[setup.dpi,settings.fov,settings.degreesPerCount,settings.adsSensitivity]),travel=sensitivityTravel(setup.base,config),selected=collection.profiles.find(p=>p.id===collection.selectedId),checks=records.map(r=>compareCalibration(r.meta,config,{aspectKnown:false})),legacy=checks.filter(c=>c.legacy).length,incompatible=checks.filter(c=>!c.legacy&&!c.compatible).length;
 const refresh=()=>setCollection(loadCalibrationProfiles());
 const download=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(exportCalibrationProfiles(),null,2)],{type:'application/json'})),anchor=document.createElement('a');
   anchor.href=url;
   anchor.download='VALOPRAC-input-profiles.json';
   anchor.click();
   setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <section className="settings-card precision-calibration"><header className="precision-section-heading"><div><small>입력 환경</small><h2>입력 보정과 프로필</h2></div><span>로컬 보관</span></header><div className="calibration-readouts"><div><small>사용자 신고 DPI</small><b>{setup.dpi}</b></div><div><small>eDPI</small><b>{number(travel.edpi,'',0)}</b></div><div><small>예상 cm/360°</small><b>{number(travel.cm360,'cm',1)}</b></div><div><small>예상 180° 이동</small><b>{number(travel.travelCm,'cm',1)}</b></div></div><p>수평 시야 {settings.fov}° · 현재 창 비율 {config.aspectRatio.toFixed(2)}:1 · 측정 캔버스 비율은 측정 중 기록 · 회전 계수 {settings.degreesPerCount}° · 일반 ADS 배율 {settings.adsSensitivity}배</p><p className="field-note">기록마다 DPI·시야·화면 비율·입력 승인 상태·ADS와 줌 배율을 함께 저장합니다. 입력 환경이 다른 측정은 같은 추천 근거로 합치지 않습니다. 메뉴에서는 실제 측정 캔버스 비율과 원시 입력 승인을 아직 확인하지 않습니다. {legacy>0?`이전 환경 지문이 없는 기록 ${legacy}회는 과거 기록으로 보존됩니다. `:''}{incompatible>0?`현재 환경과 다른 기록 ${incompatible}회는 별도 해석이 필요합니다.`:''}</p>
 <details><summary>프로필 저장 · 불러오기</summary><div className="aim-form-row"><label className="number-field">프로필 이름<input aria-label="입력 프로필 이름" value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label><label className="practice-select">저장한 입력 프로필<select aria-label="저장한 입력 프로필" value={collection.selectedId??''} onChange={e=>{const ok=selectCalibrationProfile(e.target.value||null);
   setNotice(ok?'비교할 프로필을 선택했습니다. 일반 훈련 설정은 그대로입니다.':'프로필 선택을 저장하지 못했습니다.');
   refresh();}}><option value="">현재 입력 환경</option>{collection.profiles.map(p=><option key={p.id} value={p.id}>{p.name} · {p.config.dpi} DPI · 감도 {p.sensitivity}</option>)}</select></label></div><div className="practice-buttons"><button onClick={()=>{try{const p=createCalibrationProfile(name,config,setup.base,{mousepadCm:setup.mousepad,comfortAngle:setup.comfortAngle??180});
   const saved=saveCalibrationProfile(p);
   if(saved)selectCalibrationProfile(p.id);
   setNotice(saved?'현재 실험 입력 환경을 저장했습니다.':'프로필을 저장하지 못했습니다.');
   refresh();}catch(e){setNotice(e instanceof Error?e.message:'입력 값을 확인하세요.');}}}>현재 환경을 새 프로필로 저장</button><button disabled={!selected} onClick={()=>{if(selected){setSetup({...setup,base:selected.sensitivity,dpi:selected.config.dpi,mousepad:selected.mousepadCm,comfortAngle:selected.comfortAngle});
   setNotice('선택한 감도·DPI·패드 거리를 실험 설정에 가져왔습니다. 실제 훈련 설정은 바뀌지 않았습니다.');}}}>선택 프로필을 실험 설정에 가져오기</button><button disabled={!selected} onClick={()=>{if(selected){const ok=deleteCalibrationProfile(selected.id);
   setNotice(ok?'선택한 프로필을 삭제했습니다. 측정 기록은 유지됩니다.':'프로필을 삭제하지 못했습니다.');
   refresh();}}}>선택 프로필 삭제</button></div>{selected&&<p className="field-note">저장 환경: 수평 시야 {selected.config.fov}° · 비율 {selected.config.aspectRatio.toFixed(2)}:1 · 입력 {selected.config.inputMode}. 저장한 시야·입력 방식과 현재 화면이 다르면 이전 측정을 재사용하지 않습니다.</p>}
 <div className="practice-buttons"><button onClick={download}>입력 프로필 내보내기</button><label className="profile-import">프로필 JSON 가져오기<input aria-label="입력 프로필 JSON 가져오기" type="file" accept="application/json,.json" onChange={e=>{const file=e.target.files?.[0];
   if(!file)return;
   if(file.size>200000){setNotice('프로필 파일은 200KB 이하여야 합니다.');
   return;}
   void file.text().then(text=>{const result=importCalibrationProfiles(text);
   setNotice(result.persisted?`${result.imported}개 프로필을 가져왔습니다. ${result.skipped}개 항목은 건너뛰었습니다.`:'프로필 형식 또는 저장소 권한을 확인하세요.');
   refresh();}).catch(()=>setNotice('프로필 파일을 읽지 못했습니다.'));
   e.currentTarget.value='';}}/></label></div></details>
 {notice&&<p role="status" className="inline-notice">{notice}</p>}<details><summary>무엇을 측정하고 무엇을 추정하나요?</summary><ul>{CALIBRATION_LIMITATIONS.map(text=><li key={text}>{text}</li>)}</ul><p>cm/360° = 914.4 ÷ (신고 DPI × 감도 × 도/델타 계수). 화면 이벤트의 빈도를 하드웨어 폴링 빈도로 표시하지 않습니다.</p></details></section>;
}
