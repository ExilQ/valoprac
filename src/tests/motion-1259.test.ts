import {describe,expect,it} from 'vitest';
import {Matrix4,Vector3} from 'three';
import {Target,BODY_TURN_RATE} from '../engine/targets/Target';
import {SeededRandom} from '../engine/simulation/random';
import {Simulation} from '../engine/simulation/Simulation';
import {DEFAULT_SETTINGS} from '../config/settings';
import {emptyInput} from '../engine/types';
import {FIELD_CHARACTER_GEOMETRY,WORLD_GAIT_FIELD_GEOMETRY,FIELD_GEOMETRY_VERSIONS} from '../engine/targets/characterProfile';
import {deathFall,deathProgress,DEATH_VISUAL_SECONDS} from '../engine/rendering/deathPose';
import {ViewmodelMotion,VIEWMODEL_MOTION} from '../engine/rendering/viewmodelMotion';

const DT=1/120;
describe('12.59 bots face you and step relative to where they face',()=>{
  it('is a new hit-model version and keeps 12.58 replays on their own',()=>{
    expect(FIELD_CHARACTER_GEOMETRY).toBe('field-agent-11');expect(FIELD_GEOMETRY_VERSIONS).toContain(WORLD_GAIT_FIELD_GEOMETRY);
    const old=new Target(0,'stationary',new SeededRandom(1),WORLD_GAIT_FIELD_GEOMETRY);old.spawn(0,0,0);old.lookYaw=1;old.updatePose(.5);
    expect(old.root.rotation.y).toBe(0);
  });
  it('turns toward where it looks at a limited rate',()=>{
    const t=new Target(0,'stationary',new SeededRandom(1));t.spawn(0,0,0);t.lookYaw=Math.PI/2;
    t.updatePose(0);t.updatePose(.05);expect(t.bodyYaw).toBeCloseTo(BODY_TURN_RATE*.05,6);
    for(let i=0;i<60;i++)t.updatePose(.05+i*DT);expect(t.bodyYaw).toBeCloseTo(Math.PI/2,6);expect(t.root.rotation.y).toBeCloseTo(Math.PI/2,6);
    // The short way round across ±π.
    t.lookYaw=-Math.PI/2+.1;t.bodyYaw=Math.PI-.1;t.updatePose(1);t.updatePose(1.01);
    // It crossed +π (wrapped to just above -π) instead of swinging the long way back through 0.
    expect(t.bodyYaw).toBeLessThan(-2);expect(t.bodyYaw).toBeGreaterThan(-Math.PI);
  });
  it('side-steps (not walks) when it strafes across your view while facing you',()=>{
    // Moving along +Z: facing +X (yaw π/2) that is sideways, facing +Z it is forward.
    const sway=(yaw:number)=>{const t=new Target(0,'stationary',new SeededRandom(1));t.spawn(0,0,0);t.lookYaw=yaw;t.bodyYaw=yaw;t.velocity.set(0,0,5.4);
      let hipZ=0;for(let i=0;i<240;i++){t.position.z=5.4*i*DT;t.updatePose(i*DT);hipZ=Math.max(hipZ,Math.abs(t.leftHip.rotation.z));}return hipZ;};
    expect(sway(Math.PI/2)).toBeGreaterThan(.1);expect(sway(0)).toBeLessThan(.01);
  });
  it('faces the player in the range',()=>{
    const sim=new Simulation('free','rifleA',{...DEFAULT_SETTINGS,targetCount:4,behavior:'stationary'});sim.running=true;
    for(let i=0;i<120;i++)sim.step(DT,emptyInput());
    for(const t of sim.targets.filter(x=>x.active)){const want=Math.atan2(sim.movement.position.x-t.position.x,sim.movement.position.z-t.position.z);expect(Math.abs(Math.atan2(Math.sin(want-t.bodyYaw),Math.cos(want-t.bodyYaw)))).toBeLessThan(.02);}
  });
});

