/** Real-time 1:1 rules: the picker of the host, the summary both players see, and the connection readout. */
import {ALL_GUNS,ALL_WEAPONS} from '../config/weapons';
import {courseFor} from '../config/mapCourses';
import {LATENCY_WARNING} from '../versus/link';
import {FIRST_TO,VERSUS_MAPS,type Arms,type MatchSetup} from '../versus/rules';
import type {GunId} from '../engine/types';
import './versus.css';

const ARMS_LABEL:Record<Arms,string>={free:'자유 무기',same:'같은 무기',sidearm:'권총전'};

/** The rules in a few words, without the arena: "5라운드 선승", "권총전", "헤드샷만 인정". */
export function ruleLabels(setup:MatchSetup){
 return [`${setup.first}라운드 선승`,setup.arms==='same'&&setup.gun?`같은 무기 · ${ALL_WEAPONS[setup.gun].name}`:ARMS_LABEL[setup.arms],
  ...(setup.head?['헤드샷만 인정']:[])];
}
export const arenaTitle=(setup:MatchSetup)=>courseFor(setup.map)!.title;

export function RulesSummary({setup}:{setup:MatchSetup}){
 return <ul className="versus-rules" aria-label="대결 규칙">{[arenaTitle(setup),...ruleLabels(setup)].map(label=><li key={label}>{label}</li>)}</ul>;
}

/** A row of exclusive choices. */
function Choice<T extends string|number>({label,options,value,onPick}:{label:string;options:readonly {id:T;label:string}[];value:T;onPick:(id:T)=>void}){
 return <div className="versus-choice" role="group" aria-label={label}><span>{label}</span>
  {options.map(o=><button key={o.id} type="button" aria-pressed={value===o.id} className={value===o.id?'primary-button':'secondary-button'} onClick={()=>onPick(o.id)}>{o.label}</button>)}</div>;
}
const MAPS=VERSUS_MAPS.map(id=>({id,label:courseFor(id)!.title}));
const ROUNDS=FIRST_TO.map(id=>({id,label:`${id}라운드`}));
const ARMS_OPTIONS=(Object.keys(ARMS_LABEL) as Arms[]).map(id=>({id,label:ARMS_LABEL[id]}));

export function RulesPicker({setup,onChange}:{setup:MatchSetup;onChange:(patch:Partial<MatchSetup>)=>void}){
 return <div className="versus-picker">
  <Choice label="결투장" options={MAPS} value={setup.map} onPick={map=>onChange({map})}/>
  <Choice label="선승" options={ROUNDS} value={setup.first} onPick={first=>onChange({first})}/>
  <Choice label="무기" options={ARMS_OPTIONS} value={setup.arms} onPick={arms=>onChange({arms})}/>
  {setup.arms==='same'&&setup.gun&&<label className="practice-select">함께 쓸 무기<select aria-label="함께 쓸 무기" value={setup.gun} onChange={e=>onChange({gun:e.target.value as GunId})}>
   {ALL_GUNS.map(id=><option key={id} value={id}>{ALL_WEAPONS[id].name}</option>)}</select></label>}
  <label className="versus-check"><input type="checkbox" checked={setup.head} onChange={e=>onChange({head:e.target.checked})}/> 헤드샷만 인정</label>
 </div>;
}

/** Round trip to the other player, with a warning once it is high enough to feel. */
export function Latency({ms}:{ms:number|null|undefined}){
 if(ms===null||ms===undefined)return null;
 const high=ms>LATENCY_WARNING;
 return <span className="versus-latency" data-high={high?'true':undefined}>지연 {ms} 밀리초{high&&<b> · 연결이 느립니다</b>}</span>;
}
