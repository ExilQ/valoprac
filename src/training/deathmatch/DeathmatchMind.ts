import type {DefenderMemory} from '../../engine/tactical/DefenderAI';
import type {Target} from '../../engine/targets/Target';
import type {Vec3} from '../../engine/types';
import {SquadMind,type SquadPlan,type SquadWorld} from '../squad/SquadMind';
import {HINT_SPREAD} from './deathmatchTypes';

/**
 * The bots of a deathmatch (docs/DEATHMATCH.md): everybody for themselves, so nobody tells the others what it noticed.
 * A bot that sets out gets one rough, dated place of the player, or a large map would be mostly walking. After that it only
 * knows what it sees and hears itself.
 */
export class DeathmatchMind extends SquadMind {
  constructor(count:number,plan:SquadPlan,world:SquadWorld,time:number,player:Vec3){
    super(count,plan,world,time);
    this.mates.forEach((_,i)=>this.hint(i,time,player,HINT_SPREAD));
  }
  override think(time:number,targets:readonly Target[],memories:readonly DefenderMemory[]){
    super.think(time,targets,memories);this.messages.length=0;
  }
  comeBack(i:number,time:number,player:Vec3,spread:number){
    this.mates[i]=this.fresh(i,true,time+.3);this.hint(i,time,player,spread);
  }
  private hint(i:number,at:number,player:Vec3,spread:number){
    this.mates[i].own={x:player.x+this.rng.range(-spread,spread),y:player.y,z:player.z+this.rng.range(-spread,spread),at};
  }
}
