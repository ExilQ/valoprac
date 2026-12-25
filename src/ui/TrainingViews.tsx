import {TAB_PATHS,shouldNavigateLocally} from '../app/navigation';
import {useApp} from '../app/store';
import {useLocale} from '../i18n/locale';
import './trainingViews.css';

const VIEWS=[
 {id:'training',label:'훈련으로 고르기'},
 {id:'maps',label:'맵으로 고르기'},
 {id:'tools',label:'직접 만들기'},
 {id:'coach',label:'AI 코치에게 묻기'}
] as const;

/** 13.28: the ways into a training, one section of the main menu. */
export function TrainingViews({current}:{current:(typeof VIEWS)[number]['id']}){
 const setTab=useApp(s=>s.setTab),locale=useLocale();
 // The coach understands and writes Korean only.
 const views=VIEWS.filter(({id})=>id!=='coach'||locale==='ko');
 return <nav className="training-views" aria-label="훈련 찾는 방법">{views.map(({id,label})=><a key={id} href={TAB_PATHS[id]} aria-current={current===id?'page':undefined}
  onClick={event=>{if(shouldNavigateLocally(event)){event.preventDefault();setTab(id);}}}>{label}</a>)}</nav>;
}
