import {drillOf} from '../training/coach/drillConditions';
import {TASK_ROUNDS,TASK_SECONDS,weaponTask} from '../training/weaponTasks/conditions';
import {testPart} from '../training/skillTest/conditions';
import {courseFor,isDuelMap} from '../config/mapCourses';
import {activeVersusLink} from '../versus/active';
import {SCENARIO_ROUTE_TITLES} from '../training/scenarios/types';
import type {SimulationOptions} from '../training/platform/SessionOptions';
import {CLUTCH_RULES,CLUTCH_TITLE} from '../training/clutch/clutchTypes';
import {DEATHMATCH_TITLE} from '../training/deathmatch/deathmatchTypes';
import {SMOKE_RULES,SMOKE_TITLES} from '../training/smoke/smokeTypes';
import {SITE_RULES,SITE_TITLES} from '../training/site/siteTypes';
import {LISTEN_MAP,LISTEN_TITLE} from '../training/listen/listenTypes';
import {isFundamental,selectedTraining} from '../app/trainingNavigation';
import {LEVEL_SPECS} from '../config/tactical';
import type {Mode,SessionData,Settings} from '../engine/types';
import {MODES} from '../training/modes/modes';
import {DRILL_LABELS} from '../training/modes/TapDrill';

type TrainingSettings=Pick<Settings,'practiceMap'|'drill'>;
/** Present the selected task rather than its underlying simulation mode. Several
 * tactical and movement tasks intentionally share the unlimited `free` runtime. */
