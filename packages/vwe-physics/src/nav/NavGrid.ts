import type {Vec3Like} from '../math/vec3';
import {surfaceHeight,type Obstacle} from '../world/obstacle';
import {staticBroadphaseFor} from '../world/broadphase';
import {standingSpace} from '../world/space';
import {BODY_HEIGHT as HEIGHT,WALK_RISE as RISE,roomOn} from './ground';

/**
 * Whole-map paths for bodies that go looking for something. A grid of places a body can stand, joined where it can walk
 * from one to the next, and only the part that the player's start belongs to. localRoute reaches a few
 * metres; this one reaches across the map.
 * Built once per map from its collision, with whole-number path costs, so every computer finds the same path.
 */
export const NAV_STEP=.8;
/** A little wider than a bot (0.3 m), so a path never scrapes a wall. */
const CLEARANCE=.36,CHECK=.2;
const STRAIGHT=5,DIAGONAL=7,/** More than the cells of any map. */CELLS=1<<20;
const NEIGHBOURS=[[1,0,STRAIGHT],[-1,0,STRAIGHT],[0,1,STRAIGHT],[0,-1,STRAIGHT],[1,1,DIAGONAL],[1,-1,DIAGONAL],[-1,1,DIAGONAL],[-1,-1,DIAGONAL]] as const;
const near:number[]=[],found:Obstacle[]=[];
const copy=(p:Vec3Like):Vec3Like=>({x:p.x,y:p.y,z:p.z});
export class NavGrid {
  readonly columns:number;readonly rows:number;
  private readonly left:number;private readonly top:number;
  /** Floor height of a cell; NaN where nobody can stand or get to. */
  private readonly floor:Float64Array;
  /** One bit per entry of NEIGHBOURS. */
  private readonly links:Uint8Array;
  // Scratch space of `path`: `stamp` tells this search's values from old ones.
  private readonly cost:Int32Array;private readonly from:Int32Array;private readonly stamp:Int32Array;private readonly closed:Uint8Array;
  private readonly heap:number[]=[];private search=0;
  constructor(private readonly obstacles:readonly Obstacle[],bounds:readonly number[],start:Vec3Like){
    const [left,top,width,depth]=bounds;
    this.left=left;this.top=top;this.columns=Math.floor(width/NAV_STEP)+1;this.rows=Math.floor(depth/NAV_STEP)+1;
    const n=this.columns*this.rows;
    this.floor=new Float64Array(n).fill(NaN);this.links=new Uint8Array(n);
    this.cost=new Int32Array(n);this.from=new Int32Array(n);this.stamp=new Int32Array(n);this.closed=new Uint8Array(n);
    for(let i=0;i<n;i++){const y=this.standAt(this.x(i),this.z(i));if(y!==null)this.floor[i]=y;}
    for(let i=0;i<n;i++)this.link(i);
    this.keepConnected(start);
  }
  private x(i:number){return this.left+(i%this.columns)*NAV_STEP;}
  private z(i:number){return this.top+Math.floor(i/this.columns)*NAV_STEP;}
  private at(i:number):Vec3Like{return{x:this.x(i),y:this.floor[i],z:this.z(i)};}
  /** Height a body can stand at here: the ground if it is free, else the highest top. */
  private standAt(x:number,z:number):number|null{
    if(standingSpace(this.obstacles,{x,y:0,z},CLEARANCE)&&!this.rampAt(x,z))return 0;
    let best:number|null=null;
    for(const o of this.around(x,z,.001)){
      if(o.kind!=='cover'&&!o.ramp)continue;
      const y=surfaceHeight(o,x,z);if((best===null||y>best)&&this.fits(o,x,y,z))best=y;
    }
    return best;
  }
  private fits(o:Obstacle,x:number,y:number,z:number){return roomOn(this.obstacles,o,{x,y,z},CLEARANCE);}
  private rampAt(x:number,z:number){return this.around(x,z,.001).some(o=>!!o.ramp);}
  /** Obstacles over a square, in authored order. The list is reused by the next call. */
  private around(x:number,z:number,reach:number):readonly Obstacle[]{
    const {obstacles}=this,index=staticBroadphaseFor(obstacles),n=index?index.queryAabbInto(x-reach,-Infinity,z-reach,x+reach,Infinity,z+reach,near):obstacles.length;
    found.length=0;
    for(let i=0;i<n;i++){const o=obstacles[index?near[i]:i],{min,max}=o.box;if(x+reach>=min.x&&x-reach<=max.x&&z+reach>=min.z&&z-reach<=max.z)found.push(o);}
    return found;
  }
  /** The floor next to height `y`, as groundNear finds it for a walking body. */
  private step(x:number,z:number,y:number):number|null{
    let best:number|null=y<=RISE&&standingSpace(this.obstacles,{x,y:0,z},CLEARANCE)?0:null;
    for(const o of this.around(x,z,.001)){
      if(o.kind!=='cover'&&!o.ramp)continue;
      const top=surfaceHeight(o,x,z);
      if(Math.abs(top-y)<=RISE&&(best===null||top>best)&&this.fits(o,x,top,z))best=top;
    }
    return best;
  }
  /** A body can walk straight from `a` to `b`. */
  clear(a:Vec3Like,b:Vec3Like):boolean{
    const dx=b.x-a.x,dz=b.z-a.z,n=Math.max(1,Math.ceil(Math.sqrt(dx*dx+dz*dz)/CHECK));let y=a.y;
    for(let k=1;k<=n;k++){const next=this.step(a.x+dx*k/n,a.z+dz*k/n,y);if(next===null)return false;y=next;}
    return Math.abs(y-b.y)<=RISE;
  }
  private neighbour(i:number,k:number){
    const column=i%this.columns+NEIGHBOURS[k][0],row=Math.floor(i/this.columns)+NEIGHBOURS[k][1];
    return column<0||row<0||column>=this.columns||row>=this.rows?-1:row*this.columns+column;
  }
  private link(i:number){
    if(Number.isNaN(this.floor[i]))return;
    const a=this.at(i),open=this.around(a.x,a.z,NAV_STEP+CLEARANCE).every(o=>o.box.min.y>=HEIGHT);
    for(let k=0;k<NEIGHBOURS.length;k++){
      const j=this.neighbour(i,k);if(j<0||Number.isNaN(this.floor[j]))continue;
      if(open||this.clear(a,this.at(j)))this.links[i]|=1<<k;
    }
  }
  /** Only places a bot can reach from the start and come back from stay on the map. */
  private keepConnected(start:Vec3Like){
    const first=this.nearest(start);if(first<0)throw new Error('The start is not a place to stand.');
    const spread=(back:boolean)=>{
      const seen=new Uint8Array(this.floor.length),queue=[first];seen[first]=1;
      for(let q=0;q<queue.length;q++)for(let k=0;k<NEIGHBOURS.length;k++){
        const j=this.neighbour(queue[q],k);if(j<0||seen[j])continue;
        // Entry k^1 is the opposite straight step; the opposite of diagonal k is 11-k.
        const linked=back?this.links[j]&1<<(k<4?k^1:11-k):this.links[queue[q]]&1<<k;
        if(linked){seen[j]=1;queue.push(j);}
      }
      return seen;
    };
    const out=spread(false),back=spread(true);
    for(let i=0;i<this.floor.length;i++)if(!out[i]||!back[i]){this.floor[i]=NaN;this.links[i]=0;}
  }
  /** Cell nearest to a point at about its height, or -1. */
  private nearest(p:Vec3Like):number{
    const column=Math.round((p.x-this.left)/NAV_STEP),row=Math.round((p.z-this.top)/NAV_STEP);let best=-1,distance=Infinity;
    for(let reach=1;reach<=4&&best<0;reach++)for(let r=Math.max(0,row-reach);r<=Math.min(this.rows-1,row+reach);r++)for(let c=Math.max(0,column-reach);c<=Math.min(this.columns-1,column+reach);c++){
      const i=r*this.columns+c;if(Number.isNaN(this.floor[i])||Math.abs(this.floor[i]-p.y)>1)continue;
      const dx=this.x(i)-p.x,dz=this.z(i)-p.z,d=dx*dx+dz*dz;if(d<distance){distance=d;best=i;}
    }
    return best;
  }
  /** The nearest place on the map to stand, or null when there is none within about three metres. */
  place(p:Vec3Like):Vec3Like|null{const i=this.nearest(p);return i<0?null:this.at(i);}
  /** Every place on the map at least `apart` metres from the ones before it. */
  spots(apart:number):Vec3Like[]{
    const list:Vec3Like[]=[];
    for(let i=0;i<this.floor.length;i++){
      if(Number.isNaN(this.floor[i]))continue;const p=this.at(i);
      if(list.every(q=>(q.x-p.x)*(q.x-p.x)+(q.z-p.z)*(q.z-p.z)>=apart*apart))list.push(p);
    }
    return list;
  }
  /** Shortest way over the grid, ends included; null when there is none. Cells near `avoid` cost three times as much. */
  path(a:Vec3Like,b:Vec3Like,avoid?:readonly Vec3Like[]):Vec3Like[]|null{
    const start=this.nearest(a),goal=this.nearest(b);if(start<0||goal<0)return null;
    const mark=++this.search,{cost,from,stamp,closed,heap,columns}=this,goalColumn=goal%columns,goalRow=Math.floor(goal/columns);
    const guess=(i:number)=>{const dx=Math.abs(i%columns-goalColumn),dz=Math.abs(Math.floor(i/columns)-goalRow);return STRAIGHT*Math.max(dx,dz)+(DIAGONAL-STRAIGHT)*Math.min(dx,dz);};
    heap.length=0;stamp[start]=mark;closed[start]=0;cost[start]=0;from[start]=-1;this.push(start,guess(start));
    while(heap.length){
      const i=this.pop();if(closed[i])continue;closed[i]=1;
      if(i===goal){
        const path:Vec3Like[]=[];for(let at=goal;at>=0;at=from[at])path.push(this.at(at));
        return path.reverse();
      }
      for(let k=0;k<NEIGHBOURS.length;k++){
        if(!(this.links[i]&1<<k))continue;
        const j=this.neighbour(i,k);if(stamp[j]===mark&&closed[j])continue;
        const next=cost[i]+NEIGHBOURS[k][2]*(avoid&&this.close(j,avoid)?3:1);
        if(stamp[j]===mark&&next>=cost[j])continue;
        stamp[j]=mark;closed[j]=0;cost[j]=next;from[j]=i;this.push(j,next+guess(j));
      }
    }
    return null;
  }
  private close(i:number,avoid:readonly Vec3Like[]){const x=this.x(i),z=this.z(i);return avoid.some(p=>(p.x-x)*(p.x-x)+(p.z-z)*(p.z-z)<9);}
  /** Heap of estimate and cell in one number: the lower estimate first, then the lower cell. */
  private push(i:number,estimate:number){
    const {heap}=this,key=estimate*CELLS+i;let at=heap.length;heap.push(key);
    while(at>0){const up=(at-1)>>1;if(heap[up]<=key)break;heap[at]=heap[up];at=up;}
    heap[at]=key;
  }
  private pop(){
    const {heap}=this,first=heap[0]%CELLS,key=heap.pop()!,n=heap.length;if(!n)return first;
    let at=0;
    for(;;){let next=2*at+1;if(next>=n)break;if(next+1<n&&heap[next+1]<heap[next])next++;if(heap[next]>=key)break;heap[at]=heap[next];at=next;}
    heap[at]=key;return first;
  }
}

/** Straightens a grid path a little at a time: one walking check a step, so that no tick pays for a whole path. */
export class PathSmoother {
  private readonly corners:Vec3Like[];private anchor=0;private reach:number;
  constructor(private readonly path:readonly Vec3Like[]){this.corners=[copy(path[0])];this.reach=Math.min(SMOOTH_REACH,path.length-1);}
  /** The finished path without its first point, or null while there is still something to check. */
  step(grid:NavGrid):Vec3Like[]|null{
    const last=this.path.length-1;if(this.anchor>=last)return this.corners.slice(1);
    const to=this.anchor+this.reach;
    if(this.reach<=1||grid.clear(this.path[this.anchor],this.path[to])){
      this.anchor+=Math.max(1,this.reach);this.corners.push(copy(this.path[this.anchor]));this.reach=Math.min(SMOOTH_REACH,last-this.anchor);
    }else this.reach=this.reach>>1;
    return this.anchor>=last?this.corners.slice(1):null;
  }
}
const SMOOTH_REACH=12;
