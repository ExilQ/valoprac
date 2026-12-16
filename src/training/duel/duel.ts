import type {ShotEvent,Vec3,WeaponId} from '../../engine/types';
import type {BotMovementStyleId} from '../../engine/tactical/botMovementStyles';

/**
 * 12.53 1:1 duel against one bot, and an analysis of how you fight it.
 *
 * The bot is the existing defender AI with all three of its parts active:
 * movement (the 12.40 movement styles: strafes, stops, jiggles, wide swings,
 * crouches), aim (BotAimMotor: reaction, acquisition, first-shot error,
 * tracking and recoil control) and peeking (cover search, timed peeks,
 * re-peeks and repositioning). This module adds the round structure and a
 * recorder that measures the player at every contact, then turns the numbers
 * into traits, problems and an improvement plan with matching drills.
 *
 * The recorder only reads simulation state, so replays reproduce it exactly.
 */
export const DUEL_ROUND_PAUSE=1.6;
/** Speed (m/s) above which a body counts as moving at contact. */
export const MOVING_SPEED=1.2;
/** Fewer rounds than this give a provisional report. */
export const DUEL_MIN_ROUNDS=5;

export type ShotResult='head'|'body'|'miss';
export interface DuelContact {
  round:number;start:number;end:number|null;
  /** Who was moving when the fight began: the peeker. */
  initiator:'player'|'bot'|'both'|'neither';
  playerSpeed:number;botSpeed:number;distance:number;
  /** Crosshair to the bot's head at contact, degrees (yaw left/right, pitch up/down). */
  errorYaw:number;errorPitch:number;error:number;
  firstShotDelay:number|null;firstShot:ShotResult|null;firstShotMoving:boolean|null;
  botFirstShotDelay:number|null;
  shots:number;hits:number;heads:number;movingShots:number;maxBurst:number;lateShots:number;lateHits:number;
  reloading:boolean;
}
export interface DuelRound {
  index:number;start:number;end:number;result:'win'|'loss';
  damageTaken:number;shots:number;hits:number;heads:number;contacts:number;
  firstShooter:'player'|'bot'|null;
  /** Player state when the round ended. */
  endSpeed:number;endReloading:boolean;endWithoutShooting:boolean;
  timeToKill:number|null;style:BotMovementStyleId|null;
}
export interface DuelRecord {version:1;weapon:WeaponId;rounds:DuelRound[];contacts:DuelContact[];duration:number;}
export interface DuelLive {round:number;wins:number;losses:number;between:boolean;lastResult:'win'|'loss'|null;resumeIn:number;}

/** What the recorder reads each tick (a narrow view of the simulation). */
export interface DuelWorld {
  time:number;weapon:WeaponId;
  eye:Vec3;view:Vec3;playerSpeed:number;reloading:boolean;
  bot:{alive:boolean;head:Vec3;speed:number;lastShotTime:number|null;style:BotMovementStyleId|null}|null;
  /** Line of sight between the player's eye and the bot's head. */
  sees:boolean;health:number;
}

const DEG=180/Math.PI;
/** Signed yaw/pitch error (degrees) from the view direction to a point. */
export function aimError(eye:Vec3,view:Vec3,point:Vec3){
  // Plain math: this module is part of the menu bundle, which must not pull in Three.js.
  const unit=(x:number,y:number,z:number)=>{const l=Math.hypot(x,y,z)||1;return {x:x/l,y:y/l,z:z/l};};
  const dir=unit(point.x-eye.x,point.y-eye.y,point.z-eye.z),tmp=unit(view.x,view.y,view.z);
  const yawTo=Math.atan2(-dir.x,-dir.z),yawView=Math.atan2(-tmp.x,-tmp.z);
  let yaw=(yawTo-yawView)*DEG;yaw=((yaw+540)%360)-180;
  const pitch=(Math.asin(Math.max(-1,Math.min(1,dir.y)))-Math.asin(Math.max(-1,Math.min(1,tmp.y))))*DEG;
  return {yaw,pitch,total:Math.acos(Math.max(-1,Math.min(1,dir.x*tmp.x+dir.y*tmp.y+dir.z*tmp.z)))*DEG};
}
const shotResult=(s:ShotEvent):ShotResult=>s.hit==='head'?'head':s.hit==='torso'||s.hit==='arm'||s.hit==='leg'?'body':'miss';
const shotMoving=(s:ShotEvent)=>(s.spread?.movement??0)>.01;

