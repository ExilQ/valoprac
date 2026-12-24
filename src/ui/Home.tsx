import {useEffect,useState} from 'react';
import {useHasMouse} from '../app/inputDevice';
import {useApp} from '../app/store';
import {homeFor,useWelcome} from '../app/welcome';
import {MainMenu} from './MainMenu';
import {PhoneHome} from './PhoneHome';
import {Welcome} from './Welcome';

/** Records normally load at once; a browser that blocks its storage must not hold the page back. */
const PATIENCE=1500;

/** The home page: the guide for a first visit, what a phone can do, or the training menu. */
export function Home(){
 const mouse=useHasMouse(),records=useApp(s=>s.records),sessions=useApp(s=>s.history.length),welcome=useWelcome(),[late,setLate]=useState(false);
 const home=homeFor(welcome,records,sessions),waiting=mouse&&home==='wait';
 useEffect(()=>{if(!waiting)return;const timer=setTimeout(()=>setLate(true),PATIENCE);return()=>clearTimeout(timer);},[waiting]);
 if(!mouse)return <PhoneHome/>;
 if(home==='welcome'&&!(late&&!welcome.reopened))return <Welcome/>;
 return waiting&&!late?<p className="utility-loading" role="status">화면을 준비합니다…</p>:<MainMenu/>;
}
