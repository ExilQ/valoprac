import {Group,Mesh,MeshBasicMaterial,OctahedronGeometry,ShaderMaterial,SphereGeometry,TorusGeometry,Vector3,type Camera} from 'three';
import type {Simulation} from '../simulation/Simulation';

/** Segments of the drawn ball: its flat faces stay within two millimetres of the round one. */
const SEGMENTS=128;
/** The camera counts as inside this far (m) outside the smoke: nearer than its near plane it would look into the ball. */
export const VEIL_MARGIN=.06;
/** Radius (m) of the veil round the camera: beyond every corner of the near plane, nearer than anything else. */
const VEIL=.3;
/** Seconds the light of a flash stays where it went off. */
const GLOW=.3;
const NOISE=`
float hash(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float cloud(vec3 p){return .55*noise(p)+.3*noise(p*2.1+7.)+.15*noise(p*4.3+19.);}
vec3 smokeColour(float k){return mix(vec3(.105,.135,.15),vec3(.27,.325,.345),k);}`;
/** An include only counts at the start of a line. */
const OUTPUT='\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/**
 * The smoke and the flash of a round, for display only: never part of collision, shots or the replay checksum.
 * The ball is the one the bots' sight is tested against, drawn opaque and without soft edges on every graphics level, so
 * nobody sees more by turning the graphics down. Only its colour moves. From inside, a veil covers everything.
 */
export class SmokeMarks {
  readonly root=new Group();readonly ball:Mesh;readonly veil:Mesh;readonly orb=new Group();
  private readonly uniforms={uTime:{value:0},uSeed:{value:0}};
  private readonly eye=new Vector3();
  private readonly sphere=new SphereGeometry(1,SEGMENTS,SEGMENTS/2);private readonly cover=new SphereGeometry(VEIL,32,16);
  private readonly gem=new OctahedronGeometry(.075);private readonly halo=new TorusGeometry(.13,.014,8,28);private readonly light=new SphereGeometry(1,20,14);
  private readonly cloud=new ShaderMaterial({name:'smoke',uniforms:this.uniforms,
    vertexShader:'varying vec3 vAt;void main(){vAt=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float uTime,uSeed;varying vec3 vAt;${NOISE}
void main(){vec3 p=normalize(vAt);float turn=uTime*.12+p.y*.8,s=sin(turn),c=cos(turn);p.xz=mat2(c,-s,s,c)*p.xz;
 vec3 q=p*3.2+vec3(uSeed,-uTime*.1,0.);float k=cloud(q+1.6*vec3(cloud(q*1.3),cloud(q*1.3+5.),0.));
 gl_FragColor=vec4(smokeColour(smoothstep(.22,.8,k)*(.74+.26*p.y)),1.);${OUTPUT}}`});
  private readonly haze=new ShaderMaterial({name:'smoke veil',uniforms:this.uniforms,transparent:true,depthTest:false,depthWrite:false,
    vertexShader:'varying vec3 vAt;void main(){vAt=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float uTime;varying vec3 vAt;${NOISE}
void main(){gl_FragColor=vec4(smokeColour(.2+.3*cloud(normalize(vAt)*2.2+vec3(0.,uTime*.1,0.))),1.);${OUTPUT}}`});
  private readonly shine=new MeshBasicMaterial({color:0xffc46b,toneMapped:false});
  private readonly glow=new MeshBasicMaterial({color:0xffd9a0,transparent:true,opacity:0,depthWrite:false,toneMapped:false});
  private readonly burst:Mesh;private readonly ring:Mesh;private flownAt=-100;
  constructor(){
    this.root.name='smoke marks · no gameplay collision';
    this.ball=new Mesh(this.sphere,this.cloud);
    // Turned inside out: a real shell round the camera. Ambient occlusion would read it as a closed hole and paint it
    // black, so the renderer asks `veiled` and leaves that pass out for as long as the smoke is all there is to see.
    this.cover.scale(-1,1,1);this.veil=new Mesh(this.cover,this.haze);this.veil.matrixAutoUpdate=this.veil.matrixWorldAutoUpdate=false;
    this.veil.onBeforeRender=(_renderer,_scene,camera)=>this.wrap(camera);
    this.veil.frustumCulled=false;this.veil.renderOrder=60;
    this.ring=new Mesh(this.halo,this.shine);this.orb.add(new Mesh(this.gem,this.shine),this.ring);
    this.burst=new Mesh(this.light,this.glow);
    this.root.add(this.ball,this.veil,this.orb,this.burst);
  }
  /** Whether this camera is in the smoke, where the veil covers the whole picture. */
  readonly veiled=(camera:Camera)=>{
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    return this.root.visible&&this.ball.visible&&this.eye.distanceTo(this.ball.position)<this.ball.scale.x+VEIL_MARGIN;
  };
  /** Round the camera that is about to draw while it is in the smoke, and nowhere otherwise. */
  private wrap(camera:Camera){
    const size=this.veiled(camera)?1:0,{x,y,z}=this.eye;
    this.veil.matrixWorld.makeScale(size,size,size).setPosition(x,y,z);
  }
  update(sim:Simulation){
    const rounds=sim.smoke;this.root.visible=!!rounds;if(!rounds)return;
    const {smoke}=rounds,at=rounds.flying(sim.time);this.uniforms.uTime.value=sim.time;
    this.ball.visible=this.veil.visible=!!smoke;
    if(smoke){
      this.ball.position.set(smoke.x,smoke.y,smoke.z);this.ball.scale.setScalar(smoke.r);this.uniforms.uSeed.value=rounds.index*3.7;
    }
    this.orb.visible=!!at;
    if(at){this.orb.position.set(at.x,at.y,at.z);this.orb.rotation.set(sim.time*5,sim.time*7,0);this.burst.position.copy(this.orb.position);this.flownAt=sim.time;}
    // Small and soft: what blinds is drawn over the picture (FlashOverlay), as bright or dark as the player wants.
    const age=(sim.time-this.flownAt)/GLOW;this.burst.visible=!at&&age>=0&&age<1;
    if(this.burst.visible){this.burst.scale.setScalar(.12+.2*age);this.glow.opacity=.7*(1-age);}
  }
  dispose(){this.root.removeFromParent();for(const g of [this.sphere,this.cover,this.gem,this.halo,this.light])g.dispose();
    for(const m of [this.cloud,this.haze,this.shine,this.glow])m.dispose();this.root.clear();}
}
