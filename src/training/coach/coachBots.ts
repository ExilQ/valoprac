import type {Ability,DuelDetail,ValopracAI} from '@valoprac/ai';
import type {SessionData,Settings} from '../../engine/types';
import {BOT_SKILL_NAMES} from './coachSettings';

/**
 * 13.31: the bots here are this site's own, with four skill levels in the settings, so the chat answers about
 * those instead of the AI package's bots.
 */
type Skill=Settings['defenderSkill'];
const LEVELS=Object.keys(BOT_SKILL_NAMES) as Skill[];
const DIFFICULTY:Record<Skill,number>={beginner:.2,normal:.45,advanced:.7,expert:.9};
const LADDER=LEVELS.map(level=>BOT_SKILL_NAMES[level]).join(' → ');
const isSkill=(value:unknown):value is Skill=>LEVELS.includes(value as Skill);

const shift=(id:'bot_harder'|'bot_easier'):Ability<null>=>({
  id,...(id==='bot_harder'?{offer:['봇 실력 바꾸기와 확인','봇 더 어렵게 해줘'] as const}:{}),
  run(_,{current}){
    const now=current?.defenderSkill;
    if(!isSkill(now))return{text:'봇 실력은 설정 → 훈련에서 바꿀 수 있어요.'};
    const next=LEVELS[LEVELS.indexOf(now)+(id==='bot_harder'?1:-1)];
    if(!next)return{text:`봇 실력은 이미 가장 ${id==='bot_harder'?'높은':'낮은'} ‘${BOT_SKILL_NAMES[now]}’이에요.`};
    return{text:`봇 실력을 ${BOT_SKILL_NAMES[now]}에서 ${BOT_SKILL_NAMES[next]}으로 ${id==='bot_harder'?'올릴':'내릴'}게요. 전술 맵과 대기샷 훈련의 봇에 적용돼요.`,
      actions:[{type:'setSetting',key:'defenderSkill',value:next}]};
  },
});
const status:Ability<null>={
  id:'bot_status',
  run(_,{ai,current}){
    const now=current?.defenderSkill,review=ai.duelReview();
    return{text:[isSkill(now)?`지금 봇 실력은 ‘${BOT_SKILL_NAMES[now]}’이에요 (${LADDER}).`:`봇 실력은 ${LADDER} 네 단계예요.`,
      review?`최근 봇 교전 ${review.duels}회에서 ${review.wins}번 이기고 ${review.losses}번 졌어요.`:'',
      '“봇 더 어렵게”, “봇 더 쉽게”라고 하면 한 단계씩 바꿔요.'].filter(Boolean).join('\n')};
  },
};
export const BOT_ABILITIES:readonly Ability[]=[shift('bot_harder'),shift('bot_easier'),status];

/** Rounds fought against bots (hold practice and 1:1 with a bot), for "why do I keep losing". */
export function fightsOf(session:SessionData):{outcome:'win'|'loss'|'draw';detail:DuelDetail}[]{
  if(session.versus)return[]; // another person, not a bot
  const holds=(session.hold?.rounds??[]).map(({result,sample})=>({outcome:result,
    // A first shot off the head may still have hit the body: the record does not say. Its speed is over .65 when it was fired moving.
    detail:{playerFirstShotAt:sample.shot?.after??null,...(sample.shot?.head?{firstShot:'head' as const}:{}),...(sample.shot?{shotSpeeds:[sample.shot.speed],accurateSpeed:.65}:{})}}));
  const duels=(session.duel?.rounds??[]).map(round=>{
    const contacts=session.duel!.contacts.filter(c=>c.round===round.index),open=contacts.find(c=>c.firstShotDelay!==null)??contacts[0];
    const moving=contacts.reduce((sum,c)=>sum+c.movingShots,0);
    return{outcome:round.result,detail:{...(open?{playerFirstShotAt:open.firstShotDelay,botFirstShotAt:open.botFirstShotDelay}:{}),
      ...(open?.firstShot?{firstShot:open.firstShot}:{}),playerShots:round.shots,playerHits:round.hits,playerHeadHits:round.heads,
      // The record keeps how many shots were fired while moving, not each speed: 1 for moving, 0 for still.
      ...(round.shots?{shotSpeeds:Array.from({length:round.shots},(_,i)=>i<moving?1:0),accurateSpeed:.5}:{})}};
  });
  return[...holds,...duels];
}
export function recordFights(ai:ValopracAI,session:SessionData){
  for(const fight of fightsOf(session))ai.recordEngagement(fight.outcome,fight.detail,{difficulty:DIFFICULTY[session.settings.defenderSkill]??.45});
}
