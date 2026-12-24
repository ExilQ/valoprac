import {VersusLobby} from './VersusLobby';
import {VersusRecord} from './VersusRecord';
import {DuelSetup} from './DuelReport';
import './homeUtility.css';
import './trainingViews.css';

/** 13.28: every 1:1, against a person or a bot. It used to sit above the training list and on the map page. */
export function VersusPage(){
 return <div className="versus-page">
  <header className="utility-page-heading"><div><h1>1:1 대결</h1><p>다른 사람과 실시간으로 맞붙거나, 봇과 라운드제로 싸웁니다.</p></div></header>
  <VersusLobby/>
  <VersusRecord/>
  <DuelSetup/>
 </div>;
}
