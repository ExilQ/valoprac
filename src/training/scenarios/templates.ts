import {LEVELS} from '../../engine/tactical/levels';
import {COMPLEX_LEVEL,PEEK_ZONES} from '../../engine/tactical/complex';
import type {MotionPoint} from './recordedMotion';
import type {Vec3} from '../../engine/types';
import type {ScenarioBot,ScenarioDefinition,ScenarioRoute,ScenarioRouteId} from './types';
const p=(x:number,z:number,y=0):Vec3=>({x,y,z});
const clone=<T,>(v:T):T=>structuredClone(v);
function bot(id:string,position:Vec3,weapon:ScenarioBot['weapon'],alternatives?:Vec3[]):ScenarioBot{return{id,position:clone(position),weapon,movement:'hold',alternatives:clone(alternatives??[])};}
const g=PEEK_ZONES.find(z=>z.id==='G')!;
const h=PEEK_ZONES.find(z=>z.id==='H')!,b=PEEK_ZONES.find(z=>z.id==='B')!,f=PEEK_ZONES.find(z=>z.id==='F')!;
function researchRoute(id: ScenarioRouteId, bay: string, title: string, objective: string): ScenarioRoute {
 const zone=PEEK_ZONES.find(item=>item.id===bay)!;
 const defender=COMPLEX_LEVEL.angles.find(angle=>angle.id===zone.angles[0])!;
 return {
  id, title, objective, description: `전술 피킹 연구실 ${bay} 구역`, template:'complex',
  route:clone(zone.route), spawn:clone(zone.entry), yaw:zone.entry.z<0?0:Math.PI,
  primaryBots:[bot(defender.id,defender.position,defender.weapon??'operator',defender.alternatives)],
  difficulty:'고급', recommended:'rifleA', verticalMeters:zone.vertical, sectorCount:1,
 };
}
/** Clear the first room's floor-level angle, return to the corridor, then climb the ramp at x. */
function levelRoute(id:ScenarioRouteId,map:'mid'|'multi',title:string,description:string,objective:string,
 angles:[number,number],x:number,height:number,difficulty:ScenarioRoute['difficulty']):ScenarioRoute{
 const level=LEVELS[map],first=level.angles[angles[0]],second=level.angles[angles[1]];
 return {
  id,title,description,objective,template:map,
  route:[clone(level.spawn),p(-2,5),p(0,5),p(0,-4),p(0,5),p(x-2,5),p(x,5),p(x,.5),p(x,-6,height),p(x,-7,height)],
  spawn:clone(level.spawn),yaw:0,
  primaryBots:[first,second].map(a=>bot(a.id,a.position,a.weapon??'rifleA',a.alternatives)),
  difficulty,recommended:'rifleA',verticalMeters:height,sectorCount:2,
 };
}
export const SCENARIO_ROUTES:readonly ScenarioRoute[]=[
 {id:'long-lane',title:'깊은 회랑',description:'원본 장거리 회랑의 첫 진입로',objective:'엄폐에서 머리 높이를 유지하며 깊은 오퍼레이터 각을 확인하세요.',template:'long',route:[clone(LEVELS.long.spawn),p(-2,5),p(0,5),p(0,-5)],spawn:clone(LEVELS.long.spawn),yaw:0,primaryBots:[bot('long-1',LEVELS.long.angles[0].position,'operator',LEVELS.long.angles[0].alternatives)],difficulty:'보통',recommended:'rifleA',verticalMeters:0,sectorCount:1},
 {id:'close-corner',title:'좁은 코너 진입',description:'원본 차고의 근접 문틀과 퇴로',objective:'넓게 노출되기 전에 가까운 모서리를 먼저 정리하세요.',template:'garage',route:[clone(LEVELS.garage.spawn),p(-2,5),p(0,5),p(0,-2)],spawn:clone(LEVELS.garage.spawn),yaw:0,primaryBots:[bot('garage-1',LEVELS.garage.angles[0].position,'sheriff',LEVELS.garage.angles[0].alternatives)],difficulty:'입문',recommended:'sheriff',verticalMeters:0,sectorCount:1},
 {id:'off-angle',title:'엄폐 옆 오프앵글',description:'원본 거점의 예상선 밖 수비 위치',objective:'정면만 조준하지 말고 엄폐 옆 수비 위치까지 각을 나눠 확인하세요.',template:'site',route:[clone(LEVELS.site.spawn),p(-2,5),p(0,5),p(0,-2)],spawn:clone(LEVELS.site.spawn),yaw:0,primaryBots:[bot('site-1',p(2.5,-10),'rifleB',[p(2.34,-10.16),p(2.66,-9.84)])],difficulty:'보통',recommended:'rifleA',verticalMeters:0,sectorCount:1},
 {id:'vertical',title:'계단 위 수비각',description:'원본 타워의 실제 계단과 상단 착지면',objective:'계단을 오르며 지역 바닥에 맞춘 머리 높이를 다시 잡으세요.',template:'tower',route:[clone(LEVELS.tower.spawn),p(-2,5),p(0,5),p(0,.5),p(0,-6,1.2),p(0,-8,1.2)],spawn:clone(LEVELS.tower.spawn),yaw:0,primaryBots:[bot('tower-1',LEVELS.tower.angles[0].position,'operator',LEVELS.tower.angles[0].alternatives)],difficulty:'고급',recommended:'operator',verticalMeters:1.2,sectorCount:1},
 {id:'sequential',title:'세 개의 분리 사선',description:'피킹 연구실 G 구역의 연결된 각쪼개기 경로',objective:'문틀을 이용해 세 수비수를 한 각씩 드러내세요.',template:'complex',route:clone(g.route),spawn:clone(g.entry),yaw:Math.PI,primaryBots:COMPLEX_LEVEL.angles.filter(a=>g.angles.includes(a.id)).map(a=>bot(a.id,a.position,a.weapon??'rifleA',a.alternatives)),difficulty:'고급',recommended:'rifleA',verticalMeters:0,sectorCount:3},
 // 13.13 (C52): both objectives now teach what wins in play: a stop at the jamb edge (B) and a stop where the
 // sniper first shows, before the ramp (F); the old bait-and-repeek and climb-first advice lost most runs.
 researchRoute('sniper-jamb','B','저격수 문틀 피킹','문틀 끝까지만 나가 멈추고, 몸이 조금만 보일 때 저격수를 먼저 맞히세요. 문틀을 지나 뛰어나가거나 몸을 흔들어 미끼를 던지면 저격수가 먼저 쏩니다.'),
 researchRoute('ramp-approach','F','경사로 상단 진입','문 안에서 기둥 앞을 지나는 순간 2.4m 상단의 저격수가 보입니다. 그 자리에서 멈춰 조준을 올려 처치한 뒤 경사로를 오르세요. 경사로까지 뛰어가면 저격수가 먼저 쏩니다.'),
 // 13.06 (C9): the vertical crossing and split-level site had no route. Each pairs a floor-level
 // defender with a raised one, cleared one at a time from separate rooms.
 levelRoute('split-level','mid','하단 뒤 상단 경사로','원본 수직 중앙 교차로의 하단 방과 경사로 상단',
  '하단 수비각을 먼저 정리한 뒤 경사로를 오르며 조준을 2.4m 상단 높이로 올리세요.',[0,1],10,2.4,'고급'),
 levelRoute('tiered-rooms','multi','높이가 다른 두 방','원본 복층 거점의 하단 방과 1.2m 상단 방',
  '바닥 높이 수비각 뒤 1.2m 상단 수비각으로 넘어갈 때 머리 높이를 다시 맞추세요.',[0,2],22,1.2,'보통'),
 // 13.13 (C42): two more research-lab bays. Bay D's pier is 1.35 m tall, so a standing player is seen from the
 // doorway while a crouched one stays hidden to the pier's end; bay H's floor and raised defenders cover the same
 // ground, so it is the first route played under the crossfire rule.
 researchRoute('crouch-cover','D','낮은 엄폐 앉기 피킹','문간부터 앉아서 1.35m 낮은 벽을 따라가고, 벽 끝에서 머리만 드러내 수비각을 확인하세요.'),
 {...researchRoute('crossfire-bay','H','바닥과 상단의 교차 사선','바닥 수비각과 1.2m 상단 수비각이 같은 구역을 지키므로, 한쪽을 상대하는 동안 다른 쪽 사선에서 벗어나세요.'),
  primaryBots:COMPLEX_LEVEL.angles.filter(a=>PEEK_ZONES.find(z=>z.id==='H')!.angles.includes(a.id)).map(a=>bot(a.id,a.position,a.weapon??'rifleA',a.alternatives)),
  sectorCount:2,verticalMeters:1.2,exposurePolicy:'crossfire'},
 // 13.13 (C43): bay E's 1.95 m box shades a lane from its operator: standing there the player is hidden, at the top of
 // a jump (eye 2.8 m) they see it over the box. The route enters the lane through the door, ends behind the box, and only
 // then swings out past it.
 {...researchRoute('jump-scout','E','상자 뒤 점프 정찰','상자 뒤 통로에서 점프로 저격수 위치를 먼저 확인하고, 착지한 뒤 상자 옆으로 나가 교전하세요.'),
  route:(()=>{const e=PEEK_ZONES.find(z=>z.id==='E')!.entry,x=e.x+9.5;return[clone(e),p(x-6,6.5),p(x-6,9.5),p(x-2,11.5),p(x-2,21),p(x-.5,22.4),p(x+2.2,22.4)];})()},
  // 13.13 (C49): bay A's rifle holds the front door and sees 80 degrees either side, so its back is open to the rear
 // door. The route starts in the rear corridor beside that door, out of the defender's line, walks in and ends three
 // metres behind it. Footsteps carry: a run is heard and the defender turns; a walk reaches its back unseen.
 {...researchRoute('rear-flank','A','뒷문 무음 우회','뒷문 복도에서 걸어서 들어가 정문을 지키는 수비수의 등 뒤를 잡으세요. 뛰면 발소리를 듣고 돌아섭니다.'),
  description:'전술 피킹 연구실 A 구역 뒷문',
  ...(()=>{const x=PEEK_ZONES.find(z=>z.id==='A')!.center.x,spawn=p(x-2,-42.5);
   return{spawn,yaw:Math.PI,watch:clone(PEEK_ZONES.find(z=>z.id==='A')!.entry),route:[clone(spawn),p(x+7,-41.5),p(x+7,-36),p(x+5.5,-33.5)]};})()},
 // 13.13 (C50): bay C's 2.2 m box, 6-9 m short of its Sheriff, shades a 1.5 m lane behind it. From the door the
 // player has to cross about 4.5 m of open floor to reach that lane: run across it and the Sheriff gets one shot,
 // walk and it gets two or three. From the lane a stopped peek past the box meets it at under 10 m.
  {...researchRoute('crate-dash','C','전방 상자 돌파','문 안쪽의 열린 구간을 뛰어서 건너 보안관 앞 2.2m 상자 뒤에 붙고, 멈춘 채 상자 옆으로 나가 교전하세요. 걸어서 건너면 먼저 맞습니다.'),
  route:(()=>{const e=PEEK_ZONES.find(z=>z.id==='C')!.entry,x=e.x+9.5;return[clone(e),p(x-6,-6.5),p(x-6,-9.5),p(x+1.4,-9.5),p(x+2.1,-13.4),p(x+4.2,-13.4)];})()},
 // 13.13 (C51): bay G's three rifles hold the front apertures with their backs to the rear aisle. The route walks in
 // through the rear door and clears the cells one at a time from inside each cell, where the dividers hide it from the
 // other cells. Every shot is heard: the other rifles turn to the aisle for about two seconds, then back to the front. Moving on at once walks into a turned rifle; waiting
 // out the turn finds the next back again.
  {...researchRoute('cell-sweep','G','후방 통로 세 칸 소탕','뒷문으로 걸어 들어가 등진 세 수비수를 한 칸씩 처치하세요. 총소리를 들은 수비수는 2초쯤 뒤를 돌아보니, 쏜 뒤에는 멈춰서 기다렸다가 다음 칸으로 가세요.'),description:'전술 피킹 연구실 G 구역 뒷문',
  primaryBots:COMPLEX_LEVEL.angles.filter(a=>g.angles.includes(a.id)).map(a=>bot(a.id,a.position,a.weapon??'rifleA',a.alternatives)),sectorCount:3,exposurePolicy:'crossfire',
  spawn:p(g.exit.x-5,42),yaw:0,watch:clone(g.entry),route:[p(g.exit.x-5,42),p(g.exit.x,41),
   ...[8,0,-8].flatMap(u=>[p(g.center.x+u-.5,35.5),p(g.center.x+u+.5,32.5)])]},
  // 13.13 (C53): bay H's rear ramp climbs to the 1.2 m platform behind both defenders, which hold the front door. From
 // its top both are in view with nothing between them: a shot turns the other to the player, and it fires about a
 // second later. Unlike bay G (C51) there is no divider to wait behind, so the second kill has to follow at once.
  {...researchRoute('high-rear','H','뒷경사로 연속 처치','뒷문으로 걸어 들어가 경사로를 올라 1.2m 상단에서 등진 두 수비수를 연달아 처치하세요. 총성을 들은 수비수는 1초쯤 뒤 돌아서 쏘니, 첫 처치 뒤 바로 다음 수비수로 조준을 옮기세요.'),
  description:'전술 피킹 연구실 H 구역 뒷문',
  primaryBots:COMPLEX_LEVEL.angles.filter(a=>h.angles.includes(a.id)).map(a=>bot(a.id,a.position,a.weapon??'rifleA',a.alternatives)),sectorCount:2,verticalMeters:1.2,exposurePolicy:'crossfire',
  spawn:p(h.exit.x-5,42.5),yaw:0,watch:clone(h.entry),route:[p(h.exit.x-5,42.5),p(h.exit.x,42,.17),p(h.exit.x,36,1.2),p(h.exit.x-1,33,1.2)]},
  // 13.13 (C55): bay B's Operator holds the front door 4 m inside the rear door. A stab in the back deals 75 x 2 = 150
  // and ends him; a slash deals 100 in the back, so it takes two. From his side he sees the player and can fire first.
  {...researchRoute('knife-rear','B','저격수 등 뒤 칼 처치','뒷문으로 걸어 들어가 오퍼레이터 저격수의 등 바로 뒤에 붙어 칼로 찌르세요(보조 사격). 등 뒤에서 찌르면 한 번에 쓰러지고, 베기는 두 번 맞혀야 합니다. 옆으로 돌아 들어가면 저격수 눈에 띄어 먼저 맞을 수 있고, 뛰면 발소리를 듣고 돌아섭니다.'),
  description:'전술 피킹 연구실 B 구역 뒷문',recommended:'knife',difficulty:'보통',
  spawn:p(b.exit.x-5,-42.5),yaw:Math.PI,watch:clone(b.entry),route:[p(b.exit.x-5,-42.5),p(b.exit.x,-42),p(b.exit.x,-37),p(b.exit.x-2.6,-35.3)]},
  // 13.13 (C57): bay F's Operator holds the front door from its 2.4 m platform, back to the rear ramp. From the foot of
 // the ramp, 14 m below and behind him, his head sits 10 degrees up and in plain view. A Sheriff head shot ends him
 // at once; a body shot turns him. A run is heard and he fires about two seconds later; running up the ramp dies.
  {...researchRoute('ramp-rear','F','뒷경사로 보안관 기습','뒷문 복도를 걸어 경사로 아래에 멈추고, 2.4m 상단에서 정문을 지키는 저격수의 머리를 보안관 한 발로 맞히세요. 몸통을 맞히면 돌아서서 쏘고, 뛰면 발소리를 듣고 2초 안에 돌아섭니다.'),
  description:'전술 피킹 연구실 F 구역 뒷경사로',recommended:'sheriff',difficulty:'보통',verticalMeters:2.4,
  spawn:p(f.exit.x-5,42.5),yaw:0,watch:clone(f.entry),route:[p(f.exit.x-5,42.5),p(f.exit.x-2.5,43.6),p(f.exit.x,43.6)]},
];
export function scenarioRoute(id:ScenarioRouteId){const route=SCENARIO_ROUTES.find(r=>r.id===id);if(!route)throw new Error('지원하지 않는 전술 경로입니다.');return route;}
export function createScenario(routeId:ScenarioRouteId):ScenarioDefinition{
 const route=scenarioRoute(routeId);
 return{schema:1,id:`route-${routeId}`,title:route.title,template:route.template,routeId,seed:1947,player:{position:clone(route.spawn),yaw:route.yaw,pitch:0,weapon:route.recommended},bots:clone(route.primaryBots),rules:{difficulty:route.difficulty==='입문'?'beginner':route.difficulty==='고급'?'advanced':'normal',combatMode:'gunfight',duration:null,exposureLimit:3,randomSpawns:false,infiniteReserve:true,autoReload:true,exposurePolicy:route.exposurePolicy??'sequential'}};
}

