import * as T from 'three';
import {key,pointedAt,pose,through,type Pose,type V3} from './KnifePoses';

/**
 * The two-handed swords: the owner's sketch: the hilt low in the middle, the blade standing up and leaning
 * right past the crosshair, the arms coming in from the two lower corners.
 * Cuts go through the target in wide arcs with both arms behind them; the point meets the crosshair as early as with the
 * other knives, because the hit lands on the press. Pure functions of time (seconds).
 */
export const GREATSWORD={
  /** Real two-hander proportions: blade 88 cm, handle 25 cm. */
  blade:.88,handle:.25,
  /** The left hand holds the handle this much further back than the right one. */
  spread:.118,
  contact:{slash:.0408,stab:.0736},swing:{slash:.34,stab:.46},
} as const;
export const GREATSWORD_TIP=new T.Vector3(0,0,-GREATSWORD.blade);
const pointed=(tip:V3,blade:V3,spine:V3)=>pointedAt(GREATSWORD_TIP,tip,blade,spine);

/** Middle guard: the blade passes right of the crosshair with a hand's breadth of clear view between them. */
export const GREATSWORD_REST=pose([.053,-.086,-.7],[.325,.692,-.66],[.935,-.1,.34]);
type Cut=readonly (readonly [t:number,pose:Pose])[];
const {slash:HIT,stab:THRUST_HIT}=GREATSWORD.contact;
/** One per combo step: down from the right, back up from the left, then flat across. */
const CUTS:readonly Cut[]=[
  [[HIT,pointed([0,0,-1.4],[-.26,.27,-.93],[.93,.12,-.2])],
    [.1,pose([-.02,-.185,-.64],[-.66,-.02,-.75],[.74,-.1,-.62])],[.2,pose([0,-.15,-.65],[-.4,.2,-.89],[.85,-.25,0])]],
  [[HIT,pointed([0,0,-1.4],[-.24,.2,-.95],[.9,-.3,-.2])],
    [.1,pose([-.01,-.09,-.66],[-.56,.6,-.57],[.78,.1,-.6])],[.2,pose([.03,-.09,-.68],[-.2,.72,-.66],[.95,.2,0])]],
  [[HIT,pointed([0,0,-1.4],[-.3,.22,-.93],[.9,-.2,-.3])],
    [.1,pose([-.03,-.12,-.62],[-.7,.14,-.7],[.7,-.1,-.7])],[.2,pose([.01,-.12,-.66],[-.42,.42,-.8],[.85,-.2,-.2])]],
];
/** The hilt is drawn back toward the chest, then both arms drive the point along the line of sight. */
const THRUST:Cut=[[.03,pose([.06,-.13,-.58],[.02,.34,-.94],[.95,0,.1])],[THRUST_HIT,pointed([0,0,-1.5],[-.1,.2,-.97],[.95,.1,0])],
  [.12,pointed([0,0,-1.6],[-.09,.18,-.98],[.95,.1,0])],[.27,pose([.05,-.13,-.6],[.1,.4,-.91],[.95,-.05,.15])]];

export function greatswordAttack(kind:'slash'|'stab',combo:number,t:number):Pose{
  const cut=kind==='stab'?THRUST:CUTS[((combo%3)+3)%3];
  return through([key(0,GREATSWORD_REST),...cut.map(([at,p])=>key(at,p)),key(GREATSWORD.swing[kind],GREATSWORD_REST)],t);
}

/** Inspection (the owner's sketch): the hilt goes up to the right and the blade lies across the view, its point low on the
 * left; it is turned to catch the light on one bevel, then the other, and drawn closer. The left hand lets go meanwhile. */
const DIP:Pose={p:GREATSWORD_REST.p.clone().add(new T.Vector3(.004,-.014,.008)),q:GREATSWORD_REST.q};
const ACROSS=pose([.35,.085,-.82],[-.9,-.36,-.13],[.33,-.92,.05]),FIRST=pose([.355,.09,-.81],[-.91,-.35,-.11],[.3,-.8,.42]);
const SECOND=pose([.35,.08,-.8],[-.9,-.37,-.14],[.3,-.8,-.5]),CLOSER=pose([.335,.07,-.76],[-.9,-.36,-.17],[.33,-.92,-.05]);
export interface GreatswordPose {knife:Pose;/** 0: the left hand is on the handle, 1: away below the view. */free:number}
export function greatswordInspect(p:number):GreatswordPose{
  const knife=through([key(0,GREATSWORD_REST),key(.045,DIP),key(.21,ACROSS),key(.33,FIRST),key(.4,FIRST),key(.55,SECOND),key(.62,SECOND),
    key(.75,CLOSER),key(.95,DIP),key(1,GREATSWORD_REST)],p);
  return {knife,free:T.MathUtils.smoothstep(p,.05,.15)*(1-T.MathUtils.smoothstep(p,.83,.94))};
}
