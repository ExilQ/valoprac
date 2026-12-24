import {useState} from 'react';
import {CalendarDays,Clapperboard,Copy,Crosshair,History,MessageCircle,Monitor,Share2} from 'lucide-react';
import {shouldNavigateLocally,TAB_PATHS} from '../app/navigation';
import {useApp} from '../app/store';
import {localeTag,useLocale} from '../i18n/locale';
import {ChallengeInvite} from './ChallengeCard';
import {SearchIntroduction} from './SearchIntroduction';
import './phoneHome.css';

/** Hands a link to the phone's own share sheet, or copies it. Nothing is sent from here. */
export function SendToComputer({url}:{url:string}){
 const [status,setStatus]=useState(''),[shown,setShown]=useState(false),canShare=typeof navigator!=='undefined'&&typeof navigator.share==='function';
 const copy=async()=>{try{await navigator.clipboard.writeText(url);setStatus('링크를 복사했습니다. PC에서 열 수 있는 곳에 붙여 넣으세요.');}
  catch{setShown(true);setStatus('복사하지 못했습니다. 아래 주소를 길게 눌러 복사하세요.');}};
 const share=async()=>{try{await navigator.share({title:'VALOPRAC',url});setStatus('');}
  catch(error){if(!(error instanceof DOMException&&error.name==='AbortError'))await copy();}};
 return <div className="send-computer">
  <div>{canShare&&<button type="button" className="primary-button" onClick={()=>{void share();}}><Share2 size={17} aria-hidden="true"/><span>PC로 보내기</span></button>}
   <button type="button" className={canShare?'secondary-button':'primary-button'} onClick={()=>{void copy();}}><Copy size={16} aria-hidden="true"/><span>링크 복사</span></button></div>
  {status&&<p role="status">{status}</p>}{shown&&<p className="send-address" data-locale="literal">{url}</p>}
 </div>;
}

const siteAddress=()=>typeof window==='undefined'?'/':window.location.origin+'/';
/** Shown instead of a training or a 1:1 when there is no mouse. */
export function PhoneStage({versus}:{versus:boolean}){
 const menu=useApp(s=>s.menu);
 // The address of an invited 1:1 carries the room code; any other training starts from the home page.
 return <section className="phone-home"><h1>{versus?'1:1 대결':'훈련'}</h1>
  <div className="phone-card"><h2><Monitor size={19} aria-hidden="true"/><span>마우스가 있는 컴퓨터에서 시작하세요</span></h2>
   <p>{versus?'1:1 대결은 마우스로 조준합니다. 이 주소를 PC로 보내면 같은 화면에서 이어집니다.':'훈련은 마우스로 조준합니다. 주소를 PC로 보내 거기서 시작하세요.'} <span>태블릿이라면 마우스를 연결해 움직여 보세요.</span></p>
   <SendToComputer url={versus?window.location.href:siteAddress()}/></div>
  <button type="button" className="secondary-button" onClick={menu}>휴대폰에서 할 수 있는 것 보기</button>
 </section>;
}

/** The home page without a mouse: the way to a computer first, then everything that works here. */
export function PhoneHome(){
 const setTab=useApp(s=>s.setTab),recent=useApp(s=>s.history[0]),locale=useLocale();
 const items=[
  {tab:'history',hash:undefined,Icon:History,label:'훈련 기록',
   note:recent?<><span>최근 기록</span> {new Date(recent.createdAt).toLocaleDateString(localeTag())} ·
    {' '}<span>헤드샷</span> {recent.summary.headshotAccuracy.toFixed(1)}%</>:'결과와 점수 추이 보기'},
  {tab:'history',hash:'weekly',Icon:CalendarDays,label:'주간 리포트',note:'지난주에 좋아진 점과 집중할 것 보기'},
  {tab:'history',hash:'replays',Icon:Clapperboard,label:'리플레이',note:'지난 훈련 다시 보기'},
  // The coach understands and writes Korean only.
  ...(locale==='ko'?[{tab:'coach',hash:undefined,Icon:MessageCircle,label:'AI 코치에게 묻기',note:'안 되는 점을 적고 원인과 훈련법 받기'} as const]:[]),
  {tab:'settings',hash:'crosshair',Icon:Crosshair,label:'조준선 만들기',note:'만든 조준선은 코드로 복사해 PC로 옮기기'},
 ] as const;
 return <section className="phone-home"><h1>훈련</h1>
  <ChallengeInvite/>
  <div className="phone-card"><h2><Monitor size={19} aria-hidden="true"/><span>훈련은 PC에서 시작하세요</span></h2>
   <p>마우스로 조준하는 훈련이라 휴대폰에서는 할 수 없습니다. 주소를 PC로 보내면 설치 없이 바로 시작합니다.</p>
   <SendToComputer url={siteAddress()}/></div>
  <h2 className="phone-list-title">휴대폰에서 할 수 있는 것</h2>
  <ul className="phone-list">{items.map(({tab,hash,Icon,label,note})=><li key={label}><a href={TAB_PATHS[tab]+(hash?'#'+hash:'')}
   onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();setTab(tab,hash);}}}>
   <Icon size={20} strokeWidth={1.6} aria-hidden="true"/><span><strong>{label}</strong><small>{note}</small></span></a></li>)}</ul>
  <p className="phone-note">구글 계정을 연동하지 않으면 기록과 설정은 기기마다 따로 저장됩니다.</p>
  <details className="utility-search-guide"><summary>훈련 소개와 사용 방법</summary><SearchIntroduction/></details>
 </section>;
}
