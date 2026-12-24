import {Play,Target} from 'lucide-react';
import {useApp} from '../app/store';
import {ALL_WEAPONS} from '../config/weapons';
import type {SessionData} from '../engine/types';
import {isGun,taskFor,WEAPON_TASK_VERSION,weaponTask,type WeaponTaskId} from '../training/weaponTasks/conditions';
import {findRecord,lastPlayed,type TaskRun,type TaskVerdict} from '../training/weaponTasks/records';
import type {TaskHint,WeaponTaskLive,WeaponTaskReport} from '../training/weaponTasks/WeaponTaskRun';
import {useWeaponTasks} from '../training/weaponTasks/useWeaponTasks';
import {DEFENDER_SKILL_LABELS} from './CombatControls';
import './weaponTask.css';

const share=(part:number,whole:number)=>whole>0?`${Math.round(part/whole*100)}%`:'—';
const seconds=(v:number|null)=>v===null?'—':`${v.toFixed(2)}초`;
/** What separates two equal scores, by task. */
const TIE:Record<WeaponTaskId,string>={sniper:'평균 노출',rifle:'평균 옮기기',sidearm:'이길 때까지',close:'맞은 횟수'};
export function RunText({task,run}:{task:WeaponTaskId;run:Pick<TaskRun,'score'|'tie'>}){
 return <><span>{weaponTask(task).score}</span> {run.score}{run.tie!==null&&<> · <span>{TIE[task]}</span> {task==='close'?`${run.tie}회`:seconds(run.tie)}</>}</>;}

/** The measured figures, each with what it says. */
function figures(r:WeaponTaskReport):[string,string,string][]{
 if(r.sniper){const s=r.sniper;return [
  ['켠 뒤 발사까지',seconds(s.scopeToShot),'짧을수록 스코프를 켜 둔 채 기다리지 않은 것입니다.'],
  ['명중률',share(s.hits,s.shots),`${s.hits} / ${s.shots}`],
  ['노출 시간',seconds(s.exposure),'표적이 나온 뒤 다른 무기로 바꿀 때까지의 평균입니다.']];}
 if(r.rifle){const s=r.rifle;return [
  ['조준 옮기는 시간',seconds(s.transfer),'한 명을 잡은 뒤 다음 적을 처음 맞힐 때까지의 평균입니다.'],
  ['낭비한 총알',`${s.wasted}`,`${s.wasted} / ${s.shots}`]];}
 const s=r.rounds;if(!s)return [];
 const won:[string,string,string]=['승률',share(s.wins,s.rounds),`${s.wins} / ${s.rounds}`];
 return r.task==='sidearm'?[won,
  ['싸운 거리',s.distance===null?'—':`${s.distance.toFixed(1)}m`,'라운드가 끝난 순간의 평균 거리입니다.'],
  ['첫 발 명중',share(s.openingHits,s.openings),`${s.openingHits} / ${s.openings}`]]
  :[won,['맞은 횟수',`${s.hitsTaken}회`,'적게 맞을수록 잘 움직인 것입니다.'],
  ['이동 중 명중률',share(s.movingHits,s.movingShots),`${s.movingHits} / ${s.movingShots}`]];
}
const VERDICT:Record<TaskVerdict,string>={first:'첫 기록입니다. 다음부터 이 기록과 비교합니다.',best:'최고 기록을 새로 세웠습니다.',below:'최고 기록에는 못 미쳤습니다.',
 short:'끝까지 하지 않아 기록에 넣지 않았습니다.',changed:'도중에 훈련 조건이 바뀌어 기록에 넣지 않았습니다.'};

