import {Vector3} from 'three';
import type {Simulation} from '../../engine/simulation/Simulation';
import {emptyInput,type InputState} from '../../engine/types';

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
