import type { GunId } from '../engine/types';
export type AudioAction='fire'|'reload'|'equip'|'elimination'|'bolt'|'scope';
export const AUDIO_ACTIONS:AudioAction[]=['fire','reload','equip','elimination','bolt','scope'];
export interface AudioProfile {reference:string;alternative:string;gain:number;assets:Partial<Record<AudioAction,{path:string;redistributionAuthorized:boolean}>>}
// Original procedural audio is shipped. Empty paths intentionally contain no Riot recordings.
// Supply licensed same-origin files here without touching weapon physics.
export const AUDIO_PROFILES:Record<GunId,AudioProfile>={
  rifleA:{reference:'챔피언스 2023 밴달',alternative:'자체 제작 · 단단한 파열음과 묵직한 저음 펀치',gain:0.84,assets:{}},
  rifleB:{reference:'챔피언스 2026 팬텀',alternative:'자체 제작 · 소음기 공기음과 또렷한 노리쇠 소리',gain:0.82,assets:{}},
  operator:{reference:'Operator PC · 공개 사양 참조',alternative:'자체 제작 · 거대한 저음 충격과 긴 잔향, 볼트 조작음',gain:.86,assets:{}},
  sheriff:{reference:'아이온 셰리프',alternative:'자체 제작 · 큰 폭발음과 짧게 울리는 총신',gain:0.8,assets:{}},
  // 13.01 arsenal: original procedural designs by weapon type (no recordings).
  classic:{reference:'클래식',alternative:'자체 제작 · 가볍고 밝은 권총 파열음',gain:.78,assets:{}},
  shorty:{reference:'쇼티',alternative:'자체 제작 · 짧고 넓은 산탄 폭발음',gain:.8,assets:{}},
  frenzy:{reference:'프렌지',alternative:'자체 제작 · 빠르고 가는 자동권총 연발음',gain:.74,assets:{}},
  ghost:{reference:'고스트',alternative:'자체 제작 · 소음기 공기음과 슬라이드 소리',gain:.76,assets:{}},
  bandit:{reference:'밴딧',alternative:'자체 제작 · 단단한 고위력 권총음',gain:.8,assets:{}},
  stinger:{reference:'스팅어',alternative:'자체 제작 · 빠르고 얇은 기관단총음',gain:.72,assets:{}},
  spectre:{reference:'스펙터',alternative:'자체 제작 · 소음기 기관단총의 부드러운 연발음',gain:.74,assets:{}},
  bucky:{reference:'버키',alternative:'자체 제작 · 깊은 산탄 폭발음과 펌프 소리',gain:.82,assets:{}},
  judge:{reference:'저지',alternative:'자체 제작 · 연사형 산탄총의 묵직한 폭발음',gain:.8,assets:{}},
  bulldog:{reference:'불독',alternative:'자체 제작 · 중간 무게의 소총음',gain:.8,assets:{}},
  guardian:{reference:'가디언',alternative:'자체 제작 · 날카로운 반자동 소총음과 긴 잔향',gain:.82,assets:{}},
  warden:{reference:'워든',alternative:'자체 제작 · 무겁고 또렷한 자동 소총음',gain:.82,assets:{}},
  marshal:{reference:'마샬',alternative:'자체 제작 · 가벼운 저격총의 긴 잔향',gain:.84,assets:{}},
  outlaw:{reference:'아웃로',alternative:'자체 제작 · 이중 총열의 거대한 저음',gain:.86,assets:{}},
  ares:{reference:'아레스',alternative:'자체 제작 · 두툼한 경기관총 연발음',gain:.78,assets:{}},
  odin:{reference:'오딘',alternative:'자체 제작 · 무거운 기관총 연발음',gain:.8,assets:{}}
};
