import {describe,expect,it,afterEach} from 'vitest';
import {renderToString} from 'react-dom/server';
import {useApp} from '../app/store';
import {History} from '../ui/History';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_WARMUP_OPTIONS,type ExerciseOptions} from '../training/exercises/types';
import {exerciseTrend,modeTrendSessions} from '../training/exercises/trend';
import type {SessionData} from '../engine/types';

// 13.06 content: one-minute tasks are saved as free-practice sessions. Their scores had no trend
// of their own, and their headshot accuracy was mixed into the free-practice trend. The history
// now shows a score trend per task and leaves the tasks out of the mode trends.
function session(id:number,options:ExerciseOptions|null,score=0,completed=true):SessionData{
 const s=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,practiceMap:'range'},options?{exercise:options}:{}).snapshot();
 return {...s,id:`s${id}`,createdAt:1_700_000_000_000+id*60_000,exercise:s.exercise&&{...s.exercise,completed,score,elapsedSeconds:completed?60:20}};
}
// History is newest first.
const history=[session(9,DEFAULT_WARMUP_OPTIONS,31),session(8,DEFAULT_EXPOSURE_OPTIONS,40),session(7,null),session(6,DEFAULT_WARMUP_OPTIONS,12,false),
 session(5,DEFAULT_WARMUP_OPTIONS,27),session(4,DEFAULT_WARMUP_OPTIONS,22)];

const initial={...useApp.getInitialState()};
afterEach(()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);});

describe('13.06 one-minute task score trend',()=>{
 it('takes the completed runs of one task, oldest first',()=>{
  expect(exerciseTrend(history,'warmup').map(p=>[p.id,p.score])).toEqual([['s4',22],['s5',27],['s9',31]]);
  expect(exerciseTrend(history,'exposure').map(p=>p.score)).toEqual([40]);
  expect(exerciseTrend(history,'flash')).toEqual([]);
  expect(exerciseTrend(history,'warmup',2).map(p=>p.id)).toEqual(['s5','s9']);
 });
 it('leaves one-minute tasks out of the free-practice headshot trend',()=>{
  expect(modeTrendSessions(history,'free').map(s=>s.id)).toEqual(['s7']);
 });
 it('shows the task trend on the history screen',()=>{
  const patch={screen:'menu' as const,activeTab:'history' as const,history};Object.assign(useApp.getInitialState(),patch);useApp.setState(patch);
  const html=renderToString(<History/>);
  expect(html).toContain('1분 과제 점수 추이');
  expect(html).toContain('aria-label="최근 1분 과제 점수 추이"');
  for(const score of [22,27,31])expect(html).toContain(` · ${score}</title>`);
  expect(html).not.toContain(' · 12</title>');
 });
});
