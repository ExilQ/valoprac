import {translateText,useLocale} from '../i18n/locale';
import {LanguageSelect} from '../i18n/LanguageSelect';
import '../i18n/locale.css';
import {GraphicsNotice} from '../ui/GraphicsNotice';
import '../ui/graphicsNotice.css';
import {LegalNotice} from '../ui/LegalNotice';
import {PatchNotes} from '../ui/PatchNotes';
import {AssistantButton} from '../ui/AssistantButton';
import {ThemeToggle} from '../ui/theme/ThemeToggle';
import {lazy,Suspense,useEffect,useRef} from 'react';
import {Crosshair,SlidersHorizontal,History as HistoryIcon,ArrowUpRight,Target,LayoutGrid,Swords} from 'lucide-react';
import {useNavigation} from './useNavigation';
import {TAB_PATHS,shouldNavigateLocally} from './navigation';
import {useApp} from './store';
import {accountHint} from './accountHint';
import {Brand} from '../components/Brand';
import {Home} from '../ui/Home';
import {PhoneStage} from '../ui/PhoneHome';
import {useHasMouse} from './inputDevice';
import {QuickMatchBadge} from '../ui/QuickMatchStatus';
import {GameStage} from '../components/LazyGameStage';
import {useInterfaceAudio} from '../ui/useInterfaceAudio';
import {useMenuMusic} from '../ui/music/useMenuMusic';
import {MusicControl} from '../ui/music/MusicControl';
import '../ui/homeUtility.css';
import '../ui/modernWeb.css';
const SettingsPanel=lazy(()=>import('../ui/SettingsPanel').then(m=>({default:m.SettingsPanel})));
const History=lazy(()=>import('../ui/History').then(m=>({default:m.History})));
const WeaponSelection=lazy(()=>import('../ui/WeaponSelection').then(m=>({default:m.WeaponSelection})));
const Results=lazy(()=>import('../ui/Results').then(m=>({default:m.Results})));
const MapLibrary=lazy(()=>import('../ui/MapLibrary').then(m=>({default:m.MapLibrary})));
const VersusPage=lazy(()=>import('../ui/VersusPage').then(m=>({default:m.VersusPage})));
const ProblemCoach=lazy(()=>import('../ui/ProblemCoach').then(m=>({default:m.ProblemCoach})));
const TrainingPlatform=lazy(()=>import('../ui/TrainingPlatform').then(m=>({default:m.TrainingPlatform})));
const AimDashboard=lazy(()=>import('../aim/ui/AimDashboard').then(m=>({default:m.AimDashboard})));
const PRIMARY_NAVIGATION=[
 {id:'training',label:'훈련',Icon:LayoutGrid},
 {id:'versus',label:'1:1 대결',Icon:Swords},
 {id:'weapons',label:'무기',Icon:Crosshair},
 {id:'aim',label:'감도 연구실',Icon:Target},
 {id:'history',label:'기록',Icon:HistoryIcon},
 {id:'settings',label:'설정',Icon:SlidersHorizontal}
] as const;
/** Views of the training section; the menu highlights 훈련 for all of them. */
const TRAINING_VIEWS:readonly string[]=['training','coach','maps','tools'];
const SECTION_TITLES={training:'훈련',coach:'AI 코치에게 묻기',versus:'1:1 대결',maps:'맵으로 고르기',weapons:'무기',aim:'정밀 감도 연구실',history:'훈련 기록',settings:'설정',tools:'직접 만들기'} as const;

/** 13.67: the top bar shows where you are only when the page heading doesn't already say it. */
export function topbarTrail(screen:string,tab:keyof typeof SECTION_TITLES){
 if(screen==='results')return '훈련 기록 › 훈련 결과';
 return TRAINING_VIEWS.includes(tab)&&tab!=='training'?`훈련 › ${SECTION_TITLES[tab]}`:'';
}

