import {Vec3} from '../math/vec3';
import {surfaceHeight,type Obstacle} from '../world/obstacle';
import {CURRENT_SIMULATION_RULES,usesContactRules,type SimulationRulesId} from '../rules';
import {staticBroadphaseFor} from '../world/broadphase';

const EPS=1e-8;
/** Up to this many obstacles every check looks at all of them. */
const LINEAR_LIMIT=8;
export interface GroundContact {
 height:number;normal:Vec3;obstacle:Obstacle|null;walkable:boolean;
}
export interface HorizontalCollisionOptions {
 radius:number;bodyHeight:number;grounded:boolean;stepHeight:number;maxSlopeCos:number;minLandingWidth?:number;
}
/** A shared deterministic contact solver for the original static tactical geometry.
 * Collision never depends on the selected movement acceleration model or rendering.
 * The player footprint retains the existing axis-aligned radius convention. */
export class CollisionController {
 private contact:GroundContact={height:0,normal:new Vec3(0,1,0),obstacle:null,walkable:true};
 private normal=new Vec3();
 private rules:SimulationRulesId=CURRENT_SIMULATION_RULES;
 private candidates:number[]=[];
 // Checks that run inside a loop over `candidates` keep their own lists.
 private clearList:number[]=[];private stepList:number[]=[];private bridgeList:number[]=[];
 private sample=new Vec3();
 setSimulationRules(rules:SimulationRulesId){this.rules=rules;}
 /** Writes candidate indices in authored order to out[0..n) and returns n. The
  * list only grows, so steady-state queries allocate nothing. */
 private nearby(minX:number,minY:number,minZ:number,maxX:number,maxY:number,maxZ:number,out:number[]=this.candidates):number{
  const broadphase=this.obstacles.length>LINEAR_LIMIT?staticBroadphaseFor(this.obstacles):null;let n=this.obstacles.length;
  if(broadphase)n=broadphase.queryAabbInto(minX,minY,minZ,maxX,maxY,maxZ,out);else for(let i=0;i<n;i++)out[i]=i;
  for(let i=0;i<this.movers.length;i++)out[n++]=this.obstacles.length+i;
  return n;
 }
 /** Obstacles that move between ticks: platforms, doors, crates near the body.
  * They are never indexed; every check looks at all of them, so keep the list short. */
 movers:readonly Obstacle[]=[];
 private at(i:number):Obstacle{return i<this.obstacles.length?this.obstacles[i]:this.movers[i-this.obstacles.length];}
 /** Obstacles over or under the square footprint whose underside is below `below`.
  * There is no lower bound: a ramp may be authored with its top outside its box. */
 private column(position:Vec3,radius:number,below:number,out:number[]):number{
  return this.nearby(position.x-radius,-Infinity,position.z-radius,position.x+radius,below,position.z+radius,out);
 }
 // Sweep scratch: [enter, leave, nx, nz, dx, dz]. Float64 storage rather than
 // merged locals or a returned object, so a sweep allocates nothing.
 private sweep=new Float64Array(6);
 // Airborne clip scratch: [enter, leave, hx, hy, hz, valid, dx, dy, dz, px, py, pz, offset].
 private air=new Float64Array(13);
 constructor(public obstacles:readonly Obstacle[]){}
 /** The exact outward normal of a ramp's authored top plane. */
 surfaceNormal(obstacle:Obstacle,out:Vec3=this.normal):Vec3{
  if(!obstacle.ramp)return out.set(0,1,0);
  const r=obstacle.ramp,span=obstacle.box.max[r.axis]-obstacle.box.min[r.axis];
  const slope=span>EPS?(r.high-r.low)*r.ascending/span:0;
  return out.set(r.axis==='x'?-slope:0,1,r.axis==='z'?-slope:0).normalize();
 }
 /** Returns a reused contact object unless an output object is supplied. A steep
  * physical surface is returned with walkable=false: callers must still stop at
  * its solid surface without treating it as a valid grounded landing. */
 support(position:Vec3,maxY:number,maxSlopeCos=Math.SQRT1_2,out:GroundContact=this.contact):GroundContact{
  out.height=0;out.normal.set(0,1,0);out.obstacle=null;out.walkable=true;
  const slopeLimit=Math.min(1,Math.max(0,maxSlopeCos));
  // The authored-order broadphase only restricts the X/Z footprint.
  // Exact ramp planes, height tolerances and tie ordering stay in the narrow phase.
  const count=this.nearby(position.x-EPS,-Infinity,position.z-EPS,position.x+EPS,Infinity,position.z+EPS),indices=this.candidates;
  for(let k=0;k<count;k++){
   const obstacle=this.at(indices[k]),b=obstacle.box;
   if(position.x<b.min.x-EPS||position.x>b.max.x+EPS||position.z<b.min.z-EPS||position.z>b.max.z+EPS)continue;
   const height=surfaceHeight(obstacle,position.x,position.z);
   if(height>maxY+EPS||height<=out.height+EPS)continue;
   out.height=height;out.obstacle=obstacle;this.surfaceNormal(obstacle,out.normal);out.walkable=out.normal.y+EPS>=slopeLimit;
  }
  return out;
 }
 canStand(position:Vec3,crouchHeight:number,standingHeight:number,radius:number):boolean{
  const list=this.clearList,count=this.column(position,radius,position.y+standingHeight,list);
  for(let k=0;k<count;k++){const b=this.at(list[k]).box;
   if(position.x+radius<=b.min.x||position.x-radius>=b.max.x||position.z+radius<=b.min.z||position.z-radius>=b.max.z)continue;
   if(position.y+crouchHeight<=b.min.y+EPS&&position.y+standingHeight>b.min.y+EPS)return false;
  }
  return true;
 }
 private clearAtHeight(position:Vec3,footHeight:number,bodyHeight:number,radius:number,maxSlopeCos=Math.SQRT1_2):boolean{
  const list=this.clearList,count=this.column(position,radius,footHeight+bodyHeight,list);
  for(let k=0;k<count;k++){const obstacle=this.at(list[k]),b=obstacle.box;
   if(position.x+radius<=b.min.x||position.x-radius>=b.max.x||position.z+radius<=b.min.z||position.z-radius>=b.max.z)continue;
   const r=obstacle.ramp,steep=this.rules!=='legacy-v2'&&r&&this.surfaceNormal(obstacle).y+EPS<maxSlopeCos;
   // The occupied volume must agree with the airborne sweep. A steep wedge's
   // high edge can enter the footprint even when its centre plane is below it.
   const top=r?surfaceHeight(obstacle,position.x+(steep&&r.axis==='x'?r.ascending*radius:0),position.z+(steep&&r.axis==='z'?r.ascending*radius:0)):b.max.y;
   if(footHeight>=top-EPS||footHeight+bodyHeight<=b.min.y+EPS)continue;
   return false;
  }
  return true;
 }
 /** Practice restores use the same ramp-aware occupied volume as normal
  * traversal, rather than accepting an arbitrary saved coordinate. */
 canOccupy(position:Vec3,bodyHeight:number,radius:number,maxSlopeCos=Math.SQRT1_2):boolean{
  return Number.isFinite(position.x)&&Number.isFinite(position.y)&&Number.isFinite(position.z)&&Number.isFinite(bodyHeight)&&Number.isFinite(radius)&&Number.isFinite(maxSlopeCos)&&bodyHeight>0&&radius>0&&this.clearAtHeight(position,position.y,bodyHeight,radius,maxSlopeCos);
 }
 private stepClear(position:Vec3,top:number,o:HorizontalCollisionOptions):boolean{
  // Adjacent ramp/platform volumes can overlap the footprint. Test headroom
  // above their combined reachable step, rather than treating the higher
  // landing as a wall inside the ramp's bounding box.
  let height=top;
  const list=this.stepList,count=this.column(position,o.radius,Infinity,list);
  for(let k=0;k<count;k++){const obstacle=this.at(list[k]),b=obstacle.box;
   if(position.x+o.radius<=b.min.x||position.x-o.radius>=b.max.x||position.z+o.radius<=b.min.z||position.z-o.radius>=b.max.z)continue;
   const candidate=obstacle.ramp?surfaceHeight(obstacle,position.x,position.z):b.max.y;
   if(candidate>height&&candidate<=position.y+o.stepHeight+EPS&&(!obstacle.ramp||this.surfaceNormal(obstacle).y+EPS>=o.maxSlopeCos))height=candidate;
  }
  return this.clearAtHeight(position,height,o.bodyHeight,o.radius,o.maxSlopeCos);
 }
 /** Mutates collision-resolved displacement and velocity, retaining wall tangents.
  * Historical rules keep independent axis sweeps; current rules sweep the entire
  * square path and update support between accepted stair rises. */
 moveHorizontal(position:Vec3,velocity:Vec3,dt:number,options:HorizontalCollisionOptions):number{
  return this.rules==='legacy-v2'?this.moveHorizontalLegacy(position,velocity,dt,options):this.moveHorizontalSwept(position,velocity,dt,options);
 }
 private moveHorizontalLegacy(position:Vec3,velocity:Vec3,dt:number,options:HorizontalCollisionOptions):number{
  if(!(dt>0)||!Number.isFinite(dt))return 0;
  const travel=Math.max(Math.abs(velocity.x),Math.abs(velocity.z))*dt;
  // Subdivision resolves ramps and adjacent corners; swept axes provide the
  // tunnelling guarantee even if an externally edited speed reaches this bound.
  const steps=Math.max(1,Math.min(512,Math.ceil(travel/Math.max(.01,options.radius*.5))));
  let blocked=0;
  for(let i=0;i<steps;i++){
   const oldX=position.x;position.x+=velocity.x*dt/steps;
   if(this.resolveAxis('x',oldX,position,velocity,options))blocked|=1;
   const oldZ=position.z;position.z+=velocity.z*dt/steps;
   if(this.resolveAxis('z',oldZ,position,velocity,options))blocked|=2;
  }
  return blocked;
 }
 private resolveAxis(axis:'x'|'z',old:number,position:Vec3,velocity:Vec3,o:HorizontalCollisionOptions):boolean{
  const other=axis==='x'?'z':'x',sign=Math.sign(position[axis]-old);let blocked=false;
  if(!sign)return false;
  for(const obstacle of this.obstacles){const b=obstacle.box;
   if(position[other]+o.radius<=b.min[other]||position[other]-o.radius>=b.max[other])continue;
   const walkable=!obstacle.ramp||this.surfaceNormal(obstacle).y+EPS>=o.maxSlopeCos;
   const r=obstacle.ramp;
   // For a non-walkable wedge the high side under the footprint is solid,
   // even before the centre crosses its thin lower edge.
   const top=r?surfaceHeight(obstacle,position.x+(!walkable&&r.axis==='x'?r.ascending*o.radius:0),position.z+(!walkable&&r.axis==='z'?r.ascending*o.radius:0)):b.max.y;
   if(position.y+o.bodyHeight<=b.min.y+EPS||position.y>=top-EPS)continue;
   // Step-up is available only while actually grounded. Airborne bodies may
   // cross a ramp only above its real surface, never 30 cm inside its wedge.
   if(walkable&&o.grounded&&top<=position.y+o.stepHeight+EPS&&this.stepClear(position,top,o))continue;
   const from=old+sign*o.radius,to=position[axis]+sign*o.radius;
   const crossing=sign>0?from<=b.min[axis]+EPS&&to>b.min[axis]:from>=b.max[axis]-EPS&&to<b.max[axis];
   const overlapping=position[axis]+o.radius>b.min[axis]&&position[axis]-o.radius<b.max[axis];
   if(!crossing&&!overlapping)continue;
   // Already outside and travelling away is not a collision. This also avoids
   // pushing a tangential slider back into a solid after its first axis resolves.
   if(sign>0&&old-o.radius>=b.max[axis]-EPS||sign<0&&old+o.radius<=b.min[axis]+EPS)continue;
   const alreadyInside=old+o.radius>b.min[axis]+EPS&&old-o.radius<b.max[axis]-EPS;
   position[axis]=alreadyInside?old:sign>0?b.min[axis]-o.radius:b.max[axis]+o.radius;velocity[axis]=0;blocked=true;
  }
  return blocked;
 }

