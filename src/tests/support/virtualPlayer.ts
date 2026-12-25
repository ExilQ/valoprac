import {Vector3} from 'three';
import {levelFor,standingSpace,visibleBetween} from '../../engine/tactical/levels';
import type {Simulation} from '../../engine/simulation/Simulation';
import {smokeBetween} from '../../engine/tactical/smoke';
import {emptyInput,type InputState} from '../../engine/types';
import {navGridFor} from '../../training/squad/NavGrid';

/** How good a scripted player is. Angles in degrees, times in seconds. */
export interface PlayerSkill {
  /** Spread of the aim around the head when it fires. */
  aim:number;
  /** Time from seeing a target to the shot, and between shots. */
  react:number;
  /** Share of shots fired before the stop is complete. */
  early:number;
  /** Share of the recoil it leaves uncorrected, and the wobble of the hand while spraying. */
  recoil:number;
  /** Spread of the aim while following a moving head. */
  follow:number;
}
export const PLAYERS={
  beginner:{aim:.75,react:.62,early:.45,recoil:.75,follow:1.1},
  middle:{aim:.45,react:.46,early:.28,recoil:.5,follow:.62},
  strong:{aim:.27,react:.34,early:.15,recoil:.25,follow:.36},
} satisfies Record<string,PlayerSkill>;

const DEG=Math.PI/180,wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
/** A scripted player for the timed modes: it looks at the nearest head with human-sized errors and delays. */
export class VirtualPlayer {
  private k:number;private target=-1;private generation=-1;private fireAt=0;private ex=0;private ey=0;
  private wx=0;private wy=0;private seen=new Map<number,{at:number;x:number;v:number}[]>();
  private side=1;private phase:'run'|'stop'='run';private until=0;private rest=0;private hold=0;
  constructor(readonly sim:Simulation,seed:number,readonly skill:PlayerSkill){this.k=seed*7919%2147483646+1;}
  private u(){this.k=this.k*48271%2147483647;return this.k/2147483647;}
  private g(){return Math.sqrt(-2*Math.log(this.u()+1e-12))*Math.cos(2*Math.PI*this.u());}
  private lookAt(p:{x:number;y:number;z:number},ex=0,ey=0,recoil=0){
    const m=this.sim.movement,dx=p.x-m.position.x,dy=p.y-(m.position.y+m.eyeHeight),dz=p.z-m.position.z;
    const r=this.sim.weapon.recoil;
    this.sim.yaw+=wrap(Math.atan2(-dx,-dz)+(ex-recoil*r.yaw)*DEG-this.sim.yaw);
    this.sim.pitch=Math.atan2(dy,Math.hypot(dx,dz))+(ey-recoil*r.pitch)*DEG;
  }
  private head(i:number){return this.sim.targets[i].headPosition(new Vector3());}
  private nearest(){
    let best=-1,angle=Infinity;
    for(const t of this.sim.targets){if(!t.enabled||!t.active)continue;const h=this.head(t.id),p=this.sim.movement.position;
      const a=Math.abs(wrap(Math.atan2(p.x-h.x,p.z-h.z)-this.sim.yaw));if(a<angle){angle=a;best=t.id;}}
    return best;
  }
  input():InputState{
    const mode=this.sim.mode;
    return mode==='tracking'?this.follow():mode==='spray'?this.spray():this.tap(mode==='braking');
  }
  /** Taps heads one shot at a time; in the braking mode it runs sideways and stops before each shot. */
  private tap(brake:boolean):InputState{
    const {sim,skill}=this,input=emptyInput(),now=sim.time;
    if(brake){
      if(this.phase==='run'){input.strafe=this.side;
        if(now>=this.until){this.phase='stop';this.hold=now+(this.u()<skill.early?.02+.05*this.u():.16+.1*this.u());this.rest=now+.45+.2*this.u();}}
      else if(now>=this.rest){this.phase='run';this.side*=-1;this.until=now+.45+.25*this.u();}
      else if(now<this.hold&&sim.movement.speed>.6)input.strafe=-this.side;
    }
    const current=sim.targets[this.target];
    if(!current?.active||current.generation!==this.generation){
      this.target=this.nearest();this.generation=sim.targets[this.target]?.generation??-1;this.aimAgain(now+skill.react*(1+.18*this.g()));}
    if(this.target<0)return input;
    this.lookAt(this.head(this.target),this.ex,this.ey,1);
    if(brake?this.phase==='stop'&&this.hold>0&&now>=this.hold:now>=this.fireAt){
      input.fire=true;input.firePresses=1;this.hold=0;this.aimAgain(now+Math.max(.32,skill.react*.8*(1+.18*this.g())));}
    return input;
  }
  private aimAgain(at:number){this.fireAt=at;this.ex=this.g()*this.skill.aim;this.ey=this.g()*this.skill.aim;}
  /** Follows the nearest head with the player's delay and a slowly wandering error. */
  private follow():InputState{
    const {sim,skill}=this,now=sim.time,delay=skill.react*.55;
    for(const t of sim.targets){const list=this.seen.get(t.id)??[];list.push({at:now,x:t.position.x,v:t.velocity.x});while(list.length>1&&list[1].at<=now-delay)list.shift();this.seen.set(t.id,list);}
    if(!sim.targets[this.target]?.active||now>=this.until){this.target=this.nearest();this.until=now+12;}
    const k=1/120/.18;this.wx+=-this.wx*k+skill.follow*Math.sqrt(2*k)*this.g();this.wy+=-this.wy*k+.6*skill.follow*Math.sqrt(2*k)*this.g();
    if(this.target<0)return emptyInput();
    const old=this.seen.get(this.target)![0],h=this.head(this.target);
    // Where the head would be if it had kept the motion last seen: turns are noticed late.
    this.lookAt({x:old.x+old.v*(now-old.at),y:h.y,z:h.z},this.wx,this.wy);
    return emptyInput();
  }
  /** Empties magazines at the middle of the wall, taking out most of the recoil. */
  private spray():InputState{
    const {sim,skill}=this,input=emptyInput(),w=sim.weapon,now=sim.time;
    const k=1/120/.12;this.wx+=-this.wx*k+skill.recoil*.9*Math.sqrt(2*k)*this.g();this.wy+=-this.wy*k+skill.recoil*.9*Math.sqrt(2*k)*this.g();
    this.lookAt({x:0,y:1.64,z:-30},this.wx,this.wy,1-skill.recoil);
    if(w.reloadingUntil!==null){this.until=now+.5;return input;}
    if(now>=this.until){input.fire=true;if(!this.hold){input.firePresses=1;this.hold=1;}}else this.hold=0;
    return input;
  }
}
export function playToEnd(sim:Simulation,seed:number,skill:PlayerSkill){
  const player=new VirtualPlayer(sim,seed,skill);sim.running=true;
  for(let i=0;i<120*900&&!sim.completed&&sim.running;i++)sim.step(1/120,player.input());
  return sim.snapshot();
}

