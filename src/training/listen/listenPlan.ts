import {SeededRandom} from '../../engine/simulation/random';
import type {FootstepMaterial} from '../../engine/footsteps/Footsteps';
import type {GunId} from '../../engine/types';
import {LISTEN_BANDS,LISTEN_QUESTIONS,LISTEN_STAGES,LISTEN_STOREY,peopleIn,wrapDegrees,type ListenBand,type ListenFloor,type ListenKind,type ListenStage} from './listenTypes';

/** Where a sound is, in metres from the player: to the right, ahead and up of the way they face when it begins. */
export interface PlannedSound {at:number;kind:ListenKind|'gunfire';/** Person who makes it; -1 for the gunfire. */source:number;right:number;ahead:number;up:number;}
export interface PlannedPerson {kind:ListenKind;bearing:number;distance:number;band:ListenBand;floor:ListenFloor;}
export interface PlannedQuestion {stage:ListenStage;/** Quiet before the sound, in seconds. */wait:number;material:FootstepMaterial;weapon:GunId;people:PlannedPerson[];sounds:PlannedSound[];}

const RAD=Math.PI/180;
/** A run at 5.4 m/s takes a step of 1.6 m every 0.296 s (config/footsteps.ts). */
const STRIDE=1.6,CADENCE=STRIDE/5.4,STEPS=3;
/** Nobody walks closer than this to the middle of the room, so every sound stays behind its wall. */
export const ROOM_CLEARANCE=4;
/** Least angle between two people, and between the steps and the gunfire. */
export const APART=60;
const MATERIALS:readonly FootstepMaterial[]=['concrete','steel','tile','wood'];
const RELOADS:readonly GunId[]=['rifleA','rifleB','sheriff','operator'];
function shuffle<T>(rng:SeededRandom,items:readonly T[]):T[]{
  const list=[...items];for(let i=list.length-1;i>0;i--){const j=Math.floor(rng.next()*(i+1));[list[i],list[j]]=[list[j],list[i]];}return list;}
const pick=<T>(rng:SeededRandom,items:readonly T[])=>items[Math.floor(rng.next()*items.length)];
const apart=(a:number,b:number)=>Math.abs(wrapDegrees(a-b));

/** Three steps along a line within 35° of the line to the player, so the direction barely changes; the last one counts. */
function steps(rng:SeededRandom,p:PlannedPerson,source:number,start:number):PlannedSound[]{
  const up=(2-p.floor)*LISTEN_STOREY,flat=Math.sqrt(p.distance*p.distance-up*up),x=Math.sin(p.bearing*RAD)*flat,z=Math.cos(p.bearing*RAD)*flat;
  const outward=flat-STRIDE*(STEPS-1)<ROOM_CLEARANCE||rng.next()<.5?1:-1,course=(p.bearing+rng.range(-35,35))*RAD;
  return Array.from({length:STEPS},(_,i)=>{const back=(STEPS-1-i)*STRIDE*outward;
    return {at:start+i*CADENCE,kind:'step' as const,source,right:x+Math.sin(course)*back,ahead:z+Math.cos(course)*back,up};});
}
function single(p:PlannedPerson,source:number,at:number):PlannedSound{
  const up=(2-p.floor)*LISTEN_STOREY,flat=Math.sqrt(p.distance*p.distance-up*up);
  return {at,kind:p.kind,source,right:Math.sin(p.bearing*RAD)*flat,ahead:Math.cos(p.bearing*RAD)*flat,up};
}
/** Four questions of one stage. Every quarter around the player (ahead, right, behind, left) comes up once for each person. */
function block(rng:SeededRandom,stage:ListenStage):PlannedQuestion[]{
  const quarters=shuffle(rng,[0,1,2,3]),shift=1+Math.floor(rng.next()*3),bands=shuffle<ListenBand>(rng,[1,2,3,pick<ListenBand>(rng,[1,2,3])]),
    otherBands=shuffle<ListenBand>(rng,[1,2,3,pick<ListenBand>(rng,[1,2,3])]),floors=shuffle<ListenFloor>(rng,[1,2,3,pick<ListenFloor>(rng,[1,3])]),
    kinds=shuffle<ListenKind>(rng,['step','step','landing','reload']);
  const around=(quarter:number)=>wrapDegrees(quarter*90+rng.range(-45,45));
  return quarters.map((quarter,i)=>{
    const people:PlannedPerson[]=[];
    for(let n=0;n<peopleIn(stage);n++){
      const from=(quarter+n*shift)%4;let bearing=around(from);
      for(let tries=0;n&&apart(bearing,people[0].bearing)<APART;tries++)
        if(tries<16)bearing=around(from);else{people[0].bearing=wrapDegrees(quarter*90);bearing=wrapDegrees(from*90);}
      const band=(n?otherBands:bands)[i],[near,far]=LISTEN_BANDS[band];
      people.push({kind:stage===5?'step':n?pick<ListenKind>(rng,kinds.filter(k=>k!==people[0].kind)):kinds[i],bearing,distance:rng.range(near,far),band,floor:stage===3?floors[i]:2});
    }
    const sounds=people.flatMap((p,n)=>{const start=n*.45+(stage===5?.35:0);return p.kind==='step'?steps(rng,p,n,start):[single(p,n,start)];});
    if(stage===5){
      let bearing=rng.range(-180,180);while(apart(bearing,people[0].bearing)<APART)bearing=rng.range(-180,180);
      const distance=rng.range(18,32),right=Math.sin(bearing*RAD)*distance,ahead=Math.cos(bearing*RAD)*distance;
      for(let shot=0;shot<5;shot++)sounds.push({at:shot*.28,kind:'gunfire',source:-1,right,ahead,up:0});
    }
    return {stage,wait:rng.range(.8,1.8),material:pick(rng,MATERIALS),weapon:pick(rng,RELOADS),people,sounds:sounds.sort((a,b)=>a.at-b.at)};
  });
}
/** All 20 questions of a session, from its seed alone. */
export function listenPlan(seed:number,stage?:ListenStage):PlannedQuestion[]{
  const rng=new SeededRandom(seed);
  return Array.from({length:LISTEN_QUESTIONS/4},(_,i)=>block(rng,stage??LISTEN_STAGES[i])).flat();
}
