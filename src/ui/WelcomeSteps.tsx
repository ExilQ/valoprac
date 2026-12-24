import './welcome.css';

const STEPS=['감도 맞추기','1분 체험','결과와 다음 훈련'] as const;
/** Where the player is in the first-visit guide. */
export function WelcomeSteps({current}:{current:number}){
 return <ol className="welcome-steps" aria-label="첫 방문 안내 단계">{STEPS.map((label,i)=>
  <li key={label} aria-current={i===current?'step':undefined} data-done={i<current||undefined}><b>{i+1}</b><span>{label}</span></li>)}</ol>;
}
