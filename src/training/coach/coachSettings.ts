import type {SettingSpec} from '@valoprac/ai';
import type {Settings,WeaponId} from '../../engine/types';
import {DEFAULT_SETTINGS,GRAPHICS_PRESETS} from '../../config/settings';
import {ALL_WEAPONS} from '../../config/weapons';
import {SETTINGS_INDEX,type SettingsEntry} from '../../ui/settingsIndex';
import type {ThemePreference} from '../../ui/theme/theme';

/** 13.48: the settings the chat may read and change, with the words, ranges and steps of the settings screen. */
export type CoachValue=number|boolean|string;
export interface CoachValues {settings:Settings;weapon:WeaponId;theme:ThemePreference}
/** What one accepted change does: a settings patch, a weapon or a colour theme. */
export type CoachChange={patch:Partial<Settings>}|{weapon:WeaponId}|{theme:ThemePreference};
/** `place`: the name in the settings index, or the page that holds it. */
interface SiteSetting {spec:SettingSpec;place:string;read:(v:CoachValues)=>CoachValue;change:(value:CoachValue,v:CoachValues)=>CoachChange}

/** The same words as the settings screen; kept here because its components would come along with them. */
export const PRESET_NAMES:Record<Settings['graphicsPreset'],string>={minimum:'최저',low:'낮음',medium:'보통',high:'높음',ultra:'최고'};
export const BOT_SKILL_NAMES:Record<Settings['defenderSkill'],string>={beginner:'입문',normal:'보통',advanced:'숙련',expert:'전문'};

type KeysOf<T>={[K in keyof Settings]-?:Settings[K] extends T?K:never}[keyof Settings];
type Options=Extract<SettingSpec,{kind:'enum'}>['options'];
const patch=(key:keyof Settings,value:unknown,more:Partial<Settings>={}):CoachChange=>({patch:{[key]:value,...more} as Partial<Settings>});

function number(key:KeysOf<number>,place:string,label:string,aliases:string[],min:number,max:number,step:number,more:{unit?:string;nudge?:number}={}):SiteSetting{
  return{spec:{key,label,aliases,kind:'number',min,max,step,...more},place,read:v=>v.settings[key],
    change:value=>patch(key,value,key==='renderScale'?{autoGraphics:false}:{})};
}
/** Volumes are 0–1 in the settings and percent in conversation. */
function volume(key:KeysOf<number>,place:string,label:string,aliases:string[]):SiteSetting{
  return{spec:{key,label,aliases,kind:'number',min:0,max:100,step:1,unit:'%',nudge:10},place,
    read:v=>Math.round(v.settings[key]*100),change:value=>patch(key,Number(value)/100)};
}
function toggle(key:KeysOf<boolean>,place:string,label:string,aliases:string[]):SiteSetting{
  return{spec:{key,label,aliases,kind:'boolean'},place,read:v=>v.settings[key],change:value=>patch(key,value)};
}
function choice(key:keyof Settings,place:string,label:string,aliases:string[],options:Options,ordered=false,more:(value:string)=>Partial<Settings>=()=>({})):SiteSetting{
  return{spec:{key,label,aliases,kind:'enum',ordered,options},place,read:v=>String(v.settings[key]),
    change:value=>patch(key,typeof DEFAULT_NUMBER[key]==='number'?Number(value):value,more(String(value)))};
}
/** Choices stored as numbers. */
const DEFAULT_NUMBER:Partial<Record<keyof Settings,number>>={frameLimit:0};
const HOLD_OR_TOGGLE:Options=[{value:'toggle',label:'토글',aliases:['눌러서 전환']},{value:'hold',label:'누르고 유지',aliases:['홀드','누르고 있기']}];

