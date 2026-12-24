import type {SurfaceId} from './surfaces';
export type CourseTheme='urban'|'courtyard'|'facility'|'research';
/** Fundamentals drills (12.25): what the targets on a drill map do. */
export type FundamentalsDrillKind='preaim'|'angles'|'flick'|'micro';
export interface MapCourse {
 id:string;title:string;description:string;style:CourseTheme;landmark:string;wall:SurfaceId;floor:SurfaceId;
 palette:readonly [number,number,number];cell:number;height:number;entryYaw:number;rows:readonly string[];
 /** Present on the fundamentals maps; absent on the tactical course maps. */
 drill?:FundamentalsDrillKind;skill?:string;
 /** 12.53: the 1:1 duel arena (one bot, automatic rounds); not listed with the tactical courses. */
 duel?:true;
 /** 13.23: a hold-an-angle arena (one bot peeks at a time, automatic rounds); see training/hold/holdArena.ts. */
 hold?:true;
 /** Hold arenas whose distance changes every round: nearest and furthest start, in metres from the wall. */
 holdDepth?:readonly [number,number];
}
// Each plan is independently drawn. Rows run north to south; the builder adds the perimeter.
// # wall, * landmark base, + cover, S start, A-G/I-R target positions (H is the deck),
// lowercase a-g/i-o raised target positions,
// H deck, ^ north-rising ramp, p transfer entrance, t receiving pad.
// Course titles are original VALOPRAC names that describe each layout (12.27).
// The ids stay unchanged so saved settings, history and replays keep working.
/** Titles before 12.27. The title is part of the replay checksum state, so
 * replays recorded under rules v2-v5 are verified with the title they were
 * recorded with. Never displayed. */
