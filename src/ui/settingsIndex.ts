/** 13.28: what each settings tab holds, for the search field. `label` is text shown on that tab
 * (a test renders every tab and checks it), so a result can scroll to the control it names. */
export type SettingsTab='sensitivity'|'crosshair'|'controls'|'graphics'|'hud'|'audio'|'rules'|'general';
export const SETTINGS_TAB_LABELS:Record<SettingsTab,string>={
 sensitivity:'감도',crosshair:'조준점',controls:'조작·키',graphics:'그래픽',hud:'화면 정보',audio:'사운드',rules:'이동·규칙',general:'일반·진단'
};
export interface SettingsEntry {tab:SettingsTab;label:string;words?:string;}
const list=(tab:SettingsTab,...rows:(string|[string,string])[]):SettingsEntry[]=>
 rows.map(row=>typeof row==='string'?{tab,label:row}:{tab,label:row[0],words:row[1]});
export const SETTINGS_INDEX:readonly SettingsEntry[]=[
 ...list('sensitivity',['마우스 감도','sensitivity sens 센스'],['마우스 해상도','dpi edpi'],['소총 1.25배 감도 배율','ads 정조준 감도'],['오퍼레이터 2.5배 감도 배율','스코프 감도 scope'],
  ['오퍼레이터 5배 감도 배율','스코프 감도 scope'],['회전 기준','cm/360 회전 거리'],['감도 계수','yaw 보정'],['다른 게임 감도 변환','cs2 overwatch convert 감도 환산'],['발로란트 설정 가져오기','valorant import']),
 ...list('crosshair',['조준선 모양','crosshair 크로스헤어 에임'],['조준선 색상','crosshair color'],['중앙점 표시','dot 점'],['조준선 코드','crosshair code 공유 프로필'],['소총 정조준 모양','ads dot 정조준 점 크기']),
 ...list('controls',['키 지정','keybind 단축키 이동 점프 앉기 재장전 무기 선택 걷기 신호기 해제'],['소총 정조준 방식','ads toggle hold 토글 홀드'],['앉기 방식','crouch toggle 토글'],['마우스 휠 점프','wheel jump 버니합'],
  ['스코프 조작','operator scope 오퍼레이터'],['배율 전환 키','operator zoom 오퍼레이터'],['볼트 회복 후 자동 재조준','rescope 오퍼레이터 마샬']),
 ...list('graphics',['전체 화면 전환','fullscreen'],['화면 비율','aspect 4:3 16:9 해상도'],['수평 시야각','fov'],['렌더링 배율','resolution 해상도 선명'],['최대 렌더링 프레임','fps 프레임 제한'],
  ['GPU 대기 프레임 줄이기','지연 latency'],['GPU 시간에 맞춘 동적 해상도','fps 프레임'],['그래픽 품질','quality 그림자 재질 최저 렉'],['윤곽선 부드럽게','antialias msaa'],['적 윤곽 강조','enemy color 색각 아웃라인'],
  ['배경 톤','눈부심 벽 하늘'],['섬광 표시','flash 플래시 눈 보호 어둡게 번쩍임 광과민성'],['훈련장 표면 재질','바닥 벽 패턴'],['그래픽 실행 환경','gpu 하드웨어 가속'],['내 컴퓨터로 측정','benchmark 벤치마크 성능']),
 ...list('hud',['화면 구성','hud 집중 기본 분석 직접 선택 간단히 숨기기 focus'],['훈련 정보 크기','hud scale'],['명중·헤드샷 확인 표시','hit marker 히트'],['하단 조작 도움말 표시','help'],['자유 훈련 사격 통계 표시','stats'],['속도와 제동 피드백 표시','브레이킹 speed'],
  ['발소리 누적 게이지 표시','footstep'],['실제 소리 청취 반경 지도 표시','minimap 미니맵'],['프레임 성능 표시','fps']),
 ...list('audio',['전체 음량','volume 소리 볼륨'],['인터페이스 음량','click 클릭 소리'],['발소리 음량','footstep'],['메뉴 음악','music bgm'],['발사음 크기','총소리'],['장착·재장전 크기','reload'],
  ['명중·제거 크기','hit kill 타격음'],['무기별 음량과 사용자 음원','custom sound']),
 ...list('rules',['이동 물리엔진','physics cs2 발로란트 카스'],['점프 입력 버퍼','jump buffer 버니합'],['발소리와 잠입 훈련','footstep 걷기 회복'],['훈련마다 새 시드 사용','seed 랜덤 재현'],['훈련 난수 시드','seed']),
 ...list('general',['화면 테마','dark light 다크 모드'],['데이터 보관','저장 브라우저 동기화 구글 계정 sync'],['설정 파일 저장','백업 내보내기 export backup'],['설정 파일 불러오기','가져오기 복원 import'],['첫 방문 안내','처음 시작 튜토리얼 체험 tutorial welcome'],
  ['입력 진단 표시','debug 마우스'],['이동 물리 진단 표시','debug'],['개발자용 봇 조준 진단','debug'],
  ['엔진 단계별 시간 표시','profiler debug'],['기본 설정으로 되돌리기','reset 초기화'])
];
const plain=(text:string)=>text.toLowerCase().replace(/[\s·]/g,'');
/** Entries whose name (in either language), tab or search words contain every typed word. */
export function searchSettings(query:string,translate:(text:string)=>string=text=>text):SettingsEntry[]{
 const words=query.trim().split(/\s+/).map(plain).filter(Boolean);
 if(!words.length)return[];
 return SETTINGS_INDEX.filter(entry=>{
  const text=plain([entry.label,translate(entry.label),SETTINGS_TAB_LABELS[entry.tab],entry.words??''].join(' '));
  return words.every(word=>text.includes(word));
 });
}

/** 13.48: another part of the site asks the settings page to show one control. */
let wanted:SettingsEntry|null=null;
const listeners=new Set<()=>void>();
export function requestSetting(entry:SettingsEntry){wanted=entry;listeners.forEach(listener=>listener());}
export function takeRequestedSetting():SettingsEntry|null{const entry=wanted;wanted=null;return entry;}
export function onSettingRequest(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
