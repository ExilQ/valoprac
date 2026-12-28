import {Activity,Cloud,Crosshair,Ear,Gauge,Infinity,Layers3,MoveHorizontal,Repeat,ScanLine,Target,Trophy,Users} from 'lucide-react';
import type {TrainingNavigation} from '../app/trainingNavigation';
import type {ExerciseKind} from '../training/exercises/types';
import type {Mode} from '../engine/types';

/** Trainings with their own setup instead of the shared task panel. */
export type PanelId=ExerciseKind|'challenge'|'movement'|'listen'|'skill-test'|'weapon-task'|'clutch'|'site'|'smoke'|'deathmatch';
/** Everything that can be started from the training page. The two timed modes are separate choices here. */
export type VariantId=PanelId|'precision'|'tracking'|Exclude<TrainingNavigation,'timed'|'duel'>;
const PANELS:ReadonlySet<string>=new Set<PanelId>(['warmup','exposure','flash','movement','listen','skill-test','challenge','weapon-task','clutch','site','smoke','deathmatch']);
export const isPanel=(id:VariantId):id is PanelId=>PANELS.has(id);

interface Variant {id:VariantId;/** Within its entry. */name:string;desc:string;}
export interface TrainingEntry {id:string;name:string;desc:string;category:(typeof CATEGORIES)[number];Icon:typeof Crosshair;variants:readonly [Variant,...Variant[]];}
export const CATEGORIES=['조준과 사격','각과 교전','이동'] as const;
const one=(id:VariantId,name:string,desc:string):readonly [Variant]=>[{id,name,desc}];
const single=(id:VariantId,name:string,desc:string,category:TrainingEntry['category'],Icon:typeof Crosshair):TrainingEntry=>({id,name,desc,category,Icon,variants:one(id,name,desc)});

/** The training list. Trainings of one skill share an entry and are told apart inside it, so the list itself stays short. */
export const TRAINING_ENTRIES:readonly TrainingEntry[]=[
 single('free','자유 훈련장','시간 제한 없는 기본기 연습','조준과 사격',Infinity),
 {id:'targets',name:'표적 맞히기',desc:'플릭, 첫 발, 추적, 미세조정',category:'조준과 사격',Icon:Crosshair,variants:[
  {id:'warmup',name:'1분 워밍업',desc:'지나가는 표적 빠르게 제거'},
  {id:'precision',name:'헤드샷 정밀도',desc:'머리만 맞히는 첫 발 연습'},
  {id:'tracking',name:'이동 표적 추적',desc:'방향을 바꾸는 머리 따라가기'},
  {id:'exposure',name:'노출 반응',desc:'잠깐 나타나는 표적 맞히기'},
  {id:'fd-flick',name:'플릭 광장',desc:'사방의 적을 큰 각도로 끊어 치기'},
  {id:'fd-micro',name:'미세조정 레인',desc:'먼 거리의 작은 머리 맞히기'}]},
 single('spray','반동 연습','연사 탄착군과 보정 궤적','조준과 사격',Activity),
 single('weapon-task','무기별 과제','저격총, 소총, 권총, 근거리 무기의 핵심 기술','조준과 사격',Target),
 single('skill-test','실력 측정','같은 조건으로 여섯 가지 기술 재기','조준과 사격',Gauge),
 single('challenge','오늘의 도전','모두 같은 1분 과제로 순위 겨루기','조준과 사격',Trophy),
 {id:'peeking',name:'각체크·피킹',desc:'한 각씩 열고 머리 높이 맞추기',category:'각과 교전',Icon:ScanLine,variants:[
  {id:'tactical',name:'실전 각체크',desc:'반격하는 봇을 엄폐와 노출로 상대하기'},
  {id:'fd-angles',name:'각 체크 정원',desc:'일곱 각을 하나씩 확인하기'},
  {id:'fd-preaim',name:'프리에임 회랑',desc:'모서리 전에 조준점 맞춰 두기'},
  {id:'vertical',name:'수직 각체크 훈련',desc:'계단과 고저차의 머리 높이'},
  {id:'mixed',name:'복합 전술 훈련',desc:'고저차와 여러 진입로를 한 번에'}]},
 single('hold','대기샷 훈련','각을 잡고 나오는 봇 먼저 쏘기','각과 교전',Target),
 {id:'group',name:'여러 명과 싸우기',desc:'데스매치, 클러치, 거점 방어와 탈환',category:'각과 교전',Icon:Users,variants:[
  {id:'deathmatch',name:'데스매치',desc:'계속 돌아오는 봇을 시간 안에 많이 잡기'},
  {id:'clutch',name:'클러치 훈련',desc:'혼자서 봇 2~4명을 한 명씩 잡기'},
  {id:'site',name:'거점 훈련',desc:'들어오는 봇 막기 · 빼앗긴 거점 되찾기'}]},
 {id:'utility',name:'연막과 섬광',desc:'연막 너머의 교전과 섬광 피하기',category:'각과 교전',Icon:Cloud,variants:[
  {id:'smoke',name:'연막과 섬광 훈련',desc:'연막 가장자리와 섬광 뒤의 교전'},
  {id:'flash',name:'플래시 회피',desc:'신호를 보고 시야 돌리기'}]},
 single('listen','소리로 위치 맞히기','벽 너머 소리의 방향·거리·층','각과 교전',Ear),
 single('wallbang','월샷 훈련','재질과 두께에 따른 관통','각과 교전',Layers3),
 single('braking','톡브레이킹 훈련','이동 · 제동 · 발사 타이밍','이동',MoveHorizontal),
 {id:'moving',name:'점프와 이동 연습',desc:'버니합과 같은 구간 반복',category:'이동',Icon:Repeat,variants:[
  {id:'bunny',name:'버니합 훈련',desc:'착지 입력과 공중 관성'},
  {id:'movement',name:'이동 반복 연습',desc:'위치 저장 · 복원 · 고스트 비교'}]},
];
export const entryOf=(id:VariantId):TrainingEntry=>TRAINING_ENTRIES.find(entry=>entry.variants.some(v=>v.id===id))!;
/** The choice the saved mode and map stand for; null on a duel arena, which belongs to the 1:1 page. */
export const variantOf=(selection:TrainingNavigation,mode:Mode):VariantId|null=>
 selection==='duel'?null:selection==='timed'?mode==='tracking'?'tracking':'precision':selection;
