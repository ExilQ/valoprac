import type {PeekScenario} from '../types';

/**
 * 12.54: what the training menu needs about the peek lab's zones, without
 * loading the map geometry (and with it Three.js) on first paint.
 * Kept identical to PEEK_ZONES/activeAngles in complex.ts by
 * src/tests/audit-1254.test.ts.
 */
export const PEEK_ZONE_SUMMARY:readonly {id:string;scenario:PeekScenario;name:string;angles:number}[]=[
 {id:'A',scenario:'wide',name:'와이드 피킹',angles:1},{id:'B',scenario:'shoulder',name:'숄더 피킹',angles:1},
 {id:'C',scenario:'jiggle',name:'지글 피킹',angles:1},{id:'D',scenario:'crouch',name:'앉기 피킹',angles:1},
 {id:'E',scenario:'jump',name:'점프 피킹',angles:1},{id:'F',scenario:'vertical',name:'고저차 피킹',angles:1},
 {id:'G',scenario:'slicing',name:'각쪼개기',angles:3},{id:'H',scenario:'mixed',name:'복합 피킹',angles:2},
];
/** Angles in the whole peek lab (the free route and scenarios without a zone). */
export const COMPLEX_ANGLE_COUNT=11;
/** Same lookup as zoneForScenario in complex.ts: the operator drill uses the shoulder-peek zone. */
export function activeAngleCount(scenario:PeekScenario){const zone=scenario==='operator'?'shoulder':scenario;return PEEK_ZONE_SUMMARY.find(z=>z.scenario===zone)?.angles??COMPLEX_ANGLE_COUNT;}
