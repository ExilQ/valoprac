import {describe,expect,it} from 'vitest';
import {Vector3} from 'three';
import {Target} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {GAIT,airLegs,footDuty} from '../engine/targets/gait';
import {CLEARING_PEEK_FIELD_GEOMETRY,FIELD_CHARACTER_GEOMETRY,type CharacterGeometryVersion} from '../engine/targets/characterProfile';
import {parsePeerMessage} from '../versus/protocol';

// 13.10: enemies (training bots and the 1v1 opponent) used to skate. Planted feet slid at 77% of a
// strafe's speed and 85% of a diagonal's, a crouched side step sank into the floor, turning on the spot
// spun both feet in place and a jumping opponent ran in the air. field-agent-10 rebuilds the footwork.
const dt=1/128;
const soles=(t:Target)=>[t.leftKnee,t.rightKnee].map(k=>new Vector3(0,-GAIT.shin,0).applyMatrix4(k.matrixWorld));
function make(geometry:CharacterGeometryVersion){const t=new Target(0,'stationary',new SeededRandom(1),geometry);t.lookYaw=0;t.spawn(0,0,0);return t;}

/** Slide of each foot during its own stance phase, as a share of the body's speed; and the lowest sole. */
function skate(vx:number,vz:number,crouch=0,geometry:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY){
  const t=make(geometry);t.crouch=crouch;const speed=Math.hypot(vx,vz),duty=footDuty(speed);
  let prev:Vector3[]|null=null,slide=0,planted=0,low=Infinity;
  for(let i=1;i<=512;i++){t.velocity.set(vx,0,vz);t.position.x+=vx*dt;t.position.z+=vz*dt;t.updatePose(i*dt);const f=soles(t);
    if(i>128&&prev){const ph=t.gaitPhase/(2*Math.PI);
      [ph,(ph+.5)%1].forEach((p,j)=>{if(p>.03&&p<duty-.03){slide+=Math.hypot(f[j].x-prev![j].x,f[j].z-prev![j].z);planted+=dt;}});
      low=Math.min(low,f[0].y,f[1].y);}
    prev=f;}
  return {ratio:slide/planted/speed,low};
}
/** Total ground slide of both feet while the view turns `angle` in about 0.3 s, standing still. */
function spin(angle:number,geometry:CharacterGeometryVersion=FIELD_CHARACTER_GEOMETRY){
  const t=make(geometry);let prev=soles(t),slide=0,lift=0;
  for(let i=1;i<=256;i++){t.lookYaw=angle*Math.min(1,i/38);t.velocity.set(0,0,0);t.updatePose(i*dt);const f=soles(t);
    for(let j=0;j<2;j++){if(f[j].y<.004&&prev[j].y<.004)slide+=Math.hypot(f[j].x-prev[j].x,f[j].z-prev[j].z);lift=Math.max(lift,f[j].y);}
    prev=f;}
  return {slide,lift,twist:Math.abs((t.legYaw??0)-t.bodyYaw)};
}

describe('enemy footwork (field-agent-10)',()=>{
  it('keeps planted feet planted in every direction, standing and crouched',()=>{
    for(const [vx,vz,crouch] of [[0,5.4,0],[0,-5.4,0],[5.4,0,0],[2.6,0,0],[3.8,3.8,0],[1.8,1.8,0],[0,1.9,1],[1.9,0,1],[1.3,1.3,1],[0,1.9,.5]]){
      const {ratio,low}=skate(vx,vz,crouch);
      expect(ratio,`${vx},${vz} crouch ${crouch}`).toBeLessThan(.08);
      expect(low,`${vx},${vz} crouch ${crouch}`).toBeGreaterThan(-.01);}
  });
  it('the older body still skates sideways (it stays as recorded)',()=>{
    expect(skate(5.4,0,0,CLEARING_PEEK_FIELD_GEOMETRY).ratio).toBeGreaterThan(.5);
  });
  it('a small turn leaves the feet where they are',()=>{
    const s=spin(.5);expect(s.slide).toBeLessThan(.005);expect(s.lift).toBeLessThan(.005);
  });
  it('a larger turn steps round instead of spinning the feet',()=>{
    for(const angle of [1.57,3]){const s=spin(angle),old=spin(angle,CLEARING_PEEK_FIELD_GEOMETRY);
      expect(s.slide,`${angle}`).toBeLessThan(.02);expect(old.slide).toBeGreaterThan(.1);
      expect(s.lift,`${angle}`).toBeGreaterThan(.03);expect(s.twist).toBeLessThan(.8+1e-6);}
  });
  it('a jumping body tucks its legs and lands back into its stride',()=>{
    const t=make(FIELD_CHARACTER_GEOMETRY);const ground=()=>Math.min(...soles(t).map(v=>v.y));
    for(let i=1;i<=64;i++){t.velocity.set(0,0,3);t.updatePose(i*dt);}
    t.airborne=true;for(let i=65;i<=128;i++){t.velocity.set(0,0,3);t.updatePose(i*dt);}
    const tucked=ground(),a=airLegs(t.leftHip.position.y);
    expect(tucked).toBeGreaterThan(.12);expect(t.leftKnee.rotation.x).toBeCloseTo(a.leftKnee,6);
    t.airborne=false;let low=Infinity;for(let i=129;i<=256;i++){t.velocity.set(0,0,3);t.updatePose(i*dt);if(i>192)low=Math.min(low,ground());}
    expect(t.legAir).toBe(0);expect(low).toBeLessThan(.005);expect(low).toBeGreaterThan(-.01);
  });
  it('the 1v1 state carries an optional airborne flag',()=>{
    const base={t:'s',l:0,p:[0,0,0],v:[0,0,0],y:0,x:0,c:0,a:1,g:1,w:'rifleA'};
    expect(parsePeerMessage(JSON.stringify({...base,f:1}))).toMatchObject({f:1});
    expect(parsePeerMessage(JSON.stringify(base))).not.toHaveProperty('f');
    expect(parsePeerMessage(JSON.stringify({...base,f:2}))).toBeNull();
  });
});