 /** Coplanar ramp/platform joins retain the ramp's centre-plane anchor
  * until the centre reaches the shared edge, avoiding a radius-sized stair. */
 private rampBridge(platform:Obstacle,position:Vec3,maxSlopeCos:number):Obstacle|null{
  if(platform.ramp)return null;
  const b=platform.box,list=this.bridgeList,count=this.nearby(position.x,-Infinity,position.z,position.x,Infinity,position.z,list);
  for(let k=0;k<count;k++){const ramp=this.at(list[k]);if(!ramp.ramp||this.surfaceNormal(ramp).y+EPS<maxSlopeCos)continue;const r=ramp.box;
   if(position.x<r.min.x-EPS||position.x>r.max.x+EPS||position.z<r.min.z-EPS||position.z>r.max.z+EPS)continue;
   // Axes x then z, edges min then max: the reference order, without the
   // per-call literal arrays.
   if(Math.min(r.max.z,b.max.z)-Math.max(r.min.z,b.min.z)>EPS&&(this.bridgeEdge(ramp,b,r.min.x,'x',position)||this.bridgeEdge(ramp,b,r.max.x,'x',position)))return ramp;
   if(Math.min(r.max.x,b.max.x)-Math.max(r.min.x,b.min.x)>EPS&&(this.bridgeEdge(ramp,b,r.min.z,'z',position)||this.bridgeEdge(ramp,b,r.max.z,'z',position)))return ramp;
  }
  return null;
 }
 private bridgeEdge(ramp:Obstacle,b:Obstacle['box'],edge:number,axis:'x'|'z',position:Vec3):boolean{
  if(Math.abs(edge-b.min[axis])>EPS&&Math.abs(edge-b.max[axis])>EPS)return false;
  const top=surfaceHeight(ramp,axis==='x'?edge:position.x,axis==='z'?edge:position.z);
  return Math.abs(top-b.max.y)<=EPS;
 }
 /** Square-footprint support uses actual horizontal overlap. Flat ledges can
  * support an overhanging body. Walkable ramp height remains the authored centre
  * plane; steep contacts use the high footprint edge to match their solid sweep. */
 supportFootprint(position:Vec3,maxY:number,radius:number,maxSlopeCos=Math.SQRT1_2,_minLandingWidth=.1,out:GroundContact=this.contact):GroundContact{
  out.height=0;out.normal.set(0,1,0);out.obstacle=null;out.walkable=true;
  const count=this.nearby(position.x-radius,0,position.z-radius,position.x+radius,maxY+EPS,position.z+radius),indices=this.candidates;
  for(let k=0;k<count;k++){const obstacle=this.at(indices[k]),b=obstacle.box;
   if(position.x+radius<=b.min.x+EPS||position.x-radius>=b.max.x-EPS||position.z+radius<=b.min.z+EPS||position.z-radius>=b.max.z-EPS)continue;
   const walkable=!obstacle.ramp||this.surfaceNormal(obstacle).y+EPS>=maxSlopeCos;
   const r=obstacle.ramp,height=r?surfaceHeight(obstacle,position.x+(!walkable&&r.axis==='x'?r.ascending*radius:0),position.z+(!walkable&&r.axis==='z'?r.ascending*radius:0)):b.max.y;
   if(height>maxY+EPS||height<=out.height+EPS||this.rampBridge(obstacle,position,maxSlopeCos))continue;
   out.height=height;out.obstacle=obstacle;this.surfaceNormal(obstacle,out.normal);out.walkable=walkable;
  }
  return out;
 }
 /** A continuous rectangle sweep closes the diagonal holes left by independent
  * axis sweeps. Ramp solidity is clipped along the full crossed interval, so an
  * endpoint beyond the low end can never erase an earlier high wedge contact. */
 /** Reads dx, dz from sweep[4..5]; on a hit writes time to sweep[0] and the
  * normal to sweep[2..3] and returns true. Same arithmetic, in the same order,
  * as the reference's axis loop over ['x','z'] and its returned record. */
 private sweepObstacle(position:Vec3,o:HorizontalCollisionOptions,obstacle:Obstacle):boolean{
  const s=this.sweep,dx=s[4],dz=s[5],b=obstacle.box;if(position.y+o.bodyHeight<=b.min.y+EPS)return false;
  s[0]=0;s[1]=1;s[2]=0;s[3]=0;
  {const delta=dx,low=b.min.x-o.radius,high=b.max.x+o.radius,value=position.x;
   if(Math.abs(delta)<=EPS){if(value<=low+EPS||value>=high-EPS)return false;}
   else{const near=(delta>0?low:high)-value,far=(delta>0?high:low)-value,t0=near/delta,t1=far/delta;
    if(t0>s[0]+EPS){s[0]=t0;s[2]=-Math.sign(delta);s[3]=0;}
    else if(t0>=-EPS&&Math.abs(t0-s[0])<=EPS)s[2]=-Math.sign(delta);
    s[1]=Math.min(s[1],t1);if(s[0]>s[1]+EPS)return false;}}
  {const delta=dz,low=b.min.z-o.radius,high=b.max.z+o.radius,value=position.z;
   if(Math.abs(delta)<=EPS){if(value<=low+EPS||value>=high-EPS)return false;}
   else{const near=(delta>0?low:high)-value,far=(delta>0?high:low)-value,t0=near/delta,t1=far/delta;
    if(t0>s[0]+EPS){s[0]=t0;s[2]=0;s[3]=-Math.sign(delta);}
    else if(t0>=-EPS&&Math.abs(t0-s[0])<=EPS)s[3]=-Math.sign(delta);
    s[1]=Math.min(s[1],t1);if(s[0]>s[1]+EPS)return false;}}
  if(s[1]<=EPS||s[0]>1+EPS)return false;
  s[0]=Math.max(0,s[0]);
  if(obstacle.ramp){const r=obstacle.ramp,walkable=this.surfaceNormal(obstacle).y+EPS>=o.maxSlopeCos,offset=walkable?0:r.ascending*o.radius;
   const ox=r.axis==='x'?offset:0,oz=r.axis==='z'?offset:0;
   const entryTop=surfaceHeight(obstacle,position.x+dx*s[0]+ox,position.z+dz*s[0]+oz),exitTop=surfaceHeight(obstacle,position.x+dx*s[1]+ox,position.z+dz*s[1]+oz);
   if(Math.max(entryTop,exitTop)<=position.y+EPS)return false;
   if(entryTop<=position.y+EPS){const span=b.max[r.axis]-b.min[r.axis],slope=span>EPS?(r.high-r.low)*r.ascending/span:0,delta=r.axis==='x'?dx:dz;
    if(slope*delta<=EPS)return false;
    const origin=r.ascending===1?r.low:r.high,axisAt=b.min[r.axis]+(position.y-origin)/slope;
    const crossing=(axisAt-position[r.axis]-offset)/delta;
    s[0]=Math.max(s[0],crossing);s[2]=r.axis==='x'?-Math.sign(delta):0;s[3]=r.axis==='z'?-Math.sign(delta):0;
   }
  }else if(position.y>=b.max.y-EPS)return false;
  // A pre-existing overlap may move out of a wall. Choose the nearest exit face
  // only when motion heads further into it; never pull an escaping body back.
  if(s[2]===0&&s[3]===0){
   const d0=position.x-(b.min.x-o.radius),d1=b.max.x+o.radius-position.x,d2=position.z-(b.min.z-o.radius),d3=b.max.z+o.radius-position.z;
   // Math.min over the four, then the first equal (===) entry, as indexOf did.
   const nearest=Math.min(d0,d1,d2,d3),side=d0===nearest?0:d1===nearest?1:d2===nearest?2:d3===nearest?3:-1;
   s[2]=side===0?-1:side===1?1:0;s[3]=side===2?-1:side===3?1:0;
   if(dx*s[2]+dz*s[3]>=-EPS)return false;
  }
  if(dx*s[2]+dz*s[3]>=-EPS)return false;
  s[0]=Math.min(1,Math.max(0,s[0]));
  return true;
 }
 /** dx, dz come from sweep[4..5] and the hit time from sweep[0]. */
 private stepLanding(position:Vec3,obstacle:Obstacle,o:HorizontalCollisionOptions):number|null{
  const dx=this.sweep[4],dz=this.sweep[5],time=this.sweep[0];
  if(!o.grounded||obstacle.ramp&&this.surfaceNormal(obstacle).y+EPS<o.maxSlopeCos)return null;
  const b=obstacle.box,minWidth=Math.max(0,Number.isFinite(o.minLandingWidth)?o.minLandingWidth!:.1);
  if(b.max.x-b.min.x+EPS<minWidth||b.max.z-b.min.z+EPS<minWidth)return null;
  // Headroom is checked at the first face and the reached centre. As with the
  // authored ramp support, a walkable wedge uses its centre-plane foot anchor.
  const x=position.x+dx,z=position.z+dz;
  this.sample.set(x,position.y,z);
  const top=obstacle.ramp?surfaceHeight(obstacle,x,z):b.max.y;
  if(top>position.y+o.stepHeight+EPS||top<position.y-EPS)return null;
  this.sample.set(position.x+dx*time,position.y,position.z+dz*time);if(!this.stepClear(this.sample,top,o))return null;
  this.sample.set(x,position.y,z);if(!this.stepClear(this.sample,top,o))return null;
  return this.rampBridge(obstacle,position,o.maxSlopeCos)?position.y:top;
 }
 private moveHorizontalSwept(position:Vec3,velocity:Vec3,dt:number,o:HorizontalCollisionOptions):number{
  if(!(dt>0)||!Number.isFinite(dt)||!(Number.isFinite(velocity.x)&&Number.isFinite(velocity.z)&&Number.isFinite(o.radius)&&Number.isFinite(o.bodyHeight))||o.radius<=0||o.bodyHeight<=0)return 0;
  const travel=Math.max(Math.abs(velocity.x),Math.abs(velocity.z))*dt;
  const steps=Math.max(1,Math.min(512,Math.ceil(travel/Math.max(.01,o.radius*.5))));
  let blocked=0;
  for(let step=0;step<steps;step++){
   let dx=velocity.x*dt/steps,dz=velocity.z*dt/steps;
   for(let slide=0;slide<8&&Math.abs(dx)+Math.abs(dz)>EPS;slide++){
    let earliest=1,nx=0,nz=0,landingTime=Infinity,landing:number|null=null;
    const count=this.nearby(Math.min(position.x,position.x+dx)-o.radius,position.y,Math.min(position.z,position.z+dz)-o.radius,Math.max(position.x,position.x+dx)+o.radius,position.y+o.bodyHeight+o.stepHeight,Math.max(position.z,position.z+dz)+o.radius),indices=this.candidates;
    const sweep=this.sweep;sweep[4]=dx;sweep[5]=dz;
    // Step checks use their own geometry loops and cannot invalidate candidates.
    for(let k=0;k<count;k++){const obstacle=this.at(indices[k]);if(!this.sweepObstacle(position,o,obstacle)||sweep[0]>earliest+EPS)continue;
     const top=this.stepLanding(position,obstacle,o),time=sweep[0];
     if(top!==null){if(time<landingTime-EPS){landingTime=time;landing=top;}else if(Math.abs(time-landingTime)<=EPS)landing=landing===null?top:Math.max(landing,top);continue;}
     if(time<earliest-EPS){earliest=time;nx=sweep[2];nz=sweep[3];}else{nx=nx||sweep[2];nz=nz||sweep[3];}
    }
    if(landing!==null&&landingTime<=earliest+EPS&&landing>position.y+EPS){
     // An accepted rise is a real pose update before the next sweep. Recheck
     // every obstacle at that height instead of reusing a stale lower contact.
     position.x+=dx*landingTime;position.z+=dz*landingTime;dx*=1-landingTime;dz*=1-landingTime;position.y=landing;continue;
    }
    position.x+=dx*earliest;position.z+=dz*earliest;
    if(nx===0&&nz===0)break;
    if(nx){velocity.x=0;blocked|=1;}if(nz){velocity.z=0;blocked|=2;}
    dx=nx?0:dx*(1-earliest);dz=nz?0:dz*(1-earliest);
   }
   if(o.grounded){const oldY=position.y,contact=this.supportFootprint(position,oldY+o.stepHeight,o.radius,o.maxSlopeCos);
    if(contact.walkable&&contact.height>=oldY-o.stepHeight-EPS&&contact.height<=oldY+o.stepHeight+EPS){
     this.sample.copy(position);if(this.clearAtHeight(this.sample,contact.height,o.bodyHeight,o.radius,o.maxSlopeCos))position.y=contact.height;
    }
   }
  }
  return blocked;
 }
 /** Sweeps the airborne body through XYZ together. Horizontal-then-vertical
  * endpoint checks alone can miss a thin elevated wall or ceiling in between. */
 moveAirborne(position:Vec3,velocity:Vec3,dt:number,verticalTravel:number,o:HorizontalCollisionOptions):void{
  if(!(dt>0)||!(Number.isFinite(dt)&&Number.isFinite(verticalTravel)&&Number.isFinite(velocity.x)&&Number.isFinite(velocity.y)&&Number.isFinite(velocity.z)&&Number.isFinite(o.radius)&&Number.isFinite(o.bodyHeight))||o.radius<=0||o.bodyHeight<=0)return;
  let dx=velocity.x*dt,dy=verticalTravel,dz=velocity.z*dt;const contact=usesContactRules(this.rules);
  for(let iteration=0;iteration<12&&Math.abs(dx)+Math.abs(dy)+Math.abs(dz)>EPS;iteration++){
   let earliest=1,nx=0,ny=0,nz=0;
   if(dy<0&&position.y>=-EPS&&position.y+dy<=0){earliest=Math.max(0,-position.y/dy);ny=1;}
   const count=this.nearby(Math.min(position.x,position.x+dx)-o.radius,Math.min(position.y,position.y+dy),Math.min(position.z,position.z+dz)-o.radius,Math.max(position.x,position.x+dx)+o.radius,Math.max(position.y,position.y+dy)+o.bodyHeight,Math.max(position.z,position.z+dz)+o.radius),indices=this.candidates;
   const a=this.air;a[6]=dx;a[7]=dy;a[8]=dz;
   for(let k=0;k<count;k++){const obstacle=this.at(indices[k]),b=obstacle.box;
    if(contact&&!obstacle.ramp){
     // contact-v13: a body that already overlaps a box (floating-point drift of
     // a resting contact) would otherwise skip it entirely and could pass
     // through. Block only motion deeper through the nearest face; tangential
     // and outward motion stay free, matching the grounded sweep.
     const left=position.x-(b.min.x-o.radius),right=b.max.x+o.radius-position.x,back=position.z-(b.min.z-o.radius),front=b.max.z+o.radius-position.z,under=position.y+o.bodyHeight-b.min.y,over=b.max.y-position.y;
     if(left>EPS&&right>EPS&&back>EPS&&front>EPS&&under>EPS&&over>EPS){
      const depth=Math.min(left,right,back,front,under,over);
      const fx=depth===right?1:depth===left?-1:0,fz=fx?0:depth===front?1:depth===back?-1:0,fy=fx||fz?0:depth===over?1:-1;
      if(fx*dx+fy*dy+fz*dz<-EPS){if(earliest>EPS){earliest=0;nx=fx;ny=fy;nz=fz;}else{nx+=fx;ny+=fy;nz+=fz;}}
      continue;
     }
    }
    a[0]=0;a[1]=1;a[2]=0;a[3]=0;a[4]=0;a[5]=1;
    a[12]=-b.min.x+o.radius;this.airClip(-1,0,0,position);a[12]=b.max.x+o.radius;this.airClip(1,0,0,position);
    a[12]=-b.min.z+o.radius;this.airClip(0,0,-1,position);a[12]=b.max.z+o.radius;this.airClip(0,0,1,position);
    a[12]=-b.min.y+o.bodyHeight;this.airClip(0,-1,0,position);a[12]=b.max.y;this.airClip(0,1,0,position);
    if(obstacle.ramp){const r=obstacle.ramp,span=b.max[r.axis]-b.min[r.axis],slope=span>EPS?(r.high-r.low)*r.ascending/span:0,intercept=(r.ascending===1?r.low:r.high)-slope*b.min[r.axis],steep=this.surfaceNormal(obstacle).y+EPS<o.maxSlopeCos;
     a[12]=intercept+(steep?Math.abs(slope)*o.radius:0);this.airClip(r.axis==='x'?-slope:0,1,r.axis==='z'?-slope:0,position);
    }
    const enter=a[0],hx=a[2],hy=a[3],hz=a[4];
    if(a[5]===0||a[1]<=EPS||enter< -EPS||enter>earliest+EPS||hx*dx+hy*dy+hz*dz>=-EPS)continue;
    if(enter<earliest-EPS){earliest=Math.max(0,enter);nx=hx;ny=hy;nz=hz;}else{nx+=hx;ny+=hy;nz+=hz;}
   }
   position.x+=dx*earliest;position.y+=dy*earliest;position.z+=dz*earliest;
   if(nx===0&&ny===0&&nz===0)break;
   dx*=1-earliest;dy*=1-earliest;dz*=1-earliest;
   const normalLength=nx*nx+ny*ny+nz*nz,into=dx*nx+dy*ny+dz*nz;
   if(into<0){dx-=nx*into/normalLength;dy-=ny*into/normalLength;dz-=nz*into/normalLength;}
   // Downward impact speed is consumed by Movement's shared landing event.
   // Walls and undersides clip real velocity immediately, retaining tangents.
   if(ny<=0){const speed=velocity.x*nx+velocity.y*ny+velocity.z*nz;if(speed<0){velocity.x-=nx*speed/normalLength;velocity.y-=ny*speed/normalLength;velocity.z-=nz*speed/normalLength;}}
  }
 }
 /** One plane of the airborne sweep: normal (px,py,pz), offset air[12], motion
  * air[6..8], state air[0..5]. Same arithmetic as the reference closure. */
 private airClip(px:number,py:number,pz:number,position:Vec3):void{
  const a=this.air;if(a[5]===0)return;
  const distance=px*position.x+py*position.y+pz*position.z-a[12],rate=px*a[6]+py*a[7]+pz*a[8];
  if(Math.abs(rate)<=EPS){if(distance>=-EPS)a[5]=0;return;}
  const t=-distance/rate;
  if(rate<0){if(t>a[0]+EPS){a[0]=t;a[2]=px;a[3]=py;a[4]=pz;}else if(t>=-EPS&&Math.abs(t-a[0])<=EPS){a[2]+=px;a[3]+=py;a[4]+=pz;}}
  else a[1]=Math.min(a[1],t);
  if(a[0]>a[1]+EPS)a[5]=0;
 }
 /** Clip only a crossed underside plane; approaching an already-overlapped wall
  * is handled by horizontal collision rather than an arbitrary vertical snap. */
 resolveCeiling(position:Vec3,velocity:Vec3,oldY:number,bodyHeight:number,radius:number):boolean{
  if(velocity.y<=0)return false;let collided=false;
  // The loop lowers position.y as it goes, so the list covers the highest reach first asked for.
  const list=this.clearList,count=this.column(position,radius,position.y+bodyHeight,list);
  for(let k=0;k<count;k++){const b=this.at(list[k]).box;
   if(position.x+radius<=b.min.x||position.x-radius>=b.max.x||position.z+radius<=b.min.z||position.z-radius>=b.max.z)continue;
   if(oldY+bodyHeight<=b.min.y+EPS&&position.y+bodyHeight>=b.min.y-EPS){position.y=b.min.y-bodyHeight;velocity.y=0;collided=true;}
  }
  return collided;
 }
}
