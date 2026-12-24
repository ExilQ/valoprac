import {TACTICAL_COURSES} from '../config/mapCourses';
import {Panel} from '../components/utility/Controls';
import {useApp} from '../app/store';
import type {PracticeMap} from '../engine/types';
import {trainingMapTitle} from './trainingPresentation';

const MAPS:readonly PracticeMap[]=['range','tactical','long','garage','site','mid','tower','multi','complex','bunny','wallbang',...TACTICAL_COURSES.map(course=>course.id)];

/** Setup of the save, restore and ghost tools for repeating one jump or path. */
export function MovementToolSetup(){
 const start=useApp(s=>s.startSession),settings=useApp(s=>s.settings),update=useApp(s=>s.updateSettings),tools=settings.movementTools;
 const key=(code:string)=>code.replace('Key','');
 return <Panel className="movement-tool-setup"><h2>이동 반복 연습</h2><p>점프와 공중 조향은 직접 조작합니다. 저장 위치·이륙점으로 돌아와 같은 구간을 다시 시도하고, 이전 시도를 고스트로 비교하세요.</p>
  <label className="toggle-field"><span>이동 도구 사용</span><input type="checkbox" checked={tools.enabled} onChange={e=>update({movementTools:{...tools,enabled:e.target.checked}})}/></label>
  <label className="practice-select">연습할 맵<select aria-label="이동 연습 맵" value={settings.practiceMap} onChange={e=>update({practiceMap:e.target.value as PracticeMap})}>
   {MAPS.map(map=><option key={map} value={map}>{trainingMapTitle({practiceMap:map})}</option>)}</select></label>
  <p>위치 저장 {key(tools.bindings.save)} · 복원 {key(tools.bindings.restore)} · 이륙점 {key(tools.bindings.takeoff)} · 시도 초기화 {key(tools.bindings.reset)}</p>
  <p className="field-note">키 지정·속도 그래프·고스트 생성은 훈련 중 Esc 메뉴의 이동 도구에서 사용할 수 있습니다. 고스트와 검토 카메라는 충돌·명중 판정을 바꾸지 않습니다.</p>
  <button className="primary-button" onClick={()=>{update({movementTools:{...tools,enabled:true}});start({});}}>현재 맵에서 이동 연습 시작</button>
 </Panel>;
}