export class DuelRecorder {
  readonly record:DuelRecord;
  private round=0;private roundStart=0;private contact:DuelContact|null=null;private seen=false;
  private roundShots=0;private roundHits=0;private roundHeads=0;private roundContacts=0;private firstShooter:'player'|'bot'|null=null;
  private firstContactAt:number|null=null;private lastBotShot:number|null=null;private lastWorld:DuelWorld|null=null;
  private wins=0;private losses=0;private betweenUntil:number|null=null;private lastResult:'win'|'loss'|null=null;
  constructor(weapon:WeaponId){this.record={version:1,weapon,rounds:[],contacts:[],duration:0};}
  get between(){return this.betweenUntil!==null;}
  sample(w:DuelWorld){
    this.lastWorld=w;this.record.duration=w.time;this.record.weapon=w.weapon;
    if(this.betweenUntil!==null)return;
    const bot=w.bot;
    if(bot&&bot.lastShotTime!==null&&bot.lastShotTime!==this.lastBotShot){
      this.lastBotShot=bot.lastShotTime;this.firstShooter??='bot';
      if(this.contact&&this.contact.botFirstShotDelay===null)this.contact.botFirstShotDelay=Math.max(0,bot.lastShotTime-this.contact.start);
    }
    const sees=!!bot?.alive&&w.sees;
    if(sees&&!this.seen&&bot){
      const e=aimError(w.eye,w.view,bot.head),distance=Math.hypot(bot.head.x-w.eye.x,bot.head.y-w.eye.y,bot.head.z-w.eye.z);
      const pm=w.playerSpeed>MOVING_SPEED,bm=bot.speed>MOVING_SPEED;
      this.contact={round:this.round,start:w.time,end:null,initiator:pm&&bm?'both':pm?'player':bm?'bot':'neither',playerSpeed:w.playerSpeed,botSpeed:bot.speed,distance,
        errorYaw:e.yaw,errorPitch:e.pitch,error:e.total,firstShotDelay:null,firstShot:null,firstShotMoving:null,botFirstShotDelay:null,
        shots:0,hits:0,heads:0,movingShots:0,maxBurst:0,lateShots:0,lateHits:0,reloading:w.reloading};
      this.record.contacts.push(this.contact);this.roundContacts++;this.firstContactAt??=w.time;
    }
    if(this.contact&&w.reloading)this.contact.reloading=true;
    if(!sees&&this.seen)this.closeContact(w.time);
    this.seen=sees;
  }
  shot(s:ShotEvent){
    if(this.betweenUntil!==null)return;
    const r=shotResult(s);this.firstShooter??='player';this.roundShots++;if(r!=='miss')this.roundHits++;if(r==='head')this.roundHeads++;
    const c=this.contact;if(!c)return;
    c.shots++;if(r!=='miss')c.hits++;if(r==='head')c.heads++;if(shotMoving(s))c.movingShots++;
    c.maxBurst=Math.max(c.maxBurst,s.shotIndex+1);
    // Bullets after the fifth of a spray: where most patterns are hardest to hold.
    if(s.shotIndex>=5){c.lateShots++;if(r!=='miss')c.lateHits++;}
    if(c.firstShotDelay===null){c.firstShotDelay=Math.max(0,s.timestamp-c.start);c.firstShot=r;c.firstShotMoving=shotMoving(s);}
  }
  /** The bot died (round won). */
  botKilled(time:number){this.endRound('win',time);}
  /** The player died (round lost). */
  playerKilled(time:number){this.endRound('loss',time);}
  /** Called when the next round starts. */
  roundStarted(time:number){this.betweenUntil=null;
    this.round++;
    this.roundStart=time;
    this.roundShots=this.roundHits=this.roundHeads=this.roundContacts=0;
    this.firstShooter=null;
    this.firstContactAt=null;
    this.seen=false;
    this.contact=null;}
  private closeContact(time:number){if(this.contact){this.contact.end=time;this.contact=null;}}
  private endRound(result:'win'|'loss',time:number){
    if(this.betweenUntil!==null)return;
    const w=this.lastWorld;this.closeContact(time);
    this.record.rounds.push({index:this.round,start:this.roundStart,end:time,result,damageTaken:Math.max(0,150-(w?.health??150)),
      shots:this.roundShots,hits:this.roundHits,heads:this.roundHeads,contacts:this.roundContacts,firstShooter:this.firstShooter,
      endSpeed:w?.playerSpeed??0,endReloading:w?.reloading??false,endWithoutShooting:this.roundShots===0,
      timeToKill:result==='win'&&this.firstContactAt!==null?time-this.firstContactAt:null,style:w?.bot?.style??null});
    if(result==='win')this.wins++;else this.losses++;this.lastResult=result;this.betweenUntil=time+DUEL_ROUND_PAUSE;
  }
  live(time:number):DuelLive{return {round:this.round+1,wins:this.wins,losses:this.losses,between:this.betweenUntil!==null,lastResult:this.lastResult,resumeIn:this.betweenUntil===null?0:Math.max(0,this.betweenUntil-time)};}
  snapshot():DuelRecord{return structuredClone(this.record);}
}