export function trainingTitle(mode:Mode,s:TrainingSettings,options?:SimulationOptions){
 if(options?.exercise)return options.exercise.kind==='warmup'?'1분 워밍업':options.exercise.kind==='exposure'?'노출 반응 훈련':'플래시 회피 훈련';
 if(options?.scenario)return options.scenario.title;
 if(options?.skillTest)return `실력 측정 · ${testPart(options.skillTest.part)!.title}`;
 if(options?.weaponTask)return weaponTask(options.weaponTask.task).title;
 if(options?.listen||mode==='free'&&s.practiceMap===LISTEN_MAP)return LISTEN_TITLE;
 if(options?.clutch)return CLUTCH_TITLE;
 if(options?.deathmatch)return DEATHMATCH_TITLE;
 if(options?.site)return SITE_TITLES[options.site.task];
 if(options?.smoke)return SMOKE_TITLES[options.smoke.task];
 if(options?.coach)return drillOf(options.coach.drill)?.title??MODES[mode].title;
 const selection=selectedTraining(mode,s);
 if(mode==='free'&&isDuelMap(s.practiceMap))return activeVersusLink(s.practiceMap)?'실시간 1:1 대결':'1:1 봇 결투';
 if(selection==='hold')return '대기샷 훈련';
 if(isFundamental(selection))return courseFor(selection)!.title;
 if(selection==='mixed')return '복합 전술 훈련';
 if(selection==='tactical')return '각체크·피킹';
 if(selection==='vertical')return '수직 각체크 훈련';
 if(selection==='braking')return '톡브레이킹 훈련';
 if(selection==='spray')return '반동 연습';
 if(selection==='bunny')return '버니합 훈련';
 if(selection==='wallbang')return '월샷 훈련';
 if(selection==='free'&&s.drill!=='none')return DRILL_LABELS[s.drill];
 return MODES[mode].title;
}
/** The title of a saved session: a real-time 1:1 played on a duel arena is not a bot duel. */
export function sessionTitle(session:Pick<SessionData,'mode'|'settings'|'sessionOptions'|'versus'>){
 return session.versus?'실시간 1:1 대결':trainingTitle(session.mode,session.settings,session.sessionOptions);
}
export function trainingDescription(mode:Mode,s:TrainingSettings,options?:SimulationOptions){
 if(options?.skillTest)return testPart(options.skillTest.part)!.how;
 if(options?.site)return options.site.task==='defend'
  ?`구역 안에서 봇 ${options.site.bots}명을 막습니다. 봇은 두 진입로 가운데 하나로 들어와 신호기를 설치합니다. `
   +`60초를 버티거나 모두 잡으면 성공이고, 쓰러지거나 4초 동안의 설치가 끝나면 실패입니다.`
  :`봇 ${options.site.bots}명이 켜진 신호기를 지키고 있습니다. `
   +`35초 안에 구역을 정리하고 7초 동안 해제하면 성공입니다. 절반을 넘기면 손을 떼어도 거기부터 이어집니다.`;
 if(options?.smoke)return {edge:`봇 ${options.smoke.bots}명이 연막 옆으로 돌아 나옵니다. 가장자리에 조준선을 두고 기다리세요. `,
  exit:`봇 ${options.smoke.bots}명이 연막을 뚫고 나옵니다. 보이는 순간 바로 쏘세요. `,
  flash:`모서리에서 섬광이 날아온 뒤 봇 ${options.smoke.bots}명이 뒤따라 나옵니다. 시선을 돌려 피하고 바로 싸우세요. `}[options.smoke.task]
   +`${SMOKE_RULES.limit}초 안에 모두 잡으면 성공이고, 쓰러지거나 시간이 끝나면 실패입니다.`;
 if(options?.deathmatch)return `쓰러진 봇은 3초 뒤 다른 곳에서 다시 나옵니다. ${options.deathmatch.minutes}분 동안 최대한 많이 잡으세요. `
  +'한 명을 잡으면 체력이 모두 돌아오고, 쓰러지면 2초 뒤 다른 자리에서 이어집니다.';
 if(options?.clutch)return `혼자서 봇 ${options.clutch.bots}명을 상대합니다. 봇은 서로 다른 곳에서 나를 찾아옵니다. 한 명씩 끊어 싸우고, 한 명을 잡으면 자리를 옮기세요. 모두 잡으면 성공이고, 쓰러지거나 90초가 지나면 실패입니다.`;
 if(options?.weaponTask)return weaponTask(options.weaponTask.task).how;
 if(options?.coach)return drillOf(options.coach.drill)?.instructions??MODES[mode].description;
 if(options?.listen||mode==='free'&&s.practiceMap===LISTEN_MAP)return '벽 너머에서 소리가 나면 그쪽을 조준해 쏘세요. 거리와 층은 숫자 키 1, 2, 3으로 고릅니다. 답하면 실제 위치가 벽 너머로 보입니다. 재장전 키로 한 문제에 두 번까지 다시 들을 수 있습니다.';
 if(options?.exercise?.kind==='exposure')return '사선 곳곳에 멈춘 표적이 잠깐 나타납니다. 사라지기 전에 제거하세요. 60초 동안 제거 수와 제거까지 걸린 시간을 기록합니다.';
 if(options?.exercise)return options.exercise.kind==='warmup'?'각을 잡고 지나가는 표적을 조준하세요. 60초 동안 실제 사격으로 제거한 수를 기록하며, 완료 후 같은 설정으로 즉시 다시 시작할 수 있습니다.':'시각·소리 신호를 확인하면 직접 시야를 돌리세요. 실제 카메라 회전 시작과 기준 각도 도달을 120Hz 시뮬레이션 시각으로 기록합니다.';
 if(options?.scenario?.rules.defenderPolicy)return '엄폐에서 머리 높이에 조준한 채 진입하세요. 첫 탄이 나오기 전에 앉아서 피하고, 수비수가 자세를 낮추면 머리 높이를 다시 맞추세요.';
 if(options?.scenario)return options.scenario.title+' · 직접 이동해 방어각을 확인하고 엄폐·제동·사격 결과를 비교하세요.';
 if(mode==='free'&&isDuelMap(s.practiceMap)&&activeVersusLink(s.practiceMap))
  return `상대와 서로 엄폐 뒤에서 시작해 라운드제로 싸웁니다. 먼저 ${activeVersusLink(s.practiceMap)!.setup.first}라운드를 이기면 승리합니다. 상대가 들어올 때까지 시작 위치에서 기다립니다.`;
 if(mode==='free'&&isDuelMap(s.practiceMap))return '서로 엄폐 뒤에서 시작해 봇 한 명과 라운드제로 싸웁니다. 한쪽이 쓰러지면 1.6초 뒤 다음 라운드가 시작됩니다. 끝내면 조준선 위치, 첫 발, 이동 사격, 연사, 피킹 습관을 분석해 드립니다.';
 const selection=selectedTraining(mode,s);
 if(isFundamental(selection))return courseFor(selection)!.description;
 switch(selection){
  case 'mixed':return '상·하단과 좌우 진입로가 섞인 거점을 직접 이동하며 정리하세요. 각을 하나씩 끊고, 제동 뒤에 발사하세요.';
  case 'hold':return '각을 잡고 기다리다 나오는 봇을 먼저 쏘세요. 봇이 나오는 방향은 고른 쪽으로 정해져 있고, 나오는 시점과 방식은 라운드마다 달라집니다. 끝내면 조준선을 어디에 두어야 하는지 알려드립니다.';
  case 'tactical':return s.practiceMap==='tactical'
   ?'코너를 직접 피킹하고 발소리에 반응하는 표적을 확인하세요. 이 기존 코너 맵은 노출 사망을 지원하지 않습니다.'
   :'엄폐에서 직접 이동해 한 번에 한 각을 확인하세요. 수비수의 사격과 소리를 관찰하고 제동 후 발사하세요.';
  case 'vertical':return '계단과 경사로를 직접 이동하며 상·하단 수비각을 차례로 확인하세요. 적이 선 지면을 기준으로 머리 높이를 조정하세요.';
  case 'bunny':return 'W로 달리다 점프하세요. 공중에서는 W를 유지한 채 A 또는 D와 마우스를 같은 방향으로 움직이세요. 착지에 맞춰 점프를 다시 입력하세요.';
  case 'wallbang':return '엄폐물에 사격해 통과 구간과 피해를 확인하세요. 재질·두께·입사각과 무기별 관통 결과를 비교합니다.';
  default:return MODES[mode].description;
 }
}
export function trainingMapTitle(s:Pick<Settings,'practiceMap'>){
 if(s.practiceMap==='range')return '기본 사격장';
 if(s.practiceMap==='complex')return '전술 피킹 연구실';
 if(s.practiceMap==='tactical')return '기존 코너 피킹';
 if(s.practiceMap===LISTEN_MAP)return '청음실';
 if(s.practiceMap==='bunny')return '관성 이동 코스';
 if(s.practiceMap==='wallbang')return '재질 관통 사격장';
 return courseFor(s.practiceMap)?.title??LEVEL_SPECS[s.practiceMap as keyof typeof LEVEL_SPECS].title;
}
export function trainingTimed(mode:Mode,s:Pick<Settings,'practiceMap'|'peekingTimed'>,options?:SimulationOptions){if(options?.exercise)return true;
  if(options?.deathmatch)return true;
  if(options?.weaponTask)return weaponTask(options.weaponTask.task).kind==='range';
  if(options?.scenario)return options.scenario.rules.duration!==null;
  return mode!=='free'||s.practiceMap==='complex'&&s.peekingTimed;}

/** Length of a timed training. */
export const trainingSeconds=(s:Pick<Settings,'duration'>,options?:SimulationOptions)=>
 options?.deathmatch?options.deathmatch.minutes*60:options?.weaponTask?TASK_SECONDS:options?.exercise?.durationSeconds??options?.scenario?.rules.duration??s.duration;
/** Rounds of a training that ends after a set number of them. */
export const trainingRounds=(options?:SimulationOptions)=>options?.clutch?CLUTCH_RULES.rounds:options?.site?SITE_RULES[options.site.task].rounds:options?.smoke?SMOKE_RULES.rounds:
 options?.weaponTask&&weaponTask(options.weaponTask.task).kind==='duel'?TASK_ROUNDS:null;

export function scenarioTitleIsLiteral(options?:SimulationOptions){const d=options?.scenario;return !!d&&d.title!==SCENARIO_ROUTE_TITLES[d.routeId];}

export function trainingKeyLabel(code:string) {
 if(code.startsWith('Key'))return code.slice(3);
 if(code.startsWith('Digit'))return code.slice(5);
 if(code.startsWith('Arrow'))return {ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→'}[code]??code;
 return code.replace(/(?:Left|Right)$/,'').replace('Control','Ctrl');
}
