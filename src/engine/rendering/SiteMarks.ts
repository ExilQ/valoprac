import {BoxGeometry,CylinderGeometry,Group,Mesh,MeshBasicMaterial,MeshStandardMaterial,OctahedronGeometry,TorusGeometry} from 'three';
import type {Simulation} from '../simulation/Simulation';
import type {SiteLayout} from '../../training/site/siteLayouts';

const WAITING=0xffb547,WORKING=0x38d6c4;
/** Width and height above the ground of the line round the site (m). */
const LINE=.09,LIFT=.012;
/** Marker radius per metre of distance, so it is as easy to find from afar. */
const MARKER=.011;

/**
 * The beacon and the edge of the site, for display only: never part of collision, targets, shots or the replay checksum.
 * The beacon is this trainer's own design: a six-sided foot, a mast, and a ring of light that turns round its top.
 */
export class SiteMarks {
  readonly root=new Group();readonly beacon=new Group();private readonly ring:Mesh;readonly marker:Mesh;
  private readonly bar=new BoxGeometry(1,.01,1);private readonly foot=new CylinderGeometry(.3,.38,.16,6);private readonly collar=new CylinderGeometry(.13,.2,.1,6);
  private readonly mast=new CylinderGeometry(.045,.06,.72,10);private readonly halo=new TorusGeometry(.2,.026,8,36);private readonly core=new OctahedronGeometry(.085);
    private readonly gem=new OctahedronGeometry(1);
  private readonly shell=new MeshStandardMaterial({color:0x39424e,roughness:.55,metalness:.5});
  private readonly light=new MeshBasicMaterial({color:WAITING,toneMapped:false});
  private readonly line=new MeshBasicMaterial({color:WAITING,transparent:true,opacity:.5,depthWrite:false,toneMapped:false});
  private readonly pointer=new MeshBasicMaterial({color:WAITING,transparent:true,opacity:.85,depthTest:false,depthWrite:false,toneMapped:false,fog:false});
  constructor({zone:[left,top,right,bottom],ways}:SiteLayout){
    this.root.name='site marks · no gameplay collision';
    const strip=(x:number,z:number,w:number,d:number)=>{const mesh=new Mesh(this.bar,this.line);mesh.position.set(x,LIFT,z);mesh.scale.set(w,1,d);this.root.add(mesh);};
    const w=right-left,d=bottom-top,x=(left+right)/2,z=(top+bottom)/2;
    strip(x,top,w+LINE,LINE);strip(x,bottom,w+LINE,LINE);strip(left,z,LINE,d-LINE);strip(right,z,LINE,d-LINE);
    // The two ways in: three short bars across each.
    for(const {at:[ax,,az]} of ways){const across=Math.abs(ax-x)/w>Math.abs(az-z)/d;
      for(const step of [-.35,0,.35])if(across)strip(ax+step,az,LINE,1.4);else strip(ax,az+step,1.4,LINE);}
    const part=(geometry:ConstructorParameters<typeof Mesh>[0],material:MeshBasicMaterial|MeshStandardMaterial,y:number)=>{const mesh=new Mesh(geometry,material);mesh.position.y=y;
      this.beacon.add(mesh);return mesh;};
    part(this.foot,this.shell,.08);part(this.collar,this.shell,.21);part(this.mast,this.shell,.6);part(this.core,this.light,1.04);
    this.ring=part(this.halo,this.light,1.04);
    this.marker=new Mesh(this.gem,this.pointer);this.marker.renderOrder=41;
    this.root.add(this.beacon,this.marker);
  }
  update(sim:Simulation){
    const {site}=sim;this.root.visible=!!site;if(!site)return;
    const {x,y,z}=site.beacon,live=site.siteLive(),color=live.busy||live.end==='defused'?WORKING:WAITING;
    this.beacon.visible=site.shown;this.light.color.setHex(color);
    if(this.beacon.visible){
      this.beacon.position.set(x,y,z);
      // Rises out of its foot while a bot sets it up; the ring stops once it is off.
      this.beacon.scale.setScalar(site.defending?.35+.65*live.progress:1);
      const turn=live.end==='defused'?0:sim.time;this.ring.rotation.set(Math.PI/2+.35*Math.sin(turn*1.3),turn*1.6,0);
    }
    // On the way to it the beacon shows through walls, as on a map.
    this.marker.visible=!site.defending&&site.running;
    if(this.marker.visible){const p=sim.movement.position,far=Math.hypot(p.x-x,p.z-z);this.marker.visible=far>3;this.pointer.color.setHex(color);
      this.marker.position.set(x,y+1.75,z);this.marker.scale.set(MARKER*far*.7,MARKER*far,MARKER*far*.7);}
  }
  dispose(){this.root.removeFromParent();for(const g of [this.bar,this.foot,this.collar,this.mast,this.halo,this.core,this.gem])g.dispose();
    for(const m of [this.shell,this.light,this.line,this.pointer])m.dispose();this.root.clear();}
}
