import type {Movement} from '../../movement/Movement';
import {SeededRandom} from '../../simulation/random';
import type {Vec3} from '../../types';
import {BOT_KINEMATICS,BOT_MOVEMENT_STYLES,CLEAR_MAX,CLEAR_PUSH_FROM,CLEAR_PUSH_MAX,CLEAR_PUSH_STEP,CLEAR_STEP,COVER_SEARCH,LINE_HOLD,LINE_PAST,PUSH_WAIT,UNAWARE_WAIT,
  type BotMovementStyle,type BotMovementStyleId,type StyleBody,type StyleWorld} from '../botMovementStyles';
import {BotBody,brakeDistance,brakeSeconds,flat,type BotOrder} from './BotBody';
import {chooseMove,FOOTWORK,MOVES,type Move,type MoveId} from './patterns';

/**
 * footwork rules (docs/BOT_FOOTWORK_V20.md): how a tactical bot moves. Three layers, each unaware of the ones above:
 *  - BotBody presses keys; the player's movement solver moves the bot.
 *  - The fight strafes in beats (patterns.ts). A beat is timed backwards from the moment the gun and the aim are
 *    ready: the bot starts to brake just early enough for its speed to be under the deadzone when the shot can go.
 *  - Around a fight: hold an angle, hide, peek, step back behind cover (to reload, after a hit), move to a new post.
 * It knows only what the bot perceives: `known` is a dated observation, never the player's live hidden position.
 */
export interface FootworkContext {
  time:number;dt:number;runSpeed:number;/** Share of the run speed the body may use now. */pace:number;
  /** Direction of the held angle (unit, xz). */face:Vec3;/** Where the bot looks (its keys are relative to it). */aimYaw:number;
  /** Last seen or heard position of the player. */known:Vec3|null;seen:boolean;
  /** The bot has reacted to what it sees; until then its feet carry on as they were. */reacted:boolean;
  /** When its next shot can go (gun and aim); Infinity without anyone to shoot at. */shotAt:number;
  /** Rounds of the current burst are still to come. */bursting:boolean;
  /** Seconds left of a reload (0: loaded). */reload:number;
  /** Time of the last bullet that hit it. */hitAt:number;
  /** 0-1: how well it times its feet. */tactics:number;
  /** Speed (m/s) under which its shots are accurate. */deadzone:number;weapon:string;
}
export type FootworkPhase='hold'|'hide'|'peek'|'fight'|'return'|'travel';
type Style=Pick<BotMovementStyle,'leash'|'peek'|'jiggles'|'hidden'|'advance'|'minDistance'|'crouch'|'spray'>;
/** The default defender keeps its post instead of cycling through cover. */
const HOLDER:Style={leash:2.4,peek:1.5,jiggles:0,hidden:[.35,.9],advance:0,minDistance:0,crouch:'never'};
const EYE=1.55,CHEST=1.3;
/** A gap between shots shorter than this (s) is spent standing: there is no time to move and stop again. */
const STRAFE_GAP=.2;
/** With no shot this long (s) after a stop, the bot moves on instead of standing in the open. */
const PATIENCE=.6;
/** Room (m) looked at on each side, in steps; less than MIN_ROOM is no room to strafe. */
const ROOM=2.7,ROOM_STEP=.3,MIN_ROOM=.45;
/** Closer than this (m) a spray is worth standing for. */
const CLOSE=7,/** Peeking this much wider (m) for nobody, it hides for less long. */LOOK_ON=1.6,LOOK_ON_WAIT=1.4,LANE_REACH=8,HURT=.45,ARRIVED=.09,HITCH=.08;

