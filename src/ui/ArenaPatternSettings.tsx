import {useState} from 'react';
import {ARENA_TONES,loadArenaTone,storeArenaTone,type ArenaTone} from '../config/arenaTone';
import {ARENA_PATTERNS,loadArenaPatterns,storeArenaPatterns,type ArenaPattern,type ArenaPatternPreferences} from '../config/arenaPatterns';
import {useStored} from './useStored';

export function ArenaPatternSettings(){
 const [patterns,setPatterns]=useStored(loadArenaPatterns);
 const [tone,setTone]=useStored(loadArenaTone);
 const [message,setMessage]=useState('');
 function updateTone(next:ArenaTone){
  setTone(next);
  setMessage(storeArenaTone(next)?'다음 훈련부터 적용됩니다.':'이번 접속 동안만 적용됩니다. 브라우저에 저장할 수 없습니다.');
 }
 function update(patch:Partial<ArenaPatternPreferences>){
  const next={...patterns,...patch};
  try{storeArenaPatterns(next);setPatterns(next);setMessage('다음 훈련부터 적용됩니다.');}
  catch{setMessage('브라우저에서 재질 설정을 저장할 수 없습니다.');}
 }
 return <section className="settings-card arena-patterns">
  <h3>훈련장 표면 재질</h3>
  <div className="settings-grid">
   <div className="arena-pattern-control">
    <label>배경 톤<select value={tone} onChange={event=>updateTone(event.target.value as ArenaTone)}>
     {ARENA_TONES.map(([value,name])=><option key={value} value={value}>{name}</option>)}
    </select></label>
    <p className="field-note">편안하게: 벽·하늘의 눈부심과 채도를 낮춰 봇과 조준점이 먼저 보입니다.</p>
   </div>
   {([['floor','floorScale','바닥'],['walls','wallScale','벽']] as const).map(([key,scale,label])=><div className="arena-pattern-control" key={key}>
    <label>{label} 패턴<select value={patterns[key]} onChange={event=>update({[key]:event.target.value as ArenaPattern})}>
     {ARENA_PATTERNS.map(([value,name])=><option key={value} value={value}>{name}</option>)}
    </select></label>
    <label>{label} 패턴 반복 간격 · {patterns[scale]}m<input type="range" min=".25" max="8" step=".05" value={patterns[scale]} disabled={patterns[key]==='plain'} onChange={event=>update({[scale]:Number(event.target.value)})}/></label>
   </div>)}
  </div>
  <p className="field-note">표면 무늬는 실제 훈련장과 편집기의 3D 재질 보기에 적용됩니다.</p>
  {message&&<p role="status">{message}</p>}
 </section>;
}
