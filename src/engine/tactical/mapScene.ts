import type {Scene,SceneObject,SceneZone,Triple} from '@vwe/physics';
import {MAP_COURSES} from '../../config/mapCourses';
import {LEVEL_IDS} from '../../config/tactical';
import type {PracticeMap} from '../types';
import {sceneOf} from '../collision/mapBuilder';
import {levelFor} from './levels';
import {obstaclesFor} from './map';

/** Maps the engine mode can open. The hearing room is left out: it is a closed box around the player. */
export const SCENE_MAPS=['range','tactical',...LEVEL_IDS,'complex','bunny','wallbang',...MAP_COURSES.map(c=>c.id)] as const satisfies readonly PracticeMap[];
export type SceneMap=(typeof SCENE_MAPS)[number];
/** Titles of the two maps that have no level of their own. */
const TITLES:Partial<Record<SceneMap,string>>={range:'기본 사격장',tactical:'기존 코너 피킹'};
export const mapTitle=(id:SceneMap)=>levelFor(id)?.title??TITLES[id]??id;
/** Half width and height of the player at a doorway that carries to another place. */
const DOOR=.86,DOOR_HEIGHT=1.2;
/**
 * VWE 11.2: a training map as a complete engine-mode scene. It holds the very solids the training runs on, the start,
 * the doorway between places as a teleport zone, and a target where each bot stands. What only the training knows
 * (rounds, bots, scoring) is not part of a scene.
 */
export function mapScene(id:SceneMap,name=mapTitle(id)):Scene{
  const level=levelFor(id),{objects,...rest}=sceneOf(obstaclesFor(id)),spawn=level?.spawn??(id==='tactical'?{x:-7,y:0,z:13}:{x:0,y:0,z:5});
  const solids=objects.map(o=>{const {art:_art,...solid}=o as SceneObject&{art?:unknown};void _art;return solid;});
  const targets=(level?.angles??[]).map(({position:{x,y,z}},i):SceneObject=>
    ({id:`target-${i+1}`,type:'box',motion:'dynamic',position:[x,y+.9,z],size:[.55,1.8,.3],color:'#d2694e',target:true}));
  const t=level?.transfer,at=(p:{x:number;y:number;z:number}):Triple=>[p.x,p.y,p.z];
  const zones:SceneZone[]=t?[{id:'door-1',type:'teleport',position:[t.entry.x,t.entry.y+DOOR_HEIGHT/2,t.entry.z],size:[DOOR*2,DOOR_HEIGHT,DOOR*2],target:at(t.exit)}]:[];
  return{...rest,name:name.slice(0,60),spawn:{position:at(spawn),yaw:level?.entryYaw??0},objects:[...solids,...targets],zones};
}