export const HISTORICAL_COURSE_TITLES:Readonly<Record<string,string>>=Object.freeze({split:'스플릿',bind:'바인드',haven:'헤이븐',ascent:'어센트',icebox:'아이스박스',breeze:'브리즈',fracture:'프랙처',pearl:'펄',lotus:'로터스',sunset:'선셋',abyss:'어비스',corrode:'코로드',summit:'서밋'});
export const MAP_COURSES = [
 {id:"split",title:"발코니 골목",description:"중앙 경사로 위 발코니와 양옆 골목을 잇는 도심 구역",
  style:"urban",landmark:"antenna",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xddd6c9,0x618b83,0xc86949],cell:4.6,height:2.4,entryYaw:-5,rows:[
   '.A..##cHH..B.',
   '..+.##^##.+..',
   '##..##.##..##',
   '#....*.....##',
   '..##...###...',
   '..##.#+#...+.',
   '..+....#.##..',
   '.###.##...#..',
   '...........S.',
  ]},
 {id:"bind",title:"전이문 마당",description:"사암 작업장의 두 마당을 단방향 전이문으로 연결합니다.",
  style:"courtyard",landmark:"cistern",wall:"stone",floor:"stone",palette:[0xe7bf8c,0xa07857,0x42afad],cell:4.9,height:1.8,entryYaw:-45,rows:[
   '.A...###...B.',
   '.+.t.#*#..+..',
   '....##...##..',
   '###....C.##..',
   '..#.##...#...',
   '.p..##.###.+.',
   '.#..+....#...',
   '.###.#.#...#.',
   '........S....',
  ]},
 {id:"haven",title:"세 갈래 정원",description:"목조 회랑을 따라 서쪽 뜰, 중앙 전각, 동쪽 정원으로 갈라집니다.",
  style:"courtyard",landmark:"pagoda",wall:"plasteredConcrete",floor:"stone",palette:[0xe3d7ad,0x8b6151,0x70a989],cell:4.7,height:2,entryYaw:-55,rows:[
   '.A..#..B.#..C..',
   '.+..#..+.#...+.',
   '.#..##..##..#..',
   '.#..........#..',
   '...##.#*#.##...',
   '.#..+.....+..#.',
   '.#.###...###.#.',
   '...#.......#...',
   '.....S.........',
  ]},
 {id:"ascent",title:"아케이드 광장",description:"벽돌 아케이드 사이의 열린 광장을 장악하고 양쪽 회랑으로 진입합니다.",
  style:"urban",landmark:"campanile",wall:"brick",floor:"stone",palette:[0xf0cba7,0xa77464,0x6c96a0],cell:5.1,height:2,entryYaw:-15,rows:[
   '..A..##..B...',
   '.+.#....#.+..',
   '...#.#*.#....',
   '.#...##...##.',
   '.#.+....+..#.',
   '...#..C..#...',
   '.##......##..',
   '...#.#.#...S.',
   '.............',
  ]},
 {id:"icebox",title:"냉동 적재장",description:"냉동 화물 적재장 위의 통로와 컨테이너 사이 하단 통로를 오갑니다.",
  style:"facility",landmark:"gantry",wall:"paintedMetal",floor:"steel",palette:[0xd9e9eb,0x638195,0xe0a358],cell:4.4,height:2.65,entryYaw:55,rows:[
   '.aHH..##...B.',
   '.^##..##.+...',
   '..##..+...##.',
   '.....##...##.',
   '##.+.#*#.....',
   '##...##..cHH.',
   '..##....#^##.',
   '..##.+..#....',
   '.......S.....',
  ]},
 {id:"breeze",title:"해안 성채",description:"해안 성채의 넓은 뜰과 돌탑 사이로 긴 시야가 열립니다.",
  style:"courtyard",landmark:"windmill",wall:"stone",floor:"stone",palette:[0xe1d3a8,0x638e82,0x5db4b4],cell:6.2,height:1.8,entryYaw:-20,rows:[
   '..A......#..B..',
   '....#....#...+.',
   '.+..#.#*.#.....',
   '......##...##..',
   '.##.........#..',
   '....+...C......',
   '..#...#...##...',
   '..#.+.#.....+..',
   '............S..',
  ]},
 {id:"fracture",title:"순환 연구동",description:"끊어진 연구동을 돌아 두 방향으로 진입하는 순환 통로입니다.",
  style:"research",landmark:"reactor",wall:"rawConcrete",floor:"concrete",palette:[0xc6d1b8,0x6e8273,0xe2a452],cell:4.8,height:2.2,entryYaw:5,rows:[
   '...A.....##..',
   '.#.+.###..#.B',
   '.#...#*#..#..',
   '...###.##.+..',
   '.#....C....#.',
   '.+.##...##...',
   '...##.#..#.##',
   '.#S...#..+...',
   '.............',
  ]},
 {id:"pearl",title:"돔 회랑",description:"돔 아래 타일 광장과 굽은 골목이 긴 해저 회랑에 이어집니다.",
  style:"urban",landmark:"dome",wall:"plasteredConcrete",floor:"stone",palette:[0xb4d1cd,0x628c9b,0xc0a472],cell:4.8,height:1.9,entryYaw:-5,rows:[
   '.A...#.....B.',
   '..+#.#.###...',
   '##.#...#.+.#.',
   '...###.*...#.',
   '.#.....###...',
   '.#.##..C...#.',
   '...+##...#.#.',
   '.##....#.#...',
   '.......#..S..',
  ]},
 {id:"lotus",title:"나선 참배로",description:"돌기둥 뜰과 세 개의 정원이 나선형 참배로로 이어집니다.",
  style:"courtyard",landmark:"lotus",wall:"stone",floor:"stone",palette:[0xdcccaa,0x7b9582,0xc58486],cell:4.8,height:2.2,entryYaw:-55,rows:[
   '.A..##...bH..C.',
   '..+....##^#....',
   '.#..##....#.+..',
   '....#..*....##.',
   '.##...##.##....',
   '...#+....#..##.',
   '.#...##..+.....',
   '...#....#...#..',
   '.........S.....',
  ]},
 {id:"sunset",title:"시장 교차로",description:"상가와 차고 사이의 교차로를 지나 낮은 시장 가판대를 돌아갑니다.",
  style:"urban",landmark:"marquee",wall:"brick",floor:"rawConcrete",palette:[0xe3b79c,0xb07f74,0x5ba8a1],cell:4.6,height:2,entryYaw:-15,rows:[
   '...A...#..B..',
   '.#..+..#....#',
   '.###...#.##..',
   '....#*...+...',
   '.##....##....',
   '..+..C...#.#.',
   '.#..##.#.#.#.',
   '.#S....#.....',
   '.............',
  ]},
 {id:"abyss",title:"잔교 연구소",description:"연구 시설의 높은 잔교와 낮은 정비 통로가 나란히 뻗습니다.",
  style:"research",landmark:"beacon",wall:"composite",floor:"steel",palette:[0xbfcfd4,0x58677b,0x66c4c7],cell:4.7,height:3,entryYaw:55,rows:[
   '.A...##cH..B.',
   '..+.###HH..+.',
   '....###HH.#..',
   '.##..*#HH.#..',
   '..#..##HH....',
   '..#....^#.##.',
   '..+.#...#....',
   '.##.#.+...#..',
   '........S....',
  ]},
 {id:"corrode",title:"제련소 성문",description:"부식된 성벽의 꺾인 성문과 제련소 안마당이 맞닿아 있습니다.",
  style:"facility",landmark:"chimneys",wall:"brick",floor:"rawConcrete",palette:[0xd9b988,0x846c60,0x92a683],cell:5,height:2,entryYaw:20,rows:[
   '...A.###....B',
   '.#.+.###.##..',
   '.#.....*..+..',
   '...###.#..##.',
   '.+...#C##....',
   '..##.#....##.',
   '..#....##....',
   '.S..##..+.##.',
   '.............',
  ]},
 {id:"summit",title:"고지 관측소",description:"산악 관측소의 두 경사로가 서로 다른 고도의 전망대로 이어집니다.",
  style:"facility",landmark:"radar",wall:"stone",floor:"rawConcrete",palette:[0xd7dce0,0x69798b,0xd79257],cell:4.8,height:2.6,entryYaw:-5,rows:[
   '.aHH..*..bHH.',
   '.^##..##.^##.',
   '..#...##.....',
   '..#.+....##..',
   '....##.C..#..',
   '.##.##..+....',
   '.....#..###..',
   '.+.#....#....',
   '...#.......S.',
  ]},

 /* ---- 12.25 fundamentals maps: original layouts built around one skill each ---- */
 {id:"fd-preaim",title:"프리에임 회랑",description:"꺾인 회랑 일곱 모서리마다 적이 머리 높이로 기다립니다. 모서리를 돌기 전에 조준점을 미리 맞춰 두세요.",
  skill:"프리에임",drill:"preaim",style:"facility",landmark:"gantry",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xd3d8d6,0x4f7f86,0xd08a4e],cell:3.2,height:2.2,entryYaw:0,rows:[
   '*##########',
   '#..E......#',
   '#.#######D#',
   '#.#######.#',
   '#F###....C#',
   '#.###B#####',
   '#.###.#####',
   '#.###.A...#',
   '#..G#####.#',
   '#########.#',
   '#########S#',
  ]},
 {id:"fd-angles",title:"각 체크 정원",description:"입구에서 깊은 코너, 기둥 뒤, 상자 옆, 높은 단까지 일곱 각을 하나씩 확인합니다. 적은 짧게 어깨를 내밀며 버팁니다.",
  skill:"각 체크",drill:"angles",style:"courtyard",landmark:"beacon",wall:"stone",floor:"stone",palette:[0xe4d3b4,0x8a6e57,0x3f9e9a],cell:4.2,height:2.2,entryYaw:0,rows:[
   '.A..#..HgH..B',
   '....#..H^H...',
   '..+.......+..',
   '#...##*##...#',
   '#..C.....D..#',
   '##..##.##..##',
   '....#...#..E.',
   '.F#.......#..',
   '......S......',
  ]},
 {id:"fd-flick",title:"플릭 광장",description:"광장 한가운데에서 사방에 하나씩 나타나는 적을 큰 각도로 빠르게 끊어 칩니다. 등 뒤에서도 나타납니다.",
  skill:"플릭",drill:"flick",style:"research",landmark:"radar",wall:"paintedMetal",floor:"rawConcrete",palette:[0xd6dde2,0x5b7480,0xe0a24f],cell:3.4,height:2.2,entryYaw:0,rows:[
   'A...I.B...J',
   '...........',
   '.K..+...+..',
   '..........C',
   'D.#.....#..',
   '.....S....L',
   'E.#.....#..',
   '..........M',
   '..+.....+.F',
   '...........',
   'G.....*...N',
  ]},
 {id:"fd-micro",title:"미세조정 레인",description:"25~36미터 떨어진 세 레인에서 작게 좌우로 움직이는 머리를 미세하게 따라가 맞힙니다.",
  skill:"미세조정",drill:"micro",style:"facility",landmark:"reactor",wall:"paintedMetal",floor:"rawConcrete",palette:[0xcfd6d9,0x567781,0x4fb0a6],cell:3.6,height:2.2,entryYaw:0,rows:[
   'A.I.#.B.#.J.C',
   '....#...#....',
   '.D..#.+.#..E.',
   '....#...#....',
   '....#...#....',
   '....#...#....',
   '....#...#....',
   '.............',
   '...+.....+...',
   '*............',
   '......S......',
  ]},
 {id:"duel",title:"1:1 결투장",description:"서로 보이지 않는 엄폐 뒤에서 시작해 봇 한 명과 라운드제로 맞붙고, 교전 습관을 분석합니다.",
  duel:true,style:"facility",landmark:"beacon",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xd9d4cb,0x5d7a82,0xd9773f],cell:2.2,height:2.2,entryYaw:20,rows:[
   // Mirrored: each side starts behind its own wall; the central pillar blocks
   // the straight line, so a 1-2 m step left or right starts the fight.
   '.........',
   '...A.....',
   '.##...+..',
   '.........',
   '..+...+..',
   '....#....',
   '..+...+..',
   '.........',
   '..+...##.',
   '.....S...',
   '*........',
  ]},
 // 13.07: every contact in the first arena falls at 17.6-18.6 m. This one is half the depth: the same
 // mirrored start behind a central pillar, so fights begin at about 10 m with short, fast peeks.
 {id:"duel-close",title:"근접 결투실",description:"10m 안팎에서 맞붙는 좁은 결투장입니다. 짧은 피킹과 빠른 첫 사격을 연습합니다.",
  duel:true,style:"facility",landmark:"beacon",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xcfd6d2,0x6b6f86,0xd2b04a],cell:2.2,height:2.2,entryYaw:20,rows:[
   '.........',
   '...A.....',
   '.##...+..',
   '....#....',
   '..+...##.',
   '.....S...',
   '*........',
  ]},
 // 13.10: fights in the two arenas start at about 18 m and about 10 m. This open hall sits between them (about 14 m).
 // There is no starting wall: one central pillar hides the two starts from each other, so a round opens with
 // the choice of which side of it to peek, with two low crates for a crouched hold.
 {id:"duel-mid",title:"기둥 결투장",description:"14m 안팎에서 맞붙는 트인 결투장입니다. 가운데 기둥 하나를 두고 어느 쪽으로 피킹할지 고르는 연습을 합니다.",
  duel:true,style:"facility",landmark:"beacon",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xd6d1c4,0x5f7564,0xc8603e],cell:2.2,height:2.2,entryYaw:20,rows:[
   '.........',
   '...A.....',
   '.........',
   '..+......',
   '....#....',
   '......+..',
   '.........',
   '.....S...',
   '*........',
  ]},
 // 13.23: hold practice. Four booths side by side, each with one kind of angle: an open edge on the right, a
 // block with two sides, an open edge on the left and a doorway. The player starts in one booth a round and
 // the bot waits behind that booth's wall. The three arenas differ only in how far the player stands from it.
 {id:"hold-close",title:"근접 대기 사격장",description:"10m 안팎의 가까운 모서리와 문을 겨누고 기다리다, 나오는 봇을 먼저 쏘는 연습을 합니다.",
  hold:true,style:"facility",landmark:"beacon",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xcfd6d2,0x6b6f86,0xd2b04a],cell:2,height:2.2,entryYaw:0,rows:[
   '......#......#......#......',
   '.A....#..B...#....C.#.D....',
   '###...#..##..#...#######.##',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '..S...#......#......#......',
   '*.........................+',
  ]},
 {id:"hold-mid",title:"중거리 대기 사격장",description:"14m 안팎에서 각을 잡고 기다립니다. 조준선 높이와 모서리에서 띄우는 간격을 익힙니다.",
  hold:true,style:"facility",landmark:"beacon",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xd9d4cb,0x5d7a82,0xd9773f],cell:2,height:2.2,entryYaw:0,rows:[
   '......#......#......#......',
   '.A....#..B...#....C.#.D....',
   '###...#..##..#...#######.##',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '..S...#......#......#......',
   '*.........................+',
  ]},
 {id:"hold-long",title:"장거리 대기 사격장",description:"20m 떨어진 각을 잡고 기다립니다. 작은 머리를 첫 발로 맞히는 연습을 합니다.",
  hold:true,style:"facility",landmark:"beacon",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xd6d1c4,0x5f7564,0xc8603e],cell:2,height:2.2,entryYaw:0,rows:[
   '......#......#......#......',
   '.A....#..B...#....C.#.D....',
   '###...#..##..#...#######.##',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '......#......#......#......',
   '..S...#......#......#......',
   '*.........................+',
  ]},
 // Booths alternate between a lane on the ground and one on a deck, so head height is never the same twice in a row.
 {id:"hold-mixed",title:"실전 각 모음",description:"거리와 높이가 라운드마다 바뀝니다. 처음 보는 각에서도 머리 높이를 바로 찾는 연습을 합니다.",
  hold:true,holdDepth:[8,20],style:"facility",landmark:"beacon",wall:"plasteredConcrete",floor:"rawConcrete",palette:[0xd3d8cf,0x54707a,0xd79a3c],cell:2,height:1.1,entryYaw:0,rows:[
   '......#HHHHHH#......#......#HHHHHH#HHHHHH',
   '.A....#HHHHHH#...B..#..C...#HHHHHH#HHHHHH',
   '###...#..##..#...######.#######...#...###',
   '......#......#......#......#......#......',
   '......#......#......#......#......#......',
   '......#......#......#......#......#......',
   '......#......#......#......#......#......',
   '......#......#......#......#......#......',
   '......#......#......#......#......#......',
   '......#......#......#......#......#......',
   '......#......#......#......#......#......',
   '..S...#......#......#......#......#......',
   '*.......................................+',
  ]},
] as const satisfies readonly MapCourse[];
export const TACTICAL_COURSES=MAP_COURSES.filter(course=>!('drill' in course)&&!('duel' in course)&&!('hold' in course));
/** 12.53 duel arenas. */
export const DUEL_COURSES=MAP_COURSES.filter(course=>'duel' in course);
export const isDuelMap=(map:string)=>DUEL_COURSES.some(course=>course.id===map);
/** 13.23 hold arenas. */
export const HOLD_COURSES=MAP_COURSES.filter((course):course is Extract<typeof MAP_COURSES[number],{hold:true}>=>'hold' in course);
export const isHoldMap=(map:string)=>HOLD_COURSES.some(course=>course.id===map);
export const FUNDAMENTAL_COURSES=MAP_COURSES.filter((course):course is Extract<typeof MAP_COURSES[number],{drill:FundamentalsDrillKind}>=>'drill' in course);
export type CourseId=typeof MAP_COURSES[number]['id'];
const coursesById=new Map<string,typeof MAP_COURSES[number]>(MAP_COURSES.map(course=>[course.id,course]));
export const courseFor=(id:string)=>coursesById.get(id);