/* ---------------- analysis ---------------- */

export type DuelDrill={label:string;kind:'mode';mode:'precision'|'braking'|'spray'|'tracking'}|{label:string;kind:'map';map:'fd-preaim'|'fd-angles'|'fd-flick'|'fd-micro'|'complex'};
export interface DuelInsight {id:string;title:string;evidence:string;advice:string;drill?:DuelDrill;weight:number}
export interface DuelMetrics {
  rounds:number;wins:number;losses:number;winRate:number;contacts:number;
  placementError:number|null;placementPitch:number|null;placementYaw:number|null;
  firstShotDelay:number|null;firstShotAccuracy:number|null;firstShotHead:number|null;
  accuracy:number|null;headRate:number|null;movingShotShare:number|null;lateAccuracy:number|null;meanBurst:number|null;
  peekShare:number|null;peekWinRate:number|null;holdWinRate:number|null;
  firstShooterShare:number|null;firstShooterWinRate:number|null;
  /** Opening fights the player peeked / held, and rounds the player shot first (C38: group sizes). */
  peeks:number;holds:number;firstShooterRounds:number;
  deathsMoving:number;deathsReloading:number;deathsSilent:number;meanDistance:number|null;timeToKill:number|null;
}
export interface DuelAnalysis {metrics:DuelMetrics;provisional:boolean;traits:string[];strengths:DuelInsight[];problems:DuelInsight[];plan:DuelInsight[]}

