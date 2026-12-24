import {CircleGeometry,Group,Mesh,MeshBasicMaterial,RingGeometry} from 'three';
import {courseFor} from '../../config/mapCourses';
import {holdArena,sightLimit,type HoldArena} from '../../training/hold/holdArena';
import {idealGap,roundCue} from '../../training/hold/holdCoach';
import type {Simulation} from '../simulation/Simulation';

/** Rounds of the learning program that always show the spot; later it comes back only after a miss. */
export const GUIDED_ROUNDS=6;
const RING=.24,LINE=.05,/** Dark edge that keeps the marks readable on bright and dark walls. */EDGE=.025,/** Dot radius per metre of distance, so it looks the same size everywhere. */DOT=.009;

/**
 * Marks in the hold arena, for display only: never part of collision, targets, shots or the replay checksum.
 * While the player waits (learning program): a ring on the spot to hold. Between rounds: a dot where the
 * crosshair was when the bot came into view, and the ring where it should have been.
 */
export class HoldMarks {
  readonly root=new Group();
  private readonly arena:HoldArena|null;
  private readonly ringGeometry=new RingGeometry(RING-LINE,RING,48);private readonly dotGeometry=new CircleGeometry(1,24);
  private readonly ringEdgeGeometry=new RingGeometry(RING-LINE-EDGE,RING+EDGE,48);private readonly dotEdgeGeometry=new CircleGeometry(1.45,24);
  private readonly edgeMaterial=new MeshBasicMaterial({color:0x06120e,transparent:true,opacity:.7,depthTest:false,depthWrite:false,toneMapped:false,fog:false});
  private readonly ringMaterial=new MeshBasicMaterial({color:0x2cf5a0,transparent:true,opacity:1,depthTest:false,depthWrite:false,toneMapped:false,fog:false});
  private readonly dotMaterial=new MeshBasicMaterial({color:0xff3fa0,transparent:true,opacity:1,depthTest:false,depthWrite:false,toneMapped:false,fog:false});
  readonly ring=new Mesh(this.ringGeometry,this.ringMaterial);readonly dot=new Mesh(this.dotGeometry,this.dotMaterial);
  constructor(map:string){
    const course=courseFor(map);this.arena=course&&'hold' in course?holdArena(course):null;
    this.root.name='hold practice marks · no gameplay collision';
    // Dark edges first, then the marks, then the dot on top.
    const ringEdge=new Mesh(this.ringEdgeGeometry,this.edgeMaterial),dotEdge=new Mesh(this.dotEdgeGeometry,this.edgeMaterial);
    ringEdge.renderOrder=40;this.ring.renderOrder=41;dotEdge.renderOrder=42;
    this.dot.renderOrder=43;this.ring.add(ringEdge);this.dot.add(dotEdge);this.root.add(this.ring,this.dot);this.root.visible=false;
  }
  update(sim:Simulation){
    const {hold,movement:m}=sim,{arena}=this;this.root.visible=false;
    if(!hold||!arena)return;
    const {plan,record:{rounds,program}}=hold,ideal=idealGap(rounds),last=rounds.at(-1);
    const guide=program==='learn'&&hold.waiting&&(rounds.length<GUIDED_ROUNDS||!!last&&!roundCue(last,ideal).good),review=hold.between&&!!last?.sample.held;
    if(!guide&&!review)return;
    const eye={x:m.position.x,z:m.position.z},{edge}=plan,limit=sightLimit(edge,arena,eye,arena.lane);
    const put=(mark:Mesh,gap:number,height:number)=>mark.position.set(edge.x+edge.side*(limit+gap),hold.headHeight+height,arena.lane);
    this.root.visible=true;put(this.ring,ideal,0);this.dot.visible=review;
    if(review&&last?.sample.held){const {gap,height}=last.sample.held;put(this.dot,gap,height);this.dot.scale.setScalar(DOT*Math.abs(eye.z-arena.lane));}
  }
  dispose(){this.root.removeFromParent();this.ringGeometry.dispose();this.dotGeometry.dispose();
    this.ringEdgeGeometry.dispose();this.dotEdgeGeometry.dispose();this.edgeMaterial.dispose();this.ringMaterial.dispose();this.dotMaterial.dispose();this.root.clear();}
}
