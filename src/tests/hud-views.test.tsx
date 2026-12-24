import {afterEach,describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {GameHUD} from '../ui/GameHUD';
import {SettingsPanel} from '../ui/SettingsPanel';
import {useApp} from '../app/store';
import {trainingChoice} from '../app/trainingNavigation';
import {DEFAULT_SETTINGS,SETTINGS_KEY,loadSettingsForApplication,persistSettings,sanitizeSettings} from '../config/settings';
import {Simulation} from '../engine/simulation/Simulation';
import {simulationChecksum} from '../engine/replay/integrity';
import {ReplayRecorder} from '../engine/replay/recording';
import {validateReplay} from '../engine/replay/validation';
import {INITIAL_TELEMETRY} from '../engine/Runtime';
import {InputDiagnostics} from '../engine/input/InputDiagnostics';
import {clearMissingTranslations,missingTranslations,setLocale} from '../i18n/locale';
import type {HudView,Settings} from '../engine/types';

const PARTS={map:'class="hearing-map"',steps:'class="footstep-gauge',speed:'class="braking-hud"',stats:'class="practice-stat-hud"',
 performance:'class="performance-hud"',hints:'class="game-bottom-center"',slots:'class="weapon-slots-hud"',physics:'class="movement-profile-status"',
 recoil:'live-recoil'} as const;
type Training=Parameters<typeof trainingChoice>[0];
function hud(training:Training,hudView:HudView,patch:Partial<Settings>={}){
 const choice=trainingChoice(training),settings=sanitizeSettings({...DEFAULT_SETTINGS,...choice.settings,hudView,...patch});
 const s=new Simulation(choice.mode,'rifleA',settings),input={diagnostics:new InputDiagnostics(),locked:false,rawConfirmation:'accepted',keyboardStatus:'idle'};
 const before=simulationChecksum(s);
 const html=renderToStaticMarkup(<GameHUD runtime={{simulation:s,input} as never} settings={settings} mode={choice.mode} weapon="rifleA"
  telemetry={{...INITIAL_TELEMETRY,summary:s.summary(),health:150}}/>);
 expect(simulationChecksum(s)).toBe(before);
 return{html,shown:Object.entries(PARTS).filter(([,mark])=>html.includes(mark)).map(([name])=>name)};
}
const store=(items:Record<string,string>={})=>({items,getItem:(k:string)=>items[k]??null,setItem:(k:string,v:string)=>{items[k]=v;}});
const initial={...useApp.getInitialState()};
afterEach(async()=>{Object.assign(useApp.getInitialState(),initial);useApp.setState(initial);await setLocale('ko');clearMissingTranslations();});

describe('training screen views',()=>{
 it('shows only time, score, ammo and health in the focus view, whatever the training',()=>{
  for(const training of ['free','braking','spray','bunny','tactical','vertical','hold'] as const){
   const {html,shown}=hud(training,'focus');expect(shown,training).toEqual([]);
   for(const part of ['class="timer','class="kill-counter"','class="ammo-hud"'])expect(html,training).toContain(part);
  }
  expect(hud('tactical','focus').html).toContain('class="health-hud"');
 });
 it('adds only what the training needs in the basic view',()=>{
  expect(hud('braking','basic').shown).toEqual(['speed','hints','slots']);
  expect(hud('free','basic').shown).toEqual(['stats','hints','slots']);
  expect(hud('spray','basic').shown).toEqual(['hints','slots']);
  expect(hud('bunny','basic').shown).toEqual(['speed','hints','slots']);
  expect(hud('tactical','basic').shown).toEqual(['map','steps','hints','slots']);
  expect(hud('hold','basic').shown).toEqual(['hints','slots']);
  expect(hud('free','basic',{drill:'moving'}).shown).toContain('recoil');
  expect(hud('free','basic',{movementPhysics:'counterStrike'}).shown).toContain('physics');
 });
 it('opens everything in the analysis view and follows the switches in the custom view',()=>{
  const all=hud('free','analysis');expect(all.shown).toEqual(Object.keys(PARTS));
  expect(all.html).toContain('<details class="hud-braking-details" open="">');
  expect(hud('free','custom',{footstepHud:false,showPerformance:false}).shown).toEqual(['map','speed','stats','hints','slots','physics']);
 });
 it('keeps diagnostics the player turned on, and the way on when a map is finished',()=>{
  expect(hud('free','focus',{inputDiagnostics:true}).html).toContain('입력 진단');
  const choice=trainingChoice('vertical'),settings=sanitizeSettings({...DEFAULT_SETTINGS,...choice.settings,hudView:'focus',botRespawn:false});
  const s=new Simulation('free','rifleA',settings),render=()=>renderToStaticMarkup(<GameHUD runtime={{simulation:s,input:{}} as never} settings={settings}
   mode="free" weapon="rifleA" telemetry={INITIAL_TELEMETRY}/>);
  expect(render()).not.toContain('drill-hud');for(const t of s.targets)t.active=false;expect(render()).toContain('일시정지 메뉴에서 표적 초기화');
 });
});
describe('training screen view setting',()=>{
 it('starts new and untouched profiles in the basic view and keeps the choice of the others',()=>{
  expect(loadSettingsForApplication(store()).hudView).toBe('basic');
  const old=(patch:Partial<Settings>)=>{const raw:Partial<Settings>={...DEFAULT_SETTINGS,...patch};delete raw.hudView;return store({[SETTINGS_KEY]:JSON.stringify(raw)});};
  expect(loadSettingsForApplication(old({})).hudView).toBe('basic');
  const changed=old({soundMinimap:false});expect(loadSettingsForApplication(changed)).toMatchObject({hudView:'custom',soundMinimap:false});
  // Loading a revision 1 profile saves it again at once, so the missing view must be noticed before that.
  expect(loadSettingsForApplication(old({soundMinimap:false,gameplayRevision:1}))).toMatchObject({hudView:'custom',soundMinimap:false});
  persistSettings({...loadSettingsForApplication(changed),hudView:'focus'},changed);expect(loadSettingsForApplication(changed).hudView).toBe('focus');
  expect(sanitizeSettings({hudView:'everything'}).hudView).toBe('basic');
 });
 it('stays out of the checksum and accepts replays made before it',()=>{
  const make=(hudView:HudView)=>new Simulation('free','rifleA',{...DEFAULT_SETTINGS,hudView});
  expect(simulationChecksum(make('focus'))).toBe(simulationChecksum(make('analysis')));
  const s=make('basic'),recorder=new ReplayRecorder(s);s.running=true;
  const replay=JSON.parse(JSON.stringify(recorder.snapshot()));expect(()=>validateReplay(replay)).not.toThrow();
  delete replay.header.initial.settings.hudView;expect(()=>validateReplay(replay)).not.toThrow();
 });
 it('enables the switches only in the custom view, in English too',async()=>{
  const panel=(hudView:HudView)=>{const settings={...DEFAULT_SETTINGS,hudView};Object.assign(useApp.getInitialState(),{settings});useApp.setState({settings});
   return renderToStaticMarkup(<SettingsPanel initialTab="hud"/>);};
  expect(panel('basic')).toContain('<fieldset class="hud-switches" disabled=""');expect(panel('custom')).not.toContain('disabled=""');
  await setLocale('en');clearMissingTranslations();panel('focus');expect(missingTranslations()).toEqual([]);
 });
});