const median=(v:number[])=>{if(!v.length)return null;const s=[...v].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
const ratio=(a:number,b:number)=>b>0?a/b:null;
const pct=(v:number|null)=>v===null?'—':`${Math.round(v*100)}%`;
const deg=(v:number|null)=>v===null?'—':`${v.toFixed(1)}°`;
const sec=(v:number|null)=>v===null?'—':`${v.toFixed(2)}초`;

export function duelMetrics(r:DuelRecord):DuelMetrics{
  const rounds=r.rounds,wins=rounds.filter(x=>x.result==='win').length,contacts=r.contacts;
  // Contacts that start a fight (the first of each round) describe placement and peeking.
  const opening=rounds.map(x=>contacts.find(c=>c.round===x.index)).filter((c):c is DuelContact=>!!c);
  const fired=contacts.filter(c=>c.firstShotDelay!==null);
  const shots=contacts.reduce((a,c)=>a+c.shots,0),hits=contacts.reduce((a,c)=>a+c.hits,0),heads=contacts.reduce((a,c)=>a+c.heads,0);
  const late=contacts.reduce((a,c)=>a+c.lateShots,0),lateHits=contacts.reduce((a,c)=>a+c.lateHits,0);
  const resultOf=(c:DuelContact)=>rounds.find(x=>x.index===c.round)?.result;
  const peeks=opening.filter(c=>c.initiator==='player'),holds=opening.filter(c=>c.initiator==='bot'||c.initiator==='neither');
  const firsts=rounds.filter(x=>x.firstShooter!==null),playerFirst=firsts.filter(x=>x.firstShooter==='player');
  const losses=rounds.filter(x=>x.result==='loss');
  return {rounds:rounds.length,wins,losses:losses.length,winRate:rounds.length?wins/rounds.length:0,contacts:contacts.length,
    placementError:median(opening.map(c=>c.error)),placementPitch:median(opening.map(c=>c.errorPitch)),placementYaw:median(opening.map(c=>Math.abs(c.errorYaw))),
    firstShotDelay:median(fired.map(c=>c.firstShotDelay!)),firstShotAccuracy:ratio(fired.filter(c=>c.firstShot!=='miss').length,fired.length),firstShotHead:ratio(fired.filter(c=>c.firstShot==='head').length,fired.length),
    accuracy:ratio(hits,shots),headRate:ratio(heads,hits),movingShotShare:ratio(contacts.reduce((a,c)=>a+c.movingShots,0),shots),lateAccuracy:late>=6?lateHits/late:null,
    meanBurst:fired.length?fired.reduce((a,c)=>a+c.maxBurst,0)/fired.length:null,
    peekShare:ratio(peeks.length,opening.length),peekWinRate:ratio(peeks.filter(c=>resultOf(c)==='win').length,peeks.length),holdWinRate:ratio(holds.filter(c=>resultOf(c)==='win').length,holds.length),
    firstShooterShare:ratio(playerFirst.length,firsts.length),firstShooterWinRate:ratio(playerFirst.filter(x=>x.result==='win').length,playerFirst.length),
    peeks:peeks.length,holds:holds.length,firstShooterRounds:playerFirst.length,
    deathsMoving:losses.filter(x=>x.endSpeed>MOVING_SPEED).length,deathsReloading:losses.filter(x=>x.endReloading).length,deathsSilent:losses.filter(x=>x.endWithoutShooting).length,
    meanDistance:opening.length?opening.reduce((a,c)=>a+c.distance,0)/opening.length:null,timeToKill:median(rounds.flatMap(x=>x.timeToKill===null?[]:[x.timeToKill]))};
}

/** 13.13 (C38): the language of the analysis text. The report was written in Korean only, and the English interface
 * translated it fragment by fragment into mixed text ("기Legs는", "speaker"), so it now writes each line in both. */
export type DuelLocale='ko'|'en';
/** 13.13 (C38): fewest opening fights on each side of a peek/hold or first-shot comparison. One lost peek against
 * five holds read as "you often lose when you peek first" (0 % against 60 %). */
export const DUEL_MIN_GROUP=2;

/** Turns duel numbers into traits, strengths, problems and an ordered plan. */
export function analyzeDuel(r:DuelRecord,locale:DuelLocale='ko'):DuelAnalysis{
  const m=duelMetrics(r),strengths:DuelInsight[]=[],problems:DuelInsight[]=[],traits:string[]=[];
  const en=locale==='en',t=(ko:string,english:string)=>en?english:ko;
  const s=(v:number|null)=>en?(v===null?'—':`${v.toFixed(2)} s`):sec(v),times=(n:number)=>en?`${n} time${n===1?'':'s'}`:`${n}번`;
  const enough=(n:number)=>n>=3;
  const opening=m.rounds;
  const peeks=m.peeks,holds=m.holds,firsts=m.firstShooterRounds;
  const drill={preaim:t('프리에임 훈련 맵','Pre-aim map'),angles:t('각 체크 훈련 맵','Angle-check map'),flick:t('플릭 훈련 맵','Flick map'),
    precision:t('헤드샷 정밀도','Headshot precision'),braking:t('제동과 카운터 스트레이핑','Braking and counter-strafing'),spray:t('스프레이 제어','Spray control'),
    peeking:t('전술 피킹 연구실','Tactical peeking lab'),tracking:t('이동 표적 추적','Moving-target tracking')};

  // Traits: how this player tends to fight.
  if(m.peekShare!==null&&enough(opening))traits.push(m.peekShare>=.6?t('먼저 피킹하는 공격형','Aggressive: peeks first')
    :m.peekShare<=.3?t('각을 잡고 기다리는 수비형','Defensive: holds angles'):t('피킹과 홀딩을 섞는 균형형','Balanced: peeks and holds'));
  if(m.meanBurst!==null)traits.push(m.meanBurst<=2.2?t('탭·짧은 점사 위주','Taps and short bursts'):m.meanBurst<=5?t('3~5발 점사 위주','3-5 round bursts')
    :t('긴 연사 위주','Long sprays'));
  if(m.firstShotDelay!==null)traits.push(m.firstShotDelay<=.3?t('첫 발이 빠름','Fast first shot'):m.firstShotDelay>=.5?t('첫 발이 신중함','Careful first shot')
    :t('첫 발 속도 보통','Average first-shot speed'));
  if(m.headRate!==null&&m.accuracy!==null&&m.accuracy>0)traits.push(m.headRate>=.35?t('머리 위주 명중','Mostly head hits'):t('몸통 위주 명중','Mostly body hits'));

  const add=(list:DuelInsight[],i:DuelInsight)=>list.push(i);
  // Crosshair placement at contact.
  if(m.placementError!==null&&enough(opening)){
    if(m.placementError>7)add(problems,{id:'placement',title:t('교전 시작 시 조준선이 머리에서 멂','Crosshair far from the head when fights start'),
      evidence:t(`처음 마주친 순간 조준선이 봇 머리에서 중앙값 ${deg(m.placementError)} 떨어져 있었습니다(좌우 ${deg(m.placementYaw)}).`,
        `At first contact your crosshair was a median ${deg(m.placementError)} from the bot's head (${deg(m.placementYaw)} sideways).`),
      advice:t('벽 모서리를 돌기 전에 봇이 나올 자리, 머리 높이에 미리 조준선을 두세요. 걸을 때도 조준선을 바닥이 아닌 머리 높이에 유지합니다.',
        'Before you clear a corner, put your crosshair at head height where the bot will appear. Keep it at head height while walking, not on the floor.'),
      drill:{label:drill.preaim,kind:'map',map:'fd-preaim'},weight:3+m.placementError/5});
    else if(m.placementError<3)add(strengths,{id:'placement',title:t('조준선 위치가 좋음','Good crosshair placement'),
      evidence:t(`교전 시작 시 머리와의 거리가 중앙값 ${deg(m.placementError)}입니다.`,`When fights start, your crosshair is a median ${deg(m.placementError)} from the head.`),
      advice:t('지금의 프리에임 습관을 유지하세요.','Keep your pre-aim habit.'),weight:2});
  }
  if(m.placementPitch!==null&&enough(opening)&&Math.abs(m.placementPitch)>2.5)add(problems,{id:'height',
    title:m.placementPitch>0?t('조준선이 머리보다 낮음','Crosshair below the head'):t('조준선이 머리보다 높음','Crosshair above the head'),
    evidence:t(`교전 시작 시 세로 오차 중앙값이 ${deg(Math.abs(m.placementPitch))}입니다(${m.placementPitch>0?'아래':'위'}쪽).`,
      `When fights start, the median vertical error is ${deg(Math.abs(m.placementPitch))} (${m.placementPitch>0?'low':'high'}).`),
    advice:t('조준선 높이를 머리 높이에 고정하고 좌우로만 움직이는 연습을 하세요.','Practise keeping your crosshair at head height and moving it only sideways.'),
    drill:{label:drill.angles,kind:'map',map:'fd-angles'},weight:2.5+Math.abs(m.placementPitch)/3});
  // First shot speed and accuracy.
  if(m.firstShotDelay!==null&&enough(m.contacts)){
    if(m.firstShotDelay>.5)add(problems,{id:'reaction',title:t('첫 발이 늦음','Slow first shot'),
      evidence:t(`봇이 보인 뒤 첫 발까지 중앙값 ${s(m.firstShotDelay)} 걸렸습니다.${m.firstShooterShare!==null?` 먼저 쏜 라운드는 ${pct(m.firstShooterShare)}입니다.`:''}`,
        `Your first shot came a median ${s(m.firstShotDelay)} after the bot appeared.${m.firstShooterShare!==null?` You shot first in ${pct(m.firstShooterShare)} of rounds.`:''}`),
      advice:t('조준선을 미리 두면 큰 플릭이 필요 없어 첫 발이 빨라집니다. 보이는 즉시 작은 보정만 하고 쏘는 연습을 하세요.',
        'With your crosshair already in place you need no big flick, so the first shot comes sooner. Practise a small correction and shooting as soon as the bot shows.'),
      drill:{label:drill.flick,kind:'map',map:'fd-flick'},weight:3+(m.firstShotDelay-.5)*4});
    else if(m.firstShotDelay<.3)add(strengths,{id:'reaction',title:t('반응과 첫 발이 빠름','Fast reaction and first shot'),
      evidence:t(`봇이 보인 뒤 첫 발까지 중앙값 ${s(m.firstShotDelay)}입니다.`,`Your first shot comes a median ${s(m.firstShotDelay)} after the bot appears.`),
      advice:t('빠른 첫 발을 유지하되 정확도와 균형을 보세요.','Keep the fast first shot, balanced with accuracy.'),weight:2});
  }
  if(m.firstShotAccuracy!==null&&enough(m.contacts)){
    if(m.firstShotAccuracy<.35)add(problems,{id:'first-accuracy',title:t('첫 발 명중률이 낮음','Low first-shot accuracy'),
      evidence:t(`교전 첫 발 명중률 ${pct(m.firstShotAccuracy)}, 머리 ${pct(m.firstShotHead)}입니다.`,
        `Your first shots hit ${pct(m.firstShotAccuracy)} of the time, the head ${pct(m.firstShotHead)}.`),
      advice:t('첫 발은 멈춘 상태에서 머리를 맞히는 데 집중하세요. 서두른 첫 발보다 0.1초 늦어도 정확한 첫 발이 낫습니다.',
        'Fire the first shot standing still and aim it at the head. An accurate first shot 0.1 s later beats a rushed one.'),
      drill:{label:drill.precision,kind:'mode',mode:'precision'},weight:3+(.35-m.firstShotAccuracy)*6});
    else if(m.firstShotAccuracy>.6)add(strengths,{id:'first-accuracy',title:t('첫 발이 정확함','Accurate first shot'),
      evidence:t(`교전 첫 발 명중률 ${pct(m.firstShotAccuracy)}(머리 ${pct(m.firstShotHead)})입니다.`,
        `Your first shots hit ${pct(m.firstShotAccuracy)} of the time (head ${pct(m.firstShotHead)}).`),
      advice:t('첫 발 이후 두세 발로 마무리하는 점사를 이어가세요.','Follow the first shot with a two- or three-round burst to finish.'),weight:2});
  }
  // Shooting while moving.
  if(m.movingShotShare!==null){
    if(m.movingShotShare>.25)add(problems,{id:'moving',title:t('움직이면서 쏘는 탄이 많음','Many shots fired while moving'),
      evidence:t(`교전 중 쏜 탄의 ${pct(m.movingShotShare)}가 이동 오차를 받았습니다.${m.deathsMoving?` 움직이는 중에 ${times(m.deathsMoving)} 죽었습니다.`:''}`,
        `${pct(m.movingShotShare)} of your shots in fights had movement inaccuracy.${m.deathsMoving?` You died while moving ${times(m.deathsMoving)}.`:''}`),
      advice:t('쏘기 직전에 반대 방향 키를 짧게 눌러 멈추고(카운터 스트레이핑) 쏘세요. 쏘는 동안에는 이동 키를 떼세요.',
        'Tap the opposite key just before shooting to stop (counter-strafe), then shoot. Release the movement keys while firing.'),
      drill:{label:drill.braking,kind:'mode',mode:'braking'},weight:3+m.movingShotShare*6});
    else if(m.movingShotShare<.08)add(strengths,{id:'moving',title:t('멈춰서 쏘는 습관이 좋음','You stop before shooting'),
      evidence:t(`이동 오차를 받은 탄이 ${pct(m.movingShotShare)}뿐입니다.`,`Only ${pct(m.movingShotShare)} of your shots had movement inaccuracy.`),
      advice:t('제동 후 사격 타이밍을 유지하세요.','Keep your stop-then-shoot timing.'),weight:2});
  }
  // Spray control and burst length.
  if(m.lateAccuracy!==null&&m.lateAccuracy<.15)add(problems,{id:'spray',title:t('긴 연사 후반 탄이 거의 빗나감','Late shots in long sprays mostly miss'),
    evidence:t(`연사 6발째부터 명중률이 ${pct(m.lateAccuracy)}입니다(평균 최대 연사 ${m.meanBurst?.toFixed(1)}발).`,
      `From the sixth shot of a spray you hit ${pct(m.lateAccuracy)} (longest spray ${m.meanBurst?.toFixed(1)} rounds on average).`),
    advice:m.meanDistance!==null&&m.meanDistance>18
      ?t(`평균 교전 거리 ${m.meanDistance.toFixed(0)}미터에서는 3~4발 점사 후 멈췄다가 다시 쏘세요.`,`At your average fight distance of ${m.meanDistance.toFixed(0)} m, fire 3-4 round bursts and pause between them.`)
      :t('반동 패턴을 따라 아래로 당기는 연습을 하거나, 5발 전에 끊어 쏘세요.','Practise pulling down along the recoil pattern, or stop before the fifth shot.'),
    drill:{label:drill.spray,kind:'mode',mode:'spray'},weight:2+(.15-m.lateAccuracy)*8});
  if(m.accuracy!==null&&m.accuracy>.45&&m.lateAccuracy!==null&&m.lateAccuracy>.3)add(strengths,{id:'spray',title:t('연사 제어가 안정적','Steady spray control'),
    evidence:t(`전체 명중률 ${pct(m.accuracy)}, 6발째 이후 ${pct(m.lateAccuracy)}입니다.`,`You hit ${pct(m.accuracy)} overall and ${pct(m.lateAccuracy)} from the sixth shot on.`),
    advice:t('거리별로 연사 길이를 조절하는 연습을 이어가세요.','Keep practising spray length for each distance.'),weight:1.5});
  // Peeking and holding: each side needs DUEL_MIN_GROUP opening fights before the two are compared.
  if(m.peekWinRate!==null&&m.holdWinRate!==null&&enough(opening)&&peeks>=DUEL_MIN_GROUP&&holds>=DUEL_MIN_GROUP){
    const split=t(`먼저 나간 교전 승률 ${pct(m.peekWinRate)}(${peeks}회), 기다린 교전 승률 ${pct(m.holdWinRate)}(${holds}회)입니다.`,
      `You won ${pct(m.peekWinRate)} of the fights you peeked (${peeks}) and ${pct(m.holdWinRate)} of those you held (${holds}).`);
    if(m.peekWinRate+.25<m.holdWinRate)add(problems,{id:'peek',title:t('먼저 피킹할 때 자주 짐','You often lose when you peek first'),evidence:split,
      advice:t('넓게 나가며 몸을 오래 보여주지 말고, 짧게 나가 멈춰 쏘거나 정보만 얻고 돌아오세요(지글 피킹).',
        'Do not show yourself for long with a wide peek. Step out briefly and stop to shoot, or just take the information and come back (jiggle peek).'),
      drill:{label:drill.peeking,kind:'map',map:'complex'},weight:2.5});
    else if(m.holdWinRate+.25<m.peekWinRate)add(problems,{id:'hold',title:t('각을 잡고 기다릴 때 자주 짐','You often lose when you hold an angle'),evidence:split,
      advice:t('봇이 나올 지점을 좁게 보고, 벽에서 조금 떨어져 각을 잡아 반응할 시간을 버세요.',
        'Watch a narrow spot where the bot will appear, and hold the angle a little away from the wall to gain reaction time.'),
      drill:{label:drill.angles,kind:'map',map:'fd-angles'},weight:2.5});
  }
  if(m.firstShooterWinRate!==null&&m.firstShooterShare!==null&&m.firstShooterShare>.5&&m.firstShooterWinRate<.5&&enough(opening)&&firsts>=DUEL_MIN_GROUP)
    add(problems,{id:'followup',title:t('먼저 쏘고도 짐','You lose after shooting first'),
      evidence:t(`먼저 쏜 라운드가 ${pct(m.firstShooterShare)}인데, 그중 이긴 비율은 ${pct(m.firstShooterWinRate)}입니다.`,
        `You shot first in ${pct(m.firstShooterShare)} of rounds but won only ${pct(m.firstShooterWinRate)} of them.`),
      advice:t('첫 발 이후 후속탄이 빗나갑니다. 봇이 좌우로 움직이면 따라가며 쏘는 추적을 연습하세요.',
        'Your follow-up shots miss after the first. Practise tracking the bot as it strafes and shooting along with it.'),
      drill:{label:drill.tracking,kind:'mode',mode:'tracking'},weight:2.5});
  if(m.deathsReloading>0)add(problems,{id:'reload',title:t('장전 중에 죽음','Dying while reloading'),
    evidence:t(`장전하다 ${times(m.deathsReloading)} 죽었습니다.`,`You died while reloading ${times(m.deathsReloading)}.`),
    advice:t('교전이 끝난 직후 엄폐물 뒤에서 장전하고, 탄이 적을 때는 다시 나가기 전에 장전하세요.',
      'Reload behind cover right after a fight, and reload before going out again when ammo is low.'),weight:1.5+m.deathsReloading});
  if(m.deathsSilent>1)add(problems,{id:'silent',title:t('한 발도 못 쏘고 죽음','Dying without firing a shot'),
    evidence:t(`쏘기도 전에 ${times(m.deathsSilent)} 죽었습니다.`,`You died before firing ${times(m.deathsSilent)}.`),
    advice:t('봇이 나올 자리를 미리 보고, 노출 거리를 줄여 한 번에 한 각만 마주치세요.',
      'Look where the bot will appear in advance, and expose yourself less so you face one angle at a time.'),
    drill:{label:drill.preaim,kind:'map',map:'fd-preaim'},weight:2+m.deathsSilent*.5});
  if(m.headRate!==null&&m.accuracy!==null&&m.accuracy>.25&&m.headRate<.18)add(problems,{id:'head',title:t('머리 명중이 적음','Few head hits'),
    evidence:t(`명중한 탄 중 머리는 ${pct(m.headRate)}입니다.`,`Only ${pct(m.headRate)} of your hits were to the head.`),
    advice:t('조준선을 몸 중앙이 아니라 머리 높이에 두면 같은 명중으로 더 빨리 이깁니다.','Aim at head height instead of the body centre to win faster with the same hits.'),
    drill:{label:drill.precision,kind:'mode',mode:'precision'},weight:2});

  problems.sort((a,b)=>b.weight-a.weight);strengths.sort((a,b)=>b.weight-a.weight);
  // The plan: the three heaviest problems, each with its drill.
  const plan=problems.slice(0,3);
  return {metrics:m,provisional:m.rounds<DUEL_MIN_ROUNDS,traits,strengths,problems,plan};
}
