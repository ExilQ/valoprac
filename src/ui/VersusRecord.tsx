/** The player's own last real-time 1:1 matches, read from the saved results. Nothing here says who the opponent was. */
import {Swords} from 'lucide-react';
import {useApp} from '../app/store';
import {localeTag} from '../i18n/locale';
import type {SessionData} from '../engine/types';
import {versusOutcome,type VersusOutcome} from '../versus/opponent';
import {arenaTitle,ruleLabels} from './VersusRules';
import {trainingMapTitle} from './trainingPresentation';
import './versus.css';

export const RECENT_MATCHES=50;
const SHOWN=10;
const OUTCOME:Record<VersusOutcome,string>={win:'승리',loss:'패배',void:'무효'};

/** Newest first. A match that never got to a finished round is left out. */
export function recentMatches(history:readonly SessionData[]){
 const list:{id:string;createdAt:number;session:SessionData;outcome:VersusOutcome}[]=[];
 for(const session of history){
  const report=session.versus;if(!report||report.wins+report.losses===0)continue;
  list.push({id:session.id,createdAt:session.createdAt,session,outcome:versusOutcome(report)});if(list.length===RECENT_MATCHES)break;
 }
 return list;
}

function Row({match}:{match:ReturnType<typeof recentMatches>[number]}){
 const report=match.session.versus!;
 return <li data-outcome={match.outcome}><b>{OUTCOME[match.outcome]}</b><span data-locale="literal">{report.wins} : {report.losses}</span>
  <span>{report.setup?[arenaTitle(report.setup),...ruleLabels(report.setup)].join(' · '):trainingMapTitle(match.session.settings)}</span>
  <time dateTime={new Date(match.createdAt).toISOString()}>{new Date(match.createdAt).toLocaleDateString(localeTag())}</time></li>;
}

export function VersusRecord(){
 const matches=recentMatches(useApp(s=>s.history)),count=(o:VersusOutcome)=>matches.filter(m=>m.outcome===o).length,voids=count('void');
 return <section className="data-card versus-card versus-record" aria-labelledby="versus-record-title">
  <h3 id="versus-record-title"><Swords size={17} aria-hidden="true"/> 내 최근 전적</h3>
  {!matches.length?<p>아직 끝낸 실시간 대결이 없습니다.</p>:<>
   <p className="versus-totals"><b>{count('win')}승 {count('loss')}패</b>{voids>0&&<span>무효 {voids}경기</span>}<span>최근 {matches.length}경기</span></p>
   <ul>{matches.slice(0,SHOWN).map(m=><Row key={m.id} match={m}/>)}</ul>
   {matches.length>SHOWN&&<details><summary>이전 경기 보기</summary><ul>{matches.slice(SHOWN).map(m=><Row key={m.id} match={m}/>)}</ul></details>}
  </>}
  <p className="field-note">최근 {RECENT_MATCHES}경기까지 셉니다. 끝까지 하지 못한 경기는 무효이고 패배로 세지 않습니다. 상대가 누구였는지는 남기지 않습니다.</p>
 </section>;
}
