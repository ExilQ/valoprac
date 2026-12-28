import {Tabs} from '../components/utility/Controls';
import {useRef,useState} from 'react';
import {useApp} from '../app/store';
import {ScenarioRoutes} from './ScenarioRoutes';
import {DrillLibrary} from './DrillLibrary';
import {ScenarioEditor} from './ScenarioEditor';
import {TrainingViews} from './TrainingViews';
import type {ScenarioDefinition} from '../training/scenarios/types';
import './trainingPlatform.css';
const TABS={routes:'전술 경로',drills:'내 드릴',editor:'시나리오 편집'} as const;
type ToolTab=keyof typeof TABS;
const TOOL_TABS=Object.entries(TABS).map(([id,label])=>({id:id as ToolTab,label}));
function tabFromLocation():ToolTab{
 if(typeof location==='undefined')return 'routes';
 if(/(?:^|[?&#])scenario=/.test(location.search+location.hash)||location.hash==='#editor')return 'editor';
 return location.hash==='#drills'?'drills':'routes';
}

/** Own trainings: start from a route, keep it as a drill, or edit every detail. The ready-made
 * one-minute tasks and the movement tools are in the training list (13.28), replays under records. */
export function TrainingPlatform(){
 const [tab,setTab]=useState<ToolTab>(tabFromLocation),[draft,setDraft]=useState<ScenarioDefinition|undefined>();
 const start=useApp(s=>s.startSession),history=useApp(s=>s.history);
 const platform=useRef<HTMLElement>(null);

 function editRoute(scenario:ScenarioDefinition) {
  platform.current?.querySelector<HTMLButtonElement>('#platform-tab-editor')?.focus();
  setDraft(scenario);
  setTab('editor');
 }
 return <section className="training-platform" ref={platform}><header className="view-title"><h1>훈련</h1></header>
  <TrainingViews current="tools"/>
  <p className="field-note">준비된 경로에서 시작하거나, 봇 위치와 규칙을 직접 정해 내 드릴로 저장합니다.</p>
  <p className="field-note">물체를 놓고 물리를 직접 만져 보려면 엔진 모드를 여세요.</p>
  <p><a className="secondary-button" href="/engine.html">엔진 모드 열기</a></p>
  <Tabs items={TOOL_TABS} value={tab} onChange={setTab} label="직접 만들기 분류" prefix="platform-tab" activation="manual" className="platform-tabs"/>
  <section id="platform-active-panel" role="tabpanel" tabIndex={0} aria-labelledby={`platform-tab-${tab}`}>
   {tab==='routes'&&<ScenarioRoutes history={history} onStart={scenario=>start({scenario})} onEdit={editRoute}/>}
   {tab==='drills'&&<DrillLibrary onStart={scenario=>start({scenario})} onEdit={editRoute}/>}
   {tab==='editor'&&<ScenarioEditor initialScenario={draft} onStart={scenario=>start({scenario})}/>}
  </section>
 </section>;
}
