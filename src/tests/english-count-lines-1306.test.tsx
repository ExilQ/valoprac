import {afterEach,beforeAll,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput,type SessionData} from '../engine/types';
import {DEFAULT_WARMUP_OPTIONS} from '../training/exercises/types';
import {createScenario} from '../training/scenarios/templates';
import {ExerciseResults} from '../ui/ExerciseTraining';
import {ScenarioEditor} from '../ui/ScenarioEditor';
import {setLocale} from '../i18n/locale';

// 13.13 (C48): two count lines were translated piece by piece: the warm-up result read "Fire 30 shots · accuracy
// 50.0% · escaped targets 22" and the scenario editor "Defender 3 people". Each language now writes the whole line.
let warmup:SessionData;
beforeAll(()=>{const s=new Simulation('free','rifleA',structuredClone(DEFAULT_SETTINGS),{exercise:DEFAULT_WARMUP_OPTIONS});s.running=true;
 for(let n=0;n<7200;n++)s.step(1/120,emptyInput());warmup=s.snapshot();},60000);
afterEach(async()=>{await setLocale('ko');});
const results=()=>renderToStaticMarkup(<ExerciseResults session={warmup} onRetry={()=>{}} onExit={()=>{}}/>);
describe('count lines in English and Korean',()=>{
 it('writes the warm-up result line whole',async()=>{
  const w=warmup.exercise!.warmup!;
  expect(results()).toContain(`발사 ${w.shots}발 · 명중률 ${w.hitAccuracy.toFixed(1)}% · 지나간 표적 ${w.escaped}개`);
  await setLocale('en');const html=results();
  expect(html).toContain(`${w.shots} shots fired · ${w.hitAccuracy.toFixed(1)}% accuracy · ${w.escaped} targets escaped`);
  expect(html).not.toMatch(/Fire \d+ shots|items/);
 });
 it('counts defenders in the scenario editor',async()=>{
  const scenario=createScenario('vertical'),n=scenario.bots.length;
  expect(renderToStaticMarkup(<ScenarioEditor onStart={()=>{}} initialScenario={scenario}/>)).toContain(`수비수 ${n}명`);
  await setLocale('en');const html=renderToStaticMarkup(<ScenarioEditor onStart={()=>{}} initialScenario={scenario}/>);
  expect(html).toContain(`${n} defender${n===1?'':'s'}`);expect(html).not.toMatch(/people/);
 });
});