export function App(){
 const locale=useLocale(),mouse=useHasMouse();useNavigation();useInterfaceAudio();useMenuMusic();
 const stage=useApp(s=>s.stage),screen=useApp(s=>s.screen),tab=useApp(s=>s.activeTab),setTab=useApp(s=>s.setTab),refresh=useApp(s=>s.refreshHistory),notice=useApp(s=>s.notice);
 const content=useRef<HTMLElement>(null),previousView=useRef(`${screen}:${tab}`);
 useEffect(()=>{void refresh();},[refresh]);
 useEffect(()=>{if(accountHint.get())void import('./accountSync').then(m=>m.resumeAccount()).catch(()=>{});},[]);
 useEffect(()=>{document.title=`${translateText(screen==='training'?'훈련 중':screen==='results'?'훈련 결과':tab==='training'?'발로란트 에임 연습 · 자유 훈련장':SECTION_TITLES[tab])} | VALOPRAC`;},[screen,tab,locale]);
 useEffect(()=>{const view=`${screen}:${tab}`;if(previousView.current!==view&&screen!=='training')content.current?.focus();previousView.current=view;},[screen,tab]);
 if(screen==='training'&&mouse)return <GameStage key={stage}/>;
 // Without a mouse nothing can be aimed: every way into a training or a 1:1 offers the computer instead.
 const needsMouse=!mouse&&(screen==='training'||screen==='menu'&&tab==='versus');
 const activeSection=screen==='results'?'history':TRAINING_VIEWS.includes(tab)?'training':tab;
 return <div className="app-shell tactical-shell precision-shell">
  <a className="skip-link" href="#app-content">본문으로 바로가기</a>
  <aside className="sidebar utility-sidebar">
   <button className="brand-button" aria-label="VALOPRAC 전술 사격 훈련장 · 훈련장 홈" onClick={()=>setTab('training')}><Brand/></button>
   <nav aria-label="주 메뉴" className="utility-primary-nav">{PRIMARY_NAVIGATION.map(({id,label,Icon},index)=><a key={id} href={TAB_PATHS[id]} className={activeSection===id?'active':''} aria-current={activeSection===id?'page':undefined} onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();
     setTab(id);}}}><Icon size={18} strokeWidth={1.6}/><span className="utility-nav-label">{label}</span><span className="utility-nav-index" aria-hidden="true">{String(index+1).padStart(2,'0')}</span></a>)}</nav>
   <div className="sidebar-bottom"><a href="/guide.html" target="_blank" rel="noreferrer">조작 방법과 검증 현황<ArrowUpRight size={13}/></a><p className="utility-local-note"><i aria-hidden="true"/>기록은 이 브라우저에 저장됩니다.</p></div>
  </aside>
  <div className="main-shell"><header className="topbar utility-topbar"><span className="topbar-trail">{topbarTrail(screen,tab)}</span><div><span className="local-badge"><i/>계정 없이 바로 훈련</span><AssistantButton/><ThemeToggle/><MusicControl/><span className="topbar-language"><LanguageSelect/></span><PatchNotes/></div></header>
   <GraphicsNotice/>{(screen==='results'||tab!=='versus')&&<QuickMatchBadge cancel/>}{notice&&screen!=='results'&&<div className="global-notice" role="status">{notice}</div>}
   <main id="app-content" className="utility-content" tabIndex={-1} ref={content}><Suspense fallback={<p className="utility-loading" role="status">화면을 준비합니다…</p>}>{needsMouse?<PhoneStage versus={screen==='menu'}/>:screen==='results'?<Results/>:tab==='training'?<Home/>:tab==='coach'?<ProblemCoach/>:tab==='versus'?<VersusPage/>:tab==='maps'?<Suspense fallback={<p className="utility-loading" role="status">맵을 준비합니다…</p>}><MapLibrary/></Suspense>:tab==='tools'?<Suspense fallback={<p className="utility-loading" role="status">훈련 도구를 준비합니다…</p>}><TrainingPlatform/></Suspense>:tab==='settings'?<SettingsPanel routed/>:tab==='weapons'?<WeaponSelection/>:tab==='aim'?<Suspense fallback={<p className="utility-loading" role="status">감도 연구실을 준비합니다…</p>}><AimDashboard/></Suspense>:<History/>}</Suspense></main>
   <LegalNotice/>
  </div>
 </div>;
}