export function createHeadlineScenario():ScenarioDefinition {
 const scenario=createScenario('close-corner');
 scenario.id='close-corner-headline';
 scenario.title='헤드라인·앉기 교전';
 scenario.player.weapon='rifleA';
 scenario.bots[0].weapon='rifleB';
 scenario.rules.difficulty='normal';
 scenario.rules.defenderPolicy={style:'crouch-counter'};
 return scenario;
}

/** An authored sample so the route can be tried before any local replay exists. */
export function createMotionScenario():ScenarioDefinition {
 const scenario=createScenario('close-corner');
 scenario.id='garage-motion-rehearsal';
 scenario.title='이동 재현 · 차고 문틀';
 scenario.player.weapon='rifleA';
 scenario.bots[0].weapon='rifleB';
 scenario.rules.startOnEntry=true;
 scenario.bots[0].motion={source:'authored',turns:0,mirror:false,points:Array.from({length:31},(_,index):MotionPoint=>{
  const t=index/10;
  // Move into the door's sight line, hold a low stance, then step out.
  const x=t<.8?-Math.round(75*t/.8):t<1.9?-75:Math.round(-75+105*(t-1.9)/1.1);
  const crouch=Math.round(100*Math.max(0,Math.min(1,(t-.65)/.2,(2.15-t)/.2)));
  return [x||0,0,0,crouch];
 })};
 return scenario;
}
