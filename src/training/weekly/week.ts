// 13.38 weekly report: the calendar. Weeks start on Monday in the player's own time zone.
// Light on purpose: the first screen loads it for its one-line notice; the report itself is report.ts.
import type {SessionData} from '../../engine/types';
import {dayOf} from '../daily/daily';

/** The Monday (YYYY-MM-DD) of the newest report the player has opened. */
export const WEEKLY_SEEN_KEY='valoprac-weekly-seen-v1';
/** Midnight of the Monday `weeks` weeks from the one `time` is in. Goes by the calendar, so a clock change does not move it. */
export function weekStart(time:number,weeks=0):number{
  const d=new Date(time);
  return new Date(d.getFullYear(),d.getMonth(),d.getDate()-(d.getDay()+6)%7+7*weeks).getTime();
}
export const weekKey=(time:number)=>dayOf(weekStart(time));
/** Whether the week that ended last has something in it. */
export function lastWeekPlayed(history:readonly SessionData[],now:number):boolean{
  const from=weekStart(now,-1),to=weekStart(now);
  return history.some(s=>s.createdAt>=from&&s.createdAt<to);
}
export function reportSeen(now:number):boolean{
  try{return (localStorage.getItem(WEEKLY_SEEN_KEY)??'')>=dayOf(weekStart(now,-1));}catch{return true;}
}
export function markReportSeen(now:number){try{localStorage.setItem(WEEKLY_SEEN_KEY,dayOf(weekStart(now,-1)));}catch{/* Without storage the notice returns. */}}