/** A scripted opponent for the bot duel: it stands where it can be found, keeps the crosshair where it saw or heard the
 * bot last, and answers with the same human-sized delays and errors. It never moves, so it is a weak duelist for its aim. */
export class VirtualDuelist {
  private k:number;private life=-1;private seenAt=-1;private lostAt=-1;private fireAt=0;private ex=0;private ey=0;private listenAt=0;private look={x:0,y:1.6,z:0};
  constructor(readonly sim:Simulation,seed:number,readonly skill:Pick<PlayerSkill,'aim'|'react'>){this.k=seed*7919%2147483646+1;}
  private u(){this.k=this.k*48271%2147483647;return this.k/2147483647;}
  private g(){return Math.sqrt(-2*Math.log(this.u()+1e-12))*Math.cos(2*Math.PI*this.u());}
  private aimAgain(at:number,spread=1){this.fireAt=at;this.ex=this.g()*this.skill.aim*spread;this.ey=this.g()*this.skill.aim*spread;}
  /** Call before every step. `places` are the open spots it takes in turn, a new one each round. */
  input(places:readonly {x:number;z:number}[]):InputState{
    const {sim,skill}=this,input=emptyInput(),bot=sim.targets[0],m=sim.movement,now=sim.time;
    if(sim.lifeGeneration!==this.life){this.life=sim.lifeGeneration;this.seenAt=this.lostAt=-1;const p=places[this.life%places.length];
      m.position.set(p.x,m.position.y,p.z);m.previous.copy(m.position);this.look={x:bot.position.x,y:1.6,z:bot.position.z};}
    const head=bot.headPosition(new Vector3()),eye={x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z};
    if(bot.active&&visibleBetween(sim.obstacles,eye,head)){
      if(this.seenAt<0){this.seenAt=now;this.aimAgain(now+skill.react*Math.max(.6,1+.18*this.g()),2);}
      this.lostAt=now;if(now>=this.seenAt+skill.react*.6)this.look={x:head.x,y:head.y,z:head.z};
    }else if(now-this.lostAt>.25){this.seenAt=-1;
      // Running steps are heard: the crosshair goes to about where they come from.
      if(now>=this.listenAt){this.listenAt=now+.3+skill.react*.5;const b=bot.position,far=Math.hypot(b.x-m.position.x,b.z-m.position.z);
        if(far<18&&Math.hypot(bot.velocity.x,bot.velocity.z)>3){const off=skill.aim*far*.12;this.look={x:b.x+this.g()*off,y:1.6,z:b.z+this.g()*off};}}}
    const dx=this.look.x-eye.x,dy=this.look.y-eye.y,dz=this.look.z-eye.z,r=sim.weapon.recoil;
    sim.yaw+=wrap(Math.atan2(-dx,-dz)+(this.ex-.4*r.yaw)*DEG-sim.yaw);sim.pitch=Math.atan2(dy,Math.hypot(dx,dz))+(this.ey-.4*r.pitch)*DEG;
    if(this.seenAt>=0&&now>=this.fireAt){input.fire=true;input.firePresses=1;this.aimAgain(now+Math.max(.17,skill.react*.45*(1+.18*this.g())));}
    return input;
  }
}
/** Open spots of a duel arena near the player's side, from which the bot's start is not in view. */
export function openPlaces(sim:Simulation){
  const {spawn}=sim.level!,bot=sim.targets[0].position,out:{x:number;z:number}[]=[];
  for(const back of [0,.12,.25])for(let x=-7;x<=7;x+=1.75){
    const p={x:spawn.x+x,y:spawn.y,z:spawn.z+(bot.z-spawn.z)*back};
    if(standingSpace(sim.obstacles,p,.4)&&!visibleBetween(sim.obstacles,{...p,y:1.6},{x:bot.x,y:1.6,z:bot.z}))out.push(p);
  }
  return out;
}

