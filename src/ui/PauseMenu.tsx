import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Play,Settings as SettingsIcon,ShoppingBag,RotateCcw,Save,LogOut,Maximize2,Eye,FileDown,LayoutList} from 'lucide-react';
import {SettingsPanel} from './SettingsPanel';
import {LanguageSelect} from '../i18n/LanguageSelect';
import {trainingKeyLabel} from './trainingPresentation';
import {useFocusTrap} from './focusTrap';
import './pauseMenu.css';

type View='overview'|'settings';
type Confirm='restart'|'exit'|null;

/**
 * 13.01 in-training pause menu (Esc). An original layout: a command rail on
 * the left (resume, shop, settings, restart, end, exit) and the selected view
 * on the right. Restart and exit without saving ask for a second click.
 */
export function PauseMenu({title,subtitle,facts,ready,overview,shopKey='KeyB',fixed=false,restart=true,onResume,onResumeLocked,onShop,onRestart,onFinish,onExit,onInspect,onDiagnostics,notice,hint}:{
 title:string;subtitle:string;facts:[string,string][];ready:boolean;overview:ReactNode;notice?:ReactNode;shopKey?:string;
 /** The training sets the gun and the conditions: no shop. */
 fixed?:boolean;
 /** Whether it may start over from here; a skill test may not. */
 restart?:boolean;
 onResume:()=>void;onResumeLocked:()=>void;onShop:()=>void;onRestart:()=>void;onFinish:()=>void;onExit:()=>void;onInspect:()=>void;onDiagnostics:()=>void;
 /** Replaces the weapon keys, for a training without weapon changes: the shop is gone too. */
 hint?:ReactNode;
}){
 const [view,setView]=useState<View>('overview'),[confirm,setConfirm]=useState<Confirm>(null);
 const resumeButton=useRef<HTMLButtonElement>(null),shopLabel=trainingKeyLabel(shopKey),root=useRef<HTMLDivElement>(null);
 useFocusTrap(root);
 useEffect(()=>{resumeButton.current?.focus();},[]);
 useEffect(()=>{if(!confirm)return;const t=setTimeout(()=>setConfirm(null),4000);return()=>clearTimeout(t);},[confirm]);
 const ask=(kind:Exclude<Confirm,null>,run:()=>void)=>{if(confirm===kind){setConfirm(null);run();}else setConfirm(kind);};
 return <div className="pause-menu" role="dialog" aria-modal="true" aria-labelledby="pause-menu-title" ref={root}>
  <nav className="pause-rail" aria-label="일시정지 메뉴">
   <header className="pause-rail-head"><p>일시정지</p><h2 id="pause-menu-title">{title}</h2><span>{subtitle}</span></header>
   <button ref={resumeButton} type="button" className="pause-item pause-resume" disabled={!ready} onClick={onResume}><Play size={18} fill="currentColor" aria-hidden="true"/><span>계속하기</span></button>
   <button type="button" className="pause-item" aria-current={view==='overview'?'page':undefined} onClick={()=>setView('overview')}><LayoutList size={17}
     aria-hidden="true"/><span>훈련 정보</span></button>
   <button type="button" className="pause-item" aria-current={view==='settings'?'page':undefined} onClick={()=>setView('settings')}><SettingsIcon size={17} aria-hidden="true"/><span>설정</span></button>
   {!fixed&&!hint&&<button type="button" className="pause-item" onClick={onShop}><ShoppingBag size={17} aria-hidden="true"/><span>무기 상점</span><kbd>{shopLabel}</kbd></button>}
   <div className="pause-rail-divider" role="separator"/>
   {restart&&<button type="button" className="pause-item" data-confirm={confirm==='restart'?'true':undefined} onClick={()=>ask('restart',onRestart)}><RotateCcw size={17}
     aria-hidden="true"/><span>{confirm==='restart'?'한 번 더 눌러 다시 시작':'훈련 다시 시작'}</span></button>}
   <button type="button" className="pause-item" onClick={onFinish}><Save size={17} aria-hidden="true"/><span>훈련 종료 · 기록 저장</span></button>
   <button type="button" className="pause-item pause-danger" data-confirm={confirm==='exit'?'true':undefined} onClick={()=>ask('exit',onExit)}><LogOut size={17}
     aria-hidden="true"/><span>{confirm==='exit'?'한 번 더 눌러 나가기 (저장 안 함)':'메인 메뉴로 나가기'}</span></button>
   <div className="pause-rail-foot">
    <button type="button" onClick={onResumeLocked} disabled={!ready}><Maximize2 size={14} aria-hidden="true"/>전체화면 · 키 잠금으로 계속</button>
    <button type="button" onClick={onInspect}><Eye size={14} aria-hidden="true"/>화면 정보 살펴보기</button>
    <button type="button" onClick={onDiagnostics}><FileDown size={14} aria-hidden="true"/>입력 처리 진단 저장</button>
    <LanguageSelect/>
   </div>
  </nav>
  <section className="pause-view" aria-label={view==='settings'?'설정':'훈련 정보'}>
   {notice}
   {view==='settings'?<div className="pause-view-settings"><SettingsPanel/></div>:<>
    <dl className="pause-facts">{facts.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    {overview}
   </>}
   {hint?<p className="pause-hint">{hint}</p>
    :<p className="pause-hint"><kbd>Esc</kbd> 메뉴{!fixed&&<> · <kbd>{shopLabel}</kbd> 상점 · <kbd>1</kbd> 주무기 · <kbd>2</kbd> 보조 무기 · <kbd>3</kbd> 칼</>}</p>}
  </section>
 </div>;
}
