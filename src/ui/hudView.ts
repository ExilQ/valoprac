import type {HudView,Mode,Settings} from '../engine/types';
import type {Simulation} from '../engine/simulation/Simulation';

/** Which readouts the training screen draws. Time, score, ammo, health and the round score are always drawn. */
export interface HudParts {
 soundMap:boolean;steps:boolean;speed:boolean;stats:boolean;performance:boolean;hints:boolean;
 recoil:boolean;slots:boolean;physics:boolean;coaching:boolean;details:boolean;
}
export const HUD_VIEWS:Record<HudView,{label:string;note:string}>={
 focus:{label:'집중 보기',note:'시간, 점수, 탄약, 체력만 보입니다.'},
 basic:{label:'기본 보기',note:'집중 보기에 지금 하는 훈련에 필요한 정보만 더합니다. 제동 훈련이면 이동 속도, 봇이 소리를 듣는 맵이면 발소리와 지도입니다.'},
 analysis:{label:'분석 보기',note:'모든 정보와 세부 수치를 보여 줍니다. 원인을 살필 때 좋습니다.'},
 custom:{label:'직접 선택',note:'직접 선택할 정보에서 켠 항목만 보입니다.'}
};
const SPEED_DRILLS:readonly Settings['drill'][]=['tapAD','tapDA','release','wide','repeat','stopMoving','moving'];

type HudSimulation=Pick<Simulation,'practiceMap'|'settings'|'options'|'defenders'|'hearing'|'duel'|'hold'>;
/** Presentation only: reads the session, never changes it. */
export function visibleHud(settings:Settings,mode:Mode,s:HudSimulation|null):HudParts{
 const drill=s?.settings.drill??settings.drill,view=settings.hudView;
 const moving=drill==='moving',recoil=mode==='free'&&(settings.recoilAnalysis||view==='analysis'||view!=='focus'&&moving);
 if(view==='custom')return{soundMap:settings.soundMinimap,steps:settings.footstepHud,speed:settings.brakingHud,stats:settings.practiceHud,
  performance:settings.showPerformance,hints:settings.showControlHints,recoil,slots:true,physics:true,coaching:true,details:false};
 if(view==='analysis')return{soundMap:true,steps:true,speed:true,stats:true,performance:true,hints:true,recoil,slots:true,physics:true,coaching:true,details:true};
 const none:HudParts={soundMap:false,steps:false,speed:false,stats:false,performance:false,hints:false,recoil,slots:false,physics:false,coaching:false,details:false};
 if(view==='focus')return none;
 // The hold bot comes to the player, who stands still; every other bot match can be lost to a footstep.
 const listened=!!(s?.defenders||s?.hearing)&&!s.hold,speed=mode==='braking'||SPEED_DRILLS.includes(drill)||s?.practiceMap==='bunny';
 return{...none,hints:true,slots:true,coaching:true,speed,steps:listened,soundMap:listened&&!s?.duel,
  stats:mode==='free'&&s?.practiceMap==='range'&&!speed&&!s.options.exercise&&!s.options.weaponTask,
  physics:settings.movementPhysics!=='valorant'};
}