export class FootworkController {
  phase:FootworkPhase='hide';
  /** Quiet steps this tick. */walking=false;
  /** Asks the AI for another post (it owns the map); the AI answers with travel() or stay(). */wantsPost=false;
  /** Site rounds: the bot is on one knee at the beacon and stays there. Absent otherwise: this state is hashed. */declare kneel?:true;
  readonly rng:SeededRandom;
  private post:Vec3={x:0,y:0,z:0};private started=false;private until=0;
  // Cover and peeking, in metres across and along the held angle.
  private cover=0;private coverDistance=.9;private outward=1;private peekTo=0;private stopped=false;private jiggle=false;private jigglesLeft=0;private line:number|null=null;
  private widen=0;private push=0;private homeAt:number|null=null;private lane:number|null=null;private blocked=0;private offset=0;private listened=false;
  // The fight.
  private stage:'strafe'|'brake'|'shoot'='shoot';private moveId:MoveId='short';private recent:MoveId[]=[];private beat=0;private dir=1;private legMin=0;private legEnds=0;
  private travelled=0;private room=0;private timing=0;private counter=true;private hitch=Infinity;
  private crouched=false;private dipUntil=-1;private stoppedAt=0;private fired=false;private burst:number|null=null;
  private centre:Vec3={x:0,y:0,z:0};private spot:Vec3={x:0,y:0,z:0};private lostAt=-1;private patience=1;private escapeUntil=-1;private connected=false;private finishing=false;
  private path:Vec3[]=[];private pathIndex=0;private quiet=false;private beats=0;
  private readonly body!:BotBody;
  constructor(/** null: the default defender. */readonly id:BotMovementStyleId|null,seed:number,movement:Movement,runSpeed:number,
    /** Duels: go looking for a silent player. */private readonly clearing:boolean){
    this.rng=new SeededRandom(seed);
    // The body is the bot's Movement, which the replay checksum already covers.
    Object.defineProperty(this,'body',{value:new BotBody(movement,runSpeed),enumerable:false});
  }
  // Looked up, never stored: the text of a style must not become part of a replay checksum.
  private get style():Style{return this.id?BOT_MOVEMENT_STYLES[this.id]:HOLDER;}
  private get work(){return FOOTWORK[this.id??'holder'];}
  private get move():Move{return MOVES[this.moveId];}
  /** Beats fought so far, the move of this one, and how far a duel bot has pushed (diagnostics and tests). */
  get stops(){return this.beats;}
  get current(){return this.phase==='fight'?this.moveId:null;}
  get pushed(){return this.push;}
  get coverSide(){return this.cover;}
  /** The bot keeps its hands still while it only shows a shoulder. */
  get holdFire(){return false;}
  burstFor():number|null{return this.phase!=='fight'?null:this.move.fire==='graze'||this.move.fire==='reverse'?1:this.burst;}
  shotFired(){this.fired=true;}
  shotResult(hit:boolean){if(hit)this.connected=true;}
  canShoot(speed:number,crouch:number,deadzone:number,runSpeed:number){return speed<=deadzone+1e-6||crouch>.5&&speed<=runSpeed*BOT_KINEMATICS.crouchSpeed+.05;}
  /** The AI found a new post: walk or run this way to it. */
  travel(path:readonly Vec3[]){this.wantsPost=false;this.path=path.map(p=>({x:p.x,y:p.y,z:p.z}));this.pathIndex=0;this.blocked=0;this.phase='travel';}
  stay(){this.wantsPost=false;}