const SETTINGS:readonly SiteSetting[]=[
  number('sensitivity','마우스 감도','마우스 감도',['감도','센시','sens'],.01,5,.01),
  number('adsSensitivity','소총 1.25배 감도 배율','정조준 감도',['조준 감도','줌 감도','ads 감도'],.1,2,.05),
  number('dpi','마우스 해상도','마우스 해상도',['DPI','디피아이'],100,32000,50),
  number('fov','수평 시야각','수평 시야각',['시야각','FOV'],60,120,1,{unit:'도',nudge:5}),
  volume('volume','전체 음량','전체 음량',['볼륨','소리','음량']),
  // The chosen track can also be "off": to the ear that is silence, and turning the music on needs a track again.
  {...volume('musicVolume','메뉴 음악','음악 음량',['음악','배경음악','브금','음악 소리']),read:v=>v.settings.musicTrack==='off'?0:Math.round(v.settings.musicVolume*100),
    change:(value,v)=>patch('musicVolume',Number(value)/100,Number(value)>0&&v.settings.musicTrack==='off'?{musicTrack:DEFAULT_SETTINGS.musicTrack}:{})},
  volume('footstepVolume','발소리 음량','발소리 음량',['발소리','발소리 소리','발소리 볼륨']),
  volume('firingVolume','발사음 크기','발사 음량',['총소리','총성','사격음']),
  volume('interfaceVolume','인터페이스 음량','인터페이스 음량',['버튼 소리','메뉴 소리','효과음']),
  number('crosshairLength','조준선 모양','조준선 길이',['조준점 길이','크로스헤어 길이'],0,20,1),
  number('crosshairGap','조준선 모양','조준선 간격',['조준점 간격','크로스헤어 간격'],0,20,1),
  number('crosshairThickness','조준선 모양','조준선 두께',['조준점 두께','크로스헤어 두께','조준점 굵기'],1,6,1),
  choice('crosshairColor','조준선 색상','조준선 색상',['조준점 색','조준점 색깔','조준선 색','크로스헤어 색'],
    [{value:'#e8fcf3',label:'흰색',aliases:['하얀색','하양']},{value:'#00ff66',label:'초록색',aliases:['초록','녹색']},{value:'#00ffff',label:'하늘색',aliases:['시안','청록색']},
      {value:'#ffff00',label:'노란색',aliases:['노랑','노랑색']},{value:'#ff3355',label:'빨간색',aliases:['빨강','빨강색']},{value:'#ff66ff',label:'분홍색',aliases:['핑크','분홍','핑크색']}]),
  choice('graphicsPreset','그래픽 품질','그래픽 품질',['그래픽','화질','그래픽 옵션'],
    Object.entries(PRESET_NAMES).map(([value,label])=>({value,label})),true,value=>({...GRAPHICS_PRESETS[value as Settings['graphicsPreset']],autoGraphics:false})),
  choice('shadowQuality','그래픽 품질','그림자 품질',['그림자'],
    [{value:'off',label:'끔',aliases:['끄기']},{value:'low',label:'낮음'},{value:'medium',label:'보통'},{value:'high',label:'높음'},{value:'ultra',label:'최고'}],true,()=>({autoGraphics:false})),
  number('renderScale','렌더링 배율','렌더링 배율',['렌더 배율','렌더 스케일'],.5,1.5,.05,{nudge:.1}),
  choice('frameLimit','최대 렌더링 프레임','프레임 제한',['최대 프레임','fps 제한'],
    [...[60,120,144,165,240].map(n=>({value:String(n),label:`${n} FPS`,aliases:[String(n),`${n}프레임`]})),{value:'0',label:'제한 없음',aliases:['무제한','해제']}],true),
  toggle('showPerformance','프레임 성능 표시','프레임 성능 표시',['fps 표시','프레임 표시','성능 표시']),
  toggle('brakingHud','속도와 제동 피드백 표시','속도와 제동 피드백 표시',['제동 HUD','브레이킹 HUD','속도 표시']),
  toggle('footstepHud','발소리 누적 게이지 표시','발소리 표시',['발소리 HUD','발소리 게이지']),
  toggle('soundMinimap','실제 소리 청취 반경 지도 표시','소리 미니맵',['미니맵']),
  toggle('showHeadshotConfirmation','명중·헤드샷 확인 표시','명중·헤드샷 확인 표시',['명중 표시','헤드샷 표시','히트마커']),
  toggle('showControlHints','하단 조작 도움말 표시','조작 도움말 표시',['조작 안내','조작 힌트']),
  toggle('infiniteMagazine','training','탄창 무한',['무한 탄창','탄약 무한','무한 탄약']),
  choice('defenderSkill','training','봇 실력',['봇 난이도','수비수 실력','적 실력'],Object.entries(BOT_SKILL_NAMES).map(([value,label])=>({value,label})),true,
    // As on the training page: a skill chosen by hand is not adjusted.
    ()=>({defenderAuto:false})),
  toggle('defenderAuto','training','봇 실력 자동 조절',['봇 자동 조절','봇 난이도 자동','자동 난이도']),
  choice('adsMode','소총 정조준 방식','소총 정조준 방식',['정조준 방식','조준 방식'],HOLD_OR_TOGGLE),
  choice('crouchMode','앉기 방식','앉기 방식',['웅크리기 방식'],HOLD_OR_TOGGLE),
  {spec:{key:'weapon',label:'무기',aliases:['총'],kind:'enum',options:Object.values(ALL_WEAPONS).map(w=>({value:w.id,label:w.name,...(w.id==='knife'?{aliases:['칼','나이프']}:{})}))},place:'weapons',
    read:v=>v.weapon,change:value=>({weapon:value as WeaponId})},
  {spec:{key:'theme',label:'화면 테마',aliases:['테마','화면 모드'],kind:'enum',options:[{value:'light',label:'밝은 화면',aliases:['라이트','라이트 모드','밝게','밝은 모드']},
    {value:'dark',label:'어두운 화면',aliases:['다크','다크 모드','어둡게','어두운 모드']},{value:'system',label:'시스템 설정',aliases:['시스템','자동']}]},place:'화면 테마',
    read:v=>v.theme,change:value=>({theme:value as ThemePreference})},
];
const BY_KEY=new Map(SETTINGS.map(s=>[s.spec.key,s]));

export const COACH_SETTINGS:readonly SettingSpec[]=SETTINGS.map(s=>s.spec);
/** Where a setting is shown: a page of the site, or an entry of the settings index. */
export function settingPlace(key:string):{page:'weapons'|'training'}|{entry:SettingsEntry}|null{
  const place=BY_KEY.get(key)?.place??(key.startsWith(INDEX_KEY)?key.slice(INDEX_KEY.length):'');
  if(place==='weapons'||place==='training')return{page:place};
  const entry=SETTINGS_INDEX.find(e=>e.label===place);
  return entry?{entry}:null;
}
/** Settings the chat cannot change are opened by their name in the index. */
export const INDEX_KEY='index:';
export const coachValues=(v:CoachValues):Record<string,CoachValue>=>Object.fromEntries(SETTINGS.map(s=>[s.spec.key,s.read(v)]));

/** The change for a value the assistant proposed; null unless the setting accepts exactly that value. */
export function coachChange(key:string,value:unknown,v:CoachValues):CoachChange|null{
  const setting=BY_KEY.get(key),spec=setting?.spec;
  if(!setting||!spec)return null;
  const ok=spec.kind==='number'?typeof value==='number'&&value>=spec.min&&value<=spec.max:spec.kind==='boolean'?typeof value==='boolean':spec.options.some(o=>o.value===value);
  return ok?setting.change(value as CoachValue,v):null;
}
