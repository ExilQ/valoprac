import type {Vec3} from '../../engine/types';

/**
 * 13.23 hold practice: where the angles of a hold arena are. Everything is read from the arena's own rows
 * (config/mapCourses.ts): row HOLD_WALL_ROW is the wall the bot waits behind, and each booth is
 * BOOTH_CELLS wide with one cell of divider between booths. The player always looks north (-z) at the wall.
 */
export const HOLD_WALL_ROW=2,BOOTH_CELLS=6;
export type HoldAngle='edge'|'both'|'door';
export interface HoldEdge {
  angle:HoldAngle;booth:number;
  /** The corner the bot comes round, and which way it steps into the open (+1 = east, the player's right). */
  x:number;side:1|-1;
  /** Metres of wall behind the corner, and of open lane past it. */
  cover:number;open:number;
  /** Where the player stands across the booth, before the per-round offset, and the booth's walls. */
  stand:number;left:number;right:number;
  /** Height of the deck the bot's lane lies on; absent on the ground. */floor?:number;
}
export interface HoldArena {edges:HoldEdge[];/** Wall faces: `near` toward the player. */near:number;far:number;
  /** Middle of the lane the bot walks along, and the line the player starts on. */
  lane:number;start:number;
  /** Arenas with a changing distance: nearest and furthest line (z) a round may start on. */starts?:readonly [number,number];}

export function holdArena(spec:{rows:readonly string[];cell:number;height?:number;holdDepth?:readonly [number,number]}):HoldArena{
  const {rows,cell}=spec,width=rows[0].length,depth=rows.length;
  // Same coordinates as buildCourse (engine/tactical/courseLevel.ts).
  const x=(column:number)=>(column-(width-1)/2)*cell,z=(row:number)=>5+(row-depth+1)*cell,wall=rows[HOLD_WALL_ROW],edges:HoldEdge[]=[];
  for(let first=0,booth=0;first+BOOTH_CELLS<=width;first+=BOOTH_CELLS+1,booth++){
    const tiles=wall.slice(first,first+BOOTH_CELLS),left=x(first)-cell/2,right=x(first+BOOTH_CELLS-1)+cell/2;
    // A doorway is an opening with wall on both sides; two sides to come from is wall with an opening on both.
    const angle:HoldAngle=/^#+\.+#+$/.test(tiles)?'door':/^\.+#+\.+$/.test(tiles)?'both':'edge';
    const found:HoldEdge[]=[];
    for(let i=1;i<tiles.length;i++){
      if(tiles[i-1]===tiles[i])continue;
      const side:1|-1=tiles[i]==='.'?1:-1,run=(from:number,step:number,tile:string)=>{let n=0;for(let k=from;tiles[k]===tile;k+=step)n++;return n*cell;};
      found.push({angle,booth,x:x(first+i)-cell/2,side,cover:side===1?run(i-1,-1,'#'):run(i,1,'#'),open:side===1?run(i,1,'.'):run(i-1,-1,'.'),stand:0,left,right});
    }
    const stand=found.reduce((sum,edge)=>sum+edge.x,0)/found.length;
    const floor=rows[HOLD_WALL_ROW-1][first]==='H'?spec.height??0:0;
    for(const edge of found)edges.push({...edge,stand,...(floor?{floor}:{})});
  }
  const near=z(HOLD_WALL_ROW)+cell/2;
  return{edges,near,far:near-cell,lane:z(HOLD_WALL_ROW-1),start:z(rows.findIndex(row=>row.includes('S'))),
    ...(spec.holdDepth?{starts:[near+spec.holdDepth[0],near+spec.holdDepth[1]] as const}:{})};
}

/** How far past its corner (m, into the open) the bot's lane first comes into view from `eye`: the line past the
 * wall touches its near or its far corner, whichever hides more. */
export function sightLimit(edge:Pick<HoldEdge,'x'|'side'>,arena:Pick<HoldArena,'near'|'far'>,eye:Pick<Vec3,'x'|'z'>,depth:number):number{
  const past=(corner:number)=>(eye.x+(edge.x-eye.x)*((depth-eye.z)/(corner-eye.z))-edge.x)*edge.side;
  return Math.max(past(arena.near),past(arena.far));
}
