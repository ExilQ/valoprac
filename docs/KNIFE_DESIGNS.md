# 칼과 검 13종 · 조사와 설계 (13.32)

작성일: 2026-12-24

## 1. 구성

| 컨셉 | 이름 (id) | 쥐는 법 | 날 길이 | 주요 부품 |
|---|---|---|---|---|
| 현실 | 필드 나이프 (`field`) | 정방향 | 180 mm | 클립 포인트, 혈조(fuller), 톱니 칼등, 초일, 풀탱, 홈을 판 손잡이판, 유리 깨는 돌기 |
| 현실 | 탄토 (`tanto`) | 세이버 | 188 mm | 능선(시노기), 물결 하몬, 홈(히), 하바키, 세파, 네 잎 쓰바, 어피 위 마름모 끈 감기, 메누키 |
| 현실 | 카람빗 (`karambit`) | 고리 | 약 100 mm | 오목 연마 발톱 날, 칼등 톱니, 주황 라이너, 홈을 낸 고리 |
| 현실 | 쿠나이 (`kunai`) | 역방향 | 152 mm | 통짜 단조, 망치 자국, 능선, 끈 감기, 고리 |
| 현실 | 기사의 검 (`arming`) | 검 | 340 mm | 중앙 혈조와 황동 상감, 휜 십자 가드, 가죽 손잡이, 원반형 폼멜 |
| 판타지 | 흑요석 송곳니 (`obsidian`) | 정방향 | 194 mm | 떼어 낸 돌 결(면마다 다른 반사), 용암 균열, 현무암 발톱 가드 |
| 판타지 | 서리 룬검 (`frost`) | 검 | 330 mm | 얼음 날, 빛나는 룬 7자, 얼음 결정, 은 날개 가드 |
| 판타지 | 용의 이빨 (`wyrm`) | 역방향 | 약 152 mm | 휜 송곳니 날, 용의 턱과 이빨, 한 장씩 붙인 비늘, 발톱이 쥔 눈 |
| 판타지 | 여명의 성검 (`solar`) | 검 | 345 mm | 빛이 흐르는 중앙 홈, 태양 문양, 금 날개와 남색 칠보, 떠 있는 광륜 |
| SF | 에테르 블레이드 (`aether`) | 정방향 | 196 mm | 떠 있는 빛 조각 4개, 갈라진 방출기, 고정 고리 |
| SF | 벡터 나이프 (`vector`) | 세이버 | 186 mm | 뼈대 프레임, 따로 붙은 절삭 레일, 피스톤, 육각 볼트, 표시창 |
| SF | 오비트 카람빗 (`orbit`) | 고리 | 약 100 mm | 마디 5개, 빛나는 이음매와 날, 세라믹 외장, 빛 궤도 고리 |
| SF | 볼트 카타나 (`volt`) | 검 | 350 mm | 플라즈마 날, 회로 무늬, 육각 이중 가드, 빛나는 마름모 손잡이 |

길이는 뷰모델 기준입니다. 검은 실제 크기(한손검 날 약 70~80 cm)로 만들면 화면을 가리므로 줄였습니다.

## 2. 참고한 자료

| 자료 | 쓴 내용 |
|---|---|
| [Oakeshott typology](https://en.wikipedia.org/wiki/Oakeshott_typology), [myArmoury Type XII](https://myarmoury.com/feature_spotxii.php) | 끝으로 좁아지는 양날, 날 길이의 약 2/3에서 끝나는 혈조, 짧은 손잡이, 원반형 폼멜, 휜 가드 |
| [Japanese sword mountings](https://en.wikipedia.org/wiki/Japanese_sword_mountings), [Island Blacksmith: tanto koshirae](https://islandblacksmith.ca/process/koshirae-tanto-mounts/) | 하바키·세파·쓰바·후치·메누키·가시라의 순서와 자리 |
| [Knife Anatomy 101](https://www.offgridweb.com/gear/knife-anatomy-101-infographic-terms/), [Anatomy of a fixed-blade knife](https://www.fieldandstream.com/outdoor-gear/hunting/knives/anatomy-fixed-blade-knife) | 리카소, 초일, 스웨지, 혈조, 엄지 홈, 풀탱 |
| [Kunai](https://en.wikipedia.org/wiki/Kunai) | 잎 모양 단조 날과 끈을 묶는 고리 |
| [Weapon art tips (80.lv)](https://80.lv/articles/weapon-art-tips-for-design-texturing-and-presentation) | 플레이어를 향한 면이 빛을 받게 하고, 눈에 띄는 요소는 한두 개만 둠 |

하몬, 톱니 칼등, 돌을 떼어 만든 날의 결은 자료를 찾지 못해 일반 지식으로 만들었습니다.
게임 칼에서는 실루엣과 빛나는 부분의 배치 같은 일반 원칙만 참고했습니다. 특정 게임의 모델·이름·모양은 따라 하지 않았습니다(AGENTS.md).

## 3. 만드는 방식

- `KnifeParts.ts`: 닫힌 입체를 만드는 도구(단면을 따라 간 날, 손잡이, 감은 끈, 보석, 뿔). 재질마다 한 메시로 합쳐 그리기 횟수는 칼 하나에 12번 이하입니다.
- `KnifeDesigns.ts`: 13종 설계. 칼 하나에 삼각형 5천~2만 5천 개.
- `KnifeView.ts`: 손, 쥐는 법, 동작. 긴 검용 `sword` 쥐는 법과 베기·찌르기·살펴보기 동작이 추가됐습니다. 칼은 처음 보일 때 만들어집니다.
- 디자인을 바꾸면 `node scripts/render-knife-thumbnails.mjs`로 무기 화면 그림(`public/knives`)을 다시 만듭니다.
- 한 장에 모아 보기: `tools/model-probe/knives.html` (`ids`, `cols`, `az`, `el`, `zoom`, `hands=1`, `atk`, `inspect`).

판정, 사거리, 피해, 이동 속도는 디자인과 관계없이 모두 같습니다.
