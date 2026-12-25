import {PEEK_KINDS,reviewHold,type HoldReview,type PeekKind} from '@valoprac/ai';
import {idealGap} from './holdCoach';
import type {DuelDrill,DuelInsight} from '../duel/duel';
import {PEEK_NAMES,type HoldRecord} from './holdTypes';

/** 13.23: reads hold practice rounds with the AI package's review and words the advice for the result screen. */
export const HOLD_REVIEW_ROUNDS=8;
const KIND_ADVICE:Readonly<Record<PeekKind,string>>={
  wide:'조준선을 모서리에서 더 떨어뜨려 두고, 따라가지 말고 기다렸다 쏘세요.',
  tight:'조준선을 모서리 가까이 두세요.',
  jiggle:'어깨만 보일 때는 쏘지 말고 조준선을 그대로 두세요.',
  quiet:'발소리가 없어도 나올 수 있으니 조용할 때도 조준을 풀지 마세요.',
  crouch:'머리가 내려가므로, 첫 발이 빗나가면 조준선을 바로 가슴 높이로 내리세요.',
};
const ANGLES:DuelDrill={label:'각 체크 훈련 맵',kind:'map',map:'fd-angles'},PREAIM:DuelDrill={label:'프리에임 훈련 맵',kind:'map',map:'fd-preaim'},
  BRAKING:DuelDrill={label:'제동과 카운터 스트레이핑',kind:'mode',mode:'braking'},FLICK:DuelDrill={label:'플릭 훈련 맵',kind:'map',map:'fd-flick'};
const cm=(m:number)=>`${Math.round(Math.abs(m)*100)}cm`,pct=(v:number)=>`${Math.round(v*100)}%`;

export interface HoldAnalysis {review:HoldReview;wins:number;losses:number;draws:number;provisional:boolean;plan:DuelInsight[];kinds:{kind:PeekKind;fought:number;won:number}[];}
export function analyzeHold(record:HoldRecord):HoldAnalysis{
  const {rounds}=record,ideal=idealGap(rounds),
    // The spot to hold is the measured one (holdCoach), not where one head happened to be: a shown shoulder and a wide swing pull that apart.
    review=reviewHold(rounds.map(r=>({...r.sample,head:[[0,ideal]] as const}))),count=(result:string)=>rounds.filter(r=>r.result===result).length;
  const out=`알맞은 자리는 모서리에서 ${cm(ideal)} 떨어진 곳입니다.`;
  // Mostly aiming somewhere else: how far from the corner the few other rounds were says nothing then.
  const elsewhere=review.elsewhere??0,away=elsewhere>.5&&rounds.length>=HOLD_REVIEW_ROUNDS;
  const plan=review.advice.filter(a=>!away||a.id!=='hugging'&&a.id!=='wide').map((a,i):DuelInsight=>{
    const base={id:a.id,weight:review.advice.length-i};
    switch(a.id){
      case 'low':return{...base,title:'조준선이 머리보다 낮음',evidence:`기다릴 때 조준선이 봇 머리보다 ${cm(a.value)} 낮았습니다(중앙값).`,advice:'조준선을 머리 높이까지 올린 채로 기다리세요. 봇이 나온 뒤에 올리면 첫 발이 늦습니다.',drill:ANGLES};
      case 'high':return{...base,title:'조준선이 머리보다 높음',evidence:`기다릴 때 조준선이 봇 머리보다 ${cm(a.value)} 높았습니다(중앙값).`,advice:'조준선을 머리 높이까지 내린 채로 기다리세요.',drill:ANGLES};
      case 'hugging':return{...base,title:'모서리에 너무 붙여 잡음',evidence:out,
        advice:`조준선을 모서리에서 ${cm(a.value)} 더 떨어뜨리세요. 반응하는 동안 봇은 모서리에서 멀어집니다.`,drill:PREAIM};
      case 'wide':return{...base,title:'모서리에서 너무 멀리 잡음',evidence:out,advice:`조준선을 모서리 쪽으로 ${cm(a.value)} 당기세요.`,drill:PREAIM};
      case 'early':return{...base,title:'보이기 전에 쏨',evidence:`봇이 보이기 전에 쏜 라운드가 ${pct(a.value)}입니다.`,advice:'발소리에 바로 쏘지 말고 머리가 보일 때 누르세요. 먼저 쏘면 반동과 탄창에서 손해를 봅니다.'};
      case 'moving':return{...base,title:'움직이면서 첫 발을 쏨',evidence:`첫 발의 ${pct(a.value)}가 이동 오차를 받았습니다.`,advice:'기다리는 쪽은 서 있는 것이 유리합니다. 자리를 옮겼다면 멈춘 뒤에 쏘세요.',drill:BRAKING};
      case 'sweeping':return{...base,title:'기다리는 동안 조준선이 계속 움직임',evidence:`조준선을 움직이던 중에 봇이 나온 라운드가 ${pct(a.value)}입니다.`,advice:'한 곳을 정해 멈춰 두세요. 움직이던 손을 멈추는 시간만큼 첫 발이 늦어집니다.',drill:PREAIM};
      default:{const kind=a.kind??'wide';return{...base,title:`‘${PEEK_NAMES[kind]}’에 약함`,evidence:`이 방식으로 나온 봇에게 이긴 비율이 ${pct(a.value)}입니다.`,advice:KIND_ADVICE[kind],drill:FLICK};}
    }
  });
  if(away)plan.unshift({id:'elsewhere',weight:9,title:'봇이 나온 각을 보고 있지 않음',evidence:`조준선이 봇이 나온 모서리에서 1.5m 넘게 떨어져 있던 라운드가 ${pct(elsewhere)}입니다.`,
    advice:record.direction?'봇은 고른 방향으로만 나옵니다. 라운드가 시작되면 봇이 나올 모서리를 바로 찾아 조준선을 가까이 두고 멈추세요.'
      :'라운드가 시작되면 먼저 나올 수 있는 모서리를 찾아 조준선을 가까이 두세요. 양쪽이 열린 벽이나 문은 한쪽을 정해 보고, 발소리가 나는 쪽으로 옮기세요.',drill:ANGLES});
  return{review,wins:count('win'),losses:count('loss'),draws:count('draw'),provisional:rounds.length<HOLD_REVIEW_ROUNDS,plan,
    kinds:PEEK_KINDS.flatMap(kind=>{const of=review.byKind.find(k=>k.kind===kind);return of&&of.fought?[of]:[];})};
}