/** A scripted player for clutch rounds. It holds the place a round starts at, or steps back out of view after a kill, and
 * fights whoever it sees first with the same human-sized delays and errors as the duelist. */
export class VirtualClutcher {
  private k:number;private life=-1;private target=-1;protected seenAt=-1;private lostAt=-1;private fireAt=0;private ex=0;private ey=0;
  protected listenAt=0;private hurtAt=-1;private health=150;protected look={x:0,y:1.6,z:0};
  constructor(readonly sim:Simulation,seed:number,readonly skill:Pick<PlayerSkill,'aim'|'react'>){this.k=seed*7919%2147483646+1;}
  private u(){this.k=this.k*48271%2147483647;return this.k/2147483647;}
  private g(){return Math.sqrt(-2*Math.log(this.u()+1e-12))*Math.cos(2*Math.PI*this.u());}
  private aimAgain(at:number,spread=1){this.fireAt=at;this.ex=this.g()*this.skill.aim*spread;this.ey=this.g()*this.skill.aim*spread;}
  protected sees(eye:{x:number;y:number;z:number},head:Vector3){return visibleBetween(this.sim.obstacles,eye,head);}
  input():InputState{
    const {sim,skill}=this,input=emptyInput(),m=sim.movement,now=sim.time,eye={x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z};
    if(sim.lifeGeneration!==this.life){this.life=sim.lifeGeneration;this.target=-1;this.seenAt=-1;this.look={x:eye.x-Math.sin(sim.yaw)*8,y:eye.y,z:eye.z-Math.cos(sim.yaw)*8};}
    const heads=sim.targets.filter(t=>t.enabled&&t.active).map(t=>({t,head:t.headPosition(new Vector3())})).filter(b=>this.sees(eye,b.head));
    const current=heads.find(b=>b.t.id===this.target)??heads.sort((a,b)=>a.head.distanceTo(eye as Vector3)-b.head.distanceTo(eye as Vector3))[0];
    if(current){
      if(this.target!==current.t.id||this.seenAt<0){this.target=current.t.id;this.seenAt=now;this.aimAgain(now+skill.react*Math.max(.6,1+.18*this.g()),2);}
      this.lostAt=now;if(now>=this.seenAt+skill.react*.6)this.look={x:current.head.x,y:current.head.y,z:current.head.z};
    }else if(now-this.lostAt>.25){this.seenAt=-1;this.target=-1;
      // Hit from somewhere else: turns to where the shot came from.
      const {health,shots}=sim.defenders!;if(health<this.health&&this.hurtAt<0)this.hurtAt=now;this.health=health;
      const from=shots.at(-1)?.origin;if(this.hurtAt>=0&&now>=this.hurtAt+skill.react*.6&&from){this.hurtAt=-1;this.listenAt=now+.8;this.look={x:from.x,y:from.y,z:from.z};}
      if(now>=this.listenAt){this.listenAt=now+.3+skill.react*.5;
        let near=18;for(const t of sim.targets){const far=t.position.distanceTo(m.position);if(t.enabled&&t.active&&far<near&&Math.hypot(t.velocity.x,t.velocity.z)>3){
          near=far;const off=skill.aim*far*.12;
          this.look={x:t.position.x+this.g()*off,y:t.position.y+1.6,z:t.position.z+this.g()*off};}}}}
    const dx=this.look.x-eye.x,dy=this.look.y-eye.y,dz=this.look.z-eye.z,r=sim.weapon.recoil;
    sim.yaw+=wrap(Math.atan2(-dx,-dz)+(this.ex-.4*r.yaw)*DEG-sim.yaw);sim.pitch=Math.atan2(dy,Math.hypot(dx,dz))+(this.ey-.4*r.pitch)*DEG;
    if(this.seenAt>=0&&now>=this.fireAt){input.fire=true;input.firePresses=1;this.aimAgain(now+Math.max(.17,skill.react*.45*(1+.18*this.g())));}
    return input;
  }
}

