import {useState} from 'react';
import {Play} from 'lucide-react';
import {useApp} from '../app/store';
import {ALL_WEAPONS} from '../config/weapons';
import type {GunId} from '../engine/types';
import {gunFor,TASK_ROUNDS,TASK_SECONDS,taskGuns,WEAPON_TASK_VERSION,WEAPON_TASKS,weaponTask,type BotSkill,type WeaponTaskId} from '../training/weaponTasks/conditions';
import {findRecord,gunsUsed,recommendTask} from '../training/weaponTasks/records';
import {useWeaponTasks} from '../training/weaponTasks/useWeaponTasks';
import {DEFENDER_SKILL_LABELS} from './CombatControls';
import {RunText} from './WeaponTaskOutcome';
import './weaponTask.css';

/** Training page: the four weapon tasks, the gun, and the bot where there is one. */
export function WeaponTaskSetup(){
 const history=useApp(s=>s.history),start=useApp(s=>s.startWeaponTask),weapon=useApp(s=>s.weapon),primary=useApp(s=>s.primaryWeapon),secondary=useApp(s=>s.secondaryWeapon);
 const records=useWeaponTasks(s=>s.records),[advised]=useState(()=>recommendTask(history,records));
 const [task,setTask]=useState<WeaponTaskId>(advised?.task??'sniper'),[chosen,setChosen]=useState<Partial<Record<WeaponTaskId,GunId>>>({});
 const [skill,setSkill]=useState<BotSkill>(useApp.getState().settings.defenderSkill);
 const spec=weaponTask(task),gun=chosen[task]??gunFor(task,weapon,primary,secondary,...gunsUsed(history));
 const record=findRecord(records,{version:WEAPON_TASK_VERSION,task,weapon:gun,skill:spec.kind==='duel'?skill:null});
 return <section className="utility-task-panel weapon-task-setup" aria-labelledby="weapon-task-title">
  <header className="training-brief">
   <h2 className="training-brief-title" id="weapon-task-title">무기별 과제</h2>
   <p className="training-brief-description">무기마다 꼭 필요한 기술 하나를 따로 연습하고 잽니다. 무기와 훈련 조건은 과제 동안만 바뀌고, 끝나면 원래대로 돌아옵니다.</p>
  </header>
  <div className="weapon-task-list" role="radiogroup" aria-label="무기별 과제 선택">{WEAPON_TASKS.map(t=><label key={t.id} data-selected={t.id===task||undefined}>
   <input type="radio" name="weapon-task" value={t.id} checked={t.id===task} onChange={()=>setTask(t.id)}/>
   <span className="weapon-task-name"><b>{t.title}</b>{t.id===advised?.task&&<em>추천</em>}</span>
   <small><span>{t.gun}</span> · <span>{t.kind==='range'?`${TASK_SECONDS}초`:`${TASK_ROUNDS}라운드`}</span></small></label>)}</div>
  <p className="weapon-task-how">{spec.how}</p>
  <div className="weapon-task-choices">
   <label className="practice-select">사용 무기<select aria-label="과제에 쓸 무기" value={gun} onChange={e=>setChosen({...chosen,[task]:e.target.value as GunId})}>
    {taskGuns(task).map(id=><option key={id} value={id}>{ALL_WEAPONS[id].name}</option>)}</select></label>
   {spec.kind==='duel'&&<label className="practice-select">봇 실력<select aria-label="과제 봇 실력" value={skill} onChange={e=>setSkill(e.target.value as BotSkill)}>
    {(Object.keys(DEFENDER_SKILL_LABELS) as BotSkill[]).map(id=><option key={id} value={id}>{DEFENDER_SKILL_LABELS[id]}</option>)}</select></label>}
  </div>
  <p className="weapon-task-best"><span>최고 기록</span> <b>{record?<RunText task={task} run={record.best}/>:'아직 없음'}</b></p>
  <button type="button" className="start-button" onClick={()=>start(task,{weapon:gun,skill})}><span><strong>과제 시작</strong></span><Play size={18} fill="currentColor" aria-hidden="true"/></button>
  <p className="start-note">최고 기록은 무기마다, 봇이 있는 과제는 봇 실력마다 따로 남습니다.</p>
 </section>;
}