/** Results screen and history: what the task measured, and how it compares with this gun's own record. */
export function WeaponTaskOutcome({session}:{session:SessionData}){
 const {records,last}=useWeaponTasks(),r=session.weaponTask;if(!r)return null;
 const spec=weaponTask(r.task),mine=last?.session===session.id?last:null,record=findRecord(records,r);
 return <section className="data-card weapon-task-outcome" aria-labelledby="weapon-task-outcome-title">
  <h3 id="weapon-task-outcome-title"><Target size={17} aria-hidden="true"/> <span>{spec.title}</span></h3>
  <p className="weapon-task-with"><span>{ALL_WEAPONS[r.weapon].name}</span>{r.skill&&<> · <span>봇 실력</span> <span>{DEFENDER_SKILL_LABELS[r.skill]}</span></>}</p>
  <dl className="weapon-task-figures">
   <div><dt>{spec.score}</dt><dd>{r.score}</dd>{r.sniper&&<dd>{r.score} / {r.sniper.targets}</dd>}</div>
   {figures(r).map(([label,value,note])=><div key={label}><dt>{label}</dt><dd>{value}</dd><dd>{note}</dd></div>)}
  </dl>
  {mine&&<p className="weapon-task-verdict" data-verdict={mine.verdict} role="status">{VERDICT[mine.verdict]}</p>}
  {mine?.before&&<p className="weapon-task-note"><span>{mine.verdict==='best'?'이전 최고 기록':'최고 기록'}</span> · <RunText task={r.task} run={mine.before}/></p>}
  {!mine&&record&&<p className="weapon-task-note"><span>최고 기록</span> · <RunText task={r.task} run={record.best}/></p>}
  {record&&record.recent.length>1&&<p className="weapon-task-note"><span>최근 점수</span> · {record.recent.map(run=>run.score).join(' → ')}</p>}
 </section>;
}

const DUE_DAYS=7;
/** Results screen, beside the coach: the task for the gun just used, when it has not been done for a week. */
export function WeaponTaskAdvice({session}:{session:SessionData}){
 const records=useWeaponTasks(s=>s.records),start=useApp(s=>s.startWeaponTask),o=session.sessionOptions,spec=taskFor(session.weapon);
 if(!spec||o?.weaponTask||o?.skillTest||o?.coach||o?.listen||session.versus||session.runtime==='unreal')return null;
 const last=lastPlayed(records,spec.id);
 if(session.createdAt-last<DUE_DAYS*86_400_000)return null;
 return <section className="data-card weapon-task-advice" aria-labelledby="weapon-task-advice-title"><div>
   <h3 id="weapon-task-advice-title">이 무기에 필요한 기술</h3>
   <p><b>{spec.title}</b> · <span>{last?'한 번 더 재서 지난 기록과 비교해 보세요.':'아직 재 보지 않은 과제입니다.'}</span></p></div>
  <button type="button" className="secondary-button"
   onClick={()=>start(spec.id,{weapon:isGun(session.weapon)?session.weapon:undefined})}><Play size={15} fill="currentColor" aria-hidden="true"/> <span>과제 시작</span></button>
 </section>;
}

/** Briefing: the record to beat. */
export function WeaponTaskBrief(){
 const run=useApp(s=>s.sessionOptions.weaponTask),skill=useApp(s=>s.settings.defenderSkill),records=useWeaponTasks(s=>s.records);
 if(!run)return null;
 const record=findRecord(records,{version:WEAPON_TASK_VERSION,task:run.task,weapon:run.weapon,skill:weaponTask(run.task).kind==='duel'?skill:null});
 return <p className="weapon-task-brief"><b>무기별 과제</b> · {record?<><span>최고 기록</span> · <RunText task={run.task} run={record.best}/></>:<span>첫 기록에 도전</span>}</p>;
}

const HINT:Record<TaskHint,string>={return:'시작 자리로 돌아오면 다음 표적이 나옵니다',rearm:'저격총을 다시 드세요',unscope:'스코프를 끄고 기다리세요'};
export function WeaponTaskHint({live}:{live:WeaponTaskLive|undefined}){
 return live?.hint?<p className="weapon-task-hint" role="status">{HINT[live.hint]}</p>:null;}