  step(body:StyleBody,ctx:FootworkContext,world:StyleWorld){
    if(!this.started)this.start(body,ctx,world);
    this.walking=false;
    if(ctx.seen&&this.phase!=='fight'&&!(this.phase==='return'&&ctx.time<this.escapeUntil))this.engage(body,ctx,world);
    let order:BotOrder;
    switch(this.phase){
      case'fight':order=this.fight(body,ctx,world);break;
      case'peek':order=this.peek(body,ctx,world);break;
      case'travel':order=this.follow(body,ctx,world);break;
      case'hold':order=this.hold(body,ctx,world);break;
      default:order=this.toCover(body,ctx);
    }
    if(this.kneel)order={x:0,z:0,crouch:true};
    const x=body.position.x,z=body.position.z;this.walking=!!order.walk;
    this.body.drive(body,order,ctx.aimYaw,ctx.pace,ctx.dt,ctx.time,world);
    const moved=Math.hypot(body.position.x-x,body.position.z-z);
    this.travelled+=moved;this.blocked=(order.x||order.z)&&moved<.15*ctx.dt?this.blocked+ctx.dt:0;
  }
  // ---- places ----
  private across(face:Vec3){return{x:-face.z,z:face.x};}
  private lateral(p:{x:number;z:number},face:Vec3){return(p.x-this.post.x)*-face.z+(p.z-this.post.z)*face.x;}
  private depth(p:{x:number;z:number},face:Vec3){return(p.x-this.post.x)*face.x+(p.z-this.post.z)*face.z;}
  private at(lateral:number,depth:number,face:Vec3){return{x:this.post.x-face.z*lateral+face.x*depth,z:this.post.z+face.x*lateral+face.z*depth};}
  private get home(){return this.homeAt??this.cover*this.coverDistance;}
  private start(body:StyleBody,ctx:FootworkContext,world:StyleWorld){
    this.started=true;this.settle(body.anchor,ctx,world);
    this.phase=this.id?'hide':'hold';this.until=ctx.time+(this.id?this.rng.range(.2,.6):this.rng.range(1,3));
  }
  /** Makes `post` the held place and finds the side that hides the bot from its angle. */
  private settle(post:Vec3,ctx:FootworkContext,world:StyleWorld){
    this.post={x:post.x,y:post.y,z:post.z};this.homeAt=null;this.lane=null;this.line=null;this.offset=0;
    const lat=this.across(ctx.face),probe={x:post.x+ctx.face.x*10,y:post.y+1.4,z:post.z+ctx.face.z*10};
    const hidden=(side:number,d:number)=>{const p={x:post.x+lat.x*side*d,y:post.y,z:post.z+lat.z*side*d};
      return world.standing(p)&&world.ground(p.x,p.z,p.y)!==null&&!world.clear({x:p.x,y:p.y+EYE,z:p.z},probe);};
    this.cover=0;for(const d of COVER_SEARCH){const left=hidden(-1,d),right=hidden(1,d);
      if(left||right){this.cover=left&&right?(this.rng.next()<.5?-1:1):left?-1:1;this.coverDistance=d;break;}}
    this.outward=this.cover?-this.cover:this.rng.next()<.5?-1:1;this.jigglesLeft=this.style.jiggles;
  }
  /** Runs to a point and stops on it: lets go, or presses the other way, one braking distance before it. */
  private goTo(body:StyleBody,x:number,z:number,walk=false):BotOrder&{arrived:boolean}{
    const dx=x-body.position.x,dz=z-body.position.z,d=Math.hypot(dx,dz),speed=Math.hypot(body.velocity.x,body.velocity.z);
    if(d<ARRIVED)return{...this.halt(body),arrived:speed<.6};
    const toward=(body.velocity.x*dx+body.velocity.z*dz)/d;
    if(toward>.4&&brakeDistance(toward)>=d-ARRIVED*.6)return{...this.halt(body),arrived:false};
    return{x:dx/d,z:dz/d,walk,arrived:false};
  }
  /** Counter-strafe: the keys against the motion until it is nearly gone. */
  private halt(body:StyleBody,counter=true):BotOrder{
    const vx=body.velocity.x,vz=body.velocity.z,speed=Math.hypot(vx,vz);return counter&&speed>.35?{x:-vx/speed,z:-vz/speed}:{x:0,z:0};
  }
  // ---- around the fight ----
  /** The default defender on its post: still, with a small quiet step now and then so its head is not always at one spot. */
  private hold(body:StyleBody,ctx:FootworkContext,world:StyleWorld):BotOrder{
    if(ctx.known){
      // Heard something: stay on the angle, or (once per alert) use the cover next to it and swing out later.
      if(!this.listened){this.listened=true;if(this.cover&&this.rng.next()<ctx.tactics*.45){this.phase='return';return this.toCover(body,ctx);}}
      this.until=ctx.time+this.rng.range(1.2,3);
    }else this.listened=false;
    if(ctx.time>=this.until){
      this.until=ctx.time+this.rng.range(1.8,4.6);
      const next=Math.max(-.7,Math.min(.7,this.offset+(this.rng.next()<.5?-1:1)*this.rng.range(.25,.6))),p=this.at(next,0,ctx.face),y=world.ground(p.x,p.z,this.post.y);
      if(y!==null&&world.clear({x:p.x,y:y+EYE,z:p.z},{x:p.x+ctx.face.x*10,y:y+1.4,z:p.z+ctx.face.z*10}))this.offset=next;
    }
    if(this.blocked>.3)this.offset=Math.max(-.7,Math.min(.7,this.lateral(body.position,ctx.face)));
    const p=this.at(this.offset,0,ctx.face),far=flat({...p,y:0},body.position)>1;
    return this.goTo(body,p.x,p.z,!far||!ctx.known);
  }
  /** Behind cover, or on the way there. */
  private toCover(body:StyleBody,ctx:FootworkContext):BotOrder{
    const {face}=ctx,depth=this.depth(body.position,face),lateral=this.lateral(body.position,face);
    // A push goes up the open lane the last peek found; the next peek swings out from there to the other side.
    const forward=this.push-depth>.12,toLane=forward&&this.lane!==null&&Math.abs(this.lane-lateral)>.25;
    const goal=toLane?this.at(this.lane!,depth,face):forward?this.at(this.lane??lateral,this.push,face):this.at(this.home,Math.max(depth,this.push),face),order=this.goTo(body,goal.x,goal.z);
    if(this.blocked>.2){
      if(toLane)this.lane=null;else if(forward){this.push=Math.max(0,depth);this.homeAt=lateral;}else this.homeAt=lateral;
      this.blocked=0;
    }
    if(this.phase==='return'){
      if(forward||!order.arrived)return order;
      this.phase='hide';
      if(this.jiggle&&this.jigglesLeft>0){this.jigglesLeft--;this.until=ctx.time+this.rng.range(.04,.12);}
      else{const [a,b]=this.style.hidden;this.jigglesLeft=this.style.jiggles;
        this.until=ctx.time+this.rng.range(a,b)*(ctx.known?.6:this.push?PUSH_WAIT:!this.id?1:this.widen<LOOK_ON?UNAWARE_WAIT:LOOK_ON_WAIT);}
      this.jiggle=false;
    }
    // Reloads end behind cover.
    if(ctx.time>=this.until&&order.arrived&&!forward&&ctx.reload<.25)this.beginPeek(body,ctx);
    return order;
  }
  /** The nearest way forward from `lateral`: a lane a body fits through for one push. Null: walls all along. */
  private findLane(body:StyleBody,face:Vec3,world:StyleWorld){
    const lateral=this.lateral(body.position,face),depth=this.depth(body.position,face);
    const open=(lat:number,d:number)=>{const p=this.at(lat,d,face),y=world.ground(p.x,p.z,body.position.y);return y!==null&&world.standing({...p,y});};
    for(const side of[-this.outward,this.outward]){
      for(let d=0;d<=LANE_REACH+1e-9;d+=.4){
        const lat=lateral+side*d;if(!open(lat,depth))break;
        let ahead=0;while(ahead<CLEAR_PUSH_STEP&&open(lat,depth+ahead+.3))ahead+=.3;
        if(ahead>=CLEAR_PUSH_STEP)return lat;
      }
    }
    return null;
  }
  private beginPeek(body:StyleBody,ctx:FootworkContext){
    this.phase='peek';this.stopped=false;this.blocked=0;this.jiggle=this.jigglesLeft>0;this.travelled=0;
    const s=this.style,full=Math.max(s.peek,this.coverDistance+LINE_PAST)+this.widen;
    // Never the same peek twice: a shoulder, just past the angle, or further than asked.
    const reach=this.jiggle?this.coverDistance+this.rng.range(-.25,.2):full*(this.widen?1:this.rng.range(.92,1.18));
    this.peekTo=this.home+this.outward*Math.max(.35,reach);
    this.quiet=!this.id&&!ctx.known&&this.rng.next()<.5;
  }
  private peek(body:StyleBody,ctx:FootworkContext,world:StyleWorld):BotOrder{
    const {face}=ctx,lateral=this.lateral(body.position,face);
    if(!this.stopped){
      // On the way it stops once on the line where it last saw someone, long enough to react and fire.
      const onLine=this.line!==null&&!this.jiggle&&(this.line-lateral)*this.outward>-.05&&(this.peekTo-this.line)*this.outward>-.3,to=onLine?this.line!:this.peekTo;
      const p=this.at(to,Math.max(this.push,this.depth(body.position,face)),face),order=this.goTo(body,p.x,p.z,this.quiet);
      if(order.arrived||this.blocked>.15){
        this.stopped=true;if(onLine)this.line=null;
        this.until=ctx.time+(this.jiggle?this.rng.range(.03,.09):this.rng.range(.45,.8)+(onLine?LINE_HOLD:0));
      }
      return order;
    }
    if(ctx.time<this.until)return this.halt(body);
    if(!this.jiggle&&!ctx.known&&this.clearing){
      // Nobody there: look further across next time, and once that is as far as it goes, move the hold forward.
      if(this.widen>=CLEAR_PUSH_FROM){
        this.push=Math.min(CLEAR_PUSH_MAX,this.push+CLEAR_PUSH_STEP);this.lane=this.findLane(body,face,world);
        this.homeAt=this.lane??lateral;this.outward=this.homeAt>0?-1:1;
      }
      this.widen=Math.min(CLEAR_MAX,this.widen+CLEAR_STEP);
    }
    // The default defender peeks once and is back on its angle.
    if(!this.id&&!this.jiggle){this.phase='hold';this.until=ctx.time+this.rng.range(1.5,3.5);}else this.phase='return';
    return this.halt(body);
  }
  /** A new post: runs the waypoints, quietly when the player may be near. */
  private follow(body:StyleBody,ctx:FootworkContext,world:StyleWorld):BotOrder{
    const last=this.path.length-1;
    if(last<0||this.blocked>.4){this.arrive(body,ctx,world);return this.halt(body);}
    const goal=this.path[this.pathIndex],quiet=ctx.known!==null&&ctx.tactics>.5&&flat(ctx.known,body.position)<16;
    if(this.pathIndex<last){
      // Rounds a corner: turns toward the next waypoint a little before this one.
      if(flat(goal,body.position)<.22)this.pathIndex++;
      const next=this.path[this.pathIndex],dx=next.x-body.position.x,dz=next.z-body.position.z,d=Math.hypot(dx,dz)||1;return{x:dx/d,z:dz/d,walk:quiet};
    }
    const order=this.goTo(body,goal.x,goal.z,quiet);if(order.arrived)this.arrive(body,ctx,world);return order;
  }
  private arrive(body:StyleBody,ctx:FootworkContext,world:StyleWorld){this.path=[];this.settle(body.position,ctx,world);this.phase='hold';this.until=ctx.time+this.rng.range(1.5,3.5);}
  // ---- the fight ----
  private engage(body:StyleBody,ctx:FootworkContext,world:StyleWorld){
    this.phase='fight';this.path=[];this.wantsPost=false;this.lostAt=-1;this.centre={x:body.position.x,y:body.position.y,z:body.position.z};this.recent=[];this.finishing=false;this.connected=false;
    const axis=this.axis(body,ctx),v=body.velocity.x*axis.lx+body.velocity.z*axis.lz,lateral=this.lateral(body.position,ctx.face);
    if(Math.abs(lateral)<=this.style.leash*.8)this.widen=0;
    if(Math.abs(v)>.8){
      // Swinging out: the feet keep going through the reaction (but not back out of sight), then brake for the first shot.
      this.dir=Math.sign(v);this.open(body,ctx,world,axis,true);this.legMin=ctx.time;this.legEnds=ctx.time+1;this.stage='strafe';
    }else{this.dir=this.rng.next()<.5?-1:1;this.open(body,ctx,world,axis);this.stand(ctx);}
  }
  /** Unit vectors to the player and across the line to them (the way A and D move a bot that looks at them). */
  private axis(body:StyleBody,ctx:FootworkContext){
    const k=ctx.known,dx=k?k.x-body.position.x:ctx.face.x,dz=k?k.z-body.position.z:ctx.face.z,d=Math.hypot(dx,dz);
    const fx=d>.05?dx/d:ctx.face.x,fz=d>.05?dz/d:ctx.face.z;return{fx,fz,lx:-fz,lz:fx,distance:k?d:Infinity};
  }
  private lookRoom(body:StyleBody,ctx:FootworkContext,world:StyleWorld,axis:{lx:number;lz:number},side:number){
    const p=body.position,k=ctx.known;let y=p.y,room=0;
    for(let d=ROOM_STEP;d<=ROOM+1e-9;d+=ROOM_STEP){
      const x=p.x+axis.lx*side*d,z=p.z+axis.lz*side*d,floor=world.ground(x,z,y);if(floor===null)break;y=floor;
      if(k&&!world.clear({x,y:y+EYE,z},{x:k.x,y:k.y+CHEST,z:k.z}))break;room=d;
    }
    return room;
  }
  /** Draws the next beat. `keep`: the body is already on its way in `dir`. */
  private open(body:StyleBody,ctx:FootworkContext,world:StyleWorld,axis:ReturnType<FootworkController['axis']>,keep=false){
    const {rng,work,style:s}=this,ahead=this.lookRoom(body,ctx,world,axis,this.dir),behind=this.lookRoom(body,ctx,world,axis,-this.dir);
    // A shot connected: some styles stand for the next one and finish with a spray (never twice in a row).
    const single=ctx.weapon==='operator'||ctx.weapon==='sheriff';
    this.finishing=!!s.spray&&!single&&this.connected&&!this.finishing&&axis.distance<=s.spray.range;this.connected=false;
    const hurt=ctx.time-ctx.hitAt<HURT,situation={distance:axis.distance,weapon:ctx.weapon,hurt,room:Math.max(ahead,behind),tactics:ctx.tactics};
    const move=this.finishing?MOVES.short:chooseMove(work,situation,this.recent,this.beat,rng);
    const rel=((body.position.x-this.centre.x)*axis.lx+(body.position.z-this.centre.z)*axis.lz)*this.dir/s.leash;
    // Which way: the move's habit, pulled back toward the middle of the fight, and away from a line that just hurt.
    let turn=this.move.turn+(this.move.turn>0?Math.max(-.3,Math.min(.45,rel*.45)):0)+(hurt?.15:0);
    if(rel>=.92||ahead<MIN_ROOM&&behind>ahead)turn=1;else if(rel<=-.92||behind<MIN_ROOM&&ahead>behind)turn=0;
    if(!keep&&rng.next()<turn){this.dir=-this.dir;this.room=behind;}else this.room=ahead;
    this.recent=[move.id,...this.recent].slice(0,2);this.moveId=move.id;this.beat++;this.beats++;this.travelled=0;
    const leg=rng.range(move.leg[0],move.leg[1])*(work.tempo??1);this.legMin=ctx.time+leg*.8;this.legEnds=ctx.time+leg*1.25;this.hitch=move.hitch?ctx.time+leg*.55:Infinity;
    // Hands and feet are never exactly together; practice makes the slip smaller and the counter key surer.
    this.timing=rng.range(-.045,.075)*(1-ctx.tactics);this.counter=rng.next()<.3+ctx.tactics*.8;
    this.crouched=move.fire==='duck'||rng.next()<(move.crouch??(move.fire==='reverse'?work.dip??0:0))||!!work.bob&&this.beat%2===0||s.crouch==='spray'&&axis.distance<CLOSE;
    const burst=this.finishing?s.spray!.burst:!single&&axis.distance>CLOSE?work.burst:undefined;
    this.burst=burst?Math.round(rng.range(burst[0],burst[1])):null;this.patience=PATIENCE*rng.range(.8,1.2);this.fired=false;
    if(this.room>=MIN_ROOM)this.stage='strafe';else this.stand(ctx);
  }
  private get strafing(){return this.stage==='strafe';}
  private stand(ctx:FootworkContext){this.stage='shoot';this.stoppedAt=ctx.time;this.fired=false;}
  private fight(body:StyleBody,ctx:FootworkContext,world:StyleWorld):BotOrder{
    const {time}=ctx;
    if(!ctx.seen)return this.lost(body,ctx);
    this.lostAt=-1;this.spot={x:body.position.x,y:body.position.y,z:body.position.z};this.line=this.lateral(body.position,ctx.face);
    const axis=this.axis(body,ctx),s=this.style,v=body.velocity.x*axis.lx+body.velocity.z*axis.lz,speed=Math.hypot(body.velocity.x,body.velocity.z);
    // Out of rounds: behind cover if there is any, else keep strafing until it is loaded.
    if(ctx.reload>.7&&this.cover&&this.leave(body,ctx))return this.toCover(body,ctx);
    const {fire}=this.move,left=ctx.shotAt+this.timing-time,along=(dir:number):BotOrder=>{
      const press=s.advance>0&&axis.distance>s.minDistance+.5?s.advance:0;
      return{x:axis.lx*dir+axis.fx*press,z:axis.lz*dir+axis.fz*press,crouch:this.crouched&&(fire==='duck'||this.stage!=='strafe')||time<this.dipUntil};};
    if(this.stage==='strafe'){
      const rel=((body.position.x-this.centre.x)*axis.lx+(body.position.z-this.centre.z)*axis.lz)*this.dir;
      const edge=this.travelled+brakeDistance(speed)>=this.room-.05||rel+brakeDistance(speed)*.5>=s.leash||this.blocked>.05;
      if(fire==='duck'){if(edge||time>=this.legEnds)this.open(body,ctx,world,axis);return along(this.dir);}
      // Timed backwards from the shot: brake so that the speed is under the deadzone when it can go.
      const need=brakeSeconds(speed,ctx.deadzone*.9,this.counter);
      if(ctx.reacted&&time>=this.legMin&&left<=need+ctx.dt||edge||time>=this.legEnds&&left<need+.16){
        this.stage='brake';if(fire==='reverse'){this.dir=-this.dir;if(this.crouched)this.dipUntil=time+this.rng.range(.2,.32);}
      }
      // The gun is not ready for a while: turn and keep moving.
      else if(time>=this.legEnds)this.open(body,ctx,world,axis);
      // A hitch: the keys come up for a moment, as if to stop and shoot, and the same way it goes on.
      if(this.strafing)return time>=this.hitch&&time<this.hitch+HITCH?this.halt(body):along(this.dir);
    }
    if(fire==='reverse'){
      // The other key all the way: one shot goes while the speed passes through the deadzone.
      if(v*this.dir>ctx.deadzone)this.open(body,ctx,world,axis,true);
      return along(this.dir);
    }
    if(this.stage==='brake'){
      if(speed>(fire==='graze'?ctx.deadzone*.92:.4))return{...this.halt(body,this.counter),crouch:this.crouched};
      this.stand(ctx);
    }
    // Standing (or sliding out) to shoot.
    const waited=time-this.stoppedAt,gap=ctx.shotAt-time;
    const done=this.fired?!ctx.bursting&&gap>(fire==='graze'?0:STRAFE_GAP):ctx.reacted&&(gap>STRAFE_GAP+.12||waited>this.patience);
    if(!done)return{x:0,z:0,crouch:this.crouched};
    // A burst is over. Sometimes the next beat starts behind cover.
    const hurt=time-ctx.hitAt<HURT,chance=ctx.weapon==='operator'?.75:this.work.cover*(hurt?2.2:1);
    if(this.fired&&this.cover&&chance>0&&this.rng.next()<chance&&this.leave(body,ctx))return this.toCover(body,ctx);
    this.open(body,ctx,world,axis);
    return this.strafing?along(this.dir):{x:0,z:0,crouch:this.crouched};
  }
  /** Steps back behind cover if that is a short way. */
  private leave(body:StyleBody,ctx:FootworkContext){
    const p=this.at(this.home,this.push,ctx.face),d=Math.hypot(p.x-body.position.x,p.z-body.position.z);if(d>4.5||d<.5)return false;
    this.phase='return';this.escapeUntil=ctx.time+.35+d/ctx.runSpeed;this.jiggle=false;this.jigglesLeft=0;this.blocked=0;return true;
  }
  /** Lost sight: back to where the player was in view, wait there with the crosshair on it, then break off. */
  private lost(body:StyleBody,ctx:FootworkContext):BotOrder{
    if(this.lostAt<0){this.lostAt=ctx.time;this.patience=this.rng.range(.75,1.3);}
    if(ctx.time-this.lostAt<this.patience){this.stand(ctx);return this.goTo(body,this.spot.x,this.spot.z);}
    this.lostAt=-1;
    // The default defender takes its angle again, swings from cover, or moves: never the same spot for certain.
    if(this.id||this.cover&&this.rng.next()<.4)this.phase='return';else{this.phase='hold';this.until=ctx.time+this.rng.range(1,2.5);this.listened=true;this.wantsPost=true;}
    return this.halt(body);
  }
}
