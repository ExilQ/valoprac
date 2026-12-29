import {Box3,Vector3} from 'three';
import {obstacleOf,registerStaticObstacles,SceneBuilder,type Scene,type SceneObject,type SolidOptions} from '@vwe/physics';
import type {SurfaceId} from '../../config/surfaces';
import type {ArtPiece} from '../tactical/courseArchitecture';
import type {Obstacle} from './environment';

/** A solid of a map: a static VWE scene object plus what the renderer's kit draws there, which files leave out. */
export interface MapSolid extends SceneObject {kind:'cover'|'wall';color:string;surface:SurfaceId;art?:ArtPiece;}
export type MapSolidOptions=Pick<SolidOptions,'ramp'|'material'|'name'>&{surface:SurfaceId;art?:ArtPiece};
const hex=(color:number)=>`#${color.toString(16).padStart(6,'0')}`;
const scenes=new WeakMap<readonly Obstacle[],Scene>();
/** A solid as collision, ballistics and the renderer read it. */
function obstacle(solid:MapSolid):Obstacle{
  const {box:{min,max},ramp,material}=obstacleOf(solid),box=new Box3(new Vector3().copy(min),new Vector3().copy(max));
  const out:Obstacle={box,color:parseInt(solid.color.slice(1),16),kind:solid.kind,surfaceId:solid.surface};
  if(material)out.material=material;if(ramp)out.ramp=ramp;if(solid.art)out.art=solid.art;return out;
}
/**
 * VWE 11.2: every training map is a VWE scene. The code that lays a map out adds solids here, and `finish` gives the
 * obstacles the game plays on, read from that scene. The order of the solids decides equal-distance hits.
 */
export class MapBuilder {
  private readonly builder:SceneBuilder<MapSolid>;
  constructor(id:string){this.builder=new SceneBuilder<MapSolid>(id);}
  get scene():Scene{return this.builder.scene;}
  /** From corner to corner, in any order. The solid may be changed until `finish`. */
  solid(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,kind:'cover'|'wall',color:number,options:MapSolidOptions):MapSolid{
    return this.builder.solid(x1,y1,z1,x2,y2,z2,{...options,kind,color:hex(color)});
  }
  /** From a centre and size. */
  block(x:number,y:number,z:number,w:number,h:number,d:number,kind:'cover'|'wall',color:number,options:MapSolidOptions):MapSolid{
    return this.builder.block(x,y,z,w,h,d,{...options,kind,color:hex(color)});
  }
  finish():Obstacle[]{const list=this.builder.scene.objects.map(obstacle);registerStaticObstacles(list);scenes.set(list,this.scene);return list;}
}
/** The scene a list of obstacles was read from. */
export function sceneOf(obstacles:readonly Obstacle[]):Scene{const scene=scenes.get(obstacles);if(!scene)throw new Error('These obstacles do not come from a scene.');return scene;}
/** A map with more solids behind its own. The solids of the first map stay the same objects. */
export function withSolids(base:readonly Obstacle[],extra:MapBuilder):Obstacle[]{
  const list=[...base,...extra.finish()],from=sceneOf(base);registerStaticObstacles(list);scenes.set(list,{...from,objects:[...from.objects,...extra.scene.objects]});return list;
}