/** The same player in site rounds: watches both ways in, or runs to the beacon, stops for whoever it sees, and switches it off. */
export class VirtualSitePlayer extends VirtualClutcher {
  private path:{x:number;y:number;z:number}[]=[];private corner=0;private round=-1;private turnAt=0;private way=0;
  override input():InputState{
    const {sim}=this,site=sim.site!,m=sim.movement,at=m.position,now=sim.time;
    if(sim.lifeGeneration!==this.round){this.round=sim.lifeGeneration;this.corner=0;this.turnAt=now;
      this.path=site.defending?[]:navGridFor(levelFor(sim.practiceMap)!).path({x:at.x,y:at.y,z:at.z},site.beacon)??[];}
    const input=super.input();if(this.seenAt>=0)return input;
    if(site.defending){
      if(now>=this.turnAt&&now>=this.listenAt-.1){this.turnAt=now+2.4;this.way=1-this.way;const [x,,z]=site.site.ways[this.way].at;this.look={x,y:at.y+1.6,z};}
      return input;
    }
    if(Math.hypot(site.beacon.x-at.x,site.beacon.z-at.z)<1.1){input.use=true;return input;}
    while(this.corner<this.path.length-1&&Math.hypot(this.path[this.corner].x-at.x,this.path[this.corner].z-at.z)<.7)this.corner++;
    const to=this.path[this.corner];if(!to)return input;
    const ahead=this.path[Math.min(this.path.length-1,this.corner+3)];
    if(now>=this.turnAt){this.turnAt=now+.3;if(Math.hypot(ahead.x-at.x,ahead.z-at.z)>.8)this.look={x:ahead.x,y:at.y+1.6,z:ahead.z};}
    const dx=to.x-at.x,dz=to.z-at.z,d=Math.hypot(dx,dz)||1,s=Math.sin(sim.yaw),c=Math.cos(sim.yaw),forward=(-dx*s-dz*c)/d,side=(dx*c-dz*s)/d;
    input.forward=forward>.38?1:forward<-.38?-1:0;input.strafe=side>.38?1:side<-.38?-1:0;
    return input;
  }
}

/** The same player in smoke and flash rounds: it sees no further than the picture shows, turns its back to a flash it heard in time, and cannot aim while it is blind. */
export class VirtualSmokePlayer extends VirtualClutcher {
  private heardAt=-1;private away=false;private home={x:0,y:1.6,z:0};private life2=-1;
  protected override sees(eye:{x:number;y:number;z:number},head:Vector3){
    const {smoke}=this.sim;return !(smoke?.smoke&&smokeBetween(smoke.smoke,eye,head))&&(smoke?.blindAt(this.sim.time)??0)<.5&&super.sees(eye,head);
  }
  override input():InputState{
    const {sim}=this,now=sim.time,at=sim.movement.position,flying=!!sim.smoke?.flying(now);
    if(sim.lifeGeneration!==this.life2){this.life2=sim.lifeGeneration;this.heardAt=-1;this.away=false;this.home={x:at.x-Math.sin(sim.yaw)*8,y:at.y+1.6,z:at.z-Math.cos(sim.yaw)*8};}
    if(flying&&this.heardAt<0)this.heardAt=now;
    const input=super.input();
    if(flying&&now>=this.heardAt+this.skill.react){this.away=true;this.look={x:2*at.x-this.home.x,y:this.home.y,z:2*at.z-this.home.z};this.listenAt=now+.6;}
    else if(this.away&&!flying){this.away=false;this.look={...this.home};}
    return input;
  }
}
