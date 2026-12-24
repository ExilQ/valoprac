import {CapsuleGeometry,CircleGeometry,Group,Mesh,MeshBasicMaterial,RingGeometry,SphereGeometry} from 'three';
import type {Simulation} from '../simulation/Simulation';

/** Metres from the eye at which the player's own shots are drawn, and the dot's radius there. */
const AIM_DISTANCE=2.2,AIM_DOT=.022;
/** Ring radius per metre of distance, so a far figure is as easy to find as a near one. */
const RING=.075;
const flat=(color:number,opacity:number)=>new MeshBasicMaterial({color,transparent:true,opacity,depthTest:false,depthWrite:false,toneMapped:false,fog:false});

/**
 * Marks of the hearing drill, for display only: never part of collision, targets, shots or the replay checksum.
 * The player's shot shows as a dot. Once the question is answered, the people who made the sounds show through the wall.
 */
export class ListenMarks {
  readonly root=new Group();
  private readonly body=new CapsuleGeometry(.22,1.05,4,12);private readonly head=new SphereGeometry(.15,14,10);
  private readonly ring=new RingGeometry(.88,1,48);private readonly edge=new RingGeometry(.82,1.06,48);
  private readonly dot=new CircleGeometry(AIM_DOT,20);private readonly dotEdge=new CircleGeometry(AIM_DOT*1.5,20);
  private readonly figure=flat(0x2cf5a0,.75);private readonly line=flat(0x2cf5a0,1);private readonly shot=flat(0xff3fa0,1);private readonly dark=flat(0x06120e,.7);
  readonly people:Group[]=[];readonly aims:Group[]=[];private readonly rings:Group[]=[];
  constructor(){
    this.root.name='hearing drill marks · no gameplay collision';
    const add=(to:Group,geometry:ConstructorParameters<typeof Mesh>[0],material:MeshBasicMaterial,order:number,y=0)=>{
      const mesh=new Mesh(geometry,material);mesh.renderOrder=order;mesh.position.y=y;to.add(mesh);};
    for(let i=0;i<2;i++){
      const person=new Group(),ring=new Group(),aim=new Group();ring.position.y=.9;
      add(person,this.body,this.figure,41,.75);add(person,this.head,this.figure,41,1.62);
      add(ring,this.edge,this.dark,40);add(ring,this.ring,this.line,42);person.add(ring);
      add(aim,this.dotEdge,this.dark,43);add(aim,this.dot,this.shot,44);
      this.people.push(person);this.rings.push(ring);this.aims.push(aim);this.root.add(person,aim);
    }
    this.root.visible=false;
  }
  update(sim:Simulation){
    const {listen,movement:m}=sim;this.root.visible=!!listen&&!listen.done;
    if(!listen)return;
    const eye={x:m.position.x,y:m.position.y+m.eyeHeight,z:m.position.z},people=listen.revealed(),shots=listen.aims();
    this.people.forEach((person,i)=>{const at=people[i];person.visible=!!at;if(!at)return;
      person.position.set(at.x,at.y,at.z);
      const ring=this.rings[i];ring.scale.setScalar(Math.max(1,RING*Math.hypot(at.x-eye.x,at.y-eye.y,at.z-eye.z)));ring.lookAt(eye.x,eye.y,eye.z);});
    this.aims.forEach((aim,i)=>{const shot=shots[i];aim.visible=!!shot;if(!shot)return;
      const level=Math.cos(shot.pitch)*AIM_DISTANCE;
      aim.position.set(eye.x-Math.sin(shot.yaw)*level,eye.y+Math.sin(shot.pitch)*AIM_DISTANCE,eye.z-Math.cos(shot.yaw)*level);aim.lookAt(eye.x,eye.y,eye.z);});
  }
  dispose(){this.root.removeFromParent();for(const geometry of [this.body,this.head,this.ring,this.edge,this.dot,this.dotEdge])geometry.dispose();
    for(const material of [this.figure,this.line,this.shot,this.dark])material.dispose();this.root.clear();}
}
