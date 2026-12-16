import {describe,expect,it,afterEach} from 'vitest';
import {renderToString} from 'react-dom/server';
import {useApp} from '../app/store';
import {History} from '../ui/History';
import {ExerciseTrend} from '../ui/ResultDetails';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {DEFAULT_EXPOSURE_OPTIONS,DEFAULT_FLASH_OPTIONS,type ExerciseOptions} from '../training/exercises/types';
import {exerciseTrend} from '../training/exercises/trend';
import type {SessionData,WeaponId} from '../engine/types';

// 13.13 content (C37): the one-minute task trend kept only the newest run's task settings, so runs with
// different weapons shared one line. A shooting task's score depends on the weapon (the same 0.3 s head aim
// scores 58 exposure kills with the Vandal, 47 with the Sheriff, none with the unscoped Operator). The warm-up
// and exposure trends now keep the newest run's weapon, as the personal best does, and name it.
function session(id:number,weapon:WeaponId,options:ExerciseOptions,score:number):SessionData{
 const s=new Simulation('free',weapon,{...DEFAULT_SETTINGS,practiceMap:'range'},{exercise:options}).snapshot();
 return {...s,id:`s${id}`,createdAt:1_700_000_000_000+id*60_000,exercise:{...s.exercise!,completed:true,score,elapsedSeconds:60}};
}
// History is newest first.
const history=[session(9,'sheriff',DEFAULT_EXPOSURE_OPTIONS,47),session(8,'rifleA',DEFAULT_EXPOSURE_OPTIONS,58),
 session(7,'sheriff',DEFAULT_EXPOSURE_OPTIONS,44),session(6,'operator',DEFAULT_EXPOSURE_OPTIONS,3),
 session(5,'rifleA',DEFAULT_FLASH_OPTIONS,20),session(4,'sheriff',DEFAULT_FLASH_OPTIONS,18)];

const initial={...useApp.getInitialState()};
afterEach(()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);});

describe('13.13 one-minute task trend per weapon',()=>{
 it('keeps the newest run\'s weapon for a shooting task',()=>{
  expect(exerciseTrend(history,'exposure').map(p=>[p.id,p.weapon,p.score])).toEqual([['s7','sheriff',44],['s9','sheriff',47]]);
  expect(exerciseTrend(history.slice(1),'exposure').map(p=>p.id)).toEqual(['s8']);
 });
 it('keeps every weapon for the flash task, whose score does not depend on it',()=>{
  expect(exerciseTrend(history,'flash').map(p=>p.id)).toEqual(['s4','s5']);
 });
 it('names the weapon under the shooting task trend',()=>{
  const shooting=renderToString(<ExerciseTrend points={exerciseTrend(history,'exposure')} label="제거" byWeapon/>);
  expect(shooting).toContain('셰리프');expect(shooting).not.toContain('밴달');
  expect(renderToString(<ExerciseTrend points={exerciseTrend(history,'flash')} label="회피" byWeapon={false}/>)).not.toContain('셰리프');
  // The history screen passes the weapon for the shooting tasks only.
  const patch={screen:'menu' as const,activeTab:'history' as const,history};Object.assign(useApp.getInitialState(),patch);useApp.setState(patch);
  expect(renderToString(<History/>)).toContain('1분 과제 점수 추이');
 });
});
