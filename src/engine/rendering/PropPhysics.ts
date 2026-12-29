import {DynamicsWorld,type RigidBody} from '@vwe/physics';
import {Matrix4,Quaternion,Vector3,type Box3,type Mesh} from 'three';
import type {Obstacle} from '../collision/environment';
import type {Vec3} from '../types';

/**
 * VWE 11.3: loose props are rigid bodies in the physics engine, so they meet the real map: walls, crates, ramps,
 * steps and each other. Appearance only. Nothing here is read by the simulation, so hits and replays do not depend on it.
 */
const TICK=1/120,GRAVITY=9.8;
const options={gravity:GRAVITY,staticFriction:.6};
/** Seconds a body dropped `height` metres takes to land. */
const fallTime=(height:number)=>Math.sqrt(2*Math.max(0,height)/GRAVITY);

export interface CasingMesh{mesh:Mesh;body:RigidBody|null;until:number;}
/** Ejected casings share one world: they knock into each other on the ground. */
export class CasingPhysics{
  private world:DynamicsWorld|null=null;private obstacles:readonly Obstacle[]|null=null;private lag=0;private live=new Set<CasingMesh>();
  /** Throws `casing` from where its mesh is. `length` and `radius` are those of the shape it is drawn with. */
  throw(obstacles:readonly Obstacle[],casing:CasingMesh,velocity:Vec3,length:number,radius:number){
    if(!this.world){this.world=new DynamicsWorld(obstacles,options);this.obstacles=obstacles;}
    else if(obstacles!==this.obstacles){this.world.setObstacles(obstacles);this.obstacles=obstacles;}
    this.remove(casing);const q=casing.mesh.quaternion,spin=turned.set(14,2,9).applyQuaternion(q);
    casing.body=this.world.createBody({shape:{type:'capsule',radius,halfHeight:length/2-radius},position:casing.mesh.position,rotation:q,velocity,angularVelocity:spin,
      mass:.01,friction:.5,restitution:.38,angularDamping:.6});
    this.live.add(casing);
  }
  remove(casing:CasingMesh){if(casing.body)this.world?.remove(casing.body);casing.body=null;this.live.delete(casing);}
  clear(){for(const casing of [...this.live])this.remove(casing);this.lag=0;}
  /** Moves every casing by `elapsed` seconds and places its mesh between the last two ticks. */
  update(elapsed:number){
    const world=this.world;if(!world||!this.live.size||elapsed<=0)return;
    this.lag+=elapsed;while(this.lag>=TICK){world.step(TICK);this.lag-=TICK;}
    for(const {mesh,body} of this.live)body!.interpolated(this.lag/TICK,mesh.position,mesh.quaternion);
  }
}

export const DROP_SECONDS=1.15;
const turned=new Vector3(),at=new Vector3(),turn=new Quaternion(),size=new Vector3(),centre=new Vector3(),half=new Vector3();
/**
 * A gun let go at `held`: where it is only depends on its age, so a replay shows the same fall whether it plays, pauses
 * or jumps. Each gun has a world of its own for that reason.
 */
export class DroppedGun{
  private readonly world:DynamicsWorld;private readonly body:RigidBody;private readonly offset=new Matrix4();private ticks=0;
  constructor(readonly obstacles:readonly Obstacle[],readonly diedAt:number,held:Matrix4,bounds:Box3,seed:number){
    held.decompose(at,turn,size);bounds.getCenter(centre);bounds.getSize(half).multiply(size).multiplyScalar(.5);
    this.offset.makeScale(size.x,size.y,size.z).setPosition(-centre.x*size.x,-centre.y*size.y,-centre.z*size.z);
    centre.multiply(size).applyQuaternion(turn).add(at);
    this.world=new DynamicsWorld(obstacles,options);
    // A quarter turn about the barrel on the way down puts it on its side, to the left or the right.
    const roll=(seed%2?1:-1)*Math.PI/2/Math.max(.25,fallTime(centre.y-this.ground(centre)-half.x));
    turned.set(0,0,1).applyQuaternion(turn);
    this.body=this.world.createBody({shape:{type:'box',half:{x:Math.max(half.x,.012),y:Math.max(half.y,.012),z:Math.max(half.z,.012)}},position:centre,rotation:turn,
      velocity:{x:turned.x*.35,y:0,z:turned.z*.35},angularVelocity:{x:turned.x*roll,y:turned.y*roll+(seed%3-1)*.6,z:turned.z*roll},mass:3,friction:.55,restitution:.12,angularDamping:.2});
  }
  /** Top of what lies straight below `p`. */
  private ground(p:Vec3){let top=0;for(const o of this.obstacles){const {min,max}=o.box;if(p.x>min.x&&p.x<max.x&&p.z>min.z&&p.z<max.z&&max.y<p.y)top=Math.max(top,max.y);}return top;}
  /** Whether `age` is still ahead; a jump back in a replay needs a new gun. */
  reaches(age:number){return age>=(this.ticks-1)*TICK;}
  pose(age:number,out:Matrix4){
    const wanted=Math.ceil(age/TICK);while(this.ticks<wanted){this.world.step(TICK);this.ticks++;}
    this.body.interpolated(this.ticks?Math.min(1,Math.max(0,1-(this.ticks-age/TICK))):1,at,turn);
    return out.compose(at,turn,size.set(1,1,1)).multiply(this.offset);
  }
}
/** Guns lying about, one per bot. */
export class DroppedGuns{
  private readonly guns=new Map<number,DroppedGun>();
  pose(id:number,obstacles:readonly Obstacle[],diedAt:number,age:number,held:Matrix4,bounds:Box3,out:Matrix4){
    let gun=this.guns.get(id);
    if(!gun||gun.diedAt!==diedAt||gun.obstacles!==obstacles||!gun.reaches(age))this.guns.set(id,gun=new DroppedGun(obstacles,diedAt,held,bounds,id));
    return gun.pose(age,out);
  }
  clear(){this.guns.clear();}
}
