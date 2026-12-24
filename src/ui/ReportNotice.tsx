import {ArrowUpRight} from 'lucide-react';
import {TAB_PATHS,shouldNavigateLocally} from '../app/navigation';
import {useApp} from '../app/store';
import {retestDue} from '../training/skillTest/skillTest';
import {useSkillTest} from '../training/skillTest/useSkillTest';
import {lastWeekPlayed,reportSeen} from '../training/weekly/week';
import './skillTest.css';

/** 13.40, training page: one line when last week's report is unread, otherwise when the skill test is two weeks old. */
export function ReportNotice(){
 const history=useApp(s=>s.history),setTab=useApp(s=>s.setTab),records=useSkillTest(s=>s.records),now=Date.now();
 const view=!reportSeen(now)&&lastWeekPlayed(history,now)?'weekly':retestDue(records,now)?'skill-test':null;
 if(!view)return null;
 return <p className="report-notice"><span>{view==='weekly'?'지난주 훈련 리포트가 나왔습니다.':'마지막 실력 측정이 2주를 넘었습니다.'}</span>
  <a href={`${TAB_PATHS.history}#${view}`} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();setTab('history',view);}}}>
   <span>{view==='weekly'?'리포트 보기':'측정 결과 보기'}</span><ArrowUpRight size={13} aria-hidden="true"/></a></p>;
}
