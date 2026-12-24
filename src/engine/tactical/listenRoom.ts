import {Box3,Vector3} from 'three';
import type {Obstacle} from '../collision/environment';
import type {TacticalLevel} from './levels';

/** Inner half width of the room and the thickness of its walls, in metres. */
const HALF=2.6,WALL=.3,HEIGHT=3.1,SLAB=.3;
/** 13.38 hearing drill: a closed room. Every sound comes from outside it, so the ordinary occlusion muffles each one
 * and there is nothing to see. The floor slab lies just under the ground plane, for sounds from the floor below. */
const box=(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number):Obstacle=>
  ({box:new Box3(new Vector3(x1,y1,z1),new Vector3(x2,y2,z2)),kind:'wall',color:0xb8c2bb,material:'reinforced',surfaceId:'plasteredConcrete'});
const OUT=HALF+WALL;
export const LISTEN_ROOM_OUTER=OUT;
export const LISTEN_LEVEL:TacticalLevel={id:'listen',title:'청음실',family:'청음 훈련동',description:'사방이 막힌 방 · 벽 너머 소리의 방향, 거리, 층 맞히기',
  obstacles:[box(-OUT,0,-OUT,OUT,HEIGHT,-HALF),box(-OUT,0,HALF,OUT,HEIGHT,OUT),box(-OUT,0,-HALF,-HALF,HEIGHT,HALF),box(HALF,0,-HALF,OUT,HEIGHT,HALF),
    box(-OUT,HEIGHT,-OUT,OUT,HEIGHT+SLAB,OUT),box(-OUT,-SLAB-.02,-OUT,OUT,-.02,OUT)],
  spawn:{x:0,y:0,z:0},route:[{x:0,y:0,z:0}],angles:[],bounds:[-OUT,-OUT,2*OUT,2*OUT]};
