import {afterEach,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {useApp} from '../app/store';
import {parseRoute,TAB_PATHS} from '../app/navigation';
import {selectedTraining,trainingChoice} from '../app/trainingNavigation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {setLocale,translateText,missingTranslations,clearMissingTranslations} from '../i18n/locale';
import {FUNDAMENTAL_COURSES} from '../config/mapCourses';
import {History} from '../ui/History';
import {MainMenu} from '../ui/MainMenu';
import {MapLibrary} from '../ui/MapLibrary';
import {SettingsPanel} from '../ui/SettingsPanel';
import {TrainingPlatform} from '../ui/TrainingPlatform';
import {VersusPage} from '../ui/VersusPage';
import {SETTINGS_INDEX,SETTINGS_TAB_LABELS,searchSettings,type SettingsTab} from '../ui/settingsIndex';
import {reviewLabSession} from '../ui/reviewLabTransfer';
import {Simulation} from '../engine/simulation/Simulation';

const initial={...useApp.getInitialState()};
const state=(patch:Partial<ReturnType<typeof useApp.getState>>)=>{Object.assign(useApp.getInitialState(),patch);useApp.setState(patch);};
afterEach(async()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();});
const tabs=Object.keys(SETTINGS_TAB_LABELS) as SettingsTab[];
const panels=()=>Object.fromEntries(tabs.map(tab=>[tab,renderToStaticMarkup(<SettingsPanel initialTab={tab}/>)])) as Record<SettingsTab,string>;

describe('13.28 each function has one home',()=>{
 it('keeps both kinds of 1:1 on their own page and out of the training and map pages',()=>{
  state({settings:{...DEFAULT_SETTINGS,practiceMap:'complex'}});
  const versus=renderToStaticMarkup(<VersusPage/>),training=renderToStaticMarkup(<MainMenu/>),maps=renderToStaticMarkup(<MapLibrary/>);
  for(const label of ['실시간 1:1 대결','결투 시작'])expect(versus).toContain(label);
  for(const page of [training,maps])for(const label of ['실시간 1:1 대결','결투 시작','대기샷 시작'])expect(page).not.toContain(label);
  expect(TAB_PATHS.versus).toBe('/versus.html');expect(parseRoute('/versus.html')).toEqual({screen:'menu',activeTab:'versus'});
 });
 it('lists the fundamentals maps and the mixed drill as trainings that stay selected',()=>{
  for(const id of [...FUNDAMENTAL_COURSES.map(c=>c.id),'mixed'] as const){
   const choice=trainingChoice(id);expect(selectedTraining(choice.mode,{...DEFAULT_SETTINGS,...choice.settings})).toBe(id);
   state({mode:choice.mode,settings:{...DEFAULT_SETTINGS,...choice.settings}});
   expect(renderToStaticMarkup(<MainMenu/>).match(/class="mode-card selected"/g)).toHaveLength(1);
  }
 });
 it('still exports those trainings to the review lab as peeking sessions',()=>{
  for(const id of ['fd-preaim','mixed'] as const){const c=trainingChoice(id);
   expect(reviewLabSession(new Simulation('free','rifleA',{...DEFAULT_SETTINGS,...c.settings}).snapshot()).mode).toBe('peeking');}
 });
 it('leaves only own trainings under tools, and opens replays from records',()=>{
  const tools=renderToStaticMarkup(<TrainingPlatform/>);expect(tools.match(/role="tab"/g)).toHaveLength(3);expect(tools).not.toContain('리플레이</button>');
  state({history:[]});expect(renderToStaticMarkup(<History/>)).toContain('리플레이</button>');
 });
 it('shows every on/off setting on exactly one settings tab',()=>{
  const all=Object.values(panels()).join('');
  for(const label of ['프레임 성능 표시','입력 진단 표시','이동 물리 진단 표시','개발자용 봇 조준 진단','발소리 누적 게이지 표시','자유 훈련 사격 통계 표시','GPU 대기 프레임 줄이기'])
   expect(all.split(`<span>${label}</span>`).length-1,label).toBe(1);
  for(const label of ['발소리 음량','점프 입력 버퍼','수평 시야각'])expect(all.split(`aria-label="${label}"`).length-1,label).toBe(1);
 });
});
describe('13.28 settings search',()=>{
 it('names only controls that are on the tab it opens',()=>{
  const text=panels();
  for(const {tab,label} of SETTINGS_INDEX)expect(text[tab].replace(/<[^>]*>/g,'\n'),`${tab}: ${label}`).toContain(label);
 });
 it('finds settings by Korean name, spacing variants, everyday words and English',async()=>{
  const first=(q:string)=>searchSettings(q)[0];
  expect(first('앉기').tab).toBe('controls');expect(first('전체화면').label).toBe('전체 화면 전환');expect(first('dpi').label).toBe('마우스 해상도');
  expect(first('크로스헤어').tab).toBe('crosshair');expect(first('미니맵').tab).toBe('hud');expect(first('볼륨').tab).toBe('audio');expect(first('FOV').label).toBe('수평 시야각');
  expect(searchSettings('  ')).toEqual([]);expect(searchSettings('없는설정이름')).toEqual([]);
  await setLocale('en');expect(searchSettings('crouch',translateText)[0].tab).toBe('controls');
 });
 it('has English for every entry, tab and the new pages',async()=>{
  await setLocale('en');clearMissingTranslations();
  for(const {label,tab} of SETTINGS_INDEX){translateText(label);translateText(SETTINGS_TAB_LABELS[tab]);}
  panels();renderToStaticMarkup(<VersusPage/>);renderToStaticMarkup(<TrainingPlatform/>);renderToStaticMarkup(<MainMenu/>);
  expect(missingTranslations()).toEqual([]);
 });
});
