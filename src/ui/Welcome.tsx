import {useEffect,useRef} from 'react';
import {ArrowLeft,ArrowRight,Play} from 'lucide-react';
import {useApp} from '../app/store';
import {useWelcome} from '../app/welcome';
import {NumberInput} from '../components/utility/NumberInput';
import {DEFAULT_SETTINGS} from '../config/settings';
import {sensitivityUnits} from '../engine/input/sensitivity';
import {SearchIntroduction} from './SearchIntroduction';
import {ValorantSettingsImport} from './ValorantSettingsImport';
import {WelcomeSteps} from './WelcomeSteps';

function SensitivityStep(){
 const s=useApp(x=>x.settings),update=useApp(x=>x.updateSettings),setStep=useWelcome(x=>x.setStep);
 const turn=sensitivityUnits(s.sensitivity,s.dpi,s.degreesPerCount).cm360;
 const next=()=>setStep('trial');
 return <>
  <p>발로란트에서 쓰는 감도를 그대로 넣으면 게임과 같은 느낌으로 조준할 수 있습니다.</p>
  <div className="welcome-fields">
   <label>발로란트 감도<NumberInput label="발로란트 감도" min={.01} max={5} step="any" inputMode="decimal" value={s.sensitivity} onValue={sensitivity=>update({sensitivity})}/></label>
   <label>마우스 DPI<NumberInput label="마우스 DPI" min={100} max={32000} step="any" inputMode="numeric" value={s.dpi} onValue={dpi=>update({dpi})}/></label>
   <p className="welcome-turn"><span>한 바퀴 도는 거리</span> <b>{turn?.toFixed(1)??'—'} cm</b></p>
  </div>
  <details className="welcome-import"><summary>발로란트 설정 파일에서 가져오기</summary><ValorantSettingsImport settings={s} update={update}/></details>
  <div className="welcome-actions">
   <button type="button" className="primary-button" onClick={next}><span>이 감도로 계속</span><ArrowRight size={16} aria-hidden="true"/></button>
   <button type="button" className="secondary-button" onClick={()=>{update({sensitivity:DEFAULT_SETTINGS.sensitivity,dpi:DEFAULT_SETTINGS.dpi});next();}}>잘 모르겠어요, 기본값으로 계속</button>
  </div>
 </>;
}
function TrialStep(){
 const setStep=useWelcome(x=>x.setStep),startTrial=useWelcome(x=>x.startTrial);
 return <>
  <p>서 있는 표적 다섯 개의 머리를 60초 동안 쏩니다. 맞힌 표적은 다시 나타납니다. 빠르기보다 정확하게 쏘세요.</p>
  <ul className="welcome-keys"><li><kbd>마우스</kbd> <span>조준</span></li><li><kbd>왼쪽 클릭</kbd> <span>발사</span></li><li><kbd>Esc</kbd> <span>일시정지</span></li></ul>
  <div className="welcome-actions">
   <button type="button" className="primary-button" onClick={startTrial}><Play size={16} fill="currentColor" aria-hidden="true"/><span>1분 체험 시작</span></button>
   <button type="button" className="secondary-button" onClick={()=>setStep('sensitivity')}><ArrowLeft size={15} aria-hidden="true"/><span>감도 다시 맞추기</span></button>
  </div>
 </>;
}

/** First visit: the player's sensitivity, a one-minute trial, then its result (WelcomeResult) with one next training. */
export function Welcome(){
 const step=useWelcome(x=>x.step),close=useWelcome(x=>x.close),title=useRef<HTMLHeadingElement>(null),shown=useRef(step);
 useEffect(()=>{if(shown.current!==step)title.current?.focus();shown.current=step;},[step]);
 return <section className="precision-home welcome">
  <header className="welcome-heading"><div><h1>1분이면 첫 훈련이 끝납니다</h1><p>설치와 가입 없이 내 감도로 바로 쏴 보세요.</p></div>
   <button type="button" className="secondary-button" onClick={close}>건너뛰기</button></header>
  <div className="welcome-card"><WelcomeSteps current={step==='sensitivity'?0:1}/>
   <h2 ref={title} tabIndex={-1}>{step==='sensitivity'?'내 감도 맞추기':'1분 체험'}</h2>
   {step==='sensitivity'?<SensitivityStep/>:<TrialStep/>}</div>
  <p className="welcome-note">이 안내는 설정의 일반·진단에서 다시 볼 수 있습니다.</p>
  <details className="utility-search-guide"><summary>훈련 소개와 사용 방법</summary><SearchIntroduction/></details>
 </section>;
}