describe('12.59 bots crumple when they die',()=>{
  const legs=new Matrix4(),upper=new Matrix4(),head=new Vector3();
  const headAt=(age:number)=>{deathFall(age,0,0,-10,{x:0,z:0},1,legs,upper);return head.set(0,1.68,-10).applyMatrix4(upper).clone();};
  it('falls away from the shooter and ends lying low',()=>{
    const standing=headAt(0),down=headAt(.7);
    expect(standing.y).toBeCloseTo(1.68,6);expect(down.y).toBeLessThan(.45);
    // Shooter at the origin, bot at z = -10: it falls further away (more negative z).
    expect(down.z).toBeLessThan(-10.5);
  });
  it('kneels first, then topples, then sinks out of sight',()=>{
    expect(deathProgress(.2).kneel).toBeGreaterThan(.9);expect(deathProgress(.2).fall).toBeLessThan(.3);
    expect(deathProgress(.6).fall).toBeGreaterThan(.9);expect(deathProgress(DEATH_VISUAL_SECONDS).sink).toBeGreaterThan(.8);
    const end=headAt(DEATH_VISUAL_SECONDS);expect(end.y).toBeLessThan(-.3);
  });
});

describe('12.59 first-person weapon motion',()=>{
  const run=(motion:ViewmodelMotion,frames:number,input:Partial<Parameters<ViewmodelMotion['update']>[0]>,yawStep=0)=>{let o=motion.offset,yaw=input.yaw??0;const xs:number[]=[];
    for(let i=0;i<frames;i++){yaw+=yawStep;o=motion.update({dt:1/144,yaw,pitch:0,velocity:{x:0,y:0,z:0},grounded:true,crouch:0,ads:0,...input,...(yawStep?{yaw}:{})});xs.push(o.x);}return {o:{...o},xs};};
  it('stays still when you stand still',()=>{const {o}=run(new ViewmodelMotion(),300,{});expect(Math.hypot(o.x,o.y,o.roll)).toBeLessThan(1e-6);});
  it('trails the camera when you turn, then springs back',()=>{
    const m=new ViewmodelMotion();const turning=run(m,20,{},.02).o;expect(turning.x).toBeGreaterThan(.004);
    const after=run(m,300,{yaw:.4}).o;expect(Math.abs(after.x)).toBeLessThan(1e-4);
  });
  it('ignores a view reset instead of kicking the gun',()=>{
    const m=new ViewmodelMotion();run(m,10,{});const o=m.update({dt:1/144,yaw:2.5,pitch:0,velocity:{x:0,y:0,z:0},grounded:true,crouch:0,ads:0});
    expect(Math.abs(o.x)).toBeLessThan(1e-6);
  });
  it('bobs by distance: running bobs more than walking, and ADS keeps only a little',()=>{
    const amp=(speed:number,ads=0)=>{const {xs}=run(new ViewmodelMotion(),600,{velocity:{x:0,y:0,z:-speed},ads});const tail=xs.slice(300);return Math.max(...tail)-Math.min(...tail);};
    const runAmp=amp(5.4),walkAmp=amp(2.6),adsAmp=amp(5.4,1);
    expect(runAmp).toBeGreaterThan(walkAmp*1.3);expect(adsAmp).toBeLessThan(runAmp*VIEWMODEL_MOTION.adsKeep*1.5);
    expect(runAmp).toBeLessThan(.02);
  });
  it('dips on landing, more for a harder landing',()=>{
    const dip=(fall:number)=>{const m=new ViewmodelMotion();run(m,30,{grounded:false,velocity:{x:0,y:-fall,z:0}});let low=0;for(let i=0;i<60;i++){low=Math.min(low,m.update({dt:1/144,yaw:0,pitch:0,velocity:{x:0,y:0,z:0},grounded:true,crouch:0,ads:0}).y);}return low;};
    expect(dip(6)).toBeLessThan(dip(2));expect(dip(2)).toBeLessThan(0);expect(dip(.5)).toBeGreaterThan(dip(2));
  });
});
